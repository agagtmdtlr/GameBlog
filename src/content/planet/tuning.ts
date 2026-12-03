import { defineTuning, type TransformParam } from '../../lib/tuning';
import { SURFACE_LABELS, surfaceSpotValue, validateSurfaceScene, writeSurfaceScene } from './objects/surfaceSceneFile';
import SURFACE_SCENE_DATA from './scenes/surface.json';
import saved from './tuning.json';

/** sRGB 16진 색을 선형 RGB로 바꾼다 (지형물 파스텔 색의 기본값). */
function hex(code: string): [number, number, number] {
  const n = parseInt(code.slice(1), 16);
  const toLinear = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [toLinear((n >> 16) & 255), toLinear((n >> 8) & 255), toLinear(n & 255)];
}

/** 지형물 파스텔 색 하나 (선형 RGB). 참고 그림의 색 이름을 붙인다. */
const pastel = (code: string, label: string) =>
  ({ type: 'color', default: hex(code), space: 'linear', label, group: '지형물 파스텔 색' }) as const;

/** 표면 객체의 장면 파일 (결정 C8: 편집기가 이 파일에 저장한다) */
const SURFACE_SCENE = validateSurfaceScene(SURFACE_SCENE_DATA);

/**
 * 표면 객체 배치 페이지 (docs/plans/contentEditor.md 단계 5). 객체마다 기준 자리 `[위도°, 경도°, 방향 rad, 크기]`(구 표면)이고,
 * 값은 `tuning.json`이 아니라 장면 파일의 `placement`·`heading`에 둔다. 기본값(⌂)은 페이지를 열 때 장면 파일의 자리다.
 * 크기는 장면 파일의 `size`가 정해 바꾸지 않는다.
 */
const surfaceObjectsPage = {
  label: '표면 객체 배치',
  kind: 'objects',
  store: {
    file: 'src/content/planet/scenes/surface.json',
    saved: Object.fromEntries(SURFACE_SCENE.objects.map((o) => [o.id, surfaceSpotValue(o)])),
    write: (values: Readonly<Record<string, unknown>>) => writeSurfaceScene(SURFACE_SCENE, values),
  },
  params: Object.fromEntries(
    SURFACE_SCENE.objects.map((o): [string, TransformParam] => [
      o.id,
      {
        type: 'transform',
        space: 'sphere',
        default: surfaceSpotValue(o),
        axes: ['x', 'y', 'turn'],
        label: SURFACE_LABELS[o.id] ?? o.id,
        help: '위도·경도(도)와 방향. 땅 고르기(객체 둘레를 평평하게)는 저장하고 다시 불러와야 따라온다.',
      },
    ]),
  ),
} as const;

/**
 * 행성의 튜닝 값 (docs/analysis/tuningEditor.md). 셰이더마다 한 페이지이고, 넣은 순서가 편집기에서 넘기는 순서다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 * 엔진 툰 셰이더는 값을 `Environment`(환경 페이지)와 재질(`Material`, 툰 페이지)로 받으므로, 엔진은 튜닝을 모른다.
 * 색 배열은 늘 같은 배열 객체라 재질이 쥐고 있으면 편집기에서 바꾼 값이 다음 프레임에 그려진다.
 *
 * GPU와 DOM에 의존하지 않는다. 상태 코드(`objects/`, `world.ts`)도 읽는다.
 */
