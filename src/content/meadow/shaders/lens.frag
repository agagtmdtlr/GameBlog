precision highp float;

// 캠코더 렌즈 왜곡 후처리. 가장자리로 갈수록 화면이 눌리는 배럴 왜곡이고, 가장자리에서 색이 살짝 갈라진다.
// 화면 모서리까지의 거리 제곱 r2(모서리가 1)로 가운데 기준 좌표에 배율 (1 + uEdge·r2²) / (1 + uEdge)를 곱한 곳을 읽는다
// (objects/camcorder.ts의 lensSourceScale). 모서리는 모서리를 읽어 화면 밖을 읽지 않는다.

uniform sampler2D uScene;
uniform vec2 uResolution;
uniform float uEdge;
uniform float uChroma;

in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / uResolution.y;
  vec2 q = p * vec2(aspect, 1.0) / sqrt(aspect * aspect + 1.0);
  float r2 = dot(q, q);
  float scale = (1.0 + uEdge * r2 * r2) / (1.0 + uEdge);
  vec2 source = p * scale;
  // 색 번짐: 빨강은 조금 바깥, 파랑은 조금 안쪽을 읽는다. 가운데는 갈라지지 않는다.
  float split = uChroma * r2;
  vec4 g = texture(uScene, source * 0.5 + 0.5);
  float red = texture(uScene, source * (1.0 + split) * 0.5 + 0.5).r;
  float blue = texture(uScene, source * (1.0 - split) * 0.5 + 0.5).b;
  fragColor = vec4(red, g.g, blue, g.a);
}
