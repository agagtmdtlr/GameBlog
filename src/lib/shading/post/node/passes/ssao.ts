import { Matrix4, NearestFilter, RGBAFormat, UnsignedByteType, Vector2 } from 'three';
import { abs, clamp, cos, cross, dot, float, floor, fract, Fn, If, Loop, max, mix, mod, normalize, pow, select, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { RenderTarget } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import type { SsaoValues } from '../../passes/ssao/params';
import { flipUv, fragCoord, NodePassQuad, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import { createDepthReader } from './depth';

type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
type F = Node<'float'>;

const GOLDEN_ANGLE = 2.39996323;

/**
 * 화면 공간 둘레 빛 가림(SSAO) 모듈의 TSL판 (식은 `ssao.frag`와 같다): 깊이로 가림 값과 뷰 거리를 작은 그림(RGBA8)에 모으고,
 * 거리를 따르는 4 × 4 흐림으로 무늬를 지운 뒤, 화면 크기에서 둘레 텍셀 넷을 거리 무게로 섞어 키워 입력에 곱한다.
 * 깊이 NDC는 카메라 좌표계에 맞춘다 (WebGPU 0~1, WebGL2 대체 -1~1). 표본 수는 만들 때 한 번 읽는다.
 */
export function createSsaoNode(values: SsaoValues): NodeScreenPass {
  const samples = Math.max(1, Math.round(values.samples));
  // 가림 값(R)과 뷰 거리(G·B, 16비트로 나눔). 거리를 담으므로 최근접으로만 읽는다.
  const options = { format: RGBAFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false } as const;
  const occlusion = new RenderTarget(1, 1, options);
  const blurred = new RenderTarget(1, 1, options);
  const depth = createDepthReader();
  const projection = uniform(new Matrix4());
  const projectionInverse = uniform(new Matrix4());
  const texel = uniform(new Vector2());
  const occlusionSize = uniform(new Vector2(1, 1));
  /** 뷰 거리 1에서 가림 텍셀 하나가 덮는 세로 길이 (월드) */
  const texelSpread = uniform(0);
  const radius = uniform(0);
  const bias = uniform(0);
  const power = uniform(1);
  const blurDepth = uniform(1);
  const intensity = uniform(0);

  /** 깊이에서 되살린 뷰 공간 자리 */
  const viewPosition = (uv: V2): V3 => {
    const p = projectionInverse.mul(vec4(uv.mul(2).sub(1), depth.depth(uv).mul(depth.zScale).add(depth.zOffset), 1));
    return p.xyz.div(p.w);
  };
  /** 뷰 거리(양수)를 먼 면에 대한 몫으로 두 8비트 채널에 */
  const packDistance = (distance: F): V2 => {
    const v = clamp(distance.div(depth.far), 0, 1).mul(255);
    const hi = floor(v);
    return vec2(hi.div(255), v.sub(hi));
  };
  const unpackDistance = (packed: V2): F => packed.x.mul(255).add(packed.y).div(255).mul(depth.far);
  /** 거리 차이(가운데 거리에 대한 몫)가 클수록 덜 섞는다 */
  const depthWeight = (distance: F, center: F, sharpness: F): F => float(1).div(abs(distance.sub(center)).div(max(center, 1e-4)).mul(sharpness).add(1));
  /** 최근접으로 읽는 작은 그림 (왼쪽 아래 원점 좌표) */
  const read = (tex: ReturnType<typeof texture>, uv: V2) => tex.sample(flipUv(uv)).level(float(0)) as unknown as Node<'vec4'>;

  // 1단계: 가림 값 모으기
  const gather = new NodePassQuad();
  gather.material.fragmentNode = Fn(() => {
    const d = depth.depth(vUv);
    const out = vec4(1, packDistance(depth.far), 1).toVar();
    If(d.lessThan(1), () => {
      const p = viewPosition(vUv);
      // 면 법선: 좌우·위아래 중 깊이 차이가 작은 쪽 이웃으로 (물체 경계 너머를 잇지 않게)
      const left = p.sub(viewPosition(vUv.sub(vec2(texel.x, 0))));
      const right = viewPosition(vUv.add(vec2(texel.x, 0))).sub(p);
      const down = p.sub(viewPosition(vUv.sub(vec2(0, texel.y))));
      const up = viewPosition(vUv.add(vec2(0, texel.y))).sub(p);
      const dx = select(abs(left.z).lessThan(abs(right.z)), left, right);
      const dy = select(abs(down.z).lessThan(abs(up.z)), down, up);
      const n = normalize(cross(dx, dy)).toVar();
      If(dot(n, p).greaterThan(0), () => {
        n.assign(n.negate());
      });

      // 4 × 4 픽셀마다 도는 각으로 접선 축을 돌린다
      const cell = mod(fragCoord, 4);
      const spin = cell.x.mul(4).add(cell.y).div(16).mul(6.2831853).add(fract(cell.y.mul(0.37)).mul(0.4));
      const helper = select(abs(n.z).lessThan(0.9), vec3(0, 0, 1), vec3(1, 0, 0));
      const t0 = normalize(cross(helper, n));
      const b0 = cross(n, t0);
      const t = t0.mul(cos(spin)).add(b0.mul(sin(spin)));
      const b = cross(n, t);

      const occluded = float(0).toVar();
      Loop(samples, ({ i }: { i: Node<'int'> }) => {
        const k = float(i).add(0.5).div(samples);
        // 반구 위 고른 방향 (높이 k), 길이는 가운데에 모이게
        const z = float(1).sub(k);
        const r = sqrt(max(0, float(1).sub(z.mul(z))));
        const a = float(i).mul(GOLDEN_ANGLE);
        const dir = t.mul(cos(a).mul(r)).add(b.mul(sin(a).mul(r))).add(n.mul(z));
        const f = fract(k.mul(7.31).add(0.13));
        const len = radius.mul(mix(0.15, 1, f.mul(f)));
        const s = p.add(n.mul(bias)).add(dir.mul(len));
        const clip = projection.mul(vec4(s, 1));
        const suv = clip.xy.div(clip.w).mul(0.5).add(0.5);
        const inside = suv.x.greaterThan(0).and(suv.x.lessThan(1)).and(suv.y.greaterThan(0)).and(suv.y.lessThan(1));
        If(inside, () => {
          const sceneZ = viewPosition(suv).z;
          // 표본 앞에 표면이 있으면 가림. 반지름보다 훨씬 앞의 표면(다른 물체)은 서서히 덜 센다
          const range = smoothstep(0, 1, radius.div(max(abs(p.z.sub(sceneZ)), 1e-5)));
          occluded.addAssign(step(s.z.add(bias), sceneZ).mul(range));
        });
      });
      // 먼 곳은 가림 텍셀 하나가 반지름보다 넓은 자리를 덮어, 표본이 모두 자기 텍셀에 떨어지고 비스듬한 면이 깊이 계단으로 자기를 가린다
      // (2026-12-15 사용자 보고: 창밖 집·하늘이 어둡다). 반지름이 텍셀 둘보다 작아지면 서서히 빼고, 하나보다 작으면 가리지 않는다
      const footprint = p.z.negate().mul(texelSpread);
      const resolved = smoothstep(1, 2, radius.div(footprint));
      const seen = mix(1, pow(clamp(float(1).sub(occluded.div(samples)), 0, 1), power), resolved);
      out.assign(vec4(seen, packDistance(p.z.negate()), 1));
    });
    return out;
  })();

  // 2단계: 같은 작은 크기로 4 × 4 흐림 (거리가 다른 표본은 덜 섞는다)
  const blur = new NodePassQuad();
  const occTex = texture(occlusion.texture);
  blur.material.fragmentNode = Fn(() => {
    const center = read(occTex, vUv);
    const centerDistance = unpackDistance(center.gb);
    const sum = float(0).toVar();
    const weight = float(0).toVar();
    for (let y = -2; y < 2; y++) {
      for (let x = -2; x < 2; x++) {
        const tap = read(occTex, vUv.add(vec2(x, y).mul(texel)));
        const w = depthWeight(unpackDistance(tap.gb), centerDistance, blurDepth);
        sum.addAssign(tap.r.mul(w));
        weight.addAssign(w);
      }
    }
    return vec4(sum.div(max(weight, 1e-5)), center.gb, 1);
  })();

  // 3단계: 화면 크기로 키워 입력에 곱한다
  const composite = new NodePassQuad();
  const blurTex = texture(blurred.texture);
  composite.material.fragmentNode = Fn(() => {
    const scene = composite.read(vUv);
    const centerDistance = select(depth.depth(vUv).greaterThanEqual(1), depth.far, viewPosition(vUv).z.negate());
    // 둘레 작은 텍셀 넷 (쌍선형과 같은 자리)
    const pos = vUv.mul(occlusionSize).sub(0.5);
    const base = floor(pos);
    const f = pos.sub(base);
    const sum = float(0).toVar();
    const weight = float(0).toVar();
    for (let i = 0; i < 4; i++) {
      const offset = vec2(i & 1, i >> 1);
      const uv = clamp(base.add(offset), vec2(0), occlusionSize.sub(1)).add(0.5).div(occlusionSize);
      const tap = read(blurTex, uv);
      const bilinear = mix(vec2(1).sub(f), f, offset);
      const w = bilinear.x.mul(bilinear.y).mul(depthWeight(unpackDistance(tap.gb), centerDistance, blurDepth)).add(1e-4);
      sum.addAssign(tap.r.mul(w));
      weight.addAssign(w);
    }
    const seen = sum.div(weight);
    return vec4(scene.rgb.mul(mix(1, seen, intensity)), scene.a);
  })();

  return {
    tsl: true,
    name: 'ssao',
    kind: 'linear',
    needsDepth: true,
    get enabled() {
      return values.enabled;
    },
    render(ctx, io) {
      const width = Math.max(1, Math.round(ctx.size.x * values.resolution));
      const height = Math.max(1, Math.round(ctx.size.y * values.resolution));
      if (occlusion.width !== width || occlusion.height !== height) {
        occlusion.setSize(width, height);
        blurred.setSize(width, height);
      }
      depth.bind(ctx);
      (projectionInverse.value as Matrix4).copy(ctx.camera.projectionMatrixInverse);
      (projection.value as Matrix4).copy(ctx.camera.projectionMatrix);
      (texel.value as Vector2).set(1 / width, 1 / height);
      (occlusionSize.value as Vector2).set(width, height);
      texelSpread.value = (2 * ctx.camera.projectionMatrixInverse.elements[5]) / height;
      radius.value = values.radius;
      bias.value = values.bias;
      power.value = values.power;
      blurDepth.value = values.blurDepth;
      intensity.value = values.intensity;
      gather.draw(ctx.renderer, occlusion);
      blur.draw(ctx.renderer, blurred);
      composite.bind(io);
      composite.draw(ctx.renderer, io.output);
    },
    dispose() {
      for (const q of [gather, blur, composite]) q.dispose();
      occlusion.dispose();
      blurred.dispose();
    },
  };
}
