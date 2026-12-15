import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

/**
 * 해진 느낌 거칠기 그림 (공용 PBR의 `wear` 옵션, docs/lib/shading.md "해진 느낌"). 그림 파일 없이 코드로 그리는 이어 붙는(타일) RGBA 그림이고,
 * 채널마다 한 가지 쓴 흔적의 양(0 깨끗 ~ 1 가장 셈)을 담는다. 재질은 채널마다 무게(`PbrWear.weights`)를 줘서 거칠기에 더하거나 뺀다.
 *
 * - R `scratch` 긁힘: 가늘고 곧은 잔긁힘과 한쪽으로 몰린 닦은 자국, 짧게 휜 쓸림
 * - G `smudge` 손자국: 넓게 번진 기름 얼룩, 지문(동심 결), 물 마른 자국(고리)
 * - B `fiber` 올·섬유: 짧게 휜 보풀·섬유, 뭉친 보풀 알갱이, 고운 결
 * - A `worn` 닳음: 손이 자주 닿아 넓게 닳은 자리 (큰 얼룩)
 *
 * 모든 채널은 바탕이 거의 0이고 흔적만 올라온다 (무게를 줘도 평균 거칠기가 크게 옮겨 가지 않는다).
 */
export const WEAR_CHANNELS = ['scratch', 'smudge', 'fiber', 'worn'] as const;

/** 해진 느낌 그림의 기본 크기 (픽셀). 512²이면 밉맵까지 약 1.3MB다 */
export const WEAR_MAP_SIZE = 512;

