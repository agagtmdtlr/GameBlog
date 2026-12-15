import { abs, clamp, cross, dFdx, dFdy, dot, float, floor, fract, Fn, If, length, min, mix, normalize, select, sign, sin, smoothstep, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/**
 * 공용 표면 조각의 TSL판 (GLSL `chunks/surface.glsl`과 같은 식): 절차 무늬 `surfacePattern`과 화면 미분 범프 `surfaceBump`.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const surfaceHash = Fn(([p0]: [V3]) => {
  const p = fract(p0.mul(0.3183099).add(vec3(0.71, 0.113, 0.419))).mul(17).toVar();
  return fract(p.x.mul(p.y).mul(p.z).mul(p.x.add(p.y).add(p.z)));
}).setLayout({ name: 'surfaceHash', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });

/** 값 노이즈 0~1 */
const surfaceNoise = Fn(([x]: [V3]) => {
  const i = floor(x).toVar();
  const f0 = fract(x);
  const f = f0.mul(f0).mul(float(3).sub(f0.mul(2))).toVar();
  const h = (x1: number, y1: number, z1: number) => surfaceHash(i.add(vec3(x1, y1, z1)));
  const lower = mix(mix(h(0, 0, 0), h(1, 0, 0), f.x), mix(h(0, 1, 0), h(1, 1, 0), f.x), f.y);
  const upper = mix(mix(h(0, 0, 1), h(1, 0, 1), f.x), mix(h(0, 1, 1), h(1, 1, 1), f.x), f.y);
  return mix(lower, upper, f.z);
}).setLayout({ name: 'surfaceNoise', type: 'float', inputs: [{ name: 'x', type: 'vec3' }] });

/** 네 겹 노이즈 0~1 */
const surfaceFbm = Fn(([p0]: [V3]) => {
  const p = p0.toVar();
  const value = float(0).toVar();
  let amplitude = 0.5;
  for (let i = 0; i < 4; i++) {
    value.addAssign(surfaceNoise(p).mul(amplitude));
    p.assign(p.mul(2.03).add(vec3(1.7, 9.2, 3.1)));
    amplitude *= 0.5;
  }
  return value.div(0.9375);
}).setLayout({ name: 'surfaceFbm', type: 'float', inputs: [{ name: 'p0', type: 'vec3' }] });

/** 법선이 가장 크게 향하는 축에 맞춘 평면 좌표 (타일·천 무늬용) */
const surfacePlane = Fn(([p, n]: [V3, V3]) => {
  const a = abs(n);
  return select(a.y.greaterThanEqual(a.x).and(a.y.greaterThanEqual(a.z)), p.xz, select(a.x.greaterThanEqual(a.z), p.zy, p.xy));
}).setLayout({ name: 'surfacePlane', type: 'vec2', inputs: [{ name: 'p', type: 'vec3' }, { name: 'n', type: 'vec3' }] });

/**
 * 자리(미터)로 만든 표면 무늬 (GLSL `surfacePattern`). `kind`는 정수 노드(0 매끈한 칠 … 14 매끈한 플라스틱, 해당 없으면 아무것도 안 바뀐다).
 * 조각 셰이더의 `Fn` 안에서 부른다: 갈래마다 값 노드(`toVar`)에 넣어 돌려준다. `axis`는 결 방향(단위 벡터).
 * 안 고른 값은 tone 1, height 0, roughness 0.5, metallic 0, bump 0이다.
 */
export function surfacePattern(kind: Node<'int'>, p: V3, n: V3, axis: V3) {
  const tone = float(1).toVar();
  const height = float(0).toVar();
  const roughness = float(0.5).toVar();
  const metallic = float(0).toVar();
  const bump = float(0).toVar();
  const along = dot(p, axis).toVar();
  const across = p.sub(axis.mul(along)).toVar();
  const is = (k: number) => kind.equal(k);

  If(is(1).or(is(2)), () => {
    // 나무: 결을 따라 길게 늘인 노이즈와, 결 둘레 나이테
    const streak = surfaceFbm(vec3(along.mul(0.7)).add(across.mul(26))).toVar();
    const ring = sin(length(across).mul(40).add(streak.mul(5))).mul(0.5).add(0.5).toVar();
    tone.assign(mix(ring, streak, 0.55).mul(0.3).add(0.74));
    height.assign(mix(ring, streak, 0.5));
    roughness.assign(streak.mul(0.2).add(0.5));
    bump.assign(0.004);
    If(is(2), () => {
      // 마루: 0.22m 너비 널, 널마다 이음매 자리와 밝기가 다르다
      const row = p.z.div(0.22).toVar();
      const id = floor(row).toVar();
      const lengthwise = fract(p.x.add(surfaceHash(vec3(id, 3, 7)).mul(3)).div(1.7)).toVar();
      const seam = smoothstep(0, 0.05, fract(row))
        .mul(smoothstep(0.95, 1, fract(row)).oneMinus())
        .mul(smoothstep(0, 0.006, lengthwise))
        .mul(smoothstep(0.994, 1, lengthwise).oneMinus())
        .toVar();
      tone.mulAssign(mix(0.5, surfaceHash(vec3(id, 1, 5)).mul(0.2).add(0.9), seam));
      height.assign(height.mul(0.4).add(seam.mul(0.6)));
      bump.assign(0.008);
    });
  })
    .ElseIf(is(3), () => {
      // 종이: 고운 섬유와 얼룩
      const cloud = surfaceFbm(p.mul(40)).toVar();
      const fiber = surfaceNoise(p.mul(180)).toVar();
      tone.assign(cloud.mul(0.06).add(0.96).sub(fiber.mul(0.04)));
      height.assign(cloud.mul(0.6).add(fiber.mul(0.4)));
      roughness.assign(0.92);
      bump.assign(0.0015);
    })
    .ElseIf(is(4), () => {
      // 솔질한 금속: 결을 따라 아주 길게 늘인 줄무늬
      const brush = surfaceNoise(vec3(along.mul(2)).add(across.mul(260))).toVar();
      const smudge = surfaceFbm(p.mul(4)).toVar();
      tone.assign(brush.mul(0.1).add(0.9).add(smudge.sub(0.5).mul(0.06)));
      height.assign(brush);
      roughness.assign(brush.mul(0.12).add(0.16).add(smudge.mul(0.08)));
      metallic.assign(1);
      bump.assign(0.0008);
    })
    .ElseIf(is(5), () => {
      // 회벽: 넓은 얼룩과 고운 모래 결
      const blotch = surfaceFbm(p.mul(2.5)).toVar();
      const grain = surfaceFbm(p.mul(30)).toVar();
      tone.assign(blotch.mul(0.12).add(0.92));
      height.assign(grain);
      roughness.assign(0.88);
      bump.assign(0.004);
    })
    .ElseIf(is(6), () => {
      // 천: 1cm 남짓 간격으로 엇갈려 짠 올
      const uv = surfacePlane(p, n).mul(95).toVar();
      const weave = sin(uv.x).mul(sin(uv.y)).mul(0.5).add(0.5).toVar();
      const fuzz = surfaceFbm(p.mul(8)).toVar();
      tone.assign(weave.mul(0.14).add(0.86).add(fuzz.sub(0.5).mul(0.08)));
      height.assign(weave);
      roughness.assign(0.96);
      bump.assign(0.0012);
    })
    .ElseIf(is(7), () => {
      // 돌 타일: 0.5m 칸, 칸마다 밝기가 다르고 줄눈이 어둡다
      const uv = surfacePlane(p, n).div(0.5).toVar();
      const cell = fract(uv).toVar();
      const id = floor(uv).toVar();
      const gap = min(min(cell.x, cell.x.oneMinus()), min(cell.y, cell.y.oneMinus()));
      const edge = smoothstep(0.02, 0.06, gap).toVar();
      const stone = surfaceFbm(p.mul(6)).toVar();
      tone.assign(mix(0.55, surfaceHash(vec3(id, 2)).mul(0.2).add(0.84).mul(stone.mul(0.18).add(0.9)), edge));
      height.assign(edge.mul(stone.mul(0.2).add(0.8)));
      roughness.assign(0.82);
      bump.assign(0.012);
    })
    .ElseIf(is(8), () => {
      // 잎: 잎 덩어리 얼룩과 그늘진 틈
      const clump = surfaceFbm(p.mul(4)).toVar();
      const leaf = surfaceNoise(p.mul(16)).toVar();
      tone.assign(clump.mul(0.45).mul(leaf.mul(0.3).add(0.7)).add(0.68));
      height.assign(leaf);
      roughness.assign(0.72);
      bump.assign(0.02);
    })
    .ElseIf(is(9), () => {
      // 풀: 넓은 얼룩과 위로 길쭉한 풀잎 결 (넓은 땅이라 큰 축척)
      const meadow = surfaceFbm(p.mul(0.3)).toVar();
      const blade = surfaceNoise(p.mul(vec3(30, 3, 30))).toVar();
      tone.assign(meadow.mul(0.25).add(0.8).add(blade.sub(0.5).mul(0.1)));
      height.assign(blade);
      roughness.assign(0.95);
      bump.assign(0.006);
    })
    .ElseIf(is(10), () => {
      // 유리: 매끈하고 거의 무늬가 없다
      tone.assign(surfaceFbm(p.mul(3)).mul(0.04).add(0.98));
      roughness.assign(0.06);
    })
    .ElseIf(is(11), () => {
      // 흙: 테라코타·살갗처럼 고르고 살짝 얼룩진다
      const clay = surfaceFbm(p.mul(10)).toVar();
      tone.assign(clay.mul(0.1).add(0.94));
      height.assign(clay);
      roughness.assign(0.62);
      bump.assign(0.003);
    })
    .ElseIf(is(12), () => {
      // 나무껍질: 결을 따라 갈라진 골
      const crack = surfaceFbm(vec3(along.mul(0.8)).add(across.mul(9))).toVar();
      const ridge = abs(crack.mul(2).sub(1)).oneMinus().toVar();
      tone.assign(ridge.mul(0.4).add(0.66));
      height.assign(ridge);
      roughness.assign(0.9);
      bump.assign(0.03);
    })
    .ElseIf(is(13), () => {
      // 결 있는 무광 플라스틱: 기기 케이스처럼 모래알 같은 오돌토돌함 (0.6mm 남짓)과 옅은 얼룩
      const grain = surfaceNoise(p.mul(1700)).toVar();
      const speck = surfaceNoise(p.mul(4200).add(vec3(3.1, 7.7, 1.3))).toVar();
      const cloud = surfaceFbm(p.mul(40)).toVar();
      tone.assign(cloud.sub(0.5).mul(0.06).add(0.96).sub(speck.mul(0.05)).add(grain.mul(0.03)));
      height.assign(grain.mul(0.7).add(speck.mul(0.3)));
      roughness.assign(grain.mul(0.15).add(0.7));
      bump.assign(0.00016);
    })
    .ElseIf(is(14), () => {
      // 매끈한 플라스틱: 광택 나는 사출면, 아주 옅은 물결(오렌지 껍질)만 있다
      const peel = surfaceFbm(p.mul(300)).toVar();
      height.assign(peel);
      roughness.assign(peel.mul(0.04).add(0.1));
      bump.assign(0.00001);
    });

  return { tone, height, roughness, metallic, bump } as { tone: F; height: F; roughness: F; metallic: F; bump: F };
}

/** 화면 미분으로 요철(height, 0~1)만큼 법선을 기울인다 (조각 셰이더 전용) */
export const surfaceBump = Fn(([n, pos, height, strength]: [Node<'vec3'>, Node<'vec3'>, Node<'float'>, Node<'float'>]) => {
  const dpdx = dFdx(pos);
  const dpdy = dFdy(pos);
  const dhdx = dFdx(height);
  const dhdy = dFdy(height);
  const r1 = cross(dpdy, n);
  const r2 = cross(n, dpdx);
  const det = dot(dpdx, r1);
  const grad = r1.mul(dhdx).add(r2.mul(dhdy)).mul(sign(det));
  // 화면에서 무늬가 픽셀보다 잘아지면(멀리) 반짝이지 않게 요철을 줄인다.
  const fade = clamp(abs(dhdx).add(abs(dhdy)).mul(0.8).oneMinus(), 0, 1);
  const bumped = n.mul(abs(det)).sub(grad.mul(strength.mul(fade)));
  return select(bumped.length().greaterThan(1e-6), normalize(bumped), n);
});
