import { FAN_SPIN } from './handheld/fanSpin';
import { openChannel, type AudioChannel } from './audioMixer';
import { HOME_TUNING, TUNED } from './handheld/tuning';

/**
 * 책상 밑 선풍기가 도는 동안 나는 바람 소리 (2026-12-14 사용자 요청: 선풍기가 동작할 때 바람 소리가 나고 꺼지면 조용해진다,
 * docs/content/home/sound.md "선풍기 바람"). 소리 리소스 없이 Web Audio로 만든다: 되풀이하는 흰 잡음을 낮은 통과 거르개 둘로
 * 부드럽게 깎고, 날개가 지날 때마다(초당 `FAN_SPIN.blades × turns`번) 조금 부풀린다.
 *
 * - 날개와 같은 시간 상수(`FAN_SPIN.rampUp`·`rampDown`)로 커지고 잦아들어, 켜면 바람이 일고 끄면 날개와 함께 잔다.
 *   거르개도 같이 움직여 느릴 때는 낮고 먹먹하다. 매 프레임 할 일은 없다 (값을 바꿀 때 오디오 쪽에 목표만 건다).
 * - 선풍기는 처음부터 켜져 있지만 브라우저가 누르기 전 소리를 막으므로, 첫 누르기·키 입력에 바람이 인다.
 * - 콘텐츠 틀이 덮거나 탭이 가려지면 잦아들고, 다 잦아들면 오디오를 멈춰 둔다 (휴대폰 전기·CPU).
 * - 크기·음색은 튜닝 `soundFan`이다 (편집기의 소리 탭).
 */

/** 되풀이하는 잡음 길이(초) */
const LOOP_SECONDS = 2;
/** 값을 고칠 때 듣기 좋게 따라가는 시간 상수(초) */
const RETUNE_S = 0.05;

/** 바람이 들려야 하는가: 선풍기가 켜졌고, 콘텐츠 틀이 덮지 않았고, 탭이 보인다 */
export function fanWindAudible(state: { readonly on: boolean; readonly covered: boolean; readonly hidden: boolean }): boolean {
  return state.on && !state.covered && !state.hidden;
}

/** 다 잦아드는 데 걸리는 시간(초): 끄는 시간 상수의 6배면 처음의 0.3% 밑이고 날개도 멎어 있다 */
export const FAN_WIND_SETTLE_S = FAN_SPIN.rampDown * 6;

export interface FanWind {
  /** 선풍기가 켜졌는지 (켜고 끌 때마다 부른다) */
  set(on: boolean): void;
  /** 콘텐츠 틀이 덮었다 / 닫혔다 */
  setCovered(covered: boolean): void;
  /** 편집기의 미리 듣기: 선풍기가 꺼져 있어도 들려준다 */
  audition(on: boolean): void;
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly channel: AudioChannel;
  readonly level: GainNode;
  readonly filters: readonly BiquadFilterNode[];
  readonly lfo: OscillatorNode;
  /** 날개 지남: 바탕 음량과 흔들림 폭 */
  readonly pulse: GainNode;
  readonly depth: GainNode;
}

export function createFanWind(): FanWind {
  const state = { on: true, covered: false, hidden: document.hidden };
  let graph: Graph | null = null;
  let unlocked = false;
  let disposed = false;
  let sleepTimer = 0;
  let audition = false;

  /** 누르기·키 입력 뒤에 처음 만든다 */
  const build = (): Graph | null => {
    if (graph || disposed) return graph;
    const channel = openChannel();
    if (!channel) return null;
    const values = TUNED.soundFan;
    const { context } = channel;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * LOOP_SECONDS), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filters = [0, 1].map(() => {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = values.cutoffStill;
      filter.Q.value = values.q;
      return filter;
    });
    // 날개 지남: 기본 음량 1 − pulse/2에 ±pulse/2 사인을 더한다
    const pulse = context.createGain();
    pulse.gain.value = 1 - values.pulse / 2;
    const lfo = context.createOscillator();
    lfo.frequency.value = 0;
    const depth = context.createGain();
    depth.gain.value = values.pulse / 2;
    lfo.connect(depth).connect(pulse.gain);
    const level = context.createGain();
    level.gain.value = 0;

    source.connect(filters[0]).connect(filters[1]).connect(pulse).connect(level).connect(channel.input);
    source.start();
    lfo.start();
    graph = { context, channel, level, filters, lfo, pulse, depth };
    return graph;
  };

  /** 지금 상태로 목표를 건다. `retune`이면 값만 고친 것이라 날개 시간 상수를 기다리지 않는다 */
  const apply = (retune = false) => {
    window.clearTimeout(sleepTimer);
    if (!unlocked || disposed) return;
    const audible = fanWindAudible({ ...state, on: state.on || audition });
    const { volume, cutoff, cutoffStill } = TUNED.soundFan;
    if (!audible && !graph) return;
    const g = build();
    if (!g) return;
    const { context, channel, level, filters, lfo } = g;
    const now = context.currentTime;
    const tau = retune ? RETUNE_S : audible ? FAN_SPIN.rampUp : FAN_SPIN.rampDown;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(audible ? volume : 0, now, tau);
    for (const filter of filters) {
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setTargetAtTime(audible ? cutoff : cutoffStill, now, tau);
    }
    lfo.frequency.cancelScheduledValues(now);
    lfo.frequency.setTargetAtTime(audible ? FAN_SPIN.blades * FAN_SPIN.turns : 0, now, tau);
    if (audible) channel.wake();
    else sleepTimer = window.setTimeout(() => channel.sleep(), FAN_WIND_SETTLE_S * 1000);
  };

  const stopTuning = HOME_TUNING.onChange(() => {
    if (!graph) return;
    const { q, pulse } = TUNED.soundFan;
    for (const filter of graph.filters) filter.Q.value = q;
    graph.pulse.gain.value = 1 - pulse / 2;
    graph.depth.gain.value = pulse / 2;
    if (fanWindAudible({ ...state, on: state.on || audition })) apply(true);
  }, 'soundFan');

  // 브라우저가 누르기 전 소리를 막으므로 첫 누르기·키 입력 뒤에 만든다. 그 누르기가 선풍기였으면 그 처리(끄기)가 먼저 돌게 미룬다.
  const onFirstGesture = () => {
    removeGesture();
    window.setTimeout(() => {
      unlocked = true;
      apply();
    }, 0);
  };
  const removeGesture = () => {
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };
  window.addEventListener('pointerdown', onFirstGesture, true);
  window.addEventListener('keydown', onFirstGesture, true);

  const onVisibility = () => {
    state.hidden = document.hidden;
    apply();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    set(on) {
      if (state.on === on) return;
      state.on = on;
      apply();
    },
    setCovered(covered) {
      if (state.covered === covered) return;
      state.covered = covered;
      apply();
    },
    audition(on) {
      if (audition === on) return;
      audition = on;
      apply();
    },
    dispose() {
      disposed = true;
      stopTuning();
      removeGesture();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(sleepTimer);
      graph?.channel.release();
      graph = null;
    },
  };
}
