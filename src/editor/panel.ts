import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { applyOf, type Param, type Tuning, type Value } from '../lib/tuning';
import { autoStep, displayColor, initialPage, stepPage, storedColor } from './state';

/** 편집기가 쓰는 lil-gui 칸의 기능만 (lil-gui 타입은 값 종류마다 달라 한데 다루기 어렵다) */
interface Ctl {
  onChange(callback: () => void): unknown;
  onFinishChange(callback: () => void): unknown;
  updateDisplay(): unknown;
  name(name: string): unknown;
  domElement: HTMLElement;
}

interface LooseGui {
  add(object: object, property: string, ...rest: unknown[]): Ctl;
  addColor(object: object, property: string): Ctl;
}

const loose = (gui: GUI): LooseGui => gui as unknown as LooseGui;

const SAVE_URL = '/__tuning/save';
const INFO_URL = '/__tuning/info';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (className: string, text: string, title: string, onClick: () => void): HTMLButtonElement => {
  const node = el('button', className, text);
  node.type = 'button';
  node.title = title;
  node.addEventListener('click', onClick);
  return node;
};

/** 화면에 그린 값 하나: 패널 값(sRGB 색 등)과 튜닝 값 사이를 옮긴다. */
interface Row {
  key: string;
  param: Param;
  /** 행의 DOM (바뀐 값 표시와 되돌리기 단추를 붙인다) */
  element: HTMLElement;
  /** 튜닝 값을 패널에 다시 그린다. */
  refresh(): void;
}

/**
 * 오른쪽 패널. 한 번에 셰이더 페이지 하나를 보여 주고 넘긴다 (docs/plans/shaderEditor.md "4.4").
 * 머리줄(넘기기·번호·바로 가기), 원문 파일, 공용 값 링크, 값 칸(lil-gui), 저장 줄로 되어 있다.
 */
export class EditorPanel {
  readonly root = el('aside', 'te');
  private readonly head = el('header', 'te-head');
  private readonly meta = el('div', 'te-meta');
  private readonly body = el('div', 'te-body');
  private readonly foot = el('footer', 'te-foot');
  private readonly status = el('p', 'te-status');
  private readonly saveButton: HTMLButtonElement;
  private readonly reloadButton: HTMLButtonElement;
  private readonly jump = el('select', 'te-jump');
  private readonly title = el('strong', 'te-title');
  private readonly count = el('span', 'te-count');

  private tuning: Tuning | null = null;
  private pageId: string | null = null;
  /** 보이고 싶은 페이지 (주소의 `&shader=`). 튜닝이 아직 등록되지 않았어도 기억해 둔다. */
  private wanted: string | null = null;
  private gui: GUI | null = null;
  private rows: Row[] = [];
  private unsubscribe: (() => void) | null = null;
  /** 저장해야 보이는(`reload`) 값을 바꿨는지 */
  private reloadPending = false;
  private timer = 0;

  constructor(
    private readonly contentId: string | null,
    private readonly onPageChange: (pageId: string | null) => void,
  ) {
    this.root.setAttribute('aria-label', '셰이더 편집기');
    const prev = button('te-step', '◀', '앞 셰이더 ([, PageUp)', () => this.step(-1));
    const next = button('te-step', '▶', '다음 셰이더 (], PageDown)', () => this.step(1));
    const label = el('div', 'te-label');
    label.append(this.title, this.count);
    this.jump.title = '셰이더로 바로 가기';
    this.jump.addEventListener('change', () => this.show(this.jump.value));
    this.head.append(prev, label, next, this.jump);

    const revert = button('te-action', '되돌리기', '모든 페이지를 저장된 값으로', () => this.tuning?.resetToSaved());
    const defaults = button('te-action', '기본값', '이 페이지를 코드 기본값으로', () => {
      if (this.tuning && this.pageId) this.tuning.resetToDefault(this.pageId);
    });
    this.saveButton = button('te-action te-save', '저장', '이 콘텐츠의 tuning.json에 쓴다', () => void this.save());
    this.reloadButton = button('te-action', '다시 불러오기', '저장한 값을 다시 불러와 적용한다', () => location.reload());
    this.reloadButton.hidden = true;
    const actions = el('div', 'te-actions');
    actions.append(revert, defaults, this.saveButton, this.reloadButton);
    this.foot.append(actions, this.status);

    this.root.append(el('div', 'te-resizer'), this.head, this.meta, this.body, this.foot);
    void this.loadInfo();
  }

  /** 콘텐츠의 튜닝을 붙인다 (없으면 빈 패널) */
  attach(tuning: Tuning | null, wantedPage: string | null): void {
    this.tuning = tuning;
    this.reloadPending = false;
    this.wanted = wantedPage ?? this.pageId ?? this.wanted;
    this.renderJump();
    this.show(initialPage(tuning?.pageIds() ?? [], this.wanted));
  }

