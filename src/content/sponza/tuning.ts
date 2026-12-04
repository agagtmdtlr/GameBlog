import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';

/**
 * Sponza 씬의 튜닝 값 (docs/analysis/sponza.md, docs/analysis/tuningEditor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값을 둔다. GPU와 DOM에 의존하지 않는다.
 */
export const SPONZA_TUNING = defineTuning(
  'sponza',
  'src/content/sponza/tuning.json',
  {
    environment: {
      label: '환경',
      params: {
        sunDirection: { type: 'vec3', default: [0.15, 1, 0.2], min: -1, max: 1, label: '해 방향', help: '해가 있는 쪽 (정규화해서 쓴다). 바꾸면 그림자를 다시 그린다', group: '해' },
        sunColor: { type: 'color', default: [1, 0.9, 0.76], space: 'linear', label: '햇빛 색', group: '해' },
        sunIntensity: { type: 'number', default: 6, min: 0, max: 20, step: 0.1, label: '햇빛 세기', group: '해' },
        skyColor: { type: 'color', default: [0.42, 0.55, 0.78], space: 'linear', label: '하늘 빛', help: '위를 보는 면이 받는 둘레 빛', group: '둘레 빛' },
        groundColor: { type: 'color', default: [0.42, 0.32, 0.22], space: 'linear', label: '되비친 빛', help: '아래를 보는 면이 받는 둘레 빛 (햇빛 받은 바닥·벽에서 튀는 빛)', group: '둘레 빛' },
        ambientIntensity: { type: 'number', default: 1.3, min: 0, max: 5, step: 0.05, label: '둘레 빛 세기', group: '둘레 빛' },
        skyZenith: { type: 'color', default: [0.36, 0.58, 0.9], space: 'srgb', label: '하늘 꼭대기 색', help: '뚫린 지붕 위로 보이는 하늘 (화면 출력값)', group: '하늘' },
        skyHorizon: { type: 'color', default: [0.78, 0.86, 0.95], space: 'srgb', label: '하늘 지평선 색', group: '하늘' },
        exposure: { type: 'number', default: 0.8, min: 0.1, max: 4, step: 0.01, label: '노출', group: '카메라' },
        fovDegrees: { type: 'number', default: 65, min: 30, max: 110, step: 1, label: '세로 시야각(도)', group: '카메라' },
      },
    },
    material: {
      label: 'PBR 재질',
      files: ['../../lib/shading/styles/pbr/pbr.frag'],
      params: {
        normalScale: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '노멀 맵 세기' },
        occlusionStrength: { type: 'number', default: 0.95, min: 0, max: 1, step: 0.01, label: '하늘 가림 세기', help: '회랑 안·기둥 뒤처럼 하늘이 덜 보이는 곳의 둘레 빛을 줄인다' },
        occlusionBias: { type: 'number', default: 0.06, min: 0, max: 0.5, step: 0.005, label: '하늘 가림 밀기', help: '법선 쪽으로 밀어 읽는 거리(m). 작으면 얼룩, 크면 구석이 밝다' },
        shadowBias: { type: 'number', default: 0.0004, min: 0, max: 0.01, step: 0.0001, label: '그림자 깊이 치우침' },
        shadowNormalBias: { type: 'number', default: 0.03, min: 0, max: 0.3, step: 0.005, label: '그림자 법선 밀기', help: '법선 쪽으로 밀어 읽는 거리(m)' },
      },
    },
  },
  saved,
);

export const TUNED = SPONZA_TUNING.values;
