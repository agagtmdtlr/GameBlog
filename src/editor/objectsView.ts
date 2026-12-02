import {
  boxSize,
  hitsAlongRay,
  nextPick,
  projectBoxEdges,
  rayFromScreen,
  type Bounds,
  type EditableObject,
  type EditScene,
} from '../lib/editable';

/** 이만큼(px) 넘게 움직이면 누르기가 아니라 끌기로 본다 */
const CLICK_SLOP = 4;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const fixed = (n: number) => (Math.abs(n) < 1e-9 ? '0' : n.toFixed(3));

/**
 * 편집기의 오브젝트 모드 (docs/plans/contentEditor.md "5.2", 단계 2): 콘텐츠가 올린 편집 장면(`lib/editable`)의 오브젝트를
 * 목록과 화면에서 고른다. 모드가 켜진 동안 콘텐츠 캔버스 위에 투명한 겹 캔버스를 덮어 누르기를 받고(콘텐츠로 가지 않는다),
 * 마우스가 가리키는 것과 고른 것의 경계 상자를 그린다. 같은 자리를 다시 누르면 뒤에 겹친 것을 고른다.
 */
export class ObjectsView {
  readonly root = el('section', 'te-objects');
  private readonly list = el('div', 'te-object-list');
  private readonly info = el('div', 'te-object-info');
  private readonly overlay = el('canvas', 'te-overlay');
  private scene: EditScene | null = null;
  private selected: string | null = null;
  private hovered: string | null = null;
  private active = false;
  private frame = 0;
  private down: { x: number; y: number } | null = null;
  /** 목록 단추 (id → 단추). 보이는지·고른 것 표시를 매 프레임 맞춘다 */
  private buttons = new Map<string, HTMLButtonElement>();

