import { clamp, dot, exp, float, Fn, max, mix, normalize, pow, reflect, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 PBR 조각의 TSL판 (GLSL `chunks/pbr.glsl`과 같은 식). 금속성·거칠기 Cook-Torrance (GGX, Smith-Schlick, Schlick 프레넬).
 * 색과 빛은 선형 RGB. n, v, l은 정규화한 법선, 표면→카메라, 표면→빛 방향이다.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const PI = 3.14159265;

/**
 * 비스듬할수록 1로 가는 `(1 - cos)^power` (Schlick 프레넬 등). 단위 벡터끼리의 내적도 반올림으로 1을 살짝 넘고, WGSL `pow`는 밑이
 * 음수면 NaN이다. NaN 픽셀 하나가 블룸을 타고 화면에 하얀 사각형으로 번지므로 0에서 자른다.
 */
export const grazing = (cos: F, power: number): F => pow(max(cos.oneMinus(), 0), power);

/** 정면 반사율: 유전체는 4%, 금속은 바탕색 */
export const pbrF0 = Fn(([base, metallic]: [V3, F]) => mix(vec3(0.04), base, metallic));

/** 직사광 하나가 내는 빛. 빛 색 1이면 정면에서 바탕색이 그대로 보이게 PI를 곱한다 */
export const pbrDirect = Fn(([n, v, l, base, metallic, roughness, lightColor]: [V3, V3, V3, V3, F, F, V3]) => {
  const h = normalize(l.add(v));
  const NoL = max(dot(n, l), 0);
  const NoV = max(dot(n, v), 1e-4);
  const NoH = max(dot(n, h), 0);
  const VoH = max(dot(v, h), 0);
  const rough = clamp(roughness, 0.04, 1);
  const a = rough.mul(rough);
  const a2 = a.mul(a);
  const d = NoH.mul(NoH).mul(a2.sub(1)).add(1);
  const D = a2.div(d.mul(d).mul(PI));
  const k = rough.add(1).mul(rough.add(1)).div(8);
  const G = NoV.div(NoV.mul(k.oneMinus()).add(k)).mul(NoL.div(NoL.mul(k.oneMinus()).add(k)));
  const F0 = pbrF0(base, metallic);
  const Fr = F0.add(F0.oneMinus().mul(grazing(VoH, 5)));
  const specular = Fr.mul(D.mul(G)).div(NoV.mul(4).mul(max(NoL, 1e-4)));
  const diffuse = Fr.oneMinus().mul(metallic.oneMinus()).mul(base).div(PI);
  return diffuse.add(specular).mul(lightColor).mul(NoL).mul(PI);
});

/** 둘레 빛(퍼지는 빛·반사 빛)으로 비추기. 거칠기를 고려한 Schlick 프레넬로 나눈다 */
export const pbrAmbientLit = Fn(([n, v, base, metallic, roughness, diffuseLight, specularLight]: [V3, V3, V3, F, F, V3, V3]) => {
  const rough = clamp(roughness, 0.04, 1);
  const NoV = max(dot(n, v), 1e-4);
  const F0 = pbrF0(base, metallic);
  const Fr = F0.add(max(vec3(rough.oneMinus()), F0).sub(F0).mul(grazing(NoV, 5)));
  return diffuseLight.mul(Fr.oneMinus()).mul(metallic.oneMinus()).mul(base).add(specularLight.mul(Fr).mul(rough.mul(0.7).oneMinus()));
});

/** 하늘·땅 반구 앰비언트 (반사는 반사 방향의 반구 색, 거칠수록 법선 쪽 색, 밝은 지평선 띠) */
export const pbrAmbient = Fn(([n, v, up, base, metallic, roughness, skyColor, groundColor]: [V3, V3, V3, V3, F, F, V3, V3]) => {
  const rough = clamp(roughness, 0.04, 1);
  const u = normalize(up);
  const r = reflect(v.negate(), n);
  const hemiN = dot(n, u).mul(0.5).add(0.5);
  const hemiR = smoothstep(-0.25, 0.25, dot(r, u));
  const diffuseLight = mix(groundColor, skyColor, hemiN);
  const specularLight = mix(groundColor, skyColor, mix(hemiR, hemiN, rough)).add(
    skyColor.mul(0.8).mul(exp(dot(r, u).abs().mul(-7))).mul(rough.oneMinus()),
  );
  return pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
});

/** 천의 보풀 광택 (Charlie 분포). `pbrDirect`와 같은 눈금 */
export const pbrSheen = Fn(([n, v, l, sheenColor, sheenRoughness, lightColor]: [V3, V3, V3, V3, F, V3]) => {
  const h = normalize(l.add(v));
  const NoL = max(dot(n, l), 0);
  const NoV = max(dot(n, v), 1e-4);
  const NoH = max(dot(n, h), 0);
  const a = max(sheenRoughness.mul(sheenRoughness), 0.01);
  const invA = float(1).div(a);
  const sin2h = max(NoH.mul(NoH).oneMinus(), 1e-4);
  const D = invA.add(2).mul(pow(sin2h, invA.mul(0.5))).div(2 * PI);
  const V = float(1).div(NoL.add(NoV).sub(NoL.mul(NoV)).mul(4).add(1e-4));
  return sheenColor.mul(D.mul(V)).mul(lightColor).mul(NoL).mul(PI);
});

/** 둘레 빛이 내는 보풀 광택의 어림값: 정면에서 옅고 윤곽에서 짙다 */
export const pbrSheenAmbient = Fn(([n, v, sheenColor, diffuseLight]: [V3, V3, V3, V3]) => {
  const NoV = max(dot(n, v), 0);
  return sheenColor.mul(diffuseLight).mul(grazing(NoV, 3).mul(0.6).add(0.15));
});
