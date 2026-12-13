import { describe, expect, it } from 'vitest';
import { BoxGeometry, DepthTexture, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderMaterial, Vector2, Vector3, type Material, type Object3D, type WebGLRenderTarget } from 'three';
import { createPbrMaterial, PBR_SCREEN_LIGHTS, type PbrOptions } from '..';
import {
  DeferredRenderer,
  deferrable,
  GBUFFER_FRAGMENT_SHADER,
  GBUFFER_LAYOUT,
  isPbrMaterial,
  LIGHTING_FRAGMENT_SHADER,
  LIGHTING_VERTEX_SHADER,
} from './deferred';

const declaredUniforms = (source: string) => [...source.matchAll(/^\s*uniform\s+\w+\s+(\w+)\s*(?:\[\s*\w+\s*\])?\s*;/gm)].map((m) => m[1]);

/** 파츠들이 함께 쓰는 빛 (메인 페이지 `materials.ts`처럼) */
function sharedLights(): PbrOptions {
  return {
    lightDir: new Vector3(1, 2, 3),
    lightColor: [2, 0.8, 0.3],
    skyColor: [0.1, 0.1, 0.1],
    groundColor: [0.05, 0.04, 0.03],
    envMap: { value: null },
    envIntensity: { value: 0.25 },
    shadow: { texture: new DepthTexture(4, 4), matrix: new Matrix4(), texel: 1 / 4 },
    screenLights: {
      count: { value: 2 },
      positions: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
      normals: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3(0, 0, 1)),
      colors: Array.from({ length: PBR_SCREEN_LIGHTS }, () => new Vector3()),
      size: 0.5,
    },
  };
}

describe('디퍼드 셰이더', () => {
  it('G버퍼·조명 패스 원문은 조각이 풀려 있고 각자 판을 켜는 함수를 갖는다', () => {
    for (const source of [GBUFFER_FRAGMENT_SHADER, LIGHTING_FRAGMENT_SHADER, LIGHTING_VERTEX_SHADER]) {
      expect(source).not.toMatch(/#include +<shading\//);
      expect(source).not.toContain('#version');
    }
    expect(GBUFFER_FRAGMENT_SHADER).toMatch(/void pbrWriteGBuffer\(/);
    expect(GBUFFER_FRAGMENT_SHADER.match(/layout\(location = \d\) out vec4/g)).toHaveLength(GBUFFER_LAYOUT.length);
    expect(LIGHTING_FRAGMENT_SHADER).toMatch(/bool pbrReadGBuffer\(/);
    expect(LIGHTING_FRAGMENT_SHADER).toContain('gl_FragDepth = depth;');
    // 같은 조각을 두 번 넣지 않는다
    expect(GBUFFER_FRAGMENT_SHADER.match(/vec2 gbufferEncodeNormal\(/g)).toHaveLength(1);
    expect(LIGHTING_FRAGMENT_SHADER.match(/vec3 acesFilm\(/g)).toHaveLength(1);
  });

  it('조명 패스 재질이 셰이더가 선언한 uniform을 모두 갖는다 (남는 것은 PBR 정점 셰이더 몫뿐)', () => {
    const renderer = new DeferredRenderer(createPbrMaterial(sharedLights()));
    const declared = new Set([...declaredUniforms(LIGHTING_VERTEX_SHADER), ...declaredUniforms(LIGHTING_FRAGMENT_SHADER)]);
    const keys = Object.keys(renderer.lighting.uniforms);
    expect([...declared].filter((name) => !keys.includes(name))).toEqual([]);
    expect(keys.filter((name) => !declared.has(name))).toEqual(['uBaseColor']);
    expect(renderer.lighting.defines.PBR_LIGHTING_PASS).toBe('');
    renderer.dispose();
  });
});

describe('디퍼드로 그릴 재질 고르기', () => {
  const lights = sharedLights();
  const lighting = createPbrMaterial(lights);

  it('빛 값이 같은 불투명 공용 PBR이면 디퍼드다 (환경 빛 세기·그림자 유무는 달라도 된다)', () => {
    expect(deferrable(createPbrMaterial({ ...lights, baseColor: [0.3, 0.2, 0.1], roughness: 0.7 }), lighting)).toBe(true);
    expect(deferrable(createPbrMaterial({ ...lights, envIntensity: 0.1 }), lighting)).toBe(true);
    expect(deferrable(createPbrMaterial({ ...lights, shadow: undefined, screenLights: undefined }), lighting)).toBe(true);
    expect(isPbrMaterial(lighting)).toBe(true);
    expect(isPbrMaterial(new MeshBasicMaterial())).toBe(false);
  });

  it('반투명·천·하늘 가림·다른 빛이면 포워드다', () => {
    expect(deferrable(createPbrMaterial({ ...lights, opacity: 0.5 }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, sheen: [0.2, 0.2, 0.2] }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, translucency: [0.3, 0.3, 0.3] }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, lightColor: [1, 1, 1] }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, exposure: 1.2 }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, shadow: { texture: new DepthTexture(4, 4), matrix: new Matrix4(), texel: 1 / 4 } }), lighting)).toBe(false);
    expect(
      deferrable(
        createPbrMaterial({
          ...lights,
          occlusion: { texture: { value: null }, matrices: [], directions: [], views: 1 },
        }),
        lighting,
      ),
    ).toBe(false);
  });

  it('G버퍼가 담는 범위를 넘는 값이면 포워드다', () => {
    expect(deferrable(createPbrMaterial({ ...lights, emissive: [9, 0, 0] }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, baseColor: [2.5, 1, 1] }), lighting)).toBe(false);
    expect(deferrable(createPbrMaterial({ ...lights, emissive: [1.6, 0.4, 0.1] }), lighting)).toBe(true);
  });
});

