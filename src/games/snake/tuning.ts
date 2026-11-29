import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/** `#rrggbb` → sRGB 0~1 (예전 상수 `0xrr / 255`와 같은 값) */
function hex(code: string): [number, number, number] {
  const n = parseInt(code.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const srgb = (code: string, label: string, group: string) => ({ type: 'color', default: hex(code), space: 'srgb', label, group }) as const;

/**
 * 뱀의 튜닝 값 (docs/analysis/tuningEditor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 툰·외곽선은 공용 셰이더(`lib/shading`)이고, 판·뱀·먹이가 모두 툰을 쓰므로 툰 한 장 안에 쓰임별 무리로 나눈다 (D9).
 * 색은 모두 sRGB다 (공용 툰·외곽선이 sRGB를 그대로 받아 그대로 낸다). 놀이 규칙 수치는 넣지 않는다.
 */
export const SNAKE_TUNING = defineTuning(
  'snake',
  'src/games/snake/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        paper: { ...srgb('#fbf6ec', '종이색', '바탕'), help: '배경이고, 부딪혀 끝나면 뱀이 이 색으로 바랜다.' },
        ink: { ...srgb('#2a221e', '잉크색', '바탕'), help: '외곽선, 눈동자, 열매 꼭지, 그림자 색' },
        lightDir: { type: 'vec3', default: [-0.45, 1, 0.55], min: -1, max: 1, label: '빛 방향', help: '정규화해서 쓴다.', group: '빛' },
        shadowOpacity: { type: 'number', default: 0.16, min: 0, max: 1, label: '그림자 진하기', group: '빛' },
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
        snake: srgb('#a98bf0', '몸', '뱀'),
        stripe: srgb('#ffe27a', '줄무늬', '뱀'),
        tongue: srgb('#e2577a', '혀', '뱀'),
        berry: srgb('#ff6b7a', '열매', '먹이'),
        leaf: srgb('#5cb86a', '잎', '먹이'),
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
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = SNAKE_TUNING.values;
