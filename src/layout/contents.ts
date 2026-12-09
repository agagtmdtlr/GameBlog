/**
 * 배치 앱이 여는 콘텐츠 (docs/analysis/layoutApp.md). 콘텐츠마다 등록부 파일 `objects.ts` 하나만 가져온다 (결정 L7, `src/layers.test.ts`).
 * 등록부는 `LAYOUT_CONTENT`(튜닝·편집 장면 id), `LAYOUT_LABEL`, `createLayoutScene()`을 낸다.
 */
import type { LayoutSceneView } from '../home/handheld/graphics/objects';

export type { LayoutSceneView };

export interface LayoutModule {
  readonly LAYOUT_CONTENT: string;
  readonly LAYOUT_LABEL: string;
  createLayoutScene(): LayoutSceneView;
}

/** 이름(`npm run layout -- <이름>`, 주소 `?content=<이름>`) → 등록부 */
export const LAYOUT_CONTENTS: Readonly<Record<string, () => Promise<LayoutModule>>> = {
  home: () => import('../home/handheld/graphics/objects'),
};

/** 주소의 `?content=` (없으면 메인 페이지) */
export const contentOf = (search: string): string => new URLSearchParams(search).get('content') ?? 'home';