describe('디퍼드 렌더러', () => {
  /** 그릴 때마다 보이는 물체와 그 재질을 적는 가짜 렌더러 */
  function fakeRenderer() {
    const draws: { target: WebGLRenderTarget | null; drawn: [string, Material][] }[] = [];
    let current: WebGLRenderTarget | null = null;
    const renderer = {
      autoClear: true,
      capabilities: { isWebGL2: true },
      extensions: { has: () => true },
      setRenderTarget(target: WebGLRenderTarget | null) {
        current = target;
      },
      clear() {},
      getDrawingBufferSize: (v: Vector2) => v.set(8, 6),
      render(scene: Scene) {
        const drawn: [string, Material][] = [];
        scene.traverseVisible((o: Object3D) => {
          if ((o as Mesh).isMesh) drawn.push([o.name, (o as Mesh).material as Material]);
        });
        draws.push({ target: current, drawn });
      },
    };
    return { renderer, draws };
  }

  it('G버퍼 → 조명 패스 → 포워드로 나눠 그리고, 끝나면 재질과 보이기를 되돌린다', () => {
    const lights = sharedLights();
    const deferred = new DeferredRenderer(createPbrMaterial(lights));
    const scene = new Scene();
    const box = new BoxGeometry();
    const solid = createPbrMaterial({ ...lights, baseColor: [0.4, 0.3, 0.2] });
    const glass = createPbrMaterial({ ...lights, opacity: 0.3 });
    const label = new MeshBasicMaterial();
    const a = Object.assign(new Mesh(box, solid), { name: 'a' });
    const b = Object.assign(new Mesh(box, glass), { name: 'b' });
    const c = Object.assign(new Mesh(box, label), { name: 'c' });
    const hidden = Object.assign(new Mesh(box, solid), { name: 'hidden', visible: false });
    scene.add(a, b, c, hidden);
    const { renderer, draws } = fakeRenderer();
    const output = { width: 8, height: 6 } as WebGLRenderTarget;

    deferred.render(renderer as never, scene, new PerspectiveCamera(), output);

    expect(draws).toHaveLength(3);
    // 1. G버퍼: 디퍼드 물체만, G버퍼 판 재질로
    expect(draws[0].target).not.toBe(output);
    expect(draws[0].drawn.map(([name]) => name)).toEqual(['a']);
    expect((draws[0].drawn[0][1] as ShaderMaterial).fragmentShader).toBe(GBUFFER_FRAGMENT_SHADER);
    expect((draws[0].drawn[0][1] as ShaderMaterial).uniforms).toBe(solid.uniforms);
    // 2. 조명 패스: 화면 삼각형 하나
    expect(draws[1].target).toBe(output);
    expect(draws[1].drawn.map(([, m]) => m)).toEqual([deferred.lighting]);
    // 3. 포워드: 나머지
    expect(draws[2].target).toBe(output);
    expect(draws[2].drawn.map(([name]) => name)).toEqual(['b', 'c']);
    // 되돌림
    expect(a.material).toBe(solid);
    expect([a.visible, b.visible, c.visible, hidden.visible]).toEqual([true, true, true, false]);
    expect(renderer.autoClear).toBe(true);
    expect(deferred.lastSplit).toEqual({ deferred: 1, forward: 2 });
    deferred.dispose();
  });

  it('재질이 다시 지어지면 G버퍼 판도 새로 만들고, 같은 재질이면 같은 판을 쓴다', () => {
    const lights = sharedLights();
    const deferred = new DeferredRenderer(createPbrMaterial(lights));
    const scene = new Scene();
    const solid = createPbrMaterial(lights);
    scene.add(new Mesh(new BoxGeometry(), solid), new Mesh(new BoxGeometry(), solid));
    const { renderer, draws } = fakeRenderer();
    deferred.render(renderer as never, scene, new PerspectiveCamera(), null);
    const first = draws[0].drawn.map(([, m]) => m);
    expect(first[0]).toBe(first[1]);
    solid.needsUpdate = true;
    deferred.render(renderer as never, scene, new PerspectiveCamera(), null);
    expect(draws[3].drawn[0][1]).not.toBe(first[0]);
    deferred.dispose();
  });
});
