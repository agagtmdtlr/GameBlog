// 공용 PBR 스타일: 금속성·거칠기 워크플로의 Cook-Torrance(GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 계산은 공용 조각 shading/pbr이다. 빛은 직사광 하나와 하늘·땅 반구 앰비언트(반사는 반사 방향의 반구 색)다. 색은 선형 RGB로 받아 ACES 톤 매핑과 sRGB 변환을 해서 낸다.
// 표면 무늬(uSurface 0 이상)를 고르면 shading/surface의 무늬가 밝기·요철·거칠기·금속성을 정한다.
// 환경 큐브 맵(uEnvIntensity 0보다 큼)을 주면 반구 앰비언트 대신 그 맵에서 둘레 빛을 읽는다: 반사는 반사 방향을 거칠수록 흐린 밉으로,
// 퍼지는 빛은 법선 방향을 가장 흐린 밉 가까이에서 읽는다.
// 바탕 그림(uHasMap 1)을 주면 그 sRGB 그림을 선형으로 풀어 바탕색에 곱하고, uMapBump가 0보다 크면 그림의 밝기를 요철 높이로 써서
// 어두운 결·글자 자리가 살짝 파인 것처럼 빛을 받는다 (나무 결, 종이 인쇄면).
// 불투명도(uOpacity)가 1보다 작으면 반투명하다 (유리·아크릴). 반사 빛은 불투명도와 상관없이 그대로 더하고(미리 곱한 알파),
// 퍼지는 빛만 불투명도만큼 덮는다. 비스듬히 볼수록(프레넬) 반사가 세지고 뒤가 덜 비친다.
// 빛 가림 그림(uHasLightMask 1)을 주면 직사광에 그 그림의 빨강 값을 곱한다 (창 틈새로만 드는 햇빛 같은 빛 무늬).
// 그림 자리는 월드 자리를 uLightMaskMatrix로 옮긴 xy(0~1)이고, 그 밖은 가려진다.
// 노멀 맵(uHasNormalMap 1)은 접선 공간 법선 그림이고, 접선 틀은 정점 속성 없이 화면 미분(위치·uv)으로 만든다 (glTF 방향).
// 금속성·거칠기 그림(uHasMetalRoughMap 1)은 glTF 규약대로 초록이 거칠기, 파랑이 금속성이며 uRoughness·uMetallic에 곱한다.
// 알파 자르기(uAlphaTest 0보다 큼)는 바탕 그림의 알파가 그보다 작은 픽셀을 버린다 (잎, 천 가장자리).
// 그림자(uHasShadow 1)는 빛 쪽에서 그린 깊이 그림(비교 샘플러)을 uShadowMatrix로 읽어 직사광을 가린다. 그림 밖은 가리지 않는다.
// 둘레 빛 가림(uHasOcclusion 1)은 하늘 여러 방향에서 그린 깊이 그림 묶음으로 그 자리에 하늘이 얼마나 보이는지 구해 둘레 빛에 곱한다.
// 화면 빛(uScreenLightCount 1 이상)은 모니터 화면처럼 스스로 빛나는 판을 앞쪽으로만 퍼지는 작은 면 광원으로 본다:
// 판 가운데에서 오는 빛을 판 앞쪽 몫(cos)과 거리 감쇠 1 / (거리² + 크기²)로 줄인다. 그림자·빛 가림 그림은 받지 않는다.
// 보풀 광택(uSheen 0보다 큼)은 천의 올 끝이 비스듬한 빛을 받아 윤곽 쪽이 부옇게 밝은 빛이다 (shading/pbr의 pbrSheen).
// 비침(uTranslucency 0보다 큼)은 얇은 천·종이처럼 뒤에서 든 직사광이 앞으로 배어 나오는 빛이다: 바탕색 × 비침 × 빛 × 뒤에서 든 몫(-N·L).
// 빛 가림 그림·그림자를 그대로 받으므로, 뒤가 창인 자리만 밝고 벽인 자리는 어둡다.
// 해진 느낌(uHasWear 1)은 긁힘·손자국·올·닳음 네 채널 그림을 물체 자체 좌표(미터)에 세 축으로 깔아 읽고(트라이플래너),
// 채널마다의 무게(uWearWeights)와 모서리(굽은 정도) 몫(uWearEdge)을 거칠기에 더한다 (음수면 반들반들해진다). 무늬·그림이 정한 거칠기 뒤에 더한다.
// 디퍼드 경로(lib/shading/deferred, docs/lib/deferred.md)는 이 원문을 두 번 더 쓴다. PBR_GBUFFER면 재질 값까지만 구해 G버퍼에 쓰고(pbrWriteGBuffer),
// PBR_LIGHTING_PASS면 화면을 덮는 한 번의 그리기에서 G버퍼를 읽어(pbrReadGBuffer) 아래 빛 계산만 한다. 두 함수와 그 uniform·출력은 디퍼드 모듈이 앞에 붙인다.

