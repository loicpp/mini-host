// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LocalAdapter } from './LocalAdapter';

class FakeAudio extends EventTarget {
  src = '';
  currentTime = 0;
  duration = 200;
  readyState = 4;
  paused = true;
  ended = false;

  load = vi.fn();
  play = vi.fn().mockImplementation(() => {
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn().mockImplementation(() => {
    this.paused = true;
  });
}

describe('LocalAdapter startTimeMs and seek support', () => {
  let fakeAudio: FakeAudio;

  beforeEach(() => {
    vi.useFakeTimers();
    fakeAudio = new FakeAudio();
    vi.stubGlobal(
      'Audio',
      function () {
        return fakeAudio;
      } as unknown as typeof Audio
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts playback at startTimeMs immediately when delayMs is 0', async () => {
    const adapter = new LocalAdapter();
    await adapter.init();

    await adapter.play('/music/song.mp3', 0, 45000);

    expect(fakeAudio.currentTime).toBe(45);
    expect(fakeAudio.play).toHaveBeenCalledTimes(1);
    expect(await adapter.getCurrentTime()).toBe(45000);
  });

  it('waits for loadedmetadata when readyState is 0 before applying startTimeMs', async () => {
    fakeAudio.readyState = 0;
    const adapter = new LocalAdapter();
    await adapter.init();

    await adapter.play('/music/song.mp3', 0, 30000);
    expect(await adapter.getCurrentTime()).toBe(30000);

    // Metadata arrives
    fakeAudio.readyState = 1;
    fakeAudio.dispatchEvent(new Event('loadedmetadata'));

    expect(fakeAudio.currentTime).toBe(30);
  });

  it('preserves startTimeMs across initial countdown delayMs and supports live seek()', async () => {
    const adapter = new LocalAdapter();
    await adapter.init();

    await adapter.play('/music/song.mp3', 3000, 60000);
    expect(fakeAudio.play).not.toHaveBeenCalled();
    expect(await adapter.getCurrentTime()).toBe(60000);

    vi.advanceTimersByTime(3000);
    expect(fakeAudio.play).toHaveBeenCalledTimes(1);
    expect(fakeAudio.currentTime).toBe(60);

    await adapter.seek(95000);
    expect(fakeAudio.currentTime).toBe(95);
    expect(await adapter.getCurrentTime()).toBe(95000);
  });
});
