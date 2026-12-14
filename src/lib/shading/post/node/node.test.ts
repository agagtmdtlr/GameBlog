import { describe, expect, it } from 'vitest';
import { planChain } from '../screenPass';
import { NodeScreenPassChain, createNodeCopyPass } from './chain';
import type { NodeScreenPass } from './types';

const pass = (name: string, extra: Partial<NodeScreenPass> = {}): NodeScreenPass => ({
  tsl: true,
  name,
  kind: 'linear',
  enabled: true,
  render() {},
  dispose() {},
  ...extra,
});

describe('WebGPU 후처리 체인', () => {
  it('WebGL판과 같은 순서 규칙을 어기면 예외를 던진다', () => {
    const chain = new NodeScreenPassChain();
    expect(() => chain.setPasses([pass('film', { kind: 'display' }), pass('retro')])).toThrow(/display 패스/);
    expect(() => chain.setPasses([pass('lens', { warps: true }), pass('dof', { needsDepth: true })])).toThrow(/깊이/);
    expect(() => chain.setPasses([pass('a'), pass('a')])).toThrow(/두 번/);
    chain.dispose();
  });

  it('차례는 WebGL판과 같은 계산이고 늘 HDR이다', () => {
    const passes = [pass('wet', { needsMipmaps: true, warps: true }), pass('retro', { warps: true }), pass('film', { kind: 'display' })];
    const plan = planChain(passes, true);
    expect(plan.decode).toBe(true);
    expect(plan.steps.map((s) => s.pass.name)).toEqual(['wet', 'retro']);
    expect(plan.display.map((p) => p.name)).toEqual(['film']);
    expect(plan.steps.every((s) => !s.outputSrgb || s.last)).toBe(true);
  });

  it('복사 모듈을 만들고 지운다 (GPU 없이)', () => {
    const copy = createNodeCopyPass();
    expect(copy.tsl).toBe(true);
    copy.dispose();
  });
});
