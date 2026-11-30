/**
 * 튜닝: 콘텐츠(씬·미니 게임)의 셰이더 값을 셰이더 페이지별로 모은 공용 모듈 (docs/analysis/tuningEditor.md).
 * 값은 콘텐츠 폴더의 `tuning.json`에, 종류·범위는 콘텐츠의 `tuning.ts` 스키마에 둔다.
 * 배포 빌드에서는 그냥 JSON을 읽은 값이고, 개발 서버의 편집기(`src/editor/`)가 등록부로 찾아 값을 바꾸고 저장한다.
 */
import type { ShaderPages } from './schema';
import { applyValues, browserStore, readLocal } from './local';
import { Tuning } from './tuning';

export * from './schema';
export { Tuning, type TuningChange, type TuningFile, type TuningListener } from './tuning';
export * from './local';

/**
 * 값을 어디에 남기나. 개발 서버는 콘텐츠 폴더의 `tuning.json` 파일(`tools/tuning/`),
 * 배포 사이트는 보는 사람의 브라우저(`local.ts`)다 (2026-11-30 사용자 결정).
 */
export const TUNING_SAVES_TO: 'file' | 'browser' = import.meta.env.DEV ? 'file' : 'browser';

const registry = new Map<string, Tuning>();
const registryListeners = new Set<() => void>();

/**
 * 콘텐츠의 튜닝을 만들고 등록부에 올린다. 같은 콘텐츠 id로 다시 만들면 바꾼다 (모듈 다시 불러오기).
 *
 * ```ts
 * import saved from './tuning.json';
 * export const TUNING = defineTuning('meadow', 'src/content/meadow/tuning.json', {
 *   grass: { label: '잔디', files: ['shaders/grass.vert', 'shaders/grass.frag'], params: {
 *     saturation: { type: 'number', default: 0.7, min: 0, max: 1, group: '잎' },
 *   } },
 * }, saved);
 * TUNING.values.grass.saturation; // 0.7
 * ```
 */
export function defineTuning<const P extends ShaderPages>(content: string, file: string, pages: P, saved: unknown): Tuning<P> {
  const tuning = new Tuning(content, file, pages, saved);
  if (tuning.problems.length > 0) {
    console.warn(`튜닝 ${content} (${file}):\n  ${tuning.problems.join('\n  ')}`);
  }
  // 배포 사이트: 보는 사람이 바꿔 기억해 둔 값을 콘텐츠가 값을 읽기 전에 넣는다 (`reload` 값도 이때 들어간다).
  if (TUNING_SAVES_TO === 'browser') applyValues(tuning as unknown as Tuning, readLocal(browserStore(), content));
  registry.set(content, tuning as unknown as Tuning);
  for (const listener of registryListeners) listener();
  return tuning;
}

/** 콘텐츠 id(`?scene=`, `?game=` 값)로 튜닝을 찾는다. */
export const findTuning = (content: string): Tuning | undefined => registry.get(content);

/** 등록된 튜닝 전부 (등록한 순서) */
export const listTunings = (): Tuning[] => [...registry.values()];

/** 등록부가 바뀌면 부른다. 끊는 함수를 돌려준다. */
export function onTuningsChanged(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}
