import type { Node } from 'three/webgpu';
import type { Environment } from '../../../../runtime/frame';
import { normalize } from '../../../../lib/math/math';
import type { FieldLook, FieldShadeInput } from '../../graphics/fieldMaterial';
import { createHoloUniforms, holoShade } from '../shaders/holo';
import { TUNED } from '../tuning';

/**
 * 홀로그램 들판의 음영 갈래: 모든 개체를 녹은 호일 같은 무지개빛 크롬으로 (shaders/holo.ts).
 * 물결이 흐르는 시각은 `time`에 넣는다 (씬 시간, 일시 정지하면 멈춘다).
 */
export class HoloLook implements FieldLook {
  time = 0;
  private readonly u = createHoloUniforms();

  shade(input: FieldShadeInput): Node<'vec3'> {
    return holoShade(this.u, input);
  }

  update(environment: Environment): void {
    const { u } = this;
    const h = TUNED.holo;
    u.time.value = this.time;
    u.lightDir.value.fromArray(normalize(environment.lightDirection));
    u.lightColor.value.fromArray(environment.lightColor);
    u.rippleScale.value = h.rippleScale;
    u.rippleDepth.value = h.rippleDepth;
    u.rippleFlow.value = h.rippleFlow;
    u.filmAngle.value = h.filmAngle;
    u.filmRipple.value = h.filmRipple;
    u.filmSaturation.value = h.filmSaturation;
    u.filmSilver.value.fromArray(h.filmSilver);
    u.envIntensity.value = h.envIntensity;
    u.envStripes.value = h.envStripes;
    u.specPower.value = h.specPower;
    u.specIntensity.value = h.specIntensity;
    u.diffuse.value = h.diffuse;
  }
}
