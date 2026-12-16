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

/** 고정 카메라: 격자 전체가 가로·세로 어느 비율에서도 다 들어오게 시야각을 맞춘다. `aspect`는 가로:세로 */
export function cameraView(aspect: number): CameraView {
  const half = Math.max(HALF_EXTENT, HALF_EXTENT / Math.max(0.1, aspect));
  return { position: [0, 0, CAMERA_DISTANCE], target: [0, 0, 0], up: [0, 1, 0], fovY: 2 * Math.atan(half / CAMERA_DISTANCE), near: 1, far: 100 };
}