/** 같은 씨앗이면 같은 수열 (mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 칸 `period`개로 한 바퀴 도는 값 노이즈 (0~1, 그림 가장자리에서 이어진다) */
function periodicNoise(period: number, rand: () => number): (u: number, v: number) => number {
  const lattice = Float32Array.from({ length: period * period }, () => rand());
  const at = (x: number, y: number) => lattice[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  return (u, v) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** 칸 수를 두 배씩 늘린 겹 노이즈 (0~1 둘레, 이어진다) */
function periodicFbm(basePeriod: number, octaves: number, rand: () => number): (u: number, v: number) => number {
  const layers = Array.from({ length: octaves }, (_, i) => periodicNoise(basePeriod << i, rand));
  let total = 0;
  for (let i = 0; i < octaves; i++) total += 0.5 ** i;
  return (u, v) => {
    let sum = 0;
    for (let i = 0; i < octaves; i++) sum += layers[i](u, v) * 0.5 ** i;
    return sum / total;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 채널 하나 (크기 size², 가장자리에서 감아 도는 붓) */
class Layer {
  readonly data: Float32Array;
  constructor(readonly size: number) {
    this.data = new Float32Array(size * size);
  }

  /** (x, y) 둘레 반지름 `radius` 픽셀의 둥근 붓 자국을 `amount`만큼 올린다 (겹치면 큰 쪽) */
  dab(x: number, y: number, radius: number, amount: number): void {
    const n = this.size;
    const reach = Math.ceil(radius + 1);
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const px = cx + dx;
        const py = cy + dy;
        const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
        // 가장자리 1픽셀을 부드럽게 (계단 없이)
        const cover = Math.min(Math.max(radius + 0.5 - d, 0), 1);
        if (cover <= 0) continue;
        const i = (((py % n) + n) % n) * n + (((px % n) + n) % n);
        const value = amount * cover;
        if (value > this.data[i]) this.data[i] = value;
      }
    }
  }

  /** 붓으로 선을 긋는다. `fade`가 참이면 양 끝으로 가늘고 옅어진다 (긁힘) */
  stroke(points: readonly (readonly [number, number])[], radius: number, amount: number, fade = true): void {
    for (let k = 1; k < points.length; k++) {
      const [x0, y0] = points[k - 1];
      const [x1, y1] = points[k];
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const along = (k - 1 + t) / Math.max(points.length - 1, 1);
        const taper = fade ? Math.sin(Math.PI * along) ** 0.6 : 1;
        this.dab(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius * (0.4 + 0.6 * taper), amount * taper);
      }
    }
  }
}

/** 곧거나 살짝 휜 선의 점들 (길이 `length` 픽셀, 방향 `angle`, 휨 `bend` 라디안/점) */
function curve(x: number, y: number, angle: number, length: number, bend: number, segments: number): [number, number][] {
  const points: [number, number][] = [[x, y]];
  let a = angle;
  const step = length / segments;
  for (let i = 0; i < segments; i++) {
    a += bend;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    points.push([x, y]);
  }
  return points;
}

function drawScratches(layer: Layer, rand: () => number): void {
  const n = layer.size;
  const s = n / 512;
  // 잔긁힘: 이리저리 난 가늘고 곧은 금
  for (let i = 0; i < 340; i++) {
    const length = (8 + rand() ** 2 * 140) * s;
    layer.stroke(curve(rand() * n, rand() * n, rand() * Math.PI * 2, length, (rand() - 0.5) * 0.02, 6), (0.35 + rand() * 0.5) * s, 0.35 + rand() * 0.65);
  }
  // 닦은 자국: 몇 군데에 비슷한 방향으로 몰린 고운 금 묶음
  for (let c = 0; c < 9; c++) {
    const cx = rand() * n;
    const cy = rand() * n;
    const angle = rand() * Math.PI;
    const spread = (30 + rand() * 60) * s;
    for (let i = 0; i < 40; i++) {
      const length = (20 + rand() * 90) * s;
      const a = angle + (rand() - 0.5) * 0.25;
      layer.stroke(curve(cx + (rand() - 0.5) * spread, cy + (rand() - 0.5) * spread, a, length, (rand() - 0.5) * 0.01, 5), 0.35 * s, 0.25 + rand() * 0.35);
    }
  }
  // 쓸림: 짧고 굵게 휜 자국
  for (let i = 0; i < 60; i++) {
    const length = (6 + rand() * 22) * s;
    layer.stroke(curve(rand() * n, rand() * n, rand() * Math.PI * 2, length, (rand() - 0.5) * 0.4, 6), (0.9 + rand() * 1.1) * s, 0.3 + rand() * 0.4);
  }
}

function drawSmudges(layer: Layer, rand: () => number): void {
  const n = layer.size;
  const s = n / 512;
  // 넓게 번진 기름 얼룩
  const blot = periodicFbm(4, 5, rand);
  const detail = periodicFbm(16, 2, rand);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      layer.data[y * n + x] = smoothstep(0.58, 0.78, blot(u, v)) * (0.45 + 0.35 * detail(u, v));
    }
  }
  // 지문: 타원 안의 동심 결 (손끝 크기 약 50px)
  for (let i = 0; i < 16; i++) {
    const cx = rand() * n;
    const cy = rand() * n;
    const rx = (16 + rand() * 10) * s;
    const ry = rx * (1.25 + rand() * 0.25);
    const turn = rand() * Math.PI;
    const ridge = (1.6 + rand() * 0.6) * s;
    const strength = 0.5 + rand() * 0.5;
    const wobble = rand() * 10;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const reach = Math.ceil(ry + 2);
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const lx = (dx * cos + dy * sin) / rx;
        const ly = (-dx * sin + dy * cos) / ry;
        const r = Math.hypot(lx, ly);
        if (r >= 1) continue;
        const dist = Math.hypot(lx * rx, ly * ry * 0.8) + Math.sin(Math.atan2(ly, lx) * 3 + wobble) * 1.2 * s;
        const lines = 0.5 + 0.5 * Math.cos((dist / ridge) * Math.PI * 2);
        const value = strength * smoothstep(1, 0.55, r) * (0.35 + 0.65 * lines);
        const i = ((((Math.floor(cy) + dy) % n) + n) % n) * n + ((((Math.floor(cx) + dx) % n) + n) % n);
        if (value > layer.data[i]) layer.data[i] = value;
      }
    }
  }
  // 물 마른 자국: 가장자리만 짙은 고리
  for (let i = 0; i < 10; i++) {
    const cx = rand() * n;
    const cy = rand() * n;
    const r = (6 + rand() * 18) * s;
    const points = curve(cx + r, cy, Math.PI / 2, Math.PI * 2 * r, (Math.PI * 2) / 24, 24);
    layer.stroke(points, 0.9 * s, 0.4 + rand() * 0.3, false);
  }
}

