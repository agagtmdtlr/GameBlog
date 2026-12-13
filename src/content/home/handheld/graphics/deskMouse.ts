import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Group, Mesh, TubeGeometry, Vector3, type ShaderMaterial } from 'three';
import { createPbrMaterial, SURFACE_KINDS } from '../../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { SUN_SHADOW } from './sunShadow';
import { wearFor } from './wear';

/**
 * 옛 키보드 오른쪽 곁에 놓인 80년대 볼 마우스 (2026-12-10 사용자 요청: 코드로 모델링, 볼 마우스, 키보드 곁, 클릭하면 버튼 눌림).
 * 키보드와 같은 누렇게 바랜 베이지 플라스틱이고, 버튼 둘(가운데 홈), 휠은 없다. 특정 회사의 모양·상표는 따르지 않는다.
 * 손바닥 쪽이 조금 높은 비누 모양 몸체에 버튼 자리를 얕게 파 두고, 그 위에 같은 곡면을 따르는 버튼 판 둘을 얹었다.
 * 선은 버튼 쪽 끝에서 나와 책상 뒤로 꼬불꼬불 간다.
 *
 * 단위: 월드 1 = 9cm (게임기 몸체 너비). 원점은 마우스 바닥 가운데, x는 오른쪽, y는 버튼 쪽(사용자에게서 멀어지는 쪽), z는 위다.
 * 자리는 배치 파일 `layout.json`의 `mouse` (`deskObjects.ts`가 놓는다).
 */
export const MOUSE = {
  /** 반너비·반길이 (가로 6.4cm, 세로 11cm) */
  halfWidth: 0.36,
  halfLength: 0.61,
  /** 바닥 윤곽(위에서 본 모양)의 둥글기: 2면 타원, 클수록 네모 */
  outline: 3.2,
  /** 옆 벽 높이: 몸체 옆면이 곧게 선 높이. 그 위는 둥글게 휘어 윗면으로 간다 */
  wall: 0.13,
  /** 윗면 높이: 가장 낮은 곳, 가장 높은 곳(손바닥 쪽 봉우리). 봉우리 자리(y)와 폭 */
  top: { low: 0.19, high: 0.37, peak: -0.12, spread: 0.58 },
  /** 윗면 가장자리 둥글기: 클수록 윗면이 판판하고 모서리가 좁다 */
  crown: 3,
  /** 바닥 판: 두께, 안으로 들인 폭 */
  base: { height: 0.022, inset: 0.03 },
  /**
   * 버튼: 앞(버튼 쪽) 끝에서 `start`(y)까지, 가운데 홈 반너비 `gap`, 가장자리 테두리를 남기는 바닥 윤곽 몫 `rim`.
   * 몸체의 버튼 자리는 `recess`만큼 얕게 파여 있고, 버튼은 곡면 위로 `lift`만큼 떠 있으며 `skirt`만큼 내려오는 옆면이 있다.
   */
  buttons: { start: 0.1, gap: 0.014, rim: 0.86, recess: 0.045, lift: 0.006, skirt: 0.035 },
  /**
   * 누르기 (키보드의 `press`와 같은 꼴): 버튼은 뒤끝(`buttons.start`)을 축으로 앞 끝이 `travel`(약 2.7mm, 멀리서도 보이게 과장)만큼 내려간다.
   * 뒤끝은 제자리라 몸체의 파인 경계가 드러나지 않는다. 내려갈 때·올라올 때 빠르기(1/초)
   */
  press: { travel: 0.03, downSpeed: 45, upSpeed: 22 },
  /** sRGB 색: 몸체, 버튼, 바닥 판, 선 (몸체는 키보드 케이스와 같다) */
  colors: { body: 0xe3d7bb, button: 0xd9ccad, base: 0x4a443b, cable: 0x3a352f },
  roughness: 0.55,
  /** 방 빛(환경 맵)을 더 받는 배율 (키보드의 `roomBoost`와 같은 꾀: 노을 그늘에 묻히지 않게) */
  roomBoost: 1.9,
} as const;

