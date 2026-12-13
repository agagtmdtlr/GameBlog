import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Group, Matrix4, Mesh, ShaderMaterial, Vector2, Vector3, type Texture } from 'three';
import outsideVert from '../../shaders/outside.vert?raw';
import outsideFrag from '../../shaders/outside.frag?raw';
import { resolveShading } from '../../../../lib/shading';
import { HOME_TUNING, TUNED } from '../tuning';
import { gust } from './deskCurtain';
import { DUSK } from './duskRoom';
import { animateLeafShadow, type LeafShadow } from './windowLight';

/**
 * 창밖 풍경 (2026-12-13 사용자 요청: 창밖 풍경의 디테일을 3D 오브제로 살린다. 고른 층은 이웃 지붕, 전봇대·전깃줄, 나뭇가지와 잎 그림자).
 * 판 좌표(x 오른쪽, y 안쪽, z 위, 책상 윗면 z = 0, 월드 1 = 9cm)이고 방 묶음(`deskRoom.ts`)에 들어간다. 창 바깥 면은 x = −10.4.
 *
 * 메인 카메라는 창을 비스듬히(방위 약 133~142°, 높이 −18°~+4°) 보므로 보이는 몫은 좁은 쐐기다. 그 쐐기 안에 아래부터
 * 가까운 이웃집 지붕(굴뚝), 불 켜진 창이 있는 건물 두 채(물탱크·안테나), 그 뒤 납작한 건물, 하늘을 가로지르는 전깃줄 세 가닥과 굵은 줄 하나,
 * 위에서 늘어진 잎을 둔다. 전봇대는 화면 오른쪽 끝 밖에 서 있다. 나뭇가지는 창 앞 왼쪽 위에서 뻗어 와,
 * 카메라에 보이는 잎(창 뒤쪽)과 보이지 않는 잎(창 앞쪽, 커튼·벽 뒤)이 있다. 보이지 않는 잎이 책상에, 보이는 잎이 뒤 벽에 그늘을 진다.
 * 자리·크기·칠은 아래 상수, 빛·안개·창 불빛·흔들림은 튜닝 `outside`(창밖)다. 빛을 받는 셰이더는 `shaders/outside.*`.
 */
