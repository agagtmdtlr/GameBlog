import { Vector2, Vector3, Vector4 } from 'three';
import {
  abs,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cos,
  cross,
  dot,
  Fn,
  float,
  floor,
  If,
  instanceIndex,
  int,
  ivec2,
  min,
  mix,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  uint,
  uniform,
  uvec2,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { DoubleSide, MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { desaturate, PI, toonDiffuse } from './toon';
import type { MeadowFrame } from './frame';
import type { MeadowTerrain } from './terrain';

type V2 = Node<'vec2'>;

/** 잎이 휘는 가장 큰 각 (라디안) */
const MAX_BEND = 1.35;
/** 얼룩 풀빛: 노란 풀, 푸른 풀 */
const DRY_TINT = vec3(1.2, 1.05, 0.7);
const COOL_TINT = vec3(0.8, 1.0, 1.05);
/** 꽃 색: 흰색, 노랑, 분홍 (선형 RGB) */
const FLOWER_WHITE = vec3(0.95, 0.93, 0.88);
const FLOWER_YELLOW = vec3(1.0, 0.75, 0.08);
const FLOWER_PINK = vec3(0.95, 0.38, 0.62);

/** 한 격자의 고정 값 (`GRASS_RINGS`의 한 줄) */
export interface GrassRing {
  readonly spacing: number;
  readonly size: number;
  readonly band: readonly [number, number, number, number];
  readonly widthScale: number;
}

/** 격자 재질이 읽는 값 (uniform 노드). 층이 프레임마다 채운다. */
export function createGrassUniforms() {
  return {
    /** 카메라가 보는 수평 방향 (x, z 단위 벡터) */
    cameraForward: uniform(new Vector2(0, -1)),
    /** 격자 가운데 칸 (월드 칸 번호, 정수 값) */
    gridCenter: uniform(new Vector2()),
    /** 잎 키: x~y가 보통 잎, z~w가 길게 자란 잎 */
    height: uniform(new Vector4()),
    tallChance: uniform(0),
    width: uniform(new Vector2()),
    /** 몸이 잎을 눕히는 수평 거리 (몸 반지름의 배수) */
    pushReach: uniform(0),
    saturation: uniform(0),
    rootColor: uniform(new Vector3()),
    tipColor: uniform(new Vector3()),
    fadeColor: uniform(new Vector3()),
    /** 카메라 수평 거리: 이 사이에서 잎이 땅 색으로 녹아들고 키가 준다 */
    colorFade: uniform(new Vector2()),
    time: uniform(0),
    windDir: uniform(new Vector2(1, 0)),
    windStrength: uniform(0),
    gustTravel: uniform(0),
    /** 잔디를 밀어내는 몸: xyz 가운데, w 반지름 */
    pusher: uniform(new Vector4()),
  };
}
export type GrassUniforms = ReturnType<typeof createGrassUniforms>;

// v ^ (v >> 16) (WGSL은 벡터를 벡터 칸 수만큼 밀어야 한다)
const SHIFT16 = uvec2(uint(16), uint(16));
const xorShift16 = (v: Node<'uvec2'>) => {
  const bits = v as unknown as Node<'uint'>;
  return bits.bitXor(bits.shiftRight(SHIFT16 as unknown as Node<'uint'>)) as unknown as Node<'uvec2'>;
};

// 정수 두 개에서 고르게 섞인 정수 두 개 (pcg2d)
const pcg2d = Fn(([v0]: [Node<'uvec2'>]) => {
  const v = v0.mul(uint(1664525)).add(uint(1013904223)).toVar();
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(xorShift16(v));
  v.x.addAssign(v.y.mul(uint(1664525)));
  v.y.addAssign(v.x.mul(uint(1664525)));
  v.assign(xorShift16(v));
  return v;
});

const random2 = (cell: Node<'ivec2'>, salt: number): V2 =>
  vec2(pcg2d(uvec2(cell).add(uvec2(uint(salt * 7919), uint(salt * 104729))))).mul(1 / 4294967296);

/**
 * 잔디 한 격자 (GLSL `grass.vert`·`grass.frag`의 TSL판). 잔디는 버퍼에 담지 않는다. 카메라 앞쪽에 둔 N × N 격자의 칸마다 잎 하나를
 * 인스턴스로 그리고, 칸의 월드 좌표에서 해시로 자리·키·방향을 뽑으므로 카메라가 움직여도 잎은 제자리에 있다.
 * 잎(`position`: x는 폭 방향 -0.5~0.5, y는 밑동 0~끝 1)은 바람과 몸 쪽으로 곡률이 일정한 호를 그리며 휜다.
 * 밑동은 짙고 끝은 옅은 풀빛이고, 넓게 퍼진 얼룩으로 노란빛·푸른빛 풀이 섞인다. 툰 음영이고, 돌풍이 지나는 잎은 밝게 빛난다.
 */
export function createGrassMaterial(ring: GrassRing, frame: MeadowFrame, terrain: MeadowTerrain, u: GrassUniforms): MeshBasicNodeMaterial {
  const vWorldPos = varyingProperty('vec3', 'vGrassWorld');
  const vNormal = varyingProperty('vec3', 'vGrassNormal');
  const vUp = varyingProperty('vec3', 'vGrassUp');
  const vT = varyingProperty('float', 'vGrassT');
  const vSeed = varyingProperty('float', 'vGrassSeed');
  const vGust = varyingProperty('float', 'vGrassGust');
  const vPressed = varyingProperty('float', 'vGrassPressed');
  const vFlower = varyingProperty('float', 'vGrassFlower');
  const material = new MeshBasicNodeMaterial();
  material.side = DoubleSide;

  material.vertexNode = Fn(() => {
    const index = int(instanceIndex);
    const i = index.mod(ring.size);
    const j = index.div(ring.size);
    const cell = ivec2(u.gridCenter).add(ivec2(i, j)).sub(int(ring.size / 2)).toVar();
    const r0 = random2(cell, 1).toVar();
    const r1 = random2(cell, 2).toVar();
    const r2 = random2(cell, 3).toVar();
    const xz = vec2(cell).add(r0).mul(ring.spacing).toVar();

    // 카메라 뒤는 보이지 않고, 격자 몫 밖의 칸은 그리지 않는다.
    const fromCamera = xz.sub(frame.cameraPos.xz).toVar();
    const behind = dot(fromCamera, u.cameraForward).lessThan(-3);
    const dist = fromCamera.length().toVar();
    const [b0, b1, b2, b3] = ring.band;
    const share = smoothstep(b0, b1, dist).mul(smoothstep(b2, b3, dist).oneMinus());
    const hidden = behind.or(r1.x.greaterThanEqual(share));

    const seed = r1.y;
    const yaw = r2.x.mul(2 * Math.PI);
    // 대부분 보통 키이고 몇몇은 길게 자라 덤불 위로 솟는다.
    const normalHeight = mix(u.height.x, u.height.y, r1.y);
    const tallHeight = mix(u.height.z, u.height.w, r1.y);
    const height = select(r2.y.lessThan(u.tallChance), tallHeight, normalHeight)
      // 잎 색이 땅 색으로 녹아드는 먼 곳에서는 키도 줄어 땅으로 사라진다. 격자끼리 맞물리는 곳에서는 줄지 않는다.
      .mul(smoothstep(u.colorFade.x, u.colorFade.y.add(10), dist).mul(0.7).oneMinus());
    const width = mix(u.width.x, u.width.y, r0.x).mul(ring.widthScale);

    const root = terrain.point(xz, float(-0.06)).toVar();
    const up = normalize(vec3(root.x, root.y.add(terrain.curvature), root.z)).toVar();

    const helper = select(abs(up.y).lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0));
    const e1 = normalize(cross(helper, up));
    const e2 = cross(up, e1);
    const side = e1.mul(cos(yaw)).add(e2.mul(sin(yaw))).toVar();
    const facing = cross(side, up);

    // 바람 방향 (접평면에 맞춘다)
    const wind3 = vec3(u.windDir.x, 0, u.windDir.y);
    const windDir = normalize(wind3.sub(up.mul(dot(wind3, up))));

    // 돌풍 띠: 바람 방향으로 나아가는 물결 두 겹. 옆으로도 조금 굽어 띠가 곧은 줄로 보이지 않는다.
    const perp = vec2(u.windDir.y.negate(), u.windDir.x);
    const along = dot(xz, u.windDir).sub(u.gustTravel);
    const across = dot(xz, perp);
    const wave = sin(along.mul(0.11).add(sin(across.mul(0.045).add(u.gustTravel.mul(0.02))).mul(1.6)))
      .add(sin(along.mul(0.23).add(across.mul(0.07)).add(seed.mul(0.8))).mul(0.5));
    const gust = smoothstep(0.1, 1.3, wave).mul(u.windStrength).toVar();

    // 센 바람일수록 깊게 눕고, 잎마다 다른 빠르기로 떤다.
    const sway = sin(u.time.mul(seed.mul(1.6).add(2.3)).add(seed.mul(40)).add(dot(xz, vec2(0.9, 0.75)).mul(1.4)));
    const lean = u.windStrength.mul(0.38).add(gust.mul(0.85)).add(sway.mul(u.windStrength.mul(0.2).add(0.06).add(gust.mul(0.25))));
    const bend = windDir.mul(lean).add(facing.mul(seed.sub(0.5)).mul(0.5)).toVar();

    // 몸이 지나가면 잎이 바깥으로 눕는다.
    const pressed = float(0).toVar();
    If(u.pusher.w.greaterThan(0), () => {
      const d = root.sub(u.pusher.xyz);
      const vertical = dot(d, up);
      const flat = d.sub(up.mul(vertical));
      const r = flat.length();
      const s = smoothstep(u.pusher.w.mul(0.35), u.pusher.w.mul(u.pushReach), r).oneMinus()
        .mul(smoothstep(u.pusher.w.mul(1.2), u.pusher.w.mul(2.2), abs(vertical)).oneMinus());
      If(s.greaterThan(0), () => {
        bend.addAssign(select(r.greaterThan(1e-3), flat.div(r), side).mul(s).mul(1.6));
        pressed.assign(s);
      });
    });

    const m = min(bend.length(), MAX_BEND).toVar();
    const bendDir = select(bend.length().greaterThan(1e-4), normalize(bend), facing);

    // 곡률이 일정한 호: 밑동에서 t만큼 간 자리 = h × (위 × sin(mt)/m + 휜 쪽 × (1 - cos(mt))/m)
    const t = positionGeometry.y;
    const mt = m.mul(t);
    const rise = select(m.greaterThan(1e-3), sin(mt).div(m), t);
    const outward = select(m.greaterThan(1e-3), cos(mt).oneMinus().div(m), float(0));
    const spine = root.add(up.mul(rise).add(bendDir.mul(outward)).mul(height));
    const taper = width.mul(t.mul(t).mul(0.85).oneMinus());
    const worldPos = spine.add(side.mul(positionGeometry.x).mul(taper));

    const tangent = up.mul(cos(mt)).add(bendDir.mul(sin(mt)));
    vNormal.assign(normalize(cross(side, tangent)));
    vUp.assign(up);
    vWorldPos.assign(worldPos);
    vT.assign(t);
    vSeed.assign(seed);
    vGust.assign(gust);
    vPressed.assign(pressed);
    // 드물게 끝에 작은 꽃이 핀다.
    const r3 = random2(cell, 4);
    vFlower.assign(select(r3.x.lessThan(0.012), floor(r3.y.mul(3)).add(1), float(0)));
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(worldPos, 1)));
    return select(hidden, vec4(2, 2, 2, 1), clip);
  })();

  material.fragmentNode = Fn(() => {
    const p = vWorldPos.xz;
    // 수십 단위 크기로 퍼진 얼룩
    const patchA = sin(p.x.mul(0.07).add(0.4)).mul(sin(p.y.mul(0.06).sub(1.2))).add(sin(p.x.add(p.y).mul(0.13)).mul(0.5));
    const patchB = sin(p.x.mul(0.045).sub(p.y.mul(0.08)).add(2));

    // 키 큰 풀숲에서는 잎 윗부분이 화면을 많이 덮으므로, 잎 중간까지 짙은 풀빛이 남고 끝에서 옅어진다.
    const green = mix(u.rootColor, u.tipColor, pow(smoothstep(0, 1, vT), 1.7)).toVar();
    green.mulAssign(vSeed.mul(0.36).add(0.82));
    green.mulAssign(mix(vec3(1), DRY_TINT, smoothstep(0.4, 1.3, patchA).mul(0.7)));
    green.mulAssign(mix(vec3(1), COOL_TINT, smoothstep(0.3, 1.0, patchB).mul(0.6)));
    const flower = select(vFlower.lessThan(1.5), FLOWER_WHITE, select(vFlower.lessThan(2.5), FLOWER_YELLOW, FLOWER_PINK));
    const bloom = smoothstep(0.82, 0.9, vT).mul(vFlower.greaterThan(0.5).select(1, 0));
    const albedo = mix(green, flower, bloom).toVar();
    // 밑동 쪽 그늘(잎끼리 가리는 것)과 밟힌 잎의 그늘
    albedo.mulAssign(mix(0.4, 1.0, smoothstep(0, 0.7, vT)));
    albedo.mulAssign(vPressed.mul(0.3).oneMinus());

    // 잎은 얇으므로 면 법선과 위쪽을 섞어 둥근 덤불처럼 빛을 받게 한다.
    const V = normalize(frame.cameraPos.sub(vWorldPos));
    const faced = select(dot(normalize(vNormal), V).lessThan(0), normalize(vNormal).negate(), normalize(vNormal));
    const N = normalize(mix(vUp, faced, 0.35));
    const L = frame.lightDir;

    const NoL = dot(N, L).max(0);
    const color = albedo.div(PI).mul(frame.lightColor).mul(toonDiffuse(NoL)).toVar();
    color.addAssign(albedo.mul(mix(frame.groundColor, frame.skyColor, 0.6)));

    // 역광: 해를 마주 보면 잎 끝이 비쳐 빛난다.
    const back = pow(dot(V.negate(), L).max(0), 4).mul(smoothstep(0.4, 1.0, vT));
    color.addAssign(u.tipColor.mul(frame.lightColor).mul(back).mul(0.1));

    // 돌풍이 지나는 잎은 뒤집혀 옅은 면이 햇빛에 반짝인다. 끝으로 갈수록 세다.
    const sheen = vGust.mul(smoothstep(0.3, 1.0, vT));
    color.addAssign(mix(u.tipColor, frame.skyColor, 0.5).mul(sheen).mul(0.3));

    // 흐린 날의 회색 빛을 받아 채도가 낮아진다.
    const gray = desaturate(color, u.saturation);

    // 멀리서는 땅 색으로 녹아들어 잔디가 끝나는 경계가 보이지 않는다.
    const far = smoothstep(u.colorFade.x, u.colorFade.y, vWorldPos.xz.sub(frame.cameraPos.xz).length());
    return frame.finish(mix(gray, u.fadeColor, far), frame.cameraPos.sub(vWorldPos).length());
  })();
  return material;
}