/** 바닥 윤곽 위 각 `angle`의 점 (반너비·반길이 둥근 네모, 시계 반대 방향) */
function outlinePoint(angle: number): [number, number] {
  const e = 2 / MOUSE.outline;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [MOUSE.halfWidth * Math.sign(c) * Math.abs(c) ** e, MOUSE.halfLength * Math.sign(s) * Math.abs(s) ** e];
}

/** 점 (x, y)가 바닥 윤곽 안 어디쯤인지: 가운데 0, 윤곽 위 1 */
export function outlineRadius(x: number, y: number): number {
  const n = MOUSE.outline;
  return (Math.abs(x / MOUSE.halfWidth) ** n + Math.abs(y / MOUSE.halfLength) ** n) ** (1 / n);
}

/** 가운데 줄(x = 0)의 윗면 높이: 손바닥 쪽 봉우리에서 양 끝으로 낮아진다 */
function crestHeight(y: number): number {
  const { low, high, peak, spread } = MOUSE.top;
  return low + (high - low) * Math.exp(-(((y - peak) / spread) ** 2));
}

/** 버튼 자리 안인지 (가운데 홈과 테두리를 뺀 앞쪽) 정도: 1이면 다 파인 곳, 0이면 몸체 그대로 */
function buttonArea(x: number, y: number): number {
  const { start, rim } = MOUSE.buttons;
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // 뒤쪽은 버튼 판 밑에서만 파서 판의 옆면(skirt)이 파인 경계를 가린다 (버튼은 뒤끝을 축으로 돌아 뒤끝이 내려가지 않는다).
  // 둘레는 판 끝 바깥까지 파서, 끝까지 눌러 가장 많이 내려간 앞 끝도 몸체에 묻히지 않는다 (판 둘레를 도는 얕은 홈이 된다)
  return smooth(start + 0.005, start + 0.035, y) * (1 - smooth(rim + 0.005, rim + 0.05, outlineRadius(x, y)));
}

/** 몸체 윗면 높이 (윤곽 안). `carve`면 버튼 자리를 판 높이 */
export function surfaceHeight(x: number, y: number, carve = false): number {
  const d = Math.min(1, outlineRadius(x, y));
  const crown = (1 - d ** MOUSE.crown) ** (1 / MOUSE.crown);
  const z = MOUSE.wall + (crestHeight(y) - MOUSE.wall) * crown;
  return carve ? z - MOUSE.buttons.recess * buttonArea(x, y) : z;
}

/**
 * 몸체: 바닥 윤곽을 따라 각(`segments`)마다, 옆 벽 아래 → 벽 위 → 윗면 둥근 모서리 → 꼭대기 가운데로 가는 고리들로 짠다.
 * 버튼 자리는 얕게 판다. 밑면은 바닥 판이 덮는다.
 */
