import { Vector2, Vector3 } from 'three';
import {
  attribute,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cross,
  Discard,
  exp,
  Fn,
  If,
  max,
  mix,
  positionGeometry,
  uniform,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { AdditiveBlending, DoubleSide, MeshBasicNodeMaterial } from 'three/webgpu';
import { srgbToLinear } from '../../../lib/shading/node';
import type { MeadowFrame } from './frame';

/** 번개 재질이 읽는 값 (uniform 노드). 줄기와 구름 속 번쩍임이 색·밝기를 함께 쓴다. */
export function createLightningUniforms() {
  return {
    /** 심, 번짐의 폭 */
    width: uniform(new Vector2()),
    /** 빛 색 (화면 출력값 sRGB) */
    color: uniform(new Vector3()),
    flash: uniform(0),
    /** 구름 속 번쩍임의 자리·반지름·세기 */
    center: uniform(new Vector3()),
    size: uniform(0),
    glow: uniform(0),
  };
}
export type LightningUniforms = ReturnType<typeof createLightningUniforms>;

const blend = (material: MeshBasicNodeMaterial): MeshBasicNodeMaterial => {
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  return material;
};

/**
 * 번개 줄기 (GLSL `lightning.vert`·`lightning.frag`의 TSL판). 마디 하나가 사각형 하나이고 마디 방향으로 늘여 카메라를 향해 돈다.
 * 같은 마디를 가는 심(`aGlow` 0)과 넓은 번짐(`aGlow` 1)으로 두 번 그린다. 심은 거의 흰빛이고 번짐은 푸른빛으로 퍼진다.
 * 화면에 더한다(가산 혼합). 색은 화면 출력값(sRGB)을 선형으로 바꿔 낸다 (WebGPU 길은 선형 프레임 버퍼에 더하므로 번쩍이는 곳에서 GLSL 길과 조금 다르다).
 * 번개는 안개 너머 멀리서 치므로 안개를 조금만 받는다.
 */
export function createBoltMaterial(frame: MeadowFrame, u: LightningUniforms): MeshBasicNodeMaterial {
  const vAcross = varyingProperty('float', 'vBoltAcross');
  const vGlow = varyingProperty('float', 'vBoltGlow');
  const vWeight = varyingProperty('float', 'vBoltWeight');
  const vDistance = varyingProperty('float', 'vBoltDistance');
  const material = blend(new MeshBasicNodeMaterial());

  material.vertexNode = Fn(() => {
    const aEnd = attribute('aEnd', 'vec3');
    const aCorner = attribute('aCorner', 'vec2');
    const aWeight = attribute('aWeight', 'float');
    const aGlow = attribute('aGlow', 'float');
    const world = mix(positionGeometry, aEnd, aCorner.y).toVar();
    const toCamera = frame.cameraPos.sub(world);
    const sideRaw = cross(aEnd.sub(positionGeometry), toCamera);
    const side = sideRaw.div(sideRaw.length().max(1e-4));
    const width = mix(u.width.x, u.width.y, aGlow).mul(mix(0.55, 1.0, aWeight));
    world.addAssign(side.mul(aCorner.x).mul(width));
    vAcross.assign(aCorner.x);
    vGlow.assign(aGlow);
    vWeight.assign(aWeight);
    vDistance.assign(toCamera.length());
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const edge = vAcross.mul(vAcross).oneMinus();
    const core = edge.mul(edge);
    const halo = edge.mul(edge).mul(edge).mul(0.22);
    const shape = mix(core, halo, vGlow);
    const tint = mix(vec3(1), u.color, vGlow.mul(0.8).add(0.2));
    const light = tint.mul(shape).mul(u.flash).mul(mix(0.6, 1.0, vWeight)).mul(frame.fog(vDistance).mul(0.35).oneMinus());
    If(max(light.r, max(light.g, light.b)).lessThan(0.002), () => {
      Discard();
    });
    return vec4(srgbToLinear(light), 1);
  })();
  return material;
}

/**
 * 번개가 친 구름 속이 번쩍이는 빛 (GLSL `lightningGlow.*`의 TSL판). 구름 자리에 카메라를 향한 큰 사각형 하나를 둔다.
 * 가운데가 밝고 가장자리로 부드럽게 사라지며 화면에 더한다. 하늘의 한 부분만 밝아져 번개가 어디서 쳤는지 보인다.
 */
export function createCloudGlowMaterial(frame: MeadowFrame, u: LightningUniforms): MeshBasicNodeMaterial {
  const vUv = varyingProperty('vec2', 'vCloudUv');
  const material = blend(new MeshBasicNodeMaterial());

  material.vertexNode = Fn(() => {
    const corner = attribute('position', 'vec2');
    const toCamera = frame.cameraPos.sub(u.center).normalize();
    const right = cross(vec3(0, 1, 0), toCamera).normalize();
    const up = cross(toCamera, right);
    // 구름 속 빛은 옆으로 넓게 퍼진다.
    const world = u.center.add(right.mul(corner.x).mul(1.4).add(up.mul(corner.y).mul(0.8)).mul(u.size));
    vUv.assign(corner);
    return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  })();

  material.fragmentNode = Fn(() => {
    const r2 = vUv.dot(vUv);
    const falloff = exp(r2.mul(-2.5)).sub(Math.exp(-2.5)).max(0);
    const light = u.color.mul(falloff).mul(u.flash).mul(u.glow);
    If(max(light.r, max(light.g, light.b)).lessThan(0.002), () => {
      Discard();
    });
    return vec4(srgbToLinear(light), 1);
  })();
  return material;
}

