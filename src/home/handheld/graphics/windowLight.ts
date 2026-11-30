import { CanvasTexture, LinearFilter, type Material, Matrix4, Vector3 } from 'three';
import type { LightMask } from '../../../lib/shading';
import { DUSK } from './duskRoom';

/**
 * 창 틈새로만 드는 햇빛 (2026-11-30 사용자 요청): 커튼이 조금 벌어진 창의 블라인드 틈으로 노을빛이 들어와
 * 게임기와 책상 위에 사선 빛줄기를 드리운다. 나머지는 해가 들지 않아 방 빛(환경 맵)만 받는다.
 *
 * 빛 가림 그림을 해 방향으로 곧게 비춘다 (직사광이라 창에서 멀어져도 무늬 크기가 같다).
 * 그림 자리 u는 해 방향에 수직인 가로, v는 그에 수직인 세로이고, 한 변이 `field` 월드 단위다.
 */
export const WINDOW_LIGHT = {
  /** 빛 가림 그림 한 변이 덮는 월드 길이 (게임기 너비 1) */
  field: 8,
  /** 무늬를 해 방향 둘레로 돌리는 각 (라디안). 빛줄기가 게임기를 비스듬히 가로지르게 한다. */
  turn: 0.32,
  /** 그림 가운데가 지나는 월드 자리 (게임기 화면 근처) */
  center: new Vector3(-0.05, 0.05, 0),
  /** 커튼 사이 틈 (그림 u 자리, 0~1) */
  gap: { from: 0.485, to: 0.565 },
  /** 블라인드 날개 사이 틈: 한 주기(그림 v 길이)와 그중 열린 몫 */
  slat: { period: 0.045, open: 0.55 },
  /** 창살 (그림 u 자리와 굵기) */
  mullion: { at: 0.5175, width: 0.006 },
  /** 무늬 가장자리 흐림 (그림 픽셀, 1024 기준). 창이 멀어 반그림자가 진다. */
  blur: 3,
  /** 해가 들지 않는 곳에서 잡지(조명을 받지 않는 그림)가 받는 밝기 몫과, 빛줄기 안에서 더 밝아지는 몫 */
  unlitShade: 0.4,
  unlitBoost: 0.2,
} as const;

const SIZE = 1024;

function drawWindowMask(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.filter = `blur(${WINDOW_LIGHT.blur}px)`;
  ctx.fillStyle = '#fff';
  const { gap, slat, mullion } = WINDOW_LIGHT;
  const x0 = gap.from * SIZE;
  const x1 = gap.to * SIZE;
  const period = slat.period * SIZE;
  for (let y = 0; y < SIZE; y += period) ctx.fillRect(x0, y, x1 - x0, period * slat.open);
  ctx.fillStyle = '#000';
  ctx.fillRect((mullion.at - mullion.width / 2) * SIZE, 0, mullion.width * SIZE, SIZE);
  return canvas;
}

let mask: LightMask | null = null;

/** 게임기·책상이 함께 쓰는 창 틈새 빛 가림 그림 (처음 부를 때 만든다). */
export function windowLightMask(): LightMask {
  if (mask) return mask;
  const texture = new CanvasTexture(drawWindowMask());
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;

  // 해 방향에 수직인 두 축을 잡고 해 방향 둘레로 `turn`만큼 돌린다.
  const d = DUSK.sunDirection.clone().normalize();
  const across = new Vector3(0, 1, 0).cross(d).normalize();
  const up = d.clone().cross(across).normalize();
  const c = Math.cos(WINDOW_LIGHT.turn);
  const s = Math.sin(WINDOW_LIGHT.turn);
  const u = across.clone().multiplyScalar(c).addScaledVector(up, s);
  const v = across.clone().multiplyScalar(-s).addScaledVector(up, c);
  const k = 1 / WINDOW_LIGHT.field;
  const o = WINDOW_LIGHT.center;
  const matrix = new Matrix4().set(
    u.x * k, u.y * k, u.z * k, 0.5 - u.dot(o) * k,
    v.x * k, v.y * k, v.z * k, 0.5 - v.dot(o) * k,
    0, 0, 0, 0,
    0, 0, 0, 1,
  );
  mask = { texture, matrix };
  return mask;
}

/**
 * three.js 기본 재질(그림자 판 `ShadowMaterial`, 조명을 받지 않는 `MeshBasicMaterial`)에 창 틈새 빛 무늬를 입힌다.
 * - `shadow`: 해가 드는 곳에서만 그림자가 진다 (해가 안 드는 곳은 이미 어둡다).
 * - `unlit`: 해가 안 드는 곳은 `unlitShade`만큼 어둡고, 빛줄기 안은 `1 + unlitBoost`만큼 밝다.
 */
export function maskWithWindowLight<T extends Material>(material: T, mode: 'shadow' | 'unlit'): T {
  const { texture, matrix } = windowLightMask();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLightMask = { value: texture };
    shader.uniforms.uLightMaskMatrix = { value: matrix };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vMaskWorld;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMaskWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const apply =
      mode === 'shadow'
        ? 'gl_FragColor.a *= windowLight;'
        : `gl_FragColor.rgb *= mix(${WINDOW_LIGHT.unlitShade.toFixed(3)}, ${(1 + WINDOW_LIGHT.unlitBoost).toFixed(3)}, windowLight);`;
    const end = shader.fragmentShader.lastIndexOf('}');
    shader.fragmentShader =
      'uniform sampler2D uLightMask;\nuniform mat4 uLightMaskMatrix;\nvarying vec3 vMaskWorld;\n' +
      shader.fragmentShader.slice(0, end) +
      `  vec2 maskUv = (uLightMaskMatrix * vec4(vMaskWorld, 1.0)).xy;
  float windowLight = texture2D(uLightMask, clamp(maskUv, 0.0, 1.0)).r
    * step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
  ${apply}
` +
      shader.fragmentShader.slice(end);
  };
  material.customProgramCacheKey = () => `window-light-${mode}`;
  return material;
}
