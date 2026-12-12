import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.hoisted(() => {
  globalThis.localStorage = {
    getItem: vi.fn().mockReturnValue(null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0
  };
  globalThis.requestAnimationFrame = vi.fn().mockReturnValue(1);
  globalThis.cancelAnimationFrame = vi.fn();
});

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, fallback?: string) => fallback || key
  }),
  createI18n: () => ({
    global: {
      locale: { value: 'fr' }
    }
  })
}));

let capturedOnEnded: (() => void) | null = null;

vi.mock('../../../services/music/MusicManager', () => ({
  musicManager: {
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    seek: vi.fn().mockResolvedValue(undefined),
    getCurrentTime: vi.fn().mockResolvedValue(0),
    isPlaying: vi.fn().mockReturnValue(false),
    onEnded: vi.fn((cb) => { capturedOnEnded = cb; }),
    getDuration: vi.fn().mockResolvedValue(30000),
    activate: vi.fn().mockResolvedValue(undefined),
    preload: vi.fn().mockResolvedValue(undefined),
  }
}));

vi.mock('../../../firebase', () => ({
  getServerTime: vi.fn().mockReturnValue(1000),
  db: {},
  auth: {}
}));

vi.mock('../../../services/animatorService', () => ({
  animatorService: {
    clearPressedBuzzer: vi.fn().mockResolvedValue(undefined),
    updateGameState: vi.fn().mockResolvedValue(undefined),
    clearPlayerAnswers: vi.fn().mockResolvedValue(undefined),
    setPlayerExclusion: vi.fn().mockResolvedValue(undefined),
    updateRanks: vi.fn().mockResolvedValue(undefined),
    decrementBlockedTurns: vi.fn().mockResolvedValue(undefined),
  }
}));

vi.mock('../../../services/localBackendService', () => ({
  localBackendService: {
    saveGameData: vi.fn().mockResolvedValue(undefined),
    saveCurrentGameHistory: vi.fn().mockResolvedValue(undefined),
  }
}));

vi.mock('../../../components/ui/dialog/useDialog', () => ({
  useDialog: () => ({
    showAlert: vi.fn().mockResolvedValue(undefined),
    showConfirm: vi.fn().mockResolvedValue(true),
  })
}));

import { nextTick, effectScope, type EffectScope } from 'vue';
import { useGameMusic } from './useGameMusic';
import { useGamePlayers } from './useGamePlayers';
import { useGameState } from './useGameState';
import { useGameStore } from '../general/stores/game';
import { useMusicStore } from '../general/stores/music';
import { usePlayerStore } from '../general/stores/player';
import { useUiStore } from '../general/stores/ui';
import { musicManager } from '../../../services/music/MusicManager';
import { animatorService } from '../../../services/animatorService';