#include <shading/color>
#include <shading/pbr>
#include <shading/surface>

uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uUp;
uniform float uMetallic;
uniform float uRoughness;
uniform vec3 uEmissive;
uniform float uExposure;
uniform vec3 uTone;        // 톤 매핑: 종류(0 ACES, 1 AgX), AgX 노출, AgX 채도 (PBR_TONE)
uniform float uSurface;
uniform float uMetersPerUnit;
uniform float uOpacity;
uniform samplerCube uEnvMap;
uniform float uEnvIntensity;
uniform float uEnvMaxLod;
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uMapBump;
uniform sampler2D uLightMask;
uniform mat4 uLightMaskMatrix;
uniform float uHasLightMask;
uniform sampler2D uNormalMap;
uniform float uHasNormalMap;
uniform float uNormalScale;
uniform sampler2D uMetalRoughMap;
uniform float uHasMetalRoughMap;
uniform float uAlphaTest;
uniform sampler2DShadow uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uHasShadow;
uniform float uShadowBias;
uniform float uShadowNormalBias;
uniform float uShadowTexel;
uniform sampler2DShadow uOcclusionMap;
uniform mat4 uOcclusionMatrices[PBR_OCCLUSION_VIEWS];
uniform vec3 uOcclusionDirs[PBR_OCCLUSION_VIEWS];
uniform float uOcclusionViews;
uniform float uHasOcclusion;
uniform float uOcclusionBias;
uniform float uOcclusionStrength;
uniform float uScreenLightCount;
uniform vec3 uScreenLightPos[PBR_SCREEN_LIGHTS];
uniform vec3 uScreenLightNormal[PBR_SCREEN_LIGHTS];
uniform vec3 uScreenLightColor[PBR_SCREEN_LIGHTS];
uniform float uScreenLightSize;
uniform vec3 uSheen;
uniform float uSheenRoughness;
uniform vec3 uTranslucency;
uniform sampler2D uWearMap;
uniform float uHasWear;
uniform vec4 uWearWeights;
uniform float uWearEdge;
uniform float uWearTile;
uniform float uWearStrength;
uniform float uWearUvScale;

#ifndef PBR_LIGHTING_PASS
in vec3 vNormal;
in vec3 vWorldPos;
in vec3 vBaseColor;
in vec3 vLocalPos;
in vec3 vLocalNormal;
in vec2 vUv;
#endif

#ifndef PBR_GBUFFER
out vec4 fragColor;
#endif

// 화면 빛을 모두 더한 직사광 (위 설명). base를 검게 주면 반사만 남는다.
vec3 pbrScreenLights(vec3 n, vec3 v, vec3 worldPos, vec3 base, float metallic, float roughness) {
  vec3 sum = vec3(0.0);
  // 반사만 따로 구할 때(바탕색 검정)는 보풀 광택을 넣지 않는다.
  bool hasSheen = dot(uSheen, uSheen) > 0.0 && dot(base, base) > 0.0;
  for (int i = 0; i < PBR_SCREEN_LIGHTS; i++) {
    if (float(i) >= uScreenLightCount) break;
    vec3 toLight = uScreenLightPos[i] - worldPos;
    float d2 = dot(toLight, toLight);
    vec3 l = toLight * inversesqrt(max(d2, 1e-6));
    float facing = max(dot(-l, normalize(uScreenLightNormal[i])), 0.0);
    vec3 color = uScreenLightColor[i] * facing / (d2 + uScreenLightSize * uScreenLightSize);
    sum += pbrDirect(n, v, l, base, metallic, roughness, color);
    if (hasSheen) sum += pbrSheen(n, v, l, uSheen, uSheenRoughness, color);
  }
  return sum;
}

