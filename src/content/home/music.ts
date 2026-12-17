import { assetUrl } from '../../lib/assets/assetUrl';
import { storageKey } from '../../lib/storage/namespace';
import { openChannel, type AudioChannel } from './audioMixer';
import { HOME_TUNING, TUNED } from './handheld/tuning';

/**
 * 메인 페이지의 배경 음악 (2026-12-13 사용자 요청, docs/content/home/sound.md "음악"). 책상 스피커나 나무 라디오를 누르면 Lofi 곡을 서서히 키워 틀고,
 * 다시 누르면 서서히 줄여 멈춘다. 처음 열면 조용하다 (브라우저도 누르기 전 소리를 막는다).
 *
 * - 곡(`handheld/lofi`, CC0)은 처음 켤 때만 받는다. 반복용 곡이 아니라 끝나기 `crossfade`초 전에 같은 곡을 하나 더 처음부터 틀어 겹쳐 잇는다.
 * - 켠 상태는 `localStorage`에 남는다. 다음에 오면 첫 누르기·키 입력에 다시 튼다.
 * - 콘텐츠 틀이 덮거나(`suspend`) 탭이 가려지면 줄여 멈추고, 돌아오면 이어 튼다.
 * - 크기와 시간은 튜닝 `soundMusic`이다 (편집기의 소리 탭).
 */

/** 값을 고칠 때 듣기 좋게 따라가는 시간 상수(초) */
const RETUNE_S = 0.05;

const ON_KEY = storageKey('gameblog.music');

/** 들려야 하는가: 사용자가 켰고, 콘텐츠 틀이 덮지 않았고, 탭이 보인다 */
export function audible(state: { readonly wanted: boolean; readonly covered: boolean; readonly hidden: boolean }): boolean {
  return state.wanted && !state.covered && !state.hidden;
}

/** 지금 도는 판이 다음 판에 자리를 넘길 때인가 (곡 길이를 아직 모르면 아니다) */
export function crossfadeDue(time: number, duration: number, crossfade: number): boolean {
  return Number.isFinite(duration) && duration > crossfade * 2 && time >= duration - crossfade;
}

function savedOn(): boolean {
  try {
    return localStorage.getItem(ON_KEY) === '1';
  } catch {
    return false;
  }
}

function saveOn(on: boolean): void {
  try {
    if (on) localStorage.setItem(ON_KEY, '1');
    else localStorage.removeItem(ON_KEY);
  } catch {
    // 저장소를 못 쓰면 다음에는 꺼진 채로 연다.
  }
}

export interface LofiMusic {
  /** 사용자가 켰는가 (덮이거나 가려져 잠시 멈춘 동안도 켠 것이다) */
  readonly on: boolean;
  /** 켜고 끈다 (누르기·키 입력 안에서 불러야 브라우저가 소리를 낸다) */
  toggle(): void;
  /** 켜고 끌 때 부른다 */
  onChange(listener: (on: boolean) => void): void;
  /** 콘텐츠 틀이 덮었다 / 닫혔다 */
  setCovered(covered: boolean): void;
  /** 편집기의 미리 듣기: 켠 상태(저장)는 두고 잠시 튼다 */
  audition(on: boolean): void;
  dispose(): void;
}

/** 곡 하나를 트는 판: `<audio>`와 그 음량(`GainNode`) */
interface Deck {
  readonly audio: HTMLAudioElement;
  readonly gain: GainNode;
}

