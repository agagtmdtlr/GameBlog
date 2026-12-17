import { describe, expect, it } from 'vitest';
import { onSoundPreviewsChanged, registerSoundPreviews, soundPreviewsOf } from './soundPreview';

describe('소리 미리 듣기 등록부', () => {
  it('올리고 내리면 알리고, 새로 올린 것은 옛 것이 내려도 남는다', () => {
    let changes = 0;
    const stop = onSoundPreviewsChanged(() => changes++);
    const first = { page: [{ label: '듣기', play: () => {} }] };
    const second = { page: [{ label: '다시', play: () => {} }] };
    const dropFirst = registerSoundPreviews('t-sound', first);
    expect(soundPreviewsOf('t-sound', 'page')).toBe(first.page);
    expect(soundPreviewsOf('t-sound', 'none')).toEqual([]);
    const dropSecond = registerSoundPreviews('t-sound', second);
    dropFirst();
    expect(soundPreviewsOf('t-sound', 'page')).toBe(second.page);
    dropSecond();
    expect(soundPreviewsOf('t-sound', 'page')).toEqual([]);
    expect(changes).toBe(3);
    stop();
  });
});
