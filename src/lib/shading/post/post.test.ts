import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, ShaderMaterial, ZeroFactor } from 'three';
import { SHADING_CHUNKS } from '../chunks';
import { createPassMaterial, PASS_UNIFORMS, planChain, type ScreenPass, validatePassOrder, writeSrgbToTarget } from '.';

function pass(name: string, options: Partial<ScreenPass> = {}): ScreenPass {
  return { name, kind: 'linear', enabled: true, render() {}, dispose() {}, ...options };
}

describe('스크린 패스 순서 검사', () => {
  it('깊이를 읽는 모듈은 화면을 휘는 모듈 앞에 있어야 한다', () => {
    const dof = pass('dof', { needsDepth: true });
    const lens = pass('lens', { warps: true });
    expect(() => validatePassOrder([dof, lens])).not.toThrow();
    expect(() => validatePassOrder([lens, dof])).toThrow(/dof.*lens/);
  });

  it('꺼진 모듈도 순서 검사에 들어간다', () => {
    const lens = pass('lens', { warps: true, enabled: false });
    expect(() => validatePassOrder([lens, pass('dof', { needsDepth: true })])).toThrow();
  });

  it('display 모듈은 맨 뒤에만 오고 입력을 읽는 성질을 가질 수 없다', () => {
    const film = pass('film', { kind: 'display' });
    expect(() => validatePassOrder([pass('a'), film])).not.toThrow();
    expect(() => validatePassOrder([film, pass('a')])).toThrow(/a.*film/);
    expect(() => validatePassOrder([pass('b', { kind: 'display', needsMipmaps: true })])).toThrow();
  });

  it('같은 모듈을 두 번 넣으면 안 된다', () => {
    const a = pass('a');
    expect(() => validatePassOrder([a, a])).toThrow(/두 번/);
  });
});

describe('체인 차례', () => {
  it('모듈이 없거나 다 꺼지면 캔버스에 바로 그린다', () => {
    expect(planChain([], true).steps).toEqual([]);
    expect(planChain([pass('a', { enabled: false })], true).steps).toEqual([]);
  });

  it('첫 모듈은 sRGB를 읽고 마지막 모듈은 sRGB로 쓰며, 사이는 선형이다', () => {
    const plan = planChain([pass('a'), pass('b'), pass('c')], true);
    expect(plan.decode).toBe(false);
    expect(plan.steps.map((s) => [s.inputSrgb, s.outputSrgb, s.last])).toEqual([
      [true, false, false],
      [false, false, false],
      [false, true, true],
    ]);
  });

  it('밉맵을 읽는 모듈 앞의 출력에 밉맵을 만들고, 첫 모듈이면 입구 변환을 넣는다', () => {
    const plan = planChain([pass('a'), pass('wet', { needsMipmaps: true })], true);
    expect(plan.steps.map((s) => s.outputMipmaps)).toEqual([true, false]);
    const first = planChain([pass('wet', { needsMipmaps: true })], true);
    expect(first.decode).toBe(true);
    expect(first.steps[0].inputSrgb).toBe(false);
  });

  it('Half-float이 없으면 사이 타깃이 sRGB이고 needsHdr 모듈은 빠진다', () => {
    const plan = planChain([pass('a'), pass('bloom', { needsHdr: true }), pass('b')], false);
    expect(plan.steps.map((s) => s.pass.name)).toEqual(['a', 'b']);
    expect(plan.steps.every((s) => s.inputSrgb && s.outputSrgb)).toBe(true);
  });

  it('켜진 모듈 중 깊이를 읽는 것이 있을 때만 깊이를 붙이고, display는 따로 모은다', () => {
    const film = pass('film', { kind: 'display' });
    expect(planChain([pass('dof', { needsDepth: true, enabled: false }), film], true)).toMatchObject({
      needsDepth: false,
      display: [film],
    });
    expect(planChain([pass('dof', { needsDepth: true })], true).needsDepth).toBe(true);
  });
});

describe('모듈 재질', () => {
  it('체인 uniform을 머리말로 넣고 입출력 조각을 푼다', () => {
    const material = createPassMaterial('linear', 'uniform float uAmount;\nvoid main() { fragColor = screenWrite(screenRead(vUv) * uAmount); }', {
      uAmount: { value: 1 },
    });
    for (const name of [...PASS_UNIFORMS.linear, 'uAmount']) expect(material.uniforms).toHaveProperty(name);
    expect(material.fragmentShader).toContain('vec4 screenRead(');
    expect(material.fragmentShader).toContain('vec3 srgbToLinear(');
    expect(material.fragmentShader).not.toContain('#include');
    expect(material.fragmentShader.startsWith('precision highp float;')).toBe(true);
  });

  it('모듈이 color 조각을 또 넣어도 한 번만 들어간다', () => {
    const material = createPassMaterial('linear', '#include <shading/color>\nvoid main() { fragColor = vec4(acesFilm(vec3(1.0)), 1.0); }');
    expect(material.fragmentShader.match(/vec3 acesFilm\(/g)).toHaveLength(1);
  });

  it('display 재질은 입력을 받지 않고 캔버스 알파를 지키는 혼합이다', () => {
    const material = createPassMaterial('display', 'void main() { fragColor = vec4(0.0); }');
    expect(Object.keys(material.uniforms)).toEqual(['uResolution']);
    expect(material.fragmentShader).not.toContain('uInput');
    expect(material.blendSrcAlpha).toBe(ZeroFactor);
  });

  it('입출력 조각은 color 조각의 함수를 쓴다', () => {
    expect(SHADING_CHUNKS.screenPass).toContain('srgbToLinear');
  });
});

describe('렌더 타깃 sRGB 고침', () => {
  it('내장 재질에 sRGB 변환을 한 번만 더하고 프로그램 키를 나눈다', () => {
    const material = new MeshBasicMaterial();
    writeSrgbToTarget(material);
    writeSrgbToTarget(material);
    const shader = { fragmentShader: 'a\n#include <colorspace_fragment>\nb' } as Parameters<typeof material.onBeforeCompile>[0];
    material.onBeforeCompile(shader, undefined as never);
    expect(shader.fragmentShader.match(/sRGBTransferOETF/g)).toHaveLength(1);
    expect(material.customProgramCacheKey()).toContain('srgb-target');
    expect(new ShaderMaterial()).toBeInstanceOf(ShaderMaterial);
  });
});
