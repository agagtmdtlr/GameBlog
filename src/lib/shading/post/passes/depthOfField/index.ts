import { Vector2 } from 'three';
import fragment from './depthOfField.frag?raw';
import { bindPassIO, createPassMaterial, FullscreenQuad } from '../../fullscreen';
import type { ScreenPass } from '../../screenPass';
import type { DepthOfFieldValues } from './params';

export { DEPTH_OF_FIELD_PARAMS, type DepthOfFieldValues } from './params';

/** 피사계 심도 모듈. 콘텐츠가 매 프레임 초점 구간을 넣는다. */
export interface DepthOfFieldPass extends ScreenPass {
  /** 선명한 구간: 카메라 시선 방향으로 잰 가장 가까운·먼 거리 (월드 단위) */
  setFocus(near: number, far: number): void;
  /** 흐림 반지름에 곱한다 (시야각을 넓혀 찍을 때 장면에 대한 흐림 크기를 같게 둔다). 기본 1 */
  setBlurScale(scale: number): void;
}

/**
 * 피사계 심도 모듈 (2026-11-30 메인 페이지에서 처음 만듦): 초점 구간 밖을 거리(디옵터 차이)에 따라 흐린다.
 * 메인 패스 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에 둔다. 표본 수는 만들 때 한 번 읽는다(`apply: 'reload'`).
 */
export function createDepthOfField(values: DepthOfFieldValues): DepthOfFieldPass {
  const quad = new FullscreenQuad(
    createPassMaterial('linear', `#define SAMPLES ${Math.max(1, Math.round(values.samples))}\n${fragment}`, {
      uDepth: { value: null },
      uNear: { value: 0.1 },
      uFar: { value: 20 },
      uFocus: { value: new Vector2(0, 1) },
      uScale: { value: 0 },
      uMaxRadius: { value: 0 },
    }),
  );
  let near = 1;
  let far = 1;
  let blurScale = 1;
  return {
    name: 'depthOfField',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    setFocus(nearDistance, farDistance) {
      near = nearDistance;
      far = farDistance;
    },
    setBlurScale(scale) {
      blurScale = scale;
    },
    render(ctx, io) {
      if (!io) return;
      const material = quad.material;
      const u = material.uniforms;
      bindPassIO(material, ctx, io);
      u.uDepth.value = ctx.depth;
      u.uNear.value = ctx.camera.near;
      u.uFar.value = ctx.camera.far;
      (u.uFocus.value as Vector2).set(1 / far, 1 / near);
      u.uScale.value = values.aperture * ctx.size.y * blurScale;
      u.uMaxRadius.value = values.maxRadius * ctx.size.y * blurScale;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
