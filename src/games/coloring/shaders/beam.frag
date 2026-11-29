// 가로등 빛줄기: 더해 그리는(가산) 반투명 빛. 위에서 진하고 아래로 갈수록 사라진다.
uniform vec3 uColor;
uniform float uOn;

in float vHeight;
in float vEdge;

out vec4 fragColor;

void main() {
  float alpha = uOn * 0.28 * pow(vHeight, 1.4) * smoothstep(0.0, 0.6, vEdge);
  fragColor = vec4(uColor, alpha);
}
