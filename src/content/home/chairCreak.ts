import { openChannel, type AudioChannel } from './audioMixer';
import { TUNED } from './handheld/tuning';

/**
 * 의자를 돌릴 때 나는 "끼익끼익" (2026-12-14 사용자 요청: 의자를 돌릴 때 끼익끼익 돌아가는 소리가 난다).
 * 소리 리소스 없이 Web Audio로 만든다: 톱니파 음높이를 올렸다 내리며(끼-익), 빠르게 걸렸다 미끄러지는 떨림(마찰)을 음량에 건다.
 * 의자가 일정 각을 돌 때마다 한 번 끼익 하고, 빨리 돌릴수록 크고 높고 짧다. 놓은 뒤 천천히 멈출 때는 소리가 없다.
 * 돌리기는 `handheld/chairSwivel.ts`, 연결은 `handheldPage.ts`. docs/content/home/sound.md "의자"
 * 크기·음색·간격은 튜닝 `soundChair`다 (편집기의 소리 탭).
 */

export type CreakValues = Readonly<typeof TUNED.soundChair>;

export interface CreakVoice {
  readonly frequency: number;
  readonly seconds: number;
  readonly gain: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 빠르기(rad/s)에서 끼익 한 번의 음높이·길이·음량. 너무 느리면 null */
export function creakVoice(speed: number, values: CreakValues = TUNED.soundChair): CreakVoice | null {
  const { minSpeed, fullSpeed, frequency, pitchRise, secondsSlow, secondsFast, gainSlow, gainFast } = values;
  const s = Math.abs(speed);
  if (!(s >= minSpeed)) return null;
  const t = Math.min((s - minSpeed) / (fullSpeed - minSpeed), 1);
  return {
    frequency: frequency * (1 + pitchRise * t),
    seconds: mix(secondsSlow, secondsFast, t),
    gain: mix(gainSlow, gainFast, t),
  };
}

/** 돈 각을 모아 끼익 할 때를 정한다 */
export interface CreakCounter {
  /** 이번 프레임에 돈 각(rad)과 걸린 시간(초). 끼익 할 때면 그 빠르기(rad/s), 아니면 null */
  turn(delta: number, dt: number): number | null;
}

export function createCreakCounter(values: CreakValues = TUNED.soundChair): CreakCounter {
  /** 소리 날 만큼 빠르게 도는 중인지와, 마지막 끼익 뒤로 돈 각 */
  let moving = false;
  let travelled = 0;
  return {
    turn(delta, dt) {
      if (!(dt > 0)) return null;
      const speed = Math.abs(delta) / dt;
      if (speed < values.minSpeed) {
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
      if (travelled < values.step) return null;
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
  /** 편집기의 미리 듣기: 이 빠르기(rad/s)로 돌릴 때의 끼익 한 번 */
  preview(speed: number): void;
  dispose(): void;
}

/** 들리지 않는 크기 */
const SILENT = 0.0001;

export function createChairCreak(): ChairCreak {
  let channel: AudioChannel | null = null;
  let disposed = false;
  /** 앞 끼익이 끝나는 때. 끝나기 전에는 겹쳐 내지 않는다 */
  let until = 0;
  const counter = createCreakCounter();

  const ensure = (): AudioChannel | null => {
    if (channel || disposed) return channel;
    channel = openChannel();
    return channel;
  };

  const play = (ch: AudioChannel, voice: CreakVoice) => {
    const ctx = ch.context;
    const now = ctx.currentTime;
    // 크기 0이면 낼 것이 없다 (지수로 잦아드는 값은 0을 받지 않는다)
    if (now < until || voice.gain <= SILENT) return;
    const { glideStart, glidePeak, glideEnd, chatter, chatterDepth, spread } = TUNED.soundChair;
    const pitch = voice.frequency * (1 + (Math.random() * 2 - 1) * spread);
    const end = now + voice.seconds;
    until = end;
    ch.hold(voice.seconds);

    const output = ctx.createGain();
    output.gain.setValueAtTime(SILENT, now);
    output.gain.exponentialRampToValueAtTime(voice.gain, now + voice.seconds * 0.15);
    output.gain.setValueAtTime(voice.gain, now + voice.seconds * 0.55);
    output.gain.exponentialRampToValueAtTime(SILENT, end);
    // 나무·쇠가 우는 듯한 띠만 남긴다
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = pitch * 2;
    band.Q.value = 3;
    band.connect(output).connect(ch.input);

    // 마찰 떨림: 음량이 초당 `chatter`번 걸렸다 풀린다
    const shake = ctx.createGain();
    shake.gain.value = 1 - chatterDepth / 2;
    shake.connect(band);
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = chatter * (1 + (Math.random() * 2 - 1) * spread);
    const depth = ctx.createGain();
    depth.gain.value = chatterDepth / 2;
    lfo.connect(depth).connect(shake.gain);

    const tone = ctx.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.setValueAtTime(pitch * glideStart, now);
    tone.frequency.linearRampToValueAtTime(pitch * glidePeak, now + voice.seconds * 0.4);
    tone.frequency.linearRampToValueAtTime(pitch * glideEnd, end);
    tone.connect(shake);

    for (const node of [lfo, tone]) {
      node.start(now);
      node.stop(end);
    }
  };

  return {
    unlock() {
      // 끌기 시작: 돌리는 동안 바로 나게 깨워 둔다
      ensure()?.hold(0);
    },
    turn(delta, dt) {
      const speed = counter.turn(delta, dt);
      // 채널은 잡을 때(`unlock`) 열린다. 오래 쉬어 섞기가 잠들었어도 `play`의 `hold`가 다시 깨운다
      if (speed === null || !channel) return;
      const voice = creakVoice(speed);
      if (voice) play(channel, voice);
    },
    preview(speed) {
      const ch = ensure();
      const voice = creakVoice(speed);
      if (!ch || !voice) return;
      ch.hold(voice.seconds);
      play(ch, voice);
    },
    dispose() {
      disposed = true;
      channel?.release();
      channel = null;
    },
  };
}
