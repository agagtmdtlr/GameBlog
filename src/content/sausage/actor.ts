import { createRandom } from '../../lib/math/random';
import { add, clamp, dot, scale, sub, type Vec3 } from '../../lib/math/math';

/**
 * 소시지 캐릭터의 몸짓과 표정 (docs/content/sausage.md). 뼈마다 돌릴 각과 표정 세기만 계산하고 GPU와 DOM에 의존하지 않는다.
 * 몸짓마다 목표 자세를 시간의 함수로 정하고 지금 자세가 부드럽게 따라가므로, 몸짓을 아무 때나 바꿔도 튀지 않는다.
 */

/** 각은 캐릭터 축 기준 라디안: +X 캐릭터의 왼쪽, +Y 위, +Z 앞 */
export const BONES = [
  'Hips', 'Spine', 'Chest', 'Head', 'Crown', 'Knot',
  'UpperArm.L', 'LowerArm.L', 'Hand.L', 'UpperArm.R', 'LowerArm.R', 'Hand.R',
  'UpperLeg.L', 'LowerLeg.L', 'Foot.L', 'UpperLeg.R', 'LowerLeg.R', 'Foot.R',
] as const;
export type BoneName = (typeof BONES)[number];
/** 몸통이 휘는 뼈. 무게가 고르게 이어져 같은 각을 나눠 주면 몸통 전체가 매끈하게 휜다 */
const CURL: readonly BoneName[] = ['Spine', 'Chest', 'Head', 'Crown'];
/** 눌려 흔들리는 각을 몸통 뼈 하나가 갖는 몫 */
const LEAN_SHARE = 0.28;

/** 모델의 셰이프 키 이름 (`tools/blender/exportSausage.py`) */
export const MORPHS = [
  'Mouth_Close', 'Mouth_A', 'Mouth_I', 'Mouth_U', 'Mouth_E', 'Mouth_O', 'Blink_L', 'Blink_R', 'Smile_Eyes',
] as const;
export type MorphName = (typeof MORPHS)[number];
export type Vowel = 'A' | 'I' | 'U' | 'E' | 'O';

export type ActionName = 'wave' | 'dance' | 'jump' | 'surprise' | 'shy';
/** 몸짓이 이어지는 시간 (초). 춤은 다시 누를 때까지 춘다 */
const DURATION: Record<ActionName, number> = { wave: 2.6, dance: Infinity, jump: 1.3, surprise: 1.3, shy: 2.6 };

/** 몸통 캡슐 (미터): 누르기 판정에 쓴다 */
export const BODY = { bottom: 0.47, top: 1.01, radius: 0.29 };
/**
 * 의자에 앉은 자리 (미터): 캐릭터 원점(선 자세의 발바닥)이 오는 높이와 의자 축에서 앞으로 나온 거리.
 * 모델의 `Seat_Anchor`에서 `SEAT_CONTACT`를 뺀 값이다 (`tools/blender/gamingChair.py`)
 */
export const SEAT = { height: 0.601, forward: 0.148 };
/** 좌판에 닿는 몸통 바닥의 높이 (선 자세의 미터). 말랑하게 눌릴 때 이 높이가 그대로다 */
export const SEAT_CONTACT = 0.184;
/** 앉아서 다리를 앞으로 든 각 */
const SIT = 1.7;
const GRAVITY = 9.8;
const JUMP_SPEED = 2.2;
/** 뛰기 전에 웅크리는 시간 */
const CROUCH_SECONDS = 0.16;
/** 춤의 박자 (초당) */
const BEATS = 2.1;

type Targets = { bones: Partial<Record<BoneName, Vec3>>; morphs: Partial<Record<MorphName, number>>; yaw: number; squash: number };

/** 감쇠 진동: 건드리면 흔들리다 멎는다 */
class Spring {
  value = 0;
  velocity = 0;

  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}

  step(dt: number): void {
    this.velocity += (-this.stiffness * this.value - this.damping * this.velocity) * dt;
    this.value += this.velocity * dt;
  }
}

