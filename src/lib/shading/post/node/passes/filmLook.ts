import { Vector2, Vector4 } from 'three';
import { abs, exp, floor, fract, length, max, pow, sin, smoothstep, step, uniform, vec2, vec3, vec4, Fn, float } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { linearToSrgb, srgbToLinear } from '../../../node/color';
import { hash } from '../../../node/hash';
import { fragCoord, NodePassQuad, resolution, vUv } from '../quad';
import type { NodeScreenPass } from '../types';
import { filmLookUnit, type FilmLookValues } from '../../passes/filmLook/params';

const TAU = 6.2831853;

/** 필름 룩 모듈 (TSL판) */
export interface FilmLookNodePass extends NodeScreenPass {
  setClock(seconds: number): void;
}

/**
 * 필름 룩 모듈의 TSL판 (display, 식은 `filmLook.frag`와 같다). 효과는 화면 출력값(sRGB) 기준으로 미리 곱한 색을 덮는 것이라,
 * 입력(선형)을 sRGB로 바꾼 값 위에 직접 섞고 `srgbToLinear`로 내 렌더러의 sRGB 변환이 그 값을 되돌리게 한다.
 */
export function createFilmLookNode(values: FilmLookValues): FilmLookNodePass {
  const quad = new NodePassQuad();
  const clock = uniform(0);
  const unit = uniform(1);
  const grain = uniform(new Vector2());
  const scanline = uniform(0);
  const vignette = uniform(0);
  const wash = uniform(new Vector4());
  const flicker = uniform(0);
  const tracking = uniform(new Vector2());

  quad.material.fragmentNode = Fn(() => {
    const color = vec3(0).toVar();
    const alpha = float(0).toVar();
    /** 미리 곱한 색 위에 `c`를 `a`만큼 덮는다. */
    const over = (c: Node<'vec3'>, a: Node<'float'>) => {
      color.assign(c.mul(a).add(color.mul(a.oneMinus())));
      alpha.assign(a.add(alpha.mul(a.oneMinus())));
    };
    const p = fragCoord;
    const uv = vUv;
    over(wash.xyz, wash.w);
    const d = uv.sub(0.5).mul(vec2(resolution.x.div(resolution.y), 1));
    over(vec3(0), smoothstep(0.35, 1.05, length(d)).mul(vignette));
    const period = max(2.0, unit.mul(2.5));
    over(vec3(0), scanline.mul(sin(p.y.mul(TAU).div(period)).mul(0.5).add(0.5)));
    over(vec3(0), flicker.mul(hash(vec2(3, 7), floor(clock.mul(24)))));
    const band = fract(clock.mul(tracking.y)).mul(1.3).sub(0.15);
    const track = exp(pow(uv.y.sub(band).div(0.012), 2).negate());
    over(vec3(1), track.mul(tracking.x).mul(hash(vec2(floor(p.x.div(3)), floor(p.y.div(2))), floor(clock.mul(30)))));
    const cell = floor(p.div(grain.y));
    const seed = floor(clock.mul(30));
    const n = hash(cell, seed).add(hash(cell.add(101), seed.add(17))).sub(1);
    over(vec3(step(0, n)), abs(n).mul(grain.x));
    const scene = quad.read(vUv);
    const display = linearToSrgb(scene.rgb.clamp(0, 1));
    return vec4(srgbToLinear(color.add(display.mul(alpha.oneMinus()))), scene.a);
  })();

  let time = 0;
  return {
    name: 'filmLook',
    tsl: true,
    kind: 'display',
    get enabled() {
      return values.enabled;
    },
    setClock(seconds) {
      time = seconds;
    },
    render(ctx, io) {
      quad.bind(io);
      clock.value = time;
      unit.value = filmLookUnit(ctx.size.x, ctx.size.y, values.scanlineHeight);
      (grain.value as Vector2).set(values.grain, values.grainPixels);
      scanline.value = values.scanline;
      vignette.value = values.vignette;
      (wash.value as Vector4).set(...values.washColor, values.washAmount);
      flicker.value = values.flicker;
      (tracking.value as Vector2).set(values.tracking, values.trackingSpeed);
      quad.draw(ctx.renderer, io.output);
    },
    dispose() {
      quad.dispose();
    },
  };
}
