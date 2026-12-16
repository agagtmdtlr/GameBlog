import { cameraPosition, dot, float, normalize, normalWorldGeometry, positionWorld, pow, saturate } from 'three/tsl';
import { AdditiveBlending, BackSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { emitSrgb } from '../../../lib/shading/node';
import { vec3 } from 'three/tsl';

type F = Node<'float'>;

/** 보는 쪽을 향하는 정도 (정면 1, 윤곽 0) */
export function facing(): F {
  return saturate(dot(normalize(normalWorldGeometry), normalize(cameraPosition.sub(positionWorld))));
}

/** 프레넬 림: 윤곽 쪽이 1에 가까운 값. `power`가 클수록 가장자리에 좁게 모인다 */
export function rim(power: number): F {
  return pow(float(1).sub(facing()), power);
}

/**
 * 몸 밖으로 번지는 둘레 빛 껍데기 (docs/plans/materialStyles.md 부품 D). 몸보다 큰 같은 모양을 뒷면만 더하기 섞기로 그린다.
 * 껍데기 뒷면의 보는 각이 윤곽(껍데기 바깥 끝)에서 0이 되고 몸 윤곽 쪽으로 올라가서, 몸 가까이가 밝고 바깥으로 옅어진다.
 */
export function createGlowShell(color: readonly [number, number, number], strength: number, falloff = 1.6): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial({ side: BackSide });
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  const c = saturate(dot(normalize(normalWorldGeometry), normalize(cameraPosition.sub(positionWorld))).negate());
  const a = pow(saturate(c.div(0.6)), falloff).mul(strength);
  material.fragmentNode = emitSrgb(vec3(...color), a);
  return material;
}
