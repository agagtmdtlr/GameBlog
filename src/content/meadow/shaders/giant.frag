precision highp float;

// 원경의 거인. 어두운 회색 몸이 흐린 날 빛을 받는 툰 음영이다.
// 장면의 안개를 그대로 받으면 안개 끝(약 125) 너머에서 완전히 사라지므로, 거인은 안개를 HAZE까지만 받아 희미한 실루엣으로 남는다.
// 카메라 먼 면(400)에서 잘리지 않도록 FADE_OUT 사이에서 안개로 완전히 사라진다.

uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uAlbedo;
uniform vec3 uFogColor;
uniform vec2 uFogRange;

in vec3 vWorldPos;
in vec3 vNormal;

out vec4 fragColor;

const float PI = 3.14159265;
const vec3 TOON_EDGES = vec3(0.06, 0.32, 0.68);
const vec3 TOON_STEPS = vec3(0.4, 0.35, 0.25);
// 안개 끝에서 받는 안개 몫과, 그 너머 FADE_OUT까지 더 짙어지는 몫
const float HAZE = 0.8;
const float HAZE_FAR = 0.88;
const vec2 FADE_OUT = vec2(340.0, 390.0);

float toonStep(float edge, float x) {
  float w = max(fwidth(x), 1e-4);
  return smoothstep(edge - w, edge + w, x);
}

float toonDiffuse(float x) {
  return dot(TOON_STEPS, vec3(toonStep(TOON_EDGES.x, x), toonStep(TOON_EDGES.y, x), toonStep(TOON_EDGES.z, x)));
}

vec3 acesFilm(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec3 N = normalize(vNormal);
  float NoL = max(dot(N, uLightDir), 0.0);
  vec3 ambient = uGroundColor * 0.4 + uSkyColor * 0.6;
  vec3 color = uAlbedo * (uLightColor / PI * toonDiffuse(NoL) + ambient);
  vec3 outColor = linearToSrgb(acesFilm(color));

  float d = length(uCameraPos - vWorldPos);
  float fog = 0.0;
  if (uFogRange.y > uFogRange.x) {
    fog = smoothstep(uFogRange.x, uFogRange.y, d) * HAZE + smoothstep(uFogRange.y, FADE_OUT.x, d) * (HAZE_FAR - HAZE);
  }
  fog = mix(fog, 1.0, smoothstep(FADE_OUT.x, FADE_OUT.y, d));
  fragColor = vec4(mix(outColor, uFogColor, fog), 1.0);
}
