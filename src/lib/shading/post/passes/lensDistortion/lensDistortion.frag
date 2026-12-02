// 렌즈 왜곡 모듈 (lib/shading/post). 가장자리는 배럴 왜곡으로 눌리고 색이 살짝 갈라진다.
// 화면 모서리까지의 거리 제곱 r2(모서리가 1)로 가운데 기준 좌표에 배율 (1 + uEdge·r2²) / (1 + uEdge)를 곱한 곳을 읽는다
// (params.ts의 lensSourceScale). 모서리는 모서리를 읽어 화면 밖을 읽지 않는다.
// 머리말(createPassMaterial)이 uInput, vUv, fragColor, screenRead/screenWrite를 준다.

uniform float uEdge;
uniform float uChroma;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec2 q = p * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  float r2 = dot(q, q);
  vec2 source = p * (1.0 + uEdge * r2 * r2) / (1.0 + uEdge);
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  float split = uChroma * r2;
  vec4 g = screenRead(source * 0.5 + 0.5);
  float red = screenRead(source * (1.0 + split) * 0.5 + 0.5).r;
  float blue = screenRead(source * (1.0 - split) * 0.5 + 0.5).b;
  fragColor = screenWrite(vec4(red, g.g, blue, g.a));
}
