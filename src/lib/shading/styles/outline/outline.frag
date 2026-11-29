// 공용 외곽선 스타일. 잉크색(sRGB) 한 색으로 칠한다.
uniform vec3 uInk;

out vec4 fragColor;

void main() {
  fragColor = vec4(uInk, 1.0);
}