// 접선 공간 법선(mapN)을 화면 미분으로 만든 접선 틀로 돌린다 (Schüler의 cotangent frame). 고른 흐름에서 부른다.
vec3 pbrPerturbNormal(vec3 n, vec3 pos, vec2 uv, vec3 mapN) {
  vec3 dp1 = dFdx(pos);
  vec3 dp2 = dFdy(pos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n);
  vec3 dp1perp = cross(n, dp1);
  vec3 t = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 b = dp2perp * duv1.y + dp1perp * duv2.y;
  float scale = inversesqrt(max(max(dot(t, t), dot(b, b)), 1e-20));
  return normalize(mat3(t * scale, b * scale, n) * mapN);
}

// 빛 쪽 깊이 그림으로 본 직사광이 닿는 몫 (0 가림 ~ 1 받음). 3×3 하드웨어 비교 샘플로 가장자리를 부드럽게 한다.
float pbrShadow(vec3 worldPos, vec3 geometryNormal) {
  vec3 p = (uShadowMatrix * vec4(worldPos + geometryNormal * uShadowNormalBias, 1.0)).xyz;
  if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
  float depth = p.z - uShadowBias;
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      sum += texture(uShadowMap, vec3(p.xy + vec2(x, y) * uShadowTexel * 1.5, depth));
    }
  }
  return sum / 9.0;
}

// 하늘 여러 방향의 깊이 그림 묶음(한 텍스처의 칸들)으로 본 하늘이 보이는 몫. 칸마다 행렬이 그 칸의 자리로 옮기고,
// 방향마다 법선 쪽을 볼수록(N·방향) 크게 센다. 하늘을 등진 면(천장 같은)은 모든 방향을 같게 센다.
float pbrSkyVisibility(vec3 worldPos, vec3 n) {
  float sum = 0.0;
  float weight = 0.0;
  float flatSum = 0.0;
  float count = 0.0;
  for (int i = 0; i < PBR_OCCLUSION_VIEWS; i++) {
    if (float(i) >= uOcclusionViews) break;
    vec3 p = (uOcclusionMatrices[i] * vec4(worldPos + n * uOcclusionBias, 1.0)).xyz;
    float seen = texture(uOcclusionMap, vec3(p.xy, p.z - 0.002));
    float w = max(dot(n, uOcclusionDirs[i]), 0.0);
    sum += seen * w;
    weight += w;
    flatSum += seen;
    count += 1.0;
  }
  if (count == 0.0) return 1.0;
  float even = flatSum / count;
  return weight > 0.05 ? mix(even, sum / weight, smoothstep(0.05, 0.5, weight / count)) : even;
}

// 해진 느낌 그림을 물체 자체 좌표(미터)에 세 축으로 깔아 법선 쪽 무게로 섞는다. 축마다 자리를 어긋나게 해 같은 흔적이 겹쳐 보이지 않게 한다.
vec4 pbrWearSample(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= max(w.x + w.y + w.z, 1e-5);
  vec3 q = p / uWearTile;
  return texture(uWearMap, q.zy + vec2(0.37, 0.11)) * w.x + texture(uWearMap, q.xz + vec2(0.73, 0.59)) * w.y + texture(uWearMap, q.xy) * w.z;
}

// 모서리 몫 (0 평평 ~ 1 둥근 모서리): 화면에서 법선이 도는 빠르기 / 자리가 옮는 빠르기 = 굽은 정도(1/반지름, 미터).
// 반지름 약 8mm보다 둥글면 오르기 시작해 1.7mm 둘레에서 다 찬다. 면마다 법선이 끊긴 각진 모서리는 잡지 못한다.
float pbrWearEdge(vec3 n, vec3 pos) {
  float turn = length(fwidth(n));
  float move = length(fwidth(pos)) * uMetersPerUnit;
  return smoothstep(120.0, 600.0, turn / max(move, 1e-7));
}

