/**
 * 편집기 편의 기능(docs/analysis/tuningEditor.md "편의 기능")의 순수 도우미:
 * 원문 파일 경로, 값 묶음(스냅숏) 옮기기, 프리셋 저장소, 화면 찍기 크기·자르기.
 * DOM에 의존하지 않아 테스트할 수 있다.
 */
import type { Tuning, TuningFile } from '../lib/tuning';

/** 저장소 기준 경로를 잇는다. `..`과 `.`을 풀고, 저장소 밖으로 나가면 null */
export function joinPath(base: string, relative: string): string | null {
  const parts: string[] = [];
  for (const part of `${base}/${relative}`.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}

/** 튜닝 파일(`src/content/meadow/tuning.json`) 옆의 원문 파일 경로 */
export const sourcePath = (tuningFile: string, file: string): string | null =>
  joinPath(tuningFile.split('/').slice(0, -1).join('/'), file);

/** Vite 개발 서버가 원문 파일을 편집기로 여는 주소 */
export const openInEditorUrl = (path: string): string => `/__open-in-editor?file=${encodeURIComponent(path)}`;

/**
 * 값 묶음을 튜닝에 넣는다. 모르는 페이지·키와 맞지 않는 값은 건너뛰고 그 수를 돌려준다.
 * `only`를 주면 그 페이지만 넣는다.
 */
export function applySnapshot(tuning: Tuning, file: TuningFile, only?: string): number {
  let skipped = 0;
  for (const [pageId, entries] of Object.entries(file)) {
    if (only !== undefined && pageId !== only) continue;
    if (!tuning.pageIds().includes(pageId)) {
      skipped += Object.keys(entries ?? {}).length;
      continue;
    }
    for (const [key, value] of Object.entries(entries ?? {})) {
      if (!(key in tuning.page(pageId).params)) {
        skipped++;
        continue;
      }
      try {
        tuning.set(pageId, key, value);
      } catch {
        skipped++;
      }
    }
  }
  return skipped;
}

/** 저장된 값(tuning.json에 있는 값)의 묶음 */
export function savedSnapshot(tuning: Tuning): TuningFile {
  const file: TuningFile = {};
  for (const pageId of tuning.pageIds()) {
    file[pageId] = {};
    for (const key of Object.keys(tuning.page(pageId).params)) {
      const value = tuning.savedOf(pageId, key);
      file[pageId][key] = Array.isArray(value) ? [...value] : value;
    }
  }
  return file;
}

/** 색 칸 중 바로(다시 불러오지 않고) 보이는 것의 키 */
export function flashableColors(tuning: Tuning, pageId: string): string[] {
  return Object.entries(tuning.page(pageId).params)
    .filter(([, param]) => param.type === 'color' && param.apply !== 'reload')
    .map(([key]) => key);
}

/** 깜빡일 때 넣는 색 (sRGB·선형 모두 눈에 띄는 자홍) */
export const FLASH_COLOR: readonly number[] = [1, 0, 1];

export interface Preset {
  /** 저장한 때 (ISO 문자열) */
  savedAt: string;
  values: TuningFile;
}

export type PresetBook = Record<string, Preset>;

/** localStorage와 같은 꼴의 저장소 (테스트에서는 가짜를 넘긴다) */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const presetKey = (contentId: string): string => `gameblog.tuningEditor.presets.${contentId}`;

/** 콘텐츠의 프리셋 목록. 저장소가 없거나 깨졌으면 빈 목록 */
export function readPresets(store: KeyValueStore | null, contentId: string): PresetBook {
  try {
    const raw = store?.getItem(presetKey(contentId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const book: PresetBook = {};
    for (const [name, preset] of Object.entries(parsed as Record<string, unknown>)) {
      const p = preset as Partial<Preset> | null;
      if (p && typeof p === 'object' && p.values && typeof p.values === 'object') {
        book[name] = { savedAt: String(p.savedAt ?? ''), values: p.values };
      }
    }
    return book;
  } catch {
    return {};
  }
}

/** 프리셋 목록을 쓴다. 못 쓰면 false */
export function writePresets(store: KeyValueStore | null, contentId: string, book: PresetBook): boolean {
  try {
    if (!store) return false;
    store.setItem(presetKey(contentId), JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** 원본(w×h)에서 목표 비율로 가운데를 잘라 낼 부분 (`object-fit: cover`와 같다) */
export function coverCrop(width: number, height: number, targetWidth: number, targetHeight: number): CropRect {
  const target = targetWidth / targetHeight;
  if (width / height > target) {
    const sw = Math.round(height * target);
    return { sx: Math.round((width - sw) / 2), sy: 0, sw, sh: height };
  }
  const sh = Math.round(width / target);
  return { sx: 0, sy: Math.round((height - sh) / 2), sw: width, sh };
}

/** 미리 보기가 없을 때 찍는 크기 (home.md "미리 보기 최신화": 긴 변 900px 안팎) */
export const DEFAULT_SHOT = { width: 900, height: 600 } as const;

/** 찍은 그림 파일 이름: 메인 페이지의 미리 보기 이름(JPEG만), 없으면 콘텐츠 id */
export function shotName(contentId: string, previewImage: string | null): string {
  return previewImage && /\.jpe?g$/i.test(previewImage) ? previewImage : `${contentId}.jpg`;
}

interface ContentEntry {
  preview?: { image?: string };
  open?: { scene?: string; game?: string };
}

/** contents.json에서 콘텐츠의 미리 보기 그림 이름 */
export function previewImageOf(contents: { contents: readonly ContentEntry[] }, contentId: string): string | null {
  const entry = contents.contents.find((c) => c.open?.scene === contentId || c.open?.game === contentId);
  return entry?.preview?.image ?? null;
}

