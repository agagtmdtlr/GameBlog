// three.js의 RawShaderMaterial(GLSL3)로 쓴다. #version은 three.js가 붙인다.
// 화면을 덮는 삼각형 하나. 위치가 이미 클립 좌표다.

in vec3 position;

void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
