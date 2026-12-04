import { describe, expect, it } from 'vitest';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { boxSize, flySpeed, framePose, lookPose, MAX_PITCH, movePose, panPose, poseForward, poseFromForward, poseRight, poseUp, type Bounds, type CameraPose } from '.';

const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));

describe('자유 카메라 자리', () => {
  it('보는 방향·오른쪽·위가 three.js 카메라(YXZ)와 같다', () => {
    for (const [yaw, pitch] of [
      [0, 0],
      [0.7, -0.3],
      [-2.4, 1.1],
    ]) {
      const camera = new PerspectiveCamera();
      camera.rotation.copy(new Euler(pitch, yaw, 0, 'YXZ'));
      camera.updateMatrixWorld();
      close(poseForward({ yaw, pitch }), camera.getWorldDirection(new Vector3()).toArray());
      close(poseRight({ yaw }), new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).toArray());
      close(poseUp({ yaw, pitch }), new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).toArray());
    }
  });

  it('보는 방향에서 요·피치를 되찾는다', () => {
    const pose = poseFromForward([1, 2, 3], poseForward({ yaw: 1.2, pitch: -0.4 }));
    expect(pose.position).toEqual([1, 2, 3]);
    expect(pose.yaw).toBeCloseTo(1.2, 6);
    expect(pose.pitch).toBeCloseTo(-0.4, 6);
    // 바로 위를 보면 피치를 자르고, 방향이 0이면 -Z를 본다
    expect(poseFromForward([0, 0, 0], [0, 5, 0]).pitch).toBeCloseTo(MAX_PITCH, 6);
    expect(poseFromForward([0, 0, 0], [0, 0, 0])).toEqual({ position: [0, 0, 0], yaw: 0, pitch: 0 });
  });

  it('고개를 돌려도 피치는 ±89° 안이다', () => {
    const pose: CameraPose = { position: [0, 0, 0], yaw: 0, pitch: 0 };
    expect(lookPose(pose, 0.5, 3).pitch).toBeCloseTo(MAX_PITCH, 6);
    expect(lookPose(pose, 0.5, -3).pitch).toBeCloseTo(-MAX_PITCH, 6);
    expect(lookPose(pose, 0.5, 0).yaw).toBe(0.5);
  });

  it('카메라 좌표로 날고 화면 평면으로 민다', () => {
    const pose: CameraPose = { position: [0, 1, 0], yaw: Math.PI / 2, pitch: 0 };
    // 요 90°면 -X를 보고 오른쪽은 -Z
    close(movePose(pose, [0, 0, 2]).position, [-2, 1, 0]);
    close(movePose(pose, [3, 0, 0]).position, [0, 1, -3]);
    // 위로는 월드 +Y로 난다 (내려다볼 때도)
    close(movePose({ ...pose, pitch: -1 }, [0, 2, 0]).position, [0, 3, 0]);
    // 밀기의 위는 화면 위쪽
    const tilted = { ...pose, pitch: -0.5 };
    const up = poseUp(tilted);
    close(panPose(tilted, 0, 1).position, [up[0], 1 + up[1], up[2]]);
  });

  it('상자가 시야에 들어오게 방향은 그대로 두고 물러선다', () => {
    const box: Bounds = { min: [4, 0, -1], max: [6, 2, 1] };
    const pose = framePose({ position: [0, 0, 10], yaw: 0.3, pitch: -0.2 }, box, Math.PI / 3);
    expect(pose.yaw).toBe(0.3);
    expect(pose.pitch).toBe(-0.2);
    const { center, size } = boxSize(box);
    // 보는 방향 앞에 상자 가운데가 있다
    const f = poseForward(pose);
    const toCenter = center.map((c, i) => c - pose.position[i]);
    const distance = Math.hypot(...toCenter);
    close(toCenter.map((v) => v / distance), f);
    // 감싸는 구가 세로 시야각 안에 든다
    expect(Math.asin(Math.hypot(...size) / 2 / distance)).toBeLessThan(Math.PI / 6);
  });

  it('날기 빠르기는 장면 크기를 따른다', () => {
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
