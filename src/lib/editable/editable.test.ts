import { describe, expect, it, vi } from 'vitest';
import { Box3, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import {
  boxCorners,
  boxSize,
  defineEditScene,
  findEditScene,
  hitsAlongRay,
  invert4,
  multiply4,
  rayHitsBounds,
  nextPick,
  onEditScenesChanged,
  projectBoxEdges,
  rayFromScreen,
  rayHitsBox,
  type Aabb,
  type EditScene,
} from '.';

/** 원점을 +z에서 보는 카메라의 투영 × 뷰 행렬 (three.js로 만들어 같은 꼴인지 본다) */
function viewProjectionOf(position: [number, number, number], target: [number, number, number] = [0, 0, 0]) {
  const camera = new PerspectiveCamera(40, 1.5, 0.1, 100);
  camera.position.set(...position);
  camera.lookAt(...target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  return { camera, elements: new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements };
}

const box = (min: [number, number, number], max: [number, number, number]): Aabb => ({ min, max });

describe('고르기 계산', () => {
  it('역행렬은 three.js와 같다', () => {
    const { elements } = viewProjectionOf([1, 2, 5]);
    const ours = invert4(elements)!;
    const theirs = new Matrix4().fromArray(elements).invert().elements;
    ours.forEach((v, i) => expect(v).toBeCloseTo(theirs[i], 6));
    expect(invert4(new Array(16).fill(0))).toBeNull();
  });

  it('화면 가운데 광선은 카메라에서 바라보는 곳으로 간다', () => {
    const { camera, elements } = viewProjectionOf([0, 0, 5]);
    const ray = rayFromScreen(elements, 0, 0)!;
    expect(ray.direction[2]).toBeCloseTo(-1, 6);
    expect(ray.origin[2]).toBeCloseTo(5 - camera.near, 4);
  });

  it('화면의 한 점에서 나간 광선은 그 점에 투영되는 물체를 지난다', () => {
    const { elements } = viewProjectionOf([2, 3, 6], [0, 0.5, 0]);
    const point = new Vector3(0.7, -0.4, 1.1);
    const ndc = point.clone().applyMatrix4(new Matrix4().fromArray(elements));
    const ray = rayFromScreen(elements, ndc.x, ndc.y)!;
    const toPoint = point.clone().sub(new Vector3(...ray.origin));
    const along = toPoint.dot(new Vector3(...ray.direction));
    expect(toPoint.length() - along).toBeLessThan(1e-6);
  });

  it('광선과 상자: 닿는 거리, 안에서 시작, 비껴감, 두께 0', () => {
    const ray = { origin: [0, 0, 10] as const, direction: [0, 0, -1] as const };
    expect(rayHitsBox(ray, box([-1, -1, -1], [1, 1, 1]))).toBeCloseTo(9);
    expect(rayHitsBox(ray, box([2, 2, -1], [3, 3, 1]))).toBeNull();
    expect(rayHitsBox(ray, box([-1, -1, 9], [1, 1, 11]))).toBe(0);
    expect(rayHitsBox(ray, box([-1, -1, 12], [1, 1, 13]))).toBeNull();
    // 바닥 판처럼 두께가 0인 상자
    expect(rayHitsBox(ray, box([-1, -1, 0], [1, 1, 0]))).toBeCloseTo(10, 3);
  });

  it('닿는 것을 가까운 것부터 늘어놓고, 다시 누르면 뒤의 것을 고른다', () => {
    const ray = { origin: [0, 0, 10] as const, direction: [0, 0, -1] as const };
    const boxes = new Map<string, Aabb | null>([
      ['desk', box([-5, -5, -0.1], [5, 5, 0])],
      ['magazine', box([-1, -1, 0], [1, 1, 0.05])],
      ['hidden', null],
      ['far', box([3, 3, 0], [4, 4, 1])],
    ]);
    const hits = hitsAlongRay(ray, boxes);
    expect(hits).toEqual(['magazine', 'desk']);
    expect(nextPick(hits, null)).toBe('magazine');
    expect(nextPick(hits, 'magazine')).toBe('desk');
    expect(nextPick(hits, 'desk')).toBe('magazine');
    expect(nextPick(hits, 'far')).toBe('magazine');
    expect(nextPick([], 'desk')).toBeNull();
  });

  it('상자 모서리를 화면 픽셀로 옮기고, 카메라 뒤 모서리는 뺀다', () => {
    const { elements } = viewProjectionOf([0, 0, 5]);
    const lines = projectBoxEdges(box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]), elements, 300, 200);
    expect(lines).toHaveLength(12);
    for (const [x0, y0, x1, y1] of lines) {
      for (const x of [x0, x1]) expect(x > 0 && x < 300).toBe(true);
      for (const y of [y0, y1]) expect(y > 0 && y < 200).toBe(true);
    }
    // 카메라(z=5)를 가로지르는 상자: 뒤쪽 꼭짓점이 든 모서리는 빠진다
    expect(projectBoxEdges(box([-0.5, -0.5, 4], [0.5, 0.5, 6]), elements, 300, 200).length).toBeLessThan(12);
  });

  it('제 좌표 상자 + 행렬: 기운 판 위의 얇은 상자를 몸에 붙게 고른다', () => {
    // x축으로 60도 기운 판 위, 판 좌표 z 0~0.05의 얇은 판
    const tilt = new Matrix4().makeRotationX(-Math.PI / 3).setPosition(0, 0, -1);
    const thin = { min: [-1, -1, 0] as const, max: [1, 1, 0.05] as const, matrix: tilt.elements };
    const center = new Vector3(0, 0, 0.025).applyMatrix4(tilt);
    const origin = center.clone().add(new Vector3(0, 0, 10));
    const ray = { origin: origin.toArray(), direction: [0, 0, -1] as const };
    const distance = rayHitsBounds(ray, thin)!;
    // 판을 지나는 거리는 월드 거리다 (가운데 근처에서 닿는다)
    expect(Math.abs(distance - 10)).toBeLessThan(0.1);
    // 같은 판을 월드 축 상자로 감싸면 훨씬 두껍다
    const world = new Box3(new Vector3(-1, -1, 0), new Vector3(1, 1, 0.05)).applyMatrix4(tilt);
    expect(world.getSize(new Vector3()).z).toBeGreaterThan(1.5);
    // 판 밖을 지나는 광선
    expect(rayHitsBounds({ origin: [3, 0, 10], direction: [0, 0, -1] }, thin)).toBeNull();
    // 가운데는 월드 좌표, 크기는 판 좌표
    const { size, center: c } = boxSize(thin);
    expect(size[2]).toBeCloseTo(0.05);
    expect(c[1]).toBeCloseTo(center.y, 6);
    expect(c[2]).toBeCloseTo(center.z, 6);
  });

  it('행렬 곱은 three.js와 같고, 행렬 있는 상자도 화면에 옮긴다', () => {
    const a = new Matrix4().makeRotationY(0.4).setPosition(1, 2, 3);
    const b = new Matrix4().makeScale(2, 3, 4).setPosition(-1, 0, 1);
    const ours = multiply4(a.elements, b.elements);
    const theirs = a.clone().multiply(b).elements;
    ours.forEach((v, i) => expect(v).toBeCloseTo(theirs[i], 9));
    const { elements } = viewProjectionOf([0, 0, 5]);
    const moved = { min: [-0.2, -0.2, -0.2] as const, max: [0.2, 0.2, 0.2] as const, matrix: new Matrix4().makeTranslation(0.5, 0, 0).elements };
    const lines = projectBoxEdges(moved, elements, 300, 200);
    expect(Math.min(...lines.flatMap(([x0, , x1]) => [x0, x1]))).toBeGreaterThan(150);
  });

  it('three.js Box3와 같은 꼭짓점·크기를 쓴다', () => {
    const b = box([0, 1, 2], [3, 5, 7]);
    expect(boxCorners(b)).toHaveLength(8);
    const three = new Box3(new Vector3(...b.min), new Vector3(...b.max));
    const { size, center } = boxSize(b);
    expect(size).toEqual(three.getSize(new Vector3()).toArray());
    expect(center).toEqual(three.getCenter(new Vector3()).toArray());
  });
});

describe('편집 장면 등록부', () => {
  const scene = (content: string): EditScene => ({ content, canvas: () => null, viewProjection: () => null, objects: () => [] });

  it('올리고 찾고 내리며, 바뀌면 알린다', () => {
    const listener = vi.fn();
    const stopListening = onEditScenesChanged(listener);
    const a = scene('t-editable');
    const stopA = defineEditScene(a);
    expect(findEditScene('t-editable')).toBe(a);
    // 같은 콘텐츠로 다시 올리면 바뀌고, 앞 것을 내리는 함수는 아무것도 안 한다.
    const b = scene('t-editable');
    const stopB = defineEditScene(b);
    stopA();
    expect(findEditScene('t-editable')).toBe(b);
    stopB();
    expect(findEditScene('t-editable')).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(3);
    stopListening();
  });
});
