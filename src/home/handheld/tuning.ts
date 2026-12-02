import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';
import { DEPTH_OF_FIELD_PARAMS } from '../../lib/shading/post/passes/depthOfField/params';
import { LIGHT_SHAFTS_PARAMS } from '../../lib/shading/post/passes/lightShafts/params';
import { LENS_DISTORTION_PARAMS } from '../../lib/shading/post/passes/lensDistortion/params';
import { WET_LENS_PARAMS } from '../../lib/shading/post/passes/wetLens/params';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';

/**
 * 메인 페이지 체인에 넣을 수 있는 스크린 패스 (docs/plans/contentEditor.md "5.5"). 피사계 심도와 빛줄기는 이 장면이 값을 먹이고,
 * 렌즈 왜곡·젖은 렌즈·필름 룩은 튜닝 값만으로 돈다. 체인에 없는 모듈의 페이지는 편집기에서 `(꺼짐)`으로 보인다.
 */
export const HOME_PASS_OPTIONS: readonly PassModuleName[] = ['depthOfField', 'lightShafts', 'lensDistortion', 'wetLens', 'filmLook'];

/**
 * 메인 페이지(게임기)의 튜닝 값 (docs/analysis/tuningEditor.md). 지금은 스크린 패스의 순서와 모듈 값만 둔다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 *
 * GPU와 DOM에 의존하지 않는다.
 */
export const HOME_TUNING = defineTuning(
  'home',
  'src/home/handheld/tuning.json',
  {
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(HOME_PASS_OPTIONS, ['depthOfField', 'lightShafts']),
      },
    },
    depthOfField: {
      label: '피사계 심도 (스크린 패스)',
      files: ['../../lib/shading/post/passes/depthOfField/depthOfField.frag'],
      params: {
        ...DEPTH_OF_FIELD_PARAMS,
        focusSpread: {
          type: 'number',
          default: 0.8,
          min: 0,
          max: 1.5,
          step: 0.01,
          label: '초점 구간 몫',
          help: '액정에서 몸체의 가장 가까운·먼 깊이까지의 이 몫만 선명하다. 1이면 몸체 전체가 선명하다',
          group: '초점',
        },
      },
    },
    lightShafts: {
      label: '창 틈새 빛줄기 (스크린 패스)',
      files: ['../../lib/shading/post/passes/lightShafts/lightShafts.frag'],
      params: LIGHT_SHAFTS_PARAMS,
    },
    lensDistortion: {
      label: '렌즈 왜곡 (스크린 패스)',
      files: ['../../lib/shading/post/passes/lensDistortion/lensDistortion.frag'],
      params: LENS_DISTORTION_PARAMS,
    },
    wetLens: {
      label: '젖은 렌즈 (스크린 패스)',
      files: ['../../lib/shading/post/passes/wetLens/wetLens.frag'],
      params: WET_LENS_PARAMS,
    },
    filmLook: {
      label: '필름 룩 (스크린 패스)',
      files: ['../../lib/shading/post/passes/filmLook/filmLook.frag'],
      params: FILM_LOOK_PARAMS,
    },
  },
  saved,
);

/** 페이지별 값 */
export const TUNED = HOME_TUNING.values;
