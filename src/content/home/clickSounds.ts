/**
 * 책상 위 키보드 키·마우스·게임기·모니터 버튼을 누르고 뗄 때의 효과음 (2026-12-13 사용자 요청, docs/content/home/sound.md "효과음").
 * 소리 리소스 없이 Web Audio로 만든다: 걸러 낸 잡음(딸깍)에 짧은 낮은 음(바닥에 닿는 울림)을 겹친다.
 */

/** `button`은 게임기의 고무 버튼, `monitor`는 CRT 모니터의 누름 단추 */
export type ClickKind = 'key' | 'mouse' | 'button' | 'monitor';

export interface ClickRecipe {
  /** 잡음: 대역 통과 중심(Hz)·날카로움·길이(초)·음량 */
  readonly noise: { readonly frequency: number; readonly q: number; readonly seconds: number; readonly gain: number };
  /** 울림: 음높이(Hz)·길이(초)·음량 */
  readonly body: { readonly frequency: number; readonly seconds: number; readonly gain: number };
}

/** 키보드는 낮고 묵직하게, 마우스 스위치는 높고 짧게, 게임기 고무 버튼은 딸깍보다 울림이 앞선 "톡", 모니터 단추는 낮게 걸리는 "달칵". 뗄 때는 더 작고 가볍다 */
const RECIPES: Record<ClickKind, { readonly down: ClickRecipe; readonly up: ClickRecipe }> = {
  key: {
    down: { noise: { frequency: 2200, q: 0.9, seconds: 0.04, gain: 0.5 }, body: { frequency: 170, seconds: 0.06, gain: 0.3 } },
    up: { noise: { frequency: 3000, q: 1.1, seconds: 0.025, gain: 0.22 }, body: { frequency: 260, seconds: 0.03, gain: 0.08 } },
  },
  mouse: {
    down: { noise: { frequency: 4200, q: 2.2, seconds: 0.014, gain: 0.55 }, body: { frequency: 1200, seconds: 0.012, gain: 0.12 } },
    up: { noise: { frequency: 5200, q: 2.4, seconds: 0.01, gain: 0.28 }, body: { frequency: 1600, seconds: 0.008, gain: 0.06 } },
  },
  monitor: {
    down: { noise: { frequency: 1800, q: 1.6, seconds: 0.03, gain: 0.55 }, body: { frequency: 110, seconds: 0.085, gain: 0.45 } },
    up: { noise: { frequency: 2500, q: 1.8, seconds: 0.022, gain: 0.3 }, body: { frequency: 150, seconds: 0.045, gain: 0.18 } },
  },
  button: {
    down: { noise: { frequency: 1400, q: 1.2, seconds: 0.022, gain: 0.28 }, body: { frequency: 320, seconds: 0.055, gain: 0.4 } },
    up: { noise: { frequency: 1900, q: 1.4, seconds: 0.016, gain: 0.14 }, body: { frequency: 430, seconds: 0.03, gain: 0.14 } },
  },
};

/** 누를 때마다 음높이를 조금씩 흩는 폭 (같은 소리가 기계처럼 반복되지 않게) */
const PITCH_SPREAD = 0.08;
const NOISE_SECONDS = 0.1;

/**
 * 모니터 위 로봇의 "위융위융" (2026-12-13 사용자 요청): 톱니파 음높이를 `wobble`(Hz)로 `frequency ± depth` 오르내리고,
 * 살짝 어긋난 네모파를 겹쳐 금속성을 낸다. `cycles`번 오르내리면 끝난다.
 */
export const ROBOT_VOICE = { frequency: 520, depth: 260, wobble: 3.2, cycles: 4, detune: 1.012, gain: 0.16, attack: 0.04, release: 0.18 };
/** 로봇 소리 길이(초) */
export const ROBOT_SECONDS = ROBOT_VOICE.cycles / ROBOT_VOICE.wobble;

export function clickRecipe(kind: ClickKind, down: boolean): ClickRecipe {
  return RECIPES[kind][down ? 'down' : 'up'];
}

export interface ClickSounds {
  /** 누르기·떼기 안에서 불러야 브라우저가 소리를 낸다 */
  play(kind: ClickKind, down: boolean): void;
  /** 로봇의 "위융위융". 나는 중에 다시 불러도 겹치지 않는다 */
  playRobot(): void;
  dispose(): void;
}

export function createClickSounds(): ClickSounds {
  let context: AudioContext | null = null;
  let noise: AudioBuffer | null = null;
  let disposed = false;
  /** 로봇 소리가 끝나는 때 (`AudioContext` 시각) */
  let robotUntil = 0;

  /** 처음 누를 때 만든다 */
  const ensure = (): AudioContext | null => {
    if (context || disposed) return context;
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    context = new Ctor();
    noise = context.createBuffer(1, Math.ceil(context.sampleRate * NOISE_SECONDS), context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return context;
  };

  /** 그 음량에서 `seconds` 동안 사라지는 `GainNode` */
  const envelope = (ctx: AudioContext, gain: number, now: number, seconds: number): GainNode => {
    const node = ctx.createGain();
    node.gain.setValueAtTime(gain, now);
    node.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    node.connect(ctx.destination);
    return node;
  };

  return {
    play(kind, down) {
      const ctx = ensure();
      if (!ctx || !noise) return;
      void ctx.resume();
      const recipe = clickRecipe(kind, down);
      const pitch = 1 + (Math.random() * 2 - 1) * PITCH_SPREAD;
      const now = ctx.currentTime;

      const source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = recipe.noise.frequency * pitch;
      filter.Q.value = recipe.noise.q;
      source.connect(filter).connect(envelope(ctx, recipe.noise.gain, now, recipe.noise.seconds));
      source.start(now);
      source.stop(now + recipe.noise.seconds);

      const tone = ctx.createOscillator();
      tone.frequency.value = recipe.body.frequency * pitch;
      tone.connect(envelope(ctx, recipe.body.gain, now, recipe.body.seconds));
      tone.start(now);
      tone.stop(now + recipe.body.seconds);
    },
    playRobot() {
      const ctx = ensure();
      if (!ctx) return;
      void ctx.resume();
      const now = ctx.currentTime;
      if (now < robotUntil) return;
      robotUntil = now + ROBOT_SECONDS;
      const { frequency, depth, wobble, detune, gain, attack, release } = ROBOT_VOICE;

      const output = ctx.createGain();
      output.gain.setValueAtTime(0, now);
      output.gain.linearRampToValueAtTime(gain, now + attack);
      output.gain.setValueAtTime(gain, robotUntil - release);
      output.gain.linearRampToValueAtTime(0, robotUntil);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2400;
      filter.Q.value = 6;
      filter.connect(output).connect(ctx.destination);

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
      void context?.close();
      context = null;
      noise = null;
    },
  };
}
