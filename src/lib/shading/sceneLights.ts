import type { Texture } from 'three';
import type { FloatInput, SharedUniform, Vec3Input } from './uniforms';
import type { LightMask, PbrOptions, PbrScreenLights, PbrShadow } from './styles/pbr/pbrMaterial';

/**
 * 장면 광원 묶음 (docs/lib/sceneLights.md, 2026-12-17 사용자 요청: 편집기만이 아니라 코어 광원 구조 개선).
 * 한 장면의 빛을 한곳에 모은다: 해(직사광과 그 그림자·가림 그림), 판 광원(앞쪽으로 퍼지는 화면 빛), 방 빛(환경 맵), 하늘·땅 앰비언트.
 * 재질은 `PbrOptions.lights`로 이 묶음 하나를 참조하고, 콘텐츠는 튜닝 값으로 묶음을 채운다.
 * 묶음 안의 값(배열·`Vector3`·공유 uniform)은 재질이 그 객체를 함께 참조하므로 고쳐 넣으면 모든 재질이 바로 따른다.
 */
export interface SceneLights {
  readonly sun: SceneSun;
  /** 환경 맵이 없을 때(또는 넣기 전) 비추는 반구 앰비언트 */
  readonly ambient?: { readonly sky: Vec3Input; readonly ground: Vec3Input; readonly up?: Vec3Input };
  /** 방 빛: 둘레에서 되비친 빛을 담은 환경 큐브 맵과 그 세기. 재질의 `roomBoost`가 세기에 곱해진다 */
  readonly room?: SceneRoom;
  /** 판 광원 (스스로 빛나는 화면·천장 등, `PbrScreenLights`) */
  readonly panels?: PbrScreenLights;
}

export interface SceneSun {
  /** 해 쪽 방향 (월드, 표면에서 빛 쪽. 길이는 상관없다) */
  readonly direction: Vec3Input;
  /** 직사광 색과 세기 (선형 RGB) */
  readonly color: Vec3Input;
  /** 해 그림자 (깊이 그림) */
  readonly shadow?: PbrShadow;
  /** 해를 가리는 그림 (창 구멍·잎 그늘 무늬) */
  readonly mask?: LightMask;
}

export interface SceneRoom {
  readonly map: Texture | SharedUniform<Texture | null>;
  readonly maxLod: FloatInput;
  readonly intensity: SharedUniform<number>;
}

/** 방 빛 배율 (`PbrOptions.roomBoost`): 숫자, 공유 uniform, 또는 그리기마다 읽는 함수 */
export type RoomBoost = FloatInput | (() => number);

/** 빛 옵션을 다 채운 재질 옵션 (`lights` 없이 `lightDir`이 있다) */
export type ResolvedPbrOptions = Omit<PbrOptions, 'lights' | 'roomBoost' | 'lightDir'> & { readonly lightDir: Vec3Input };

const boostValue = (boost: RoomBoost): number => (typeof boost === 'number' ? boost : typeof boost === 'function' ? boost() : boost.value);

/**
 * 방 빛 세기 × 배율 uniform. 묶음의 세기를 고쳐도, 배율이 공유 uniform이나 함수여도 그리기마다 따라간다.
 * 배율이 없으면 묶음의 세기 객체 그대로다.
 */
export function boostedRoomIntensity(room: SceneRoom, boost: RoomBoost | undefined): FloatInput {
  if (boost === undefined) return room.intensity;
  return {
    get value(): number {
      return room.intensity.value * boostValue(boost);
    },
    set value(_: number) {
      // 세기는 묶음(`SceneRoom.intensity`)에서만 바꾼다
    },
  };
}

/**
 * 재질 옵션의 `lights`를 낱낱의 빛 옵션(lightDir·lightColor·skyColor·groundColor·up·envMap·envMaxLod·envIntensity·lightMask·shadow·screenLights)으로 편다.
 * 따로 준 옵션이 묶음보다 이긴다 (예: 커튼만 다른 가림 그림). 펼친 값은 묶음의 객체를 그대로 참조하므로 셰이더 공유 키도 묶음 없이 쓴 것과 같다.
 */
export function resolveSceneLights(options: PbrOptions): ResolvedPbrOptions {
  const { lights, roomBoost, ...rest } = options;
  if (!lights) {
    if (rest.lightDir === undefined) throw new Error('PBR 재질에는 lightDir나 lights가 있어야 한다');
    if (roomBoost !== undefined) throw new Error('roomBoost는 lights(방 빛)가 있을 때만 쓴다');
    return rest as ResolvedPbrOptions;
  }
  const room = lights.room;
  const out: Record<string, unknown> = {
    lightDir: lights.sun.direction,
    lightColor: lights.sun.color,
    skyColor: lights.ambient?.sky,
    groundColor: lights.ambient?.ground,
    up: lights.ambient?.up,
    envMap: room?.map,
    envMaxLod: room?.maxLod,
    envIntensity: room ? boostedRoomIntensity(room, roomBoost) : undefined,
    lightMask: lights.sun.mask,
    shadow: lights.sun.shadow,
    screenLights: lights.panels,
  };
  for (const [key, value] of Object.entries(rest)) if (value !== undefined) out[key] = value;
  for (const key of Object.keys(out)) if (out[key] === undefined) delete out[key];
  return out as ResolvedPbrOptions;
}