export const OUTSIDE = {
  /** 땅 높이 (판 좌표 z, 약 9m 아래: 방은 3층쯤이다) */
  ground: -100,
  /**
   * 집: x·y 범위, 처마·용마루 높이, 지붕 꼴(`y`: 용마루가 y를 따라, `x`: x를 따라, `flat`: 평지붕), 벽·지붕 칠 (선형 RGB).
   * 창은 카메라 쪽 두 면(+x, −y)에 칸을 맞춰 낸다.
   */
  houses: [
    { x: [-150, -82], y: [50, 105], eave: -33, ridge: -24, roof: 'y', wall: [0.3, 0.21, 0.2], top: [0.16, 0.1, 0.11] },
    { x: [-165, -112], y: [84, 118], eave: -12, ridge: -12, roof: 'flat', wall: [0.27, 0.23, 0.25], top: [0.15, 0.13, 0.15] },
    { x: [-180, -122], y: [118, 158], eave: -20, ridge: -11, roof: 'x', wall: [0.31, 0.25, 0.21], top: [0.17, 0.1, 0.09] },
    { x: [-205, -178], y: [172, 215], eave: -8, ridge: -8, roof: 'flat', wall: [0.25, 0.22, 0.27], top: [0.14, 0.12, 0.15] },
  ],
  /** 처마가 벽 밖으로 나온 길이 */
  overhang: 2,
  /** 창: 너비·높이, 칸 간격(가로·세로), 처마에서 첫 줄까지, 벽 끝에서 띄움, 유리 칠 */
  windows: { width: 5, height: 6, step: [12, 12], below: 5, margin: 6, glass: [0.05, 0.05, 0.07] },
  /** 굴뚝 (앞집 지붕), 물탱크 (평지붕 건물), 안테나 (용마루 건물): 자리와 칠 */
  chimney: { x: [-125, -121], y: [72, 76], z: [-28, -19], color: [0.25, 0.18, 0.17] },
  tank: { x: -140, y: 100, z: [-12, -5], radius: 4, color: [0.2, 0.24, 0.26] },
  antenna: { x: -150, y: 138, z: [-14, -1], bars: [[-3, 5], [-5.5, 3.5]], radius: 0.25, color: [0.1, 0.1, 0.1] },
  /** 전봇대 (화면 오른쪽 끝 밖), 팔걸이, 건너편 전봇대 자리, 전깃줄 세 가닥(팔걸이에서 옆 자리, 높이), 늘어짐, 굵기 */
  pole: { x: -25.2, y: 22.3, top: 22, radius: 1.3, color: [0.33, 0.31, 0.3], arm: { half: 3.5, z: [7.8, 8.8], color: [0.2, 0.2, 0.2] } },
  wires: {
    far: [-28, -60],
    lines: [
      { dx: -3, z: [9, 9], sag: 3, radius: 0.05 },
      { dx: 0, z: [9.8, 9.8], sag: 3, radius: 0.05 },
      { dx: 3, z: [9, 9], sag: 3, radius: 0.05 },
      { dx: 1.6, z: [4.5, 4], sag: 5, radius: 0.09 },
    ],
    color: [0.04, 0.04, 0.05],
  },
  /**
   * 나뭇가지: 큰 가지 마디(창 앞 왼쪽 위에서 창 뒤쪽으로), 굵기, 잔가지(큰 가지 위 자리 0~1, 끝까지의 거리), 잔가지 굵기,
   * 잔가지마다 잎 수, 잎 길이·폭, 칠. 앞쪽 잔가지는 길게 늘어져 커튼·벽 뒤에서 책상 위로 그늘을 진다.
   */
  branch: {
    limb: [[-21, -20, 16], [-17, -9, 13.6], [-14.5, 0, 12.2], [-13, 6, 11.6]],
    radius: 0.18,
    twigs: [
      { at: 0.12, reach: [1.2, 0.5, -8.5] },
      { at: 0.2, reach: [0.4, 2.4, -7.8] },
      { at: 0.28, reach: [0.9, 1.2, -6.2] },
      { at: 0.36, reach: [-0.8, 1.9, -6.6] },
      { at: 0.44, reach: [0.6, 0.4, -4.6] },
      { at: 0.56, reach: [1.0, -0.8, -1.8] },
      { at: 0.64, reach: [-1.0, 1.4, -1.5] },
      { at: 0.72, reach: [1.4, 0.6, -2.0] },
      { at: 0.8, reach: [-0.6, -1.2, -1.2] },
      { at: 0.88, reach: [1.1, 1.3, -1.6] },
      { at: 0.96, reach: [0.2, 0.9, -0.8] },
    ],
    twigRadius: 0.07,
    leaves: 10,
    leaf: { length: 0.95, width: 0.6 },
    bark: [0.12, 0.08, 0.06],
    green: [0.09, 0.15, 0.05],
  },
} as const;

type Vec3 = readonly [number, number, number];

