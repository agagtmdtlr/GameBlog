// three.js의 RawShaderMaterial(GLSL3)로 쓴다. #version은 three.js가 붙인다.
// 구가 아닌 모양을 인스턴싱해 그린다. 기본 메시는 감싸는 구가 반지름 1이고, 개체마다 자리·크기·자세·도는 빠르기를 받는다.
// 개체는 자기 Y축으로 돈 뒤 처음 자세로 놓인다. 감싸는 구는 돌아도 같으므로 CPU 컬링은 도는 것을 몰라도 된다.

in vec3 position;
in vec3 normal;
in vec4 aOffset;   // 자리 xyz, 크기(감싸는 구 반지름) (인스턴스)
in vec4 aRotation; // 처음 자세 쿼터니언 (인스턴스)
in vec4 aColor;    // sRGB 색, a: 도는 빠르기 0~1이 -최대~+최대 (인스턴스, 바이트 정규화)
in float aMaterial; // 재질 번호 (인스턴스, objects/materials.ts)

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uTime;
uniform float uSpinMax; // 가장 빠르게 도는 각속도 (라디안/초)

out vec3 vWorld;
out vec3 vNormal;
flat out vec3 vColor;
flat out int vMaterial;
// 개체 자신의 좌표(돌기 전, 월드 단위)의 자리와 법선. 무늬가 개체에 붙어 돈다. 자리는 개체마다 옮겨 무늬가 겹치지 않게 한다.
out vec3 vLocalPos;
out vec3 vLocalNormal;

vec3 rotateByQuat(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

vec3 spinY(float angle, vec3 v) {
  float c = cos(angle);
  float s = sin(angle);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

void main() {
  float angle = uTime * (aColor.a * 2.0 - 1.0) * uSpinMax;
  vec3 local = rotateByQuat(aRotation, spinY(angle, position));
  vec3 world = aOffset.xyz + local * aOffset.w;
  vWorld = world;
  vNormal = rotateByQuat(aRotation, spinY(angle, normal));
  vColor = aColor.rgb;
  vMaterial = int(aMaterial + 0.5);
  vLocalPos = position * aOffset.w + aOffset.xyz * 0.37;
  vLocalNormal = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
