// 가로등 빛줄기: 더해 그리는(가산) 반투명 빛. 위에서 진하고 아래로 갈수록 사라진다.
uniform vec3 uColor;
uniform float uOn;
// 진하기와 아래로 사라지는 빠르기 (튜닝 beam)
uniform float uStrength;
uniform float uFalloff;

in float vHeight;
in float vEdge;

out vec4 fragColor;

void main() {
  float alpha = uOn * uStrength * pow(vHeight, uFalloff) * smoothstep(0.0, 0.6, vEdge);
  fragColor = vec4(uColor, alpha);
}
