import type { Material } from 'three';
import type { PbrLook, PbrOptions } from '../../../../lib/shading';

/**
 * 메인 페이지의 공용 PBR 재질 만들기 (TSL판). 장면을 짓기 전에 `usePbrBackend()`를 기다린다: TSL판 모듈은 그때 내려받는다.
 * 파츠는 `createPbrNodeMaterial`을 직접 부르지 않고 `pbr`을 부른다.
 */
export type PbrMaterial = Material;

type NodeModule = typeof import('../../../../lib/shading/node');

/** 메인 페이지가 직접 짠 TSL 셰이더들 (`../../shaders/*.ts`) */
interface HomeNodeShaders {
  readonly outside: typeof import('../../shaders/outside');
  readonly dust: typeof import('../../shaders/dust');
  readonly steam: typeof import('../../shaders/steam');
  readonly windowMask: typeof import('../../shaders/windowMask');
  readonly crt: typeof import('../../shaders/crt');
  readonly screenPasses: typeof import('../../shaders/screenPasses');
}

let nodeModule: NodeModule | null = null;
let shaderModules: HomeNodeShaders | null = null;

/** TSL판 모듈을 내려받는다. 장면을 짓기 전에 기다린다 */
export async function usePbrBackend(): Promise<void> {
  // 모듈을 한꺼번에 내려받는다 (하나씩 기다리면 왕복이 쌓인다)
  const [node, outside, dust, steam, windowMask, crt, screenPasses] = await Promise.all([
    import('../../../../lib/shading/node'),
    import('../../shaders/outside'),
    import('../../shaders/dust'),
    import('../../shaders/steam'),
    import('../../shaders/windowMask'),
    import('../../shaders/crt'),
    import('../../shaders/screenPasses'),
  ]);
  nodeModule ??= node;
  shaderModules ??= { outside, dust, steam, windowMask, crt, screenPasses };
}

const NOT_READY = 'usePbrBackend()를 먼저 기다려야 한다';

/**
 * 공용 PBR 재질. 표면 무늬 코드는 `surface`를 정한 재질에만 든다. 정점 정적 묶음이 쓰는 구운 좌표 쌍둥이는 묶음 쪽이 만든다 (`lib/shading/batching`).
 * 재질 슬롯(`pbrLook`, 튜닝 `materials`)에 넣을 재질은 `pbrSlotted`로 만든다.
 */
export function pbr(options: PbrOptions): PbrMaterial {
  if (!nodeModule) throw new Error(NOT_READY);
  return nodeModule.createPbrNodeMaterial(options);
}

/**
 * 재질 슬롯(`deskSlot`)에 넣을 PBR 재질. 슬롯이 프리셋의 표면 무늬를 켤 수 있게 무늬 코드를 항상 넣는다 (`switchableSurface`).
 * 무늬 코드는 재질마다 셰이더를 크게 키워 로딩이 느려지므로(2026-12-15 휴대폰 트레이스, 소품 전체에 넣으면 컴파일이 약 3분의 1 더 걸렸다)
 * 슬롯이 있는 소품에만 쓴다.
 */
export function pbrSlotted(options: PbrOptions): PbrMaterial {
  if (!nodeModule) throw new Error(NOT_READY);
  return nodeModule.createPbrNodeMaterial(options, { switchableSurface: true });
}

/** 재질 슬롯 (편집기의 재질 바꾸기) */
export function pbrLook(...materials: PbrMaterial[]): { apply(look: PbrLook | null): void } {
  if (!nodeModule) throw new Error(NOT_READY);
  return nodeModule.pbrNodeLookSlot(...(materials as Parameters<NodeModule['pbrNodeLookSlot']>));
}

/** 메인 페이지의 직접 짠 TSL 셰이더 모듈. `usePbrBackend()`를 먼저 기다려야 한다 */
export function homeNodeShaders(): HomeNodeShaders {
  if (!shaderModules) throw new Error(NOT_READY);
  return shaderModules;
}

/** TSL판 공용 모듈 (`lib/shading/node`). `usePbrBackend()`를 먼저 기다려야 한다 */
export function pbrNodeModule(): NodeModule {
  if (!nodeModule) throw new Error(NOT_READY);
  return nodeModule;
}
