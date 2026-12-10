import type { ContentDefinition } from '../runtime/content';
import { meadowContent } from './meadow';
import { holoContent } from './spheres/holo';
import { spheresContent } from './spheres';
import { sponzaContent } from './sponza';

/**
 * 콘텐츠 층이 내놓는 콘텐츠 목록 (등록부). 새 콘텐츠는 `content/<id>/index.ts`에 `ContentDefinition`을 만들고 여기에 더한다.
 * 주소에 `?content=<id>`가 있으면 그 콘텐츠로 시작한다 (없으면 메인 페이지, `src/home/`). 첫째는 id를 찾지 못했을 때 쓴다.
 */
export const CONTENTS: readonly ContentDefinition[] = [meadowContent, spheresContent, sponzaContent, holoContent];

/** `id`의 콘텐츠. 없으면 기본 콘텐츠 */
export function findContent(id: string | null): ContentDefinition {
  return CONTENTS.find((content) => content.id === id) ?? CONTENTS[0];
}
