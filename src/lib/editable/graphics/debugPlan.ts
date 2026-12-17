import { AdditiveBlending, type Material, type Object3D } from 'three';
import type { Vec3 } from '../pick';
import type { RenderMode } from '..';

/** 편집기 렌더 모드에서 무엇을 어떻게 그릴지 (`debugView.ts`). GPU 없이 시험한다 */

/** 메시 하나를 이 모드에서 어떻게 그릴지 */
export type DebugDraw = 'keep' | 'hide' | 'swap';

/** 노드 재질의 정점 노드 (three.js `NodeMaterial`) */
export type DebugMaterial = Material & { positionNode?: unknown; vertexNode?: unknown };

/** 그리는 방식을 고른다 (GPU 없이 시험한다) */
export function planDebugDraw(object: Object3D, mode: RenderMode): DebugDraw {
  const kind = object as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; material?: Material | Material[] };
  if (mode === 'lit') return 'keep';
  if (mode === 'lighting') return kind.isPoints ? 'hide' : 'keep';
  if (!kind.isMesh || !kind.material) return kind.isPoints || kind.isLine || kind.isSprite ? 'hide' : 'keep';
  if (object.userData.layoutHidden) return 'hide';
  const materials = Array.isArray(kind.material) ? kind.material : [kind.material];
  if (materials.some((m) => m.blending === AdditiveBlending || (m as DebugMaterial).vertexNode)) return 'hide';
  return 'swap';
}

/** 표시 색: 가장 큰 성분을 1로 맞춘다 (세기가 커도 색이 보이게) */
export function debugLightColor(color: Vec3): Vec3 {
  const peak = Math.max(color[0], color[1], color[2]);
  return peak > 0 ? [color[0] / peak, color[1] / peak, color[2] / peak] : [0.3, 0.3, 0.3];
}