/** 의자에 앉아 `yaw`만큼 돈 캐릭터의 원점 */
export function seatOrigin(yaw: number): Vec3 {
  return [Math.sin(yaw) * SEAT.forward, SEAT.height, Math.cos(yaw) * SEAT.forward];
}

/** 시선(캐릭터 원점 기준)이 몸통 캡슐에 닿으면 닿은 높이(미터), 아니면 `null`. `lift`는 뛰어오른 높이 */
export function hitBody(origin: Vec3, direction: Vec3, lift = 0): number | null {
  // 시선과 세로 축 선분의 가장 가까운 두 점을 구해 거리를 반지름과 견준다.
  const bottom = BODY.bottom + lift;
  const span = BODY.top - BODY.bottom;
  const along = direction[1];
  const toOrigin = sub(origin, [0, bottom, 0]);
  const b = dot(direction, toOrigin);
  const denominator = 1 - along * along;
  const s = clamp(denominator > 1e-6 ? (toOrigin[1] - along * b) / denominator : 0, 0, span);
  const t = Math.max(0, s * along - b);
  const gap = sub(add(origin, scale(direction, t)), [0, bottom + s, 0]);
  return Math.hypot(...gap) <= BODY.radius ? bottom + s - lift : null;
}

export class SausageActor {
  readonly bones: Record<BoneName, Vec3>;
  readonly morphs: Record<MorphName, number>;
  /** 뛰어오른 높이 (미터) */
  lift = 0;
  /** 세로 배율. 가로는 부피가 그대로이도록 층이 맞춘다 */
  stretch = 1;
  /** 몸 전체가 도는 각 (라디안) */
  yaw = 0;
  action: ActionName | null = null;
  private actionTime = 0;
  private time = 0;
  private liftVelocity = 0;
  private airborne = false;
  private readonly squash = new Spring(260, 9);
  private readonly leanX = new Spring(120, 6);
  private readonly leanZ = new Spring(120, 6);
  private vowel: Vowel | null = null;
  /** 눌린 뒤 웃는 얼굴이 남은 시간 */
  private giggle = 0;
  private blinkIn = 1.5;
  private blinkTime = Infinity;
  private readonly random: () => number;

  constructor(seed = 7) {
    this.random = createRandom(seed);
    const targets = this.targets();
    this.bones = Object.fromEntries(BONES.map((b) => [b, targets.bones[b] ?? [0, 0, 0]])) as Record<BoneName, Vec3>;
    this.morphs = Object.fromEntries(MORPHS.map((m) => [m, 0])) as Record<MorphName, number>;
  }

  /** 몸짓을 시작한다. 춤을 추는 중에 다시 누르면 멈춘다. 공중에서는 새로 뛰지 않는다 */
  play(action: ActionName): void {
    if (action === 'dance' && this.action === 'dance') {
      this.action = null;
      return;
    }
    if (action === 'jump' && (this.airborne || this.action === 'jump')) return;
    this.action = action;
    this.actionTime = 0;
  }

  /** 누르고 있는 동안 그 입 모양을 한다 */
  sing(vowel: Vowel | null): void {
    this.vowel = vowel;
  }

  /**
   * 몸을 누른다. `height`는 닿은 높이(미터), `push`는 시선의 방향: 눌린 쪽으로 밀렸다가 말랑하게 돌아온다.
   */
  poke(height: number, push: Vec3): void {
    const high = clamp((height - BODY.bottom) / (BODY.top - BODY.bottom), 0, 1);
    this.squash.velocity -= 2.2;
    this.leanX.velocity += push[2] * (1 + 2 * high);
    this.leanZ.velocity -= push[0] * (1 + 2 * high);
    this.giggle = 1.2;
  }

