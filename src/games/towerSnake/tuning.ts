import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/** `#rrggbb` → sRGB 0~1 (예전 상수 `hex(0xrrggbb)`와 같은 값) */
function hex(code: string): [number, number, number] {
  const n = parseInt(code.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const srgb = (code: string, label: string, group: string) => ({ type: 'color', default: hex(code), space: 'srgb', label, group }) as const;
const share = (value: number, label: string, group: string, help?: string) =>
  ({ type: 'number', default: value, min: 0, max: 1, label, group, help }) as const;

/**
 * 타워 뱀의 튜닝 값 (docs/analysis/tuningEditor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 판·뱀·타워·적·투사체가 모두 공용 툰을 쓰므로 툰 한 장 안에 쓰임별 무리로 나눈다 (D9).
 * 색은 모두 sRGB다. 놀이 규칙 수치(사거리, 피해, 빠르기)는 넣지 않는다.
 */
export const TOWER_SNAKE_TUNING = defineTuning(
  'tower-snake',
  'src/games/towerSnake/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        paper: { ...srgb('#fbf6ec', '종이색', '바탕'), help: '배경이고, 끝나면 뱀이 이 색으로 바랜다.' },
        ink: { ...srgb('#2a221e', '잉크색', '바탕'), help: '외곽선, 눈동자, 그림자 색' },
        lightDir: { type: 'vec3', default: [-0.45, 1, 0.55], min: -1, max: 1, label: '빛 방향', help: '정규화해서 쓴다.', group: '빛' },
        shadowOpacity: share(0.16, '그림자 진하기', '빛'),
      },
    },
    toon: {
      label: '툰 (공용)',
      files: ['../../lib/shading/styles/toon/toon.frag'],
      shared: ['environment.paper', 'environment.lightDir'],
      params: {
        shadeEdges: { type: 'vec2', default: [0.35, -0.15], min: -1, max: 1, label: '음영 경계', help: 'N·L이 x를 넘으면 밝음, y를 넘으면 중간, 아니면 어두움', group: '음영' },
        shadeLevels: { type: 'vec3', default: [1, 0.86, 0.72], min: 0, max: 1.5, label: '음영 밝기', help: '밝음, 중간, 어두움에서 바탕색에 곱하는 값', group: '음영' },
        rim: { type: 'number', default: 0.35, min: 0, max: 1, label: '가장자리 띠', group: '음영' },
        slab: srgb('#e9dcc6', '받침', '판'),
        tileA: srgb('#c4e6a8', '칸 A', '판'),
        tileB: srgb('#aed993', '칸 B', '판'),
        fence: srgb('#ffb4a2', '울타리', '판'),
        snake: srgb('#a98bf0', '머리', '뱀'),
        platform: { ...srgb('#d7c9fa', '마디 받침', '뱀'), help: '잃은 마디가 부서지는 조각도 이 색이다.' },
        tongue: srgb('#e2577a', '혀', '뱀'),
        arrowWall: srgb('#fff3d6', '화살 탑 벽', '타워'),
        arrowRoof: srgb('#ffd24d', '화살 탑 지붕', '타워'),
        cannonBase: srgb('#c9d2e8', '대포 받침', '타워'),
        cannonTurret: srgb('#7f8fbf', '대포 포탑', '타워'),
        cannonBarrel: srgb('#4a4f6b', '대포 포신', '타워'),
        iceBase: srgb('#e6f7ff', '얼음 받침', '타워'),
        iceCrystal: srgb('#8fd8ff', '얼음 큰 수정', '타워'),
        iceShard: srgb('#d2f1ff', '얼음 작은 수정', '타워'),
        boltRod: srgb('#8f6ad8', '번개 막대', '타워'),
        boltRing: srgb('#c9b3ff', '번개 고리', '타워'),
        boltOrb: srgb('#ffe27a', '번개 구슬', '타워'),
        boxArrow: srgb('#ffe8a3', '화살', '상자'),
        boxCannon: srgb('#c9d2e8', '대포', '상자'),
        boxIce: srgb('#c4ecff', '얼음', '상자'),
        boxLightning: srgb('#dccdff', '번개', '상자'),
        jelly: srgb('#ff8fb1', '젤리', '적'),
        dart: srgb('#ffa95e', '날쌘이', '적'),
        rock: srgb('#a39488', '바위', '적'),
        boss: srgb('#e8608a', '큰 녀석', '적'),
        iceTint: srgb('#aee6ff', '느려진 적이 물드는 색', '맞은 적'),
        iceMix: share(0.65, '느려진 적이 물드는 정도', '맞은 적'),
        flashMix: share(0.85, '맞은 적이 하얗게 번쩍이는 정도', '맞은 적'),
        shotArrow: srgb('#ffd24d', '화살', '투사체'),
        shotCannon: srgb('#4a4f6b', '대포알', '투사체'),
        shotIce: srgb('#8fd8ff', '얼음 조각', '투사체'),
        confetti0: srgb('#ffd24d', '색종이 1', '색종이'),
        confetti1: srgb('#8fd8ff', '색종이 2', '색종이'),
        confetti2: srgb('#c9b3ff', '색종이 3', '색종이'),
        confetti3: srgb('#ffffff', '색종이 4', '색종이'),
      },
    },
    outline: {
      label: '외곽선 (공용)',
      files: ['../../lib/shading/styles/outline/outline.vert', '../../lib/shading/styles/outline/outline.frag'],
      shared: ['environment.ink'],
      params: {
        thickness: { type: 'number', default: 2.4, min: 0, max: 8, step: 0.1, label: '선 굵기 (px)' },
      },
    },
    range: {
      label: '사거리 원',
      files: ['shaders/ring.vert', 'shaders/ring.frag'],
      params: {
        arrow: srgb('#f2b705', '화살', '색'),
        cannon: srgb('#5d6fa8', '대포', '색'),
        ice: srgb('#3fb4f0', '얼음', '색'),
        lightning: srgb('#8f6ad8', '번개', '색'),
        fill: share(0.12, '안쪽 진하기', '모양'),
        edge: share(0.55, '가장자리 띠 진하기', '모양'),
      },
    },
    effects: {
      label: '번개·터짐 (three.js 기본)',
      params: {
        bolt: srgb('#ffd84a', '번개 줄기', '번개'),
        blast: srgb('#ffa14a', '대포알 터짐', '터짐'),
        blastOpacity: share(0.45, '터짐 진하기', '터짐'),
      },
    },
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = TOWER_SNAKE_TUNING.values;
