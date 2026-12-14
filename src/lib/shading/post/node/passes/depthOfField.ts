import { Vector2 } from 'three';
import { clamp, cos, float, Fn, If, Loop, min, max, mix, sin, smoothstep, sqrt, uniform, vec2, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { DepthOfFieldValues } from '../../passes/depthOfField/params';
import { NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import { createDepthReader } from './depth';

const GOLDEN_ANGLE = 2.39996323;

/** 피사계 심도 모듈 (TSL판). 콘텐츠가 매 프레임 초점 구간을 넣는다. */
export interface DepthOfFieldNodePass extends NodeScreenPass {
  /** 선명한 구간: 카메라 시선 방향으로 잰 가장 가까운·먼 거리 (월드 단위) */
  setFocus(near: number, far: number): void;
  /** 흐림 반지름에 곱한다. 기본 1 */
  setBlurScale(scale: number): void;
}

/**
 * 피사계 심도 모듈의 TSL판 (식은 `depthOfField.frag`와 같다): 한 패스 모으기 흐림. 표본 수는 만들 때 한 번 읽는다.
 * 메인 패스 깊이를 읽으므로(`needsDepth`) 화면을 휘는 모듈보다 앞에 둔다.
 */
export function createDepthOfFieldNode(values: DepthOfFieldValues): DepthOfFieldNodePass {
  const samples = Math.max(1, Math.round(values.samples));
  const quad = new NodePassQuad();
  const depth = createDepthReader();
  /** 초점 구간의 디옵터(1/거리): x는 먼 쪽, y는 가까운 쪽 */
  const focus = uniform(new Vector2(0, 1));
  /** 디옵터 차이 1당 흐림 반지름 (픽셀) */
  const scale = uniform(0);
  const maxRadius = uniform(0);

  const blurRadius = (distance: Node<'float'>) => {
    const diopter = float(1).div(distance);
    const outside = max(focus.x.sub(diopter), 0).add(max(diopter.sub(focus.y), 0));
    return min(outside.mul(scale), maxRadius);
  };

  quad.material.fragmentNode = Fn(() => {
    const pixel = vec2(1).div(resolution);
    const centerDistance = depth.viewDistance(vUv);
    const centerRadius = blurRadius(centerDistance);
    const center = quad.read(vUv);
    const color = center.rgb.toVar();
    const total = float(1).toVar();
    // 표본 사이 간격만큼 경계를 부드럽게 한다.
    const edge = maxRadius.div(Math.sqrt(samples));
    Loop(samples, ({ i }: { i: Node<'int'> }) => {
      const fi = float(i);
      const radius = maxRadius.mul(sqrt(fi.add(0.5).div(samples)));
      const angle = fi.mul(GOLDEN_ANGLE);
      const uv = clamp(vUv.add(vec2(cos(angle), sin(angle)).mul(radius).mul(pixel)), pixel.mul(0.5), vec2(1).sub(pixel.mul(0.5)));
      const sampleDistance = depth.viewDistance(uv);
      const sampleRadius = blurRadius(sampleDistance).toVar();
      If(sampleDistance.greaterThan(centerDistance), () => {
        sampleRadius.assign(min(sampleRadius, centerRadius.mul(2)));
      });
      const weight = smoothstep(radius.sub(edge), radius.add(edge), sampleRadius);
      color.addAssign(mix(color.div(total), quad.readLod(uv, float(0)).rgb, weight));
      total.addAssign(1);
    });
    return vec4(color.div(total), center.a);
  })();

  let near = 1;
  let far = 1;
  let blurScale = 1;
  return {
    tsl: true,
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
    setBlurScale(s) {
      blurScale = s;
    },
    render(ctx, io) {
      quad.bind(io);
      depth.bind(ctx);
      (focus.value as Vector2).set(1 / far, 1 / near);
      scale.value = values.aperture * ctx.size.y * blurScale;
      maxRadius.value = values.maxRadius * ctx.size.y * blurScale;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