export function createLofiMusic(): LofiMusic {
  const state = { wanted: savedOn(), covered: false, hidden: document.hidden };
  const listeners: ((on: boolean) => void)[] = [];
  let channel: AudioChannel | null = null;
  let context: AudioContext | null = null;
  /** 음악 전체 음량 (켜고 끌 때 서서히 바꾼다) */
  let master: GainNode | null = null;
  let decks: Deck[] = [];
  /** 지금 도는 판 (`decks`의 번호) */
  let current = 0;
  let stopTimer = 0;
  let disposed = false;
  let audition = false;
  const playing = () => audible({ ...state, wanted: state.wanted || audition });

  const makeDeck = (ctx: AudioContext, out: GainNode): Deck => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.src = assetUrl('handheld/lofi');
    const gain = ctx.createGain();
    ctx.createMediaElementSource(audio).connect(gain).connect(out);
    audio.addEventListener('timeupdate', () => onTime(audio));
    return { audio, gain };
  };

  /** 처음 켤 때 소리 길을 만든다. 누르기 안에서 불러야 `AudioContext`가 바로 돈다 */
  const ensure = (): AudioContext | null => {
    if (context) return context;
    channel = openChannel();
    if (!channel) return null;
    context = channel.context;
    master = context.createGain();
    master.gain.value = 0;
    master.connect(channel.input);
    decks = [makeDeck(context, master), makeDeck(context, master)];
    decks[0].gain.gain.value = 1;
    decks[1].gain.gain.value = 0;
    return context;
  };

  /** 지금 판이 끝에 닿으면 다른 판을 처음부터 틀며 겹쳐 넘긴다 */
  function onTime(audio: HTMLAudioElement): void {
    const ctx = context;
    if (!ctx || disposed || audio !== decks[current]?.audio || !playing()) return;
    const { crossfade } = TUNED.soundMusic;
    if (!crossfadeDue(audio.currentTime, audio.duration, crossfade)) return;
    const from = decks[current];
    current = 1 - current;
    const to = decks[current];
    const now = ctx.currentTime;
    to.audio.currentTime = 0;
    void to.audio.play().catch(() => {});
    to.gain.gain.cancelScheduledValues(now);
    to.gain.gain.setValueAtTime(0, now);
    to.gain.gain.linearRampToValueAtTime(1, now + crossfade);
    from.gain.gain.cancelScheduledValues(now);
    from.gain.gain.setValueAtTime(from.gain.gain.value, now);
    from.gain.gain.linearRampToValueAtTime(0, now + crossfade);
  }

  /** 들려야 하는지에 맞춰 서서히 키우거나 줄인다. 다 줄면 곡도 멈춘다 */
  const apply = () => {
    window.clearTimeout(stopTimer);
    if (disposed) return;
    const play = playing();
    const { volume, fade } = TUNED.soundMusic;
    if (play && !context && !ensure()) return;
    if (!context || !master) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(play ? volume : 0, now + fade);
    if (play) {
      channel?.wake();
      void decks[current].audio.play().catch(() => {});
      // 겹치던 중에 멈췄으면 다른 판도 이어 튼다.
      const other = decks[1 - current];
      if (other.gain.gain.value > 0.001 && other.audio.currentTime > 0) void other.audio.play().catch(() => {});
    } else {
      stopTimer = window.setTimeout(() => {
        for (const deck of decks) deck.audio.pause();
        channel?.sleep();
      }, fade * 1000 + 50);
    }
  };

  const stopTuning = HOME_TUNING.onChange(
    () => {
      if (!context || !master || !playing()) return;
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(TUNED.soundMusic.volume, context.currentTime, RETUNE_S);
    },
    'soundMusic',
    'volume',
  );

  const notify = () => {
    for (const listener of listeners) listener(state.wanted);
  };

  // 켜 둔 채 떠났으면: 브라우저가 누르기 전 소리를 막으므로 첫 누르기·키 입력에 다시 튼다.
  // 그 누르기가 스피커·라디오였으면 `toggle`이 먼저 틀므로(아래), 다른 처리기가 돈 뒤에 본다.
  const onFirstGesture = () => {
    removeGesture();
    window.setTimeout(() => {
      if (state.wanted && !context) apply();
    }, 0);
  };
  const removeGesture = () => {
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };
  if (state.wanted) {
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
  }

  const onVisibility = () => {
    state.hidden = document.hidden;
    apply();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    get on() {
      return state.wanted;
    },
    toggle() {
      removeGesture();
      // 켜 둔 채 다시 왔지만 아직 소리를 못 낸 때: 이 누르기는 트는 것이다.
      if (state.wanted && !context) {
        apply();
        return;
      }
      state.wanted = !state.wanted;
      saveOn(state.wanted);
      apply();
      notify();
    },
    onChange(listener) {
      listeners.push(listener);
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
      window.clearTimeout(stopTimer);
      for (const deck of decks) {
        deck.audio.pause();
        deck.audio.removeAttribute('src');
      }
      channel?.release();
      channel = null;
      context = null;
      listeners.length = 0;
    },
  };
}
