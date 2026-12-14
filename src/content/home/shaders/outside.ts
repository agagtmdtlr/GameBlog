import type { Matrix4, Texture, Vector2, Vector3 } from 'three';
import {
  abs,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  dot,
  exp,
  float,
  fract,
  Fn,
  frontFacing,
  length,
  max,
  mix,
  modelWorldMatrix,
  normalGeometry,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { DoubleSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { floatNode, vec3Node } from '../../../lib/shading/node';
import type { FloatInput, Vec3Input } from '../../../lib/shading';

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/**
 * 창밖 풍경 재질이 읽는 값 (`outside.vert`·`outside.frag`의 uniform과 같은 이름). 공유 uniform이나 `Vector`는 그 객체를 함께 참조하고,
 * 바꾸면 다음 그리기에 바로 따른다 (`outsideView.ts`가 프레임마다 채운다).
 */
export interface OutsideInputs {
  readonly uTime: FloatInput;
  readonly uWireSway: FloatInput;
  readonly uSunDirection: Vec3Input;
  readonly uSunColor: Vec3Input;
  readonly uAmbient: Vec3Input;
  readonly uSunLight: FloatInput;
  readonly uShade: FloatInput;
  readonly uLeafGlow: FloatInput;
  readonly uVeins: FloatInput;
  readonly uBark: FloatInput;
  readonly uWindowColor: Vec3Input;
  readonly uWindowLight: FloatInput;
  readonly uLit: FloatInput;
  readonly uSky: { readonly value: Texture };
  readonly uSkyInverse: { readonly value: Matrix4 };
  readonly uSkySize: { readonly value: Vector2 };
  readonly uSkyBrightness: FloatInput;
  readonly uHaze: FloatInput;
  readonly uHazeStart: FloatInput;
  readonly uHazeDistance: FloatInput;
  readonly uMetersPerUnit: FloatInput;
  /** 나뭇가지 재질만: 바람 세기와 큰 가지 끝이 옮겨 가는 몫 */
  readonly uBranchWind?: FloatInput;
  readonly uBranchSway?: { readonly value: Vector3 };
}

/** 잎맥 몫 (0~1): 가운데 맥과 끝 쪽으로 비스듬히 뻗는 곁맥 */
const leafVeins = Fn(([uv]: [V2]) => {
  const t = abs(uv.y);
  const rib = exp(pow(t.div(0.07), 2).negate()).mul(float(1).sub(uv.x.mul(0.6)));
  const side = abs(fract(uv.x.sub(t.mul(0.55)).mul(5).add(0.5)).sub(0.5));
  const branchVein = float(1)
    .sub(smoothstep(0.03, 0.09, side))
    .mul(float(1).sub(smoothstep(0.55, 0.95, t)))
    .mul(smoothstep(0.08, 0.2, uv.x))
    .mul(step(0.1, t));
  return max(rib, branchVein.mul(0.55));
});

/**
 * 창밖 풍경 (`outside.vert`·`outside.frag`의 TSL판, 단계 8b). 이웃 지붕·건물, 전봇대·전깃줄, 나뭇가지·잎을 선형 RGB로 노을빛을 받아 그리고,
 * 멀수록 뒤 하늘 판의 색으로 옅어진다. 하늘 판이 톤 매핑 없이 sRGB로 나가므로 여기도 톤 매핑 없이 낸다
 * (GLSL판은 `linearToSrgb`로 바꿔 냈고, 이쪽은 렌더러가 sRGB로 바꾸므로 선형 값을 그대로 낸다). `branchSway`면 나뭇가지·잎 흔들림을 켠다.
 */
export function createOutsideNodeMaterial(u: OutsideInputs, branchSway: boolean): MeshBasicNodeMaterial {
  const time = floatNode(u.uTime);
  const wireSway = floatNode(u.uWireSway);
  const sunDirection = vec3Node(u.uSunDirection);
  const sunColor = vec3Node(u.uSunColor);
  const ambient = vec3Node(u.uAmbient);
  const sunLight = floatNode(u.uSunLight);
  const shade = floatNode(u.uShade);
  const leafGlow = floatNode(u.uLeafGlow);
  const veins = floatNode(u.uVeins);
  const bark = floatNode(u.uBark);
  const windowColor = vec3Node(u.uWindowColor);
  const windowLight = floatNode(u.uWindowLight);
  const lit = floatNode(u.uLit);
  const skyInverse = uniform(u.uSkyInverse.value);
  const skySize = uniform(u.uSkySize.value);
  const skyBrightness = floatNode(u.uSkyBrightness);
  const hazeAmount = floatNode(u.uHaze);
  const hazeStart = floatNode(u.uHazeStart);
  const hazeDistance = floatNode(u.uHazeDistance);
  const metersPerUnit = floatNode(u.uMetersPerUnit);
  const sky = texture(u.uSky.value);
  const branchWind = u.uBranchWind ? floatNode(u.uBranchWind) : null;
  const branchOffset = u.uBranchSway ? uniform(u.uBranchSway.value) : null;

  const aColor = attribute('aColor', 'vec3') as V3;
  const aGlow = attribute('aGlow', 'float') as F;
  const aLeaf = attribute('aLeaf', 'float') as F;
  const aSway = attribute('aSway', 'float') as F;
  const aUv = attribute('aUv', 'vec2') as V2;
  const vWorld = varyingProperty('vec3', 'vOutsideWorld');
  const vNormal = varyingProperty('vec3', 'vOutsideNormal');

  const material = new MeshBasicNodeMaterial();
  material.side = DoubleSide;

  material.vertexNode = Fn(() => {
    const p = positionGeometry.toVar();
    const w = aSway.mul(wireSway);
    p.x.addAssign(w.mul(sin(time.mul(0.9).add(positionGeometry.y.mul(0.05)))));
    p.z.addAssign(w.mul(0.5).mul(sin(time.mul(1.3).add(positionGeometry.y.mul(0.07)).add(1))));
    if (branchSway && branchWind && branchOffset) {
      // 한 그리기에 꼭짓점 버퍼 8개 한도 때문에 굽힘·떨림·잎 씨앗을 한 속성에 묶어 읽는다
      const aBranch = attribute('aBranch', 'vec3') as V3;
      const aBend = aBranch.x;
      const aFlutter = aBranch.y;
      const aLeafSeed = aBranch.z;
      const f = aFlutter.mul(branchWind).mul(0.12).mul(sin(time.mul(aLeafSeed.mul(2).add(3)).add(aLeafSeed.mul(40))));
      p.addAssign(branchOffset.mul(aBend).add(vec3(f, f.mul(0.6), f)));
    }
    const world = modelWorldMatrix.mul(vec4(p, 1));
    vWorld.assign(world.xyz);
    vNormal.assign(normalize(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz));
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(world);
  })();

  // 카메라에서 이 자리를 지나 뒤 하늘 판에 닿는 곳의 하늘색 (판 그림 좌표로 읽는다)
  const skyBehind = Fn(() => {
    const o = skyInverse.mul(vec4(cameraPosition, 1)).xyz;
    const d = skyInverse.mul(vec4(vWorld, 1)).xyz.sub(o);
    const t = o.z.negate().div(select(abs(d.z).lessThan(1e-5), float(1e-5), d.z));
    const uv = o.xy.add(d.xy.mul(t)).div(skySize).add(0.5);
    return sky.sample(clamp(uv, 0, 1)).rgb.mul(skyBrightness);
  });

  material.fragmentNode = Fn(() => {
    const n = select(frontFacing, vNormal, vNormal.negate()).toVar();
    n.assign(normalize(n));
    const toCamera = normalize(cameraPosition.sub(vWorld));
    const albedo = aColor.toVar();
    const vein = float(0).toVar();
    // 잎: 잎자루 쪽이 조금 밝고 노르스름하며, 가장자리는 조금 어둡다
    const leaf = aLeaf.greaterThan(0.5);
    const leafVein = leafVeins(aUv).mul(veins);
    const leafAlbedo = albedo
      .mul(float(1).add(float(1).sub(aUv.x).mul(0.25)))
      .mul(float(1).sub(smoothstep(0.7, 1.0, abs(aUv.y)).mul(0.25)))
      .toVar();
    // 나무껍질: 둘레를 따라 갈라진 세로 결이 길이를 따라 조금씩 굽는다
    const around = aUv.y.sub(1).mul(6.2831853);
    const ridge = sin(around.mul(7).add(sin(aUv.x.mul(2.3)).mul(1.8)).add(sin(aUv.x.mul(0.7).add(around.mul(2))))).mul(0.5).add(0.5);
    const barkAlbedo = albedo.mul(mix(float(1), ridge.mul(0.6).add(0.65), bark));
    vein.assign(select(leaf, leafVein, float(0)));
    albedo.assign(select(leaf, mix(leafAlbedo, leafAlbedo.mul(vec3(1.7, 1.6, 0.9)), leafVein), select(aUv.y.greaterThanEqual(1), barkAlbedo, albedo)));

    const color = albedo.mul(ambient.mul(shade).add(sunColor.mul(max(dot(n, sunDirection), 0)).mul(sunLight))).toVar();
    // 잎은 해를 등지고 볼 때 빛이 비쳐 밝다 (잎맥은 더 밝게 비친다)
    color.addAssign(aLeaf.mul(albedo).mul(vein.add(1)).mul(sunColor).mul(leafGlow).mul(pow(max(dot(toCamera.negate(), sunDirection), 0), 2)));
    // 창: 시드가 켜진 몫보다 작으면 불이 켜져 있다 (창마다 조금 다른 밝기)
    const seed = aGlow.sub(1);
    const on = step(seed, lit);
    const windowShade = windowColor.mul(windowLight).mul(fract(seed.mul(7.31)).mul(0.3).add(0.7));
    color.assign(select(aGlow.greaterThan(0.5), mix(color, windowShade, on), color));
    const meters = max(length(vWorld.sub(cameraPosition)).mul(metersPerUnit).sub(hazeStart), 0);
    const haze = hazeAmount.mul(float(1).sub(exp(meters.negate().div(hazeDistance))));
    color.assign(mix(color, skyBehind(), haze));
    return vec4(color, 1);
  })();

  return material;
}
