import { dot, float, max, mix, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import type { Matrix4 } from 'three';
import type { PbrCoat } from '../../../lib/shading';
import { fbm3, valueNoise2 } from '../../../lib/shading/node/noise';
import { DEVICE_HALF_WIDTH, DEVICE_TOP } from '../objects/device';

/**
 * 겉면에 번진 이끼와 얼룩 (docs/content/overgrown.md "겉면"). 공용 PBR의 `coat`로 바탕색과 거칠기만 바꾼다.
 * 색은 선형 RGB다.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const MOSS_DARK = vec3(0.045, 0.11, 0.025);
const MOSS_LIGHT = vec3(0.17, 0.3, 0.06);
const RUST = vec3(0.34, 0.12, 0.035);
const DIRT = vec3(0.16, 0.1, 0.06);

/** 이끼 색: 두 초록이 얼룩덜룩하게 섞인다 */
const mossColor = (p: V3): V3 => mix(MOSS_DARK, MOSS_LIGHT, smoothstep(0.35, 0.7, fbm3(p.mul(38)))) as V3;

/** 노이즈로 가장자리를 뜯어 낸 몫. `mask`가 0.5를 넘는 곳부터 짙어진다 */
const ragged = (mask: F, noise: F, width = 0.12): F => {
  const edge = mask.add(noise.sub(0.5).mul(0.9));
  return smoothstep(0.5 - width, 0.5 + width, edge) as F;
};

/**
 * 게임기 플라스틱: 땅에서 이끼가 기어오르고, 덤불 둘레로 퍼지고, 선반버섯과 윗모서리 밑으로 녹물이 흘러내린다.
 * `toDevice`는 월드 → 게임기 좌표(`onDevice`와 같은 좌표) 행렬이라 게임기를 옮겨도 얼룩이 따라간다.
 */
export function deviceCoat(toDevice: UniformNode<'mat4', Matrix4>, amount: UniformNode<'float'>): PbrCoat {
  return ({ base, roughness, worldPos, normal }) => {
    const p = toDevice.mul(vec4(worldPos, 1)).xyz.toVar();
    const n = toDevice.mul(vec4(normal, 0)).xyz.toVar();
    const noise = fbm3(p.mul(9)).toVar();
    // 앞면은 놀 자리라 낮게만 오른다
    const front = smoothstep(0.5, 0.9, n.z);
    const climb = mix(float(0.42), float(0.17), front);
    const fromGround = p.y.div(climb).oneMinus();
    const bush = p.sub(vec3(DEVICE_HALF_WIDTH * 0.65, DEVICE_TOP, 0)).length().div(0.5).oneMinus().mul(mix(float(1), float(0.55), front));
    const vine = p.x.add(DEVICE_HALF_WIDTH).abs().div(0.09).oneMinus().mul(0.46);
    const ledge = smoothstep(0.6, 0.95, n.y).mul(0.62);
    const moss = ragged(max(max(fromGround, bush), max(vine, ledge)) as F, noise).mul(amount).toVar();

    // 녹물: 세로로 늘어난 노이즈가 줄기를 만든다. 오른쪽 선반버섯 밑과 윗모서리에서 짙다
    const across = p.x.add(p.z);
    const streak = smoothstep(0.52, 0.85, valueNoise2(vec2(across.mul(42), p.y.mul(2.2))));
    const belowShelves = smoothstep(0.34, 0.5, p.x).mul(smoothstep(0.1, 0.35, p.y)).mul(smoothstep(0.98, 0.8, p.y));
    const belowTop = smoothstep(DEVICE_TOP - 0.55, DEVICE_TOP, p.y).mul(mix(float(0.75), float(0.3), front));
    const rust = streak.mul(max(belowShelves, belowTop)).mul(n.y.abs().oneMinus()).mul(0.75).mul(amount);
    // 흙때: 이끼 바로 위까지 옅게
    const dirt = smoothstep(0.75, 0, p.y).mul(0.45).mul(smoothstep(0.3, 0.75, fbm3(p.mul(5).add(7)))).mul(amount);

    base.assign(mix(base, DIRT, dirt));
    base.assign(mix(base, RUST, rust));
    base.assign(mix(base, mossColor(p), moss));
    roughness.assign(mix(roughness, float(0.95), max(moss, rust.mul(0.6))));
  };
}

/** 돌과 통나무: 위를 보는 면과 땅에 닿은 둘레에 이끼가 앉는다 */
export function natureCoat(amount: UniformNode<'float'>): PbrCoat {
  return ({ base, roughness, worldPos, normal }) => {
    const noise = fbm3(worldPos.mul(8));
    const up = smoothstep(0.35, 1, dot(normal, vec3(0, 1, 0))).mul(0.6);
    const low = worldPos.y.sub(0.04).div(0.2).oneMinus().mul(0.8);
    const moss = ragged(max(up, low) as F, noise).mul(amount).toVar();
    base.mulAssign(mix(float(0.72), float(1.12), fbm3(worldPos.mul(21))));
    base.assign(mix(base, mossColor(worldPos), moss));
    roughness.assign(mix(roughness, float(0.95), moss));
  };
}
