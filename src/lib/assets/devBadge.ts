/**
 * 개발 서버에서만: 로컬 시험 자리(`.assets/local/`)의 파일을 쓰는 중이면 화면 왼쪽 아래에 이름을 띄운다.
 * 고친 리소스를 확정(`npm run assets:promote`)하는 것을 잊지 않게 한다 (docs/plans/assetEditing.md "①").
 */
export interface LocalAssetStatus {
  readonly id: string;
  readonly ext: string;
  readonly state: 'unlisted' | 'draft' | 'changed' | 'promoted';
  readonly merged: boolean;
}

export interface AssetStatusResponse {
  readonly home: string;
  readonly branch: string | null;
  readonly local: readonly LocalAssetStatus[];
  readonly draftsWithoutFile: readonly string[];
}

export const STATUS_URL = '/__assets/_status';

export async function fetchAssetStatus(): Promise<AssetStatusResponse | null> {
  try {
    const response = await fetch(STATUS_URL, { cache: 'no-store' });
    return response.ok ? ((await response.json()) as AssetStatusResponse) : null;
  } catch {
    return null;
  }
}

/** 표시할 글. 확정·병합까지 끝난 파일(main 목록과 같음)은 빼고, 없으면 null */
export function badgeText(status: AssetStatusResponse): string | null {
  const shown = status.local.filter((item) => !item.merged);
  if (shown.length === 0) return null;
  return `로컬 리소스 ${shown.length}: ${shown.map((item) => item.id).join(', ')}`;
}

export async function showLocalAssetBadge(): Promise<void> {
  const status = await fetchAssetStatus();
  const text = status && badgeText(status);
  if (!status || !text) return;
  const badge = document.createElement('div');
  badge.className = 'dev-asset-badge';
  badge.textContent = text;
  badge.title =
    `개발 서버가 R2 대신 로컬 시험 자리(${status.home}\\local)의 파일을 쓰는 중이다. 배포본에는 아직 없다.\n` +
    '확정: 작업 브랜치에서 npm run assets:promote -- <이름>. 되돌리기: 그 파일을 지운다. 상태: npm run assets:status';
  Object.assign(badge.style, {
    position: 'fixed',
    left: '8px',
    bottom: '8px',
    zIndex: '2147483000',
    padding: '3px 8px',
    font: '12px/1.4 system-ui, sans-serif',
    color: '#1b1300',
    background: 'rgba(255, 196, 0, 0.92)',
    borderRadius: '4px',
    boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
    maxWidth: '60vw',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.append(badge);
}