/** 삼각형들을 모아 지오메트리를 만든다 (면마다 정점을 따로 두는 평평한 면, 관 둘레는 고른 법선) */
class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  readonly glow: number[] = [];
  readonly leaf: number[] = [];
  readonly sway: number[] = [];

  vertex(p: Vec3, n: Vec3, color: Vec3, glow = 0, leaf = 0, sway = 0): void {
    this.position.push(...p);
    this.normal.push(...n);
    this.color.push(...color);
    this.glow.push(glow);
    this.leaf.push(leaf);
    this.sway.push(sway);
  }

  /** 평평한 삼각형. `inside`를 주면 그 점에서 멀어지는 쪽을 보게 돌림을 맞춘다 */
  tri(a: Vec3, b: Vec3, c: Vec3, color: Vec3, opts: { inside?: Vec3; glow?: number; leaf?: number } = {}): void {
    let n = faceNormal(a, b, c);
    if (opts.inside) {
      const center = [(a[0] + b[0] + c[0]) / 3 - opts.inside[0], (a[1] + b[1] + c[1]) / 3 - opts.inside[1], (a[2] + b[2] + c[2]) / 3 - opts.inside[2]];
      if (n[0] * center[0] + n[1] * center[1] + n[2] * center[2] < 0) {
        [b, c] = [c, b];
        n = [-n[0], -n[1], -n[2]];
      }
    }
    for (const p of [a, b, c]) this.vertex(p, n, color, opts.glow, opts.leaf);
  }

  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, opts: { inside?: Vec3; glow?: number; leaf?: number } = {}): void {
    this.tri(a, b, c, color, opts);
    this.tri(a, c, d, color, opts);
  }

  /** 축에 맞춘 상자 (윗면과 옆면, 아랫면은 보이지 않아 뺀다) */
  box(x: readonly [number, number], y: readonly [number, number], z: readonly [number, number], color: Vec3): void {
    const inside: Vec3 = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2];
    const p = (i: number, j: number, k: number): Vec3 => [x[i], y[j], z[k]];
    this.quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1), color, { inside });
    this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), color, { inside });
    this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), color, { inside });
    this.quad(p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), color, { inside });
    this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), color, { inside });
  }

  /** 점들을 잇는 관 (둘레 `sides`각, 둘레 법선). `sway`는 점마다 전깃줄 출렁임 몫 */
  tube(points: readonly Vec3[], radius: number, sides: number, color: Vec3, sway?: readonly number[]): void {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      const [s, t] = frame(a, b);
      const ring = (p: Vec3, k: number): [Vec3, Vec3] => {
        const angle = (2 * Math.PI * k) / sides;
        const n: Vec3 = [s[0] * Math.cos(angle) + t[0] * Math.sin(angle), s[1] * Math.cos(angle) + t[1] * Math.sin(angle), s[2] * Math.cos(angle) + t[2] * Math.sin(angle)];
        return [[p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius], n];
      };
      for (let k = 0; k < sides; k++) {
        const [a0, na0] = ring(a, k);
        const [a1, na1] = ring(a, k + 1);
        const [b0, nb0] = ring(b, k);
        const [b1, nb1] = ring(b, k + 1);
        const wa = sway?.[i] ?? 0;
        const wb = sway?.[i + 1] ?? 0;
        // 바깥을 보는 돌림: (a0, b1, b0), (a0, a1, b1)
        this.vertex(a0, na0, color, 0, 0, wa);
        this.vertex(b1, nb1, color, 0, 0, wb);
        this.vertex(b0, nb0, color, 0, 0, wb);
        this.vertex(a0, na0, color, 0, 0, wa);
        this.vertex(a1, na1, color, 0, 0, wa);
        this.vertex(b1, nb1, color, 0, 0, wb);
      }
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('aGlow', new BufferAttribute(new Float32Array(this.glow), 1));
    g.setAttribute('aLeaf', new BufferAttribute(new Float32Array(this.leaf), 1));
    g.setAttribute('aSway', new BufferAttribute(new Float32Array(this.sway), 1));
    g.computeBoundingSphere();
    return g;
  }
}

function faceNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

/** a→b 방향에 수직인 두 축 (s × t = a→b 방향) */
function frame(a: Vec3, b: Vec3): [Vec3, Vec3] {
  const d = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const helper = Math.abs(d.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0);
  const s = new Vector3().crossVectors(helper, d).normalize();
  const t = new Vector3().crossVectors(d, s).normalize();
  return [[s.x, s.y, s.z], [t.x, t.y, t.z]];
}

/** 0~1 고른 수를 내는 작은 난수 (자리가 매번 같게) */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type House = (typeof OUTSIDE.houses)[number];

