import { Color, Mesh, PlaneGeometry } from 'three';
import { createPbrMaterial, SURFACE_KINDS } from '../../../lib/shading';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';

/**
 * 게임기와 잡지를 올려 둔 나무 책상 (2026-11-30 사용자 요청, 그림자만 받던 투명 바닥을 대체).
 * 공용 PBR의 나무 무늬(`SURFACE_KINDS.wood`)로 결이 눕힌 판의 x(게임기 가로)를 따라 흐른다.
 * 공용 PBR 재질은 그림자를 받지 않아, 게임기 그림자는 바로 위에 깐 그림자 판(`handheldView`)이 받는다.
 */
export const DESK = {
  /** 한 변 길이 (화면 끝까지 덮게 넉넉히) */
  size: 16,
  /** 나무 색 (sRGB, 호두나무 빛 갈색) */
  color: 0x5a3622,
  /** 월드 단위 1이 몇 미터인지 (게임기 너비 9cm와 같은 비율) */
  metersPerUnit: 0.09,
} as const;

export function createWoodDesk(): Mesh {
  const c = new Color(DESK.color);
  const material = createPbrMaterial({
    baseColor: [c.r, c.g, c.b],
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.wood,
    metersPerUnit: DESK.metersPerUnit,
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: ENVIRONMENT.intensity,
    lightMask: windowLightMask(),
  });
  const desk = new Mesh(new PlaneGeometry(DESK.size, DESK.size), material);
  desk.name = 'desk';
  return desk;
}
