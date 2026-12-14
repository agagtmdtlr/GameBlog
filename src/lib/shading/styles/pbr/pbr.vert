// 공용 PBR 스타일. three.js ShaderMaterial(GLSL3)로 쓴다 (행렬과 position, normal, instanceMatrix, instanceColor는 three.js가 선언한다).
// InstancedMesh면 조각마다의 행렬과 색(선형 RGB)을, 아니면 uBaseColor를 쓴다.

#include <shading/instancing>

uniform vec3 uBaseColor;

out vec3 vNormal;
out vec3 vWorldPos;
out vec3 vBaseColor;
// 표면 무늬(uSurface)용: 물체 자체 좌표의 자리(월드 크기로 맞춤)와 법선
out vec3 vLocalPos;
out vec3 vLocalNormal;
// 바탕 그림(uMap)용 텍스처 좌표
out vec2 vUv;

#ifdef PBR_BAKED_LOCAL
// 여러 물체를 한 메시로 이은 묶음(lib/shading/batching): 물체마다의 자체 좌표 자리(월드 배율 곱함)와 법선을 정점에 구워 둔다
in vec3 aLocalPos;
in vec3 aLocalNormal;
#endif

void main() {
  mat4 model = shadingModelMatrix();
  vBaseColor = shadingInstanceColor(uBaseColor);
  vec4 world = model * vec4(position, 1.0);
  vWorldPos = world.xyz;
  // 늘인 물체도 법선이 맞게 역전치 행렬을 쓴다.
  vNormal = normalize(transpose(inverse(mat3(model))) * normal);
  // 무늬가 물체에 붙어 다니되 크기는 월드 단위가 되게 모델 행렬의 배율(x축 길이)을 곱한다.
#ifdef PBR_BAKED_LOCAL
  vLocalPos = aLocalPos;
  vLocalNormal = aLocalNormal;
#else
  vLocalPos = position * length(model[0].xyz);
  vLocalNormal = normal;
#endif
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}
