import { FAN_SPIN } from './handheld/fanSpin';

/**
 * 책상 밑 선풍기가 도는 동안 나는 바람 소리 (2026-12-14 사용자 요청: 선풍기가 동작할 때 바람 소리가 나고 꺼지면 조용해진다,
 * docs/content/home/sound.md "선풍기 바람"). 소리 리소스 없이 Web Audio로 만든다: 되풀이하는 흰 잡음을 낮은 통과 거르개 둘로
 * 부드럽게 깎고, 날개가 지날 때마다(초당 `FAN_SPIN.blades × turns`번) 조금 부풀린다.
 *
 * - 날개와 같은 시간 상수(`FAN_SPIN.rampUp`·`rampDown`)로 커지고 잦아들어, 켜면 바람이 일고 끄면 날개와 함께 잔다.
 *   거르개도 같이 움직여 느릴 때는 낮고 먹먹하다. 매 프레임 할 일은 없다 (값을 바꿀 때 오디오 쪽에 목표만 건다).
 * - 선풍기는 처음부터 켜져 있지만 브라우저가 누르기 전 소리를 막으므로, 첫 누르기·키 입력에 바람이 인다.
 * - 콘텐츠 틀이 덮거나 탭이 가려지면 잦아들고, 다 잦아들면 오디오를 멈춰 둔다 (휴대폰 전기·CPU).
 */
export const FAN_WIND = {
  /** 다 돌 때 음량 (0~1). 배경 음악(0.35) 밑에 깔리게 작게 (2026-12-14 사용자 요청: 조금 줄여 로파이에 어울리게, 0.09→0.055) */
  volume: 0.055,
  /** 낮은 통과 거르개: 다 돌 때·멎을 때 끊는 주파수(Hz), 날카로움 */
  cutoff: 750,
  cutoffStill: 160,
  q: 0.6,
  /** 날개가 지날 때 부푸는 몫 (0~1) */
  pulse: 0.22,
  /** 되풀이하는 잡음 길이(초) */
  loopSeconds: 2,
} as const;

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
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly level: GainNode;
  readonly filters: readonly BiquadFilterNode[];
  readonly lfo: OscillatorNode;
}

export function createFanWind(): FanWind {
  const state = { on: true, covered: false, hidden: document.hidden };
  let graph: Graph | null = null;
  let unlocked = false;
  let disposed = false;
  let sleepTimer = 0;

  /** 누르기·키 입력 뒤에 처음 만든다 */
  const build = (): Graph | null => {
    if (graph || disposed) return graph;
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    const context = new Ctor();
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * FAN_WIND.loopSeconds), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filters = [0, 1].map(() => {
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = FAN_WIND.cutoffStill;
      filter.Q.value = FAN_WIND.q;
      return filter;
    });
    // 날개 지남: 기본 음량 1 − pulse/2에 ±pulse/2 사인을 더한다
    const pulse = context.createGain();
    pulse.gain.value = 1 - FAN_WIND.pulse / 2;
    const lfo = context.createOscillator();
    lfo.frequency.value = 0;
    const depth = context.createGain();
    depth.gain.value = FAN_WIND.pulse / 2;
    lfo.connect(depth).connect(pulse.gain);
    const level = context.createGain();
    level.gain.value = 0;

    source.connect(filters[0]).connect(filters[1]).connect(pulse).connect(level).connect(context.destination);
    source.start();
    lfo.start();
    graph = { context, level, filters, lfo };
    return graph;
  };

  /** 지금 상태로 목표를 건다 */
  const apply = () => {
    window.clearTimeout(sleepTimer);
    if (!unlocked || disposed) return;
    const audible = fanWindAudible(state);
    if (!audible && !graph) return;
    const g = build();
    if (!g) return;
    const { context, level, filters, lfo } = g;
    const now = context.currentTime;
    const tau = audible ? FAN_SPIN.rampUp : FAN_SPIN.rampDown;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(audible ? FAN_WIND.volume : 0, now, tau);
    for (const filter of filters) {
      filter.frequency.cancelScheduledValues(now);
      filter.frequency.setTargetAtTime(audible ? FAN_WIND.cutoff : FAN_WIND.cutoffStill, now, tau);
    }
    lfo.frequency.cancelScheduledValues(now);
    lfo.frequency.setTargetAtTime(audible ? FAN_SPIN.blades * FAN_SPIN.turns : 0, now, tau);
    if (audible) void context.resume();
    else sleepTimer = window.setTimeout(() => void context.suspend(), FAN_WIND_SETTLE_S * 1000);
  };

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
    dispose() {
      disposed = true;
      removeGesture();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(sleepTimer);
      void graph?.context.close();
      graph = null;
    },
  };
}
