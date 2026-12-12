import { useGameStore } from '../general/stores/game';
import { useMusicStore } from '../general/stores/music';
import { usePlayerStore, createEmptyCurrentGameHistory } from '../general/stores/player';
import { useUiStore } from '../general/stores/ui';
import { animatorService } from '../../../services/animatorService';
import { musicManager } from '../../../services/music/MusicManager';
import { useDialog } from '../general/useDialog';
import { useI18n } from 'vue-i18n';

import { localBackendService } from '../../../services/localBackendService';
import { sanitizeTracks } from './trackUtils';
import { useProjector } from './useProjector';
import { useGameState } from './useGameState';
import { syncResponseOrder, recomputeRankingsFromHistory, restoreLastRoundStateFromHistory } from './useGamePlayers';
import { GameSettings, formatAppVersion } from '../models/Game';
import { BLIND_TEST_ADDITIONAL_OPTIONS } from './blind-test/types/blindTestOptions';

export function useGameSession() {
  const { t } = useI18n();
  const { showAlert, showConfirm } = useDialog();

  const { gameSettings, lastGameId, lastGameVersion, gameId, gameSecret, status, gameType, nextTrackInfo, currentStartTime } = useGameStore();
  const { currentSource, playedTracks, localTracks, selectedTrack, searchQuery, trackSort, sortDirection, hidePlayedTracks, isAudioManuallyPaused } = useMusicStore();
  const { players, pressedBuzzer, responseOrder, currentGameHistory, lastAwardedPoints, lastAwardedBonuses } = usePlayerStore();
  const { isProjectorOpen, isProjectorLeaderboardVisible } = useUiStore();

  const { toggleProjector, closeProjector, toggleProjectorLeaderboard } = useProjector();
  const { nextRound, endGame, restartGame } = useGameState();

  const createNewGame = async (type: string, settings: GameSettings) => {
    gameType.value = type;
    if (settings) {
      const baseSettings: any = {
        blockDuration: settings.blockDuration || 0,
        musicDuration: settings.musicDuration || 15,
        duration: settings.duration,
        mode: settings.mode,
        preset: settings.preset || 'custom',
        presetIcon: settings.presetIcon || 'Settings2'
      };
      BLIND_TEST_ADDITIONAL_OPTIONS.forEach(opt => {
        baseSettings[opt.key] = settings[opt.key] ?? opt.fallbackValue;
      });
      gameSettings.value = baseSettings;
    }

    if (lastGameId.value) {
      try {
        await animatorService.deleteGame(lastGameId.value);
      } catch {
        console.warn("Could not delete previous game");
      }
    }

    const game = await animatorService.createGame(gameType.value, gameSettings.value);
    
    gameId.value = game.gameId;
    gameSecret.value = game.secret;
    status.value = 'waiting';
    currentSource.value = settings?.playlist?.tracks?.[0]?.source || 'soundcloud';
    
    if (musicManager.activeProviderName !== currentSource.value) {
      try {
        await musicManager.setProvider(currentSource.value);
      } catch {
        console.warn("Could not set music provider");
      }
    }
    
    playedTracks.value = [];
    localTracks.value = (settings && settings.playlist) ? sanitizeTracks(settings.playlist.tracks) : [];
    currentGameHistory.value = createEmptyCurrentGameHistory(game.gameId);
    lastAwardedPoints.value = {};
    lastAwardedBonuses.value = {};
    isProjectorLeaderboardVisible.value = false;
    
    const appVersion = formatAppVersion(import.meta.env.VITE_APP_VERSION);
    await localBackendService.clearCurrentGameHistory();
    await localBackendService.saveGameData({ localTracks: localTracks.value, playedTracks: [] });
    await localBackendService.saveConfig({ lastGame: { id: game.gameId, version: appVersion } });
    lastGameId.value = game.gameId;
    lastGameVersion.value = appVersion;
    localStorage.setItem('minihost_last_game', game.gameId);
    localStorage.setItem('minihost_last_game_version', appVersion);
    
    animatorService.listenToPlayers(gameId.value, (newPlayers) => {
      players.value = newPlayers;
      syncResponseOrder(newPlayers);
    });
    animatorService.listenToPressedBuzzer(gameId.value, (buzzerData) => {
      pressedBuzzer.value = buzzerData;
    });

    return game.gameId;
  };

  const resumeGame = async () => {
    if (!lastGameId.value) return false;
    gameId.value = lastGameId.value;
    
    let gameData: any = null;
    try {
      gameData = await animatorService.getGame(gameId.value);
      
      if (!gameData) {
        await showAlert({ title: t('dialogs.game_not_found.title'), message: t('dialogs.game_not_found.message') });
        lastGameId.value = null;
        lastGameVersion.value = null;
        localStorage.removeItem('minihost_last_game');
        localStorage.removeItem('minihost_last_game_version');
        await localBackendService.saveConfig({ lastGame: null });
        gameId.value = '';
        return false;
      }
    } catch {
      console.warn("Could not fetch game status from Firebase, falling back to 'waiting'");
    }

    const currentVersion = formatAppVersion(import.meta.env.VITE_APP_VERSION);
    const savedVersion = gameData?.version || lastGameVersion.value || null;
    if (savedVersion !== currentVersion) {
      const confirmed = await showConfirm({
        title: t('dialogs.version_mismatch.title'),
        message: t('dialogs.version_mismatch.message', {
          gameVersion: savedVersion || t('dialogs.version_mismatch.unknown_version'),
          currentVersion
        }),
        confirmText: t('dialogs.version_mismatch.confirm'),
        cancelText: t('app.cancel'),
        confirmVariant: 'primary'
      });
      if (!confirmed) {
        gameId.value = '';
        return false;
      }
    }

    if (gameData) {
      if (gameData.data?.settings) {
        gameSettings.value = gameData.data.settings;
      }

      if (gameData.data?.settings?.gameType) {
        gameType.value = gameData.data.settings.gameType;
      } else {
        gameType.value = 'blind_test'; // Default to blind_test for old games
      }

      if (gameData.data?.status) {
        status.value = gameData.data.status;
      } else {
        status.value = 'waiting';
      }

      if (gameData.data?.startTime) {
        currentStartTime.value = gameData.data.startTime;
      }

      if (gameData.answer) {
        nextTrackInfo.value.answer = gameData.answer;
      }

      isProjectorLeaderboardVisible.value = !!gameData.data?.showFullLeaderboard;
    } else {
      status.value = 'waiting';
    }
    
    const data = await localBackendService.loadGame();
    if (data) {
      if (data.localTracks) localTracks.value = data.localTracks;
      if (data.playedTracks) playedTracks.value = data.playedTracks;
      if (data.sort) trackSort.value = data.sort as any;
      if (data.sortDirection) sortDirection.value = data.sortDirection;
      if (data.hidePlayedTracks !== undefined) hidePlayedTracks.value = data.hidePlayedTracks;
    }
    
    currentSource.value = localTracks.value.length > 0 ? localTracks.value[0].source || 'soundcloud' : 'soundcloud';

    const loadedHistory = await localBackendService.loadCurrentGameHistory();
    if (loadedHistory && loadedHistory.gameId === gameId.value) {
      currentGameHistory.value = loadedHistory;
      restoreLastRoundStateFromHistory(loadedHistory);
    } else {
      currentGameHistory.value = createEmptyCurrentGameHistory(gameId.value);
      lastAwardedPoints.value = {};
      lastAwardedBonuses.value = {};
    }

    let didSyncRanks = false;
    animatorService.listenToPlayers(gameId.value, (newPlayers) => {
      players.value = newPlayers;
      syncResponseOrder(newPlayers);
      if (!didSyncRanks && newPlayers && Object.keys(newPlayers).length > 0 && currentGameHistory.value.gameId === gameId.value) {
        didSyncRanks = true;
        const recomputed = recomputeRankingsFromHistory(newPlayers, currentGameHistory.value);
        if (Object.keys(recomputed).length > 0) {
          animatorService.syncPlayerRanks(gameId.value, recomputed).catch((e) => {
            console.warn("Could not sync recomputed ranks", e);
          });
        }
      }
    });
    animatorService.listenToPressedBuzzer(gameId.value, (buzzerData) => {
      pressedBuzzer.value = buzzerData;
    });

    return true;
  };

  const leaveGame = async () => {
    if (isProjectorOpen.value) {
      await toggleProjector();
    }
    try {
      await musicManager.stop();
    } catch {
      console.warn("Could not stop music");
    }
    gameId.value = '';
    selectedTrack.value = null;
    isAudioManuallyPaused.value = false;
    searchQuery.value = '';
    responseOrder.value = [];
    currentGameHistory.value = createEmptyCurrentGameHistory();
    isProjectorLeaderboardVisible.value = false;
  };

  const deleteAndLeaveGame = async () => {
    if (await showConfirm({ title: t('dialogs.delete_game.title'), message: t('dialogs.delete_game.message'), confirmText: t('dialogs.delete_game.confirm'), confirmVariant: "danger" })) {
      const id = gameId.value;
      await leaveGame();
      await localBackendService.clearCurrentGameHistory();
      lastGameId.value = null;
      lastGameVersion.value = null;
      localStorage.removeItem('minihost_last_game');
      localStorage.removeItem('minihost_last_game_version');
      await localBackendService.saveConfig({ lastGame: null });
      if (id) {
        await animatorService.deleteGame(id);
      }
      return true;
    }
    return false;
  };

  const updateGameSettings = async (newSettings: Partial<GameSettings>) => {
    if (!gameId.value) return;
    gameSettings.value = { ...gameSettings.value, ...newSettings };
    
    try {
      await animatorService.updateGameSettings(gameId.value, gameSettings.value);
    } catch (e) {
      console.warn("Could not update settings in Firebase", e);
    }

    await localBackendService.saveGameData({ localTracks: localTracks.value, playedTracks: playedTracks.value });
  };

  return {
    createNewGame,
    resumeGame,
    leaveGame,
    deleteAndLeaveGame,
    toggleProjector,
    closeProjector,
    toggleProjectorLeaderboard,
    nextRound,
    endGame,
    restartGame,
    updateGameSettings
  };
}