function bodyGeometry(segments = 128, rings = 44): BufferGeometry {
  const { wall, base, crown } = MOUSE;
  const positions: number[] = [];
  // 고리마다 [윤곽 몫 s, 고정 높이(없으면 윗면)]: 바닥에서 조금 안으로 둥글린 띠, 곧은 벽, 윗면
  const profile: [number, number | null][] = [
    [0.965, base.height],
    [0.99, base.height + 0.012],
    [1, base.height + 0.035],
    [1, wall],
  ];
  for (let k = 1; k <= rings; k++) {
    // 윗면: 윤곽 몫 s = cos(a)^(2/crown)이면 높이 몫이 sin(a)^(2/crown)이라 둥근 모서리에 고리가 몰린다.
    // 그것만으로는 가운데가 성겨 버튼 자리 파기가 버튼 밖으로 번지므로 고른 간격과 반씩 섞는다
    const t = k / rings;
    const a = t * (Math.PI / 2);
    profile.push([0.5 * Math.cos(a) ** (2 / crown) + 0.5 * (1 - t), null]);
  }
  for (let j = 0; j < segments; j++) {
    const [ox, oy] = outlinePoint((j / segments) * Math.PI * 2);
    for (const [s, fixed] of profile) {
      const x = ox * s;
      const y = oy * s;
      positions.push(x, y, fixed ?? surfaceHeight(x, y, true));
    }
  }
  const per = profile.length;
  const index: number[] = [];
  for (let j = 0; j < segments; j++) {
    const a = j * per;
    const b = ((j + 1) % segments) * per;
    for (let k = 0; k < per - 1; k++) index.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 바닥 판: 윤곽을 `inset`만큼 들인 납작한 판 (책상에 닿는 짙은 밑창) */
function baseGeometry(segments = 64): BufferGeometry {
  const { height, inset } = MOUSE.base;
  const positions: number[] = [];
  const index: number[] = [];
  const shrink = 1 - inset / MOUSE.halfWidth;
  positions.push(0, 0, height);
  for (let j = 0; j < segments; j++) {
    const [x, y] = outlinePoint((j / segments) * Math.PI * 2);
    positions.push(x * shrink, y * shrink, height, x * shrink, y * shrink, 0);
  }
  for (let j = 0; j < segments; j++) {
    const a = 1 + j * 2;
    const b = 1 + ((j + 1) % segments) * 2;
    index.push(0, a, b, a, a + 1, b + 1, a, b + 1, b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 버튼 판 하나 (`side` −1 왼쪽, 1 오른쪽): 가운데 홈에서 테두리까지, `start`에서 앞 끝까지의 격자를 몸체 곡면 위 `lift`에 얹는다.
 * 테두리 밖으로 나가는 격자 점은 윤곽 몫 `rim` 위로 당겨 판 끝이 윤곽을 따라 휜다. 둘레에서 `skirt`만큼 내려오는 옆면을 단다.
 */
export function buttonGeometry(side: -1 | 1, columns = 14, rows = 18): BufferGeometry {
  const { start, gap, rim, lift, skirt } = MOUSE.buttons;
  const grid: [number, number, number][] = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= columns; c++) {
      let x = side * (gap + (MOUSE.halfWidth - gap) * (c / columns));
      let y = start + (MOUSE.halfLength - start) * (r / rows);
      const d = outlineRadius(x, y);
      if (d > rim) {
        // 같은 방향으로 윤곽 몫 rim까지 당긴다
        x *= rim / d;
        y *= rim / d;
      }
      grid.push([x, y, surfaceHeight(x, y) + lift]);
    }
  }
  const at = (r: number, c: number) => r * (columns + 1) + c;
  const positions: number[] = grid.flat();
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => {
    // 오른쪽 판은 x가 바깥으로 갈수록 커지고 왼쪽은 작아진다: 윗면이 위를 보게 감는 방향을 맞춘다
    if (side > 0) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) quad(at(r, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c));
  // 둘레를 한 바퀴 (판 윗면을 위에서 볼 때 오른쪽 판 기준 시계 반대 방향)
  const ring: number[] = [];
  for (let c = 0; c <= columns; c++) ring.push(at(0, c));
  for (let r = 1; r <= rows; r++) ring.push(at(r, columns));
  for (let c = columns - 1; c >= 0; c--) ring.push(at(rows, c));
  for (let r = rows - 1; r >= 1; r--) ring.push(at(r, 0));
  // 옆면: 둘레 점마다 그 아래 점을 더한다. 옆면은 윗면과 꼭짓점을 나누지 않아 모서리가 또렷하다
  const top0 = positions.length / 3;
  for (const i of ring) positions.push(grid[i][0], grid[i][1], grid[i][2]);
  const bottom0 = positions.length / 3;
  for (const i of ring) positions.push(grid[i][0], grid[i][1], grid[i][2] - skirt);
  for (let k = 0; k < ring.length; k++) {
    const n = (k + 1) % ring.length;
    quad(bottom0 + k, bottom0 + n, top0 + n, top0 + k);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 공유 방 빛 세기에 `roomBoost`를 곱한 값 (맵을 나중에 넣어도 따라간다) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * MOUSE.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(color: number, roughness: number = MOUSE.roughness, surface?: number): ShaderMaterial {
  const c = new Color(color);
  return createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface,
    wear: wearFor(surface),
    metersPerUnit: 0.09,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

/** 책상 위 볼 마우스와 누를 수 있는 버튼 둘 */
export interface DeskMouse {
  readonly group: Group;
  /** 누를 수 있는 버튼 메시 (레이캐스트 대상) */
  readonly buttons: readonly Mesh[];
  /** 버튼을 누르고 있는지 정한다. 움직임은 `update`가 따라간다 */
  hold(button: Mesh, held: boolean): void;
  /** 버튼 움직임을 한 프레임 나아간다. 아직 움직이는 중이면 true */
  update(dt: number): boolean;
  /** 재질 슬롯: 몸체와 버튼이 함께 쓴다 */
  readonly slots: DeskSlots;
}

/** 책상 위 볼 마우스. 바닥 판 위(눕힌 판 좌표, z 위)에 놓는다. */
export function createDeskMouse(): DeskMouse {
  const { colors } = MOUSE;
  const group = new Group();
  group.name = 'mouse';

  const bodyMaterial = material(colors.body, MOUSE.roughness, SURFACE_KINDS.plastic);
  const body = new Mesh(bodyGeometry(), bodyMaterial);
  body.castShadow = true;
  group.add(body);

  const base = new Mesh(baseGeometry(), material(colors.base, 0.7));
  group.add(base);

  const buttonMaterial = material(colors.button, 0.45, SURFACE_KINDS.plastic);
  const buttons = ([-1, 1] as const).map((side) => {
    const button = new Mesh(buttonGeometry(side), buttonMaterial);
    button.name = side < 0 ? 'mouse:left' : 'mouse:right';
    button.castShadow = true;
    // 경첩: 버튼 뒤끝 가운데 줄을 축으로 돈다
    const hinge = new Group();
    const start = MOUSE.buttons.start;
    hinge.position.set(0, start, surfaceHeight(0, start));
    button.position.copy(hinge.position).negate();
    hinge.add(button);
    group.add(hinge);
    return button;
  });

  // 선: 버튼 쪽 끝 가운데에서 나와 책상에 내려앉고, 곧 오른쪽(+x)으로 꺾여 꼬불꼬불 책상 뒤로 간다.
  // 메인 페이지에서는 마우스 바로 뒤에 오른쪽 스피커가 서 있어(`layout.json`의 `speakerRight`) 그 앞을 지나 오른쪽으로 돌아간다
  const tip = MOUSE.halfLength;
  const points = [
    new Vector3(0, tip - 0.02, 0.075),
    new Vector3(0.02, tip + 0.06, 0.04),
    new Vector3(0.2, tip + 0.08, 0.02),
    new Vector3(0.55, tip + 0.05, 0.02),
    new Vector3(0.9, tip + 0.14, 0.02),
    new Vector3(1.05, tip + 0.6, 0.02),
    new Vector3(1.0, tip + 1.2, 0.02),
    new Vector3(1.2, tip + 1.9, 0.02),
    new Vector3(1.05, tip + 2.6, 0.02),
  ];
  const cable = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 80, 0.018, 10), material(colors.cable, 0.6));
  cable.castShadow = true;
  group.add(cable);

  const held = new Set<Mesh>();
  const { travel, downSpeed, upSpeed } = MOUSE.press;
  /** 끝까지 누른 각 (앞 끝이 `travel`만큼 내려가게, 앞이 +y라 음수) */
  const pressed = -Math.atan2(travel, MOUSE.halfLength - MOUSE.buttons.start);
  return {
    group,
    buttons,
    slots: { mouseBody: deskSlot('mouseBody', bodyMaterial, buttonMaterial) },
    hold(button, isHeld) {
      if (isHeld) held.add(button);
      else held.delete(button);
    },
    update(dt) {
      let moving = false;
      for (const button of buttons) {
        const down = held.has(button);
        const hinge = button.parent!;
        const target = down ? pressed : 0;
        const z = hinge.rotation.x;
        if (z === target) continue;
        const k = 1 - Math.exp(-dt * (down ? downSpeed : upSpeed));
        const next = z + (target - z) * k;
        hinge.rotation.x = Math.abs(target - next) < 1e-4 ? target : next;
        if (hinge.rotation.x !== target) moving = true;
      }
      return moving;
    },
  };
}
