import { InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, type Matrix4, type Texture, type Vector3 } from 'three';
import {
  abs,
  attribute,
  Break,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  cos,
  Discard,
  dot,
  exp,
  float,
  Fn,
  If,
  Loop,
  max,
  min,
  mix,
  mod,
  modelWorldMatrix,
  normalize,
  positionGeometry,
  pow,
  screenSize,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uniformArray,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { AdditiveBlending, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { emitSrgb, floatNode, linearToSrgb, vec2Node, vec3Node } from '../../../lib/shading/node';
import type { FloatInput, PbrScreenLights, Vec2Input, Vec3Input } from '../../../lib/shading';

type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;

/** 먼지 재질이 읽는 값 (`dustMotes.ts`의 GLSL판 uniform과 같은 이름). 공유 객체는 함께 참조한다 */
export interface DustInputs {
  readonly uTime: FloatInput;
  readonly uScale: FloatInput;
  readonly uMinPixels: FloatInput;
  readonly uBoxMin: Vec3Input;
  readonly uBoxSize: Vec3Input;
  readonly uDrift: Vec3Input;
  readonly uWobble: Vec2Input;
  readonly uTwinkle: Vec2Input;
  readonly uFocus: FloatInput;
  readonly uFocusFade: Vec2Input;
  readonly uLightMask: { readonly value: Texture };
  readonly uLightMaskMatrix: { readonly value: Matrix4 };
  readonly uLitColor: Vec3Input;
  readonly uLitIntensity: FloatInput;
  readonly uShadeIntensity: FloatInput;
  readonly uMinStrength: FloatInput;
  /** 화면 빛을 받은 먼지의 밝기 배수 */
  readonly uScreenGain: FloatInput;
}

/**
 * 먼지 알갱이를 그릴 네모 꼭짓점 넷과 먼지별 속성(자리 비율·크기·씨앗)을 가진 실례 지오메트리.
 * WebGPU의 점은 항상 1px라 GLSL의 `gl_PointSize` 대신 화면 크기로 키운 네모를 쓴다.
 * 속성 이름은 GLSL판과 맞춘다: `aRatio`(= GLSL의 `position`), `aSize`, `aSeed`.
 */
export function createDustQuadGeometry(ratio: Float32Array, sizes: Float32Array, seeds: Float32Array): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aRatio', new InstancedBufferAttribute(ratio, 3));
  geometry.setAttribute('aSize', new InstancedBufferAttribute(sizes, 1));
  geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = sizes.length;
  return geometry;
}

/**
 * 공중 먼지 (`dustMotes.ts`의 GLSL판 TSL 번역, 단계 8b). 움직임·빛줄기 판정은 같고, 알갱이는 점 대신 화면 크기 `pixels`로 키운 네모다.
 * 가산 혼합이 선형 프레임 버퍼에서 일어나 GLSL판(sRGB 값 그대로 더함)과 겹친 자리가 조금 다르게 밝다.
 * `uLightMask`는 창 빛줄기 그림이다 (WebGPU 길에서는 `windowMask.ts`가 그린다).
 * `panels`는 먼지를 비추는 판 광원(모니터 화면)이다. 판 앞쪽 먼지가 그 색으로 반짝이고, 감쇠는 공용 PBR의 화면 빛과 같다.
 * 알갱이가 작아 꼭짓점에서 한 번만 잰다. 그림자는 받지 않는다.
 */
export function createDustNodeMaterial(u: DustInputs, panels: PbrScreenLights): MeshBasicNodeMaterial {
  const time = floatNode(u.uTime);
  const scale = floatNode(u.uScale);
  const minPixels = floatNode(u.uMinPixels);
  const boxMin = vec3Node(u.uBoxMin);
  const boxSize = vec3Node(u.uBoxSize);
  const drift = vec3Node(u.uDrift);
  const wobbleParams = vec2Node(u.uWobble);
  const twinkleParams = vec2Node(u.uTwinkle);
  const focus = floatNode(u.uFocus);
  const focusFade = vec2Node(u.uFocusFade);
  const litColor = vec3Node(u.uLitColor);
  const litIntensity = floatNode(u.uLitIntensity);
  const shadeIntensity = floatNode(u.uShadeIntensity);
  const minStrength = floatNode(u.uMinStrength);
  const maskMatrix = uniform(u.uLightMaskMatrix.value);
  const mask = texture(u.uLightMask.value);
  const screenGain = floatNode(u.uScreenGain);
  const panelCount = floatNode(panels.count);
  const panelSize = floatNode(panels.size);
  const panelPos = uniformArray(panels.positions as Vector3[], 'vec3');
  const panelNormal = uniformArray(panels.normals as Vector3[], 'vec3');
  const panelColor = uniformArray(panels.colors as Vector3[], 'vec3');

  const aRatio = attribute('aRatio', 'vec3') as V3;
  const aSize = attribute('aSize', 'float') as F;
  const aSeed = attribute('aSeed', 'vec4') as V4;
  const vWorld = varyingProperty('vec3', 'vDustWorld');
  const vFade = varyingProperty('float', 'vDustFade');
  const vTwinkle = varyingProperty('float', 'vDustTwinkle');
  const vQuad = varyingProperty('vec2', 'vDustQuad');
  const vScreen = varyingProperty('vec3', 'vDustScreen');

  const material = new MeshBasicNodeMaterial();
  material.blending = AdditiveBlending;
  material.transparent = true;
  // 깊이를 쓰면 SSAO가 알갱이 둘레를 어둡게 칠해 검은 점이 박힌다 (2026-12-17). 피사계 심도를 체인에 다시 넣으면
  // 먼지가 뒤 배경의 깊이로 흐려지지만, 초점 깊이 구간의 먼지만 그려(`uFocusFade`) 크게 번지지 않는다.
  material.depthWrite = false;

  material.vertexNode = Fn(() => {
    const t = time;
    const w = wobbleParams.y;
    const wobble = vec3(
      sin(t.mul(w).mul(aSeed.x.add(0.7)).add(aSeed.w.mul(6.283))),
      cos(t.mul(w).mul(aSeed.y.add(0.6)).add(aSeed.x.mul(6.283))),
      sin(t.mul(w).mul(aSeed.z.add(0.5)).add(aSeed.y.mul(6.283))),
    ).mul(wobbleParams.x);
    const local = boxMin.add(aRatio.mul(boxSize)).add(drift.mul(t).mul(aSeed.xyz.add(0.5))).add(wobble);
    // 상자 밖으로 나가면 반대쪽으로 돌아 들어온다 (GLSL의 mod: x - y*floor(x/y))
    const rel = local.sub(boxMin);
    const inBox = mod(rel, boxSize);
    const edge = min(inBox, boxSize.sub(inBox)).div(boxSize.mul(0.08));
    const fade = clamp(min(min(edge.x, edge.y), edge.z), 0, 1).toVar();
    const world = modelWorldMatrix.mul(vec4(boxMin.add(inBox), 1));
    vWorld.assign(world.xyz);
    // 판 광원이 이 자리에 주는 빛: 판 앞쪽 몫(cos) × 1 / (거리² + 크기²)
    const screenLight = vec3(0).toVar();
    Loop(panels.positions.length, ({ i }: { i: Node<'int'> }) => {
      If(float(i).greaterThanEqual(panelCount), () => {
        Break();
      });
      const fromPanel = world.xyz.sub(panelPos.element(i) as unknown as V3);
      const d2 = dot(fromPanel, fromPanel);
      const facing = max(dot(fromPanel, normalize(panelNormal.element(i) as unknown as V3)), 0).div(max(d2, 1e-6).sqrt());
      screenLight.addAssign((panelColor.element(i) as unknown as V3).mul(facing).div(d2.add(panelSize.mul(panelSize))));
    });
    screenLight.mulAssign(screenGain);
    // 화면 바로 앞에서도 흰 점으로 타지 않고 화면 색이 남게 가장 밝은 채널로 누르고, 창빛 먼지와 같은 sRGB 값·세기로 맞춘다
    const pressed = screenLight.div(max(max(screenLight.x, screenLight.y), screenLight.z).add(1));
    vScreen.assign(linearToSrgb(pressed).mul(litIntensity));
    vTwinkle.assign(float(1).sub(twinkleParams.x.mul(pow(sin(t.mul(twinkleParams.y).mul(aSeed.w.add(0.5)).add(aSeed.z.mul(6.283))), 2))));
    const view = cameraViewMatrix.mul(world);
    const clip = cameraProjectionMatrix.mul(view).toVar();
    const pixels = aSize.mul(scale).div(view.z.negate());
    // 너무 작은 먼지는 최소 크기로 그리고 대신 옅게 한다.
    fade.mulAssign(min(float(1), pixels.div(minPixels)));
    fade.mulAssign(float(1).sub(smoothstep(focusFade.x, focusFade.y, abs(float(1).sub(focus.div(view.z.negate()))))));
    vFade.assign(fade);
    vQuad.assign(positionGeometry.xy);
    // 화면에서 한 변이 `max(pixels, minPixels)`px인 네모: 중심에서 반 변(px)을 클립 좌표로 옮긴다
    const side = max(pixels, minPixels);
    clip.xy.addAssign(positionGeometry.xy.mul(side).div(screenSize).mul(clip.w));
    return clip;
  })();

  material.fragmentNode = Fn(() => {
    const p = vQuad;
    const r2 = dot(p, p);
    If(r2.greaterThan(1), () => {
      Discard();
    });
    const disc = exp(r2.mul(-3)).mul(float(1).sub(r2));
    // 창 틈새 빛줄기 안에 있는지: 빛 가림 그림을 해 방향으로 비춘 자리에서 읽는다.
    const maskUv = maskMatrix.mul(vec4(vWorld, 1)).xy;
    const inside = step(0, maskUv.x).mul(step(maskUv.x, 1)).mul(step(0, maskUv.y)).mul(step(maskUv.y, 1));
    const lit = mask.sample(clamp(maskUv, 0, 1)).r.mul(inside);
    const shape = disc.mul(vFade);
    const color = litColor.mul(mix(shadeIntensity, litIntensity.mul(vTwinkle), lit)).add(vScreen.mul(vTwinkle)).mul(shape).toVar();
    const strength = max(max(color.x, color.y), color.z);
    // 거의 보이지 않는 픽셀은 버린다
    If(strength.lessThan(minStrength), () => {
      Discard();
    });
    return emitSrgb(color);
  })();

  return material;
}
