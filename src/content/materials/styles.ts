import type { CameraView } from '../../runtime/frame';

/** 재질 스타일 아홉 가지의 번호 (docs/plans/materialStyles.md) */
export type MaterialStyleId = 'frosted' | 'quicksand' | 'cathode' | 'titanium' | 'clay' | 'aurora' | 'sunset' | 'jelly' | 'toon';

export interface MaterialStyle {
  readonly id: MaterialStyleId;
  /** 영어 이름 (그림 속 이름표) */
  readonly label: string;
  /** 몸 모양: 구 또는 둥근 큐브 */
  readonly shape: 'sphere' | 'cube';
}

/** 격자 차례(왼쪽 위부터 가로로)로 적은 아홉 스타일 */
export const MATERIAL_STYLES: readonly MaterialStyle[] = [
  { id: 'frosted', label: 'Frosted Membrane', shape: 'sphere' },
  { id: 'quicksand', label: 'Quicksand Glow', shape: 'sphere' },
  { id: 'cathode', label: 'Cathode Tube', shape: 'cube' },
  { id: 'titanium', label: 'Brushed Titanium', shape: 'sphere' },
  { id: 'clay', label: 'Clay Blank', shape: 'cube' },
  { id: 'aurora', label: 'Aurora Edge', shape: 'sphere' },
  { id: 'sunset', label: 'Sunset Neon', shape: 'cube' },
  { id: 'jelly', label: 'Jelly Squish', shape: 'sphere' },
  { id: 'toon', label: 'Toon Shade', shape: 'cube' },
];

export const GRID_COLUMNS = 3;
/** 칸 사이 간격 (월드 단위) */
export const GRID_SPACING = 3.4;
/** 큐브 몸(둥근 큐브)의 한 변과 모서리 반지름 */
export const CUBE_SIZE = 1.75;
export const CUBE_RADIUS = 0.5;
/** 카메라가 격자 가운데 앞에서 떨어진 거리 */
const CAMERA_DISTANCE = 20;
/** 격자 가장자리 바깥 여백까지 포함한 반 크기 */
const HALF_EXTENT = GRID_SPACING * 1.5 + 0.2;

/** `index`번 칸의 가운데 (격자는 x·y 평면, 가운데가 원점, 위 행이 앞쪽 번호) */
export function cellCenter(index: number): [number, number, number] {
  const col = index % GRID_COLUMNS;
  const row = Math.floor(index / GRID_COLUMNS);
  const rows = Math.ceil(MATERIAL_STYLES.length / GRID_COLUMNS);
  return [(col - (GRID_COLUMNS - 1) / 2) * GRID_SPACING, ((rows - 1) / 2 - row) * GRID_SPACING, 0];
}

/** 이름표 한 장의 크기 (월드 단위). 가로는 칸 간격보다 좁아 옆 칸 이름표와 닿지 않는다 */
export const LABEL_SIZE = { width: 2.9, height: 0.36 } as const;
/** 이름표 가운데의 칸 가운데로부터 높이: 몸(반지름 1)과 둘레 빛 껍데기(1.22배) 위, 윗칸 몸 아래 */
export const LABEL_LIFT = 1.55;

/** `index`번 칸 이름표의 가운데. 칸은 돌지만 이름표는 돌지 않고 카메라를 본다 */
export function labelCenter(index: number): [number, number, number] {
  const [x, y, z] = cellCenter(index);
  return [x, y + LABEL_LIFT, z];
}

/** 이름표 그림(아홉 줄을 세로로 쌓은 한 장)에서 `index`번 줄의 uv 범위 [아래 v, 위 v]. 첫 줄이 그림 맨 위다 */
export function labelRowV(index: number, count = MATERIAL_STYLES.length): [number, number] {
  return [1 - (index + 1) / count, 1 - index / count];
}

/** 이름표 앞의 번호 (01 ~ 09) */
export function labelNumber(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/** 고정 카메라: 격자 전체가 가로·세로 어느 비율에서도 다 들어오게 시야각을 맞춘다. `aspect`는 가로:세로 */
export function cameraView(aspect: number): CameraView {
  const half = Math.max(HALF_EXTENT, HALF_EXTENT / Math.max(0.1, aspect));
  return { position: [0, 0, CAMERA_DISTANCE], target: [0, 0, 0], up: [0, 1, 0], fovY: 2 * Math.atan(half / CAMERA_DISTANCE), near: 1, far: 100 };
}
