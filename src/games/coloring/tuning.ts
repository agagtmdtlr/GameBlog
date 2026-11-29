import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/** `#rrggbb` → sRGB 0~1 (예전 상수 `0xrr / 255`와 같은 값) */
function hex(code: string): [number, number, number] {
  const n = parseInt(code.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const color = (value: readonly [number, number, number], label: string, group?: string, help?: string) =>
  ({ type: 'color', default: value, space: 'srgb', label, group, help }) as const;
const amount = (value: number, label: string, group?: string, max = 1, help?: string) =>
  ({ type: 'number', default: value, min: 0, max, label, group, help }) as const;

/**
 * 색칠 놀이의 튜닝 값 (docs/analysis/tuningEditor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 색은 모두 sRGB다 (칠하기·하늘 셰이더는 sRGB를 그대로 낸다). 팔레트(`palette.ts`)와 집 모양(`house.ts`)은 넣지 않는다.
 */
export const COLORING_TUNING = defineTuning(
  'coloring',
  'src/games/coloring/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        paper: {
          ...color(hex('#fbf6ec'), '종이색', '바탕', '배경이자 안 칠한 조각의 색. 조각마다 지금 색으로 넣어 두므로 다시 불러와야 바뀐다.'),
          apply: 'reload',
        },
        ink: { ...color(hex('#2a221e'), '잉크색', '바탕', '외곽선과 눈 색. 다시 불러와야 눈에 들어간다.'), apply: 'reload' },
        lightDir: {
          type: 'vec3',
          default: [-0.45, 0.8, 0.4],
          min: -1,
          max: 1,
          label: '툰 빛 방향',
          help: '정규화해서 쓴다. 해(뒤쪽)가 아니라 처음 시점의 왼쪽 위 앞에서 온다. 역광이면 칠한 색이 어둡게 묻혀서다.',
          group: '빛',
        },
        duskLight: color([1, 0.84, 0.7], '해 질 녘 빛', '빛', '해를 칠하기 전 빛. 해를 칠하면 그 색과 반씩 섞인다.'),
        sunGlow: color([1, 0.72, 0.45], '하늘 노을빛', '빛', '해를 칠하기 전 하늘의 해 쪽 빛. 해를 칠하면 그 색과 반씩 섞인다.'),
        hintColor: color([1, 0.86, 0.45], '안 칠한 조각 반짝임', '알림'),
      },
    },
    paint: {
      label: '칠하기',
      files: ['shaders/paint.vert', 'shaders/paint.frag'],
      shared: ['environment.lightDir', 'environment.duskLight', 'environment.hintColor'],
      params: {
        shadeEdges: { type: 'vec2', default: [0.3, -0.1], min: -1, max: 1, label: '음영 경계', help: 'N·L이 x를 넘으면 밝음, y를 넘으면 중간, 아니면 어두움', group: '툰 음영' },
        shadeLevels: { type: 'vec3', default: [1, 0.88, 0.76], min: 0, max: 1.5, label: '음영 밝기', group: '툰 음영' },
        lightTint: amount(0.3, '빛 색 섞기', '툰 음영', 1, '칠한 색에 빛 색을 곱하는 몫'),
        glow: amount(1.08, '빛나는 조각 밝기', '툰 음영', 2, '해, 가로등 머리'),
        spreadSeconds: amount(0.5, '번지는 시간(초)', '번지기', 3),
        spreadRim: amount(0.5, '번지는 물결 띠 밝기', '번지기'),
        shadowDark: amount(0.68, '그림자 밝기', '해 그림자', 1, '그림자 속에서 바탕색에 곱하는 값'),
        shadowTint: { type: 'vec3', default: [0.86, 0.88, 1.08], min: 0, max: 1.5, label: '그림자 빛깔', help: '살짝 푸르스름하다', group: '해 그림자' },
        hint: amount(0.7, '반짝임 세기', '알림'),
      },
    },
    sky: {
      label: '노을 하늘',
      files: ['shaders/sky.vert', 'shaders/sky.frag'],
      shared: ['environment.paper', 'environment.sunGlow', 'environment.hintColor'],
      params: {
        paperTop: { type: 'vec3', default: [0.9, 0.92, 0.97], min: 0, max: 1.5, label: '안 칠한 하늘 위쪽', help: '종이색에 곱한다.', group: '안 칠한 하늘' },
        horizonWarm: color([1, 0.62, 0.35], '지평선 노을색', '칠한 하늘'),
        horizonMix: amount(0.35, '지평선 노을 섞기', '칠한 하늘'),
        horizonBoost: amount(1.08, '지평선 밝기', '칠한 하늘', 2),
        zenithScale: amount(0.38, '꼭대기 색 몫', '칠한 하늘', 1, '칠한 색에 곱하는 값'),
        zenithAdd: color([0.06, 0.04, 0.16], '꼭대기에 더하는 색', '칠한 하늘'),
        sunSharpness: { type: 'number', default: 6, min: 1, max: 64, step: 0.5, label: '해 쪽 번짐 좁기', group: '해 쪽 노을' },
        sunAmount: amount(0.55, '해 쪽 노을 세기', '해 쪽 노을'),
        spreadSeconds: amount(0.9, '번지는 시간(초)', '번지기', 3),
        hint: amount(0.5, '반짝임 세기', '알림'),
      },
    },
    beam: {
      label: '가로등 빛줄기',
      files: ['shaders/beam.vert', 'shaders/beam.frag'],
      params: {
        strength: amount(0.28, '진하기'),
        falloff: { type: 'number', default: 1.4, min: 0.1, max: 6, step: 0.05, label: '아래로 사라지는 빠르기' },
      },
    },
    outline: {
      label: '외곽선 (공용)',
      files: ['../../lib/shading/styles/outline/outline.vert', '../../lib/shading/styles/outline/outline.frag'],
      shared: ['environment.ink'],
      params: {
        thickness: { type: 'number', default: 2.2, min: 0, max: 8, step: 0.1, label: '선 굵기 (px)' },
      },
    },
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = COLORING_TUNING.values;
