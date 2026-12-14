import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Matrix4 as Matrix, Mesh, Vector3 } from 'three';
import { createPbrNodeMaterial, pbrNodeInfo, pbrNodeLookSlot } from './pbrNodeMaterial';
import { createWearTexture } from '../../wear';
import { StaticBatcher } from '../../batching/staticBatcher';
import { presetLook } from '../../materialPresets';

const LIGHT = { lightDir: new Vector3(0.3, 0.8, 0.5).normalize() };

describe('PBR TSL판 (3c: 표면 무늬·해진 느낌·슬롯·묶음)', () => {
  it('표면 무늬와 해진 느낌, 값이 아직 없는 공유 텍스처를 받아 만든다', () => {
    const wear = createWearTexture(16);
    expect(() => createPbrNodeMaterial({ ...LIGHT, surface: 3 })).not.toThrow();
    expect(() => createPbrNodeMaterial({ ...LIGHT, wear: { map: wear, weights: [0.5, 0.2, 0.3, 0.4], edge: 0.1 } })).not.toThrow();
    expect(() => createPbrNodeMaterial({ ...LIGHT, wear: { map: wear, weights: [0.5, 0, 0, 0], uvScale: 3 } })).not.toThrow();
    const empty = { value: null };
    expect(() => createPbrNodeMaterial({ ...LIGHT, envMap: empty, shadow: { texture: empty, matrix: new Matrix(), texel: 1 / 512 } as never })).not.toThrow();
  });

  it('슬롯이 보이는 값을 넣고 처음 재질로 되돌린다', () => {
    const material = createPbrNodeMaterial({ ...LIGHT, baseColor: [0.2, 0.3, 0.4], surface: -1 }, { switchableSurface: true });
    const slot = pbrNodeLookSlot(material);
    const info = pbrNodeInfo(material)!;
    expect(info.look.on.value).toBe(0);
    slot.apply(presetLook('wood.dark'));
    expect(info.look.on.value).toBe(1);
    expect(info.look.surface.value).toBe(presetLook('wood.dark')!.surface);
    expect(info.look.baseColor.value.toArray()).toEqual([...presetLook('wood.dark')!.baseColor]);
    slot.apply(null);
    expect(info.look.on.value).toBe(0);
  });

  it('정적 묶음은 물체 좌표를 쓰는 재질에만 구운 좌표를 읽는 쌍둥이를 쓰고, 값 uniform은 나눠 쓴다', () => {
    const textured = createPbrNodeMaterial({ ...LIGHT, surface: 1 });
    const plain = createPbrNodeMaterial({ ...LIGHT });
    const root = new Group();
    const geometry = new BoxGeometry();
    const place = (material: typeof plain, x: number, y: number) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, 0);
      return mesh;
    };
    const a = [0, 1].map((i) => place(textured, i, 0));
    const b = [0, 1].map((i) => place(plain, i, 2));
    root.add(...a, ...b);
    root.updateMatrixWorld(true);
    const batcher = new StaticBatcher(root, { settleFrames: 1 });
    for (let i = 0; i < 4; i++) batcher.update();
    const drawn: Mesh[] = [];
    root.traverseVisible((o) => o instanceof Mesh && drawn.push(o));
    expect(drawn).toHaveLength(2);
    const twin = drawn.find((m) => m.geometry.getAttribute('aLocalPos'))!;
    expect(twin).toBeDefined();
    expect(twin.material).not.toBe(textured);
    expect(pbrNodeInfo(twin.material)!.look).toBe(pbrNodeInfo(textured)!.look);
    expect(pbrNodeInfo(twin.material)!.build.bakedLocal).toBe(true);
    expect(drawn.find((m) => m !== twin)!.material).toBe(plain);
  });
});
