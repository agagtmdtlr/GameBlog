import { describe, expect, it } from 'vitest';
import { Vector2, Vector3 } from 'three';
import {
  createOutlineMaterial,
  createPbrMaterial,
  PBR_TONE,
  TONE_MAPPINGS,
  MATERIAL_PRESETS,
  materialLabel,
  materialOptions,
  ORIGINAL_MATERIAL,
  pbrLookSlot,
  presetLook,
  createToonMaterial,
  resolveShading,
  SHADING_CHUNKS,
  SHADING_STYLES,
  SURFACE_KINDS,
} from '.';

/** 저장소의 모든 GLSL 원문 (공용 조각을 쓰는지 검사한다) */
const GLSL = import.meta.glob<string>('../../**/*.{vert,frag,glsl}', { query: '?raw', import: 'default', eager: true });

// 배열 uniform(`uniform mat4 이름[길이];`)도 이름으로 센다.
const declaredUniforms = (source: string) => [...source.matchAll(/^\s*uniform\s+\w+\s+(\w+)\s*(?:\[\s*\w+\s*\])?\s*;/gm)].map((m) => m[1]).sort();

describe('공용 셰이더 조각', () => {
  it('#include <shading/이름> 줄을 조각으로 바꾸고 같은 조각은 한 번만 넣는다', () => {
    const out = resolveShading('precision highp float;\n#include <shading/color>\n  #include <shading/color>\nvoid main() {}\n');
    expect(out.match(/vec3 acesFilm\(/g)).toHaveLength(1);
    expect(out.startsWith('precision highp float;\n')).toBe(true);
    expect(out).not.toContain('#include');
  });

  it('모르는 조각이면 예외를 던진다', () => {
    expect(() => resolveShading('#include <shading/nope>')).toThrow(/shading\/nope/);
  });

  it('three.js 내장 #include는 건드리지 않는다', () => {
    expect(resolveShading('#include <common>')).toBe('#include <common>');
  });

  it('조각은 uniform을 선언하지 않는다', () => {
    for (const [name, source] of Object.entries(SHADING_CHUNKS)) {
      expect(declaredUniforms(source), name).toEqual([]);
    }
  });

  it('저장소의 셰이더는 공용 조각에 있는 함수를 따로 정의하지 않는다', () => {
    const shared = Object.values(SHADING_CHUNKS).flatMap((source) =>
      [...source.matchAll(/^\w+\s+(\w+)\s*\([^)]*\)\s*\{/gm)].map((m) => m[1]),
    );
    expect(shared).toContain('acesFilm');
    for (const [file, source] of Object.entries(GLSL)) {
      if (file.startsWith('./chunks/') || file.includes('/lib/shading/chunks/')) continue;
      for (const name of shared) {
        expect(new RegExp(`^\\w+\\s+${name}\\s*\\(`, 'm').test(source), `${file}이 ${name}를 다시 정의한다`).toBe(false);
      }
    }
  });

  it('재질 번호마다 surface 조각에 무늬가 있다', () => {
    const numbers = Object.values(SURFACE_KINDS);
    expect(new Set(numbers).size).toBe(numbers.length);
    for (const kind of numbers.filter((n) => n > 0)) expect(SHADING_CHUNKS.surface).toMatch(new RegExp(`kind == ${kind}[^0-9]`));
  });

  it('저장소의 셰이더가 쓰는 공용 조각은 모두 있다', () => {
    for (const [file, source] of Object.entries(GLSL)) {
      for (const [, name] of source.matchAll(/#include +<shading\/([\w-]+)>/g)) {
        expect(Object.keys(SHADING_CHUNKS), file).toContain(name);
      }
    }
  });
});

describe('공용 스타일', () => {
  const materials = {
    toon: createToonMaterial({ lightDir: [0, 1, 0] }),
    outline: createOutlineMaterial({ thickness: 2, resolution: [800, 600], ink: [0, 0, 0] }),
    pbr: createPbrMaterial({ lightDir: [0, 1, 0] }),
  };

  it('스타일마다 만드는 함수가 있다', () => {
    expect(Object.keys(materials).sort()).toEqual(Object.keys(SHADING_STYLES).sort());
  });

  for (const [id, style] of Object.entries(SHADING_STYLES)) {
    it(`${id}: 조각이 풀려 있고 #version이 없다`, () => {
      for (const source of [style.vertexShader, style.fragmentShader]) {
        expect(source).not.toMatch(/#include +<shading\//);
        expect(source).not.toContain('#version');
      }
    });

    it(`${id}: 재질의 uniform이 셰이더가 선언한 uniform과 같다`, () => {
      const material = materials[id as keyof typeof materials];
      const declared = [...new Set([...declaredUniforms(style.vertexShader), ...declaredUniforms(style.fragmentShader)])].sort();
      expect(Object.keys(material.uniforms).sort()).toEqual(declared);
      expect(material.vertexShader).toBe(style.vertexShader);
      expect(material.fragmentShader).toBe(style.fragmentShader);
    });
  }

  it('공유 uniform과 Vector는 그대로 참조하고, 배열과 숫자는 재질마다 따로 갖는다', () => {
    const fade = { value: 0 };
    const light = new Vector3(0, 1, 0);
    const a = createToonMaterial({ lightDir: light, fade, color: [1, 0, 0] });
    const b = createToonMaterial({ lightDir: light, fade, color: [1, 0, 0] });
    expect(a.uniforms.uFade).toBe(fade);
    expect(a.uniforms.uLightDir.value).toBe(light);
    expect(a.uniforms.uColor).not.toBe(b.uniforms.uColor);
    fade.value = 0.5;
    expect(b.uniforms.uFade.value).toBe(0.5);

    const resolution = new Vector2(1, 1);
    const outline = createOutlineMaterial({ thickness: 2, resolution, ink: [0, 0, 0] });
    resolution.set(640, 480);
    expect(outline.uniforms.uResolution.value.x).toBe(640);
  });
});

describe('재질 프리셋과 슬롯', () => {
  it('처음 재질이 맨 앞이고, 프리셋은 무늬 번호와 선형 색을 준다', () => {
    const options = materialOptions('pbr');
    expect(options[0]).toBe(ORIGINAL_MATERIAL);
    expect(options).toHaveLength(Object.keys(MATERIAL_PRESETS).length + 1);
    expect(presetLook(ORIGINAL_MATERIAL)).toBeNull();
    expect(presetLook('metal.chrome')).toEqual({ baseColor: [0.9, 0.9, 0.92], roughness: 0.08, metallic: 1, surface: -1 });
    expect(presetLook('wood.dark')?.surface).toBe(SURFACE_KINDS.wood);
    expect(materialLabel(ORIGINAL_MATERIAL)).toBe('처음 재질');
    expect(materialLabel('없는것')).toBe('없는것');
  });

  it('슬롯은 프리셋을 새 uniform으로 넣고, 처음 재질로 처음 uniform 객체를 되돌린다', () => {
    const shared = { value: 0.42 };
    const a = createPbrMaterial({ lightDir: [0, 1, 0], baseColor: [0.1, 0.2, 0.3], roughness: shared, surface: SURFACE_KINDS.paper });
    const b = createPbrMaterial({ lightDir: [0, 1, 0] });
    const slot = pbrLookSlot(a, b);
    slot.apply(presetLook('metal.gold'));
    expect((a.uniforms.uBaseColor.value as Vector3).toArray()).toEqual([1, 0.77, 0.34]);
    expect(a.uniforms.uMetallic.value).toBe(1);
    expect(b.uniforms.uSurface.value).toBe(-1);
    // 이어진 uniform(튜닝 값 등)은 건드리지 않는다
    expect(shared.value).toBe(0.42);
    slot.apply(null);
    expect(a.uniforms.uRoughness).toBe(shared);
    expect((a.uniforms.uBaseColor.value as Vector3).toArray()).toEqual([0.1, 0.2, 0.3]);
    expect(a.uniforms.uSurface.value).toBe(SURFACE_KINDS.paper);
    expect(a.uniformsNeedUpdate).toBe(true);
  });
});

describe('PBR 톤 매핑', () => {
  it('모든 PBR 재질이 공유 uniform 하나를 읽고, 기본은 ACES다', () => {
    const a = createPbrMaterial({ lightDir: [0, 1, 0] });
    const b = createPbrMaterial({ lightDir: [0, 1, 0], exposure: 2 });
    expect(a.uniforms.uTone).toBe(PBR_TONE);
    expect(b.uniforms.uTone).toBe(PBR_TONE);
    expect(PBR_TONE.value.toArray()).toEqual([TONE_MAPPINGS.aces, 1, 1]);
    expect(a.fragmentShader).toContain('agxFilm(color * uTone.y, uTone.z)');
  });
});
