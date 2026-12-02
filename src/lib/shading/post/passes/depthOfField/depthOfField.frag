// 피사계 심도 모듈 (lib/shading/post). 한 패스 모으기 흐림 (Dennis Gustafsson의 "Bokeh depth of field in a single pass" 방식):
// 표본마다 자기 흐림 반지름이 이 픽셀까지 닿는 만큼 섞는다. 뒤에 있는 표본은 이 픽셀 흐림의 두 배까지만 번지게 해,
// 선명한 물체 위로 흐린 배경이 번지지 않고, 앞에 있는 흐린 것은 선명한 것 위로 번진다. 섞기는 선형 RGB에서 한다(screenRead).
// 알파는 가운데 픽셀의 것을 그대로 쓴다 (캔버스 알파 규약). SAMPLES는 모듈이 만들 때 넣는다.

uniform sampler2D uDepth;
uniform float uNear;
uniform float uFar;
/** 초점 구간의 디옵터(1/거리): x는 먼 쪽, y는 가까운 쪽 */
uniform vec2 uFocus;
/** 디옵터 차이 1당 흐림 반지름 (픽셀) */
uniform float uScale;
/** 가장 큰 흐림 반지름 (픽셀) */
uniform float uMaxRadius;

const float GOLDEN_ANGLE = 2.39996323;

float viewDistance(vec2 uv) {
  float depth = texture(uDepth, uv).r;
  return uNear * uFar / (uFar - depth * (uFar - uNear));
}

float blurRadius(float distance) {
  float diopter = 1.0 / distance;
  float outside = max(uFocus.x - diopter, 0.0) + max(diopter - uFocus.y, 0.0);
  return min(outside * uScale, uMaxRadius);
}

void main() {
  vec2 pixel = 1.0 / uResolution;
  float centerDistance = viewDistance(vUv);
  float centerRadius = blurRadius(centerDistance);
  vec4 center = screenRead(vUv);
  vec3 color = center.rgb;
  float total = 1.0;
  // 표본 사이 간격만큼 경계를 부드럽게 한다.
  float edge = uMaxRadius / sqrt(float(SAMPLES));
  for (int i = 0; i < SAMPLES; i++) {
    float radius = uMaxRadius * sqrt((float(i) + 0.5) / float(SAMPLES));
    float angle = float(i) * GOLDEN_ANGLE;
    vec2 uv = clamp(vUv + vec2(cos(angle), sin(angle)) * radius * pixel, pixel * 0.5, 1.0 - pixel * 0.5);
    float sampleDistance = viewDistance(uv);
    float sampleRadius = blurRadius(sampleDistance);
    if (sampleDistance > centerDistance) sampleRadius = min(sampleRadius, centerRadius * 2.0);
    float weight = smoothstep(radius - edge, radius + edge, sampleRadius);
    color += mix(color / total, screenRead(uv).rgb, weight);
    total += 1.0;
  }
  fragColor = screenWrite(vec4(color / total, center.a));
}
