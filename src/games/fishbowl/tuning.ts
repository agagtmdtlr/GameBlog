import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

const linear = (value: [number, number, number], label: string, group: string, help?: string) =>
  ({ type: 'color', default: value, space: 'linear', label, group, ...(help ? { help } : {}) }) as const;

/**
 * 어항의 튜닝 값 (docs/analysis/tuningEditor.md). 화면 전체를 그리는 빛 추적 셰이더 한 장이다.
 * 색과 빛은 선형 RGB다 (셰이더가 ACES 톤 매핑과 sRGB 변환을 한다). 키 `fooBar`는 셰이더 uniform `uFooBar`다.
 * 흡수는 단위 길이(어항 반지름, 12cm쯤)를 지날 때 줄어드는 정도(`exp(-흡수 × 거리)`)이고, RGB마다 따로다.
 */
export const FISHBOWL_TUNING = defineTuning(
  'fishbowl',
  'src/games/fishbowl/tuning.json',
  {
    aquarium: {
      label: '어항 빛 추적',
      files: ['shaders/aquarium.frag'],
      params: {
        glassIor: { type: 'number', default: 1.5, min: 1, max: 2, step: 0.005, label: '굴절률', group: '유리' },
        glassAbsorb: {
          type: 'vec3',
          default: [1.6, 0.35, 0.9],
          min: 0,
          max: 10,
          step: 0.05,
          label: '흡수 (RGB)',
          help: '두께를 비스듬히 지나는 가장자리일수록 이 흡수로 초록빛이 돈다 (소다석회 유리).',
          group: '유리',
        },
        waterIor: { type: 'number', default: 1.333, min: 1, max: 1.6, step: 0.001, label: '굴절률', group: '물' },
        waterAbsorb: {
          type: 'vec3',
          default: [0.32, 0.08, 0.06],
          min: 0,
          max: 4,
          step: 0.01,
          label: '흡수 (RGB)',
          help: '물은 빨강을 가장 많이 먹어 깊을수록 청록빛이다.',
          group: '물',
        },
        waterHaze: { type: 'number', default: 0.035, min: 0, max: 2, step: 0.01, label: '탁함', help: '물속 거리만큼 산란 빛(물빛)으로 흐려진다.', group: '물' },
        hazeColor: linear([0.03, 0.08, 0.075], '물빛', '물'),
        waveHeight: { type: 'number', default: 0.0025, min: 0, max: 0.02, step: 0.0005, label: '잔물결 높이', group: '물' },
        waveSpeed: { type: 'number', default: 1, min: 0, max: 4, step: 0.05, label: '물결 빠르기', group: '물' },
        meniscus: { type: 'number', default: 0.006, min: 0, max: 0.03, step: 0.001, label: '유리에 붙어 오르는 물', group: '물' },
        causticStrength: { type: 'number', default: 0.8, min: 0, max: 2, step: 0.05, label: '물결 빛무늬 세기', help: '바닥·물고기에 어른거리는 빛 무늬', group: '물' },
        causticFocus: { type: 'number', default: 0.012, min: 0, max: 0.05, step: 0.001, label: '물결 빛무늬 모임', group: '물' },
        lensStrength: { type: 'number', default: 0.7, min: 0, max: 2, step: 0.05, label: '탁자의 모인 빛', help: '물 구가 렌즈처럼 모은 빛이 탁자 그림자 안에 맺히는 세기', group: '물' },
        lightDir: { type: 'vec3', default: [-0.36, 0.5, -0.79], min: -1, max: 1, label: '빛 방향', help: '창으로 들어오는 빛의 방향 (정규화해서 쓴다).', group: '빛' },
        lightColor: linear([2.2, 2.05, 1.85], '창빛', '빛'),
        skyColor: linear([0.3, 0.32, 0.36], '둘레 빛', '빛'),
        windowColor: linear([5, 5.6, 6.4], '뒤 창 하늘', '빛'),
        lampColor: linear([2.4, 2.1, 1.7], '앞 창 커튼', '빛', '카메라 쪽 벽의 밝은 창. 유리에 비치는 반사가 된다.'),
        exposure: { type: 'number', default: 1, min: 0.2, max: 3, step: 0.05, label: '노출', group: '빛' },
        wallColor: linear([0.6, 0.52, 0.44], '벽', '방'),
        tableColor: linear([0.2, 0.1, 0.04], '탁자', '방'),
        floorColor: linear([0.2, 0.13, 0.08], '바닥', '방'),
        fishColor: linear([0.9, 0.17, 0.02], '물고기', '생물'),
        bellyColor: linear([0.95, 0.55, 0.25], '물고기 배', '생물'),
        finColor: linear([0.95, 0.33, 0.07], '지느러미', '생물'),
        plantColor: linear([0.1, 0.34, 0.07], '수초', '생물'),
        gravelA: linear([0.55, 0.45, 0.33], '자갈 A', '생물'),
        gravelB: linear([0.22, 0.24, 0.26], '자갈 B', '생물'),
      },
    },
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = FISHBOWL_TUNING.values;
