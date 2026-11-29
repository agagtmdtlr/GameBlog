// 공용 색 변환. ACES 톤 매핑(근사식)과 선형 RGB ↔ sRGB.
// 선형 RGB로 빛을 계산하는 셰이더는 마지막에 linearToSrgb(acesFilm(color))로 화면 출력값을 만든다.

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
