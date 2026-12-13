// 디퍼드 조명 패스의 정점 셰이더: 화면을 덮는 큰 삼각형 (three.js ShaderMaterial, position은 three.js가 선언한다).
// 장면 카메라로 그려 조각 셰이더의 cameraPosition이 그 카메라 자리다.

out vec2 vScreenUv;

void main() {
  vScreenUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
