import { describe, expect, it } from "vitest";
import { Euler, PerspectiveCamera, Quaternion, Vector3 } from "three";
import {
  boxSize,
  flySpeed,
  framePose,
  levelPose,
  lookPose,
  MAX_PITCH,
  movePose,
  panPose,
  poseForward,
  poseFromForward,
  poseRight,
  poseUp,
  type Bounds,
  type CameraPose,
  type Vec3,
} from ".";

const close = (a: readonly number[], b: readonly number[]) =>
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 기준 위에서 본 기울기 (rad) */
const elevation = (pose: CameraPose, up: Vec3) =>
  Math.asin(dot(poseForward(pose), up));
/** 롤이 없으면 화면 오른쪽이 기준 위에 수직이다 */
const roll = (pose: CameraPose, up: Vec3) => dot(poseRight(pose), up);

/** 요·피치(YXZ)로 돌린 three.js 카메라 방향 */
function yawPitch(yaw: number, pitch: number): CameraPose {
  const q = new Quaternion().setFromEuler(new Euler(pitch, yaw, 0, "YXZ"));
  return { position: [0, 0, 0], orientation: [q.x, q.y, q.z, q.w] };
}

describe("자유 카메라 자리", () => {
  it("보는 방향·오른쪽·위가 three.js 카메라 쿼터니온과 같다", () => {
    for (const [yaw, pitch] of [
      [0, 0],
      [0.7, -0.3],
      [-2.4, 1.1],
    ]) {
      const pose = yawPitch(yaw, pitch);
      const camera = new PerspectiveCamera();
      camera.quaternion.set(...pose.orientation);
      camera.updateMatrixWorld();
      close(
        poseForward(pose),
        camera.getWorldDirection(new Vector3()).toArray(),
      );
      close(
        poseRight(pose),
        new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).toArray(),
      );
      close(
        poseUp(pose),
        new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).toArray(),
      );
    }
  });

  it("보는 방향으로 수평 맞춘 자리를 만든다", () => {
    const forward = poseForward(yawPitch(1.2, -0.4));
    const pose = poseFromForward([1, 2, 3], forward);
    expect(pose.position).toEqual([1, 2, 3]);
    close(poseForward(pose), forward);
    expect(roll(pose, [0, 1, 0])).toBeCloseTo(0, 9);
    // 바로 위를 보면 기울기를 자르고, 방향이 0이어도 자리를 만든다
    expect(
      elevation(poseFromForward([0, 0, 0], [0, 5, 0]), [0, 1, 0]),
    ).toBeCloseTo(MAX_PITCH, 6);
    expect(
      elevation(poseFromForward([0, 0, 0], [0, 0, 0]), [0, 1, 0]),
    ).toBeCloseTo(0, 9);
  });

  it("고개를 돌려도 기울기는 ±89° 안이고 롤이 없다", () => {
    const pose = poseFromForward([0, 0, 0], [0, 0, -1]);
    expect(elevation(lookPose(pose, 0.5, 3), [0, 1, 0])).toBeCloseTo(
      MAX_PITCH,
      6,
    );
    expect(elevation(lookPose(pose, 0.5, -3), [0, 1, 0])).toBeCloseTo(
      -MAX_PITCH,
      6,
    );
    // 왼쪽(요 +)으로 돌면 -X 쪽을 본다, 요·피치를 섞어 여러 번 돌려도 롤이 쌓이지 않는다
    expect(poseForward(lookPose(pose, 0.5, 0))[0]).toBeLessThan(0);
    let p = pose;
    for (let i = 0; i < 200; i++) p = lookPose(p, 0.37, i % 2 ? 0.21 : -0.19);
    expect(roll(p, [0, 1, 0])).toBeCloseTo(0, 9);
  });

  it("기울어진 위쪽 기준(행성 표면)에서도 그 둘레로 돌고 수평을 지킨다", () => {
    // 적도 위 자리: 위쪽 기준은 +X
    const up: Vec3 = [1, 0, 0];
    const pose = poseFromForward([18, 0, 0], [0, 0, -1], up);
    expect(roll(pose, up)).toBeCloseTo(0, 9);
    close(poseUp(pose), up);
    // 요는 기준 위 둘레: 보는 방향이 기준 위에 수직인 채로 돈다
    const turned = lookPose(pose, 1, 0, up);
    expect(dot(poseForward(turned), up)).toBeCloseTo(0, 9);
    expect(roll(turned, up)).toBeCloseTo(0, 9);
    // 피치는 기준 위 쪽으로 숙인다
    expect(elevation(lookPose(pose, 0, 0.4, up), up)).toBeCloseTo(0.4, 6);
    // 자리를 옮겨 기준 위가 바뀌면 수평을 다시 맞춘다 (보는 방향은 되도록 그대로)
    const north: Vec3 = [Math.SQRT1_2, Math.SQRT1_2, 0];
    const leveled = levelPose(turned, north);
    expect(roll(leveled, north)).toBeCloseTo(0, 9);
    close(poseForward(leveled), poseForward(turned));
  });

  it("카메라 좌표로 날고 화면 평면으로 민다", () => {
    const pose: CameraPose = {
      ...yawPitch(Math.PI / 2, 0),
      position: [0, 1, 0],
    };
    // 요 90°면 -X를 보고 오른쪽은 -Z
    close(movePose(pose, [0, 0, 2]).position, [-2, 1, 0]);
    close(movePose(pose, [3, 0, 0]).position, [0, 1, -3]);
    // 위로는 기준 위로 난다 (내려다볼 때도)
    const down: CameraPose = {
      ...yawPitch(Math.PI / 2, -1),
      position: [0, 1, 0],
    };
    close(movePose(down, [0, 2, 0]).position, [0, 3, 0]);
    close(movePose(down, [0, 2, 0], [1, 0, 0]).position, [2, 1, 0]);
    // 밀기의 위는 화면 위쪽
    const tilted: CameraPose = {
      ...yawPitch(Math.PI / 2, -0.5),
      position: [0, 1, 0],
    };
    const up = poseUp(tilted);
    close(panPose(tilted, 0, 1).position, [up[0], 1 + up[1], up[2]]);
  });

  it("상자가 시야에 들어오게 방향은 그대로 두고 물러선다", () => {
    const box: Bounds = { min: [4, 0, -1], max: [6, 2, 1] };
    const start: CameraPose = { ...yawPitch(0.3, -0.2), position: [0, 0, 10] };
    const pose = framePose(start, box, Math.PI / 3);
    expect(pose.orientation).toEqual(start.orientation);
    const { center, size } = boxSize(box);
    // 보는 방향 앞에 상자 가운데가 있다
    const f = poseForward(pose);
    const toCenter = center.map((c, i) => c - pose.position[i]);
    const distance = Math.hypot(...toCenter);
    close(
      toCenter.map((v) => v / distance),
      f,
    );
    // 감싸는 구가 세로 시야각 안에 든다
    expect(Math.asin(Math.hypot(...size) / 2 / distance)).toBeLessThan(
      Math.PI / 6,
    );
  });

  it("날기 빠르기는 장면 크기를 따른다", () => {
    expect(flySpeed([])).toBe(1);
    expect(flySpeed([{ min: [0, 0, 0], max: [0.1, 0.1, 0.1] }])).toBe(0.5);
    expect(
      flySpeed([
        { min: [0, 0, 0], max: [1, 1, 1] },
        { min: [9, 0, 0], max: [10, 0, 0] },
      ]),
    ).toBeCloseTo(Math.hypot(10, 1, 1) / 2, 6);
  });
});
