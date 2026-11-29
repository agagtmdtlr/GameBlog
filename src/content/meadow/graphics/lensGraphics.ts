import lensFrag from '../shaders/lens.frag?raw';
import type { PostProcess } from '../../../engine/render/graphics';
import { CAMCORDER } from '../objects/camcorder';

/**
 * 캠코더 렌즈 후처리 (`shaders/lens.frag`): 가장자리 배럴 왜곡과 색 번짐, 렌즈 유리에 맺히고 흘러내리는 빗방울.
 * 세기는 `CAMCORDER.lens`, `CAMCORDER.drops`다. 빗방울은 씬 시간을 따라가 일시 정지하면 멈춘다.
 */
export class LensPostProcess implements PostProcess {
  readonly fragmentShader = lensFrag;
  readonly uniforms;

  constructor() {
    const { lens, drops } = CAMCORDER;
    const [near, fine] = drops.beads;
    this.uniforms = {
      uTime: { value: 0 },
      uEdge: { value: lens.edge },
      uChroma: { value: lens.chroma },
      // 맺힌 방울 두 겹: 칸 크기, 확률, 반지름 범위(칸 크기의 몫)
      uBeadNear: { value: [near.cell, near.chance, ...near.radius] },
      uBeadFine: { value: [fine.cell, fine.chance, ...fine.radius] },
      uBeadLife: { value: [...drops.life] },
      // 흐르는 방울: 줄 폭, 있을 확률, 자국 길이, 비추는 넓이
      uSlide: { value: [drops.column, drops.active, drops.trail, drops.refraction] },
      uSlidePeriod: { value: [...drops.period] },
      uSlideStops: { value: [...drops.stops] },
      uSlideRadius: { value: [...drops.slideRadius] },
    };
  }

  /** 빗방울이 따라가는 시각 (씬 시간, 초) */
  setTime(time: number): void {
    this.uniforms.uTime.value = time;
  }
}
