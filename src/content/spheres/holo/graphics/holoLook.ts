import { type IUniform, Vector3 } from 'three';
import holoGlsl from '../shaders/holo.glsl?raw';
import type { Environment } from '../../../../runtime/frame';
import { normalize } from '../../../../lib/math/math';
import { resolveShading } from '../../../../lib/shading';
import type { FieldLook } from '../../graphics/fieldMaterial';
import { TUNED } from '../tuning';

/**
 * 홀로그램 들판의 음영 갈래: 모든 개체를 녹은 호일 같은 무지개빛 크롬으로 (shaders/holo.glsl).
 * 물결이 흐르는 시각은 `time`에 넣는다 (씬 시간, 일시 정지하면 멈춘다).
 */
export class HoloLook implements FieldLook {
  time = 0;

  fragmentShader(source: string): string {
    return resolveShading(source.replace('#include <spheres/material>', holoGlsl));
  }

  uniforms(): Record<string, IUniform> {
    return {
      uHoloTime: { value: 0 },
      uLightDir: { value: new Vector3() },
      uLightColor: { value: new Vector3() },
      uRippleScale: { value: 1 },
      uRippleDepth: { value: 0 },
      uRippleFlow: { value: 0 },
      uFilmAngle: { value: 0 },
      uFilmRipple: { value: 0 },
      uFilmSaturation: { value: 0 },
      uFilmSilver: { value: new Vector3() },
      uEnvIntensity: { value: 0 },
      uEnvStripes: { value: 0 },
      uSpecPower: { value: 1 },
      uSpecIntensity: { value: 0 },
      uDiffuse: { value: 0 },
    };
  }

  update(u: Record<string, IUniform>, environment: Environment): void {
    const h = TUNED.holo;
    u.uHoloTime.value = this.time;
    u.uLightDir.value.fromArray(normalize(environment.lightDirection));
    u.uLightColor.value.fromArray(environment.lightColor);
    u.uRippleScale.value = h.rippleScale;
    u.uRippleDepth.value = h.rippleDepth;
    u.uRippleFlow.value = h.rippleFlow;
    u.uFilmAngle.value = h.filmAngle;
    u.uFilmRipple.value = h.filmRipple;
    u.uFilmSaturation.value = h.filmSaturation;
    u.uFilmSilver.value.fromArray(h.filmSilver);
    u.uEnvIntensity.value = h.envIntensity;
    u.uEnvStripes.value = h.envStripes;
    u.uSpecPower.value = h.specPower;
    u.uSpecIntensity.value = h.specIntensity;
    u.uDiffuse.value = h.diffuse;
  }
}