function addHouse(out: Builder, house: House, random: () => number): void {
  const { x, y, eave, ridge, roof, wall, top } = house;
  const ground = OUTSIDE.ground;
  out.box(x, y, [ground, eave], wall);
  const o = OUTSIDE.overhang;
  const inside: Vec3 = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, ground];
  if (roof === 'y') {
    const xm = (x[0] + x[1]) / 2;
    out.quad([x[1] + o, y[0] - o, eave - 1], [x[1] + o, y[1] + o, eave - 1], [xm, y[1] + o, ridge], [xm, y[0] - o, ridge], top, { inside });
    out.quad([x[0] - o, y[1] + o, eave - 1], [x[0] - o, y[0] - o, eave - 1], [xm, y[0] - o, ridge], [xm, y[1] + o, ridge], top, { inside });
    out.tri([x[0], y[0], eave], [x[1], y[0], eave], [xm, y[0], ridge], wall, { inside });
    out.tri([x[0], y[1], eave], [x[1], y[1], eave], [xm, y[1], ridge], wall, { inside });
  } else if (roof === 'x') {
    const ym = (y[0] + y[1]) / 2;
    out.quad([x[0] - o, y[0] - o, eave - 1], [x[1] + o, y[0] - o, eave - 1], [x[1] + o, ym, ridge], [x[0] - o, ym, ridge], top, { inside });
    out.quad([x[1] + o, y[1] + o, eave - 1], [x[0] - o, y[1] + o, eave - 1], [x[0] - o, ym, ridge], [x[1] + o, ym, ridge], top, { inside });
    out.tri([x[1], y[0], eave], [x[1], y[1], eave], [x[1], ym, ridge], wall, { inside });
    out.tri([x[0], y[0], eave], [x[0], y[1], eave], [x[0], ym, ridge], wall, { inside });
  } else {
    // 평지붕: 벽 위에 조금 넓은 난간 판
    out.box([x[0] - 0.5, x[1] + 0.5], [y[0] - 0.5, y[1] + 0.5], [eave, eave + 2], top);
  }
  // 카메라 쪽 두 면(+x, −y)의 창. 시드(0~1)가 켜진 몫보다 작으면 불이 켜진다
  const { width, height, step, below, margin, glass } = OUTSIDE.windows;
  for (const face of ['x', 'y'] as const) {
    const span = face === 'x' ? y : x;
    for (let z = eave - below; z - height > ground + 10; z -= step[1]) {
      for (let s = span[0] + margin; s + width < span[1] - margin + 2; s += step[0]) {
        const glow = 1 + random();
        if (face === 'x') {
          const px = x[1] + 0.1;
          out.quad([px, s, z - height], [px, s + width, z - height], [px, s + width, z], [px, s, z], glass, { inside, glow });
        } else {
          const py = y[0] - 0.1;
          out.quad([s, py, z - height], [s + width, py, z - height], [s + width, py, z], [s, py, z], glass, { inside, glow });
        }
      }
    }
  }
}

/** 늘어진 줄: 양 끝 사이를 `n`칸으로 나누고 가운데가 `sag`만큼 처진다. 출렁임 몫은 가운데가 1 */
export function sagLine(a: Vec3, b: Vec3, sag: number, n = 16): { points: Vec3[]; sway: number[] } {
  const points: Vec3[] = [];
  const sway: number[] = [];
  for (let k = 0; k <= n; k++) {
    const f = k / n;
    const bow = 4 * f * (1 - f);
    points.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f - sag * bow]);
    sway.push(bow);
  }
  return { points, sway };
}

/** 지붕·건물·굴뚝·물탱크·안테나·전봇대·전깃줄 (움직이지 않는 것, 전깃줄 출렁임은 셰이더가 한다) */
export function outsideSolidGeometry(): BufferGeometry {
  const out = new Builder();
  const random = seeded(5);
  for (const house of OUTSIDE.houses) addHouse(out, house, random);
  const { chimney, tank, antenna, pole, wires } = OUTSIDE;
  out.box(chimney.x, chimney.y, chimney.z, chimney.color);
  // 물탱크: 둘레 10각 원통과 뚜껑
  const sides = 10;
  for (let k = 0; k < sides; k++) {
    const a0 = (2 * Math.PI * k) / sides;
    const a1 = (2 * Math.PI * (k + 1)) / sides;
    const at = (a: number, z: number): Vec3 => [tank.x + tank.radius * Math.cos(a), tank.y + tank.radius * Math.sin(a), z];
    const inside: Vec3 = [tank.x, tank.y, (tank.z[0] + tank.z[1]) / 2];
    out.quad(at(a0, tank.z[0]), at(a1, tank.z[0]), at(a1, tank.z[1]), at(a0, tank.z[1]), tank.color, { inside });
    out.tri([tank.x, tank.y, tank.z[1]], at(a0, tank.z[1]), at(a1, tank.z[1]), tank.color, { inside: [tank.x, tank.y, tank.z[0]] });
  }
  // 안테나: 기둥과 가로대 두 개 (y를 따라)
  out.tube([[antenna.x, antenna.y, antenna.z[0]], [antenna.x, antenna.y, antenna.z[1]]], antenna.radius, 5, antenna.color);
  for (const [dz, half] of antenna.bars) {
    const z = antenna.z[1] + dz;
    out.tube([[antenna.x, antenna.y - half, z], [antenna.x, antenna.y + half, z]], antenna.radius * 0.8, 4, antenna.color);
  }
  // 전봇대와 팔걸이
  out.tube([[pole.x, pole.y, OUTSIDE.ground], [pole.x, pole.y, pole.top]], pole.radius, 8, pole.color);
  out.box([pole.x - pole.arm.half, pole.x + pole.arm.half], [pole.y - 0.6, pole.y + 0.6], pole.arm.z, pole.arm.color);
  // 전깃줄: 팔걸이에서 건너편 전봇대로
  for (const line of wires.lines) {
    const { points, sway } = sagLine([pole.x + line.dx, pole.y, line.z[0]], [wires.far[0] + line.dx, wires.far[1], line.z[1]], line.sag);
    out.tube(points, line.radius, 4, wires.color, sway);
  }
  return out.geometry();
}

