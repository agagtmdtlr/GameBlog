import { describe, expect, it } from 'vitest';
import { BODY, BONES, hitBody, MORPHS, SausageActor, SEAT, seatOrigin } from './actor';
import { SAUSAGE_TUNING } from './tuning';

const DT = 1 / 120;
const run = (actor: SausageActor, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / DT; i++) {
    actor.step(DT);
    each?.();
  }
};

describe('소시지', () => {
  it('튜닝 값에 문제가 없다', () => {
    expect(SAUSAGE_TUNING.problems).toEqual([]);
  });

  it('무엇을 눌러도 자세가 유한하고 표정은 0~1이며 프레임 사이에 튀지 않는다', () => {
    const actor = new SausageActor();
    const before = new Map(BONES.map((b) => [b, actor.bones[b]]));
    const check = () => {
      for (const bone of BONES) {
        const now = actor.bones[bone];
        now.forEach((v, i) => expect(Math.abs(v - before.get(bone)![i]), bone).toBeLessThan(0.3));
        before.set(bone, now);
      }
      for (const morph of MORPHS) {
        expect(actor.morphs[morph]).toBeGreaterThanOrEqual(0);
        expect(actor.morphs[morph]).toBeLessThanOrEqual(1);
      }
      expect(actor.stretch).toBeGreaterThanOrEqual(0.6);
      expect(actor.stretch).toBeLessThanOrEqual(1.35);
    };
    for (const action of ['wave', 'dance', 'jump', 'surprise', 'shy', 'dance', 'dance'] as const) {
      actor.play(action);
      actor.poke(0.8, [0, 0, -1]);
      run(actor, 0.7, check);
    }
  });

  it('점프는 떠올랐다가 접시에 내려앉고 공중에서 다시 뛰지 않는다', () => {
    const actor = new SausageActor();
    actor.play('jump');
    let top = 0;
    run(actor, 0.4, () => (top = Math.max(top, actor.lift)));
    actor.play('jump');
    run(actor, 2, () => (top = Math.max(top, actor.lift)));
    expect(top).toBeGreaterThan(0.2);
    expect(top).toBeLessThan(0.3);
    expect(actor.lift).toBe(0);
    expect(actor.action).toBeNull();
  });

  it('누르면 눌렸다가 제 모양으로 돌아온다', () => {
    const actor = new SausageActor();
    run(actor, 0.5);
    actor.poke(0.9, [0, 0, -1]);
    let least = 1;
    run(actor, 0.3, () => (least = Math.min(least, actor.stretch)));
    expect(least).toBeLessThan(0.93);
    expect(actor.morphs.Smile_Eyes).toBeGreaterThan(0.9);
    run(actor, 3);
    expect(actor.stretch).toBeCloseTo(1, 1);
    expect(actor.morphs.Smile_Eyes).toBeLessThan(0.01);
  });

  it('입 모양은 누르는 동안만 한다', () => {
    const actor = new SausageActor();
    actor.sing('O');
    run(actor, 0.5);
    expect(actor.morphs.Mouth_O).toBeGreaterThan(0.95);
    actor.sing(null);
    run(actor, 0.5);
    expect(actor.morphs.Mouth_O).toBeLessThan(0.05);
  });

  it('몸통에 닿는 시선만 누르기로 본다', () => {
    const middle = (BODY.bottom + BODY.top) / 2;
    expect(hitBody([0, middle, 4], [0, 0, -1])).toBeCloseTo(middle, 5);
    expect(hitBody([BODY.radius * 0.9, middle, 4], [0, 0, -1])).not.toBeNull();
    expect(hitBody([BODY.radius * 1.1, middle, 4], [0, 0, -1])).toBeNull();
    expect(hitBody([0, BODY.top + BODY.radius + 0.05, 4], [0, 0, -1])).toBeNull();
    // 뛰어오르면 판정도 함께 오른다
    expect(hitBody([0, BODY.top + BODY.radius + 0.05, 4], [0, 0, -1], 0.3)).not.toBeNull();
    // 뒤쪽은 누르지 않는다
    expect(hitBody([0, middle, 4], [0, 0, 1])).toBeNull();
  });
});

describe('앉은 자리', () => {
  it('의자가 돌면 좌판 위 자리도 축 둘레로 돈다', () => {
    expect(seatOrigin(0)).toEqual([0, SEAT.height, SEAT.forward]);
    const [x, y, z] = seatOrigin(Math.PI / 2);
    expect(x).toBeCloseTo(SEAT.forward);
    expect(y).toBe(SEAT.height);
    expect(z).toBeCloseTo(0);
  });

  it('춤출 때도 두 다리는 앞으로 들려 있다', () => {
    const actor = new SausageActor();
    actor.play('dance');
    for (let i = 0; i < 240; i++) {
      actor.step(1 / 60);
      expect(actor.bones['UpperLeg.L'][0]).toBeLessThan(-1.5);
      expect(actor.bones['UpperLeg.R'][0]).toBeLessThan(-1.5);
    }
  });
});
