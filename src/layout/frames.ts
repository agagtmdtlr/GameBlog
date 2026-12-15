/**
 * 추상화 보기의 비율 틀·안내선·평면도 계산 (docs/tools/abstractView.md). three.js·DOM 없음.
 */

/** 아래 띠에 나란히 놓을 PC 화면 비율 (가로 ÷ 세로). PC 전용 (2026-12-12): 메인 페이지는 늘 4:3 틀에 그린다 */
export const RATIOS = [
  { label: '4:3 메인 페이지 틀', aspect: 4 / 3 },
  { label: '16:9', aspect: 16 / 9 },
  { label: '16:10', aspect: 16 / 10 },
] as const;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * 띠(가로 `width`, 세로 `height`) 안에 비율 틀을 같은 높이로 나란히 놓는다. 틀 사이와 가장자리는 `gap`, 틀 위에는 이름 줄 `label`만큼 비운다.
 * 가로가 모자라면 높이를 줄인다. 틀 무리는 가로 가운데에 둔다.
 */
export function stripCells(width: number, height: number, aspects: readonly number[], gap = 10, label = 18): Rect[] {
  const total = aspects.reduce((sum, a) => sum + a, 0);
  const frameHeight = Math.max(0, Math.min(height - label - gap * 2, (width - gap * (aspects.length + 1)) / total));
  const used = total * frameHeight + gap * (aspects.length - 1);
  let x = (width - used) / 2;
  return aspects.map((aspect) => {
    const cell = { x, y: gap + label, width: aspect * frameHeight, height: frameHeight };
    x += cell.width + gap;
    return cell;
  });
}

/** 안전 여백: 틀 가장자리에서 짧은 변의 이 몫만큼 안쪽 */
export const SAFE_MARGIN = 0.05;

/** 구도 안내선: 삼분할 선(선분 넷)과 안전 여백 네모 (틀 안 픽셀) */
export function guideLines(rect: Rect): { thirds: [number, number, number, number][]; safe: Rect } {
  const { x, y, width: w, height: h } = rect;
  const thirds: [number, number, number, number][] = [
    [x + w / 3, y, x + w / 3, y + h],
    [x + (2 * w) / 3, y, x + (2 * w) / 3, y + h],
    [x, y + h / 3, x + w, y + h / 3],
    [x, y + (2 * h) / 3, x + w, y + (2 * h) / 3],
  ];
  const m = Math.min(w, h) * SAFE_MARGIN;
  return { thirds, safe: { x: x + m, y: y + m, width: w - 2 * m, height: h - 2 * m } };
}

/** 클립 공간 점(투영 뒤 x·y·w) → 틀 안 픽셀. 카메라 뒤(w ≤ 0)면 null */
export function clipToRect(clip: readonly [number, number, number, number], rect: Rect): [number, number] | null {
  const [cx, cy, , cw] = clip;
  if (cw <= 0) return null;
  return [rect.x + ((cx / cw + 1) / 2) * rect.width, rect.y + ((1 - cy / cw) / 2) * rect.height];
}

type V3 = readonly [number, number, number];

/**
 * 평면도 카메라: 판 가운데에서 법선 쪽으로, 반지름이 세로 시야각(rad)에 들어오는 거리만큼 물러나 내려다본다.
 * `minDistance`보다 가까우면 거기까지 더 물러난다 (판 위 높이 떠 있는 카메라 개체가 평면도 카메라 앞에 오게).
 */
export function planPose(plan: { center: V3; normal: V3; up: V3; radius: number }, fovY: number, minDistance = 0): { position: V3; target: V3; up: V3 } {
  const distance = Math.max(plan.radius / Math.tan(fovY / 2), minDistance);
  const [cx, cy, cz] = plan.center;
  const [nx, ny, nz] = plan.normal;
  return { position: [cx + nx * distance, cy + ny * distance, cz + nz * distance], target: plan.center, up: plan.up };
}
