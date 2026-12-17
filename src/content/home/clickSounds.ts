import { openChannel, type AudioChannel } from './audioMixer';
import { TUNED } from './handheld/tuning';

/**
 * 책상 위 키보드 키·마우스·게임기·모니터 버튼을 누르고 뗄 때의 효과음 (2026-12-13 사용자 요청, docs/content/home/sound.md "효과음").
 * 소리 리소스 없이 Web Audio로 만든다: 걸러 낸 잡음(딸깍)에 짧은 낮은 음(바닥에 닿는 울림)을 겹친다.
 * 크기·음색은 튜닝 `soundKey`·`soundMouse`·`soundButton`·`soundMonitor`·`soundRobot`이다 (편집기의 소리 탭, `soundTuning.ts`).
 */

/** `button`은 게임기의 고무 버튼, `monitor`는 CRT 모니터의 누름 단추 */
export type ClickKind = 'key' | 'mouse' | 'button' | 'monitor';

export interface ClickRecipe {
  /** 잡음: 대역 통과 중심(Hz)·날카로움·길이(초)·음량 */
  readonly noise: { readonly frequency: number; readonly q: number; readonly seconds: number; readonly gain: number };
  /** 울림: 음높이(Hz)·길이(초)·음량 */
  readonly body: { readonly frequency: number; readonly seconds: number; readonly gain: number };
}

/** 종류마다의 튜닝 페이지 */
const CLICK_PAGES = { key: 'soundKey', mouse: 'soundMouse', button: 'soundButton', monitor: 'soundMonitor' } as const;
export type ClickValues = Readonly<typeof TUNED.soundKey>;
export type RobotValues = Readonly<typeof TUNED.soundRobot>;

const NOISE_SECONDS = 0.1;

/**
 * 모니터 위 로봇의 "위융위융"의 길이(초) (2026-12-13 사용자 요청). 톱니파 음높이를 `wobble`(Hz)로 `frequency ± depth` 오르내리고,
 * 살짝 어긋난 네모파를 겹쳐 금속성을 낸다. `cycles`번 오르내리면 끝난다.
 */
export const robotSeconds = ({ cycles, wobble }: RobotValues = TUNED.soundRobot): number => cycles / wobble;

/** 누르거나 뗄 때의 소리 (튜닝 값에서 만든다) */
export function clickRecipe(kind: ClickKind, down: boolean, v: ClickValues = TUNED[CLICK_PAGES[kind]]): ClickRecipe {
  return down
    ? {
        noise: { frequency: v.downNoiseHz, q: v.downNoiseQ, seconds: v.downNoiseSeconds, gain: v.downNoiseGain * v.volume },
        body: { frequency: v.downBodyHz, seconds: v.downBodySeconds, gain: v.downBodyGain * v.volume },
      }
    : {
        noise: { frequency: v.upNoiseHz, q: v.upNoiseQ, seconds: v.upNoiseSeconds, gain: v.upNoiseGain * v.volume },
        body: { frequency: v.upBodyHz, seconds: v.upBodySeconds, gain: v.upBodyGain * v.volume },
      };
}

export interface ClickSounds {
  /** 누르기·떼기 안에서 불러야 브라우저가 소리를 낸다 */
  play(kind: ClickKind, down: boolean): void;
  /** 로봇의 "위융위융". 나는 중에 다시 불러도 겹치지 않는다 */
  playRobot(): void;
  dispose(): void;
}

export function createClickSounds(): ClickSounds {
  let channel: AudioChannel | null = null;
  let noise: AudioBuffer | null = null;
  let disposed = false;
  /** 로봇 소리가 끝나는 때 (`AudioContext` 시각) */
  let robotUntil = 0;

  /** 처음 누를 때 만든다 */
  const ensure = (): AudioChannel | null => {
    if (channel || disposed) return channel;
    channel = openChannel();
    if (!channel) return null;
    const { context } = channel;
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * NOISE_SECONDS), context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return channel;
  };

  /** 그 음량에서 `seconds` 동안 사라지는 `GainNode` */
  const envelope = (ch: AudioChannel, gain: number, now: number, seconds: number): GainNode => {
    const node = ch.context.createGain();
    node.gain.setValueAtTime(gain, now);
    // 크기 0이면 0인 채로 둔다
    if (gain > 0.001) node.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    node.connect(ch.input);
    return node;
  };

  return {
    play(kind, down) {
      const ch = ensure();
      if (!ch || !noise) return;
      const ctx = ch.context;
      const recipe = clickRecipe(kind, down);
      ch.hold(Math.max(recipe.noise.seconds, recipe.body.seconds));
      const pitch = 1 + (Math.random() * 2 - 1) * TUNED[CLICK_PAGES[kind]].spread;
      const now = ctx.currentTime;

      const source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = recipe.noise.frequency * pitch;
      filter.Q.value = recipe.noise.q;
      source.connect(filter).connect(envelope(ch, recipe.noise.gain, now, recipe.noise.seconds));
      source.start(now);
      source.stop(now + recipe.noise.seconds);

      const tone = ctx.createOscillator();
      tone.frequency.value = recipe.body.frequency * pitch;
      tone.connect(envelope(ch, recipe.body.gain, now, recipe.body.seconds));
      tone.start(now);
      tone.stop(now + recipe.body.seconds);
    },
    playRobot() {
      const ch = ensure();
      if (!ch) return;
      const ctx = ch.context;
      const now = ctx.currentTime;
      if (now < robotUntil) return;
      robotUntil = now + robotSeconds();
      ch.hold(robotSeconds());
      const { frequency, depth, wobble, detune, volume, cutoff, ...edge } = TUNED.soundRobot;
      // 커지고 사라지는 시간이 소리보다 길면 소리 안에 들어가게 줄인다
      const fit = Math.min(1, robotSeconds() / (edge.attack + edge.release));
      const attack = edge.attack * fit;
      const release = edge.release * fit;

      const output = ctx.createGain();
      output.gain.setValueAtTime(0, now);
      output.gain.linearRampToValueAtTime(volume, now + attack);
      output.gain.setValueAtTime(volume, robotUntil - release);
      output.gain.linearRampToValueAtTime(0, robotUntil);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      filter.Q.value = 6;
      filter.connect(output).connect(ch.input);

      const lfo = ctx.createOscillator();
      lfo.frequency.value = wobble;
      const voices = ([['sawtooth', 1], ['square', detune]] as const).map(([type, ratio]) => {
        const voice = ctx.createOscillator();
        voice.type = type;
        voice.frequency.value = frequency * ratio;
        const swing = ctx.createGain();
        swing.gain.value = depth * ratio;
        lfo.connect(swing).connect(voice.frequency);
        voice.connect(filter);
        return voice;
      });
      for (const node of [lfo, ...voices]) {
        node.start(now);
        node.stop(robotUntil);
      }
    },
    dispose() {
      disposed = true;
      channel?.release();
      channel = null;
      noise = null;
    },
  };
}
