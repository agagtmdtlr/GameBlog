import { Group, Mesh, type MeshStandardMaterial, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SURFACE_KINDS } from '../../../../lib/shading';
import { pbrSlotted, type PbrMaterial } from './pbr';
import { assetUrl } from '../../../../lib/assets/assetUrl';
import { DUSK } from './duskRoom';
import { ENVIRONMENT, LIGHT_DIRECTION } from './materials';
import { windowLightMask } from './windowLight';
import { SCREEN_LIGHTS } from './screenLight';
import { deskSlot, type DeskSlots } from './deskMaterials';
import { SUN_SHADOW } from './sunShadow';
import { wear } from './wear';

/**
 * 게임기 곁 책상에 풀어 놓은 유선 이어폰 (2026-12-04 사용자 요청). 사용자가 받아 둔 외부 모델(리소스 `handheld/earphones`)을 쓴다.
 * 저작권: "Wired Earphones - Handsfree - Low Poly 3D" (https://skfb.ly/oZwIZ) by Ethereal Grace, CC BY 4.0.
 * 화면에 보이는 저작권 표시는 `src/content/home/credits.ts`에 있다. 모델을 바꾸거나 빼면 그 목록도 고친다.
 *
 * 모델은 미터 단위(가로 14cm), y 위로 책상에 판판하게 놓인 꼴이다. 월드 1 = 9cm(게임기 몸체 너비)로 키우고 z 위로 세운다.
 * 모델에 든 재질(바탕 그림 하나)은 그림만 받아 공용 PBR 재질로 바꾼다 (다른 소품과 같은 해 질 녘 빛·창 틈새 빛줄기를 받게).
 */
export const EARPHONES = {
  /** 모델 단위(미터) → 월드 */
  scale: 1 / 0.09,
  /** 매끈한 플라스틱 */
  roughness: 0.3,
  /** 빛줄기 밖에서 묻히지 않게 방 빛(환경 맵)에 곱하는 몫 (키보드의 `roomBoost`와 같은 꾀) */
  roomBoost: 1.6,
} as const;

/** 공유 방 빛 세기에 `roomBoost`를 곱한 값 (맵을 나중에 넣어도 따라간다) */
const roomLight = {
  get value(): number {
    return ENVIRONMENT.intensity.value * EARPHONES.roomBoost;
  },
  set value(_: number) {
    // 세기는 공유 uniform(`ENVIRONMENT.intensity`)에서만 바꾼다.
  },
};

function material(map: Texture | null): PbrMaterial {
  return pbrSlotted({
    baseColor: [1, 1, 1],
    roughness: EARPHONES.roughness,
    lightDir: LIGHT_DIRECTION,
    lightColor: DUSK.sunColor,
    skyColor: DUSK.skyColor,
    groundColor: DUSK.groundColor,
    surface: SURFACE_KINDS.glossyPlastic,
    wear: wear('plasticGlossy'),
    metersPerUnit: 0.09,
    ...(map ? { map } : {}),
    envMap: ENVIRONMENT.map,
    envMaxLod: ENVIRONMENT.maxLod,
    envIntensity: roomLight,
    lightMask: windowLightMask(),
    screenLights: SCREEN_LIGHTS,
    shadow: SUN_SHADOW,
  });
}

export interface DeskEarphones {
  /** 기준 자리(배치 파일 `earphones`)에 놓이는 그룹. 모델은 불러온 뒤 들어간다 */
  readonly group: Group;
  /** 모델을 다 불러와 그룹에 넣었을 때 (못 불러오면 빈 채로 끝난다) */
  readonly loaded: Promise<void>;
  /** 재질 슬롯 (몸체·줄이 함께 쓰는 재질 하나). 모델을 불러온 뒤 채워진다 */
  readonly slots: DeskSlots;
}

/** 이어폰 소품. 모델은 따로 불러와 다 오면 `loaded`가 풀린다 (부르는 쪽이 다시 그린다) */
export function createDeskEarphones(): DeskEarphones {
  const group = new Group();
  group.name = 'earphones';
  const slots: DeskSlots = {};

  const loaded = new GLTFLoader()
    .loadAsync(assetUrl('handheld/earphones'))
    .then((gltf) => {
      const model = gltf.scene;
      // glTF는 y 위다. 눕힌 책상 판은 z 위라 x 축으로 세운다.
      model.rotation.x = Math.PI / 2;
      model.scale.setScalar(EARPHONES.scale);
      const materials: PbrMaterial[] = [];
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return;
        const original = child.material as MeshStandardMaterial;
        const shaded = material(original.map);
        original.map = null;
        original.dispose();
        child.material = shaded;
        child.castShadow = true;
        materials.push(shaded);
      });
      slots.earphonesBody = deskSlot('earphonesBody', ...materials);
      group.add(model);
    })
    .catch((error: unknown) => {
      console.warn('이어폰 모델을 불러오지 못했다', error);
    });
  return { group, loaded, slots };
}
