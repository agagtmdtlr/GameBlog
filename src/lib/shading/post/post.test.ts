import { describe, expect, it } from 'vitest';
import { Matrix4, MeshBasicMaterial, Object3D, ShaderMaterial, Texture, Vector3, ZeroFactor } from 'three';
import { SHADING_CHUNKS } from '../chunks';
import {
  createDepthOfField,
  createFilmLook,
  createLightShafts,
  DEPTH_OF_FIELD_PARAMS,
  createLensDistortion,
  createPassMaterial,
  createWetLens,
  FILM_LOOK_PARAMS,
  LENS_DISTORTION_PARAMS,
  lensSourceScale,
  LIGHT_SHAFTS_PARAMS,
  PASS_UNIFORMS,
  planChain,
  type ScreenPass,
  validatePassOrder,
  WET_LENS_PARAMS,
  wetLensNoiseData,
  writeSrgbToTarget,
} from '.';
import type { Param } from '../../tuning/schema';

/** 튜닝 조각의 기본값 묶음 */
const defaults = <P extends Record<string, Param>>(params: P) =>
  Object.fromEntries(Object.entries(params).map(([k, p]) => [k, Array.isArray(p.default) ? [...p.default] : p.default])) as never;
const LENS_DISTORTION_DEFAULTS = defaults(LENS_DISTORTION_PARAMS);
const WET_LENS_DEFAULTS = defaults(WET_LENS_PARAMS);
const FILM_LOOK_DEFAULTS = defaults(FILM_LOOK_PARAMS);
const DEPTH_OF_FIELD_DEFAULTS = defaults(DEPTH_OF_FIELD_PARAMS);
const LIGHT_SHAFTS_DEFAULTS = defaults(LIGHT_SHAFTS_PARAMS);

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

describe('렌즈 모듈 계산', () => {
  it('렌즈 왜곡: 모서리는 모서리를 읽고, 가운데는 거의 고르며, 가장자리로 갈수록 눌린다', () => {
    const edge = LENS_DISTORTION_PARAMS.edge.default;
    expect(lensSourceScale(1, edge)).toBeCloseTo(1, 9);
    // 화면 밖을 읽지 않는다: 읽는 반지름이 늘 화면 안이고 바깥으로 갈수록 커진다.
    let previous = 0;
    for (let r = 0.05; r <= 1; r += 0.05) {
      const source = r * lensSourceScale(r * r, edge);
      expect(source).toBeLessThanOrEqual(1 + 1e-9);
      expect(source).toBeGreaterThan(previous);
      previous = source;
    }
    // 가운데 절반은 배율이 1% 안에서만 바뀐다 (거의 곧다).
    expect(lensSourceScale(0.25, edge) / lensSourceScale(0, edge)).toBeLessThan(1.01);
    // 가장자리는 확실히 눌린다.
    expect(lensSourceScale(1, edge) / lensSourceScale(0, edge)).toBeCloseTo(1 + edge, 9);
  });

  it('젖은 렌즈의 노이즈 텍스처는 고정 시드로 늘 같고, 네 값이 고르게 퍼진다', () => {
    const size = 64;
    const data = wetLensNoiseData(size, 7);
    expect(data).toHaveLength(size * size * 4);
    expect(wetLensNoiseData(size, 7)).toEqual(data);
    expect(wetLensNoiseData(size, 8)).not.toEqual(data);
    for (let channel = 0; channel < 4; channel++) {
      let sum = 0;
      let low = 0;
      for (let i = channel; i < data.length; i += 4) {
        sum += data[i];
        if (data[i] < 64) low++;
      }
      const count = data.length / 4;
      expect(sum / count).toBeGreaterThan(118);
      expect(sum / count).toBeLessThan(138);
      expect(low / count).toBeGreaterThan(0.2);
      expect(low / count).toBeLessThan(0.3);
    }
  });
});

describe('모듈 성질', () => {
  it('모듈의 순서 성질이 체인 규칙과 맞는다', () => {
    const passes = [
      createDepthOfField(DEPTH_OF_FIELD_DEFAULTS),
      createLightShafts(LIGHT_SHAFTS_DEFAULTS, {
        box: new Object3D(),
        min: new Vector3(-1, -1, 0),
        max: new Vector3(1, 1, 1),
        mask: { texture: new Texture(), matrix: new Matrix4() },
        color: [1, 1, 1],
      }),
      createLensDistortion(LENS_DISTORTION_DEFAULTS),
      createWetLens(WET_LENS_DEFAULTS),
      createFilmLook(FILM_LOOK_DEFAULTS),
    ];
    expect(() => validatePassOrder(passes)).not.toThrow();
    expect(passes.map((p) => [p.kind, p.needsDepth === true, p.warps === true, p.needsMipmaps === true])).toEqual([
      ['linear', true, false, false],
      ['linear', true, false, false],
      ['linear', false, true, false],
      ['linear', false, true, true],
      ['display', false, false, false],
    ]);
    for (const p of passes) p.dispose();
  });
});
