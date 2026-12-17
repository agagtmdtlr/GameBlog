import { HOME_TUNING, TUNED } from './handheld/tuning';

/**
 * 창밖 소리 (2026-12-14 사용자 요청: 창문을 열면 야외 환경음이 난다. 사용자가 "바람+나뭇잎+먼 동네 소리"를 골랐다,
 * docs/content/home/sound.md "창밖 소리"). 소리 리소스 없이 Web Audio로 만든다.
 *
 * 2026-12-17 사용자 요청("바깥 환경음이 너무 치지직 거려 좀 어울리는걸로 대체"): 예전 나뭇잎은 3.8kHz 둘레 흰 잡음을
 * 늘 깔아 라디오 잡음처럼 쉬익거렸다(사각거림을 걸던 떨림은 너무 작아 거의 들리지 않았다). 그래서
 * - 모든 줄기를 높은 소리가 적은 갈색 잡음과, 짧은 알갱이로 끊긴 "사각" 잡음에서 뽑고,
 * - 나뭇잎은 바람이 셀 때만 스치게 하고 높은 쪽을 깎아,
 * 저녁 창가처럼 낮고 부드러운 "솨아-"가 되게 했다.
 *
 * - **바람:** 되풀이하는 갈색 잡음을 낮은 통과 거르개로 깎는다. 서로 맞지 않는 빠르기의 느린 물결 셋을 더한
 *   돌풍(`gust`)으로 세졌다 잦아들고, 셀 때 조금 밝아진다.
 * - **나뭇잎:** 짧은 알갱이로 끊긴 잡음을 가운데 띠만 남기고 높은 쪽을 깎는다. 돌풍이 `leavesThreshold`를 넘을 때 스치고,
 *   잔잔할 때는 `leavesCalm`만큼만 난다.
 * - **먼 동네:** 갈색 잡음을 아주 낮게 걸러 먼 차 소리 웅웅거림을 깔고, 가끔(`car.every`초 사이) 차 한 대가 멀리 지나간다
 *   (음량이 부풀었다 잦아들며 띠 가운데가 올라갔다 내려온다).
 *
 * 창이 열린 몫(`set`, 0 닫힘 ~ 1 끝까지)만큼 커진다: 닫히면 조용하고 오디오를 멈춰 둔다 (휴대폰 전기·CPU).
 * 브라우저가 누르기 전 소리를 막으므로 첫 누르기·키 입력 뒤에 만든다. 콘텐츠 틀이 덮거나 탭이 가려지면 잦아든다.
 * 크기·음색은 튜닝 `soundOutside`다 (편집기의 소리 탭).
 */

/** 되풀이하는 잡음 길이(초). 줄기마다 다른 곳에서 틀어 서로 겹쳐 들리지 않는다 */
const LOOP_SECONDS = 8;
/** 미리 들을 때 차가 지나가기까지(ms) */
const CAR_SOON_MS = 400;
/** 돌풍 물결 셋의 빠르기 비와 몫 (서로 맞지 않는 비라 되풀이가 들리지 않는다. 몫의 합은 1) */
export const GUST_WAVES: readonly (readonly [rate: number, share: number])[] = [
  [1, 0.5],
  [1.618, 0.3],
  [0.437, 0.2],
];
/** 나뭇잎 알갱이: 초당 개수, 길이(초) 범위 */
const GRAINS_PER_SECOND = 14;
const GRAIN_SECONDS: readonly [number, number] = [0.015, 0.07];
/** 돌풍 → 나뭇잎 크기 곡선의 칸 수 */
const SHAPER_STEPS = 256;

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

/** 가장 큰 값이 1이 되게 맞춘다 */
function normalize(data: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  if (peak > 0) for (let i = 0; i < data.length; i++) data[i] /= peak;
  return data;
}

/**
 * 되풀이해도 이음매가 튀지 않는 갈색 잡음 (−1~1). 흰 잡음을 새는 적분기에 두 바퀴 돌려,
 * 첫 바퀴 끝의 상태로 둘째 바퀴를 시작한다 (끝 → 처음이 한 걸음처럼 이어진다). 높은 소리가 옥타브마다 6dB씩 준다.
 */
export function loopedBrownNoise(length: number, random: () => number = Math.random): Float32Array {
  const white = new Float32Array(length);
  for (let i = 0; i < length; i++) white[i] = random() * 2 - 1;
  const data = new Float32Array(length);
  const leak = 0.997;
  let y = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < length; i++) {
      y = leak * y + white[i];
      data[i] = y;
    }
  }
  let mean = 0;
  for (let i = 0; i < length; i++) mean += data[i];
  mean /= length;
  for (let i = 0; i < length; i++) data[i] -= mean;
  return normalize(data);
}

/**
 * 나뭇잎이 스치는 잡음 (−1~1): 흰 잡음을 짧은 알갱이(한 번 부풀었다 잦아드는 창)들로 끊는다.
 * 알갱이마다 크기가 달라 "사-각 사각"하고, 끝을 넘는 알갱이는 처음으로 감아 되풀이 이음매가 없다.
 */
