import { openChannel, type AudioChannel } from './audioMixer';
import { HOME_TUNING, TUNED } from './handheld/tuning';

/**
 * 창밖 소리 (2026-12-14 사용자 요청: 창문을 열면 야외 환경음이 난다. 사용자가 "바람+나뭇잎+먼 동네 소리"를 골랐다,
 * docs/content/home/sound.md "창밖 소리"). 소리 리소스 없이 Web Audio로 만든다.
 *
 * 2026-12-17 사용자 요청("바깥 환경음이 너무 치지직 거려 좀 어울리는걸로 대체"): 예전 나뭇잎은 3.8kHz 둘레 흰 잡음을
 * 늘 깔아 라디오 잡음처럼 쉬익거렸다. 첫 고침(#217)은 나뭇잎을 짧은 잡음 알갱이로 바꿨지만 "여전히 치직거린다"고 해서,
 * 높은 잡음은 모두 뺐다. 잡음은 낮은 바람·동네에만 쓰고, 저녁 느낌은 잡음이 아닌 음(풀벌레)으로 낸다.
 *
 * - **바람:** 되풀이하는 갈색 잡음을 낮은 통과 거르개로 깎는다. 서로 맞지 않는 빠르기의 느린 물결 셋을 더한
 *   돌풍(`gust`)으로 세졌다 잦아들고, 셀 때 조금 밝아진다.
 * - **풀벌레:** 여름 저녁 귀뚜라미 셋. 맑은 사인 음을 부드러운 창으로 "찌르르" 세 번씩 끊어 울린다 (잡음이 없다).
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
/** 풀벌레 셋: 울음 높이(Hz), 한 번 울고 다음까지(초), 크기 */
export const CRICKETS: readonly (readonly [pitch: number, every: number, size: number])[] = [
  [4100, 0.62, 1],
  [4450, 0.81, 0.6],
  [4800, 1.07, 0.4],
];
/** 한 번 울 때: 마디 수, 마디 길이(초), 마디 사이(초, 시작부터 시작까지) */
const CHIRP_PULSES = 3;
const PULSE_SECONDS = 0.018;
const PULSE_STEP_SECONDS = 0.032;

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
 * 풀벌레 소리 (−1~1): 풀벌레마다 제 높이의 사인 음을 sin² 창으로 감싼 짧은 마디 셋으로 울리고, 조금씩(±5%) 어긋난 사이를 두고
 * 되풀이한다. 울음은 판 안에서만 시작·끝나므로 끝과 처음이 둘 다 0이라 되풀이 이음매가 튀지 않는다.
 */
export function cricketChirps(length: number, sampleRate: number, random: () => number = Math.random): Float32Array {
  const data = new Float32Array(length);
  const pulse = Math.round(PULSE_SECONDS * sampleRate);
  const step = Math.round(PULSE_STEP_SECONDS * sampleRate);
  const chirp = step * (CHIRP_PULSES - 1) + pulse;
  for (const [pitch, every, size] of CRICKETS) {
    const turn = (2 * Math.PI * pitch) / sampleRate;
    let at = random() * every * sampleRate;
    while (at + chirp < length) {
      const start = Math.floor(at);
      for (let p = 0; p < CHIRP_PULSES; p++) {
        for (let i = 0; i < pulse; i++) {
          const k = start + p * step + i;
          data[k] += size * Math.sin((Math.PI * i) / pulse) ** 2 * Math.sin(turn * k);
        }
      }
      at += every * sampleRate * (0.95 + 0.1 * random());
    }
  }
  return normalize(data);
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
  readonly channel: AudioChannel;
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
    const channel = openChannel();
    if (!channel) return null;
    const { context } = channel;
    const length = Math.ceil(context.sampleRate * LOOP_SECONDS);
    const loop = (data: Float32Array): AudioBuffer => {
      const buffer = context.createBuffer(1, length, context.sampleRate);
      buffer.getChannelData(0).set(data);
      return buffer;
    };
    const brown = loop(loopedBrownNoise(length));
    const chirps = loop(cricketChirps(length, context.sampleRate));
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
    level.connect(channel.input);

    // 돌풍: 느린 물결 셋의 합 (−1~1). 바람 크기·밝기가 받는다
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

    // 풀벌레: 미리 만든 울음 판. `cricketTop`으로 멀리 있는 듯 위쪽을 누른다
    const crickets = gain();
    const cricketTop = filter('lowpass');
    play(chirps).connect(cricketTop).connect(crickets).connect(level);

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
      crickets.gain.value = v.cricketGain;
      cricketTop.frequency.value = v.cricketTop;
      town.gain.value = v.townGain;
      townFilter.frequency.value = v.townCutoff;
    };
    tune();
    graph = { context, channel, level, car, carBand, tune };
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
    const { context, channel, level } = g;
    const now = context.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(audible ? volume * ambienceLevel(heard().open, fullAt) : 0, now, ramp);
    if (audible) {
      channel.wake();
      if (!carTimer) carTimer = window.setTimeout(passCar, audition ? CAR_SOON_MS : nextCarDelay(Math.random(), carEvery) * 500);
    } else {
      window.clearTimeout(carTimer);
      carTimer = 0;
      sleepTimer = window.setTimeout(() => channel.sleep(), settleSeconds() * 1000);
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
      graph?.channel.release();
      graph = null;
    },
  };
}
