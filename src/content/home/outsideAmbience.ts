import { HOME_TUNING, TUNED } from './handheld/tuning';

/**
 * 창밖 소리 (2026-12-14 사용자 요청: 창문을 열면 야외 환경음이 난다. 사용자가 "바람+나뭇잎+먼 동네 소리"를 골랐다,
 * docs/content/home/sound.md "창밖 소리"). 소리 리소스 없이 Web Audio로 만든다.
 *
 * - **바람:** 되풀이하는 흰 잡음을 낮은 통과 거르개로 깎고, 느린 물결(`gust`)로 세졌다 잦아든다.
 * - **나뭇잎:** 높은 띠만 남긴 잡음에 빠르게 들쭉날쭉한 떨림(아주 낮게 거른 잡음)을 음량으로 걸어 사각사각한다. 바람이 셀 때 더 난다.
 * - **먼 동네:** 아주 낮게 거른 잡음으로 먼 차 소리 웅웅거림을 깔고, 가끔(`car.every`초 사이) 차 한 대가 멀리 지나간다
 *   (음량이 부풀었다 잦아들며 띠 가운데가 올라갔다 내려온다).
 *
 * 창이 열린 몫(`set`, 0 닫힘 ~ 1 끝까지)만큼 커진다: 닫히면 조용하고 오디오를 멈춰 둔다 (휴대폰 전기·CPU).
 * 브라우저가 누르기 전 소리를 막으므로 첫 누르기·키 입력 뒤에 만든다. 콘텐츠 틀이 덮거나 탭이 가려지면 잦아든다.
 * 크기·음색은 튜닝 `soundOutside`다 (편집기의 소리 탭).
 */

/** 되풀이하는 잡음 길이(초) */
const LOOP_SECONDS = 3;
/** 미리 들을 때 차가 지나가기까지(ms) */
const CAR_SOON_MS = 400;

/** 열린 몫에 따른 음량 몫 (0~1): `fullAt`까지 부드럽게 오른다 */
export function ambienceLevel(open: number, fullAt: number): number {
  const t = Math.min(1, Math.max(0, open / fullAt));
  return t * t * (3 - 2 * t);
}

/** 들려야 하는가: 창이 조금이라도 열렸고, 콘텐츠 틀이 덮지 않았고, 탭이 보인다 */
export function outsideAudible(state: { readonly open: number; readonly covered: boolean; readonly hidden: boolean }): boolean {
  return state.open > 0.001 && !state.covered && !state.hidden;
}

/** 다음 차가 지나갈 때까지 초 (`random`은 0~1) */
export function nextCarDelay(random: number, [min, max]: readonly number[]): number {
  return min + (max - min) * random;
}

/** 다 잦아드는 데 걸리는 시간(초): 시간 상수의 8배면 처음의 0.04% 밑이다 */
const settleSeconds = (): number => TUNED.soundOutside.ramp * 8;

export interface OutsideAmbience {
  /** 창이 열린 몫 (0 닫힘 ~ 1 끝까지, 바뀔 때마다 부른다) */
  set(open: number): void;
  /** 콘텐츠 틀이 덮었다 / 닫혔다 */
  setCovered(covered: boolean): void;
  /** 편집기의 미리 듣기: 창이 닫혀 있어도 다 연 것처럼 들려준다 (차 한 대가 곧 지나간다) */
  audition(on: boolean): void;
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly level: GainNode;
  readonly car: GainNode;
  readonly carBand: BiquadFilterNode;
  /** 지금 튜닝 값을 노드에 넣는다 */
  tune(): void;
}

