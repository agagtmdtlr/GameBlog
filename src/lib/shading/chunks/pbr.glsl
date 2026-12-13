// 공용 PBR 조각: 금속성·거칠기 워크플로의 Cook-Torrance (GGX 분포, Smith-Schlick 가림, Schlick 프레넬).
// 색과 빛은 선형 RGB다. 마지막에 linearToSrgb(acesFilm(color))로 내보낸다 (shading/color).
// n, v, l은 정규화한 법선, 표면→카메라, 표면→빛 방향이다.

// 정면 반사율: 유전체는 4%, 금속은 바탕색
vec3 pbrF0(vec3 base, float metallic) {
  return mix(vec3(0.04), base, metallic);
}

// 직사광 하나가 내는 빛. 빛 색 1이면 정면에서 바탕색이 그대로 보이게 PI를 곱한다.
vec3 pbrDirect(vec3 n, vec3 v, vec3 l, vec3 base, float metallic, float roughness, vec3 lightColor) {
  vec3 h = normalize(l + v);
  float NoL = max(dot(n, l), 0.0);
  float NoV = max(dot(n, v), 1e-4);
  float NoH = max(dot(n, h), 0.0);
  float VoH = max(dot(v, h), 0.0);
  float rough = clamp(roughness, 0.04, 1.0);
  float a = rough * rough;
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159265 * d * d);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float G = (NoV / (NoV * (1.0 - k) + k)) * (NoL / (NoL * (1.0 - k) + k));
  vec3 F0 = pbrF0(base, metallic);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VoH, 5.0);
  vec3 specular = D * G * F / (4.0 * NoV * max(NoL, 1e-4));
  vec3 diffuse = (1.0 - F) * (1.0 - metallic) * base / 3.14159265;
  return (diffuse + specular) * lightColor * NoL * 3.14159265;
}

// 둘레 빛으로 비추기: 퍼지는 빛(diffuseLight, 법선 쪽에서 오는 빛)과 반사 빛(specularLight, 반사 방향에서 오는 빛)을 받아
// 거칠기를 고려한 Schlick 프레넬로 나눈다. 반구 앰비언트(pbrAmbient)와 환경 큐브 맵 둘 다 이것으로 비춘다.
vec3 pbrAmbientLit(vec3 n, vec3 v, vec3 base, float metallic, float roughness, vec3 diffuseLight, vec3 specularLight) {
  float rough = clamp(roughness, 0.04, 1.0);
  float NoV = max(dot(n, v), 1e-4);
  vec3 F0 = pbrF0(base, metallic);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NoV, 5.0);
  return diffuseLight * (1.0 - F) * (1.0 - metallic) * base + specularLight * F * (1.0 - rough * 0.7);
}

// 하늘·땅 반구 앰비언트. 퍼지는 빛은 법선 쪽 반구 색, 반사는 반사 방향의 반구 색을 쓰고
// 거칠수록 반사를 법선 쪽 색으로 흐린다 (금속이 하늘과 땅, 밝은 지평선을 비춰 보이게).
vec3 pbrAmbient(vec3 n, vec3 v, vec3 up, vec3 base, float metallic, float roughness, vec3 skyColor, vec3 groundColor) {
  float rough = clamp(roughness, 0.04, 1.0);
  float NoV = max(dot(n, v), 1e-4);
  vec3 u = normalize(up);
  vec3 r = reflect(-v, n);
  float hemiN = dot(n, u) * 0.5 + 0.5;
  float hemiR = smoothstep(-0.25, 0.25, dot(r, u));
  vec3 diffuseLight = mix(groundColor, skyColor, hemiN);
  vec3 specularLight = mix(groundColor, skyColor, mix(hemiR, hemiN, rough));
  // 지평선은 하늘보다 밝게 비친다: 매끈한 금속·유리에 밝은 띠가 진다.
  specularLight += skyColor * 0.8 * exp(-abs(dot(r, u)) * 7.0) * (1.0 - rough);
  return pbrAmbientLit(n, v, base, metallic, roughness, diffuseLight, specularLight);
}

// 천의 보풀 광택 (Charlie 분포, Estevez·Kulla 2017과 Neubelt·Pettineo 가림). 면·벨벳처럼 올 끝의 보풀이 비스듬한 빛을 받아
// 윤곽 쪽이 부옇게 밝다. sheenColor는 광택 색과 세기(선형), sheenRoughness는 0 좁은 띠 ~ 1 넓게 퍼짐이다. pbrDirect와 같은 눈금(PI 곱함).
vec3 pbrSheen(vec3 n, vec3 v, vec3 l, vec3 sheenColor, float sheenRoughness, vec3 lightColor) {
  vec3 h = normalize(l + v);
  float NoL = max(dot(n, l), 0.0);
  float NoV = max(dot(n, v), 1e-4);
  float NoH = max(dot(n, h), 0.0);
  float a = max(sheenRoughness * sheenRoughness, 0.01);
  float invA = 1.0 / a;
  float sin2h = max(1.0 - NoH * NoH, 1e-4);
  float D = (2.0 + invA) * pow(sin2h, invA * 0.5) / (2.0 * 3.14159265);
  float V = 1.0 / (4.0 * (NoL + NoV - NoL * NoV) + 1e-4);
  return sheenColor * D * V * lightColor * NoL * 3.14159265;
}

// 둘레 빛(법선 쪽에서 오는 빛 diffuseLight)이 내는 보풀 광택의 어림값: 정면에서 옅고 윤곽(비스듬히 볼수록)에서 짙다.
vec3 pbrSheenAmbient(vec3 n, vec3 v, vec3 sheenColor, vec3 diffuseLight) {
  float NoV = max(dot(n, v), 0.0);
  return sheenColor * diffuseLight * (0.15 + 0.6 * pow(1.0 - NoV, 3.0));
}