/** 나뭇가지와 잎: 지오메트리와, 움직일 때 쓸 쉬는 자리·흔들림 몫, 잎 그늘에 쓸 잎 네 점·가지 마디 */
export interface BranchGeometry {
  readonly geometry: BufferGeometry;
  /** 정점마다 쉬는 자리 (xyz) */
  readonly rest: Float32Array;
  /** 정점마다 큰 가지 흔들림 몫 (0 밑동 ~ 1 끝) */
  readonly bend: Float32Array;
  /** 정점마다 잎 떨림 몫 (잎자루 0 ~ 잎 끝 1, 잎이 아니면 0)과 잎 시드 */
  readonly flutter: Float32Array;
  readonly leafSeed: Float32Array;
  /** 잎마다 네 점의 정점 번호 (그늘을 그릴 때 읽는다), 가지 마디 두 점의 판 좌표와 굵기 */
  readonly leafCorners: Uint32Array;
  readonly twigs: Float32Array;
  readonly twigWidth: Float32Array;
}

/** 큰 가지 위 자리 f (0~1) */
function alongLimb(f: number): Vec3 {
  const limb = OUTSIDE.branch.limb;
  const n = limb.length - 1;
  const seg = Math.min(n - 1, Math.floor(f * n));
  const g = f * n - seg;
  const a = limb[seg];
  const b = limb[seg + 1];
  return [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, a[2] + (b[2] - a[2]) * g];
}

