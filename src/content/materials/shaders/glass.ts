import { float, Fn, mix, normalGeometry, normalize, normalLocal, normalView, screenUV, smoothstep, vec2, vec3, vec4, positionGeometry, viewportMipTexture } from 'three/tsl';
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

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/**
 * 젤리 눌림 uniform (CPU가 매 프레임 채운다): 쉴 때 위아래 출렁임 양 `idle`(`jellyIdle`), 몸 좌표의 누르는 축(단위)과
 * 눌림 양 `amount`(`jelly.ts`의 `JellySpring`). CPU 값이라 젤리 속 물체·눈도 같은 변형으로 움직일 수 있다.
 */
export interface JellyDeform {
  readonly idle: F;
  readonly axis: V3;
  readonly amount: F;
}

/** 축 방향 눌림: 축 방향 1 − s배, 옆 1 + s/2배 (`jelly.ts`의 `squashMatrix`와 같은 식) */
function squashPosition(p: V3, axis: V3, s: F): V3 {
  const along = float(1).sub(s);
  const side = s.mul(0.5).add(1);
  return p.mul(side).add(axis.mul(p.dot(axis)).mul(along.sub(side)));
}

/** 같은 눌림의 법선 (역전치 행렬: 축 방향 1/(1 − s), 옆 1/(1 + s/2)). 정규화는 부르는 쪽이 한다 */
function squashNormal(n: V3, axis: V3, s: F): V3 {
  const along = float(1).sub(s);
  const side = s.mul(0.5).add(1);
  return n.div(side).add(axis.mul(n.dot(axis)).mul(float(1).div(along).sub(float(1).div(side))));
}

/**
 * 젤리 몸(과 둘레 빛 껍데기)의 정점 자리: 쉴 때의 위아래 출렁임에 누른 눌림을 겹친다. 법선도 같은 변형으로 고쳐
 * 가장자리 빛(프레넬)과 굴절이 눌린 모양을 따른다 (`normalLocal`을 바꾸면 뒤의 법선 노드가 모두 이것을 쓴다).
 */
export function jellyPosition(deform: JellyDeform): V3 {
  return Fn(() => {
    const up = vec3(0, 1, 0);
    const idle = deform.idle;
    const n = squashNormal(squashNormal(normalGeometry, up, idle), deform.axis, deform.amount);
    normalLocal.assign(normalize(n));
    return squashPosition(squashPosition(positionGeometry, up, idle), deform.axis, deform.amount);
  })() as V3;
}

/**
 * Jelly Squish (투명 젤리): 뒷배경을 덜 흐리게(속이 비친다) 읽고 보라색을 짙게 입힌다. 몸은 쉴 때 위아래로 출렁이고,
 * 누르면 그 점의 방향으로 눌렸다 되튄다 (`jellyPosition`, 눌림 값은 CPU 스프링).
 */
export function createJellyMaterial(deform: JellyDeform): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  material.positionNode = jellyPosition(deform);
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
