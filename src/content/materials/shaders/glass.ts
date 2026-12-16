import { float, mix, normalView, screenUV, smoothstep, time, vec2, vec3, vec4, positionGeometry, viewportMipTexture } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { srgbToLinear } from '../../../lib/shading/node';
import { rim } from './common';

/** 몸 뒤 화면을 밉 단계 `mip`로 읽은 색 (높을수록 흐리다). 화면 복사는 이 재질을 그릴 때 한다 */
function backdrop(uv: Node<'vec2'>, mip: number): Node<'vec3'> {
  return (viewportMipTexture(uv, float(mip)) as unknown as Node<'vec4'>).rgb;
}

/**
 * Frosted Membrane (서리 낀 반투명 막): 몸 뒤 화면을 밉 단계로 흐려 읽고(뒷배경 흐림) 푸른 색을 입힌 뒤,
 * 가장자리(프레넬)를 밝게 한다. 흐림 단계 `mip`가 높을수록 뿌옇다.
 */
export function createFrostedMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  const f = rim(2);
  const uv = screenUV.add(normalView.xy.mul(0.03));
  const back = backdrop(uv, 5);
  const tint = srgbToLinear(vec3(0.2, 0.55, 1));
  const body = mix(back.mul(0.55).add(tint.mul(0.55)), tint.mul(1.1), 0.25);
  const edge = srgbToLinear(vec3(0.75, 0.9, 1));
  material.fragmentNode = vec4(mix(body, edge, f.mul(0.85)), 1);
  return material;
}

/**
 * Jelly Squish (투명 젤리): 뒷배경을 덜 흐리게(속이 비친다) 읽고 보라색을 짙게 입힌다. `squish`가 0~1로
 * 몸을 위아래로 눌렀다 편다 (정점 이동, `positionNode`).
 */
export function createJellyMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  const wobble = time.mul(3).sin().mul(0.1);
  const p = positionGeometry;
  material.positionNode = vec3(p.x.mul(float(1).sub(wobble.mul(0.5))), p.y.mul(wobble.add(1)), p.z.mul(float(1).sub(wobble.mul(0.5))));
  const f = rim(2.4);
  const uv = screenUV.add(normalView.xy.mul(0.05));
  const back = backdrop(uv, 2.5);
  const purple = srgbToLinear(vec3(0.72, 0.3, 0.92));
  const body = mix(back.mul(1.1), purple, 0.42);
  const edge = srgbToLinear(vec3(1, 0.8, 1));
  const gloss = smoothstep(0.75, 0.9, vec2(normalView.x, normalView.y).dot(vec2(-0.45, 0.8)).add(0.1)).mul(0.5);
  material.fragmentNode = vec4(mix(body, edge, f.mul(0.7)).add(gloss), 1);
  return material;
}
