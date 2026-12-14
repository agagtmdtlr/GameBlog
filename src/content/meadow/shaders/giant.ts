import { Vector2, Vector3 } from 'three';
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  dot,
  Fn,
  mix,
  normalGeometry,
  normalize,
  positionGeometry,
  select,
  smoothstep,
  uniform,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { PI, toonDiffuse } from './toon';
import type { MeadowFrame } from './frame';

/** 거인 재질이 읽는 값 (uniform 노드). 층이 프레임마다 채운다. */
export function createGiantUniforms() {
  return {
    albedo: uniform(new Vector3()),
    /** 안개 끝에서 받는 안개 몫(x)과, 그 너머 fadeOut.x까지 더 짙어지는 몫(y). 튜닝 giant.haze, hazeFar */
    haze: uniform(new Vector2()),
    /** 이 거리 사이에서 안개로 완전히 사라진다 (튜닝 giant.fadeOut) */
    fadeOut: uniform(new Vector2()),
  };
}
export type GiantUniforms = ReturnType<typeof createGiantUniforms>;

/**
 * 거인의 캡슐 마디 하나 (GLSL `giant.vert`·`giant.frag`의 TSL판). 한 변 1인 캡슐(가운데 원기둥 길이 1, 양 끝 반구 반지름 1, 축 +Y)을
 * 마디의 두 끝점(`iA`, `iB`) 사이로 늘이고 반지름(`iRadius`)만큼 굵힌다. 반구는 늘이지 않아 둥근 끝이 찌그러지지 않는다.
 * 어두운 회색 몸이 흐린 날 빛을 받는 툰 음영이다. 장면의 안개를 그대로 받으면 안개 끝 너머에서 완전히 사라지므로, 거인은 안개를
 * `haze.x`까지만 받아 희미한 실루엣으로 남고, 카메라 먼 면에서 잘리지 않도록 `fadeOut` 사이에서 안개로 완전히 사라진다.
 */
export function createGiantMaterial(frame: MeadowFrame, u: GiantUniforms): MeshBasicNodeMaterial {
  const vWorldPos = varyingProperty('vec3', 'vGiantWorld');
  const vNormal = varyingProperty('vec3', 'vGiantNormal');
  const material = new MeshBasicNodeMaterial();

  material.vertexNode = Fn(() => {
    const iA = attribute('iA', 'vec3');
    const iB = attribute('iB', 'vec3');
    const radius = attribute('iRadius', 'float');
    const axis = iB.sub(iA);
    const len = axis.length();
    const Y = select(len.greaterThan(1e-5), axis.div(len), vec3(0, 1, 0)).toVar();
    const helper = select(Y.y.abs().lessThan(0.95), vec3(0, 1, 0), vec3(1, 0, 0));
    const X = normalize(cross(helper, Y)).toVar();
    const Z = cross(X, Y).toVar();
    const y = positionGeometry.y;
    const along = select(y.greaterThan(0.5), len.add(y.sub(0.5).mul(radius)), select(y.lessThan(-0.5), y.add(0.5).mul(radius), y.add(0.5).mul(len)));
    const world = iA.add(X.mul(positionGeometry.x.mul(radius))).add(Z.mul(positionGeometry.z.mul(radius))).add(Y.mul(along));
    vNormal.assign(X.mul(normalGeometry.x).add(Y.mul(normalGeometry.y)).add(Z.mul(normalGeometry.z)));
    vWorldPos.assign(world);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const N = normalize(vNormal);
    const NoL = dot(N, frame.lightDir).max(0);
    const ambient = frame.groundColor.mul(0.4).add(frame.skyColor.mul(0.6));
    const color = u.albedo.mul(frame.lightColor.div(PI).mul(toonDiffuse(NoL)).add(ambient));
    const out = frame.display(color);

    const range = frame.fogRange;
    const d = frame.cameraPos.sub(vWorldPos).length();
    const inFog = smoothstep(range.x, range.y, d).mul(u.haze.x).add(smoothstep(range.y, u.fadeOut.x, d).mul(u.haze.y.sub(u.haze.x)));
    const fog0 = select(range.y.greaterThan(range.x), inFog, 0);
    const fog = mix(fog0, 1, smoothstep(u.fadeOut.x, u.fadeOut.y, d));
    return frame.emit(mix(out, frame.fogColor, fog));
  })();
  return material;
}
