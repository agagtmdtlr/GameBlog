/**
 * 메인 페이지 소리 섞기 (2026-12-17 사용자 요청: "오디오 믹서에 문제가 없는지도 검토해줘", docs/content/home/sound.md "섞기").
 *
 * 예전에는 음악·효과음·의자·선풍기·창밖이 저마다 `AudioContext`를 열어 다섯 개가 따로 돌았다. 브라우저는 컨텍스트마다
 * 오디오 장치로 가는 길과 실시간 스레드를 하나씩 쓰고, 효과음·의자는 한 번 만들면 멈추지 않아 소리가 없어도 계속 돌았다.
 * 모두 가장 짧은 버퍼('interactive', 약 3ms)라 3D 장면이 바쁠 때 한 번만 늦어도 버퍼가 비어 "치직" 끊김이 날 수 있다.
 *
 * 그래서 컨텍스트를 하나만 열고, 소리마다 채널(`GainNode`)을 받아 거기에 잇는다.
 * - **버퍼:** `latencyHint: 'balanced'`로 버퍼를 조금 키워 끊김을 줄인다 (누르는 소리가 몇 ms 늦을 뿐이다).
 * - **넘침 막기:** 모든 채널은 주 음량 → 리미터(`DynamicsCompressorNode`)를 지나 나간다. 여럿이 한꺼번에 커져도 1을 넘어 깨지지 않는다.
 * - **멈추기:** 이어지는 소리는 `wake`/`sleep`, 한 번 나는 소리는 `hold`로 깨어 있겠다고 알린다. 아무도 깨어 있지 않으면
 *   컨텍스트를 멈춰 둔다 (휴대폰 전기·CPU). 마지막 채널이 `release`되면 닫는다.
 *
 * 브라우저가 누르기 전 소리를 막으므로 채널은 첫 누르기·키 입력 뒤에 연다 (`openChannel`은 그때 부른다).
 */

/** 리미터: 이 크기(dBFS)를 넘는 봉우리만 세게 누른다. 평소 소리(−20dB 밑)는 그대로 지난다 */
export const LIMITER = { threshold: -6, knee: 6, ratio: 12, attack: 0.003, release: 0.25 } as const;
/** 한 번 나는 소리가 끝난 뒤 이만큼(초) 더 깨어 있는다: 이어 누를 때 다시 깨우는 지연이 없게 */
export const HOLD_IDLE_SECONDS = 8;

export interface AudioChannel {
  readonly context: AudioContext;
  /** 이 채널의 소리를 여기에 잇는다 */
  readonly input: GainNode;
  /** 이어지는 소리가 나기 시작한다: 컨텍스트를 깨운다 */
  wake(): void;
  /** 이 채널은 이제 소리가 없다: 아무도 깨어 있지 않으면 컨텍스트를 멈춘다 */
  sleep(): void;
  /** 한 번 나는 소리: 지금 깨우고 `seconds` (+ 쉬는 틈) 뒤에 잔다 */
  hold(seconds: number): void;
  /** 채널을 닫는다 (마지막 채널이면 컨텍스트도 닫는다) */
  release(): void;
}

/** 깨어 있는 채널 장부: 아무도 깨어 있지 않을 때만 멈춘다 (오디오에 의존하지 않아 테스트한다) */
export function createWakeBook<T>(): { wake(who: T): boolean; sleep(who: T): boolean; readonly awake: number } {
  const awake = new Set<T>();
  return {
    /** 처음 깨어난 채널이면 true (컨텍스트를 깨울 때) */
    wake(who) {
      const first = awake.size === 0;
      awake.add(who);
      return first;
    },
    /** 마지막으로 잠든 채널이면 true (컨텍스트를 멈출 때) */
    sleep(who) {
      if (!awake.delete(who)) return false;
      return awake.size === 0;
    },
    get awake() {
      return awake.size;
    },
  };
}

interface Mixer {
  readonly context: AudioContext;
  readonly master: GainNode;
  readonly book: ReturnType<typeof createWakeBook<object>>;
  readonly channels: Set<object>;
}

let mixer: Mixer | null = null;

const open = (): Mixer | null => {
  if (mixer) return mixer;
  const Ctor = window.AudioContext as typeof AudioContext | undefined;
  if (!Ctor) return null;
  const context = new Ctor({ latencyHint: 'balanced' });
  const master = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = LIMITER.threshold;
  limiter.knee.value = LIMITER.knee;
  limiter.ratio.value = LIMITER.ratio;
  limiter.attack.value = LIMITER.attack;
  limiter.release.value = LIMITER.release;
  master.connect(limiter).connect(context.destination);
  mixer = { context, master, book: createWakeBook<object>(), channels: new Set() };
  return mixer;
};

/** 채널 하나를 연다. Web Audio가 없으면 null */
export function openChannel(): AudioChannel | null {
  const m = open();
  if (!m) return null;
  const { context, master, book, channels } = m;
  const input = context.createGain();
  input.connect(master);
  const id = {};
  channels.add(id);
  let holdTimer = 0;
  let released = false;

  // 멈추기·깨우기는 브라우저가 부른 차례대로 처리한다. 멈추는 중에는 state가 아직 'running'이라
  // state만 보고 건너뛰면 곧 멈춰 버린다. 그래서 처음 깨어날 때·마지막으로 잠들 때는 늘 부른다.
  const wake = () => {
    if (released) return;
    if (book.wake(id) || context.state !== 'running') void context.resume().catch(() => {});
  };
  const sleep = () => {
    window.clearTimeout(holdTimer);
    if (book.sleep(id)) void context.suspend().catch(() => {});
  };

  return {
    context,
    input,
    wake,
    sleep,
    hold(seconds) {
      wake();
      window.clearTimeout(holdTimer);
      holdTimer = window.setTimeout(sleep, (Math.max(0, seconds) + HOLD_IDLE_SECONDS) * 1000);
    },
    release() {
      if (released) return;
      sleep();
      released = true;
      input.disconnect();
      channels.delete(id);
      if (channels.size === 0 && mixer === m) {
        mixer = null;
        void context.close().catch(() => {});
      }
    },
  };
}
