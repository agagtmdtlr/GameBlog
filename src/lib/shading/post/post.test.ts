import { describe, expect, it } from 'vitest';
import { Matrix4, MeshBasicMaterial, Object3D, ShaderMaterial, Texture, Vector3, ZeroFactor } from 'three';
import { SHADING_CHUNKS } from '../chunks';
import {
  createDepthOfField,
  createFilmLook,
  createLightShafts,
  DEPTH_OF_FIELD_PARAMS,
  createLensDistortion,
  createLensFlare,
  createBloom,
  createSsao,
  SSAO_PARAMS,
  BLOOM_PARAMS,
  createPassMaterial,
  createWetLens,
  createTitleCard,
  TITLE_CARD_PARAMS,
  createRetro,
  RETRO_PARAMS,
  bayer4,
  quantizeChannel,
  titleCardRect,
  FILM_LOOK_PARAMS,
  LENS_DISTORTION_PARAMS,
  LENS_FLARE_PARAMS,
  lensSourceScale,
  LIGHT_SHAFTS_PARAMS,
  PASS_UNIFORMS,
  passChainParam,
  passOrderProblem,
  PASS_MODULES,
  planChain,
  scaledSize,
  scaledStepCount,
  ScreenPassList,
  standalonePassFactories,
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
const LENS_FLARE_DEFAULTS = defaults(LENS_FLARE_PARAMS);
const BLOOM_DEFAULTS = defaults(BLOOM_PARAMS);
const SSAO_DEFAULTS = defaults(SSAO_PARAMS);
const DEPTH_OF_FIELD_DEFAULTS = defaults(DEPTH_OF_FIELD_PARAMS);
const LIGHT_SHAFTS_DEFAULTS = defaults(LIGHT_SHAFTS_PARAMS);
const TITLE_CARD_DEFAULTS = defaults(TITLE_CARD_PARAMS);
const RETRO_DEFAULTS = defaults(RETRO_PARAMS);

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

describe('내부 해상도', () => {
  it('마지막으로 깊이를 읽는 모듈까지 작은 크기로 돌고 그 뒤에 키운다', () => {
    const plan = planChain([pass('ssao', { needsDepth: true }), pass('shafts', { needsDepth: true }), pass('title'), pass('retro')], true);
    expect(scaledStepCount(plan.steps)).toBe(2);
    expect(scaledStepCount(planChain([pass('title'), pass('retro')], true).steps)).toBe(0);
    expect(scaledStepCount(planChain([pass('a'), pass('dof', { needsDepth: true })], true).steps)).toBe(2);
  });

  it('배율을 곱해 반올림하고 0.25~1로 자르며 한 변은 적어도 1이다', () => {
    expect(scaledSize(1920, 1080, 0.75)).toEqual([1440, 810]);
    expect(scaledSize(1920, 1080, 1.5)).toEqual([1920, 1080]);
    expect(scaledSize(1920, 1080, 0.1)).toEqual([480, 270]);
    expect(scaledSize(1, 1, 0.5)).toEqual([1, 1]);
    expect(scaledSize(800, 600, Number.NaN)).toEqual([800, 600]);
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
    // 모바일 GPU가 깊이를 lowp로 읽지 않게 샘플러도 highp
    expect(material.fragmentShader).toContain('precision highp sampler2D;');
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
      createSsao(SSAO_DEFAULTS),
      createDepthOfField(DEPTH_OF_FIELD_DEFAULTS),
      createLightShafts(LIGHT_SHAFTS_DEFAULTS, {
        box: new Object3D(),
        min: new Vector3(-1, -1, 0),
        max: new Vector3(1, 1, 1),
        mask: { texture: new Texture(), matrix: new Matrix4() },
        color: [1, 1, 1],
      }),
      createLensDistortion(LENS_DISTORTION_DEFAULTS),
      createLensFlare(LENS_FLARE_DEFAULTS),
      createBloom(BLOOM_DEFAULTS),
      createWetLens(WET_LENS_DEFAULTS),
      createTitleCard(TITLE_CARD_DEFAULTS, { texture: new Texture() }),
      createRetro(RETRO_DEFAULTS),
      createFilmLook(FILM_LOOK_DEFAULTS),
    ];
    expect(() => validatePassOrder(passes)).not.toThrow();
    // 모듈 목록(GPU 없이 순서를 검사하는 정보)의 성질이 만든 모듈과 같다.
    for (const p of passes) {
      const info = PASS_MODULES[p.name as keyof typeof PASS_MODULES];
      expect(info, p.name).toBeDefined();
      expect([info.kind, 'needsDepth' in info, 'warps' in info, 'needsMipmaps' in info, 'needsHdr' in info], p.name).toEqual([
        p.kind,
        p.needsDepth === true,
        p.warps === true,
        p.needsMipmaps === true,
        p.needsHdr === true,
      ]);
    }
    expect(Object.keys(PASS_MODULES).sort()).toEqual(passes.map((p) => p.name).sort());
    expect(passes.map((p) => [p.kind, p.needsDepth === true, p.warps === true, p.needsMipmaps === true])).toEqual([
      ['linear', true, false, false],
      ['linear', true, false, false],
      ['linear', true, false, false],
      ['linear', false, true, false],
      ['linear', false, false, false],
      ['linear', false, false, false],
      ['linear', false, true, true],
      ['linear', false, false, false],
      ['linear', false, true, false],
      ['display', false, false, false],
    ]);
    for (const p of passes) p.dispose();
  });
});