function drawFibers(layer: Layer, rand: () => number): void {
  const n = layer.size;
  const s = n / 512;
  // 고운 결: 옅은 바탕 노이즈 (종이·천의 섬유 밀도 차)
  const grain = periodicNoise(128, rand);
  const cloud = periodicFbm(8, 3, rand);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      layer.data[y * n + x] = 0.12 * grain(u, v) * (0.5 + cloud(u, v));
    }
  }
  // 보풀·섬유: 짧게 휜 가는 올
  for (let i = 0; i < 2600; i++) {
    const length = (3 + rand() * 14) * s;
    layer.stroke(curve(rand() * n, rand() * n, rand() * Math.PI * 2, length, (rand() - 0.5) * 0.5, 4), 0.35 * s, 0.25 + rand() * 0.45);
  }
  // 뭉친 보풀 알갱이: 넓은 자리(닳은 곳)에 더 몰린다
  for (let i = 0; i < 420; i++) {
    const x = rand() * n;
    const y = rand() * n;
    if (cloud(x / n, y / n) < 0.45 && rand() < 0.7) continue;
    layer.dab(x, y, (0.8 + rand() * 1.6) * s, 0.55 + rand() * 0.45);
  }
}

function drawWorn(layer: Layer, rand: () => number): void {
  const n = layer.size;
  const patch = periodicFbm(3, 4, rand);
  const edge = periodicFbm(12, 2, rand);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      // 큰 얼룩의 가장자리를 고운 노이즈로 흩뜨려 닳은 경계가 매끈한 원이 아니게 한다
      layer.data[y * n + x] = smoothstep(0.48, 0.76, patch(u, v) + (edge(u, v) - 0.5) * 0.1);
    }
  }
}

/**
 * 해진 느낌 그림의 바이트 (RGBA, 크기 size², 선형 값). DOM·GPU 없이 그린다.
 * 같은 `seed`면 같은 그림이다. 가장자리가 이어져 타일로 깔아도 이음매가 없다.
 */
export function drawWearMap(size = WEAR_MAP_SIZE, seed = 20261213): Uint8Array {
  const rand = random(seed);
  const layers = [new Layer(size), new Layer(size), new Layer(size), new Layer(size)];
  drawScratches(layers[0], rand);
  drawSmudges(layers[1], rand);
  drawFibers(layers[2], rand);
  drawWorn(layers[3], rand);
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    for (let c = 0; c < 4; c++) bytes[i * 4 + c] = Math.round(Math.min(Math.max(layers[c].data[i], 0), 1) * 255);
  }
  return bytes;
}

/** 해진 느낌 그림 텍스처 (선형, 반복, 밉맵). 여러 재질이 한 장을 함께 쓴다 */
/** `draw`로 픽셀을 바꿔 끼울 수 있다 (콘텐츠가 저장본을 쓰게: docs/lib/resourceCache.md) */
export function createWearTexture(size = WEAR_MAP_SIZE, seed?: number, draw: (size: number, seed?: number) => Uint8Array = drawWearMap): DataTexture {
  const texture = new DataTexture(draw(size, seed), size, size, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = NoColorSpace;
  texture.name = 'wear';
  texture.needsUpdate = true;
  return texture;
}
