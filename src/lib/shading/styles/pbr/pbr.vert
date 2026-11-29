// 공용 PBR 스타일. three.js ShaderMaterial(GLSL3)로 쓴다 (행렬과 position, normal, instanceMatrix, instanceColor는 three.js가 선언한다).
// InstancedMesh면 조각마다의 행렬과 색(선형 RGB)을, 아니면 uBaseColor를 쓴다.

#include <shading/instancing>

uniform vec3 uBaseColor;

out vec3 vNormal;
out vec3 vWorldPos;
out vec3 vBaseColor;

void main() {
  mat4 model = shadingModelMatrix();
  vBaseColor = shadingInstanceColor(uBaseColor);
  vec4 world = model * vec4(position, 1.0);
  vWorldPos = world.xyz;
  // 늘인 물체도 법선이 맞게 역전치 행렬을 쓴다.
  vNormal = normalize(transpose(inverse(mat3(model))) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
