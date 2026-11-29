// three.js의 RawShaderMaterial(GLSL3)로 쓴다. #version은 three.js가 붙인다.
// 하늘 텔레비전을 매단 줄 (2026-11-29 사용자 요청). 텔레비전 몸통 윗면 가운데(STRING_ATTACH, 텔레비전 좌표)에서
// 하늘로 곧게 올라가는 얇은 띠를 카메라를 향해 그린다. 줄은 텔레비전과 함께 둥실거리고 기울면 묶인 자리가 따라 돈다.
// 멀수록 화면에서 너무 가늘어 깜빡이지 않도록 폭을 최소 픽셀만큼 넓히고 그만큼 옅게 한다.
// STRING_ATTACH, rotate, tvBob은 skyTvLayer.ts가 이 앞에 붙인다.

in vec2 position; // x: 폭 방향 -1~1, y: 묶인 곳 0 ~ 하늘 끝 1
in vec3 iPosition;
in vec4 iRotation;
in float iScale;
in float iPhase;

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCameraPos;
uniform float uTime;
uniform float uLength;    // 줄 길이
uniform float uWidth;     // 줄 굵기 (월드)
uniform float uPixelSize; // 거리 1에서 화면 한 픽셀의 월드 크기
uniform float uMinPixels; // 줄이 화면에서 적어도 이 픽셀 폭으로 보인다

out vec3 vWorldPos;
out float vAcross;
out float vCoverage;

void main() {
  vec3 attach = iPosition + rotate(iRotation, STRING_ATTACH * iScale) + vec3(0.0, tvBob(uTime, iScale, iPhase), 0.0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 center = attach + up * (position.y * uLength);
  vec3 toCamera = uCameraPos - center;
  float distance = length(toCamera);
  vec3 side = normalize(cross(up, toCamera / max(distance, 1e-4)));
  float minWidth = uMinPixels * uPixelSize * distance;
  float width = max(uWidth, minWidth);
  vec3 world = center + side * (position.x * width * 0.5);

  vWorldPos = world;
  vAcross = position.x;
  vCoverage = uWidth / width;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
