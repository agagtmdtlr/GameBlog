// 공용 색 변환. ACES 톤 매핑(근사식), AgX 톤 매핑, 선형 RGB ↔ sRGB.
// 선형 RGB로 빛을 계산하는 셰이더는 마지막에 linearToSrgb(acesFilm(color))로 화면 출력값을 만든다.

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// AgX 톤 매핑 (three.js AgXToneMapping과 같은 식: Filament·Blender의 AgX, rec.2020 원색). 선형 sRGB를 받아 선형 sRGB(0~1)를 낸다.
// 밝은 곳이 색을 잃으며 하얗게 바래 필름처럼 부드럽다. `saturation`은 시그모이드 뒤에 밝기를 지키며 채도를 곱한다 (1이면 기본, Blender punchy 룩은 1.4).
const mat3 AGX_SRGB_TO_REC2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
const mat3 AGX_REC2020_TO_SRGB = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const mat3 AGX_INSET = mat3(
  0.856627153315983, 0.137318972929847, 0.11189821299995,
  0.0951212405381588, 0.761241990602591, 0.0767994186031903,
  0.0482516061458583, 0.101439036467562, 0.811302368396859
);
const mat3 AGX_OUTSET = mat3(
  1.1271005818144368, -0.1413297634984383, -0.14132976349843826,
  -0.11060664309660323, 1.157823702216272, -0.11060664309660294,
  -0.016493938717834573, -0.016493938717834257, 1.2519364065950405
);

vec3 agxFilm(vec3 color, float saturation) {
  const float minEv = -12.47393;
  const float maxEv = 4.026069;
  color = AGX_INSET * (AGX_SRGB_TO_REC2020 * color);
  color = clamp((log2(max(color, 1e-10)) - minEv) / (maxEv - minEv), 0.0, 1.0);
  vec3 x2 = color * color;
  vec3 x4 = x2 * x2;
  color = 15.5 * x4 * x2 - 40.14 * x4 * color + 31.96 * x4 - 6.868 * x2 * color + 0.4298 * x2 + 0.1191 * color - 0.00232;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = luma + saturation * (color - luma);
  color = pow(max(AGX_OUTSET * color, 0.0), vec3(2.2));
  return clamp(AGX_REC2020_TO_SRGB * color, 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
