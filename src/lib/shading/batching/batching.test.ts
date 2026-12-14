import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { BatchPlanner, type BatchCandidate } from './batchPlanner';
import { BAKED_LOCAL_NORMAL, BAKED_LOCAL_POSITION, StaticBatcher, batchRequested, intendedVisible, mergeIntoRoot, traverseIntended } from './staticBatcher';
import { createPbrMaterial } from '../styles/pbr/pbrMaterial';
import { isPbrMaterial } from '../styles/pbr/pbrMaterial';

const IDENTITY = new Matrix4().elements;
const moved = new Matrix4().makeTranslation(1, 0, 0).elements;

describe('묶는 판단 (BatchPlanner)', () => {
  const candidate = (item: object, key = 'a', matrix: ArrayLike<number> = IDENTITY, shape = 's'): BatchCandidate<object> => ({ item, key, matrix, shape });

  it('같은 열쇠인 메시가 정한 프레임 동안 멈춰 있으면 한 번 묶는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 3 });
    const [a, b] = [{}, {}];
    const builds: number[] = [];
    for (let frame = 0; frame < 10; frame++) {
      const { build, unbuild } = planner.update([candidate(a), candidate(b)]);
      expect(unbuild).toEqual([]);
      if (build.length) builds.push(frame);
      if (build.length) expect(build[0].members).toEqual([a, b]);
    }
    expect(builds).toHaveLength(1);
  });

  it('구성원 하나만 있는 열쇠는 묶지 않는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1 });
    const a = {};
    for (let frame = 0; frame < 5; frame++) expect(planner.update([candidate(a)]).build).toEqual([]);
  });

  it('구성원이 움직이면 바로 풀고, 남은 것끼리 다시 멈춘 뒤에 묶는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 2 });
    const [a, b, c] = [{}, {}, {}];
    const still = () => [candidate(a), candidate(b), candidate(c)];
    for (let frame = 0; frame < 6; frame++) planner.update(still());
    // a가 움직인다: 묶음을 바로 푼다
    const first = planner.update([candidate(a, 'a', moved), candidate(b), candidate(c)]);
    expect(first.unbuild).toEqual(['a']);
    // 계속 움직이면 b, c만 기다렸다가 묶는다
    let rebuilt: readonly object[] | null = null;
    for (let frame = 0; frame < 6 && !rebuilt; frame++) {
      const matrix = new Matrix4().makeTranslation(2 + frame, 0, 0).elements;
      const { build } = planner.update([candidate(a, 'a', matrix), candidate(b), candidate(c)]);
      if (build.length) rebuilt = build[0].members;
    }
    expect(rebuilt).toEqual([b, c]);
  });

  it('모양이 바뀌거나 후보에서 빠지면 푼다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1 });
    const [a, b, c] = [{}, {}, {}];
    for (let frame = 0; frame < 4; frame++) planner.update([candidate(a), candidate(b), candidate(c)]);
    expect(planner.update([candidate(a, 'a', IDENTITY, 'changed'), candidate(b), candidate(c)]).unbuild).toEqual(['a']);
    for (let frame = 0; frame < 4; frame++) planner.update([candidate(a, 'a', IDENTITY, 'changed'), candidate(b), candidate(c)]);
    expect(planner.update([candidate(a, 'a', IDENTITY, 'changed'), candidate(b)]).unbuild).toEqual(['a']);
  });

  it('한 프레임에 새로 묶는 수를 넘지 않는다', () => {
    const planner = new BatchPlanner<object>({ settleFrames: 1, maxBuildsPerFrame: 2 });
    const items = Array.from({ length: 10 }, (_, i) => ({ item: {}, key: `k${i >> 1}` }));
    let total = 0;
    for (let frame = 0; frame < 6; frame++) {
      const { build } = planner.update(items.map(({ item, key }) => candidate(item, key)));
      expect(build.length).toBeLessThanOrEqual(2);
      total += build.length;
    }
    expect(total).toBe(5);
  });
});

describe('메시 잇기 (mergeIntoRoot)', () => {
  it('구성원을 root 좌표로 옮기고, 뒤집힌 행렬은 삼각형 차례를 뒤집는다', () => {
    const root = new Group();
    root.position.set(0, 0, 5);
    const geometry = new BoxGeometry(1, 1, 1);
    const a = new Mesh(geometry);
    a.position.set(3, 0, 0);
    const b = new Mesh(geometry);
    b.scale.set(-2, 2, 2);
    root.add(a, b);
    root.updateMatrixWorld(true);
    const merged = mergeIntoRoot(root, [a, b], true);
    const count = geometry.getAttribute('position').count;
    expect(merged.getAttribute('position').count).toBe(count * 2);
    // a의 첫 꼭짓점은 root 좌표에서 x가 3만큼 옮겨진다 (root 자리는 빠진다)
    const first = new Vector3().fromBufferAttribute(merged.getAttribute('position'), 0);
    expect(first.x).toBeCloseTo(geometry.getAttribute('position').getX(0) + 3);
    expect(first.z).toBeCloseTo(geometry.getAttribute('position').getZ(0));
    // 구운 자체 좌표는 월드 배율(첫 열 길이)을 곱한다
    expect(merged.getAttribute(BAKED_LOCAL_POSITION).getX(count)).toBeCloseTo(geometry.getAttribute('position').getX(0) * 2);
    expect(merged.getAttribute(BAKED_LOCAL_NORMAL).count).toBe(count * 2);
    const index = merged.getIndex()!;
    const source = geometry.getIndex()!;
    expect([index.getX(0), index.getX(1), index.getX(2)]).toEqual([source.getX(0), source.getX(1), source.getX(2)]);
    const offset = index.count / 2;
    expect([index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)]).toEqual([
      source.getX(0) + count,
      source.getX(2) + count,
      source.getX(1) + count,
    ]);
    // 법선은 늘 단위 길이다
    const normal = new Vector3().fromBufferAttribute(merged.getAttribute('normal'), count);
    expect(normal.length()).toBeCloseTo(1);
  });
});

