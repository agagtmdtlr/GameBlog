/**
 * 소리 페이지(`kind: 'sound'`)의 미리 듣기. 콘텐츠가 페이지마다 들려줄 방법을 올리고, 편집기의 소리 탭이 "듣기" 단추로 보인다
 * (docs/tools/editor.md "소리"). 편집기는 콘텐츠의 소리 코드를 모른다. DOM·오디오에 의존하지 않는다.
 */
export interface SoundPreview {
  /** 단추 이름 */
  readonly label: string;
  readonly help?: string;
  /** 한 번 내는 소리 */
  play?(): void;
  /** 이어지는 소리: 켜 두는 동안 값을 바꾸면 바로 바뀌어 들린다. 장면 상태(선풍기·창·음악 켜짐)는 바꾸지 않는다 */
  hold?(on: boolean): void;
}

/** 페이지 id → 들려줄 것들. 첫 번째 `play`는 값을 고칠 때 저절로 들려주는 데도 쓴다 */
export type SoundPreviews = Readonly<Record<string, readonly SoundPreview[]>>;

const registry = new Map<string, SoundPreviews>();
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** 콘텐츠의 미리 듣기를 올린다. 내리는 함수를 돌려준다 */
export function registerSoundPreviews(content: string, previews: SoundPreviews): () => void {
  registry.set(content, previews);
  notify();
  return () => {
    if (registry.get(content) !== previews) return;
    registry.delete(content);
    notify();
  };
}

export const soundPreviewsOf = (content: string, page: string): readonly SoundPreview[] => registry.get(content)?.[page] ?? [];

/** 미리 듣기가 올라오거나 내려가면 부른다. 끊는 함수를 돌려준다 */
export function onSoundPreviewsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
