import { useGameStore } from '../general/stores/game';
import { useMusicStore } from '../general/stores/music';
import { usePlayerStore, createEmptyCurrentGameHistory } from '../general/stores/player';
import { useUiStore } from '../general/stores/ui';
import { animatorService } from '../../../services/animatorService';
import { musicManager } from '../../../services/music/MusicManager';
import { useDialog } from '../general/useDialog';
import { useI18n } from 'vue-i18n';
import { localBackendService } from '../../../services/localBackendService';

export function useGameState() {
  const { t } = useI18n();
  const { showConfirm } = useDialog();
  const { gameId, status, nextTrackInfo, gameSettings } = useGameStore();
  const { selectedTrack, searchQuery, playedTracks, isAudioManuallyPaused } = useMusicStore();
  const { pendingPoints, pendingBonuses, lastAwardedPoints, lastAwardedBonuses, autoCorrectResults, wasAutoCorrected, responseOrder, currentGameHistory, players } = usePlayerStore();
  const { isProjectorLeaderboardVisible } = useUiStore();

  const nextRound = async () => {
    try {
      await musicManager.stop();
    } catch (e) {
      console.warn("Could not stop music on next round", e);
    }

    if (gameSettings.value?.playerExclusion && playedTracks.value.length > 0 && playedTracks.value.length % 3 === 0) {
      const activePlayers = Object.entries(players.value).filter(([, p]: [string, any]) => 
        p.role !== 'animator' && p.role !== 'projector' && !p.excluded
      );
      if (activePlayers.length > 1) {
        const minScore = Math.min(...activePlayers.map(([, p]: [string, any]) => p.score || 0));
        const worstPlayers = activePlayers.filter(([, p]: [string, any]) => (p.score || 0) === minScore);
        if (worstPlayers.length > 0 && worstPlayers.length < activePlayers.length) {
          const toExclude = worstPlayers[Math.floor(Math.random() * worstPlayers.length)];
          try {
            await animatorService.setPlayerExclusion(gameId.value, toExclude[0], true);
          } catch (e) {
            console.warn("Could not exclude player", e);
          }
        }
      }
    }

    status.value = 'waiting';
    isAudioManuallyPaused.value = false;
    isProjectorLeaderboardVisible.value = false;
    nextTrackInfo.value.answer = '';
    searchQuery.value = '';
    pendingPoints.value = {};
    pendingBonuses.value = {};
    lastAwardedBonuses.value = {};
    autoCorrectResults.value = {};
    wasAutoCorrected.value = false;
    responseOrder.value = [];
    
    try {
      await animatorService.clearPlayerAnswers(gameId.value);
    } catch {
      console.warn("Could not clear player answers");
    }
    selectedTrack.value = null;
    await animatorService.updateGameState(gameId.value, 'waiting');
  };

  const endGame = async () => {
    if (await showConfirm({ title: t('dialogs.stop_game.title'), message: t('dialogs.stop_game.message'), confirmText: t('dialogs.stop_game.confirm'), confirmVariant: "danger" })) {
      status.value = 'finished';
      isProjectorLeaderboardVisible.value = false;
      try { await musicManager.stop(); } catch { console.warn("Could not stop music"); }

      try {
        const activePlayers = Object.entries(players.value || {})
          .filter(([, p]: [string, any]) => p && p.role !== 'animator' && p.role !== 'projector')
          .map(([id, p]: [string, any]) => ({
            id,
            name: p.name || '',
            score: p.score || 0
          }));

        if (activePlayers.length > 0) {
          const sorted = activePlayers.sort((a, b) => {
            const diff = (b.score || 0) - (a.score || 0);
            if (diff !== 0) return diff;
            return a.name.localeCompare(b.name);
          });

          await localBackendService.saveHistoryEntry({
            id: gameId.value,
            endedAt: new Date().toISOString(),
            players: sorted.map((p, idx) => ({
              position: idx + 1,
              name: p.name,
              score: p.score
            }))
          });
        }
      } catch (err) {
        console.warn("Could not save game history", err);
      }

      await animatorService.updateGameState(gameId.value, 'finished');
    }
  };

  const restartGame = async () => {
    status.value = 'waiting';
    isAudioManuallyPaused.value = false;
    isProjectorLeaderboardVisible.value = false;
    try { await musicManager.stop(); } catch { console.warn("Could not stop music"); }
    nextTrackInfo.value.answer = '';
    searchQuery.value = '';
    selectedTrack.value = null;
    pendingPoints.value = {};
    pendingBonuses.value = {};
    lastAwardedPoints.value = {};
    lastAwardedBonuses.value = {};
    autoCorrectResults.value = {};
    wasAutoCorrected.value = false;
    responseOrder.value = [];
    currentGameHistory.value = createEmptyCurrentGameHistory(gameId.value);
    
    try {
      await animatorService.resetPlayers(gameId.value);
    } catch {
      console.warn("Could not reset players");
    }
    await localBackendService.clearCurrentGameHistory();
    await animatorService.updateGameState(gameId.value, 'waiting', null);
    
    playedTracks.value = [];
    await localBackendService.saveGameData({ playedTracks: [] });
  };

  return {
    nextRound,
    endGame,
    restartGame
  };
}