void main() {
  vec3 worldPos;
  vec3 n;
  vec3 v;
  vec3 geometryNormal;
  vec3 base;
  float metallic;
  float roughness;
  vec3 emissive = uEmissive;
  float envIntensity = uEnvIntensity;
  bool useShadow = uHasShadow > 0.5;
  bool useLightMask = uHasLightMask > 0.5;
  bool useScreenLights = uScreenLightCount > 0.0;
#ifdef PBR_LIGHTING_PASS
  // 디퍼드 조명 패스: 재질 값은 G버퍼에서 읽는다. 그림자·빛 가림 그림·화면 빛은 이 재질이 가진 것을 픽셀의 표시가 켠 곳에만 쓴다.
  float flags;
  if (!pbrReadGBuffer(worldPos, n, base, roughness, metallic, emissive, envIntensity, flags)) discard;
  geometryNormal = n;
  useShadow = useShadow && gbufferFlag(flags, 0);
  useLightMask = useLightMask && gbufferFlag(flags, 1);
  useScreenLights = useScreenLights && gbufferFlag(flags, 2);
  v = normalize(cameraPosition - worldPos);
#else
  worldPos = vWorldPos;
  n = normalize(vNormal);
  v = normalize(cameraPosition - vWorldPos);
  if (!gl_FrontFacing) n = -n;
  geometryNormal = n;
  base = vBaseColor;
  metallic = uMetallic;
  roughness = uRoughness;
  if (uHasMap > 0.5) {
    vec4 mapTexel = texture(uMap, vUv);
    if (uAlphaTest > 0.0 && mapTexel.a < uAlphaTest) discard;
    vec3 texel = srgbToLinear(mapTexel.rgb);
    base *= texel;
    if (uMapBump > 0.0) {
      float lum = dot(texel, vec3(0.2126, 0.7152, 0.0722));
      // 밝기는 선형이라 어두운 쪽이 몰리므로 제곱근으로 펴서 높이로 쓴다 (월드 단위).
      n = surfaceBump(n, vWorldPos, sqrt(lum), uMapBump / uMetersPerUnit);
    }
  }
  if (uHasMetalRoughMap > 0.5) {
    vec4 mr = texture(uMetalRoughMap, vUv);
    roughness *= mr.g;
    metallic *= mr.b;
  }
  if (uHasNormalMap > 0.5) {
    vec3 mapN = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    // 화면 미분 접선 틀은 v가 그림 위쪽을 향하므로 glTF(초록 = +v 아래쪽 저장) 그림의 초록을 뒤집는다 (three.js GLTFLoader와 같음).
    mapN.xy *= vec2(uNormalScale, -uNormalScale);
    n = pbrPerturbNormal(n, vWorldPos, vUv, mapN);
  }
  if (uSurface >= 0.0) {
    float tone, height, bump;
    surfacePattern(int(uSurface + 0.5), vLocalPos * uMetersPerUnit, normalize(vLocalNormal), vec3(1.0, 0.0, 0.0), tone, height, roughness, metallic, bump);
    base *= tone;
    // 무늬의 요철 높이는 미터라서 월드 단위로 바꿔 넘긴다.
    n = surfaceBump(n, vWorldPos, height, bump / uMetersPerUnit);
  }
  if (uHasWear > 0.5) {
    // 움직이는 천처럼 정점이 옮겨 다니는 메시는 uv로 읽어 흔적이 천에 붙어 다니게 한다 (uWearUvScale 0보다 큼).
    vec4 wear = uWearUvScale > 0.0 ? texture(uWearMap, vUv * uWearUvScale) : pbrWearSample(vLocalPos * uMetersPerUnit, normalize(vLocalNormal));
    // 모서리 닳음은 닳은 자리·긁힘과 겹친 곳에서 더 세어 고르게 띠지 않는다.
    float edge = pbrWearEdge(geometryNormal, vWorldPos) * clamp(0.45 + wear.a + wear.r, 0.0, 1.0);
    roughness = clamp(roughness + (dot(uWearWeights, wear) + uWearEdge * edge) * uWearStrength, 0.04, 1.0);
  }
#endif
#ifdef PBR_GBUFFER
  // 디퍼드 G버퍼: 빛은 조명 패스가 화면 픽셀마다 한 번만 계산한다.
  pbrWriteGBuffer(base, n, roughness, metallic, emissive, envIntensity, gbufferFlags(useShadow, useLightMask, useScreenLights));
#else
  vec3 l = normalize(uLightDir);
  vec3 lightColor = uLightColor;
  if (useLightMask) {
    vec2 maskUv = (uLightMaskMatrix * vec4(worldPos, 1.0)).xy;
    float inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
    lightColor *= texture(uLightMask, maskUv).r * inside;
  }
  if (useShadow) lightColor *= pbrShadow(worldPos, geometryNormal);
  vec3 direct = pbrDirect(n, v, l, base, metallic, roughness, lightColor);
  bool hasSheen = dot(uSheen, uSheen) > 0.0;
  if (hasSheen) direct += pbrSheen(n, v, l, uSheen, uSheenRoughness, lightColor);
  // 비침: 요철을 넣지 않은 면 법선으로 뒤에서 든 몫을 잰다 (주름마다 빛을 등진 정도가 달라 밝기가 갈린다).
  if (dot(uTranslucency, uTranslucency) > 0.0) direct += base * uTranslucency * lightColor * max(dot(-geometryNormal, l), 0.0);
  if (useScreenLights) direct += pbrScreenLights(n, v, worldPos, base, metallic, roughness);
  vec3 diffuseLight = vec3(0.0);
  vec3 specularLight = vec3(0.0);
  vec3 ambient;
  // 하늘 가림: 하늘 빛은 보이는 몫만큼, 땅에서 되비친 빛은 그 절반만큼만 줄인다 (가린 곳도 바닥에서 튄 빛은 받는다).
  float sky = uHasOcclusion > 0.5 ? mix(1.0, pbrSkyVisibility(worldPos, geometryNormal), uOcclusionStrength) : 1.0;
  if (envIntensity > 0.0) {
    float rough = clamp(roughness, 0.04, 1.0);
    vec3 r = reflect(-v, n);
    specularLight = textureLod(uEnvMap, r, sqrt(rough) * uEnvMaxLod).rgb * envIntensity * sky;
    diffuseLight = textureLod(uEnvMap, n, max(uEnvMaxLod - 2.0, 0.0)).rgb * envIntensity * sky;
    ambient = pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
    if (hasSheen) ambient += pbrSheenAmbient(n, v, uSheen, diffuseLight);
  } else {
    ambient = pbrAmbient(n, v, uUp, base, metallic, roughness, uSkyColor * sky, uGroundColor * mix(1.0, sky, 0.5));
    if (hasSheen) ambient += pbrSheenAmbient(n, v, uSheen, mix(uGroundColor * mix(1.0, sky, 0.5), uSkyColor * sky, dot(n, normalize(uUp)) * 0.5 + 0.5));
  }
  vec3 color = (direct + ambient + emissive) * uExposure;
  float alpha = 1.0;
  if (uOpacity < 1.0) {
    // 반사만 따로 구한다: 바탕색이 검으면 유전체는 반사(F0 4%)만 남는다.
    vec3 reflection = pbrDirect(n, v, l, vec3(0.0), 0.0, roughness, lightColor);
    if (useScreenLights) reflection += pbrScreenLights(n, v, worldPos, vec3(0.0), 0.0, roughness);
    reflection += envIntensity > 0.0
      ? pbrAmbientLit(n, v, vec3(0.0), 0.0, roughness, diffuseLight, specularLight)
      : pbrAmbient(n, v, uUp, vec3(0.0), 0.0, roughness, uSkyColor, uGroundColor);
    reflection *= uExposure;
    float fresnel = pow(1.0 - max(dot(n, v), 0.0), 5.0);
    alpha = mix(uOpacity, 1.0, fresnel);
    // 미리 곱한 알파: 퍼지는 빛은 alpha만큼, 반사는 그대로 더한다 (재질의 premultipliedAlpha).
    color = (color - reflection) * alpha + reflection;
  }
  vec3 mapped = uTone.x > 0.5 ? agxFilm(color * uTone.y, uTone.z) : acesFilm(color);
  fragColor = vec4(linearToSrgb(mapped), alpha);
#endif
}
