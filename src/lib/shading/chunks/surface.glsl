// 공용 절차 재질 조각: 텍스처 그림 없이 자리(미터)로 나무·종이·금속 같은 표면 무늬와 재질 값을 만든다.
//
// surfacePattern(kind, p, n, axis, tone, height, roughness, metallic, bump)
//   p: 물체 자체 좌표의 자리 (미터), n: 물체 자체 좌표의 법선, axis: 결 방향 (나무결, 금속 솔질; 단위 벡터)
//   tone: 바탕색에 곱하는 밝기 (1 둘레), height: 요철 높이 0~1, roughness·metallic: PBR 재질 값,
//   bump: 요철을 법선에 얼마나 세게 넣을지 (surfaceBump의 strength로 넘긴다)
// kind: 0 매끈한 칠, 1 나무, 2 마루(위를 보는 바닥, x 방향 널), 3 종이, 4 솔질한 금속, 5 회벽, 6 천,
//       7 돌 타일, 8 잎, 9 풀, 10 유리, 11 흙(테라코타·살갗), 12 나무껍질, 13 결 있는 무광 플라스틱, 14 매끈한 플라스틱
//
// surfaceBump(n, worldPos, height, strength): 화면 미분으로 요철만큼 법선을 기울인다 (조각 셰이더 전용, 고른 흐름에서 부른다).

float surfaceHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

