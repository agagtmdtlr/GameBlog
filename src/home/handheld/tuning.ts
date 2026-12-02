import { defineTuning } from '../../lib/tuning';
import saved from './tuning.json';
import { DEPTH_OF_FIELD_PARAMS } from '../../lib/shading/post/passes/depthOfField/params';
import { LIGHT_SHAFTS_PARAMS } from '../../lib/shading/post/passes/lightShafts/params';

/**
 * 메인 페이지(게임기)의 튜닝 값 (docs/analysis/tuningEditor.md). 지금은 스크린 패스 모듈 값만 둔다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 * 편집기는 아직 `?scene`·`?game` 주소에서만 켜지므로 메인 페이지에서는 저장된 값을 읽기만 한다.
 *
 * GPU와 DOM에 의존하지 않는다.
 */
export const HOME_TUNING = defineTuning(
  'home',
  'src/home/handheld/tuning.json',
  {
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
  },
  saved,
);

/** 페이지별 값 */
export const TUNED = HOME_TUNING.values;
