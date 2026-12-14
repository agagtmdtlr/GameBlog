import type { Texture } from 'three';
import { abs, clamp, dot, exp, float, floor, Fn, max, mix, mod, normalize, pow, screenCoordinate, select, sin, smoothstep, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { floatNode, vec2Node } from '../../../lib/shading/node';
import type { FloatInput, Vec2Input } from '../../../lib/shading';

type V2 = Node<'vec2'>;

/** CRT 화면 재질이 읽는 값 (`deskMonitor.ts` GLSL판 uniform과 같은 이름) */
export interface CrtInputs {
  readonly uMap: { readonly value: Texture };
  readonly uSize: Vec2Input;
  readonly uTime: FloatInput;
  readonly uSwitch: FloatInput;
}

/**
 * 모니터 화면 CRT 느낌 (`deskMonitor.ts` `CRT_SHADER`의 TSL판, 단계 8c-2): 주사선·세로 RGB 무늬·가장자리 어둡게·번지는 빛·유리 광택,
 * 바꿀 때 가운데 가로줄로 접혔다 펴지는 번쩍임. 렌더 타깃에 선형 값을 쓴다 (캔버스 텍스처는 sRGB로 읽어 선형이 된다).
 */
export function createCrtNodeMaterial(u: CrtInputs): MeshBasicNodeMaterial {
  const size = vec2Node(u.uSize);
  const time = floatNode(u.uTime);
  const swit = floatNode(u.uSwitch);
  const map = texture(u.uMap.value);
  const sampleMap = (at: V2) => map.sample(at).rgb;

  const material = new MeshBasicNodeMaterial();
  material.fragmentNode = Fn(() => {
    const vUv = uv();
    const open = smoothstep(0, 0.6, swit);
    const halfHeight = mix(float(0.004), float(0.5), open);
    const uvv = vec2(vUv.x, vUv.y).toVar();
    const folded = abs(uvv.y.sub(0.5)).greaterThan(halfHeight);
    uvv.y.assign(float(0.5).add(uvv.y.sub(0.5).mul(0.5).div(halfHeight)));
    const texel = vec2(1, 1).div(size);
    const color = sampleMap(uvv).toVar();
    // 번지는 빛: 둘레 네 점의 밝은 부분만 조금 더한다
    const glow = sampleMap(uvv.add(vec2(texel.x.mul(2), 0)))
      .add(sampleMap(uvv.sub(vec2(texel.x.mul(2), 0))))
      .add(sampleMap(uvv.add(vec2(0, texel.y.mul(2)))))
      .add(sampleMap(uvv.sub(vec2(0, texel.y.mul(2)))));
    color.addAssign(max(glow.mul(0.25).sub(0.55), 0).mul(0.6));
    // 주사선 (240줄)과 세로 RGB 무늬
    const line = float(0.78).add(sin(uvv.y.mul(240 * 6.2831853)).mul(0.22));
    const column = mod(floor(screenCoordinate.x), 3);
    const dim = float(0.82);
    const mask = vec3(
      select(column.equal(0), float(1), dim),
      select(column.equal(1), float(1), dim),
      select(column.equal(2), float(1), dim),
    );
    color.mulAssign(line.mul(mask).mul(1.15));
    // 가장자리 어둡게
    const edge = vUv.mul(vec2(1, 1).sub(vUv));
    color.mulAssign(pow(clamp(edge.x.mul(edge.y).mul(18), 0, 1), 0.3));
    // 아주 옅은 깜빡임
    color.mulAssign(float(0.985).add(sin(time.mul(60)).mul(0.015)));
    // 볼록한 유리에 방이 비친 옅은 사선 광택과 위쪽 가장자리 반사
    const band = dot(vUv.sub(vec2(0.18, 0.86)), normalize(vec2(1, -0.8)));
    color.addAssign(vec3(0.55, 0.62, 0.8).mul(exp(band.mul(band).mul(-60)).mul(0.035).add(smoothstep(0.86, 1, vUv.y).mul(0.025))));
    // 펴질 때 번쩍임
    color.addAssign(vec3(0.6, 0.65, 0.7).mul(float(1).sub(smoothstep(0.4, 1, swit))).mul(step(0.001, swit)));
    return vec4(select(folded, vec3(0, 0, 0), color), 1);
  })();
  return material;
}
