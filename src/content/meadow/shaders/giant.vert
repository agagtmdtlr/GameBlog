// three.js의 RawShaderMaterial(GLSL3)로 쓴다. #version은 three.js가 붙인다.
// 거인의 캡슐 마디 하나. 한 변 1인 캡슐(가운데 원기둥 길이 1, 양 끝 반구 반지름 1, 축 +Y)을
// 마디의 두 끝점(iA, iB) 사이로 늘이고 반지름(iRadius)만큼 굵힌다. 반구는 늘이지 않아 둥근 끝이 찌그러지지 않는다.

in vec3 position;
in vec3 normal;
in vec3 iA;
in vec3 iB;
in float iRadius;

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;

out vec3 vWorldPos;
out vec3 vNormal;

void main() {
  vec3 axis = iB - iA;
  float len = length(axis);
  vec3 Y = len > 1e-5 ? axis / len : vec3(0.0, 1.0, 0.0);
  vec3 helper = abs(Y.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 X = normalize(cross(helper, Y));
  vec3 Z = cross(X, Y);

  float y = position.y;
  float along = y > 0.5 ? len + (y - 0.5) * iRadius : y < -0.5 ? (y + 0.5) * iRadius : (y + 0.5) * len;
  vec3 world = iA + X * (position.x * iRadius) + Z * (position.z * iRadius) + Y * along;
  vNormal = X * normal.x + Y * normal.y + Z * normal.z;
  vWorldPos = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
