import type { Material } from 'three';
import { createPbrMaterial, pbrLookSlot, type PbrLookSlot, type PbrOptions } from '../../../../lib/shading';
import type { PbrLook } from '../../../../lib/shading';

/**
 * 메인 페이지의 공용 PBR 재질 만들기. 백엔드(`'webgl'` GLSL판, `'webgpu'` TSL판)를 보고 알맞은 재질을 만든다
 * (docs/plans/webgpu.md 단계 8a). 파츠는 `createPbrMaterial`을 직접 부르지 않고 `pbr`을 부른다.
 * 기본은 `'webgl'`이다. `'webgpu'`로 바꾸려면 장면을 짓기 전에 `usePbrBackend('webgpu')`를 기다린다 (TSL판 모듈은 그때 내려받는다:
 * WebGL로 여는 사람의 번들에 `three/webgpu`가 들지 않게 한다).
 */
export type PbrMaterial = Material;

type NodeModule = typeof import('../../../../lib/shading/node');

/** 메인 페이지가 직접 짠 TSL 셰이더들 (`../../shaders/*.ts`, 단계 8b). `'webgpu'`로 바꿀 때 함께 내려받는다 */
interface HomeNodeShaders {
  readonly outside: typeof import('../../shaders/outside');
  readonly dust: typeof import('../../shaders/dust');
  readonly steam: typeof import('../../shaders/steam');
  readonly windowMask: typeof import('../../shaders/windowMask');
  readonly crt: typeof import('../../shaders/crt');
  readonly screenPasses: typeof import('../../shaders/screenPasses');
}

let backend: 'webgl' | 'webgpu' = 'webgl';
let nodeModule: NodeModule | null = null;
let shaderModules: HomeNodeShaders | null = null;

/** 이 뒤에 만드는 재질의 백엔드를 정한다. `'webgpu'`면 TSL판 모듈을 내려받은 뒤 돌아온다 */
export async function usePbrBackend(next: 'webgl' | 'webgpu'): Promise<void> {
  if (next === 'webgpu') {
    nodeModule ??= await import('../../../../lib/shading/node');
    shaderModules ??= { outside: await import('../../shaders/outside'), dust: await import('../../shaders/dust'),
      steam: await import('../../shaders/steam'),
      windowMask: await import('../../shaders/windowMask'),
      crt: await import('../../shaders/crt'),
      screenPasses: await import('../../shaders/screenPasses'),
    };
  }
  backend = next;
}

/** 지금 백엔드 */
export const pbrBackend = (): 'webgl' | 'webgpu' => backend;

/**
 * 공용 PBR 재질. WebGPU 길은 재질 슬롯(`pbrLook`)이 표면 무늬를 켤 수 있게 무늬 코드를 항상 넣는다 (`switchableSurface`).
 * 정점 정적 묶음이 쓰는 구운 좌표 쌍둥이는 묶음 쪽이 만든다 (`lib/shading/batching`).
 */
export function pbr(options: PbrOptions): PbrMaterial {
  if (backend === 'webgpu') {
    if (!nodeModule) throw new Error('usePbrBackend(\'webgpu\')를 먼저 기다려야 한다');
    return nodeModule.createPbrNodeMaterial(options, { switchableSurface: true });
  }
  return createPbrMaterial(options);
}

/** 재질 슬롯 (편집기의 재질 바꾸기): 같은 백엔드로 만든 재질만 받는다 */
export function pbrLook(...materials: PbrMaterial[]): { apply(look: PbrLook | null): void } {
  if (backend === 'webgpu') {
    if (!nodeModule) throw new Error('usePbrBackend(\'webgpu\')를 먼저 기다려야 한다');
    return nodeModule.pbrNodeLookSlot(...(materials as Parameters<NodeModule['pbrNodeLookSlot']>));
  }
  return pbrLookSlot(...(materials as Parameters<typeof pbrLookSlot>)) satisfies PbrLookSlot;
}

/** 메인 페이지의 직접 짠 TSL 셰이더 모듈 (백엔드가 `'webgpu'`일 때만). `usePbrBackend('webgpu')`를 먼저 기다려야 한다 */
export function homeNodeShaders(): HomeNodeShaders {
  if (!shaderModules) throw new Error('usePbrBackend(\'webgpu\')를 먼저 기다려야 한다');
  return shaderModules;
}

/** TSL판 공용 모듈 (`lib/shading/node`, 백엔드가 `'webgpu'`일 때만). `usePbrBackend('webgpu')`를 먼저 기다려야 한다 */
export function pbrNodeModule(): NodeModule {
  if (!nodeModule) throw new Error('usePbrBackend(\'webgpu\')를 먼저 기다려야 한다');
  return nodeModule;
}