export const PLANET_TUNING = defineTuning(
  'planet',
  'src/content/planet/tuning.json',
  {
    environment: {
      label: '환경 (공용)',
      params: {
        lightDirection: {
          type: 'vec3',
          default: [0.6, 0.72, -0.28],
          min: -1,
          max: 1,
          apply: 'reload',
          label: '해 시작 방향',
          help: '시작할 때 해가 있는 쪽 (정규화해서 쓴다). 해의 궤도가 이 방향을 지나므로 다시 불러와야 바뀐다.',
          group: '빛',
        },
        lightColor: { type: 'color', default: [2.75, 2.65, 2.5], space: 'linear', label: '햇빛', help: '1을 넘는 밝은 빛 (ACES 톤 매핑이 누른다)', group: '빛' },
        skyColor: { type: 'color', default: [0.62, 0.64, 0.68], space: 'linear', label: '하늘 앰비언트', group: '빛' },
        groundColor: { type: 'color', default: [0.3, 0.29, 0.28], space: 'linear', label: '땅 앰비언트', group: '빛' },
        moonColor: { type: 'color', default: [0.34, 0.46, 0.8], space: 'linear', label: '달빛', help: '밤에 해 반대쪽에서 비치는 약하고 푸른 빛', group: '밤' },
        nightAmbient: { type: 'color', default: [0.1, 0.14, 0.26], space: 'linear', label: '밤 앰비언트', group: '밤' },
      },
    },
    toon: {
      label: '툰 (엔진)',
      files: ['../../engine/render/shaders/toon.frag'],
      shared: ['environment.lightColor', 'environment.skyColor', 'environment.moonColor'],
      params: {
        planetColor: {
          type: 'color',
          default: [0.95, 0.95, 0.95],
          space: 'linear',
          label: '바탕 색',
          help: '셰이더(`SurfacePattern.Dreamy`)가 여기에 파스텔 물결을 곱한다.',
          group: '땅',
        },
        planetRoughness: { type: 'number', default: 0.8, min: 0, max: 1, label: '거칠기', group: '땅' },
        palette0: pastel('#FF7EB8', '분홍'),
        palette1: pastel('#B08CFF', '보라'),
        palette2: pastel('#7FB4FF', '하늘'),
        palette3: pastel('#82E3B4', '민트'),
        palette4: pastel('#F4EE7A', '노랑'),
        palette5: pastel('#FFAA8C', '복숭아'),
        palette6: pastel('#C9F36C', '연두'),
        palette7: pastel('#8FE6F0', '청록'),
        propRoughness: { type: 'number', default: 0.6, min: 0, max: 1, label: '지형물 거칠기', help: '은은한 하이라이트가 남는다.', group: '지형물 파스텔 색' },
        sunColor: {
          type: 'color',
          default: [1.2, 0.18, 0.01],
          space: 'linear',
          label: '해 색',
          help: '빛을 받지 않고 스스로 빛나는 주황. ACES 톤 매핑이 밝은 값을 눌러 노랗게 만든다. 햇살 빌보드도 이 색이다.',
          group: '해',
        },
        sunOrbitColor: { type: 'color', default: [0.35, 0.07, 0.006], space: 'linear', label: '해 궤적 고리', group: '해' },
      },
    },
    bubble: {
      label: '비눗방울',
      files: ['shaders/bubble.vert', 'shaders/bubble.frag'],
      shared: ['environment.lightDirection'],
      params: {
        film: { type: 'number', default: 1.6, min: 0, max: 5, step: 0.05, label: '막 세기', help: '프레넬로 가장자리가 밝은 무지개빛 막', group: '막' },
        rimBand: { type: 'number', default: 1.2, min: 0, max: 5, step: 0.05, label: '바깥 띠 세기', help: '맨 바깥에서 한 번 더 빛나는 가는 띠', group: '막' },
        backFace: { type: 'number', default: 0.45, min: 0, max: 1, label: '안쪽 면 몫', help: '방울 너머 가장자리가 비치는 밝기', group: '막' },
        paneA: { type: 'number', default: 0.55, min: 0, max: 2, label: '왼쪽 위 창 세기', group: '비친 창' },
        paneAInner: { type: 'color', default: [0.05, 0.25, 0.9], space: 'linear', label: '왼쪽 위 창 안쪽', group: '비친 창' },
        paneAOuter: { type: 'color', default: [0.3, 0.9, 1.2], space: 'linear', label: '왼쪽 위 창 가장자리', group: '비친 창' },
        paneB: { type: 'number', default: 0.45, min: 0, max: 2, label: '오른쪽 아래 창 세기', group: '비친 창' },
        paneBInner: { type: 'color', default: [0.15, 0.6, 0.08], space: 'linear', label: '오른쪽 아래 창 안쪽', group: '비친 창' },
        paneBOuter: { type: 'color', default: [0.6, 1.1, 0.5], space: 'linear', label: '오른쪽 아래 창 가장자리', group: '비친 창' },
        sparkle: { type: 'number', default: 1.2, min: 0, max: 4, step: 0.05, label: '반짝임 세기', help: '창 모서리의 네 갈래 반짝임 (오른쪽 아래는 이 값의 1/1.2)', group: '반짝임과 하이라이트' },
        highlightColor: { type: 'color', default: [1, 0.95, 0.85], space: 'linear', label: '해 하이라이트 색', group: '반짝임과 하이라이트' },
        highlight: { type: 'number', default: 3, min: 0, max: 10, step: 0.1, label: '해 하이라이트 세기', group: '반짝임과 하이라이트' },
        highlightSharpness: { type: 'number', default: 600, min: 10, max: 2000, step: 10, label: '해 하이라이트 날카로움', group: '반짝임과 하이라이트' },
      },
    },
    objects: surfaceObjectsPage,
  },
  saved,
);

/** 코드가 읽는 튜닝 값. 편집기가 바꾸면 같은 객체가 바뀐다. */
export const TUNED = PLANET_TUNING.values;
