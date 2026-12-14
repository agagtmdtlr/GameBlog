import { Group, Mesh, SphereGeometry } from 'three';
import { DESK, finish, paintCanvas, smooth, textureOf, tileNoise, type Rgb } from './studentDesk';

/**
 * 의자 자리의 농구공 (2026-12-14 사용자 요청: "의자 자리에 농구공을 놓아줘"). 노을빛에 어울리게 조금 바랜 주황 가죽에 검은 이음매,
 * 오돌토돌한 돌기. 상표·글자 없음, 리소스 없음.
 *
 * 그리기를 줄이려고 메시 하나(구), 재질 하나, 그림 한 장이다 (그리기 호출 하나, 그림자 깊이 그림에도 하나). 움직이지 않아 묶음에 든다.
 * 이음매는 실제 공처럼 서로 수직인 큰 원 둘과 양쪽 반구의 휜 이음매 둘이고, 구 위 방향으로 그려(`seamDistance`) 극에서 찌그러지지 않는다.
 *
 * 단위: 월드 1 = 9cm. 자리: 그룹 원점은 공이 닿는 바닥 점, x 오른쪽, y 앞, z 위.
 */
export const BASKETBALL = {
  /** 반지름 (지름 약 24cm, 7호 공) */
  radius: 1.35,
  /** 구 나눔 (가로·세로) */
  segments: [48, 32] as const,
  /** sRGB: 가죽 바탕(바랜 주황), 이음매(검정에 가까운 갈색) */
  leather: [196, 98, 44] as Rgb,
  seam: [34, 24, 20] as Rgb,
  /** 이음매 반폭 (단위 구 위 거리, 약 3mm), 가장자리 흐림 */
  seamHalfWidth: 0.024,
  seamSoft: 0.012,
  /** 휜 이음매: 축(x)에서 잰 기준 거리와 휘는 정도 */
  curve: { base: 0.68, bend: 0.24 },
  /** 거칠기, 돌기 요철 세기 */
  roughness: 0.72,
  bump: 0.6,
  /** 그림 한 변 (px) */
  pixels: 512,
} as const;

/** 단위 방향 `d`에서 가장 가까운 이음매까지의 거리 (단위 구 위 대략값). 큰 원 둘(x = 0, y = 0)과 x축 둘레의 휜 이음매 둘 */
export function seamDistance(x: number, y: number, z: number): number {
  const { base, bend } = BASKETBALL.curve;
  const curved = Math.abs(Math.abs(x) - (base + bend * (z * z - y * y)));
  return Math.min(Math.abs(x), Math.abs(y), curved);
}

/**
 * 그림 한 칸의 색. 그림은 `SphereGeometry`의 uv 그대로다: 가로 `u`가 경도, 세로 `v`(그림 위가 0)가 극(+y)에서 잰 위도.
 * 반환은 sRGB 0~255.
 */
export function basketballPixel(u: number, v: number, noise = basketballNoise()): Rgb {
  const phi = u * Math.PI * 2;
  const theta = v * Math.PI;
  const s = Math.sin(theta);
  const x = -Math.cos(phi) * s;
  const y = Math.cos(theta);
  const z = Math.sin(phi) * s;
  const { seamHalfWidth: w, seamSoft: soft, leather, seam } = BASKETBALL;
  const line = 1 - smooth(w, w + soft, seamDistance(x, y, z));
  // 가죽: 큰 얼룩(손때·바램)과 오돌토돌한 돌기(밝은 꼭대기, 어두운 틈)
  const grime = (noise.big(u * 8, v * 4) - 0.5) * 0.16;
  const f = noise.fine(u * 220, v * 110);
  const pebble = smooth(0.55, 0.85, f) * 0.1 - smooth(0.0, 0.25, 0.25 - f) * 0.14;
  const k = 1 + grime + pebble;
  return [0, 1, 2].map((c) => Math.min(255, leather[c] * k * (1 - line) + seam[c] * line)) as unknown as Rgb;
}

function basketballNoise() {
  return { big: tileNoise(211, 8, 4), fine: tileNoise(223, 220, 110) };
}

export interface DeskBasketball {
  readonly group: Group;
}

/** 농구공 하나. 자리는 부르는 쪽이 정한다 (방 바닥 위, `deskObjects.ts`) */
export function createDeskBasketball(): DeskBasketball {
  const { radius, segments, roughness, bump, pixels } = BASKETBALL;
  const noise = basketballNoise();
  const material = finish({
    map: textureOf(paintCanvas(pixels, (u, v) => basketballPixel(u, v, noise))),
    roughness,
    bump,
    wear: 'rubber',
    // 바닥 가까이는 창빛 밖이라 의자처럼 책상 몸통과 같은 배율로 방 빛을 받는다
    boost: DESK.bodyBoost,
    fill: DESK.fillBoost,
  });
  // 구의 극(y)을 비스듬히 눕혀 이음매가 반듯한 십자로 보이지 않게 한 뒤, 바닥에 닿게 반지름만큼 올린다
  const geometry = new SphereGeometry(radius, segments[0], segments[1]);
  geometry.rotateX(Math.PI / 2 - 0.35);
  geometry.rotateZ(0.6);
  geometry.translate(0, 0, radius);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'basketball';
  mesh.castShadow = true;
  const group = new Group();
  group.name = 'basketball';
  group.add(mesh);
  return { group };
}