  constructor(
    private readonly onSelect: (id: string | null) => void,
    private readonly setStatus: (text: string, error?: boolean) => void,
  ) {
    this.root.append(el('p', 'te-chain-help', '왼쪽 화면이나 목록에서 고른다. 같은 자리를 다시 누르면 뒤에 겹친 것, Esc는 고르기 풀기.'), this.list, this.info);
    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      this.down = { x: event.clientX, y: event.clientY };
      event.preventDefault();
    });
    this.overlay.addEventListener('pointerup', (event) => {
      const down = this.down;
      this.down = null;
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) return;
      const hits = this.hitsAt(event.clientX, event.clientY);
      this.select(nextPick(hits, this.selected));
      if (hits.length > 1) this.setStatus(`여기 겹친 것 ${hits.length}개. 다시 누르면 다음 것을 고른다.`);
    });
    this.overlay.addEventListener('pointermove', (event) => {
      this.hovered = this.hitsAt(event.clientX, event.clientY)[0] ?? null;
      this.overlay.style.cursor = this.hovered ? 'pointer' : '';
    });
    this.overlay.addEventListener('pointerleave', () => (this.hovered = null));
    // 겹 캔버스의 입력은 콘텐츠·창으로 가지 않는다.
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mousemove', 'click', 'wheel', 'touchstart', 'touchmove', 'contextmenu']) {
      this.overlay.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  get selection(): string | null {
    return this.selected;
  }

  /** 콘텐츠의 편집 장면을 붙인다 (없으면 빈 목록). 고른 것이 새 장면에 없으면 푼다. */
  attach(scene: EditScene | null, wanted: string | null = this.selected): void {
    this.scene = scene;
    this.renderList();
    const ids = new Set(scene?.objects().map((o) => o.id) ?? []);
    this.selected = wanted && ids.has(wanted) ? wanted : null;
    this.renderInfo();
  }

  /** 모드를 켜고 끈다. 켜면 겹 캔버스를 덮고 그리기 고리를 돈다. */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      document.body.append(this.overlay);
      const loop = () => {
        this.draw();
        this.frame = requestAnimationFrame(loop);
      };
      loop();
    } else {
      cancelAnimationFrame(this.frame);
      this.overlay.remove();
      this.hovered = null;
    }
  }

  select(id: string | null): void {
    if (id === this.selected) return;
    this.selected = id;
    this.renderInfo();
    this.onSelect(id);
  }

  dispose(): void {
    this.setActive(false);
    this.root.remove();
  }

  private objects(): readonly EditableObject[] {
    return this.scene?.objects() ?? [];
  }

  private boxes(): Map<string, Bounds | null> {
    return new Map(this.objects().map((o) => [o.id, o.bounds()]));
  }

  /** 화면 좌표(client px)에서 닿는 오브젝트 id, 가까운 것부터 */
  private hitsAt(clientX: number, clientY: number): string[] {
    const canvas = this.scene?.canvas();
    const viewProjection = this.scene?.viewProjection();
    if (!canvas || !viewProjection) return [];
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return [];
    const ray = rayFromScreen(viewProjection, ((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
    return ray ? hitsAlongRay(ray, this.boxes()) : [];
  }

  private renderList(): void {
    this.list.replaceChildren();
    this.buttons.clear();
    const objects = this.objects();
    if (objects.length === 0) {
      this.list.append(el('p', 'te-empty', this.scene ? '고를 오브젝트가 없다.' : '이 콘텐츠는 아직 오브젝트를 올리지 않았다.'));
      return;
    }
    let group: string | undefined;
    for (const object of objects) {
      if (object.group !== group) {
        group = object.group;
        if (group) this.list.append(el('p', 'te-object-group', group));
      }
      const item = el('button', 'te-object-item', object.label);
      item.type = 'button';
      item.title = object.id;
      item.addEventListener('click', () => this.select(object.id));
      this.buttons.set(object.id, item);
      this.list.append(item);
    }
  }

  private renderInfo(): void {
    for (const [id, item] of this.buttons) item.classList.toggle('te-on', id === this.selected);
    const object = this.objects().find((o) => o.id === this.selected);
    if (!object) {
      this.info.replaceChildren(el('p', 'te-chain-help', '고른 것 없음'));
      return;
    }
    const box = object.bounds();
    const rows: [string, string][] = [
      ['id', object.id],
      ['무리', object.group ?? '-'],
    ];
    if (box) {
      const { size, center } = boxSize(box);
      rows.push(['가운데', center.map(fixed).join(', ')], ['크기', size.map(fixed).join(' × ')]);
    } else {
      rows.push(['상자', '지금 보이지 않는다']);
    }
    const table = el('dl', 'te-object-facts');
    for (const [name, value] of rows) table.append(el('dt', undefined, name), el('dd', undefined, value));
    this.info.replaceChildren(el('strong', 'te-object-title', object.label), table, el('p', 'te-chain-help', '옮기기·돌리기·크기는 다음 단계에서 붙는다.'));
  }

  /** 겹 캔버스를 콘텐츠 캔버스에 맞추고 가리킨 것·고른 것의 상자를 그린다. */
  private draw(): void {
    const canvas = this.scene?.canvas() ?? null;
    const viewProjection = this.scene?.viewProjection() ?? null;
    const overlay = this.overlay;
    if (!canvas) {
      overlay.style.display = 'none';
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    Object.assign(overlay.style, { display: '', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    const context = overlay.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    if (!viewProjection) return;
    const boxes = this.boxes();
    for (const [id, item] of this.buttons) item.disabled = !boxes.get(id);
    const stroke = (id: string | null, color: string, lineWidth: number, dash: number[]) => {
      const box = id ? boxes.get(id) : null;
      if (!box) return null;
      const lines = projectBoxEdges(box, viewProjection, width, height);
      context.save();
      context.strokeStyle = color;
      context.lineWidth = lineWidth * ratio;
      context.setLineDash(dash.map((d) => d * ratio));
      context.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        context.moveTo(x0, y0);
        context.lineTo(x1, y1);
      }
      context.stroke();
      context.restore();
      return lines;
    };
    if (this.hovered !== this.selected) stroke(this.hovered, 'rgba(255, 255, 255, 0.85)', 1, [4, 3]);
    const lines = stroke(this.selected, '#ffcf5a', 2, []);
    const object = this.objects().find((o) => o.id === this.selected);
    if (lines?.length && object) {
      // 이름표: 상자 그림의 왼쪽 위
      const x = Math.max(4 * ratio, Math.min(...lines.flatMap(([a, , c]) => [a, c])));
      const y = Math.max(16 * ratio, Math.min(...lines.flatMap(([, b, , d]) => [b, d])) - 6 * ratio);
      context.font = `${12 * ratio}px system-ui, sans-serif`;
      const text = object.label;
      const w = context.measureText(text).width + 8 * ratio;
      context.fillStyle = 'rgba(30, 31, 36, 0.85)';
      context.fillRect(x, y - 14 * ratio, w, 18 * ratio);
      context.fillStyle = '#ffcf5a';
      context.fillText(text, x + 4 * ratio, y);
    }
  }
}
