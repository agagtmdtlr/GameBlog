import { Color, Matrix4, Mesh, Vector3, type Camera, type Object3D } from 'three';
import { homeNodeShaders, } from './pbr';
import { SCREEN_LIGHTS } from './screenLight';
import { SCREEN_SHADOW } from './screenShadow';
import { windowLightMask } from './windowLight';
import { TUNED } from '../tuning';

/**
 * 공기 중에 떠다니는 먼지 (2026-12-01 사용자 요청): 책상 위 공간에 작은 먼지 알갱이를 흩어 두고 천천히 떠돌게 한다.
 * 창 틈새 빛줄기(`windowLight.ts`)를 지나는 먼지는 노을빛으로, 모니터 화면 앞 먼지는 화면 빛(`screenLight.ts`)의 색으로 반짝인다
 * (2026-12-17 사용자 요청). 둘 다 닿지 않는 먼지는 거의 보이지 않는다.
 *
 * 자리는 눕힌 책상 판 좌표(x·y는 판 위, z는 판에서 위로)다. 움직임은 셰이더가 시간으로 계산하고,
 * 상자 밖으로 나간 먼지는 반대쪽으로 돌아 들어온다 (상자 가장자리에서는 옅어져 튀지 않는다).
 * 상자는 화면 크기가 바뀔 때 `fit`이 카메라 시야 중 초점 깊이 구간 전체를 덮게 맞춘다 (2026-12-12 사용자 요청: 먼지가 화면 전체에).
 * 먼지 자리는 상자 안 비율(0~1)로 두어 상자가 바뀌어도 고루 퍼진다.
 */
export const DUST_MOTES = {
  /**
   * 먼지를 장면에 넣을지 (2026-12-18 사용자 요청: 나중에 다듬어 다시 넣기로 하고 지금은 뺀다).
   * 끄면 `handheldView.ts`가 먼지를 만들지 않아 그리기·프레임마다 갱신 비용이 없다. 다시 넣으려면 `true`로 바꾼다.
   */
  enabled: false,
  /** 먼지 수 */
  count: 4000,
  /**
   * `fit` 전 처음 상자 (책상 판 좌표, 게임기 너비 1). z는 책상 면에서 위로 잰 높이.
   * `fit`이 맞춘 상자도 바닥은 `box.z[0]` 아래로 내려가지 않는다.
   */
  box: { x: [-1.1, 1.1], y: [-1.3, 1.1], z: [0.02, 1.2] },
  /** `fit`이 시야를 잴 때 화면 가장자리 밖으로 더 넓히는 몫 (손에 든 카메라 흔들림 여유) */
  fitMargin: 0.1,
  /** 먼지 크기 범위 (월드 길이). 메인 카메라(거리 약 23)에서 내부 해상도로 1.5~4px가 되게 키웠다 (2026-12-17, 전 값 0.008~0.024는 1px도 안 돼 사라졌다) */
  size: [0.04, 0.11],
  /** 화면에서 먼지 한 알의 최소 크기 (px). 이보다 작으면 깜빡이며 사라진다. */
  minPixels: 2,
  /** 한쪽으로 흐르는 빠르기 (월드/초, 책상 판 좌표). 방 공기가 천천히 오르며 창 반대쪽으로 흐른다. */
  drift: [0.012, -0.006, 0.01],
  /** 제자리에서 흔들리는 폭 (월드)과 빠르기 (rad/초) */
  wobble: { amplitude: 0.05, speed: 0.35 },
  /** 빛줄기 안 먼지 색 (sRGB, 노을빛)과 세기 */
  litColor: new Color(1, 0.78, 0.52),
  litIntensity: 2.2,
  /** 빛줄기 밖 먼지 세기 (방 빛만 받아 아주 옅다) */
  shadeIntensity: 0.08,
  /** 이보다 옅은 먼지 픽셀은 그리지 않는다 */
  minStrength: 0.05,
  /** 먼지가 돌며 빛을 받았다 놓쳤다 하는 반짝임의 깊이 (0~1)와 빠르기 (rad/초) */
  twinkle: { depth: 0.55, speed: 1.6 },
  /**
   * 초점(액정)과의 디옵터 차이(`|1 - 초점 거리 / 먼지 거리|`)가 `from`을 넘는 먼지부터 옅어져 `to`에서 사라진다.
   * 피사계 심도가 크게 흐린 먼지는 점박이 원판으로 번져 보여서 뺀다. 흐림과 같은 잣대라 카메라가 가까운 세로 화면에도 맞는다.
   */
  focusFade: { from: 0.05, to: 0.12 },
} as const;

/** 먼지를 비추는 판 광원: 모니터 화면만 (그림자를 드리우는 앞쪽 빛들). 천장 등은 방 전체 먼지를 하얗게 밝혀서 뺀다 */
const DUST_PANELS = { ...SCREEN_LIGHTS, count: SCREEN_SHADOW.count };

/** 화면 빛을 받은 먼지의 밝기 배수 (튜닝 `screenLight.dustGlow`). 재질이 그리기마다 읽는다 */
const SCREEN_GAIN = {
  get value(): number {
    return TUNED.screenLight.dustGlow;
  },
  set value(_: number) {
    // 값은 튜닝에서만 바꾼다
  },
};