export function outsideBranchGeometry(): BranchGeometry {
  const { limb, radius, twigs, twigRadius, leaves, leaf, bark, green } = OUTSIDE.branch;
  const out = new Builder();
  const random = seeded(11);
  const segments: number[] = [];
  const widths: number[] = [];
  const addSegment = (a: Vec3, b: Vec3, r: number) => {
    out.tube([a, b], r, 5, bark);
    segments.push(...a, ...b);
    widths.push(r * 2);
  };
  for (let i = 0; i + 1 < limb.length; i++) addSegment(limb[i], limb[i + 1], radius * (1 - 0.25 * (i / limb.length)));
  const leafVertexStart: number[] = [];
  const leafSeeds: number[] = [];
  for (const twig of twigs) {
    const base = alongLimb(twig.at);
    // 잔가지는 두 마디로 조금 굽는다
    const mid: Vec3 = [base[0] + twig.reach[0] * 0.5 + 0.3, base[1] + twig.reach[1] * 0.5, base[2] + twig.reach[2] * 0.45];
    const end: Vec3 = [base[0] + twig.reach[0], base[1] + twig.reach[1], base[2] + twig.reach[2]];
    addSegment(base, mid, twigRadius * 1.3);
    addSegment(mid, end, twigRadius);
    for (let k = 0; k < leaves; k++) {
      // 잎은 잔가지 뒤쪽 절반과 끝에 모인다
      const f = 0.45 + 0.55 * random();
      const on: Vec3 = f < 0.5 ? mid : [mid[0] + (end[0] - mid[0]) * (f * 2 - 1), mid[1] + (end[1] - mid[1]) * (f * 2 - 1), mid[2] + (end[2] - mid[2]) * (f * 2 - 1)];
      const stem: Vec3 = [on[0] + (random() - 0.5) * 1.2, on[1] + (random() - 0.5) * 1.6, on[2] + (random() - 0.6) * 1.2];
      const a = random() * 2 * Math.PI;
      const dir = new Vector3(0.4 * Math.cos(a), Math.cos(a * 1.3), -0.5 + 0.9 * Math.sin(a)).normalize();
      const side = new Vector3().crossVectors(dir, new Vector3(1, 0, 0)).normalize();
      const length = leaf.length * (0.8 + 0.4 * random());
      const w = (leaf.width / 2) * (0.8 + 0.4 * random());
      const tip: Vec3 = [stem[0] + dir.x * length, stem[1] + dir.y * length, stem[2] + dir.z * length];
      const at = (s: number, sw: number): Vec3 => [stem[0] + dir.x * length * s + side.x * sw, stem[1] + dir.y * length * s + side.y * sw, stem[2] + dir.z * length * s + side.z * sw];
      const shade = 0.8 + 0.4 * random();
      const color: Vec3 = [green[0] * shade, green[1] * shade * (0.9 + 0.2 * random()), green[2] * shade];
      leafVertexStart.push(out.position.length / 3);
      leafSeeds.push(random());
      // 잎: 잎자루 → 한쪽 → 끝 → 다른 쪽 (삼각형 둘)
      out.quad(stem, at(0.45, w), tip, at(0.45, -w), color, { leaf: 1 });
    }
  }
  const geometry = out.geometry();
  const position = geometry.attributes.position.array as Float32Array;
  const rest = new Float32Array(position);
  const count = position.length / 3;
  const bend = new Float32Array(count);
  const flutter = new Float32Array(count);
  const leafSeed = new Float32Array(count);
  const start = limb[0];
  const reach = Math.hypot(limb[limb.length - 1][0] - start[0], limb[limb.length - 1][1] - start[1], limb[limb.length - 1][2] - start[2]);
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(rest[i * 3] - start[0], rest[i * 3 + 1] - start[1], rest[i * 3 + 2] - start[2]);
    bend[i] = Math.min(1, d / reach) ** 1.5;
  }
  // 잎 정점 순서 (quad = 삼각형 둘): 잎자루, 한쪽, 끝 / 잎자루, 끝, 다른 쪽
  const corners: number[] = [];
  leafVertexStart.forEach((v, n) => {
    corners.push(v, v + 1, v + 2, v + 5);
    for (let k = 0; k < 6; k++) leafSeed[v + k] = leafSeeds[n];
    flutter[v + 1] = flutter[v + 5] = 0.5;
    flutter[v + 2] = flutter[v + 4] = 1;
  });
  (geometry.attributes.position as BufferAttribute).setUsage(DynamicDrawUsage);
  return { geometry, rest, bend, flutter, leafSeed, leafCorners: new Uint32Array(corners), twigs: new Float32Array(segments), twigWidth: new Float32Array(widths) };
}

/** 나뭇가지가 바람에 흔들린 자리 (판 좌표, `rest`와 같은 꼴). 잎은 따로 조금 떤다 */
export function swayBranch(branch: BranchGeometry, seconds: number, amount: number, out: Float32Array): void {
  const { rest, bend, flutter, leafSeed } = branch;
  const wind = amount * (0.35 + 0.65 * gust(seconds));
  // 큰 가지: 창 쪽(+x)·아래로 천천히 휘었다 돌아온다
  const sx = wind * 0.35 * Math.sin(seconds * 0.8);
  const sy = wind * 0.25 * Math.sin(seconds * 0.53 + 1.1);
  const sz = wind * 0.2 * Math.sin(seconds * 1.1 + 0.4);
  for (let i = 0; i < bend.length; i++) {
    const b = bend[i];
    const f = flutter[i] * wind * 0.12 * Math.sin(seconds * (3 + 2 * leafSeed[i]) + leafSeed[i] * 40);
    out[i * 3] = rest[i * 3] + sx * b + f;
    out[i * 3 + 1] = rest[i * 3 + 1] + sy * b + f * 0.6;
    out[i * 3 + 2] = rest[i * 3 + 2] + sz * b + f;
  }
}

/** 지금 자리의 잎 네 점과 가지 마디를 잎 그늘 꼴로 (가지 마디는 큰 가지 흔들림만 따른다) */
export function leafShadowOf(branch: BranchGeometry, position: ArrayLike<number>, opacity: number): LeafShadow {
  const leaves = new Float32Array(branch.leafCorners.length * 3);
  branch.leafCorners.forEach((v, k) => {
    leaves[k * 3] = position[v * 3];
    leaves[k * 3 + 1] = position[v * 3 + 1];
    leaves[k * 3 + 2] = position[v * 3 + 2];
  });
  return { leaves, twigs: branch.twigs, twigWidth: branch.twigWidth, opacity };
}

