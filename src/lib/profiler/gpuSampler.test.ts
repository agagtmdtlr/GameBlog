import { describe, expect, it } from 'vitest';
import { GpuSampler, type SyncContext } from './gpuSampler';

/** 가짜 컨텍스트: `finish`·`readPixels`가 걸리는 시간을 시계에 더해 GPU를 기다리는 척한다. */
function fakeGl(clock: { now: number }, gpuBacklog: { ms: number }, webgl2 = true) {
  const calls: string[] = [];
  let readBinding: object | null = { fb: 'scene' };
  let pack: object | null = null;
  const gl = {
    FRAMEBUFFER: 1,
    FRAMEBUFFER_BINDING: 2,
    RGBA: 3,
    UNSIGNED_BYTE: 4,
    ...(webgl2 ? { READ_FRAMEBUFFER: 5, READ_FRAMEBUFFER_BINDING: 6, PIXEL_PACK_BUFFER_BINDING: 7 } : {}),
    isContextLost: () => false,
    finish: () => {
      calls.push('finish');
      clock.now += gpuBacklog.ms;
      gpuBacklog.ms = 0;
    },
    readPixels: () => calls.push('readPixels'),
    bindFramebuffer: (target: number, fb: object | null) => {
      calls.push(`bind ${target} ${fb ? 'scene' : 'screen'}`);
      readBinding = fb;
    },
    getParameter: (name: number) => (name === 7 ? pack : readBinding),
  };
  return { gl: gl as unknown as SyncContext, calls, setPack: (p: object | null) => (pack = p) };
}

describe('GpuSampler', () => {
  it('그리기 앞뒤로 GPU를 비워 아래·위 어림을 내고, 기다린 시간을 따로 꺼낸다', () => {
    const clock = { now: 0 };
    const backlog = { ms: 3 }; // 앞 프레임 일이 3 ms 남아 있다
    const { gl, calls } = fakeGl(clock, backlog);
    const sampler = new GpuSampler(gl, () => clock.now, 1000);
    sampler.begin();
    // 명령 보내기 2 ms, 그동안 GPU가 1 ms 했고 6 ms가 남았다
    clock.now += 2;
    backlog.ms = 6;
    sampler.end();
    expect(sampler.estimate).toEqual({ lowMs: 6, highMs: 8 });
    expect(sampler.takeStall()).toBe(3 + 6);
    expect(sampler.takeStall()).toBe(0);
    // 읽는 틀만 화면으로 바꿨다 되돌린다
    expect(calls.slice(0, 4)).toEqual(['finish', 'bind 5 screen', 'readPixels', 'bind 5 scene']);
  });

  it('간격마다 한 프레임만 재고, 마지막 표본들을 평균한다', () => {
    const clock = { now: 0 };
    const backlog = { ms: 0 };
    const { gl } = fakeGl(clock, backlog);
    const sampler = new GpuSampler(gl, () => clock.now, 1000);
    const frame = (gpuMs: number) => {
      sampler.begin();
      backlog.ms = gpuMs;
      sampler.end();
      backlog.ms = 0;
      clock.now += 16;
    };
    expect(sampler.estimate).toBeNull();
    frame(4);
    frame(100); // 간격 안: 재지 않는다
    expect(sampler.estimate).toEqual({ lowMs: 4, highMs: 4 });
    clock.now += 1000;
    frame(8);
    expect(sampler.estimate).toEqual({ lowMs: 6, highMs: 6 });
  });

  it('WebGL1 묶음 이름을 쓰고, 픽셀 묶음 버퍼가 걸려 있으면 그 프레임은 재지 않는다', () => {
    const clock = { now: 0 };
    const one = fakeGl(clock, { ms: 0 }, false);
    const s1 = new GpuSampler(one.gl, () => clock.now);
    s1.begin();
    s1.end();
    expect(one.calls).toContain('bind 1 screen');

    const two = fakeGl(clock, { ms: 0 });
    two.setPack({ pbo: true });
    const s2 = new GpuSampler(two.gl, () => clock.now);
    s2.begin();
    s2.end();
    expect(s2.estimate).toBeNull();
    expect(two.calls).toEqual([]);
  });
});