export interface DustMotes {
  readonly points: Object3D;
  /** 흐른 시간(초)과 카메라에서 초점(액정)까지의 시선 방향 거리를 넘긴다. */
  update(seconds: number, focusDistance: number): void;
  /** 그림 버퍼 높이(px)와 세로 시야각(rad)이 바뀌면 부른다. 먼지의 화면 크기를 맞춘다. */
  resize(bufferHeight: number, fovY: number): void;
  /**
   * 먼지 상자를 카메라 시야 중 초점 깊이 구간(`focusFade.to`까지 보이는 깊이)을 다 덮게 맞춘다.
   * `focusDistance`는 카메라 시선 방향으로 잰 초점 거리다. 카메라와 먼지가 든 판의 행렬이 최신이어야 한다.
   */
  fit(camera: Camera, focusDistance: number): void;
}

/** 시야 모서리 (NDC x·y)와 그 시선 거리에서의 판 좌표를 모아 상자를 만든다 */
function frustumSliceBox(camera: Camera, parent: Object3D, near: number, far: number, margin: number) {
  const toLocal = new Matrix4().copy(parent.matrixWorld).invert().multiply(camera.matrixWorld);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const point = new Vector3();
  const edge = 1 + margin;
  for (const x of [-edge, edge])
    for (const y of [-edge, edge])
      for (const depth of [near, far]) {
        // 가까운 면 위 점을 시점 좌표로 되돌린 뒤 시선 거리 `depth`까지 늘린다.
        point.set(x, y, -1).applyMatrix4(camera.projectionMatrixInverse);
        point.multiplyScalar(depth / -point.z).applyMatrix4(toLocal);
        min.min(point);
        max.max(point);
      }
  return { min, max };
}

/** 책상 판(`table`)에 넣을 먼지 알갱이. `floorZ`는 책상 면의 판 좌표 높이다. */
export function createDustMotes(floorZ: number, random: () => number = Math.random): DustMotes {
  const { count, box, size } = DUST_MOTES;
  const boxMin = [box.x[0], box.y[0], floorZ + box.z[0]];
  const boxSize = [box.x[1] - box.x[0], box.y[1] - box.y[0], box.z[1] - box.z[0]];
  // 자리는 상자 안 비율(0~1). 셰이더가 `uBoxMin + position * uBoxSize`로 판 좌표를 만든다.
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] = random();
    // 작은 먼지가 많고 큰 먼지는 드물다.
    sizes[i] = size[0] + (size[1] - size[0]) * random() ** 2;
    for (let k = 0; k < 4; k++) seeds[i * 4 + k] = random();
  }
  const mask = windowLightMask();
  const uniforms = {
    uTime: { value: 0 },
    uScale: { value: 1 },
    uMinPixels: { value: DUST_MOTES.minPixels },
    uBoxMin: { value: boxMin },
    uBoxSize: { value: boxSize },
    uDrift: { value: DUST_MOTES.drift },
    uWobble: { value: [DUST_MOTES.wobble.amplitude, DUST_MOTES.wobble.speed] },
    uTwinkle: { value: [DUST_MOTES.twinkle.depth, DUST_MOTES.twinkle.speed] },
    uFocus: { value: 4 },
    uFocusFade: { value: [DUST_MOTES.focusFade.from, DUST_MOTES.focusFade.to] },
    uLightMask: { value: mask.texture },
    uLightMaskMatrix: { value: mask.matrix },
    uLitColor: { value: [DUST_MOTES.litColor.r, DUST_MOTES.litColor.g, DUST_MOTES.litColor.b] },
    uLitIntensity: { value: DUST_MOTES.litIntensity },
    uShadeIntensity: { value: DUST_MOTES.shadeIntensity },
    uMinStrength: { value: DUST_MOTES.minStrength },
    uScreenGain: SCREEN_GAIN,
  };
  // WebGPU 점은 1px로만 그려져 알갱이를 화면 크기로 키운 네모(실례)로 그린다
  const { createDustNodeMaterial, createDustQuadGeometry } = homeNodeShaders().dust;
  const points: Object3D = new Mesh(createDustQuadGeometry(positions, sizes, seeds), createDustNodeMaterial(uniforms, DUST_PANELS));
  points.name = 'dust-motes';
  // 흔들림·흐름으로 자리가 상자 안 어디로든 가므로 잘라 내지 않는다.
  points.frustumCulled = false;
  // 게임기·책상을 다 그린 뒤에 그려, 그 뒤에 있는 먼지는 깊이 검사로 가려지게 한다.
  // (먼지끼리 가리는 것은 알갱이가 작아 드러나지 않는다.)
  points.renderOrder = 1;

  return {
    points,
    update(seconds, focusDistance) {
      uniforms.uTime.value = seconds;
      uniforms.uFocus.value = focusDistance;
    },
    resize(bufferHeight, fovY) {
      uniforms.uScale.value = bufferHeight / (2 * Math.tan(fovY / 2));
    },
    fit(camera, focusDistance) {
      const parent = points.parent;
      if (!parent || !(focusDistance > 0)) return;
      // 초점에서 디옵터 차이가 `focusFade.to`인 깊이까지만 먼지가 보인다: d = f / (1 ± to).
      const reach = DUST_MOTES.focusFade.to;
      const near = focusDistance / (1 + reach);
      const far = focusDistance / Math.max(1 - reach, 0.05);
      const { min, max } = frustumSliceBox(camera, parent, near, far, DUST_MOTES.fitMargin);
      min.z = Math.max(min.z, floorZ + box.z[0]);
      if (max.z <= min.z) return;
      boxMin[0] = min.x;
      boxMin[1] = min.y;
      boxMin[2] = min.z;
      boxSize[0] = max.x - min.x;
      boxSize[1] = max.y - min.y;
      boxSize[2] = max.z - min.z;
    },
  };
}
