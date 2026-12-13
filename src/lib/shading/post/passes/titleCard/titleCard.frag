// 제목 카드 모듈 (lib/shading/post). 캔버스로 그린 제목 그림(sRGB, 곧은 알파)을 장면 위에 덮는다.
// 뒤에 오는 렌즈 왜곡·필름 룩이 글자에도 걸려 장면에 찍힌 글처럼 보인다. 자리는 params.ts의 titleCardRect와 같다.
// 머리말(createPassMaterial)이 uInput, vUv, fragColor, uResolution, screenRead/screenWrite를 준다.

uniform sampler2D uTitle;
uniform vec4 uRect;
uniform float uOpacity;
uniform float uSceneLight;
// 제목을 앞에서 가리는 것의 가림 그림 (화면 좌표, r이 1이면 가림). 없으면 uHasMask가 0
uniform sampler2D uMask;
uniform float uHasMask;

void main() {
  vec4 scene = screenRead(vUv);
  vec2 local = (vUv - uRect.xy) / uRect.zw;
  if (local.x < 0.0 || local.x > 1.0 || local.y < 0.0 || local.y > 1.0) {
    fragColor = screenWrite(scene);
    return;
  }
  vec4 title = texture(uTitle, local);
  vec3 color = srgbToLinear(title.rgb);
  // 뒤 장면 밝기를 조금 따라 글자가 빛에 물든다 (밝기 0.18을 기준 1로 본다)
  float luma = dot(scene.rgb, vec3(0.2126, 0.7152, 0.0722));
  color *= mix(1.0, clamp(0.55 + luma / 0.18 * 0.45, 0.55, 1.6), uSceneLight);
  float a = title.a * uOpacity;
  // 장면 속 물건이 제목 글자를 앞에서 가린다 (글자가 장면 위가 아니라 그 물건 뒤에 있는 것처럼)
  a *= 1.0 - texture(uMask, vUv).r * uHasMask;
  fragColor = screenWrite(vec4(mix(scene.rgb, color, a), scene.a));
}
