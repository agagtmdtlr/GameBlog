import { type Object3D, type PerspectiveCamera, type Scene, type Texture, Vector2, Vector3, type WebGLRenderer } from 'three';
import { DeferredRenderer } from '../../../../lib/shading';
import { profiler } from '../../../../lib/profiler';
import {
  ScreenPassChain,
  ScreenPassList,
  createDepthOfField,
  createLightShafts,
  createTitleCard,
  standalonePassFactories,
  titleCardRect,
  writeSrgbToTargets,
  type DepthOfFieldPass,
} from '../../../../lib/shading/post';
import { HOME_PASS_OPTIONS, HOME_TUNING, TUNED, withoutPost, withoutRetro } from '../tuning';
import { DUSK } from './duskRoom';
import { deferredLighting } from './materials';
import type { TitleMask } from './titleMask';
import { windowLightMask } from './windowLight';

/**
 * 창으로 든 노을이 공기 중에 보이는 빛 상자 (책상 판 좌표, 게임기 너비 1). z는 책상 면에서 위로 잰 높이.
 * 왼쪽 창 벽에서 책상 위 공간을 지나 뒤 벽까지 덮는다 (2026-12-13, 방과 창을 만들며 게임기 둘레에서 넓혔다).
 */
export const LIGHT_SHAFT_BOX = { x: [-8.5, 14], y: [-9, 4.2], z: [0, 15] } as const;

