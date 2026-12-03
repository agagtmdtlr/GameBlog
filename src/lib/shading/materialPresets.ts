/**
 * 공용 재질 프리셋 (docs/plans/contentEditor.md "5.4", 결정 C6). 편집기의 오브젝트 모드에서 재질 슬롯에 고르는 목록이다.
 * 프리셋 = 스타일 + 표면 무늬 + 바탕색(선형)·거칠기·금속성. 표면 무늬를 고르면 무늬가 거칠기·금속성을 정한다 (`pbr.frag`).
 * 슬롯은 자기 스타일의 프리셋만 받는다 (스타일마다 정점 속성과 빛 환경이 달라서다). 지금은 PBR 프리셋만 있다.
 *
 * three.js 없이 수만 둔다: 콘텐츠의 `tuning.ts`(GPU 없음)와 편집기가 이름 목록을 읽는다.
 */
import { SURFACE_KINDS, type SurfaceKind } from './surfaceKinds';

export type MaterialStyle = 'pbr';

/** 재질의 보이는 값 (PBR uniform과 같은 뜻) */
export interface PbrLook {
  readonly baseColor: readonly [number, number, number];
  readonly roughness: number;
  readonly metallic: number;
  /** 표면 무늬 번호 (`SURFACE_KINDS`), 없으면 -1 */
  readonly surface: number;
}

export interface MaterialPreset {
  readonly label: string;
  readonly style: MaterialStyle;
  readonly surface: SurfaceKind | null;
  /** 선형 RGB */
  readonly baseColor: readonly [number, number, number];
  readonly roughness: number;
  readonly metallic: number;
}

/** 슬롯의 처음 재질 (콘텐츠가 만든 그대로). 기본값으로 두면 화면이 바뀌지 않는다 */
export const ORIGINAL_MATERIAL = 'original';

export const MATERIAL_PRESETS = {
  'paper.matte': { label: '종이 (무광)', style: 'pbr', surface: 'paper', baseColor: [0.8, 0.77, 0.7], roughness: 0.85, metallic: 0 },
  'paper.glossy': { label: '종이 (코팅)', style: 'pbr', surface: null, baseColor: [0.85, 0.85, 0.85], roughness: 0.25, metallic: 0 },
  'plastic.matte': { label: '플라스틱 (무광)', style: 'pbr', surface: 'plastic', baseColor: [0.62, 0.58, 0.5], roughness: 0.6, metallic: 0 },
  'plastic.glossy': { label: '플라스틱 (유광)', style: 'pbr', surface: 'glossyPlastic', baseColor: [0.62, 0.58, 0.5], roughness: 0.25, metallic: 0 },
  'plastic.black': { label: '검은 플라스틱', style: 'pbr', surface: 'plastic', baseColor: [0.025, 0.025, 0.03], roughness: 0.6, metallic: 0 },
  'metal.brushed': { label: '금속 (헤어라인)', style: 'pbr', surface: 'metal', baseColor: [0.75, 0.75, 0.77], roughness: 0.35, metallic: 1 },
  'metal.chrome': { label: '크롬', style: 'pbr', surface: null, baseColor: [0.9, 0.9, 0.92], roughness: 0.08, metallic: 1 },
  'metal.gold': { label: '금', style: 'pbr', surface: null, baseColor: [1, 0.77, 0.34], roughness: 0.25, metallic: 1 },
  'wood.light': { label: '밝은 나무', style: 'pbr', surface: 'wood', baseColor: [0.55, 0.38, 0.22], roughness: 0.6, metallic: 0 },
  'wood.dark': { label: '짙은 나무', style: 'pbr', surface: 'wood', baseColor: [0.18, 0.09, 0.04], roughness: 0.6, metallic: 0 },
  fabric: { label: '천', style: 'pbr', surface: 'fabric', baseColor: [0.35, 0.3, 0.45], roughness: 0.9, metallic: 0 },
  stone: { label: '돌', style: 'pbr', surface: 'stone', baseColor: [0.45, 0.44, 0.42], roughness: 0.8, metallic: 0 },
  clay: { label: '도자기 흙', style: 'pbr', surface: 'clay', baseColor: [0.6, 0.35, 0.25], roughness: 0.7, metallic: 0 },
} as const satisfies Record<string, MaterialPreset>;

export type MaterialPresetId = keyof typeof MATERIAL_PRESETS;

const PRESETS: Readonly<Record<string, MaterialPreset>> = MATERIAL_PRESETS;

/** 그 스타일의 슬롯이 고를 수 있는 이름 (처음 재질이 맨 앞) */
export function materialOptions(style: MaterialStyle): string[] {
  return [ORIGINAL_MATERIAL, ...Object.keys(PRESETS).filter((id) => PRESETS[id].style === style)];
}

/** 이름의 보이는 이름 (모르면 이름 그대로) */
export const materialLabel = (id: string): string => (id === ORIGINAL_MATERIAL ? '처음 재질' : (PRESETS[id]?.label ?? id));

/** 프리셋의 보이는 값. 처음 재질이나 모르는 이름이면 `null` */
export function presetLook(id: string): PbrLook | null {
  const preset = PRESETS[id];
  if (!preset) return null;
  return {
    baseColor: preset.baseColor,
    roughness: preset.roughness,
    metallic: preset.metallic,
    surface: preset.surface === null ? -1 : SURFACE_KINDS[preset.surface],
  };
}