  /** 지금 보이는 페이지 */
  get page(): string | null {
    return this.pageId ?? this.wanted;
  }

  step(direction: number): void {
    if (!this.tuning) return;
    this.show(stepPage(this.tuning.pageIds(), this.pageId, direction));
  }

  /** 꺼진 셰이더·바뀐 값 표시처럼 저절로 바뀌는 것을 다시 그린다. */
  start(): void {
    this.timer = window.setInterval(() => this.refreshMarks(), 500);
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.unsubscribe?.();
    this.gui?.destroy();
    this.root.remove();
  }

  private show(pageId: string | null): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.gui?.destroy();
    this.gui = null;
    this.rows = [];
    this.meta.replaceChildren();
    this.body.replaceChildren();
    this.pageId = pageId;
    if (pageId !== null) this.wanted = pageId;
    this.onPageChange(this.page);

    const tuning = this.tuning;
    if (!tuning || pageId === null) {
      this.title.textContent = '페이지 없음';
      this.count.textContent = '';
      this.body.append(
        el('p', 'te-empty', this.contentId ? `${this.contentId}에는 셰이더 페이지가 아직 없다.` : '콘텐츠를 연 주소가 아니다.'),
      );
      this.refreshMarks();
      return;
    }

    const page = tuning.page(pageId);
    const ids = tuning.pageIds();
    this.title.textContent = page.label;
    this.count.textContent = `${ids.indexOf(pageId) + 1} / ${ids.length}`;
    this.jump.value = pageId;
    if (page.files?.length) this.meta.append(el('p', 'te-files', page.files.join(' · ')));
    if (page.shared?.length) {
      const shared = el('p', 'te-shared', '함께 쓰는 값 ');
      for (const ref of page.shared) {
        const target = ref.split('.')[0];
        shared.append(button('te-link', ref, `${target} 페이지로`, () => this.show(target)));
      }
      this.meta.append(shared);
    }

