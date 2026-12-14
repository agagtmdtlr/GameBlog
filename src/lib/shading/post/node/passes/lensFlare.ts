import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Vector2, Vector3 } from 'three';
import { abs, Break, cos, float, Fn, If, length, Loop, max, mix, normalize, pow, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { RenderTarget } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import type { LensFlareValues } from '../../passes/lensFlare/params';
import { flipUv, NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

const RAY_STEPS = 24;
const MAX_RAYS = 12;
const MAX_GHOSTS = 8;

type V2 = Node<'vec2'>;
type F = Node<'float'>;

/** 홀로그램처럼 분홍 → 하늘 → 보라 → 민트로 도는 파스텔 무지개 (0~1 한 바퀴) */
const holoHue = Fn(([t]: [F]) => cos(t.add(vec3(0, 0.33, 0.67)).mul(6.28318)).mul(0.45).add(0.55));

const edgeFade = Fn(([uv]: [V2]) => {
  const d = abs(uv.sub(0.5)).mul(2);
  return float(1).sub(smoothstep(0.8, 1.0, max(d.x, d.y)));
});

/**
 * 렌즈 플레어 모듈의 TSL판 (식은 `bright.frag`·`lensFlare.frag`와 같다): 밝은 점 그림(밉맵 Half-float, 플레어 해상도)에서
 * 별빛 줄기·번짐·고스트·고리를 모아 입력에 더한다. 식은 GLSL판처럼 왼쪽 아래 원점 좌표로 쓰고 읽을 때만 뒤집는다.
 */
export function createLensFlareNode(values: LensFlareValues): NodeScreenPass {
  const bright = new RenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
  });
  const flare = new RenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });

  // 1단계: 밝은 점 그림
  const brightQuad = new NodePassQuad();
  const sourceTexel = uniform(new Vector2());
  const threshold = uniform(0);
  const softness = uniform(0);
  brightQuad.material.fragmentNode = Fn(() => {
    const o = sourceTexel;
    const brightAt = (uv: V2) => {
      const c = brightQuad.read(uv).rgb;
      const peak = max(c.r, max(c.g, c.b));
      return c.mul(smoothstep(threshold, threshold.add(softness), peak));
    };
    const sum = brightAt(vUv.add(vec2(o.x.negate(), o.y.negate())))
      .add(brightAt(vUv.add(vec2(o.x, o.y.negate()))))
      .add(brightAt(vUv.add(vec2(o.x.negate(), o.y))))
      .add(brightAt(vUv.add(vec2(o.x, o.y))));
    // 4 픽셀 중 하나만 밝아도 흐려지지 않게 평균 대신 가장 밝은 쪽에 무게를 준다.
    return vec4(sum.mul(0.5), 1);
  })();

  // 2단계: 플레어 빛 모으기
  const flareQuad = new NodePassQuad();
  const brightTex = texture(bright.texture);
  const aspect = uniform(1);
  const rays = uniform(0);
  const rayAngle = uniform(0);
  const rayLength = uniform(0);
  const rayIntensity = uniform(0);
  const rayRainbow = uniform(0);
  const glow = uniform(0);
  const ghostCount = uniform(0);
  const ghostSpacing = uniform(0);
  const ghostIntensity = uniform(0);
  const haloWidth = uniform(0);
  const haloIntensity = uniform(0);
  const chroma = uniform(0);
  const brightAt = (uv: V2, lod: F | number) => brightTex.sample(flipUv(uv)).level(typeof lod === 'number' ? float(lod) : lod).rgb;
  flareQuad.material.fragmentNode = Fn(() => {
    const color = vec3(0).toVar();

    // 별빛 줄기
    If(rayIntensity.greaterThan(0).and(rayLength.greaterThan(0)), () => {
      const raySum = vec3(0).toVar();
      Loop(MAX_RAYS, ({ i: k }: { i: Node<'int'> }) => {
        If(float(k).greaterThanEqual(rays), () => {
          Break();
        });
        const a = rayAngle.add(float(k).mul(6.28318).div(rays));
        const dir = vec2(cos(a).div(aspect), sin(a)).mul(rayLength);
        Loop({ start: 1, end: RAY_STEPS, condition: '<=' }, ({ i }: { i: Node<'int'> }) => {
          const s = float(i).div(RAY_STEPS);
          const w = pow(float(1).sub(s), 3);
          const c = brightAt(vUv.sub(dir.mul(s)), 0);
          raySum.addAssign(c.mul(w).mul(mix(vec3(1), holoHue(s.mul(1.3).add(float(k).mul(0.17))), rayRainbow.mul(s))));
        });
      });
      color.addAssign(raySum.mul(rayIntensity).div(RAY_STEPS).mul(3));
    });

    // 번짐
    If(glow.greaterThan(0), () => {
      color.addAssign(brightAt(vUv, 1).add(brightAt(vUv, 2.5)).add(brightAt(vUv, 4)).mul(glow));
    });

    // 고스트: 화면 가운데를 지나는 선 위에 맺는다.
    const flip = vec2(1).sub(vUv);
    const toCenter = vec2(0.5).sub(flip).mul(ghostSpacing);
    If(ghostIntensity.greaterThan(0), () => {
      const ghosts = vec3(0).toVar();
      Loop(MAX_GHOSTS, ({ i }: { i: Node<'int'> }) => {
        If(float(i).greaterThanEqual(ghostCount), () => {
          Break();
        });
        const uv = flip.add(toCenter.mul(float(i)));
        const w = pow(edgeFade(uv).mul(max(0, float(1).sub(length(vec2(0.5).sub(uv)).div(0.75)))), 2);
        ghosts.addAssign(brightAt(uv, float(i).mul(0.5).add(3)).mul(w).mul(holoHue(float(i).div(max(1, ghostCount)).add(0.1))));
      });
      color.addAssign(ghosts.mul(ghostIntensity));
    });

    // 고리: 반대쪽 점에서 가운데 쪽으로 고리 반지름만큼. 빨강은 바깥, 파랑은 안쪽.
    If(haloIntensity.greaterThan(0), () => {
      const toward = vec2(0.5).sub(flip);
      const scaled = toward.mul(vec2(aspect, 1));
      const unit = length(scaled).greaterThan(1e-4).select(normalize(scaled).div(vec2(aspect, 1)), vec2(0));
      const base = flip.add(unit.mul(haloWidth));
      const w = pow(edgeFade(base).mul(max(0, float(1).sub(length(vec2(0.5).sub(base)).div(0.75)))), 4);
      const halo = vec3(
        brightAt(flip.add(unit.mul(haloWidth).mul(chroma.add(1))), 3).r,
        brightAt(base, 3).g,
        brightAt(flip.add(unit.mul(haloWidth).mul(float(1).sub(chroma))), 3).b,
      );
      color.addAssign(halo.mul(w).mul(haloIntensity));
    });
    return vec4(color, 1);
  })();

  // 3단계: 입력에 더하기
  const composite = new NodePassQuad();
  const flareTex = texture(flare.texture);
  const tint = uniform(new Vector3());
  composite.material.fragmentNode = Fn(() => {
    const scene = composite.read(vUv);
    return vec4(scene.rgb.add(flareTex.sample(flipUv(vUv)).rgb.mul(tint)), scene.a);
  })();

  return {
    tsl: true,
    name: 'lensFlare',
    kind: 'linear',
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (bright.width !== width || bright.height !== height) {
        bright.setSize(width, height);
        flare.setSize(width, height);
      }

      brightQuad.bind(io);
      (sourceTexel.value as Vector2).set(1 / ctx.size.x, 1 / ctx.size.y);
      threshold.value = values.threshold;
      softness.value = values.softness;
      brightQuad.draw(ctx.renderer, bright);

      aspect.value = ctx.size.x / ctx.size.y;
      rays.value = Math.round(values.rays);
      rayAngle.value = (values.rayAngle * Math.PI) / 180;
      rayLength.value = values.rayLength;
      rayIntensity.value = values.rayIntensity;
      rayRainbow.value = values.rayRainbow;
      glow.value = values.glow;
      ghostCount.value = Math.round(values.ghostCount);
      ghostSpacing.value = values.ghostSpacing;
      ghostIntensity.value = values.ghostIntensity;
      haloWidth.value = values.haloWidth;
      haloIntensity.value = values.haloIntensity;
      chroma.value = values.chroma;
      flareQuad.draw(ctx.renderer, flare);

      composite.bind(io);
      (tint.value as Vector3).set(...values.tint).multiplyScalar(values.intensity);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      bright.dispose();
      flare.dispose();
      for (const q of [brightQuad, flareQuad, composite]) q.dispose();
    },
  };
}
