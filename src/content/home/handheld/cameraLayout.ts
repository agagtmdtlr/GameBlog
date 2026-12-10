import type { LayoutData } from '../../../lib/sceneObjects';
import type { ShaderPage } from '../../../lib/tuning';
import { fitDistance, fitPointsDistance } from './layout';
import LAYOUT_DATA from './layout.json';
import { DESK_LAYOUT_FILE } from './deskLayout';

/**
 * 메인 페이지 카메라 구도 규칙 (결정 L5 docs/analysis/layoutApp.md, docs/analysis/home.md).
 * 값은 배치 파일 `layout.json`의 `camera`에 두고 튜닝 `camera` 페이지로 바꾼다. 자리는 값이 아니라 규칙이다:
 * 화면 비율마다 게임기가 잘리지 않는 거리(`fitDistance`·`fitPointsDistance`)를 구한 뒤 이 값으로 옮기고 키운다.
 * 손떨림·포인터 고개(튜닝 `handheldCamera`)는 이 구도 위에 얹힌다. GPU·DOM 없음.
 */
export interface CameraRule {
  /** 세로 시야각 (도) */
  readonly fovY: number;
  /** 겨누는 곳을 옮기는 값 (월드 x·y). 가로 화면은 몸체 가운데 조금 아래, 세로 화면은 윤곽 가운데에서 이만큼 옮긴다 */
  readonly shift: readonly [number, number];
  /** 맞춘 거리의 배수. 1보다 크면 멀어져 둘레가 더 보인다 */
  readonly distance: number;
  /** 숙임 각 (도). 겨누는 곳 둘레로 카메라를 위(+)·아래(-)로 돌린다. 0이면 정면 */
  readonly pitch: number;
  /** 세로로 긴 화면에서 게임기 윤곽이 화면 가로를 채우는 몫 */
  readonly portraitFill: number;
}

/** 튜닝 페이지 (값 범위). 기본값은 옮기기 전 상수 그대로다 */
const PARAMS = {
  fovY: { type: 'number', default: 26, min: 10, max: 60, step: 0.5, label: '세로 시야각 (°)', help: '작을수록 망원처럼 납작하게 보인다. 거리는 게임기가 들어오게 다시 맞춘다' },
  shift: { type: 'vec2', default: [0, 0], min: -4, max: 4, step: 0.01, label: '겨누는 곳 옮기기', help: '월드 x·y (게임기 높이가 약 0.75). 모든 화면 비율에서 같은 만큼 옮긴다' },
  distance: { type: 'number', default: 1, min: 0.6, max: 2.5, step: 0.01, label: '거리 배수', help: '1이면 게임기가 화면에 꼭 맞는 거리. 1보다 작으면 가장자리가 잘린다' },
  pitch: { type: 'number', default: 0, min: -35, max: 35, step: 0.5, label: '숙임 각 (°)', help: '+면 카메라가 위로 올라가 내려다본다' },
  portraitFill: { type: 'number', default: 0.94, min: 0.5, max: 1, step: 0.01, label: '세로 화면 채우기', help: '세로로 긴 화면(휴대폰)에서 게임기 윤곽이 화면 가로를 채우는 몫' },
} as const;

const KEYS = Object.keys(PARAMS) as (keyof CameraRule)[];

/** 배치 파일의 `camera`를 읽어 검사한다. 잘못되면 어느 값인지 적어 예외 */
export function readCameraRule(data: unknown): CameraRule {
  const camera = (data as { camera?: unknown })?.camera;
  if (typeof camera !== 'object' || camera === null || Array.isArray(camera)) throw new Error('배치 파일 camera: 객체여야 한다');
  const raw = camera as Record<string, unknown>;
  const extra = Object.keys(raw).filter((k) => !(KEYS as string[]).includes(k));
  if (extra.length > 0) throw new Error(`배치 파일 camera: 모르는 값 (${extra.join(', ')})`);
  const out: Record<string, unknown> = {};
  for (const key of KEYS) {
    const param = PARAMS[key];
    const value = raw[key];
    const numbers = param.type === 'vec2' ? value : [value];
    const ok =
      Array.isArray(numbers) &&
      numbers.length === (param.type === 'vec2' ? 2 : 1) &&
      numbers.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= param.min && n <= param.max);
    if (!ok) throw new Error(`배치 파일 camera.${key}: ${param.min}~${param.max}의 ${param.type === 'vec2' ? '수 두 개' : '수'}여야 한다`);
    out[key] = value;
  }
  return out as unknown as CameraRule;
}

/** 배치 파일에 적힌 카메라 구도 */
export const CAMERA_RULE = readCameraRule(LAYOUT_DATA);

/** 튜닝 `camera` 페이지: 값은 배치 파일 `camera`에 저장한다 (같은 파일을 쓰는 `objects` 페이지와 한 내용으로) */
export function cameraPage(): ShaderPage {
  return {
    label: '카메라 구도',
    placement: true,
    store: {
      file: DESK_LAYOUT_FILE,
      saved: { ...CAMERA_RULE },
      write: (values, base) => {
        const data = (base as LayoutData | undefined) ?? (LAYOUT_DATA as unknown as LayoutData);
        const out = { ...data, camera: Object.fromEntries(KEYS.map((key) => [key, values[key]])) };
        readCameraRule(out);
        return out;
      },
    },
    params: PARAMS,
  };
}

/** 지금 구도의 카메라 자리 (월드). 카메라는 `position`에서 `target`을 본다 */
export interface CameraFrame {
  readonly position: [number, number, number];
  readonly target: [number, number, number];
}

/**
 * 화면 비율에 맞춘 구도. 가로 화면은 몸체를 감싼 공(`radius`)이 들어오게, 세로로 긴 화면은 윤곽(`outline`, 월드 xyz 배열)이
 * 화면 가로를 `portraitFill`만큼 채우게(공보다 멀어지지 않게) 거리를 맞추고, 규칙 값으로 옮기고 키우고 숙인다.
 */
export function frameCamera(
  rule: CameraRule,
  aspect: number,
  body: { readonly radius: number; readonly aim: readonly [number, number]; readonly outline: ArrayLike<number>; readonly outlineCenter: readonly [number, number] },
): CameraFrame {
  const fovY = (rule.fovY * Math.PI) / 180;
  let distance = fitDistance(body.radius, fovY, aspect);
  let [x, y] = body.aim;
  if (aspect < 1) {
    [x, y] = body.outlineCenter;
    distance = Math.min(distance, fitPointsDistance(body.outline, x, y, fovY, aspect, rule.portraitFill));
  }
  x += rule.shift[0];
  y += rule.shift[1];
  distance *= rule.distance;
  const pitch = (rule.pitch * Math.PI) / 180;
  return { position: [x, y + Math.sin(pitch) * distance, Math.cos(pitch) * distance], target: [x, y, 0] };
}