export function createOutsideAmbience(): OutsideAmbience {
  const state = { open: 0, covered: false, hidden: document.hidden };
  let graph: Graph | null = null;
  let unlocked = false;
  let disposed = false;
  let sleepTimer = 0;
  let carTimer = 0;
  let audition = false;
  const heard = () => (audition ? { ...state, open: 1 } : state);

  const build = (): Graph | null => {
    if (graph || disposed) return graph;
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    const context = new Ctor();
    const length = Math.ceil(context.sampleRate * LOOP_SECONDS);
    /** 되풀이하는 흰 잡음 (줄기마다 다른 판이라 서로 겹쳐 들리지 않는다) */
    const noise = (): AudioBufferSourceNode => {
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.start();
      return source;
    };
    const filter = (type: BiquadFilterType, frequency = 350, q = 0.7): BiquadFilterNode => {
      const f = context.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      return f;
    };
    const gain = (value = 0): GainNode => {
      const g = context.createGain();
      g.gain.value = value;
      return g;
    };

    const level = gain();
    level.connect(context.destination);

    // 바람: 거른 잡음 × (1 − depth/2 + depth/2·sin). 튜닝 값은 아래 `tune`이 넣는다
    const gust = context.createOscillator();
    gust.start();
    const wind = gain();
    const gustDepth = gain();
    const windFilters = [filter('lowpass'), filter('lowpass')];
    gust.connect(gustDepth).connect(wind.gain);
    noise().connect(windFilters[0]).connect(windFilters[1]).connect(wind).connect(level);

    // 나뭇잎: 높은 띠 잡음 × 들쭉날쭉한 떨림 (바람 물결도 조금 받는다)
    const leaves = gain();
    const flutter = gain();
    const leafGust = gain();
    const flutterFilters = [filter('lowpass'), filter('lowpass')];
    const leafBand = filter('bandpass');
    noise().connect(flutterFilters[0]).connect(flutterFilters[1]).connect(flutter).connect(leaves.gain);
    gust.connect(leafGust).connect(leaves.gain);
    noise().connect(leafBand).connect(filter('highpass', 1800)).connect(leaves).connect(level);

    // 먼 동네: 낮은 웅웅거림
    const town = gain();
    const townFilters = [filter('lowpass'), filter('lowpass')];
    noise().connect(townFilters[0]).connect(townFilters[1]).connect(town).connect(level);

    // 지나가는 차: 따로 음량·띠를 움직인다 (`passCar`)
    const car = gain();
    const carBand = filter('bandpass', TUNED.soundOutside.carLow, 1.2);
    noise().connect(filter('lowpass', 900)).connect(carBand).connect(car).connect(level);

    const tune = () => {
      const v = TUNED.soundOutside;
      gust.frequency.value = v.windGust;
      wind.gain.value = v.windGain * (1 - v.windDepth / 2);
      gustDepth.gain.value = v.windGain * (v.windDepth / 2);
      for (const f of windFilters) f.frequency.value = v.windCutoff;
      leaves.gain.value = v.leavesGain * 0.5;
      flutter.gain.value = v.leavesGain * v.leavesDepth;
      leafGust.gain.value = v.leavesGain * 0.35;
      for (const f of flutterFilters) f.frequency.value = v.leavesFlutter;
      leafBand.frequency.value = v.leavesCenter;
      leafBand.Q.value = v.leavesQ;
      town.gain.value = v.townGain;
      for (const f of townFilters) f.frequency.value = v.townCutoff;
    };
    tune();
    graph = { context, level, car, carBand, tune };
    return graph;
  };

  /** 차 한 대가 멀리 지나간다: 부풀며 띠가 오르고, 잦아들며 내려온다 */
  const passCar = () => {
    carTimer = 0;
    if (!graph || !outsideAudible(heard())) return;
    const { context, car, carBand } = graph;
    const { carRise: rise, carFall: fall, carGain: gain, carLow: low, carHigh: high, carEvery } = TUNED.soundOutside;
    const now = context.currentTime;
    const peak = gain * (0.6 + 0.4 * Math.random());
    car.gain.cancelScheduledValues(now);
    car.gain.setValueAtTime(car.gain.value, now);
    car.gain.linearRampToValueAtTime(peak, now + rise);
    car.gain.linearRampToValueAtTime(0, now + rise + fall);
    carBand.frequency.cancelScheduledValues(now);
    carBand.frequency.setValueAtTime(low, now);
    carBand.frequency.exponentialRampToValueAtTime(high, now + rise);
    carBand.frequency.exponentialRampToValueAtTime(low * 0.8, now + rise + fall);
    carTimer = window.setTimeout(passCar, (rise + fall + nextCarDelay(Math.random(), carEvery)) * 1000);
  };

  const apply = () => {
    window.clearTimeout(sleepTimer);
    if (!unlocked || disposed) return;
    const audible = outsideAudible(heard());
    const { volume, fullAt, ramp, carEvery } = TUNED.soundOutside;
    if (!audible && !graph) return;
    const g = build();
    if (!g) return;
    const { context, level } = g;
    const now = context.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(audible ? volume * ambienceLevel(heard().open, fullAt) : 0, now, ramp);
    if (audible) {
      void context.resume();
      if (!carTimer) carTimer = window.setTimeout(passCar, audition ? CAR_SOON_MS : nextCarDelay(Math.random(), carEvery) * 500);
    } else {
      window.clearTimeout(carTimer);
      carTimer = 0;
      sleepTimer = window.setTimeout(() => void context.suspend(), settleSeconds() * 1000);
    }
  };

  const stopTuning = HOME_TUNING.onChange(({ key }) => {
    if (!graph) return;
    graph.tune();
    if (!outsideAudible(heard())) return;
    // 미리 듣는 중에 차 값을 고치면 손을 멈춘 뒤 한 대를 새로 보낸다
    if (audition && key.startsWith('car')) {
      window.clearTimeout(carTimer);
      carTimer = window.setTimeout(passCar, CAR_SOON_MS);
    }
    apply();
  }, 'soundOutside');

  // 브라우저가 누르기 전 소리를 막으므로 첫 누르기·키 입력 뒤에 만든다 (그 누르기가 창 끌기면 끄는 동안 바로 들린다)
  const onFirstGesture = () => {
    removeGesture();
    unlocked = true;
    apply();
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
    set(open) {
      const value = Math.min(1, Math.max(0, open));
      if (Math.abs(value - state.open) < 1e-4) return;
      state.open = value;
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
      window.clearTimeout(carTimer);
      carTimer = 0;
      apply();
    },
    dispose() {
      disposed = true;
      stopTuning();
      removeGesture();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(sleepTimer);
      window.clearTimeout(carTimer);
      void graph?.context.close();
      graph = null;
    },
  };
}
