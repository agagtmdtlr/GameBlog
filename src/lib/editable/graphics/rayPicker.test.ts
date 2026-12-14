import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera } from 'three';
import { RayPicker } from './rayPicker';

const box = (z: number, material = new MeshBasicMaterial()) => {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.position.z = z;
  return mesh;
};

function scene() {
  const root = new Group();
  const front = new Group();
  const back = new Group();
  front.add(box(-3));
  back.add(box(-6));
  root.add(front, back);
  root.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(50, 1, 0.1, 50);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return { root, front, back, camera };
}

describe('광선 고르기 (WebGPU 길)', () => {
  it('가운데 점에서 앞에서 뒤로 대상 id를 모은다', () => {
    const { root, front, back, camera } = scene();
    const targets = [
      { id: 'front', object: front },
      { id: 'back', object: back },
    ];
    const picker = new RayPicker();
    expect(picker.pick(root, camera, targets, 0, 0)).toEqual(['front']);
    expect(picker.pick(root, camera, targets, 0, 0, 2)).toEqual(['front', 'back']);
    expect(picker.pick(root, camera, targets, 0.9, 0.9, 2)).toEqual([]);
  });

  it('대상이 아닌 불투명 메시가 앞을 가리면 그 뒤는 고르지 않는다', () => {
    const { root, back, camera } = scene();
    const wall = box(-3);
    root.add(wall);
    root.updateMatrixWorld(true);
    const picker = new RayPicker();
    expect(picker.pick(root, camera, [{ id: 'back', object: back }], 0, 0, 2)).toEqual([]);
  });

  it('숨은 대상과 범위 밖 점은 비어 있다', () => {
    const { root, front, camera } = scene();
    front.visible = false;
    const picker = new RayPicker();
    expect(picker.pick(root, camera, [{ id: 'front', object: front }], 0, 0)).toEqual([]);
    front.visible = true;
    expect(picker.pick(root, camera, [{ id: 'front', object: front }], 2, 0)).toEqual([]);
  });
});