describe('체인 순서 값', () => {
  it('이름 목록의 순서 문제를 찾는다', () => {
    expect(passOrderProblem(['depthOfField', 'lightShafts', 'lensDistortion', 'wetLens', 'filmLook'])).toBeNull();
    expect(passOrderProblem([])).toBeNull();
    expect(passOrderProblem(['lensDistortion', 'depthOfField'])).toMatch(/휘는/);
    expect(passOrderProblem(['filmLook', 'lensDistortion'])).toMatch(/display/);
    expect(passOrderProblem(['nope'])).toMatch(/모르는/);
  });

  it('튜닝 목록 값은 순서 규칙을 검사한다', () => {
    const param = passChainParam(['depthOfField', 'lensDistortion', 'filmLook'], ['depthOfField', 'filmLook']);
    expect(param.type).toBe('list');
    expect(param.check?.(['lensDistortion', 'depthOfField'])).toMatch(/휘는/);
    expect(param.check?.(['depthOfField', 'lensDistortion', 'filmLook'])).toBeNull();
  });

  it('혼자 도는 모듈만 튜닝 값으로 만들 수 있다', () => {
    const standalone = Object.values(PASS_MODULES).filter((m) => m.standalone).map((m) => m.name).sort();
    expect(standalone).toEqual(['bloom', 'filmLook', 'lensDistortion', 'lensFlare', 'retro', 'ssao', 'wetLens']);
    const factories = standalonePassFactories({ lensDistortion: LENS_DISTORTION_DEFAULTS, filmLook: FILM_LOOK_DEFAULTS, retro: RETRO_DEFAULTS });
    expect(Object.keys(factories).sort()).toEqual(['filmLook', 'lensDistortion', 'retro']);
  });
});

describe('스크린 패스 목록', () => {
  const counted = () => {
    const made: string[] = [];
    const disposed: string[] = [];
    const factory = (name: string, extra: Partial<ScreenPass> & Record<string, unknown> = {}) => () => {
      made.push(name);
      return pass(name, { dispose: () => disposed.push(name), ...extra });
    };
    return { made, disposed, factory };
  };

  it('새로 들어온 모듈만 만들고 남은 모듈은 그대로 쓴다', () => {
    const { made, disposed, factory } = counted();
    const list = new ScreenPassList({ a: factory('a'), b: factory('b') }, true);
    const first = list.update(['a', 'b']);
    const second = list.update(['b', 'a']);
    expect(made).toEqual(['a', 'b']);
    expect(second).toEqual([first[1], first[0]]);
    // 빠지면 지우고, 다시 들어오면 새로 만든다.
    list.update(['b']);
    expect(disposed).toEqual(['a']);
    expect(list.get('a')).toBeUndefined();
    list.update(['a', 'b']);
    expect(made).toEqual(['a', 'b', 'a']);
    list.dispose();
    expect(disposed.sort()).toEqual(['a', 'a', 'b']);
    expect(() => list.update(['c'])).toThrow(/만들 수 없다/);
  });

  it('엔진에 맡기면 빠진 모듈을 지우지 않는다', () => {
    const { disposed, factory } = counted();
    const list = new ScreenPassList({ a: factory('a') }, false);
    list.update(['a']);
    list.update([]);
    list.dispose();
    expect(disposed).toEqual([]);
  });

  it('시각을 따라가는 모듈에 시각을 넣는다', () => {
    const seen: string[] = [];
    const list = new ScreenPassList(
      {
        film: () => Object.assign(pass('film'), { setClock: (s: number) => seen.push(`clock ${s}`) }),
        wet: () => Object.assign(pass('wet'), { setTime: (s: number) => seen.push(`time ${s}`) }),
      },
      true,
    );
    list.update(['film', 'wet']);
    list.tick({ clock: 5, scene: 2 });
    list.tick({ clock: 7 });
    expect(seen).toEqual(['clock 5', 'time 2', 'clock 7', 'time 7']);
  });

  it('움직임 줄이기를 넘긴다', () => {
    const seen: boolean[] = [];
    const list = new ScreenPassList({ retro: () => Object.assign(pass('retro'), { setStill: (s: boolean) => seen.push(s) }) }, true);
    list.update(['retro']);
    list.tick({ clock: 0, still: true });
    list.tick({ clock: 1 });
    expect(seen).toEqual([true, false]);
  });
});

describe('레트로 열화', () => {
  it('4×4 바이어 문턱은 16칸에 한 번씩 고르게 놓인다', () => {
    expect([0, 1, 2, 3].map((x) => bayer4(x, 0) * 16 - 0.5)).toEqual([0, 8, 2, 10]);
    const all = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) all.push(bayer4(x, y) * 16 - 0.5);
    expect(all.sort((a, b) => a - b)).toEqual([...Array(16).keys()]);
    expect(bayer4(5, 6)).toBe(bayer4(1, 2));
  });

  it('색 단계를 줄이고 디더링 몫만큼 문턱을 옮긴다', () => {
    expect(quantizeChannel(0.5, 256, 0.4)).toBe(0.5);
    expect(quantizeChannel(0.5, 3, 0)).toBe(0.5);
    expect(quantizeChannel(0.2, 3, 0)).toBe(0);
    expect(quantizeChannel(0.2, 3, 0.4)).toBe(0.5);
    expect(quantizeChannel(1, 32, 0.5)).toBe(1);
  });
});

describe('제목 카드', () => {
  it('그림 비율을 지키며 화면 위쪽 가운데에 놓인다', () => {
    const [x, y, w, h] = titleCardRect({ width: 0.8, top: 0.05, offsetX: 0 }, 4 / 3, 3);
    expect(x).toBeCloseTo(0.1);
    expect(w).toBeCloseTo(0.8);
    // 화면 픽셀로 잰 그림 비율이 3이다
    expect((w * 4) / (h * 3)).toBeCloseTo(3);
    expect(y + h).toBeCloseTo(0.95);
  });
});
