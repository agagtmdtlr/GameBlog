import { describe, expect, it } from 'vitest';
import { GlWaitMeter } from './glWait';

/** 프로토타입에 함수와 접근자가 있는 가짜 컨텍스트. `stall`만큼 시계를 밀어 GPU를 기다린 척한다. */
function fakeContext(clock: { now: number }) {
  class FakeGl {
    stall = 0;
    get canvas(): never {
      throw new Error('접근자를 읽으면 안 된다');
    }
    bufferData(ms: number) {
      clock.now += ms;
      return 'sent';
    }
    uniform1f() {
      clock.now += 0.01;
    }
  }
  return new FakeGl();
}

describe('GlWaitMeter', () => {
  it('문턱을 넘은 호출만 대기로 더하고, 접근자는 건드리지 않는다', () => {
    const clock = { now: 0 };
    const gl = fakeContext(clock);
    const meter = new GlWaitMeter(() => clock.now, 0.5);
    const uninstall = meter.install(gl);
    expect(gl.bufferData(3)).toBe('sent');
    gl.uniform1f();
    gl.bufferData(0.2);
    expect(meter.waitMs).toBe(3);
    expect(meter.glMs).toBeCloseTo(3.21, 5);
    meter.reset();
    expect(meter.waitMs).toBe(0);
    expect(meter.glMs).toBe(0);

    uninstall();
    expect(Object.prototype.hasOwnProperty.call(gl, 'bufferData')).toBe(false);
    gl.bufferData(5);
    expect(meter.waitMs).toBe(0);
  });

  it('suspend 동안의 대기는 세지 않는다', () => {
    const clock = { now: 0 };
    const gl = fakeContext(clock);
    const meter = new GlWaitMeter(() => clock.now, 0.5);
    meter.install(gl);
    meter.suspend(() => gl.bufferData(4));
    gl.bufferData(1);
    expect(meter.waitMs).toBe(1);
    expect(meter.glMs).toBe(1);
  });
});