// 값 노이즈 0~1
float surfaceNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(surfaceHash(i), surfaceHash(i + vec3(1, 0, 0)), f.x), mix(surfaceHash(i + vec3(0, 1, 0)), surfaceHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(surfaceHash(i + vec3(0, 0, 1)), surfaceHash(i + vec3(1, 0, 1)), f.x), mix(surfaceHash(i + vec3(0, 1, 1)), surfaceHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// 네 겹 노이즈 0~1
float surfaceFbm(vec3 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amplitude * surfaceNoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    amplitude *= 0.5;
  }
  return value / 0.9375;
}

// 법선이 가장 크게 향하는 축에 맞춘 평면 좌표 (타일·천 무늬용)
vec2 surfacePlane(vec3 p, vec3 n) {
  vec3 a = abs(n);
  if (a.y >= a.x && a.y >= a.z) return p.xz;
  return a.x >= a.z ? p.zy : p.xy;
}

void surfacePattern(int kind, vec3 p, vec3 n, vec3 axis, out float tone, out float height, out float roughness, out float metallic, out float bump) {
  tone = 1.0;
  height = 0.0;
  roughness = 0.5;
  metallic = 0.0;
  bump = 0.0;
  float along = dot(p, axis);
  vec3 across = p - axis * along;
  if (kind == 1 || kind == 2) {
    // 나무: 결을 따라 길게 늘인 노이즈와, 결 둘레 나이테
    float streak = surfaceFbm(vec3(along * 0.7) + across * 26.0);
    float ring = 0.5 + 0.5 * sin(length(across) * 40.0 + streak * 5.0);
    tone = 0.74 + 0.3 * mix(ring, streak, 0.55);
    height = mix(ring, streak, 0.5);
    roughness = 0.5 + 0.2 * streak;
    bump = 0.004;
    if (kind == 2) {
      // 마루: 0.22m 너비 널, 널마다 이음매 자리와 밝기가 다르다
      float row = p.z / 0.22;
      float id = floor(row);
      float lengthwise = fract((p.x + surfaceHash(vec3(id, 3.0, 7.0)) * 3.0) / 1.7);
      float seam = smoothstep(0.0, 0.05, fract(row)) * smoothstep(1.0, 0.95, fract(row));
      seam *= smoothstep(0.0, 0.006, lengthwise) * smoothstep(1.0, 0.994, lengthwise);
      tone *= mix(0.5, 0.9 + 0.2 * surfaceHash(vec3(id, 1.0, 5.0)), seam);
      height = height * 0.4 + seam * 0.6;
      bump = 0.008;
    }
  } else if (kind == 3) {
    // 종이: 고운 섬유와 얼룩
    float cloud = surfaceFbm(p * 40.0);
    float fiber = surfaceNoise(p * vec3(180.0, 180.0, 180.0));
    tone = 0.96 + 0.06 * cloud - 0.04 * fiber;
    height = cloud * 0.6 + fiber * 0.4;
    roughness = 0.92;
    bump = 0.0015;
  } else if (kind == 4) {
    // 솔질한 금속: 결을 따라 아주 길게 늘인 줄무늬
    float brush = surfaceNoise(vec3(along * 2.0) + across * 260.0);
    float smudge = surfaceFbm(p * 4.0);
    tone = 0.9 + 0.1 * brush + 0.06 * (smudge - 0.5);
    height = brush;
    roughness = 0.16 + 0.12 * brush + 0.08 * smudge;
    metallic = 1.0;
    bump = 0.0008;
  } else if (kind == 5) {
    // 회벽: 넓은 얼룩과 고운 모래 결
    float blotch = surfaceFbm(p * 2.5);
    float grain = surfaceFbm(p * 30.0);
    tone = 0.92 + 0.12 * blotch;
    height = grain;
    roughness = 0.88;
    bump = 0.004;
  } else if (kind == 6) {
    // 천: 1cm 남짓 간격으로 엇갈려 짠 올
    vec2 uv = surfacePlane(p, n) * 95.0;
    float weave = sin(uv.x) * sin(uv.y) * 0.5 + 0.5;
    float fuzz = surfaceFbm(p * 8.0);
    tone = 0.86 + 0.14 * weave + 0.08 * (fuzz - 0.5);
    height = weave;
    roughness = 0.96;
    bump = 0.0012;
  } else if (kind == 7) {
    // 돌 타일: 0.5m 칸, 칸마다 밝기가 다르고 줄눈이 어둡다
    vec2 uv = surfacePlane(p, n) / 0.5;
    vec2 cell = fract(uv);
    vec2 id = floor(uv);
    float gap = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
    float edge = smoothstep(0.02, 0.06, gap);
    float stone = surfaceFbm(p * 6.0);
    tone = mix(0.55, (0.84 + 0.2 * surfaceHash(vec3(id, 2.0))) * (0.9 + 0.18 * stone), edge);
    height = edge * (0.8 + 0.2 * stone);
    roughness = 0.82;
    bump = 0.012;
  } else if (kind == 8) {
    // 잎: 잎 덩어리 얼룩과 그늘진 틈
    float clump = surfaceFbm(p * 4.0);
    float leaf = surfaceNoise(p * 16.0);
    tone = 0.68 + 0.45 * clump * (0.7 + 0.3 * leaf);
    height = leaf;
    roughness = 0.72;
    bump = 0.02;
  } else if (kind == 9) {
    // 풀: 넓은 얼룩과 위로 길쭉한 풀잎 결 (넓은 땅이라 큰 축척)
    float meadow = surfaceFbm(p * 0.3);
    float blade = surfaceNoise(p * vec3(30.0, 3.0, 30.0));
    tone = 0.8 + 0.25 * meadow + 0.1 * (blade - 0.5);
    height = blade;
    roughness = 0.95;
    bump = 0.006;
  } else if (kind == 10) {
    // 유리: 매끈하고 거의 무늬가 없다
    tone = 0.98 + 0.04 * surfaceFbm(p * 3.0);
    roughness = 0.06;
  } else if (kind == 11) {
    // 흙: 테라코타·살갗처럼 고르고 살짝 얼룩진다
    float clay = surfaceFbm(p * 10.0);
    tone = 0.94 + 0.1 * clay;
    height = clay;
    roughness = 0.62;
    bump = 0.003;
  } else if (kind == 12) {
    // 나무껍질: 결을 따라 갈라진 골
    float crack = surfaceFbm(vec3(along * 0.8) + across * 9.0);
    float ridge = 1.0 - abs(crack * 2.0 - 1.0);
    tone = 0.66 + 0.4 * ridge;
    height = ridge;
    roughness = 0.9;
    bump = 0.03;
  } else if (kind == 13) {
    // 결 있는 무광 플라스틱: 기기 케이스처럼 모래알 같은 오돌토돌함 (0.6mm 남짓)과 옅은 얼룩
    float grain = surfaceNoise(p * 1700.0);
    float speck = surfaceNoise(p * 4200.0 + vec3(3.1, 7.7, 1.3));
    float cloud = surfaceFbm(p * 40.0);
    tone = 0.96 + 0.06 * (cloud - 0.5) - 0.05 * speck + 0.03 * grain;
    height = grain * 0.7 + speck * 0.3;
    roughness = 0.7 + 0.15 * grain;
    bump = 0.00016;
  } else if (kind == 14) {
    // 매끈한 플라스틱: 광택 나는 사출면, 아주 옅은 물결(오렌지 껍질)만 있다
    float peel = surfaceFbm(p * 300.0);
    tone = 1.0;
    height = peel;
    roughness = 0.1 + 0.04 * peel;
    bump = 0.00001;
  }
}

vec3 surfaceBump(vec3 n, vec3 pos, float height, float strength) {
  vec3 dpdx = dFdx(pos);
  vec3 dpdy = dFdy(pos);
  float dhdx = dFdx(height);
  float dhdy = dFdy(height);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  // 화면에서 무늬가 픽셀보다 잘아지면(멀리) 반짝이지 않게 요철을 줄인다.
  float fade = clamp(1.0 - (abs(dhdx) + abs(dhdy)) * 0.8, 0.0, 1.0);
  vec3 bumped = abs(det) * n - strength * fade * grad;
  return length(bumped) > 1e-6 ? normalize(bumped) : n;
}
