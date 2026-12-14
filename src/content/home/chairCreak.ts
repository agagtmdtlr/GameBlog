/**
 * 의자를 돌릴 때 나는 "끼익끼익" (2026-12-14 사용자 요청: 의자를 돌릴 때 끼익끼익 돌아가는 소리가 난다).
 * 소리 리소스 없이 Web Audio로 만든다: 톱니파 음높이를 올렸다 내리며(끼-익), 빠르게 걸렸다 미끄러지는 떨림(마찰)을 음량에 건다.
 * 의자가 일정 각을 돌 때마다 한 번 끼익 하고, 빨리 돌릴수록 크고 높고 짧다. 놓은 뒤 천천히 멈출 때는 소리가 없다.
 * 돌리기는 `handheld/chairSwivel.ts`, 연결은 `handheldPage.ts`. docs/content/home/sound.md "의자"
 */
export const CHAIR_CREAK = {
  /** 이만큼(rad, 약 11°) 돌 때마다 한 번 끼익 한다. 끝에서 끝(80°)이면 일곱 번쯤 */
  step: 0.2,
  /** 이보다 느리면(rad/s) 소리가 없고, 그동안 돈 각도 세지 않는다 (놓은 뒤 출렁이며 멈출 때 조용하게) */
  minSpeed: 0.6,
  /** 이 빠르기(rad/s)에서 가장 크고 높고 짧다 */
  fullSpeed: 6,
  /** 끼익 한 번: 바탕 음높이(Hz), 가장 빠를 때 더 높아지는 비율, 길이(초, 느릴 때 → 빠를 때), 음량(느릴 때 → 빠를 때) */
  frequency: 820,
  pitchRise: 0.35,
  seconds: { slow: 0.3, fast: 0.14 },
  gain: { slow: 0.05, fast: 0.13 },
  /** 끼-익: 처음에서 이 비율만큼 올라갔다가 끝에서 이 비율로 내려온다 */
  glide: { start: 0.88, peak: 1.12, end: 0.97 },
  /** 마찰 떨림: 초당 걸림 수(Hz)와 깊이 (0~1) */
  chatter: { frequency: 46, depth: 0.55 },
  /** 같은 소리가 기계처럼 반복되지 않게 음높이를 흩는 폭 */
  spread: 0.06,
} as const;

export interface CreakVoice {
  readonly frequency: number;
  readonly seconds: number;
  readonly gain: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 빠르기(rad/s)에서 끼익 한 번의 음높이·길이·음량. 너무 느리면 null */
export function creakVoice(speed: number): CreakVoice | null {
  const { minSpeed, fullSpeed, frequency, pitchRise, seconds, gain } = CHAIR_CREAK;
  const s = Math.abs(speed);
  if (!(s >= minSpeed)) return null;
  const t = Math.min((s - minSpeed) / (fullSpeed - minSpeed), 1);
  return {
    frequency: frequency * (1 + pitchRise * t),
    seconds: mix(seconds.slow, seconds.fast, t),
    gain: mix(gain.slow, gain.fast, t),
  };
}

/** 돈 각을 모아 끼익 할 때를 정한다 */
export interface CreakCounter {
  /** 이번 프레임에 돈 각(rad)과 걸린 시간(초). 끼익 할 때면 그 빠르기(rad/s), 아니면 null */
  turn(delta: number, dt: number): number | null;
}

export function createCreakCounter(): CreakCounter {
  /** 소리 날 만큼 빠르게 도는 중인지와, 마지막 끼익 뒤로 돈 각 */
  let moving = false;
  let travelled = 0;
  return {
    turn(delta, dt) {
      if (!(dt > 0)) return null;
      const speed = Math.abs(delta) / dt;
      if (speed < CHAIR_CREAK.minSpeed) {
        moving = false;
        travelled = 0;
        return null;
      }
      // 돌기 시작하면 바로 한 번 난다
      if (!moving) {
        moving = true;
        travelled = 0;
        return speed;
      }
      travelled += Math.abs(delta);
      if (travelled < CHAIR_CREAK.step) return null;
      travelled = 0;
      return speed;
    },
  };
}

export interface ChairCreak {
  /** 의자를 잡을 때 부른다. 누르기 안에서 불러야 브라우저가 나중 소리를 막지 않는다 */
  unlock(): void;
  /** 프레임마다 의자가 돈 각(rad)과 시간(초) */
  turn(delta: number, dt: number): void;
  dispose(): void;
}

export function createChairCreak(): ChairCreak {
  let context: AudioContext | null = null;
  let disposed = false;
  /** 앞 끼익이 끝나는 때. 끝나기 전에는 겹쳐 내지 않는다 */
  let until = 0;
  const counter = createCreakCounter();

  const ensure = (): AudioContext | null => {
    if (context || disposed) return context;
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    context = new Ctor();
    return context;
  };

  const play = (ctx: AudioContext, voice: CreakVoice) => {
    const now = ctx.currentTime;
    if (now < until) return;
    const { glide, chatter, spread } = CHAIR_CREAK;
    const pitch = voice.frequency * (1 + (Math.random() * 2 - 1) * spread);
    const end = now + voice.seconds;
    until = end;

    const output = ctx.createGain();
    output.gain.setValueAtTime(0.0001, now);
    output.gain.exponentialRampToValueAtTime(voice.gain, now + voice.seconds * 0.15);
    output.gain.setValueAtTime(voice.gain, now + voice.seconds * 0.55);
    output.gain.exponentialRampToValueAtTime(0.0001, end);
    // 나무·쇠가 우는 듯한 띠만 남긴다
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = pitch * 2;
    band.Q.value = 3;
    band.connect(output).connect(ctx.destination);

    // 마찰 떨림: 음량이 초당 `chatter.frequency`번 걸렸다 풀린다
    const shake = ctx.createGain();
    shake.gain.value = 1 - chatter.depth / 2;
    shake.connect(band);
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = chatter.frequency * (1 + (Math.random() * 2 - 1) * spread);
    const depth = ctx.createGain();
    depth.gain.value = chatter.depth / 2;
    lfo.connect(depth).connect(shake.gain);

    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(pitch * glide.start, now);
    tone.frequency.linearRampToValueAtTime(pitch * glide.peak, now + voice.seconds * 0.4);
    tone.frequency.linearRampToValueAtTime(pitch * glide.end, end);
    tone.connect(shake);

    for (const node of [lfo, tone]) {
      node.start(now);
      node.stop(end);
    }
  };

  return {
    unlock() {
      const ctx = ensure();
      if (ctx) void ctx.resume();
    },
    turn(delta, dt) {
      const speed = counter.turn(delta, dt);
      if (speed === null || !context || context.state !== 'running') return;
      const voice = creakVoice(speed);
      if (voice) play(context, voice);
    },
    dispose() {
      disposed = true;
      void context?.close();
      context = null;
    },
  };
}
