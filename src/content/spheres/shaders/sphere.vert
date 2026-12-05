// three.js의 RawShaderMaterial(GLSL3)로 쓴다. #version은 three.js가 붙인다.
// 구 하나를 카메라를 향한 사각형(임포스터) 하나로 그린다. 픽셀마다 광선-구 교차는 sphere.frag가 한다.
// 사각형은 구의 가운데를 지나는 평면에 놓고, 원근에서 보이는 윤곽(카메라에서 구에 닿는 원뿔)이 꼭 들어가는 크기로 키운다.

in vec2 position; // 사각형 모서리 -1~1
in vec4 aSphere;  // 가운데 xyz, 반지름 (인스턴스)
in vec4 aColor;   // sRGB 색 (인스턴스, 바이트 정규화)
in float aMaterial; // 재질 번호 (인스턴스, objects/materials.ts)

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uCameraPos;

out vec3 vWorld;
flat out vec4 vSphere;
flat out vec3 vColor;
flat out int vMaterial;

void main() {
  vec3 center = aSphere.xyz;
  float radius = aSphere.w;
  vec3 toCamera = uCameraPos - center;
  float dist = length(toCamera);
  // 카메라가 구 안에 있으면 그리지 않는다 (클립 공간 밖으로 보낸다).
  if (dist <= radius * 1.001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 forward = toCamera / dist;
  vec3 helper = abs(forward.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 right = normalize(cross(helper, forward));
  vec3 up = cross(forward, right);
  // 윤곽 원뿔이 가운데 평면을 자르는 원의 반지름
  float size = radius * dist / sqrt(dist * dist - radius * radius);
  vec3 world = center + (right * position.x + up * position.y) * size;

  vWorld = world;
  vSphere = aSphere;
  vColor = aColor.rgb;
  vMaterial = int(aMaterial + 0.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
