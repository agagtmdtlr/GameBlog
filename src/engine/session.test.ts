import { describe, expect, it } from 'vitest';
import { type PlayPhase, PlaySession } from './session';

describe('놀이 상태 기계', () => {
  it('ready → playing ⇄ paused → over → ready 차례로만 간다', () => {
    const session = new PlaySession();
    expect(session.phase).toBe('ready');
    expect(session.pause()).toBe(false);
    expect(session.resume()).toBe(false);
    expect(session.finish()).toBe(false);
    expect(session.start()).toBe(true);
    expect(session.playing).toBe(true);
    expect(session.start()).toBe(false);
    expect(session.pause()).toBe(true);
    expect(session.pause()).toBe(false);
    expect(session.finish()).toBe(false);
    expect(session.resume()).toBe(true);
    expect(session.finish()).toBe(true);
    expect(session.phase).toBe('over');
    expect(session.resume()).toBe(false);
    expect(session.reset()).toBe(true);
    expect(session.phase).toBe('ready');
  });

  it('play()는 지금 상태에서 플레이로 간다 (시작 화면 단추)', () => {
    const session = new PlaySession();
    expect(session.play()).toBe(true);
    expect(session.play()).toBe(false);
    session.pause();
    expect(session.play()).toBe(true);
    session.finish();
    expect(session.play()).toBe(true);
    expect(session.phase).toBe('playing');
  });

  it('바뀔 때만 등록한 차례대로 알리고, 끊으면 알리지 않는다', () => {
    const session = new PlaySession();
    const seen: string[] = [];
    const stop = session.subscribe((phase, previous) => seen.push(`a:${previous}>${phase}`));
    session.subscribe((phase) => seen.push(`b:${phase}`));
    session.start();
    session.start();
    session.pause();
    stop();
    session.resume();
    expect(seen).toEqual(['a:ready>playing', 'b:playing', 'a:playing>paused', 'b:paused', 'b:playing']);
  });

  it('알림 안에서 다시 바꿔도 순서가 꼬이지 않는다 (잠금 풀림으로 멈춤)', () => {
    const session = new PlaySession();
    const phases: PlayPhase[] = [];
    session.subscribe((phase) => {
      phases.push(phase);
      if (phase === 'playing') session.pause();
    });
    session.start();
    expect(session.phase).toBe('paused');
    expect(phases).toEqual(['playing', 'paused']);
  });
});
