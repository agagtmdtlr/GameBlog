import { Vector2, Vector3 } from 'three';
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  Discard,
  Fn,
  If,
  instanceIndex,
  mix,
  smoothstep,
  uint,
  uniform,
  uvec3,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { DoubleSide, MeshBasicNodeMaterial, NormalBlending, type Node } from 'three/webgpu';
import { srgbToLinear } from '../../../lib/shading/node';
import type { MeadowFrame } from './frame';

/** 빗줄기 재질이 읽는 값 (uniform 노드). 층이 프레임마다 채운다. */
export function createRainUniforms() {
  return {
    /** 카메라 기준 상자의 아래 모서리와 크기 */
    boxMin: uniform(new Vector3()),
    boxSize: uniform(new Vector3()),
    /** 지금까지 떨어진 거리 */
    fall: uniform(0),
    /** 지금까지 바람에 밀린 수평 거리 */
    drift: uniform(new Vector2()),
    velocity: uniform(new Vector3()),
    fallJitter: uniform(0),
    streakSeconds: uniform(0),
    width: uniform(0),
    /** 줄기 색 (화면 출력값 sRGB) */
    color: uniform(new Vector3()),
    opacity: uniform(0),
  };
}
export type RainUniforms = ReturnType<typeof createRainUniforms>;

const SHIFT16 = uvec3(uint(16), uint(16), uint(16));
const pcg3d = Fn(([v0]: [Node<'uvec3'>]) => {
  const xorShift = (n: Node<'uvec3'>) => {
    const bits = n as unknown as Node<'uint'>;
    return bits.bitXor(bits.shiftRight(SHIFT16 as unknown as Node<'uint'>)) as unknown as Node<'uvec3'>;
  };
  const v = v0.mul(uint(1664525)).add(uint(1013904223)).toVar();
  v.x.addAssign(v.y.mul(v.z));
  v.y.addAssign(v.z.mul(v.x));
  v.z.addAssign(v.x.mul(v.y));
  v.assign(xorShift(v));
  v.x.addAssign(v.y.mul(v.z));
  v.y.addAssign(v.z.mul(v.x));
  v.z.addAssign(v.x.mul(v.y));
  return v;
});

/**
 * 빗줄기 (GLSL `rain.vert`·`rain.frag`의 TSL판). 줄기 하나는 속도 방향으로 늘인 얇은 사각형이고 카메라를 향해 돈다.
 * 자리는 인스턴스 번호의 해시로 정한다. 줄기는 세상에 붙어 있고(카메라가 움직여도 제자리), 카메라 둘레 상자를 벗어나면 반대쪽으로 되돌아온다.
 * 하늘빛보다 조금 밝은 반투명 선이고 폭 가운데가 가장 진하다. 색은 화면 출력값(sRGB)을 선형으로 바꿔 낸다.
 */
export function createRainMaterial(frame: MeadowFrame, u: RainUniforms): MeshBasicNodeMaterial {
  const vAlpha = varyingProperty('float', 'vRainAlpha');
  const vAcross = varyingProperty('float', 'vRainAcross');
  const material = new MeshBasicNodeMaterial();
  // 줄기 사각형은 카메라를 향해 돌지만 감긴 방향이 줄기마다 달라 양면을 그린다.
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = NormalBlending;

  material.vertexNode = Fn(() => {
    const corner = attribute('position', 'vec2');
    const id = instanceIndex;
    const seed = vec3(pcg3d(uvec3(id, id.mul(uint(7)).add(uint(3)), uint(1898)))).div(4294967296);
    // 떨어지는 빠르기 몫은 1/60 단위로 끊는다. 그래야 CPU가 떨어진 거리를 (상자 높이 × 60)마다 되감아도 줄기가 튀지 않는다.
    const jitter = seed.x.mul(37).add(seed.z.mul(11)).fract().mul(2).sub(1);
    const speed = jitter.mul(u.fallJitter).mul(60).add(0.5).floor().div(60).add(1);

    const raw = seed.mul(u.boxSize).add(vec3(u.drift.x, u.fall.mul(speed).negate(), u.drift.y));
    const origin = frame.cameraPos.add(u.boxMin);
    const local = raw.sub(origin).mod(u.boxSize).toVar();
    const head = origin.add(local);

    const velocity = vec3(u.velocity.x, u.velocity.y.mul(speed), u.velocity.z);
    const tail = head.sub(velocity.mul(u.streakSeconds));
    const world = mix(head, tail, corner.y).toVar();

    const toCamera = frame.cameraPos.sub(head);
    const dist = toCamera.length();
    const sideRaw = cross(velocity, toCamera);
    const side = sideRaw.div(sideRaw.length().max(1e-4));
    const widen = dist.mul(0.03).add(1);
    world.addAssign(side.mul(corner.x).mul(u.width).mul(widen));

    // 카메라 바로 앞의 줄기와 상자 가장자리·위아래의 줄기는 흐리게 해 경계가 보이지 않게 한다.
    const horizontal = head.xz.sub(frame.cameraPos.xz).length();
    const radius = u.boxSize.x.mul(0.5);
    vAlpha.assign(
      smoothstep(1.5, 5.0, dist)
        .mul(smoothstep(radius.mul(0.5), radius.mul(0.95), horizontal).oneMinus())
        .mul(smoothstep(0, 4, local.y))
        .mul(smoothstep(u.boxSize.y.sub(6), u.boxSize.y, local.y).oneMinus())
        .div(widen),
    );
    vAcross.assign(corner.x);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const alpha = u.opacity.mul(vAlpha).mul(vAcross.mul(vAcross).oneMinus());
    If(alpha.lessThan(0.003), () => {
      Discard();
    });
    return vec4(srgbToLinear(u.color), alpha);
  })();
  return material;
}
