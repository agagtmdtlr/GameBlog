import { describe, expect, it } from 'vitest';
import { DrawCounter, primitivesOf } from './drawCounter';

const TRIANGLES = 4;
const TRIANGLE_STRIP = 5;
const TRIANGLE_FAN = 6;
const LINES = 1;
const LINE_STRIP = 3;
const LINE_LOOP = 2;
const POINTS = 0;

/** 그리기 함수와 여러 개 그리기 확장만 가진 가짜 컨텍스트. 원래 함수가 불렸는지 센다 */
function fakeGl() {
  const calls: string[] = [];
  const multiDraw = {
    multiDrawArraysWEBGL: () => calls.push('multiDrawArrays'),
    multiDrawElementsInstancedWEBGL: () => calls.push('multiDrawElementsInstanced'),
  };
  const gl = {
    drawArrays: () => calls.push('drawArrays'),
    drawElements: () => calls.push('drawElements'),
    drawRangeElements: () => calls.push('drawRangeElements'),
    drawArraysInstanced: () => calls.push('drawArraysInstanced'),
    drawElementsInstanced: () => calls.push('drawElementsInstanced'),
    getExtension: (name: string) => (name === 'WEBGL_multi_draw' ? multiDraw : null),
  };
  return { gl: gl as unknown as WebGL2RenderingContext & typeof gl, calls };
}

describe('primitivesOf', () => {
  it('모드마다 도형 수를 센다', () => {
    expect(primitivesOf(TRIANGLES, 9).triangles).toBe(3);
    expect(primitivesOf(TRIANGLE_STRIP, 6).triangles).toBe(4);
    expect(primitivesOf(TRIANGLE_FAN, 2).triangles).toBe(0);
    expect(primitivesOf(LINES, 5).lines).toBe(2);
    expect(primitivesOf(LINE_STRIP, 5).lines).toBe(4);
    expect(primitivesOf(LINE_LOOP, 5).lines).toBe(5);
    expect(primitivesOf(POINTS, 7).points).toBe(7);
  });
});

describe('DrawCounter', () => {
  it('그리기 함수를 감싸 호출·정점·폴리곤을 세고, 인스턴싱은 인스턴스 수를 곱한다', () => {
    const { gl, calls } = fakeGl();
    const counter = new DrawCounter();
    counter.install(gl);
    gl.drawArrays(TRIANGLES, 0, 6);
    gl.drawElements(TRIANGLE_STRIP, 10, 0x1403, 0);
    gl.drawRangeElements(TRIANGLES, 0, 99, 30, 0x1403, 0);
    gl.drawArraysInstanced(TRIANGLES, 0, 36, 1000);
    gl.drawElementsInstanced(LINES, 4, 0x1403, 0, 5);
    expect(calls).toEqual(['drawArrays', 'drawElements', 'drawRangeElements', 'drawArraysInstanced', 'drawElementsInstanced']);
    expect(counter.totals).toEqual({
      calls: 5,
      instancedCalls: 2,
      instances: 1005,
      vertices: 6 + 10 + 30 + 36_000 + 20,
      triangles: 2 + 8 + 10 + 12_000,
      lines: 10,
      points: 0,
    });
    counter.reset();
    expect(counter.totals.calls).toBe(0);
  });

  it('여러 개 그리기 확장은 three.js가 받을 때 감싸고, 그리기마다 정점을 센다', () => {
    const { gl, calls } = fakeGl();
    const counter = new DrawCounter();
    counter.install(gl);
    const ext = gl.getExtension('WEBGL_multi_draw') as unknown as Record<string, (...args: unknown[]) => void>;
    ext.multiDrawArraysWEBGL(TRIANGLES, [0, 3], 0, [3, 6], 0, 2);
    ext.multiDrawElementsInstancedWEBGL(TRIANGLES, [9, 3], 0, 0x1403, [0, 0], 0, [2, 4], 0, 2);
    expect(calls).toEqual(['multiDrawArrays', 'multiDrawElementsInstanced']);
    expect(counter.totals).toMatchObject({ calls: 2, instancedCalls: 1, instances: 6, vertices: 9 + 18 + 12, triangles: 3 + 6 + 4 });
  });

  it('두 번 감싸지 않고, 되돌리면 세지 않는다', () => {
    const { gl } = fakeGl();
    const counter = new DrawCounter();
    const uninstall = counter.install(gl);
    counter.install(gl);
    gl.drawArrays(TRIANGLES, 0, 3);
    expect(counter.totals.calls).toBe(1);
    uninstall();
    gl.drawArrays(TRIANGLES, 0, 3);
    expect(counter.totals.calls).toBe(1);
  });
});
