import { describe, it, expect, vi, beforeEach } from 'vitest';

const { showConfirmMock, showAlertMock, getGameMock, createGameMock, saveConfigMock, loadGameMock, loadCurrentGameHistoryMock, clearCurrentGameHistoryMock } = vi.hoisted(() => {
  globalThis.localStorage = {
    getItem: vi.fn().mockReturnValue(null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0
  };
  return {
    showConfirmMock: vi.fn(),
    showAlertMock: vi.fn().mockResolvedValue(undefined),
    getGameMock: vi.fn(),
    createGameMock: vi.fn().mockResolvedValue({ gameId: 'G123', secret: 'sec' }),
    saveConfigMock: vi.fn().mockResolvedValue(undefined),
    loadGameMock: vi.fn().mockResolvedValue(null),
    loadCurrentGameHistoryMock: vi.fn().mockResolvedValue(null),
    clearCurrentGameHistoryMock: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, any>) =>
      params ? `${key}:${JSON.stringify(params)}` : key
  }),
  createI18n: () => ({
    global: { locale: { value: 'fr' } }
  })
}));

vi.mock('../general/useDialog', () => ({
  useDialog: () => ({
    showConfirm: showConfirmMock,
    showAlert: showAlertMock
  })
}));

vi.mock('../../../services/animatorService', () => ({
  animatorService: {
    createGame: createGameMock,
    getGame: getGameMock,
    deleteGame: vi.fn().mockResolvedValue(undefined),
    listenToPlayers: vi.fn(),
    listenToPressedBuzzer: vi.fn(),
    updateGameState: vi.fn().mockResolvedValue(undefined),
    setPlayerExclusion: vi.fn().mockResolvedValue(undefined),
    clearPlayerAnswers: vi.fn().mockResolvedValue(undefined),
  }
}));

vi.mock('../../../services/localBackendService', () => ({
  localBackendService: {
    saveConfig: saveConfigMock,
    saveGameData: vi.fn().mockResolvedValue(undefined),
    loadGame: loadGameMock,
    loadCurrentGameHistory: loadCurrentGameHistoryMock,
    clearCurrentGameHistory: clearCurrentGameHistoryMock,
    closeProjector: vi.fn().mockResolvedValue(undefined),
  }
}));

vi.mock('../../../services/music/MusicManager', () => ({
  musicManager: {
    activeProviderName: 'soundcloud',
    setProvider: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
  }
}));

import { useGameSession } from './useGameSession';
import { useGameStore } from '../general/stores/game';
import { formatAppVersion } from '../models/Game';

describe('useGameSession version tracking and mismatch confirmation', () => {
  const { gameId, lastGameId, lastGameVersion } = useGameStore();

  beforeEach(() => {
    vi.clearAllMocks();
    gameId.value = '';
    lastGameId.value = null;
    lastGameVersion.value = null;
  });

  it('formats app version as vX.X.X and stores lastGame object in config.json on createNewGame', async () => {
    expect(formatAppVersion('1.2.3')).toBe('v1.2.3');
    expect(formatAppVersion('v1.2.3')).toBe('v1.2.3');
    expect(formatAppVersion(undefined)).toBe('v0.0.0');

    const expectedVersion = formatAppVersion(import.meta.env.VITE_APP_VERSION);
    const { createNewGame } = useGameSession();
    await createNewGame('blind_test', { mode: 'text', playlist: { type: 'soundcloud', tracks: [] } });

    expect(saveConfigMock).toHaveBeenCalledWith({
      lastGame: { id: 'G123', version: expectedVersion }
    });
    expect(lastGameId.value).toBe('G123');
    expect(lastGameVersion.value).toBe(expectedVersion);
  });

  it('resumes without confirmation when saved game version matches current app version', async () => {
    const currentVersion = formatAppVersion(import.meta.env.VITE_APP_VERSION);
    lastGameId.value = 'G123';
    getGameMock.mockResolvedValue({
      version: currentVersion,
      data: { status: 'waiting', settings: { mode: 'text' } }
    });

    const { resumeGame } = useGameSession();
    const ok = await resumeGame();

    expect(ok).toBe(true);
    expect(showConfirmMock).not.toHaveBeenCalled();
    expect(gameId.value).toBe('G123');
  });

  it('asks for confirmation when saved game version differs and aborts if cancelled', async () => {
    lastGameId.value = 'G_OLD';
    getGameMock.mockResolvedValue({
      version: 'v0.9.0',
      data: { status: 'waiting', settings: { mode: 'text' } }
    });
    showConfirmMock.mockResolvedValueOnce(false);

    const { resumeGame } = useGameSession();
    const cancelled = await resumeGame();

    expect(cancelled).toBe(false);
    expect(gameId.value).toBe('');
    expect(showConfirmMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'dialogs.version_mismatch.title',
        confirmText: 'dialogs.version_mismatch.confirm'
      })
    );

    // Now confirm "Continue anyway"
    showConfirmMock.mockResolvedValueOnce(true);
    const continued = await resumeGame();
    expect(continued).toBe(true);
    expect(gameId.value).toBe('G_OLD');
  });
});
