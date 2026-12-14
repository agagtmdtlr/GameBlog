import { DataTexture, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4 } from 'three';
import { cos, float, Fn, If, log2, Loop, max, mix, normalize, round, sin, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { WET_LENS_NOISE, wetLensNoiseData, type WetLensValues } from '../../passes/wetLens/params';
import { NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';

/** 젖은 렌즈 모듈 (TSL판). 빗방울은 `setTime`의 시각을 따라간다 */
export interface WetLensNodePass extends NodeScreenPass {
  setTime(seconds: number): void;
}

const TAU = 6.2831853;
/** `겹 수`의 최댓값 (튜닝 `layers`의 max와 같다) */
const MAX_LAYERS = 8;

function createNoiseTexture(): DataTexture {
  const { size } = WET_LENS_NOISE;
  const noise = new DataTexture(wetLensNoiseData(), size, size, RGBAFormat, UnsignedByteType);
  noise.wrapS = RepeatWrapping;
  noise.wrapT = RepeatWrapping;
  noise.minFilter = LinearFilter;
  noise.magFilter = LinearFilter;
  noise.colorSpace = NoColorSpace;
  noise.generateMipmaps = false;
  noise.needsUpdate = true;
  return noise;
}

/**
 * 젖은 렌즈 모듈의 TSL판 (식은 `wetLens.frag`와 같다): 방울 밖은 흐리고(입력 밉맵) 맺힌 방울은 또렷하게 비친다.
 * 맺힌 방울은 Élie Michel의 셰이더(CC BY 3.0, 2017)를 옮겨 고친 것이다.
 */
export function createWetLensNode(values: WetLensValues): WetLensNodePass {
  const noiseTexture = createNoiseTexture();
  const noise = texture(noiseTexture);
  const quad = new NodePassQuad();
  const time = uniform(0);
  const bead = uniform(new Vector4());
  const layers = uniform(0);

  quad.material.fragmentNode = Fn(() => {
    const u = vUv;
    const aspect = resolution.x.div(resolution.y);
    // 젖은 렌즈: 방울 밖은 흐리다 (밉맵 단계를 화면 높이 720 기준으로 맞춘다).
    const blur = max(0, bead.x.add(log2(resolution.y.div(720))));
    const color = quad.readLod(u, blur).toVar();
    // 방울 모양을 흔드는 변위
    const n = noise.sample(u.mul(0.1)).level(float(0)).rg;
    const grid = vec2(aspect.mul(720), 720).mul(bead.y);
    Loop(MAX_LAYERS, ({ i }: { i: Node<'int'> }) => {
      // GLSL: for (r = layers; r > 0; r--)
      const r = layers.sub(float(i));
      If(r.greaterThan(0), () => {
        const x = grid.mul(r);
        const p = u.mul(x).mul(TAU).add(n.sub(0.5).mul(2));
        const s = sin(p);
        // 방울마다 같은 값을 읽도록 칸 좌표를 반올림한다. r: 켜질지, g: 위상, b: 빠르기
        const d = noise.sample(round(u.mul(x).sub(0.25)).div(x)).level(float(0));
        const t = s.x.add(s.y).mul(max(0, time.mul(d.b.add(0.1)).add(d.g).fract().mul(2).oneMinus()));
        If(d.r.lessThan(layers.add(1).sub(r).mul(bead.z)).and(t.greaterThan(0.5)), () => {
          const v = normalize(vec3(cos(p), mix(0.2, 2.0, t.sub(0.5))).negate());
          // 방울 속은 법선만큼 비껴 또렷하게 읽는다 (원본의 "가난한 굴절").
          color.assign(quad.readLod(u.sub(v.xy.mul(bead.w)), float(0)));
        });
      });
    });
    return vec4(color);
  })();

  let seconds = 0;
  return {
    name: 'wetLens',
    tsl: true,
    kind: 'linear',
    warps: true,
    needsMipmaps: true,
    get enabled() {
      return values.enabled;
    },
    setTime(value) {
      seconds = value;
    },
    render(ctx, io) {
      quad.bind(io);
      time.value = seconds;
      (bead.value as Vector4).set(values.blur, values.density, values.chance, values.refraction);
      layers.value = values.layers;
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
      noiseTexture.dispose();
    },
  };
}