export interface HandheldScreenPasses {
  /**
   * 장면을 체인의 메인 타깃에 그리고 후처리를 거쳐 화면에 낸다. `blurScale`은 흐림 반지름에 곱한다
   * (정면샷처럼 시야각을 넓혀 찍을 때 장면에 대한 흐림 크기를 같게 둔다).
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, blurScale: number): void;
  dispose(): void;
}

/**
 * 메인 페이지의 스크린 패스 (docs/lib/screenPass.md): 기본 순서는 SSAO → 창 틈새 빛줄기 → 제목 카드 → 레트로 열화 → 필름 룩.
 * 순서와 들어가는 모듈은 튜닝 `post.chain`이 정하고(`HOME_PASS_OPTIONS`), 편집기에서 피사계 심도·렌즈 왜곡·젖은 렌즈·필름 룩도 더할 수 있다
 * (docs/tools/editor.md). 피사계 심도는 기본 체인에서 뺐고, 체인에 넣으면 아래처럼 돈다.
 * 피사계 심도(2026-11-30 사용자 요청): 액정(`focus`)에 초점을 두고 게임기 몸체(`focusPoints`, 월드 x, y, z를 이어 놓은 배열)가
 * 걸친 깊이 구간을 `focusSpread`만큼 줄여 선명하게 두며, 책상·잡지는 흐린다. `keepSharp`가 주는 점(책상 위 시계의 숫자 창, 2026-12-02)이
 * 그 구간 밖이면 구간을 그 점까지 늘여 읽을 수 있게 둔다.
 * 빛줄기(2026-12-01 사용자 요청): 창 틈새 햇빛이 공기 중에 보이는 빛기둥을 흐린 장면 위에 더한다. 빛 상자는 `table`(눕힌 책상 판) 좌표로,
 * `floorZ`(책상 면 높이)부터 잰다. 장면을 다 꾸민 뒤 만든다 (내장 재질을 렌더 타깃에도 sRGB로 쓰게 고친다).
 */
export function createHandheldScreenPasses(
  scene: Object3D,
  table: Object3D,
  floorZ: number,
  focus: Vector3,
  focusPoints: readonly number[],
  keepSharp: ((target: Vector3) => Vector3) | undefined,
  titleImage: Texture,
  titleMask: TitleMask | null = null,
): HandheldScreenPasses {
  writeSrgbToTargets(scene);
  const { x, y, z } = LIGHT_SHAFT_BOX;
  // 체인에 처음 들어올 때 만든다. 빠지면 이 목록이 지운다 (체인은 모듈을 빌려 쓰기만 한다).
  const list = new ScreenPassList(
    {
      ...standalonePassFactories(TUNED),
      depthOfField: () => createDepthOfField(TUNED.depthOfField),
      lightShafts: () =>
        createLightShafts(TUNED.lightShafts, {
          box: table,
          min: new Vector3(x[0], y[0], floorZ + z[0]),
          max: new Vector3(x[1], y[1], floorZ + z[1]),
          mask: windowLightMask(),
          color: DUSK.sunColor,
        }),
      // 제목 카드 (2026-12-13 사용자 요청): 블로그 제목과 분위기 부제를 장면 위에 (`titleCardImage.ts`)
      // 모니터 위 태엽 로봇이 글자를 앞에서 가린다 (2026-12-13 사용자 요청, `titleMask.ts`)
      titleCard: () => createTitleCard(TUNED.titleCard, { texture: titleImage, mask: () => titleMask?.texture ?? null }),
    },
    true,
  );
  // 레트로 열화 + 필름 룩 (2026-12-13 사용자 요청): 기본 체인 끝에 둔다. 주소에 `?retro=off`면 뺀다.
  // 주소에 `?post=off`면 제목 카드만 남기고 후처리를 모두 뺀다 (2026-12-14 사용자 요청: 성능 비교).
  const search = typeof location === 'undefined' ? '' : location.search;
  // 움직임 줄이기면 그레인·떨림·트래킹 띠·줄 흔들림을 멈춘다 (시각 0, 트래킹 띠는 화면 밖).
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const passes = () => {
    const order = withoutPost(withoutRetro(TUNED.post.chain, search), search);
    for (const name of HOME_PASS_OPTIONS) HOME_TUNING.setActive(name, order.includes(name));
    return list.update(order);
  };
  const chain = new ScreenPassChain(passes());
  // 디퍼드 렌더링 시험 (2026-12-14 사용자 요청, docs/lib/deferred.md): 주소에 `?deferred`가 있으면 켠다. 기본은 포워드 그대로다.
  const deferredWanted = deferredRequested(search);
  let deferred: DeferredRenderer | null = null;
  let deferredChecked = false;
  // 편집기에서 순서를 바꾸면 체인을 새 순서로 (빠진 모듈은 `update`가 지운다).
  const stop = HOME_TUNING.onChange(() => chain.setPasses(passes()), 'post', 'chain');

  const point = new Vector3();
  const bufferSize = new Vector2();
  const forward = new Vector3();
  const sharp = new Vector3();

  return {
    render(renderer, mainScene, camera, blurScale) {
      // 초점 구간: 카메라 시선 방향으로 잰 초점 점들의 가장 가까운·먼 거리를 초점 가운데 쪽으로 줄인다.
      camera.updateMatrixWorld();
      camera.getWorldDirection(forward);
      const center = point.copy(focus).sub(camera.position).dot(forward);
      let near = Infinity;
      let far = 0;
      for (let i = 0; i < focusPoints.length; i += 3) {
        point.set(focusPoints[i], focusPoints[i + 1], focusPoints[i + 2]).sub(camera.position);
        const distance = point.dot(forward);
        near = Math.min(near, distance);
        far = Math.max(far, distance);
      }
      const spread = TUNED.depthOfField.focusSpread;
      let from = center - (center - near) * spread;
      let to = center + (far - center) * spread;
      if (keepSharp) {
        const distance = keepSharp(sharp).sub(camera.position).dot(forward);
        from = Math.min(from, distance);
        to = Math.max(to, distance);
      }
      const depthOfField = list.get<DepthOfFieldPass>('depthOfField');
      depthOfField?.setFocus(Math.max(from, camera.near), to);
      depthOfField?.setBlurScale(blurScale);
      list.tick({ clock: still ? 0 : (performance.now() / 1000) % 1000, still });

      // 내부 해상도: 장면과 깊이를 읽는 앞 패스를 작게 그리고 제목 카드 앞에서 키운다 (2026-12-14 사용자 요청: GPU 줄이기).
      chain.renderScale = TUNED.post.renderScale;
      chain.upscaleSharpness = TUNED.post.sharpness;
      const target = chain.begin(renderer);
      if (deferredWanted && !deferredChecked) {
        deferredChecked = true;
        if (DeferredRenderer.supported(renderer)) deferred = new DeferredRenderer(deferredLighting());
        else console.warn('[deferred] 이 기기는 반정밀 실수 판에 그릴 수 없어 포워드로 그립니다');
      }
      // 프로파일러 구간 (docs/lib/profiler.md "구간 시간"): 끄면 그 일을 건너뛰어 화면에 앞 그림이 남는다.
      profiler.time('scene', () => {
        if (deferred) {
          deferred.render(renderer, mainScene, camera, target);
        } else {
          renderer.setRenderTarget(target);
          renderer.render(mainScene, camera);
        }
      });
      if (titleMask && list.get('titleCard')?.enabled) {
        profiler.time('mask', () => {
          // 가림 그림은 제목 카드 자리 안에서만 읽으니 그 안만 그린다.
          renderer.getDrawingBufferSize(bufferSize);
          const image = titleImage.image as { width?: number; height?: number } | null;
          const imageAspect = image?.width && image.height ? image.width / image.height : 3;
          titleMask.render(renderer, camera, titleCardRect(TUNED.titleCard, bufferSize.x / bufferSize.y, imageAspect));
        });
      }
      profiler.time('post', () => chain.end(renderer, camera));
    },
    dispose() {
      stop();
      titleMask?.dispose();
      deferred?.dispose();
      chain.dispose();
      list.dispose();
    },
  };
}

/** 주소의 `?deferred`(값이 없거나 `0`·`off`가 아닌 값)면 디퍼드로 그린다 */
export function deferredRequested(search: string): boolean {
  const params = new URLSearchParams(search);
  if (!params.has('deferred')) return false;
  const value = params.get('deferred')?.toLowerCase() ?? '';
  return value !== '0' && value !== 'off' && value !== 'false';
}