export function leafRustle(length: number, sampleRate: number, random: () => number = Math.random): Float32Array {
  const envelope = new Float32Array(length);
  const grains = Math.round(GRAINS_PER_SECOND * (length / sampleRate));
  const [shortest, longest] = GRAIN_SECONDS;
  for (let g = 0; g < grains; g++) {
    const start = Math.floor(random() * length);
    const span = Math.max(2, Math.floor((shortest + (longest - shortest) * random()) * sampleRate));
    const size = 0.15 + 0.85 * random() ** 2;
    for (let i = 0; i < span; i++) envelope[(start + i) % length] += size * Math.sin((Math.PI * i) / span) ** 2;
  }
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) data[i] = envelope[i] * (random() * 2 - 1);
  return normalize(data);
}

/**
 * 돌풍(−1~1) → 나뭇잎 크기 (0~1): 잔잔할 때 `calm`, `threshold`를 넘으면 부드럽게 커져 가장 셀 때 1.
 * WaveShaper 곡선으로 쓴다 (`steps`칸, 입력 −1~1을 고르게 나눈다).
 */
export function rustleCurve(threshold: number, calm: number, steps = SHAPER_STEPS): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(steps);
  const edge = Math.min(0.99, Math.max(-0.99, threshold));
  for (let i = 0; i < steps; i++) {
    const gust = -1 + (2 * i) / (steps - 1);
    const t = Math.min(1, Math.max(0, (gust - edge) / (1 - edge)));
    curve[i] = calm + (1 - calm) * t * t * (3 - 2 * t);
  }
  return curve;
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
    const loop = (data: Float32Array): AudioBuffer => {
      const buffer = context.createBuffer(1, length, context.sampleRate);
      buffer.getChannelData(0).set(data);
      return buffer;
    };
    const brown = loop(loopedBrownNoise(length));
    const rustle = loop(leafRustle(length, context.sampleRate));
    /** 되풀이하는 잡음 한 줄기. `at`(0~1)은 틀기 시작하는 곳이라 같은 판도 줄기마다 다르게 들린다 */
    const play = (buffer: AudioBuffer, at = 0): AudioBufferSourceNode => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.start(0, at * LOOP_SECONDS);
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

    // 돌풍: 느린 물결 셋의 합 (−1~1). 바람 크기·밝기와 나뭇잎이 함께 받는다
    const gust = gain(1);
    const gustWaves = GUST_WAVES.map(([, share]) => {
      const wave = context.createOscillator();
      wave.connect(gain(share)).connect(gust);
      wave.start();
      return wave;
    });

    // 바람: 거른 갈색 잡음 × (1 − depth/2 + depth/2·돌풍), 셀 때 밝기가 `windSwell`만큼 오른다
    const wind = gain();
    const gustDepth = gain();
    const windFilter = filter('lowpass', 350, 0.5);
    const gustSwell = gain();
    gust.connect(gustDepth).connect(wind.gain);
    gust.connect(gustSwell).connect(windFilter.frequency);
    play(brown).connect(windFilter).connect(wind).connect(level);

    // 나뭇잎: 알갱이 잡음의 가운데 띠, 높은 쪽을 깎는다. 크기는 돌풍을 곡선에 넣은 값
    const leaves = gain();
    const leafShape = context.createWaveShaper();
    const leafBand = filter('bandpass');
    const leafTop = filter('lowpass');
    gust.connect(leafShape).connect(leaves.gain);
    play(rustle).connect(leafBand).connect(leafTop).connect(leaves).connect(level);

    // 먼 동네: 낮은 웅웅거림
    const town = gain();
    const townFilter = filter('lowpass');
    play(brown, 1 / 3).connect(townFilter).connect(town).connect(level);

    // 지나가는 차: 따로 음량·띠를 움직인다 (`passCar`)
    const car = gain();
    const carBand = filter('bandpass', TUNED.soundOutside.carLow, 1.2);
    play(brown, 2 / 3).connect(filter('lowpass', 900)).connect(carBand).connect(car).connect(level);

    const tune = () => {
      const v = TUNED.soundOutside;
      GUST_WAVES.forEach(([rate], i) => (gustWaves[i].frequency.value = v.windGust * rate));
      wind.gain.value = v.windGain * (1 - v.windDepth / 2);
      gustDepth.gain.value = v.windGain * (v.windDepth / 2);
      windFilter.frequency.value = v.windCutoff;
      // 밝기가 0Hz 밑으로 내려가지 않게 거르개 높이의 70%까지만 흔든다
      gustSwell.gain.value = Math.min(v.windSwell, v.windCutoff * 0.7);
      const curve = rustleCurve(v.leavesThreshold, v.leavesCalm);
      for (let i = 0; i < curve.length; i++) curve[i] *= v.leavesGain;
      leafShape.curve = curve;
      leafBand.frequency.value = v.leavesCenter;
      leafBand.Q.value = v.leavesQ;
      leafTop.frequency.value = v.leavesTop;
      town.gain.value = v.townGain;
      townFilter.frequency.value = v.townCutoff;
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
