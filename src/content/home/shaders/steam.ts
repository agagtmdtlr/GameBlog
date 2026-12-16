import {
  abs,
  cos,
  Discard,
  float,
  Fn,
  If,
  mix,
  modelViewMatrix,
  positionGeometry,
  cameraProjectionMatrix,
  sin,
  smoothstep,
  uv,
  varyingProperty,
  vec2,
  vec4,
} from 'three/tsl';
import { DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu';
import { emitSrgb, fbm2, floatNode, valueNoise2, vec3Node } from '../../../lib/shading/node';
import type { FloatInput, Vec3Input } from '../../../lib/shading';

/** 커피 김 재질이 읽는 값 (`deskMug.ts` GLSL판 uniform과 같은 이름) */
export interface SteamInputs {
  readonly uTime: FloatInput;
  readonly uRise: FloatInput;
  readonly uSway: FloatInput;
  readonly uColor: Vec3Input;
  readonly uOpacity: FloatInput;
}

/** 커피 김 (`deskMug.ts` 김 셰이더의 TSL판, 단계 8b). 반투명 혼합은 선형 프레임 버퍼에서 일어나 GLSL판보다 조금 더 옅다 */
export function createSteamNodeMaterial(u: SteamInputs): MeshBasicNodeMaterial {
  const time = floatNode(u.uTime);
  const rise = floatNode(u.uRise);
  const sway = floatNode(u.uSway);
  const color = vec3Node(u.uColor);
  const opacity = floatNode(u.uOpacity);
  const vUv = varyingProperty('vec2', 'vSteamUv');

  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;

  material.vertexNode = Fn(() => {
    vUv.assign(uv());
    const p = positionGeometry.toVar();
    const h = uv().y;
    // 위로 갈수록 크게, 느린 흔들림 둘을 겹쳐 옆·앞뒤로 휜다
    const bend = h.mul(h);
    p.x.addAssign(sin(time.mul(0.55).add(h.mul(3))).mul(0.6).add(sin(time.mul(1.13).add(h.mul(6.5))).mul(0.3)).mul(sway).mul(bend));
    p.y.addAssign(cos(time.mul(0.47).add(h.mul(4))).mul(sway).mul(0.5).mul(bend));
    return cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(p, 1));
  })();

  material.fragmentNode = Fn(() => {
    const h = vUv.y;
    const t = time.mul(rise);
    // 줄기 가운데가 천천히 굽이친다 (위로 갈수록 크게)
    const x = vUv.x.sub(0.5).sub(valueNoise2(vec2(h.mul(2).sub(t.mul(1.5)), 3.1)).sub(0.5).mul(0.45).mul(h));
    // 커피 면에서는 가늘고 위로 퍼진다
    const width = mix(float(0.1), float(0.42), smoothstep(0, 0.75, h));
    const column = float(1).sub(smoothstep(width.mul(0.35), width, abs(x)));
    // 세로로 늘인 노이즈가 위로 흐르며 가는 김 가닥이 된다
    const n = fbm2(vec2(x.mul(4), h.mul(2.2).sub(t.mul(2))));
    const wisps = smoothstep(0.43, 0.78, n);
    const fade = smoothstep(0.02, 0.16, h).mul(float(1).sub(smoothstep(0.4, 1.0, h)));
    const alpha = wisps.mul(column).mul(fade).mul(opacity);
    If(alpha.lessThan(0.004), () => {
      Discard();
    });
    return emitSrgb(color, alpha);
  })();

  return material;
}