describe('useGameMusic & useGameState music resumption on results', () => {
  const { status, gameSettings, gameId, currentStartTime } = useGameStore();
  const { selectedTrack, trackEnded, audioCurrentTime, isAudioStarting, isAudioPlaying, isAudioManuallyPaused } = useMusicStore();
  const { pressedBuzzer, players, responseOrder } = usePlayerStore();
  const { isProjectorLeaderboardVisible } = useUiStore();
  let scope: EffectScope;

  beforeEach(() => {
    vi.clearAllMocks();
    scope = effectScope();
    gameId.value = 'TEST_GAME';
    status.value = 'waiting';
    gameSettings.value = { mode: 'text', duration: 30, musicDuration: 15 };
    selectedTrack.value = null;
    trackEnded.value = false;
    isAudioManuallyPaused.value = false;
    pressedBuzzer.value = null;
    players.value = {};
    responseOrder.value = [];
    isProjectorLeaderboardVisible.value = false;
  });

  afterEach(() => {
    scope.stop();
  });

  it('nextRound stops the music via musicManager.stop()', async () => {
    await scope.run(async () => {
      const { nextRound } = useGameState();
      await nextRound();
      expect(musicManager.stop).toHaveBeenCalledTimes(1);
      expect(status.value).toBe('waiting');
    });
  });

  it('stopMusic in text mode keeps the music playing without calling pause() or stop()', async () => {
    await scope.run(async () => {
      const { stopMusic } = useGameMusic();
      status.value = 'playing';
      await stopMusic();
      expect(musicManager.pause).not.toHaveBeenCalled();
      expect(musicManager.stop).not.toHaveBeenCalled();
      expect(status.value).toBe('reviewing');
    });
  });

  it('stopMusic in buzzer mode pauses the music when a buzzer is pressed', async () => {
    await scope.run(async () => {
      gameSettings.value = { mode: 'buzzer', duration: 30, musicDuration: 15 };
      pressedBuzzer.value = 'p1';
      const { stopMusic } = useGameMusic();
      status.value = 'playing';
      await stopMusic();
      expect(musicManager.pause).toHaveBeenCalledTimes(1);
      expect(musicManager.stop).not.toHaveBeenCalled();
      expect(status.value).toBe('reviewing');
    });
  });

  it('keeps music playing when all players submit in text mode', async () => {
    await scope.run(async () => {
      useGameMusic();
      selectedTrack.value = { id: 'track-1', title: 'Song', artist: 'Artist', duration: 30000, source: 'local' };
      players.value = {
        p1: { name: 'Alice', score: 0 },
        p2: { name: 'Bob', score: 0 }
      };
      status.value = 'playing';
      await nextTick();

      players.value = {
        p1: { name: 'Alice', score: 0, currentGuess: { title: 'Song', artist: 'Artist', submittedAt: 1500 } },
        p2: { name: 'Bob', score: 0, currentGuess: { title: 'Other', artist: 'Artist', submittedAt: 2000 } }
      };
      await nextTick();
      await nextTick();

      expect(status.value).toBe('reviewing');
      expect(musicManager.pause).not.toHaveBeenCalled();
      expect(musicManager.stop).not.toHaveBeenCalled();
      expect(responseOrder.value).toEqual(['p1', 'p2']);
    });
  });

  it('resumes music when transitioning to results status if track has not ended', async () => {
    await scope.run(async () => {
      useGameMusic(); // initialize watcher
      selectedTrack.value = { id: 'track-1', title: 'Song', artist: 'Artist', duration: 30000, source: 'local' };

      status.value = 'playing';
      await nextTick();

      status.value = 'reviewing';
      await nextTick();
      expect(musicManager.resume).not.toHaveBeenCalled();

      status.value = 'results';
      await nextTick();
      expect(musicManager.resume).toHaveBeenCalledTimes(1);
    });
  });

  it('does not resume music when transitioning to results status if track has already ended', async () => {
    await scope.run(async () => {
      useGameMusic();
      selectedTrack.value = { id: 'track-2', title: 'Song 2', artist: 'Artist', duration: 30000, source: 'local' };

      // Trigger onEnded
      if (capturedOnEnded) {
        capturedOnEnded();
      }

      status.value = 'results';
      await nextTick();
      expect(musicManager.resume).not.toHaveBeenCalled();
    });
  });

  it('automatically clears temporary projector leaderboard when game status transitions', async () => {
    await scope.run(async () => {
      useGameMusic();
      isProjectorLeaderboardVisible.value = true;

      status.value = 'playing';
      await nextTick();
      expect(isProjectorLeaderboardVisible.value).toBe(false);

      isProjectorLeaderboardVisible.value = true;
      const { nextRound } = useGameState();
      await nextRound();
      expect(isProjectorLeaderboardVisible.value).toBe(false);
    });
  });

  it('starts playback at track.startTime and computes remaining duration when infinite duration is used', async () => {
    await scope.run(async () => {
      const { playMusic } = useGameMusic();
      gameSettings.value = { mode: 'text', duration: 105, musicDuration: 105, blockDuration: 0 };
      selectedTrack.value = {
        id: '/song.mp3',
        url: '/song.mp3',
        title: 'Harder Better Faster Stronger',
        artist: 'Daft Punk',
        startTime: 45,
        duration: 180000,
        source: 'local'
      };

      await playMusic();

      expect(musicManager.play).toHaveBeenCalledWith(
        expect.objectContaining({ id: '/song.mp3', startTime: 45 }),
        3000,
        45000
      );
      expect(animatorService.updateGameState).toHaveBeenCalledWith(
        'TEST_GAME',
        'playing',
        expect.objectContaining({
          duration: 135000,
          musicDuration: 135000
        })
      );
      expect(audioCurrentTime.value).toBe(45);
    });
  });

  it('seekAudio updates audio position locally without altering round startTime or Firebase state', async () => {
    await scope.run(async () => {
      const { seekAudio } = useGameMusic();
      selectedTrack.value = {
        id: '/song.mp3',
        url: '/song.mp3',
        title: 'Voyager',
        artist: 'Daft Punk',
        duration: 200000,
        source: 'local'
      };
      status.value = 'playing';
      currentStartTime.value = 4000;
      isAudioStarting.value = false;

      vi.mocked(animatorService.updateGameState).mockClear();

      await seekAudio(85);

      expect(musicManager.seek).toHaveBeenCalledWith(85000);
      expect(audioCurrentTime.value).toBe(85);
      expect(currentStartTime.value).toBe(4000);
      expect(animatorService.updateGameState).not.toHaveBeenCalled();
    });
  });

  it('toggleAudioPlayback pauses and resumes local audio during reviewing/results without changing game status', async () => {
    await scope.run(async () => {
      const { toggleAudioPlayback } = useGameMusic();
      selectedTrack.value = {
        id: '/song.mp3',
        url: '/song.mp3',
        title: 'Digital Love',
        artist: 'Daft Punk',
        duration: 200000,
        source: 'local'
      };
      status.value = 'results';
      await nextTick();
      vi.clearAllMocks();
      isAudioStarting.value = false;
      isAudioPlaying.value = true;
      vi.mocked(musicManager.isPlaying).mockReturnValue(true);

      await toggleAudioPlayback();
      expect(musicManager.pause).toHaveBeenCalledTimes(1);
      expect(isAudioPlaying.value).toBe(false);
      expect(status.value).toBe('results');

      vi.mocked(musicManager.isPlaying).mockReturnValue(false);
      await toggleAudioPlayback();
      expect(musicManager.resume).toHaveBeenCalledTimes(1);
      expect(isAudioPlaying.value).toBe(true);
      expect(status.value).toBe('results');
    });
  });

  it('does not auto-resume music on revealResults() if manually paused during reviewing, while still allowing manual Play', async () => {
    await scope.run(async () => {
      const { toggleAudioPlayback } = useGameMusic();
      const { revealResults } = useGamePlayers();
      selectedTrack.value = {
        id: '/song.mp3',
        url: '/song.mp3',
        title: 'One More Time',
        artist: 'Daft Punk',
        duration: 200000,
        source: 'local'
      };

      status.value = 'reviewing';
      await nextTick();
      vi.clearAllMocks();

      // Music is playing during reviewing -> host clicks Pause manually
      isAudioPlaying.value = true;
      vi.mocked(musicManager.isPlaying).mockReturnValue(true);
      await toggleAudioPlayback();
      expect(musicManager.pause).toHaveBeenCalledTimes(1);
      expect(isAudioPlaying.value).toBe(false);
      vi.mocked(musicManager.isPlaying).mockReturnValue(false);

      // Host clicks Reveal Results (calls useGamePlayers.revealResults + triggers status watcher) -> must NOT auto-resume!
      await revealResults();
      await nextTick();
      expect(status.value).toBe('results');
      expect(musicManager.resume).not.toHaveBeenCalled();
      expect(isAudioPlaying.value).toBe(false);

      // Host clicks Play during results -> resumes playback!
      await toggleAudioPlayback();
      expect(musicManager.resume).toHaveBeenCalledTimes(1);
      expect(isAudioPlaying.value).toBe(true);
    });
  });
});