describe('멈춘 메시 묶기 (StaticBatcher)', () => {
  const setup = () => {
    const scene = new Scene();
    const root = new Group();
    scene.add(root);
    const geometry = new BoxGeometry(1, 1, 1);
    const pbr = createPbrMaterial({ lightDir: [0, 1, 0] });
    const standard = new MeshStandardMaterial();
    const meshes = [0, 1, 2].map((i) => {
      const mesh = new Mesh(geometry, pbr);
      mesh.position.x = i;
      mesh.castShadow = true;
      return mesh;
    });
    const plain = [0, 1].map(() => new Mesh(geometry, standard));
    root.add(...meshes, ...plain);
    const batcher = new StaticBatcher(root, { settleFrames: 2 });
    const run = (frames: number) => {
      for (let frame = 0; frame < frames; frame++) batcher.update();
    };
    const drawn = () => {
      const list: Mesh[] = [];
      scene.traverseVisible((object) => object instanceof Mesh && list.push(object));
      return list;
    };
    return { root, pbr, meshes, plain, batcher, run, drawn };
  };

  it('같은 재질끼리 하나로 이어 그리고, 공용 PBR은 uniform을 나눠 쓰는 쌍둥이 재질로 그린다', () => {
    const { pbr, meshes, batcher, run, drawn } = setup();
    expect(drawn()).toHaveLength(5);
    run(8);
    expect(batcher.stats).toEqual({ batches: 2, batched: 5 });
    const list = drawn();
    expect(list).toHaveLength(2);
    const twin = list.find((mesh) => mesh.material !== meshes[0].material && isPbrMaterial(mesh.material as never))!;
    expect((twin.material as typeof pbr).uniforms).toBe(pbr.uniforms);
    expect((twin.material as typeof pbr).defines.PBR_BAKED_LOCAL).toBeDefined();
    expect(twin.castShadow).toBe(true);
    // 숨긴 구성원도 광선 고르기에 쓰이는 월드 행렬은 그대로다
    expect(meshes[2].matrixWorld.elements[12]).toBe(2);
  });

  it('구성원이 움직이면 그 묶음을 풀고 다시 멈추면 다시 묶는다', () => {
    const { meshes, batcher, run, drawn } = setup();
    run(8);
    meshes[0].position.y = 1;
    batcher.update();
    expect(batcher.stats.batches).toBe(1);
    expect(drawn()).toContain(meshes[0]);
    run(8);
    expect(batcher.stats).toEqual({ batches: 2, batched: 5 });
  });

  it('숨긴 동안 바깥이 감춘 구성원은 묶음에서 빠지고, 풀 때 감춘 채로 돌아간다', () => {
    const { meshes, batcher, run, drawn } = setup();
    run(8);
    meshes[1].visible = false;
    expect(meshes[1].visible).toBe(false);
    batcher.update();
    run(8);
    expect(batcher.stats.batched).toBe(4);
    expect(drawn()).not.toContain(meshes[1]);
    batcher.clear();
    expect(meshes[1].visible).toBe(false);
    expect(meshes[0].visible).toBe(true);
    expect(drawn()).toHaveLength(4);
  });

  it('잠시 구성원을 따로 그리게 하거나, 끄면 모두 푼다', () => {
    const { batcher, run, drawn } = setup();
    run(8);
    expect(batcher.withSources(() => drawn().length)).toBe(5);
    expect(drawn()).toHaveLength(2);
    batcher.setEnabled(false);
    expect(drawn()).toHaveLength(5);
    expect(batcher.update()).toBe(false);
  });

  it('편집기 고르기 상자처럼 메시마다 보는 일은 숨긴 구성원을 보이는 것으로 보고 묶음 메시는 건너뛴다', () => {
    const { root, meshes, plain, run } = setup();
    run(8);
    expect(meshes[0].visible).toBe(false);
    expect(intendedVisible(meshes[0])).toBe(true);
    meshes[1].visible = false;
    expect(intendedVisible(meshes[1])).toBe(false);
    const seen: object[] = [];
    traverseIntended(root, (object) => object instanceof Mesh && seen.push(object));
    expect(seen).toEqual([meshes[0], meshes[2], ...plain]);
  });

  it('주소 `?batch=off`면 끈다', () => {
    expect(batchRequested('')).toBe(true);
    expect(batchRequested('?batch=off')).toBe(false);
    expect(batchRequested('?profile&batch=0')).toBe(false);
  });
});
