import { assetEntryOf, usedAssetIds } from '../lib/assets/assetUrl';
import { fetchAssetStatus, type AssetStatusResponse, type LocalAssetStatus } from '../lib/assets/devBadge';

/**
 * 편집기의 "리소스" 칸 (개발 서버에서만, docs/plans/assetEditing.md "②").
 * 이 콘텐츠가 부른 리소스를 보여 주고, 파일을 골라·끌어다 놓아 로컬 시험 자리(`.assets/local/`)에서 바꿔 보고,
 * 되돌리고, 확정(R2에 올리고 목록 고치기)한다. 확정은 작업 브랜치에서만 된다.
 */
const LOCAL_URL = '/__assets/_local/';
const PROMOTE_URL = '/__assets/_promote/';

/** 종류별 고를 수 있는 파일 */
const ACCEPT: Record<string, string> = {
  texture: '.png,.jpg,.jpeg,.webp,.avif,.gif,.svg,.ktx2,.hdr,.exr',
  model: '.glb,.gltf',
  video: '.mp4,.webm',
  audio: '.mp3,.ogg,.wav',
};

const STATE_TEXT: Record<LocalAssetStatus['state'], string> = {
  unlisted: '로컬 (목록에 없음)',
  draft: '초안 (확정해야 병합된다)',
  changed: '로컬 (고치는 중)',
  promoted: '로컬 (확정함, 병합 전)',
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const button = (text: string, title: string, onClick: () => void): HTMLButtonElement => {
  const node = el('button', 'te-action', text);
  node.type = 'button';
  node.title = title;
  node.addEventListener('click', onClick);
  return node;
};

async function readJson(response: Response): Promise<{ error?: string; [key: string]: unknown }> {
  try {
    return (await response.json()) as { error?: string };
  } catch {
    return { error: `HTTP ${response.status}` };
  }
}

/** 로컬 시험 자리에 파일을 쓴다. 실패하면 예외 */
export async function putLocalAsset(id: string, ext: string, body: Blob): Promise<string> {
  const response = await fetch(`${LOCAL_URL}${id}.${ext}`, { method: 'PUT', body });
  const result = await readJson(response);
  if (!response.ok) throw new Error(result.error ?? `HTTP ${response.status}`);
  return String(result.path ?? '');
}

const extensionOf = (name: string): string => /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() ?? '';

export class AssetSection {
  readonly root = el('details', 'te-presets te-assets');
  private readonly list = el('div', 'te-asset-list');

  constructor(
    /** 상태 줄에 알린다 */
    private readonly notify: (text: string, error?: boolean) => void,
    /** 다시 불러와야 보인다고 알린다 (다시 불러오기 단추) */
    private readonly needReload: () => void,
  ) {
    const summary = el('summary', undefined, '리소스');
    summary.title = '이 화면이 부른 리소스를 로컬 파일로 바꿔 보고 확정한다 (개발 서버)';
    this.root.append(summary, this.list);
    this.root.addEventListener('toggle', () => {
      if (this.root.open) void this.refresh();
    });
  }

  async refresh(): Promise<void> {
    const status = await fetchAssetStatus();
    if (!status) {
      this.list.replaceChildren(el('p', 'te-empty', '리소스 경로(/__assets/)가 없다. 개발 서버(npm run dev)에서 연다.'));
      return;
    }
    const local = new Map(status.local.map((item) => [item.id, item]));
    const ids = [...new Set([...usedAssetIds(), ...local.keys()])].sort();
    if (ids.length === 0) {
      this.list.replaceChildren(el('p', 'te-empty', '이 화면은 아직 리소스를 부르지 않았다.'));
      return;
    }
    this.list.replaceChildren(...ids.map((id) => this.row(id, local.get(id), status)));
    const where = el('p', 'te-root', `로컬 시험 자리: ${status.home}\\local`);
    this.list.append(where);
  }

  private row(id: string, local: LocalAssetStatus | undefined, status: AssetStatusResponse): HTMLElement {
    const entry = assetEntryOf(id);
    const kind = entry?.kind ?? 'texture';
    const row = el('div', 'te-asset');
    const name = el('div', 'te-asset-name');
    name.append(el('strong', undefined, id), el('span', 'te-asset-state', local ? (local.merged ? '로컬 (병합됨)' : STATE_TEXT[local.state]) : `R2 · ${kind}`));
    row.append(name);

    const input = el('input');
    input.type = 'file';
    input.accept = ACCEPT[kind] ?? '';
    input.hidden = true;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void this.replace(id, file);
      input.value = '';
    });
    const actions = el('div', 'te-actions');
    actions.append(input, button('바꾸기', '파일을 골라 로컬 시험 자리에 넣는다 (이 줄에 끌어다 놓아도 된다)', () => input.click()));
    if (local) {
      actions.append(button('되돌리기', '로컬 파일을 지워 목록(R2)의 버전으로 돌아간다', () => void this.revert(id)));
      const promote = button('확정', 'R2에 올리고 assets/manifest.json을 고친다 (작업 브랜치에서)', () => void this.promote(id));
      const onMain = status.branch === 'main' || status.branch === 'HEAD';
      promote.disabled = onMain || local.state === 'promoted' || local.state === 'unlisted';
      if (onMain) promote.title = 'main에서는 확정하지 않는다. 작업 브랜치 워크트리의 개발 서버에서 확정한다';
      actions.append(promote);
    }
    row.append(actions);

    row.addEventListener('dragover', (event) => {
      event.preventDefault();
      row.classList.add('te-asset-drop');
    });
    row.addEventListener('dragleave', () => row.classList.remove('te-asset-drop'));
    row.addEventListener('drop', (event) => {
      event.preventDefault();
      row.classList.remove('te-asset-drop');
      const file = event.dataTransfer?.files[0];
      if (file) void this.replace(id, file);
    });
    return row;
  }

  private async replace(id: string, file: File): Promise<void> {
    try {
      const path = await putLocalAsset(id, extensionOf(file.name), file);
      this.notify(`${id}를 로컬 파일로 바꿨다 (${path}). 다시 불러오면 보인다. 마음에 들면 확정한다.`);
      this.needReload();
    } catch (error) {
      this.notify(`바꾸지 못했다: ${(error as Error).message}`, true);
    }
    await this.refresh();
  }

  private async revert(id: string): Promise<void> {
    const response = await fetch(`${LOCAL_URL}${id}`, { method: 'DELETE' });
    const result = await readJson(response);
    if (!response.ok) this.notify(`되돌리지 못했다: ${result.error ?? response.status}`, true);
    else {
      this.notify(`${id}의 로컬 파일을 지웠다. 다시 불러오면 목록(R2)의 버전이 보인다.`);
      this.needReload();
    }
    await this.refresh();
  }

  private async promote(id: string): Promise<void> {
    this.notify(`${id} 확정하는 중 (R2에 올린다)…`);
    const response = await fetch(`${PROMOTE_URL}${id}`, { method: 'POST' });
    const result = await readJson(response);
    if (!response.ok) this.notify(`확정하지 못했다: ${result.error ?? response.status}`, true);
    else this.notify(`확정: ${id} → ${String(result.file)}. 바뀐 assets/manifest.json을 커밋한다. 로컬 파일은 병합 뒤 npm run assets:status -- --prune으로 지운다.`);
    await this.refresh();
  }
}
