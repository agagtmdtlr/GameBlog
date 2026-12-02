// 스크린 패스 입출력 (lib/shading/post). 모듈 셰이더는 입력을 screenRead로 읽고 결과를 screenWrite로 낸다.
// 모듈은 늘 선형 RGB로 계산한다. 입력이 sRGB 값인지(메인 패스 결과, 8비트 대체), 출력을 sRGB로 묶을지(캔버스)는
// 체인이 uInputSrgb, uOutputSrgb(0 또는 1)로 정한다. uniform 선언은 createPassMaterial이 머리말로 넣는다.
// shading/color 조각이 먼저 있어야 한다 (createPassMaterial이 함께 넣는다).

vec4 screenDecode(vec4 c) {
  return uInputSrgb > 0.5 ? vec4(srgbToLinear(c.rgb), c.a) : c;
}

vec4 screenRead(vec2 uv) {
  return screenDecode(texture(uInput, uv));
}

vec4 screenReadLod(vec2 uv, float lod) {
  return screenDecode(textureLod(uInput, uv, lod));
}

vec4 screenWrite(vec4 c) {
  return uOutputSrgb > 0.5 ? vec4(linearToSrgb(max(c.rgb, 0.0)), c.a) : c;
}