/** 잎 그늘을 다시 그리는 가장 짧은 간격 (초). 커튼 그늘(`deskCurtain.ts`)과 같다 */
const LEAF_SHADOW_INTERVAL = 1 / 12;

export interface OutsideView {
  readonly group: Group;
  /** 바람·창 불빛을 시각(초)에 맞춘다. 부르지 않으면 멈춰 있다 */
  update(seconds: number): void;
}

/**
 * 창밖 풍경을 만든다. `sky`는 뒤 하늘 판 (안개 색을 읽는다): 그림, 판 크기, 판의 월드 행렬을 거꾸로 한 것(그릴 때마다 맞춘다).
 */
export function createOutsideView(sky: { texture: Texture; mesh: Mesh; width: number; height: number; brightness: number }): OutsideView {
  const group = new Group();
  group.name = 'outside';
  const skyInverse = new Matrix4();
  const uniforms = {
    uTime: { value: 0 },
    uWireSway: HOME_TUNING.uniform('outside', 'wireSway'),
    uSunDirection: { value: DUSK.sunDirection },
    uSunColor: { value: DUSK.sunColor },
    uAmbient: { value: DUSK.skyColor },
    uSunLight: HOME_TUNING.uniform('outside', 'sunLight'),
    uShade: HOME_TUNING.uniform('outside', 'shade'),
    uLeafGlow: HOME_TUNING.uniform('outside', 'leafGlow'),
    uWindowColor: HOME_TUNING.uniform('outside', 'windowColor'),
    uWindowLight: HOME_TUNING.uniform('outside', 'windowLight'),
    uLit: { value: TUNED.outside.windowsOn },
    uSky: { value: sky.texture },
    uSkyInverse: { value: skyInverse },
    uSkySize: { value: new Vector2(sky.width, sky.height) },
    uSkyBrightness: { value: sky.brightness },
    uHaze: HOME_TUNING.uniform('outside', 'haze'),
    uHazeStart: HOME_TUNING.uniform('outside', 'hazeStart'),
    uHazeDistance: HOME_TUNING.uniform('outside', 'hazeDistance'),
    uMetersPerUnit: { value: 0.09 },
  };
  const material = new ShaderMaterial({
    vertexShader: resolveShading(outsideVert),
    fragmentShader: resolveShading(outsideFrag),
    uniforms,
    side: DoubleSide,
  });
  const solid = new Mesh(outsideSolidGeometry(), material);
  solid.name = 'outside-town';
  // 하늘 판의 행렬은 방이 놓인 뒤에야 정해진다: 그리기 직전에 맞춘다
  solid.onBeforeRender = () => {
    skyInverse.copy(sky.mesh.matrixWorld).invert();
  };
  const branch = outsideBranchGeometry();
  const tree = new Mesh(branch.geometry, material);
  tree.name = 'outside-branch';
  tree.onBeforeRender = solid.onBeforeRender;
  // 흔들려도 잘리지 않게: 큰 가지 둘레를 넉넉히
  tree.frustumCulled = false;
  group.add(solid, tree);

  const position = branch.geometry.attributes.position as BufferAttribute;
  const positions = position.array as Float32Array;
  animateLeafShadow(leafShadowOf(branch, positions, TUNED.outside.leafShadow));
  let shadowAt = Number.NEGATIVE_INFINITY;
  return {
    group,
    update(seconds) {
      uniforms.uTime.value = seconds;
      // 켜진 창의 몫이 4분쯤에 한 번 천천히 늘었다 준다
      uniforms.uLit.value = TUNED.outside.windowsOn + 0.15 * Math.sin((2 * Math.PI * seconds) / 240);
      swayBranch(branch, seconds, TUNED.outside.sway, positions);
      position.needsUpdate = true;
      if (Math.abs(seconds - shadowAt) < LEAF_SHADOW_INTERVAL) return;
      shadowAt = seconds;
      animateLeafShadow(leafShadowOf(branch, positions, TUNED.outside.leafShadow));
    },
  };
}
