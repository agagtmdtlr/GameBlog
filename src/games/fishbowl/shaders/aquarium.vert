// 화면 전체를 덮는 사각형. 픽셀마다의 광선은 조각 셰이더가 gl_FragCoord로 만든다.

void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
