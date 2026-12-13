import { describe, expect, it } from 'vitest';
import { BackSide, BoxGeometry, DoubleSide, FrontSide, Group, Mesh, MeshBasicMaterial, Points, BufferGeometry } from 'three';
import { planPickPass } from './pixelPicker';

const box = (material = new MeshBasicMaterial()) => new Mesh(new BoxGeometry(), material);

describe('픽셀 고르기 계획', () => {
  it('메시는 가장 가까운 대상 뿌리의 번호를 받고, 대상이 아닌 불투명 메시는 0으로 가린다', () => {
    const root = new Group();
    const magazine = new Group();
    const cover = box();
    const page = box();
    magazine.add(cover, page);
    const handheld = new Group();
    const body = box();
    const button = new Group();
    const key = box();
    button.add(key);
    handheld.add(body, button);
    const wall = box();
    root.add(magazine, handheld, wall);
    // 단추 무리가 게임기 안의 다른 대상이면 단추 메시는 단추 번호다
    const plan = planPickPass(root, [
      { id: 'magazine', object: magazine },
      { id: 'handheld', object: handheld },
      { id: 'button', object: button },
    ]);
    const codeOf = (mesh: Mesh) => plan.meshes.find((m) => m.mesh === mesh)?.code;
    expect(codeOf(cover)).toBe(1);
    expect(codeOf(page)).toBe(1);
    expect(codeOf(body)).toBe(2);
    expect(codeOf(key)).toBe(3);
    expect(codeOf(wall)).toBe(0);
    expect(plan.hide).toEqual([]);
  });

  it('숨은 것은 건너뛰고, 대상이 아닌 반투명 메시·점은 숨기며, 대상은 반투명이어도 그린다', () => {
    const root = new Group();
    const glass = box(new MeshBasicMaterial({ transparent: true, opacity: 0.3 }));
    const cup = new Group();
    cup.add(glass);
    const glow = box(new MeshBasicMaterial({ transparent: true }));
    const dust = new Points(new BufferGeometry());
    const hidden = box();
    hidden.visible = false;
    const noColor = box(new MeshBasicMaterial({ colorWrite: false }));
    root.add(cup, glow, dust, hidden, noColor);
    const plan = planPickPass(root, [{ id: 'cup', object: cup }]);
    expect(plan.meshes.map((m) => [m.mesh, m.code])).toEqual([[glass, 1]]);
    expect(plan.hide).toEqual([glow, dust]);
  });

  it('userData.pickable이 false인 것은 대상 안에 있어도 숨긴다 (김 같은 효과 판)', () => {
    const root = new Group();
    const mug = new Group();
    const body = box();
    const steam = box(new MeshBasicMaterial({ transparent: true }));
    steam.userData.pickable = false;
    mug.add(body, steam);
    root.add(mug);
    const plan = planPickPass(root, [{ id: 'mug', object: mug }]);
    expect(plan.meshes.map((m) => [m.mesh, m.code])).toEqual([[body, 1]]);
    expect(plan.hide).toEqual([steam]);
  });

  it('면은 재질을 따르고, 여러 재질의 면이 다르면 양면이다', () => {
    const root = new Group();
    const front = box();
    const back = box(new MeshBasicMaterial({ side: BackSide }));
    const mixed = new Mesh(new BoxGeometry(), [new MeshBasicMaterial({ side: FrontSide }), new MeshBasicMaterial({ side: BackSide })]);
    root.add(front, back, mixed);
    const plan = planPickPass(root, [{ id: 'all', object: root }]);
    expect(plan.meshes.map((m) => m.side)).toEqual([FrontSide, BackSide, DoubleSide]);
    // 뿌리 자신이 대상이면 모두 그 번호다
    expect(plan.meshes.every((m) => m.code === 1)).toBe(true);
  });
});