  step(dt: number): void {
    this.time += dt;
    this.actionTime += dt;
    this.giggle = Math.max(0, this.giggle - dt);
    this.jump(dt);
    if (this.action && this.actionTime > DURATION[this.action]) this.action = null;
    this.squash.step(dt);
    this.leanX.step(dt);
    this.leanZ.step(dt);

    const targets = this.targets();
    const follow = 1 - Math.exp(-13 * dt);
    for (const bone of BONES) {
      const now = this.bones[bone];
      const goal = targets.bones[bone] ?? [0, 0, 0];
      this.bones[bone] = [now[0] + (goal[0] - now[0]) * follow, now[1] + (goal[1] - now[1]) * follow, now[2] + (goal[2] - now[2]) * follow];
    }
    this.yaw += (targets.yaw - this.yaw) * follow;
    this.stretch = clamp(1 + targets.squash + this.squash.value, 0.6, 1.35);

    const face = 1 - Math.exp(-22 * dt);
    for (const morph of MORPHS) this.morphs[morph] += ((targets.morphs[morph] ?? 0) - this.morphs[morph]) * face;
    this.blink(dt);
  }

  /** 휘는 흔들림까지 더한 뼈 각 (층이 쓴다) */
  boneAngle(bone: BoneName): Vec3 {
    const angle = this.bones[bone];
    const share = CURL.includes(bone) ? LEAN_SHARE : bone === 'Knot' ? -1.4 : 0;
    return share === 0 ? angle : [angle[0] + this.leanX.value * share, angle[1], angle[2] + this.leanZ.value * share];
  }

  private jump(dt: number): void {
    if (this.action === 'jump' && !this.airborne && this.lift === 0 && this.actionTime >= CROUCH_SECONDS && this.actionTime - dt < CROUCH_SECONDS) {
      this.airborne = true;
      this.liftVelocity = JUMP_SPEED;
      this.squash.velocity += 2.4;
    }
    if (!this.airborne) return;
    this.liftVelocity -= GRAVITY * dt;
    this.lift += this.liftVelocity * dt;
    if (this.lift <= 0) {
      this.lift = 0;
      this.airborne = false;
      this.squash.velocity -= 3.4;
    }
  }

  /** 가끔 눈을 감았다 뜬다. 웃는 눈일 때는 깜빡이지 않는다 */
  private blink(dt: number): void {
    this.blinkIn -= dt;
    this.blinkTime += dt;
    if (this.blinkIn <= 0) {
      this.blinkTime = 0;
      this.blinkIn = 1.8 + this.random() * 3.2;
    }
    const closed = this.blinkTime < 0.16 ? Math.sin((this.blinkTime / 0.16) * Math.PI) : 0;
    const amount = closed * (1 - this.morphs.Smile_Eyes);
    this.morphs.Blink_L = Math.max(this.morphs.Blink_L, amount);
    this.morphs.Blink_R = Math.max(this.morphs.Blink_R, amount);
  }

