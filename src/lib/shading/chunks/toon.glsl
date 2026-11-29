// 공용 툰 음영 조각.

// 빛의 양(ndl, N·L)을 경계 두 개에서 끊어 세 단계 밝기로 만든다.
// edges = (밝은 단계가 시작하는 값, 중간 단계가 시작하는 값), levels = (밝음, 중간, 어두움)
float toonShade(float ndl, vec2 edges, vec3 levels) {
  return ndl > edges.x ? levels.x : (ndl > edges.y ? levels.y : levels.z);
}

// 빛 쪽 가장자리의 얇은 밝은 띠의 세기 (0 또는 1). n, view는 정규화한 법선과 표면→카메라 방향.
float toonRim(vec3 n, vec3 view, float ndl, float edge, float minLight) {
  float rim = 1.0 - max(dot(n, view), 0.0);
  return step(edge, rim) * step(minLight, ndl);
}
