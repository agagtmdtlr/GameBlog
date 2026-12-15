/**
 * 추상화 보기가 여는 콘텐츠 (docs/tools/abstractView.md). 콘텐츠마다 등록부 파일 `objects.ts` 하나만 가져온다 (결정 L7, `src/layers.test.ts`).
 * 등록부는 `LAYOUT_CONTENT`(튜닝·편집 장면 id), `LAYOUT_LABEL`, `createLayoutScene()`을 낸다.
 */
import type { LayoutSceneView } from '../content/home/handheld/graphics/objects';

export type { LayoutSceneView };

export interface LayoutModule {
  readonly LAYOUT_CONTENT: string;
  readonly LAYOUT_LABEL: string;
  /** 장면을 짓기 전에 기다린다 (재질을 WebGPU판으로 짓는 준비) */
  ready(): Promise<void>;
  createLayoutScene(): LayoutSceneView;
}

/** 콘텐츠 id(`LAYOUT_CONTENT`) → 등록부. 여기 있는 콘텐츠의 편집기에 그래픽스·추상화 전환이 나온다 */
export const LAYOUT_CONTENTS: Readonly<Partial<Record<string, () => Promise<LayoutModule>>>> = {
  home: () => import('../content/home/handheld/graphics/objects'),
};