  private targets(): Targets {
    const t = this.time;
    const a = this.actionTime;
    const breath = Math.sin(t * 2.2);
    const sway = Math.sin(t * 1.1);
    const bones: Targets['bones'] = {
      // 등받이에 살짝 기대 앉는다
      Spine: [-0.04, 0, sway * 0.025],
      Chest: [-0.04, 0, 0],
      Head: [-0.02, sway * 0.04, -sway * 0.02],
      'UpperLeg.L': [-SIT, 0, 0],
      'LowerLeg.L': [0.14, 0, 0],
      'UpperLeg.R': [-SIT, 0, 0],
      'LowerLeg.R': [0.14, 0, 0],
      Knot: [0, 0, -sway * 0.08],
      'UpperArm.L': [0, 0, -0.95 + breath * 0.04],
      'LowerArm.L': [0, 0, -0.18],
      'UpperArm.R': [0, 0, 0.95 - breath * 0.04],
      'LowerArm.R': [0, 0, 0.18],
    };
    const morphs: Targets['morphs'] = {};
    let yaw = 0;
    let squash = breath * 0.008;

    if (this.action === 'wave') {
      bones['UpperArm.L'] = [0, 0, 0.75];
      bones['LowerArm.L'] = [0, 0, 0.1 + Math.sin(a * 12) * 0.35];
      bones['Hand.L'] = [0, 0, Math.sin(a * 12 - 0.6) * 0.25];
      bones.Chest = [0, 0, 0.07];
      bones.Head = [0, 0, 0.08];
      bones.Crown = [0, 0, 0.08];
      morphs.Smile_Eyes = 1;
    } else if (this.action === 'dance') {
      const beat = a * BEATS * Math.PI;
      const side = Math.sin(beat);
      const up = Math.sin(beat);
      bones.Hips = [0, 0, side * 0.08];
      bones.Spine = [0, side * 0.12, -side * 0.16];
      bones.Chest = [0, side * 0.1, -side * 0.12];
      bones.Head = [0, 0, side * 0.1];
      bones.Crown = [0, 0, side * 0.12];
      bones.Knot = [0, 0, side * 0.5];
      bones['UpperArm.L'] = [0, 0, 0.1 + up * 0.75];
      bones['UpperArm.R'] = [0, 0, -0.1 + up * 0.75];
      bones['LowerArm.L'] = [0, 0, 0.5];
      bones['LowerArm.R'] = [0, 0, -0.5];
      bones['UpperLeg.L'] = [-SIT - Math.max(0, side) * 0.4, 0, 0];
      bones['LowerLeg.L'] = [0.14 + Math.max(0, side) * 0.3, 0, 0];
      bones['UpperLeg.R'] = [-SIT - Math.max(0, -side) * 0.4, 0, 0];
      bones['LowerLeg.R'] = [0.14 + Math.max(0, -side) * 0.3, 0, 0];
      yaw = Math.sin(beat / 4) * 0.45;
      squash = Math.abs(Math.cos(beat)) * -0.06 + 0.03;
      // 네 박자마다 웃는 눈과 뜬 눈을 오간다
      morphs.Smile_Eyes = Math.floor((a * BEATS) / 4) % 2 === 0 ? 1 : 0;
      morphs.Mouth_A = Math.max(0, side) * 0.6;
    } else if (this.action === 'jump') {
      if (a < CROUCH_SECONDS) squash = -0.16;
      if (this.airborne) {
        bones['UpperArm.L'] = [0, 0, 0.8];
        bones['UpperArm.R'] = [0, 0, -0.8];
        bones['UpperLeg.L'] = [-SIT * 0.45, 0, 0.3];
        bones['UpperLeg.R'] = [-SIT * 0.45, 0, -0.3];
      }
      morphs.Mouth_A = this.airborne ? 1 : 0;
    } else if (this.action === 'surprise') {
      const shake = Math.sin(a * 60) * 0.03 * Math.max(0, 1 - a);
      bones.Chest = [-0.12, 0, shake];
      bones.Head = [-0.06, 0, -shake];
      bones['UpperArm.L'] = [0, 0, 0.35];
      bones['UpperArm.R'] = [0, 0, -0.35];
      bones['LowerArm.L'] = [0, 0, 0.6];
      bones['LowerArm.R'] = [0, 0, -0.6];
      morphs.Mouth_O = 1;
      squash = 0.07;
    } else if (this.action === 'shy') {
      const wiggle = Math.sin(a * 7);
      bones.Spine = [0, wiggle * 0.18, 0];
      bones.Chest = [0.06, wiggle * 0.16, 0];
      bones.Head = [0.08, 0, 0.08];
      bones.Crown = [0.08, 0, 0.08];
      bones['UpperArm.L'] = [0, -0.5, -0.8];
      bones['UpperArm.R'] = [0, 0.5, 0.8];
      bones['LowerArm.L'] = [0, -0.7, 0];
      bones['LowerArm.R'] = [0, 0.7, 0];
      morphs.Mouth_Close = 1;
      morphs.Smile_Eyes = 1;
    }

    if (this.giggle > 0) morphs.Smile_Eyes = 1;
    if (this.vowel) {
      for (const key of MORPHS) if (key.startsWith('Mouth_')) morphs[key] = 0;
      morphs[`Mouth_${this.vowel}`] = 1;
    }
    return { bones, morphs, yaw, squash };
  }
}
