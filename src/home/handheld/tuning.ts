import { defineTuning, type MaterialParam, type TransformParam } from '../../lib/tuning';
import { materialOptions, ORIGINAL_MATERIAL } from '../../lib/shading/materialPresets';
import saved from './tuning.json';
import { DEPTH_OF_FIELD_PARAMS } from '../../lib/shading/post/passes/depthOfField/params';
import { LIGHT_SHAFTS_PARAMS } from '../../lib/shading/post/passes/lightShafts/params';
import { LENS_DISTORTION_PARAMS } from '../../lib/shading/post/passes/lensDistortion/params';
import { WET_LENS_PARAMS } from '../../lib/shading/post/passes/wetLens/params';
import { FILM_LOOK_PARAMS } from '../../lib/shading/post/passes/filmLook/params';
import { SSAO_PARAMS } from '../../lib/shading/post/passes/ssao/params';
import { passChainParam, type PassModuleName } from '../../lib/shading/post/passes/modules';

/**
 * 메인 페이지 체인에 넣을 수 있는 스크린 패스 (docs/analysis/tuningEditor.md). 피사계 심도와 빛줄기는 이 장면이 값을 먹이고,
 * SSAO·렌즈 왜곡·젖은 렌즈·필름 룩은 튜닝 값만으로 돈다. 체인에 없는 모듈의 페이지는 편집기에서 `(꺼짐)`으로 보인다.
 */
export const HOME_PASS_OPTIONS: readonly PassModuleName[] = ['ssao', 'depthOfField', 'lightShafts', 'lensDistortion', 'wetLens', 'filmLook'];

/** 책상 소품의 기준 자리 (판 좌표: 게임기 가운데 기준 눕힌 책상 판의 x·y, 돌린 각, 크기). 책상(16 × 16) 안쪽 */
const onDesk = (label: string, help: string, at: TransformParam['default'], axes?: TransformParam['axes']): TransformParam => ({
  type: 'transform',
  space: 'plane',
  label,
  help,
  default: at,
  extent: 7,
  scale: [0.5, 2],
  ...(axes ? { axes } : {}),
});

/** 소품의 PBR 재질 슬롯. 처음 재질이 기본값이라 화면이 바뀌지 않는다 (편집기 오브젝트 모드에서 바꾼다) */
const pbrSlot = (label: string, help: string): MaterialParam => ({
  type: 'material',
  style: 'pbr',
  label,
  help,
  default: ORIGINAL_MATERIAL,
  options: materialOptions('pbr'),
});

/**
 * 메인 페이지(게임기)의 튜닝 값 (docs/analysis/tuningEditor.md). 책상 소품의 기준 자리, 스크린 패스의 순서와 모듈 값을 둔다.
 * 값은 `tuning.json`에 두고, 이 파일은 종류·범위·기본값(옮기기 전의 상수)을 둔다.
 *
 * GPU와 DOM에 의존하지 않는다.
 */
export const HOME_TUNING = defineTuning(
  'home',
  'src/home/handheld/tuning.json',
  {
    // 편집기의 오브젝트 모드에서 바꾼다 (docs/analysis/tuningEditor.md). 키는 `handheldView`의 편집 대상 id다.
    // 게임기·책상은 화면 구도와 빛의 기준이라, 탁상 시계는 화면 크기마다 자리를 고르므로 옮기지 않는다.
    objects: {
      label: '오브젝트 배치',
      kind: 'objects',
      params: {
        magazine: onDesk('잡지', '게임기 오른쪽 위에 놓인 옛 게임 잡지. 화면 가장자리에 걸쳐 일부만 보인다', [2.02, 0.5, -0.42, 1]),
        keyboard: onDesk('옛 키보드', '게임기 왼쪽 위에 놓인 옛 키보드. 화면 가장자리에 걸쳐 일부만 보인다', [-3.25, 0.97, -0.4, 1]),
        discs: onDesk(
          '게임 디스크 무더기',
          '무더기 가운데. 옮기거나 돌리면 잡지·게임기 위로 다시 떨어뜨려 쌓는다 (크기는 바꾸지 않는다)',
          [1.75, -0.3, 0, 1],
          ['x', 'y', 'turn'],
        ),
        earphones: onDesk('유선 이어폰', '게임기 곁 책상에 풀어 놓은 유선 이어폰 (외부 모델, 저작권 표시는 src/home/credits.ts)', [-1.15, -0.95, 0.5, 1]),
        // 재질 슬롯 (단계 4). 키는 `<편집 대상 id><슬롯>`이고 `handheldView`의 편집 대상이 밝힌다.
        magazineCover: pbrSlot('잡지 표지', '표지 그림은 그대로 두고 그 위 마감(바탕색을 곱함·거칠기·금속성·결)을 바꾼다'),
        magazinePages: pbrSlot('잡지 종이 옆면', '종이 묶음의 옆면'),
        keyboardCase: pbrSlot('키보드 몸통', '쐐기꼴 케이스'),
        keyboardKeys: pbrSlot('키보드 키캡', '키캡 101개가 함께 쓰는 재질. 글자 그림은 그대로 두고 마감을 바꾼다'),
        earphonesBody: pbrSlot('이어폰', '몸체·줄이 함께 쓰는 재질. 모델의 바탕 그림은 그대로 두고 마감을 바꾼다'),
      },
    },
    // 손에 든 카메라 (2026-12-06 사용자 요청, `cameraShake.ts`). 움직임 줄이기를 켜면 모두 꺼진다.
    handheldCamera: {
      label: '손에 든 카메라',
      params: {
        amount: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '손떨림 세기', help: '1이면 좌우·위아래로 약 0.25°까지 천천히 떨린다', group: '흔들림' },
        speed: { type: 'number', default: 1, min: 0.2, max: 3, step: 0.05, label: '손떨림 빠르기', help: '손떨림 노이즈가 흐르는 빠르기 배수', group: '흔들림' },
        roll: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '기울기', help: '1이면 좌우로 약 0.15°까지 기운다', group: '흔들림' },
        breath: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '숨', help: '4초 남짓 주기로 위아래가 오르내리고 앞뒤로 아주 조금 밀린다. 1이면 약 0.1°', group: '흔들림' },
        drift: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '흘렀다 돌아오기', help: '가끔 구도가 한쪽으로 흘렀다가 천천히 돌아온다. 1이면 최대 약 0.3°', group: '흔들림' },
        kick: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '버튼 반동', help: '게임기 버튼을 누를 때 움찔하는 세기. 1이면 약 0.35° 숙였다 돌아온다', group: '반응' },
        follow: { type: 'number', default: 1, min: 0, max: 3, step: 0.05, label: '포인터 고개', help: '마우스·터치한 쪽으로 천천히 도는 세기. 1이면 화면 가장자리에서 좌우 0.8°, 위아래 0.5°', group: '반응' },
        overscan: { type: 'number', default: 0.025, min: 0, max: 0.08, step: 0.005, label: '화면 확대', help: '흔들려도 가장자리가 비지 않게 키우는 몫 (0.025면 2.5%)', group: '화면' },
      },
    },
    post: {
      label: '후처리 순서 (스크린 패스)',
      params: {
        chain: passChainParam(HOME_PASS_OPTIONS, ['ssao', 'depthOfField', 'lightShafts']),
      },
    },
    ssao: {
      label: '둘레 빛 가림 SSAO (스크린 패스)',
      files: ['../../lib/shading/post/passes/ssao/ssao.frag'],
      params: SSAO_PARAMS,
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