    const gui = new GUI({ container: this.body, title: page.label, autoPlace: false });
    gui.domElement.classList.add('te-gui');
    const folders = new Map<string, GUI>();
    for (const [key, param] of Object.entries(page.params)) {
      let parent = gui;
      if (param.group) {
        let folder = folders.get(param.group);
        if (!folder) {
          folder = gui.addFolder(param.group);
          folders.set(param.group, folder);
        }
        parent = folder;
      }
      this.rows.push(this.addRow(parent, tuning, pageId, key, param));
    }
    this.gui = gui;
    this.unsubscribe = tuning.onChange((change) => {
      if (change.page === pageId) this.rows.find((row) => row.key === change.key)?.refresh();
      this.refreshMarks();
    });
    this.refreshMarks();
  }

  /** 값 하나의 칸. live는 끄는 동안, rebuild·reload는 손을 뗄 때 튜닝에 넣는다. */
  private addRow(gui: GUI, tuning: Tuning, pageId: string, key: string, param: Param): Row {
    const label = param.label ?? key;
    const live = applyOf(param) === 'live';
    const commit = (value: unknown) => {
      tuning.set(pageId, key, value);
      if (applyOf(param) === 'reload') this.reloadPending = true;
      this.refreshMarks();
    };
    const bind = (controller: Ctl, toValue: () => unknown): Ctl => {
      if (live) controller.onChange(() => commit(toValue()));
      else controller.onFinishChange(() => commit(toValue()));
      if (param.help) controller.domElement.title = param.help;
      return controller;
    };
    const current = () => tuning.get(pageId, key) as Value;

    if (param.type === 'vec2' || param.type === 'vec3' || param.type === 'vec4' || (param.type === 'color' && isBright(current()))) {
      // 벡터와 1을 넘는 밝은 색은 성분마다 수 칸
      const folder = gui.addFolder(label);
      const proxy: Record<string, number> = {};
      const names = ['x', 'y', 'z', 'w'].slice(0, (current() as number[]).length);
      const read = () => names.map((name) => proxy[name]);
      const controllers = names.map((name, i) => {
        proxy[name] = (current() as number[])[i];
        const c =
          param.type === 'color'
            ? loose(folder).add(proxy, name, 0, undefined, 0.001)
            : loose(folder).add(proxy, name, param.min, param.max, numberStep(param));
        return bind(c, read);
      });
      if (param.help) folder.domElement.title = param.help;
      return {
        key,
        param,
        element: folder.domElement.querySelector('.title') as HTMLElement,
        refresh: () => {
          names.forEach((name, i) => (proxy[name] = (current() as number[])[i]));
          controllers.forEach((c) => c.updateDisplay());
        },
      };
    }

    const proxy: Record<string, unknown> = {};
    let controller: Ctl;
    let read: () => unknown;
    let write: () => void;
    switch (param.type) {
      case 'color':
        write = () => (proxy[key] = displayColor(current() as number[], param.space));
        write();
        controller = loose(gui).addColor(proxy, key);
        read = () => storedColor(proxy[key] as number[], param.space);
        break;
      case 'select':
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key, [...param.options]);
        read = () => proxy[key];
        break;
      case 'bool':
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key);
        read = () => proxy[key];
        break;
      default:
        write = () => (proxy[key] = current());
        write();
        controller = loose(gui).add(proxy, key, param.min, param.max, param.type === 'int' ? 1 : numberStep(param));
        read = () => proxy[key];
    }
    controller.name(label);
    bind(controller, read);
    return {
      key,
      param,
      element: controller.domElement,
      refresh: () => {
        write();
        controller.updateDisplay();
      },
    };
  }

  private renderJump(): void {
    this.jump.replaceChildren();
    for (const id of this.tuning?.pageIds() ?? []) {
      const option = el('option', undefined, this.tuning?.page(id).label ?? id);
      option.value = id;
      this.jump.append(option);
    }
    this.jump.disabled = !this.tuning;
  }

  /** 바뀐 값 점, 되돌리기 단추, 꺼진 셰이더, 저장 단추 */
  private refreshMarks(): void {
    const tuning = this.tuning;
    const pageId = this.pageId;
    if (tuning && pageId) {
      for (const row of this.rows) {
        const dirty = tuning.isDirty(pageId, row.key);
        row.element.classList.toggle('te-dirty', dirty);
        let actions = row.element.querySelector<HTMLElement>(':scope > .te-row-actions');
        if (!actions) {
          actions = el('span', 'te-row-actions');
          actions.append(
            button('te-row', '↺', '저장된 값으로', () => tuning.resetToSaved(pageId, row.key)),
            button('te-row', '⌂', '기본값으로', () => tuning.resetToDefault(pageId, row.key)),
          );
          // 벡터 무리의 제목줄에 붙은 단추를 눌러도 무리가 접히지 않게 한다.
          actions.addEventListener('click', (event) => event.stopPropagation());
          row.element.append(actions);
        }
        const [toSaved, toDefault] = Array.from(actions.children) as HTMLButtonElement[];
        toSaved.hidden = !dirty;
        toDefault.hidden = sameAsDefault(tuning, pageId, row.key);
      }
      this.root.classList.toggle('te-inactive', !tuning.isActive(pageId));
      this.title.title = tuning.isActive(pageId) ? '' : '지금 화면에 쓰이지 않는 셰이더';
    }
    const dirty = new Set(tuning?.dirtyPages() ?? []);
    for (const option of Array.from(this.jump.options)) {
      const label = tuning?.page(option.value).label ?? option.value;
      const off = tuning && !tuning.isActive(option.value) ? ' (꺼짐)' : '';
      option.textContent = `${dirty.has(option.value) ? '• ' : ''}${label}${off}`;
    }
    this.saveButton.disabled = dirty.size === 0;
  }

  private async save(): Promise<void> {
    const tuning = this.tuning;
    if (!tuning) return;
    this.saveButton.disabled = true;
    try {
      const response = await fetch(SAVE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: tuning.file, values: tuning.toJSON() }),
      });
      const result = (await response.json()) as { error?: string; path?: string };
      if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
      tuning.markSaved();
      const time = new Date().toLocaleTimeString();
      this.setStatus(`${time} 저장: ${tuning.file}. 보이는 모습이 바뀌었으면 커밋할 때 contents.json의 updated와 미리 보기를 고친다.`);
      this.reloadButton.hidden = !this.reloadPending;
    } catch (error) {
      this.setStatus(`저장 실패: ${(error as Error).message}`, true);
    }
    this.refreshMarks();
  }

  private setStatus(text: string, error = false): void {
    this.status.textContent = text;
    this.status.classList.toggle('te-error', error);
  }

  private async loadInfo(): Promise<void> {
    try {
      const { root } = (await (await fetch(INFO_URL)).json()) as { root: string };
      this.foot.append(el('p', 'te-root', `저장 폴더: ${root}`));
    } catch {
      this.setStatus('저장 경로(/__tuning/)가 없다. 개발 서버(npm run dev)에서 연다.', true);
    }
  }
}

const isBright = (value: Value): boolean => Array.isArray(value) && value.some((c) => c > 1);

const numberStep = (param: Param): number | undefined => {
  if (param.type === 'number') return param.step ?? autoStep(param.min, param.max);
  if (param.type === 'vec2' || param.type === 'vec3' || param.type === 'vec4') {
    if (param.step !== undefined) return param.step;
    if (param.min !== undefined && param.max !== undefined) return autoStep(param.min, param.max);
    return 0.001;
  }
  return undefined;
};

const sameAsDefault = (tuning: Tuning, pageId: string, key: string): boolean => {
  const a = tuning.get(pageId, key) as Value;
  const b = tuning.defaultOf(pageId, key);
  return Array.isArray(a) && Array.isArray(b) ? a.every((c, i) => c === b[i]) : a === b;
};
