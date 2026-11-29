precision highp float;

// 캠코더 렌즈 후처리. 젖은 렌즈 너머로 장면이 흐리게 보이고, 렌즈 유리에 빗방울이 맺히며,
// 가장자리는 배럴 왜곡으로 눌리고 색이 살짝 갈라진다.
//
// 왜곡: 화면 모서리까지의 거리 제곱 r2(모서리가 1)로 가운데 기준 좌표에 배율 (1 + uEdge·r2²) / (1 + uEdge)를 곱한 곳을 읽는다
// (objects/camcorder.ts의 lensSourceScale). 모서리는 모서리를 읽어 화면 밖을 읽지 않는다.
//
// 맺힌 방울은 사용자가 준 셰이더를 옮겨 고친 것이다 (2026-11-29 사용자 요청):
//   "Rain drops on screen" — Author: Élie Michel, License: CC BY 3.0, July 2017 (Shadertoy ldSBWW)
//   고친 것: iChannel0 → 렌즈 왜곡을 거친 장면(uScene), iChannel1 → 생성한 RGBA 노이즈(uNoise),
//   격자 크기를 픽셀 대신 화면 높이 720 기준으로 잼, 흐림 밉맵 단계도 720 기준.

uniform sampler2D uScene;
uniform sampler2D uNoise;
uniform vec2 uResolution;
uniform float uTime;
uniform float uEdge;
uniform float uChroma;
uniform vec4 uBead;        // 흐림(밉맵 단계), 격자 밀도, 켜질 확률 기울기, 굴절
uniform float uBeadLayers;

in vec2 vUv;
out vec4 fragColor;

const float TAU = 6.2831853;

/** 렌즈 왜곡과 색 번짐을 거친 장면 색. `lod`는 흐림 밉맵 단계다. */
vec4 lensColor(vec2 uv, float lod) {
  vec2 p = uv * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec2 q = p * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  float r2 = dot(q, q);
  vec2 source = p * (1.0 + uEdge * r2 * r2) / (1.0 + uEdge);
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  float split = uChroma * r2;
  vec4 g = textureLod(uScene, source * 0.5 + 0.5, lod);
  float red = textureLod(uScene, source * (1.0 + split) * 0.5 + 0.5, lod).r;
  float blue = textureLod(uScene, source * (1.0 - split) * 0.5 + 0.5, lod).b;
  return vec4(red, g.g, blue, g.a);
}

void main() {
  vec2 u = vUv;
  float aspect = uResolution.x / uResolution.y;

  // 젖은 렌즈: 방울 밖은 흐리다 (밉맵 단계를 화면 높이 720 기준으로 맞춘다).
  float blur = max(0.0, uBead.x + log2(uResolution.y / 720.0));
  vec4 color = lensColor(u, blur);

  // 맺힌 방울 (Élie Michel의 셰이더). 겹마다 격자에서 사인 무늬의 봉우리가 방울이 되고, 큰 겹이 작은 겹을 덮는다.
  vec2 n = texture(uNoise, u * 0.1).rg; // 방울 모양을 흔드는 변위
  vec2 grid = vec2(720.0 * aspect, 720.0) * uBead.y;
  for (float r = uBeadLayers; r > 0.0; r--) {
    vec2 x = grid * r;
    vec2 p = TAU * u * x + (n - 0.5) * 2.0;
    vec2 s = sin(p);
    // 방울마다 같은 값을 읽도록 칸 좌표를 반올림한다. r: 켜질지, g: 위상, b: 빠르기
    vec4 d = texture(uNoise, round(u * x - 0.25) / x);
    // 방울 모양과 사라짐: 생기면서 가장 크고, 주기의 절반 동안 작아져 사라진다.
    float t = (s.x + s.y) * max(0.0, 1.0 - fract(uTime * (d.b + 0.1) + d.g) * 2.0);
    if (d.r < (uBeadLayers + 1.0 - r) * uBead.z && t > 0.5) {
      vec3 v = normalize(-vec3(cos(p), mix(0.2, 2.0, t - 0.5)));
      // 방울 속은 법선만큼 비껴 또렷하게 읽는다 (원본의 "가난한 굴절").
      color = lensColor(u - v.xy * uBead.w, 0.0);
    }
  }
  fragColor = color;
}
