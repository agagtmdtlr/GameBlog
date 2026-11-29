import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/** `#rrggbb` → sRGB 0~1 */
function hex(code: string): [number, number, number] {
  const n = parseInt(code.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const color = (code: string, label: string, group: string) => ({ type: 'color', default: hex(code), space: 'srgb', label, group }) as const;
const amount = (value: number, label: string, group: string, max = 1) => ({ type: 'number', default: value, min: 0, max, label, group }) as const;

/**
 * 체스의 튜닝 값 (docs/analysis/tuningEditor.md). 체스는 three.js 그림자 맵을 받으려고 내장 `MeshToonMaterial`을 쓰므로
 * 셰이더 원문은 없고, 재질 색·빛 세기·툰 계조·외곽선만 다룬다. 색은 sRGB다 (three.js가 선형으로 바꿔 쓴다).
 * 차례에 따라 바뀌는 화면 바탕색은 `index.ts`가 정하므로 넣지 않는다.
 */
export const CHESS_TUNING = defineTuning(
  'chess',
  'src/games/chess/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        ink: { ...color('#2a221e', '잉크색', '바탕'), help: '기물 외곽선, 판 테두리, 판 아래 잉크 판, 갈 수 있는 칸 표시' },
        markOpacity: amount(0.38, '갈 수 있는 칸 표시 진하기', '바탕'),
        ambient: amount(1.1, '앰비언트 세기', '빛', 4),
        sun: amount(2.2, '직사광 세기', '빛', 6),
      },
    },
    toon: {
      label: '툰 (three.js MeshToonMaterial)',
      shared: ['environment.ambient', 'environment.sun'],
      params: {
        steps: {
          type: 'vec3',
          default: [110 / 255, 190 / 255, 1],
          min: 0,
          max: 1,
          label: '툰 계조',
          help: '어두움, 중간, 밝음의 밝기 (계조 텍스처 세 칸)',
          group: '음영',
        },
        frame: color('#e9dcc6', '받침', '판'),
        lightSquare: color('#f3e3c3', '밝은 칸', '판'),
        darkSquare: color('#9cc5b0', '어두운 칸', '판'),
        whitePiece: color('#fffaf0', '백', '기물'),
        blackPiece: color('#4b3f63', '흑', '기물'),
        lastMove: color('#ffe9a0', '지난 수', '강조'),
        lastMoveMix: amount(0.6, '지난 수 섞기', '강조'),
        check: color('#ff7a6b', '체크', '강조'),
        checkMix: amount(0.85, '체크 섞기', '강조'),
        selected: color('#ffd84d', '고른 칸', '강조'),
        selectedMix: amount(0.85, '고른 칸 섞기', '강조'),
      },
    },
    outline: {
      label: '외곽선 (뒷면 껍데기)',
      shared: ['environment.ink'],
      params: {
        thickness: {
          type: 'number',
          default: 0.024,
          min: 0,
          max: 0.1,
          step: 0.002,
          apply: 'reload',
          label: '두께 (칸 하나가 1)',
          help: '껍데기 지오메트리를 부풀려 만들므로 다시 불러와야 바뀐다.',
        },
      },
    },
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = CHESS_TUNING.values;
