import { describe, expect, it } from 'vitest';
import { poseForward, poseRight, type Bounds, type CameraPose, type EditScene } from '../lib/editable';
import { FreeCamera, type CameraMode } from './freeCamera';

/** 자유 카메라를 받는 장면: 넣은 자리를 기록한다 */
function fakeScene(withCamera = true) {
  const applied: (CameraPose | null)[] = [];
  const scene: EditScene = {
    content: 'test',
    canvas: () => null,
    viewProjection: () => null,
    pick: () => [],
    objects: () => [],
    camera: withCamera
      ? {
          current: () => ({ position: [0, 1, 5], forward: [0, 0, -1] }),
          override: (pose) => applied.push(pose),
        }
      : undefined,
  };
  return { scene, applied };
}

const BOX: Bounds = { min: [-1, 0, -1], max: [1, 2, 1] };
const pointer = (button: number, x: number, y: number, buttons = button === 2 ? 2 : button === 1 ? 4 : 1) => ({ button, buttons, clientX: x, clientY: y }) as PointerEvent;
const key = (code: string) => ({ code, ctrlKey: false, metaKey: false, altKey: false }) as KeyboardEvent;

function setup(scene: EditScene | null) {
  const modes: CameraMode[] = [];
  let current = scene;
  const camera = new FreeCamera(
    () => current,
    () => [BOX],
    (mode) => modes.push(mode),
  );
  return { camera, modes, swap: (next: EditScene | null) => (current = next) };
}

describe('편집기 자유 카메라', () => {
  it('자유로 켜면 콘텐츠 카메라 자리에서 시작하고, 콘텐츠로 돌리면 놓는다', () => {
    const { scene, applied } = fakeScene();
    const { camera, modes } = setup(scene);
    expect(camera.setMode('free')).toBe(true);
    const start = applied.at(-1)!;
    expect(start.position).toEqual([0, 1, 5]);
    poseForward(start).forEach((v, i) => expect(v).toBeCloseTo([0, 0, -1][i], 9));
    camera.setMode('content');
    expect(applied.at(-1)).toBeNull();
    expect(modes).toEqual(['free', 'content']);
  });

  it('카메라를 받지 않는 장면은 자유로 바꾸지 않는다', () => {
    const { scene } = fakeScene(false);
    const { camera } = setup(scene);
    expect(camera.available).toBe(false);
    expect(camera.setMode('free')).toBe(false);
    expect(camera.mode).toBe('content');
    expect(camera.pointerDown(pointer(2, 0, 0))).toBe(false);
  });

  it('오른쪽 버튼으로 끌면 자유로 바뀌고 둘러본다', () => {
    const { scene, applied } = fakeScene();
    const { camera } = setup(scene);
    expect(camera.pointerDown(pointer(2, 100, 100))).toBe(true);
    expect(camera.mode).toBe('free');
    camera.pointerMove(pointer(2, 50, 100));
    // 왼쪽으로 끌면 왼쪽(-X 쪽)으로 돈다
    expect(poseForward(applied.at(-1)!)[0]).toBeLessThan(0);
    expect(camera.pointerUp(pointer(2, 50, 100))).toBe(true);
    expect(camera.isLooking).toBe(false);
  });

  it('W·E는 오른쪽 버튼을 누른 동안만 날기 키다', () => {
    const { scene, applied } = fakeScene();
    const { camera } = setup(scene);
    expect(camera.key(key('KeyW'), true)).toBe(false);
    camera.setMode('free');
    // 누르지 않았으면 W·E는 끌기 도구 단축키로 넘기고, A·S·D·Q는 콘텐츠로 보내지 않는다
    expect(camera.key(key('KeyW'), true)).toBe(false);
    expect(camera.key(key('KeyA'), true)).toBe(true);
    camera.step(0.1);
    expect(applied.at(-1)!.position).toEqual([0, 1, 5]);
    camera.pointerDown(pointer(2, 0, 0));
    expect(camera.key(key('KeyW'), true)).toBe(true);
    camera.step(0.1);
    expect(applied.at(-1)!.position[2]).toBeLessThan(5);
    // 버튼을 놓으면 (pointerup이 오지 않아도) 날기가 멈춘다
    camera.pointerMove({ ...pointer(2, 0, 0), buttons: 0 } as PointerEvent);
    const stopped = applied.at(-1)!.position;
    camera.step(0.1);
    expect(applied.at(-1)!.position).toEqual(stopped);
  });

  it('F는 상자가 들어오게 물러서고, 장면을 놓으면 콘텐츠 카메라로 되돌린다', () => {
    const { scene, applied } = fakeScene();
    const { camera, swap } = setup(scene);
    expect(camera.frame(BOX)).toBe(true);
    expect(camera.mode).toBe('free');
    const framed = applied.at(-1)!;
    expect(framed.position[0]).toBeCloseTo(0, 6);
    expect(framed.position[2]).toBeGreaterThan(1);
    camera.sync(false);
    expect(applied.at(-1)).toBeNull();
    // 다시 켜면 같은 자리로, 받지 않는 장면으로 바뀌면 콘텐츠 카메라로
    camera.sync(true);
    expect(applied.at(-1)).toEqual(framed);
    swap(fakeScene(false).scene);
    camera.sync(true);
    expect(applied.at(-1)).toBeNull();
    expect(camera.mode).toBe('content');
  });

  it('콘텐츠가 위쪽 기준을 주면(행성) 그 둘레로 돌고 화면이 기울지 않는다', () => {
    const { scene, applied } = fakeScene();
    // 적도 위 자리: 위쪽 기준은 바깥(+X)
    const outward = (p: readonly number[]) => [p[0] / Math.hypot(...p), p[1] / Math.hypot(...p), p[2] / Math.hypot(...p)] as const;
    const planet: EditScene = { ...scene, camera: { ...scene.camera!, current: () => ({ position: [18, 0, 0], forward: [0, 0, -1] }), up: outward } };
    const { camera } = setup(planet);
    camera.pointerDown(pointer(2, 100, 100));
    camera.pointerMove(pointer(2, 40, 70));
    camera.key(key('KeyW'), true);
    camera.step(0.1);
    const pose = applied.at(-1)!;
    const up = outward(pose.position);
    const right = poseRight(pose);
    expect(right[0] * up[0] + right[1] * up[1] + right[2] * up[2]).toBeCloseTo(0, 9);
  });
});
