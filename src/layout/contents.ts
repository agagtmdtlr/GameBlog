/**
 * 배치 앱이 여는 콘텐츠 (docs/tools/layoutApp.md). 콘텐츠마다 등록부 파일 `objects.ts` 하나만 가져온다 (결정 L7, `src/layers.test.ts`).
 * 등록부는 `LAYOUT_CONTENT`(튜닝·편집 장면 id), `LAYOUT_LABEL`, `createLayoutScene()`을 낸다.
 */
import type { LayoutAppContent } from '../lib/sceneObjects';
import type { LayoutSceneView } from '../content/home/handheld/graphics/objects';

export type { LayoutSceneView };

export interface LayoutModule {
  readonly LAYOUT_CONTENT: string;
  readonly LAYOUT_LABEL: string;
  /** 장면을 짓기 전에 기다린다 (재질을 WebGPU판으로 짓는 준비) */
  ready(): Promise<void>;
  createLayoutScene(): LayoutSceneView;
}

/**
 * 이름(`npm run edit -- <이름> --layout`, 주소 `?content=<이름>`) → 등록부. 이름은 콘텐츠 id(`LAYOUT_CONTENT`)와 같고,
 * `lib/sceneObjects`의 `LAYOUT_APP_CONTENTS`와 같은 목록이어야 한다 (타입이 강제한다).
 */
export const LAYOUT_CONTENTS: Readonly<Record<LayoutAppContent, () => Promise<LayoutModule>>> = {
  home: () => import('../content/home/handheld/graphics/objects'),
};

/** 주소의 `?content=` (없으면 메인 페이지) */
export const contentOf = (search: string): string => new URLSearchParams(search).get('content') ?? 'home';
