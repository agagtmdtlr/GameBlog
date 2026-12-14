import { DoubleSide, type Material, type Mesh, type Object3D, type Side } from 'three';
import { MAX_PICK_CODE } from '../pick';

/**
 * 편집기 고르기의 계획 (docs/tools/editor/objects.md "화면에서 고르기", 결정 C5). 콘텐츠가 편집 대상마다 뿌리 오브젝트를 주면,
 * 그 아래 메시에 번호(대상 차례 + 1)를 매긴다. 대상이 아닌 불투명 메시는 번호 0으로 뒤를 가리고, 반투명·선·점·스프라이트는 건너뛴다.
 * 실제 고르기는 `rayPicker.ts`(광선)가 이 계획으로 한다.
 */

/** 고를 수 있는 것 하나: 편집 대상 id와 그 뿌리 오브젝트 (아래 메시가 모두 이 id다. 뿌리가 겹치면 가까운 뿌리가 이긴다) */
export interface PickTarget {
  readonly id: string;
  readonly object: Object3D;
}

/** 한 번 고르기에서 그릴 메시와 번호 (0은 가리기만), 숨길 오브젝트 */
export interface PickPlan {
  readonly meshes: readonly { readonly mesh: Mesh; readonly code: number; readonly side: Side }[];
  readonly hide: readonly Object3D[];
}

const visibleMaterials = (mesh: Mesh): Material[] =>
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).filter((m) => m && m.visible !== false && m.colorWrite !== false);

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;
const isOtherDrawable = (object: Object3D) => {
  const o = object as Object3D & { isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
  return o.isLine === true || o.isPoints === true || o.isSprite === true;
};

/**
 * 고르기 한 번의 계획: `root` 아래 보이는 것 중 무엇을 몇 번으로 그리고 무엇을 숨길지 (three.js 객체만 보고 GPU는 쓰지 않는다).
 * 대상 번호는 `targets` 차례 + 1이고, 메시는 가장 가까운 대상 뿌리 조상의 번호를 받는다.
 */
export function planPickPass(root: Object3D, targets: readonly PickTarget[]): PickPlan {
  if (targets.length > MAX_PICK_CODE) throw new Error(`고를 수 있는 것은 ${MAX_PICK_CODE}개까지`);
  const codes = new Map<Object3D, number>();
  targets.forEach((target, i) => codes.set(target.object, i + 1));
  const codeOf = (object: Object3D): number => {
    for (let at: Object3D | null = object; at; at = at === root ? null : at.parent) {
      const code = codes.get(at);
      if (code !== undefined) return code;
    }
    return 0;
  };
  const meshes: { mesh: Mesh; code: number; side: Side }[] = [];
  const hide: Object3D[] = [];
  root.traverseVisible((object) => {
    // 고르지 않는 효과(김 같은 반투명 판)는 대상 안에 있어도 숨겨 뒤의 것을 고른다
    if (object.userData.pickable === false && (isMesh(object) || isOtherDrawable(object))) {
      hide.push(object);
      return;
    }
    if (isMesh(object)) {
      const materials = visibleMaterials(object);
      if (materials.length === 0) return;
      const code = codeOf(object);
      // 대상이 아닌 것은 불투명할 때만 가린다 (빛줄기·유리 같은 반투명 겹은 지나간다)
      if (code === 0 && materials.every((m) => m.transparent)) {
        hide.push(object);
        return;
      }
      const sides = new Set(materials.map((m) => m.side));
      const side = sides.size === 1 ? materials[0].side : DoubleSide;
      meshes.push({ mesh: object, code, side });
    } else if (isOtherDrawable(object)) {
      hide.push(object);
    }
  });
  return { meshes, hide };
}
