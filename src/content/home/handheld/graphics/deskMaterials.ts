import type { ShaderMaterial } from 'three';
import { pbrLookSlot, presetLook, type PbrLookSlot } from '../../../../lib/shading';
import { TUNED } from '../tuning';

/**
 * 책상 소품의 재질 슬롯 (튜닝 `materials`의 `material` 값, docs/analysis/tuningEditor.md). 값은 처음 재질(`original`)이나
 * 공용 PBR 재질 프리셋 이름이고, 편집기의 오브젝트 모드에서 바꾼다. uniform만 바꾸므로 다시 만들지 않는다.
 */
export type DeskSlotKey = 'magazineCover' | 'magazinePages' | 'keyboardCase' | 'keyboardKeys' | 'mouseBody' | 'earphonesBody' | 'deskMatPrint' | 'calendarPaper';

/** 재질 슬롯 하나 (튜닝 키 → 그 재질들) */
export type DeskSlots = Partial<Record<DeskSlotKey, PbrLookSlot>>;

/** 지금 튜닝 값을 슬롯에 넣는다 */
export function applyDeskSlot(slot: PbrLookSlot, key: DeskSlotKey): void {
  slot.apply(presetLook(TUNED.materials[key]));
}

/** 재질들로 슬롯을 만들고 지금 튜닝 값을 넣는다 (저장된 프리셋이 처음부터 보인다) */
export function deskSlot(key: DeskSlotKey, ...materials: ShaderMaterial[]): PbrLookSlot {
  const slot = pbrLookSlot(...materials);
  applyDeskSlot(slot, key);
  return slot;
}
