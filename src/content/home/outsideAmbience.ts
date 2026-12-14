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
 */
export const OUTSIDE_AMBIENCE = {
  /** 끝까지 열었을 때 전체 음량 (0~1). 배경 음악(0.35) 밑, 선풍기 바람(0.055)과 비슷하게 */
  volume: 0.11,
  /** 열린 몫이 이만큼이면 다 들린다 (조금만 열어도 바깥 소리가 확 든다) */
  fullAt: 0.45,
  /** 열고 닫을 때·덮일 때 따라가는 시간 상수(초) */
  ramp: 0.25,
  /** 바람: 낮은 통과(Hz), 몫, 세졌다 잦아드는 물결(Hz)과 깊이(0~1) */
  wind: { cutoff: 520, gain: 0.55, gust: 0.09, depth: 0.45 },
  /** 나뭇잎: 띠 가운데(Hz)·날카로움, 몫, 떨림을 거르는 낮은 통과(Hz)와 깊이 */
  leaves: { center: 3800, q: 0.9, gain: 0.22, flutter: 9, depth: 3.5 },
  /** 먼 동네 웅웅거림: 낮은 통과(Hz), 몫 */
  town: { cutoff: 170, gain: 0.6 },
  /** 지나가는 차: 다음 차까지 초(최소·최대), 부풀 때·잦아들 때(초), 최대 몫, 띠 가운데(Hz: 멀 때·가까울 때) */
  car: { every: [7, 18] as const, rise: 2.6, fall: 3.4, gain: 0.5, low: 220, high: 520 },
  /** 되풀이하는 잡음 길이(초) */
  loopSeconds: 3,
} as const;

/** 열린 몫에 따른 음량 몫 (0~1): `fullAt`까지 부드럽게 오른다 */
export function ambienceLevel(open: number, fullAt: number = OUTSIDE_AMBIENCE.fullAt): number {
  const t = Math.min(1, Math.max(0, open / fullAt));
  return t * t * (3 - 2 * t);
}

/** 들려야 하는가: 창이 조금이라도 열렸고, 콘텐츠 틀이 덮지 않았고, 탭이 보인다 */
export function outsideAudible(state: { readonly open: number; readonly covered: boolean; readonly hidden: boolean }): boolean {
  return state.open > 0.001 && !state.covered && !state.hidden;
}

/** 다음 차가 지나갈 때까지 초 (`random`은 0~1) */
export function nextCarDelay(random: number): number {
  const [min, max] = OUTSIDE_AMBIENCE.car.every;
  return min + (max - min) * random;
}

/** 다 잦아드는 데 걸리는 시간(초): 시간 상수의 8배면 처음의 0.04% 밑이다 */
export const OUTSIDE_SETTLE_S = OUTSIDE_AMBIENCE.ramp * 8;

export interface OutsideAmbience {
  /** 창이 열린 몫 (0 닫힘 ~ 1 끝까지, 바뀔 때마다 부른다) */
  set(open: number): void;
  /** 콘텐츠 틀이 덮었다 / 닫혔다 */
  setCovered(covered: boolean): void;
  dispose(): void;
}

interface Graph {
  readonly context: AudioContext;
  readonly level: GainNode;
  readonly car: GainNode;
  readonly carBand: BiquadFilterNode;
}

export function createOutsideAmbience(): OutsideAmbience {
  const state = { open: 0, covered: false, hidden: document.hidden };
  let graph: Graph | null = null;
  let unlocked = false;
  let disposed = false;
  let sleepTimer = 0;
  let carTimer = 0;

  const build = (): Graph | null => {
    if (graph || disposed) return graph;
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) return null;
    const context = new Ctor();
    const A = OUTSIDE_AMBIENCE;
    const length = Math.ceil(context.sampleRate * A.loopSeconds);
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
    const filter = (type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode => {
      const f = context.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      return f;
    };
    const gain = (value: number): GainNode => {
      const g = context.createGain();
      g.gain.value = value;
      return g;
    };

    const level = gain(0);
    level.connect(context.destination);

    // 바람: 거른 잡음 × (1 − depth/2 + depth/2·sin)
    const gust = context.createOscillator();
    gust.frequency.value = A.wind.gust;
    gust.start();
    const wind = gain(A.wind.gain * (1 - A.wind.depth / 2));
    const gustDepth = gain(A.wind.gain * (A.wind.depth / 2));
    gust.connect(gustDepth).connect(wind.gain);
    noise().connect(filter('lowpass', A.wind.cutoff)).connect(filter('lowpass', A.wind.cutoff)).connect(wind).connect(level);

    // 나뭇잎: 높은 띠 잡음 × 들쭉날쭉한 떨림 (바람 물결도 조금 받는다)
    const leaves = gain(A.leaves.gain * 0.5);
    const flutter = gain(A.leaves.gain * A.leaves.depth);
    noise().connect(filter('lowpass', A.leaves.flutter)).connect(filter('lowpass', A.leaves.flutter)).connect(flutter).connect(leaves.gain);
    const leafGust = gain(A.leaves.gain * 0.35);
    gust.connect(leafGust).connect(leaves.gain);
    noise().connect(filter('bandpass', A.leaves.center, A.leaves.q)).connect(filter('highpass', 1800)).connect(leaves).connect(level);

    // 먼 동네: 낮은 웅웅거림
    noise().connect(filter('lowpass', A.town.cutoff)).connect(filter('lowpass', A.town.cutoff)).connect(gain(A.town.gain)).connect(level);

    // 지나가는 차: 따로 음량·띠를 움직인다 (`passCar`)
    const car = gain(0);
    const carBand = filter('bandpass', A.car.low, 1.2);
    noise().connect(filter('lowpass', 900)).connect(carBand).connect(car).connect(level);

    graph = { context, level, car, carBand };
    return graph;
  };

  /** 차 한 대가 멀리 지나간다: 부풀며 띠가 오르고, 잦아들며 내려온다 */
  const passCar = () => {
    carTimer = 0;
    if (!graph || !outsideAudible(state)) return;
    const { context, car, carBand } = graph;
    const { rise, fall, gain, low, high } = OUTSIDE_AMBIENCE.car;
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
    carTimer = window.setTimeout(passCar, (rise + fall + nextCarDelay(Math.random())) * 1000);
  };

  const apply = () => {
    window.clearTimeout(sleepTimer);
    if (!unlocked || disposed) return;
    const audible = outsideAudible(state);
    if (!audible && !graph) return;
    const g = build();
    if (!g) return;
    const { context, level } = g;
    const now = context.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(audible ? OUTSIDE_AMBIENCE.volume * ambienceLevel(state.open) : 0, now, OUTSIDE_AMBIENCE.ramp);
    if (audible) {
      void context.resume();
      if (!carTimer) carTimer = window.setTimeout(passCar, nextCarDelay(Math.random()) * 500);
    } else {
      window.clearTimeout(carTimer);
      carTimer = 0;
      sleepTimer = window.setTimeout(() => void context.suspend(), OUTSIDE_SETTLE_S * 1000);
    }
  };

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
    dispose() {
      disposed = true;
      removeGesture();
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearTimeout(sleepTimer);
      window.clearTimeout(carTimer);
      void graph?.context.close();
      graph = null;
    },
  };
}
