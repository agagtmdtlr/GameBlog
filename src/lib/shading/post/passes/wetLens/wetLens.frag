// 젖은 렌즈 모듈 (lib/shading/post). 렌즈 너머 장면이 흐리게 보이고, 렌즈 유리에 빗방울이 맺힌다.
// 입력은 앞 모듈(렌즈 왜곡)의 결과이고, 흐림은 체인이 만든 입력 밉맵을 읽는다.
//
// 맺힌 방울은 사용자가 준 셰이더를 옮겨 고친 것이다 (2026-11-29 사용자 요청):
//   "Rain drops on screen" — Author: Élie Michel, License: CC BY 3.0, July 2017 (Shadertoy ldSBWW)
//   고친 것: iChannel0 → 체인의 입력(screenReadLod), iChannel1 → 생성한 RGBA 노이즈(uNoise),
//   격자 크기를 픽셀 대신 화면 높이 720 기준으로 잼, 흐림 밉맵 단계도 720 기준.

uniform sampler2D uNoise;
uniform float uTime;
uniform vec4 uBead;        // 흐림(밉맵 단계), 격자 밀도, 켜질 확률 기울기, 굴절
uniform float uBeadLayers;

const float TAU = 6.2831853;

void main() {
  vec2 u = vUv;
  float aspect = uResolution.x / uResolution.y;

  // 젖은 렌즈: 방울 밖은 흐리다 (밉맵 단계를 화면 높이 720 기준으로 맞춘다).
  float blur = max(0.0, uBead.x + log2(uResolution.y / 720.0));
  vec4 color = screenReadLod(u, blur);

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
      color = screenReadLod(u - v.xy * uBead.w, 0.0);
    }
  }
  fragColor = screenWrite(color);
}
