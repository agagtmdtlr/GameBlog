// 부피 빛줄기 모듈의 빛 그림 (lib/shading/post). 체인 입출력을 쓰지 않는 내부 패스로, 그림 버퍼보다 작은 Half-float 타깃에 선형 빛을 그린다.
// 화면 픽셀마다 카메라 시선을 따라 빛 상자(상자 좌표) 안을 걸으며(레이마칭), 걸음마다 빛 가림 그림을 읽어 빛 안에 있는 길이만큼 빛을 더한다.
// 장면 깊이에서 멈춰 물체 뒤로는 그리지 않는다. 물체가 빛을 가려 생기는 그늘(부피 그림자)은 계산하지 않는다. STEPS는 모듈이 만들 때 넣는다.
// 상자 좌표와 빛 가림 그림 좌표는 시선 위에서 걸음에 대해 선형이므로, 시작 값과 한 걸음 변화를 한 번 구해 더하기만 한다 (2026-12-14 후처리 병목 줄이기).

uniform sampler2D uDepth;
uniform sampler2D uMask;
/** 상자 좌표 → 빛 가림 그림 좌표(xy) */
uniform mat4 uMaskFromBox;
uniform mat4 uProjectionInverse;
uniform mat4 uCameraWorld;
/** 월드 → 상자 좌표 */
uniform mat4 uToBox;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform float uNear;
uniform float uFar;
uniform float uEdgeFade;
uniform float uFloorBoost;
uniform vec3 uColor;

float sceneDepth(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  return uNear * uFar / (uFar - depth * (uFar - uNear));
}

// 걸음 시작을 픽셀마다 어긋나게 해 띠 무늬 대신 고운 잡음이 지게 한다 (Jimenez의 interleaved gradient noise).
float jitter(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec4 view = uProjectionInverse * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 dirView = normalize(view.xyz / view.w);
  // 장면 깊이(시선 축 거리)를 시선 길이로 바꾼다.
  float sceneLength = sceneDepth(vUv) / -dirView.z;

  vec3 origin = (uToBox * vec4(uCameraWorld[3].xyz, 1.0)).xyz;
  vec3 dir = mat3(uToBox) * (mat3(uCameraWorld) * dirView);
  vec3 inv = 1.0 / dir;
  vec3 t0 = (uBoxMin - origin) * inv;
  vec3 t1 = (uBoxMax - origin) * inv;
  vec3 tMin = min(t0, t1);
  vec3 tMax = max(t0, t1);
  float enter = max(max(max(tMin.x, tMin.y), tMin.z), 0.0);
  float exit = min(min(min(tMax.x, tMax.y), tMax.z), sceneLength);
  if (exit <= enter) {
    fragColor = vec4(0.0);
    return;
  }

  float stepLength = (exit - enter) / float(STEPS);
  float t = enter + stepLength * jitter(gl_FragCoord.xy);
  vec3 boxSize = uBoxMax - uBoxMin;
  vec3 inBox = (origin + dir * t - uBoxMin) / boxSize;
  vec3 inBoxStep = dir * stepLength / boxSize;
  vec2 maskUv = (uMaskFromBox * vec4(origin + dir * t, 1.0)).xy;
  vec2 maskStep = (uMaskFromBox * vec4(dir * stepLength, 0.0)).xy;
  float light = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 edge = min(inBox, 1.0 - inBox) / uEdgeFade;
    float fade = clamp(min(min(edge.x, edge.y), edge.z), 0.0, 1.0);
    fade *= mix(uFloorBoost, 1.0, inBox.z);
    float inside = step(0.0, maskUv.x) * step(maskUv.x, 1.0) * step(0.0, maskUv.y) * step(maskUv.y, 1.0);
    light += texture(uMask, clamp(maskUv, 0.0, 1.0)).r * inside * fade;
    inBox += inBoxStep;
    maskUv += maskStep;
  }
  fragColor = vec4(uColor * light * stepLength, 1.0);
}
