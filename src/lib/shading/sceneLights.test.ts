import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { resolveSceneLights, type SceneLights } from './sceneLights';
import { pbrShareKey } from './styles/pbr/pbrShareKey';

const lights = (): SceneLights => ({
  sun: { direction: new Vector3(0, 1, 0), color: [2, 1, 0.5] },
  ambient: { sky: [0.1, 0.1, 0.1], ground: [0.05, 0.05, 0.05] },
  room: { map: { value: null }, maxLod: { value: 8 }, intensity: { value: 0.25 } },
});

describe('장면 광원 묶음', () => {
  it('묶음을 낱낱의 빛 옵션으로 펴고, 따로 준 옵션이 이긴다', () => {
    const scene = lights();
    const own = new Vector3(1, 0, 0);
    const out = resolveSceneLights({ lights: scene, lightDir: own, roughness: 0.3 });
    expect(out.lightDir).toBe(own);
    expect(out.lightColor).toBe(scene.sun.color);
    expect(out.skyColor).toBe(scene.ambient!.sky);
    expect(out.envMap).toBe(scene.room!.map);
    expect(out.envIntensity).toBe(scene.room!.intensity);
    expect(out.roughness).toBe(0.3);
    expect('lights' in out).toBe(false);
    expect('shadow' in out).toBe(false);
  });

  it('방 빛 배율은 묶음의 세기를 따라 곱한다', () => {
    const scene = lights();
    let boost = 2;
    const fromNumber = resolveSceneLights({ lights: scene, roomBoost: 1.5 }).envIntensity as { value: number };
    const fromFunction = resolveSceneLights({ lights: scene, roomBoost: () => boost }).envIntensity as { value: number };
    expect(fromNumber.value).toBeCloseTo(0.375);
    scene.room!.intensity.value = 0.5;
    boost = 3;
    expect(fromNumber.value).toBeCloseTo(0.75);
    expect(fromFunction.value).toBeCloseTo(1.5);
  });

  it('묶음으로 만든 재질과 같은 값을 낱낱이 준 재질은 셰이더 공유 키가 같다', () => {
    const scene = lights();
    const direct = { lightDir: scene.sun.direction, lightColor: scene.sun.color, skyColor: scene.ambient!.sky, groundColor: scene.ambient!.ground, envMap: scene.room!.map, envMaxLod: scene.room!.maxLod, envIntensity: scene.room!.intensity, roughness: 0.5 };
    expect(pbrShareKey(resolveSceneLights({ lights: scene, roughness: 0.5 }), {})).toBe(pbrShareKey(direct, {}));
  });

  it('묶음도 빛 방향도 없으면 알린다', () => {
    expect(() => resolveSceneLights({ roughness: 1 })).toThrow();
    expect(() => resolveSceneLights({ lightDir: [0, 1, 0], roomBoost: 2 })).toThrow();
  });
});
