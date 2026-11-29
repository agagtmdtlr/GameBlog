/**
 * 사람 목소리: 녹음 없이 Web Audio로 짧은 음절을 이어 붙여 알아들을 수 없는 재잘거림을 만든다.
 * 브라우저는 사용자가 누른 뒤에만 소리를 내게 하므로, 첫 칠하기(누르기) 때 `AudioContext`를 만든다.
 */

/** 재잘거림 하나의 음절들 (시작 시각 초, 길이 초, 높이 Hz). 난수만으로 정해서 테스트할 수 있다. */
export interface Syllable {
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
}

/** `pitch`(Hz) 둘레에서 오르내리는 음절 4~7개. 끝 음절은 올라가 묻는 듯이 끝난다. */
export function babble(pitch: number, random: () => number): Syllable[] {
  const count = 4 + Math.floor(random() * 4);
  const syllables: Syllable[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const length = 0.06 + random() * 0.05;
    const last = i === count - 1;
    const step = last ? 1.35 : 0.8 + random() * 0.45;
    syllables.push({ at, length, pitch: pitch * step });
    at += length + 0.025 + random() * 0.03;
  }
  return syllables;
}

export class Voice {
  private context: AudioContext | null = null;

  /** 누르기 안에서 불러 소리를 낼 수 있게 한다. 지원하지 않으면 조용히 넘어간다. */
  unlock(): void {
    if (!this.context) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
    }
    if (this.context.state === 'suspended') void this.context.resume();
  }

  /** 재잘거린다. `pitch`는 목소리 높이(Hz), `volume`은 0~1 (멀면 작게). 걸리는 시간(초)을 돌려준다. */
  speak(pitch: number, volume: number): number {
    const context = this.context;
    if (!context || context.state !== 'running' || volume <= 0.01) return 0;
    const syllables = babble(pitch, Math.random);
    const start = context.currentTime + 0.02;
    const out = context.createGain();
    out.gain.value = 0.16 * volume;
    // 모음처럼 들리게 가운데 대역만 남긴다.
    const formant = context.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = pitch * 3;
    formant.Q.value = 1.2;
    formant.connect(out).connect(context.destination);
    for (const { at, length, pitch: hz } of syllables) {
      const osc = context.createOscillator();
      osc.type = 'square';
      const t = start + at;
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.linearRampToValueAtTime(hz * 1.08, t + length);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + 0.012);
      gain.gain.setValueAtTime(1, t + length - 0.02);
      gain.gain.linearRampToValueAtTime(0, t + length);
      osc.connect(gain).connect(formant);
      osc.start(t);
      osc.stop(t + length + 0.01);
    }
    const last = syllables[syllables.length - 1];
    return last.at + last.length;
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }
}
