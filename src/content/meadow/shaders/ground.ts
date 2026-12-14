import { Vector2, Vector3 } from 'three';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, dot, Fn, normalize, uniform, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { desaturate, PI, toonDiffuse } from './toon';
import type { MeadowFrame } from './frame';
import type { MeadowTerrain } from './terrain';

/** 땅 격자 재질이 읽는 값 (uniform 노드). 층이 프레임마다 채운다. */
export function createGroundUniforms(spacing: number) {
  return {
    /** 격자 가운데의 칸 번호 (정수 값) */
    gridCenter: uniform(new Vector2()),
    spacing: uniform(spacing),
    albedo: uniform(new Vector3()),
    saturation: uniform(1),
  };
}
export type GroundUniforms = ReturnType<typeof createGroundUniforms>;

/**
 * 카메라 둘레의 땅 격자 (GLSL `ground.vert`·`ground.frag`의 TSL판). 정점을 격자 칸의 월드 수평 좌표에 두고 지금 너울 위로 올린다.
 * 격자는 칸 크기로 끊어 카메라를 따라가므로 땅은 제자리에 있고 너울만 흘러간다.
 * 흐린 날 빛을 받는 툰 음영이고, 잔디와 같은 채도·안개를 써서 먼 잎이 땅으로 녹아드는 색과 맞는다. 그림자 맵은 받지 않는다.
 */
export function createGroundMaterial(frame: MeadowFrame, terrain: MeadowTerrain, u: GroundUniforms): MeshBasicNodeMaterial {
  const vWorldPos = varyingProperty('vec3', 'vGroundWorld');
  const vNormal = varyingProperty('vec3', 'vGroundNormal');
  const material = new MeshBasicNodeMaterial();

  material.vertexNode = Fn(() => {
    const cell = attribute('position', 'vec2');
    const xz = u.gridCenter.add(cell).mul(u.spacing).toVar();
    const world = terrain.point(xz, 0);
    // 이웃 높이 차로 법선을 구한다. 땅이 이루는 구는 아주 커서 이 범위에서는 위쪽을 +Y로 본다.
    const e = u.spacing;
    const hx = terrain.surface(xz.add(vec2(e, 0))).sub(terrain.surface(xz.sub(vec2(e, 0))));
    const hz = terrain.surface(xz.add(vec2(0, e))).sub(terrain.surface(xz.sub(vec2(0, e))));
    vNormal.assign(normalize(vec3(hx.negate(), e.mul(2), hz.negate())));
    vWorldPos.assign(world);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const N = normalize(vNormal);
    const NoL = dot(N, frame.lightDir).max(0);
    const ambient = frame.groundColor.mul(0.4).add(frame.skyColor.mul(0.6));
    const color = u.albedo.mul(frame.lightColor.div(PI).mul(toonDiffuse(NoL)).add(ambient));
    return frame.finish(desaturate(color, u.saturation), frame.cameraPos.sub(vWorldPos).length());
  })();
  return material;
}
