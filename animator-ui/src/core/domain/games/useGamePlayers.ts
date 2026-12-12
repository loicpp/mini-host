import { computed } from 'vue';
import { useGameStore } from '../general/stores/game';
import { usePlayerStore, createEmptyCurrentGameHistory } from '../general/stores/player';
import { animatorService } from '../../../services/animatorService';
import { localBackendService } from '../../../services/localBackendService';
import { useDialog } from '../general/useDialog';
import { useI18n } from 'vue-i18n';
import { useMusicStore } from '../general/stores/music';
import { musicManager } from '../../../services/music/MusicManager';
import {
  isInfiniteDuration,
  type Players,
  type CurrentGameHistory,
  type PlayerRoundRecord
} from '../models/Game';
import Fuse from 'fuse.js';

const { gameId, gameSettings, nextTrackInfo, status, currentStartTime } = useGameStore();
const { players, pressedBuzzer, pendingPoints, lastAwardedPoints, pendingBonuses, lastAwardedBonuses, autoCorrectResults, wasAutoCorrected, responseOrder, currentGameHistory } = usePlayerStore();
const { currentTrackDuration, selectedTrack, trackEnded, isAudioManuallyPaused } = useMusicStore();

export function hasPlayerAnswered(guess: any): boolean {
  return !!guess && (
    (typeof guess === 'object' && (!!guess.title || !!guess.artist)) ||
    (typeof guess === 'string' && guess.length > 0)
  );
}

/**
 * Syncs responseOrder with the latest players snapshot so answered players
 * stay in arrival order and late arrivals are always appended at the end.
 */
export function syncResponseOrder(newPlayers: Players | null | undefined) {
  if (!newPlayers) {
    if (responseOrder.value.length > 0) {
      responseOrder.value = [];
    }
    return;
  }

  const kept = responseOrder.value.filter(id => {
    const p = newPlayers[id];
    return p && p.role !== 'animator' && p.role !== 'projector' && !p.excluded && hasPlayerAnswered(p.currentGuess);
  });

  const keptSet = new Set(kept);
  const newlyAnswered = Object.keys(newPlayers)
    .filter(id => {
      if (keptSet.has(id)) return false;
      const p = newPlayers[id];
      return p && p.role !== 'animator' && p.role !== 'projector' && !p.excluded && hasPlayerAnswered(p.currentGuess);
    })
    .sort((a, b) => {
      const guessA = newPlayers[a]?.currentGuess;
      const guessB = newPlayers[b]?.currentGuess;
      const timeA = typeof guessA === 'object' ? (guessA?.submittedAt ?? Infinity) : Infinity;
      const timeB = typeof guessB === 'object' ? (guessB?.submittedAt ?? Infinity) : Infinity;
      if (timeA !== timeB) return timeA - timeB;
      return (newPlayers[a]?.name || a).localeCompare(newPlayers[b]?.name || b);
    });

  if (kept.length !== responseOrder.value.length || newlyAnswered.length > 0) {
    responseOrder.value = [...kept, ...newlyAnswered];
  }
}

/**
 * Recomputes current ranks and rank changes from persisted game history so
 * leaderboard movements survive full page reloads.
 */
export function recomputeRankingsFromHistory(
  currentPlayers: Players | null | undefined,
  history: CurrentGameHistory | null | undefined
): Record<string, { rank: number; rankChange: number }> {
  if (!currentPlayers || !history) return {};
  const hasRounds = history.rounds && history.rounds.length > 0;
  const hasManual = history.manualAdjustments && history.manualAdjustments.length > 0;
  if (!hasRounds && !hasManual) return {};

  const activePlayers = Object.entries(currentPlayers)
    .filter(([, p]) => p && p.role !== 'animator' && p.role !== 'projector' && !p.excluded)
    .map(([id, p]) => ({ id, name: p.name || '', score: p.score || 0 }));

  if (activePlayers.length === 0) return {};

  const lastRound = hasRounds ? history.rounds[history.rounds.length - 1] : null;
  const lastManual = hasManual ? history.manualAdjustments[history.manualAdjustments.length - 1] : null;
  const isManualLatest = !!lastManual && (!lastRound || lastManual.timestamp > lastRound.timestamp);

  const lastDeltas: Record<string, number> = {};
  if (isManualLatest && lastManual) {
    lastDeltas[lastManual.playerId] = lastManual.points;
  } else if (lastRound) {
    for (const [pid, rec] of Object.entries(lastRound.players)) {
      lastDeltas[pid] = rec.points || 0;
    }
  }

  const previousPlayers = activePlayers
    .filter(p => isManualLatest || !lastRound || !!lastRound.players[p.id])
    .map(p => ({
      ...p,
      prevScore: Math.max(0, p.score - (lastDeltas[p.id] || 0))
    }))
    .sort((a, b) => {
      const scoreDiff = b.prevScore - a.prevScore;
      if (scoreDiff !== 0) return scoreDiff;
      return a.name.localeCompare(b.name);
    });

  const previousRanks = new Map(previousPlayers.map((p, i) => [p.id, i + 1]));

  const currentSorted = [...activePlayers].sort((a, b) => {
    const scoreDiff = b.score - a.score;
    if (scoreDiff !== 0) return scoreDiff;
    return a.name.localeCompare(b.name);
  });

  const result: Record<string, { rank: number; rankChange: number }> = {};
  currentSorted.forEach((p, index) => {
    const newRank = index + 1;
    const oldRank = previousRanks.get(p.id);
    const rankChange = oldRank !== undefined ? oldRank - newRank : 0;
    result[p.id] = { rank: newRank, rankChange };
  });

  return result;
}

export function restoreLastRoundStateFromHistory(history: CurrentGameHistory | null | undefined) {
  if (!history || !history.rounds || history.rounds.length === 0) {
    lastAwardedPoints.value = {};
    lastAwardedBonuses.value = {};
    return;
  }
  const lastRound = history.rounds[history.rounds.length - 1];
  const pointsMap: Record<string, number> = {};
  const bonusMap: Record<string, boolean> = {};
  for (const [pid, rec] of Object.entries(lastRound.players)) {
    if (rec.points !== 0) {
      pointsMap[pid] = rec.points;
    }
    if (rec.isBonus) {
      bonusMap[pid] = true;
    }
  }
  lastAwardedPoints.value = pointsMap;
  lastAwardedBonuses.value = bonusMap;
}

export function calculateSpeedPoints(submittedAt: number, currentStartTime: number, T: number): number {
  if (!submittedAt || !currentStartTime) return 1;
  const x = (submittedAt - currentStartTime) / 1000;
  if (x <= 0) return 5;
  let safeT = T;
  if (Math.abs(safeT - 2.9) < 0.01) safeT = 2.91;
  const clampedX = Math.max(0, Math.min(x, safeT));
  const ratio = clampedX / safeT;
  const exponent = 1.1 / Math.log(safeT / 2.9);
  let power = 0;
  if (ratio > 0) power = Math.pow(ratio, exponent);
  return Math.ceil(5 * Math.cos((Math.PI / 2) * power));
}


export function useGamePlayers() {
  const { t } = useI18n();
  const { showConfirm } = useDialog();

  const allDisplayedPlayers = computed(() => {
    const result: Record<string, any> = {};
    for (const id in players.value) {
      const p = players.value[id];
      if (p.role === 'animator' || p.role === 'projector') continue;
      
      let guess = p.currentGuess;
      
      if (gameSettings.value.mode === 'buzzer' && pressedBuzzer.value && pressedBuzzer.value === id) {
        guess = {
          title: 'BUZZ',
          artist: 'Appuyé !'
        };
      }
      
      result[id] = {
        ...p,
        currentGuess: guess,
        hasAnswered: hasPlayerAnswered(guess),
        score: Math.max(0, (p.score || 0) + (pendingPoints.value[id] || 0)),
        pendingPoints: pendingPoints.value[id] || 0,
        isBonus: !!pendingBonuses.value[id],
        autoCorrectResult: autoCorrectResults.value[id]
      };
    }
    return result;
  });

  const displayedPlayers = computed(() => {
    const result: Record<string, any> = {};
    for (const id in allDisplayedPlayers.value) {
      if (!allDisplayedPlayers.value[id].excluded) {
        result[id] = allDisplayedPlayers.value[id];
      }
    }
    return result;
  });

  const sortedPlayersList = computed(() => {
    const list = Object.keys(allDisplayedPlayers.value)
      .map(id => ({ id, ...allDisplayedPlayers.value[id] }))
      .sort((a, b) => {
        if (!!a.excluded !== !!b.excluded) return a.excluded ? 1 : -1;
        const scoreDiff = (b.score || 0) - (a.score || 0);
        if (scoreDiff !== 0) return scoreDiff;
        return (a.name || '').localeCompare(b.name || '');
      });

    let rankCounter = 0;
    return list.map(p => ({
      ...p,
      currentRank: p.excluded ? null : ++rankCounter
    }));
  });

  const playersRoundResults = computed(() => {
    const rawPlayers = [];
    for (const id in players.value) {
      const p = players.value[id];
      if (p.role === 'animator' || p.role === 'projector' || p.excluded) continue;
      
      const pointsGained = lastAwardedPoints.value[id] || 0;
      const currentScore = p.score || 0;
      const previousScore = currentScore - pointsGained;
      
      rawPlayers.push({
        id,
        name: p.name || '',
        score: currentScore,
        previousScore,
        pointsGained,
        hasBonus: !!lastAwardedBonuses.value[id]
      });
    }

    // Sort to find current ranks (and this will be the display order)
    const sortedByCurrent = [...rawPlayers].sort((a, b) => {
      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) return scoreDiff;
      return a.name.localeCompare(b.name);
    });

    const recomputedRanks = currentGameHistory.value.gameId === gameId.value
      ? recomputeRankingsFromHistory(players.value, currentGameHistory.value)
      : {};

    return sortedByCurrent.map((p, index) => {
      const currentRank = index + 1;
      const rankChange = recomputedRanks[p.id]?.rankChange ?? players.value[p.id]?.rankChange ?? 0; // positive = went up, negative = went down

      return {
        ...p,
        currentRank,
        rankChange
      };
    });
  });

  const playersWhoWonPoints = computed(() => {
    const result = [];
    for (const [id, points] of Object.entries(lastAwardedPoints.value)) {
      if (points > 0 && players.value[id]) {
        result.push({
          id,
          name: players.value[id].name,
          score: players.value[id].score,
          pointsGained: points
        });
      }
    }
    return result.sort((a, b) => b.pointsGained - a.pointsGained);
  });

  const hasBuzzed = computed(() => {
    if (gameSettings.value.mode !== 'buzzer') return false;
    return !!pressedBuzzer.value;
  });

  const award = (playerId: string, points: number, isBonus: boolean = false) => {
    if (points === 0) {
      const newPending = { ...pendingPoints.value };
      delete newPending[playerId];
      pendingPoints.value = newPending;

      const newBonuses = { ...pendingBonuses.value };
      delete newBonuses[playerId];
      pendingBonuses.value = newBonuses;
    } else {
      pendingPoints.value = {
        ...pendingPoints.value,
        [playerId]: points
      };
      if (isBonus) {
        pendingBonuses.value = {
          ...pendingBonuses.value,
          [playerId]: true
        };
      } else {
        const newBonuses = { ...pendingBonuses.value };
        delete newBonuses[playerId];
        pendingBonuses.value = newBonuses;
      }
    }
  };

  const applyPendingPoints = async () => {
    const effectiveAwarded: Record<string, number> = {};
    for (const [playerId, points] of Object.entries(pendingPoints.value)) {
      if (points !== 0) {
        const currentScore = players.value[playerId]?.score || 0;
        const actualDiff = Math.max(0, currentScore + points) - currentScore;
        effectiveAwarded[playerId] = actualDiff;
        await animatorService.awardPoints(gameId.value, playerId, points);
      }
    }

    const roundPlayers: Record<string, PlayerRoundRecord> = {};
    for (const [id, p] of Object.entries(players.value)) {
      if (!p || p.role === 'animator' || p.role === 'projector') continue;
      const pts = effectiveAwarded[id] || 0;
      const guess = (gameSettings.value?.mode === 'buzzer' && pressedBuzzer.value === id)
        ? { title: 'BUZZ', artist: 'Appuyé !' }
        : (hasPlayerAnswered(p.currentGuess) ? p.currentGuess! : null);
      if (p.excluded && pts === 0 && !guess) continue;
      roundPlayers[id] = {
        playerId: id,
        playerName: p.name || '',
        guess,
        points: pts,
        isBonus: !!pendingBonuses.value[id],
        scoreAfter: Math.max(0, (p.score || 0) + (pendingPoints.value[id] || 0))
      };
    }

    if (currentGameHistory.value.gameId !== gameId.value) {
      currentGameHistory.value = createEmptyCurrentGameHistory(gameId.value);
    }
    currentGameHistory.value = {
      ...currentGameHistory.value,
      gameId: gameId.value,
      rounds: [
        ...currentGameHistory.value.rounds,
        {
          roundNumber: currentGameHistory.value.rounds.length + 1,
          timestamp: new Date().toISOString(),
          trackId: selectedTrack.value?.id,
          trackTitle: selectedTrack.value?.title,
          trackArtist: selectedTrack.value?.artist,
          expectedAnswer: nextTrackInfo.value.answer || '',
          mode: gameSettings.value?.mode || 'text',
          players: roundPlayers
        }
      ]
    };
    await localBackendService.saveCurrentGameHistory(currentGameHistory.value);

    lastAwardedPoints.value = effectiveAwarded;
    lastAwardedBonuses.value = { ...pendingBonuses.value };
    pendingPoints.value = {};
    pendingBonuses.value = {};
    autoCorrectResults.value = {};
    wasAutoCorrected.value = false;
    await animatorService.updateRanks(gameId.value, lastAwardedPoints.value);
  };

  const revealResults = async () => {
    if (gameSettings.value.mode === 'text' && status.value === 'reviewing') {
      let hasAnswers = false;
      let hasPointsAwarded = false;
      
      for (const id in displayedPlayers.value) {
        if (displayedPlayers.value[id].hasAnswered) {
          hasAnswers = true;
        }
        if (displayedPlayers.value[id].pendingPoints !== 0) {
          hasPointsAwarded = true;
        }
      }
      
      if (hasAnswers && !hasPointsAwarded && !wasAutoCorrected.value) {
        const confirmed = await showConfirm({
          title: t('control_panel.reveal_no_points_title', 'Aucun point attribué'),
          message: t('control_panel.reveal_no_points_message', 'Des joueurs ont répondu mais aucun point n\'a été attribué. Voulez-vous vraiment révéler les résultats ?'),
          confirmText: t('control_panel.reveal_no_points_confirm', 'Oui, révéler'),
          confirmVariant: 'primary'
        });
        if (!confirmed) return;
      }
    }

    status.value = 'results';
    if (!isAudioManuallyPaused.value && !trackEnded.value && selectedTrack.value) {
      musicManager.resume().catch((e: any) => console.warn("Could not resume music on results", e));
    }
    await applyPendingPoints();
    await animatorService.clearPressedBuzzer(gameId.value);
    await animatorService.updateGameState(gameId.value, 'results');
    await animatorService.decrementBlockedTurns(gameId.value);
  };

  const autoCorrect = () => {
    wasAutoCorrected.value = true;
    if (!nextTrackInfo.value.answer) return;
    
    const target = nextTrackInfo.value.answer;
    const fuseTarget = new Fuse([target], {
      includeScore: true,
      threshold: 0.3,
      ignoreLocation: true
    });
    
    for (const id in players.value) {
      const guess = players.value[id]?.currentGuess;
      if (guess && typeof guess === 'object' && guess.title) {
        const queries = [guess.title];
        if (guess.artist) {
          queries.push(`${guess.title} - ${guess.artist}`);
          queries.push(`${guess.artist} - ${guess.title}`);
        }
        
        let isCorrect = false;
        
        // Forward check: search each query against the target
        for (const q of queries) {
          if (fuseTarget.search(q).length > 0) {
            isCorrect = true;
            break;
          }
        }
        
        // Reverse check: search the target against the guess combinations
        if (!isCorrect) {
          const fuseGuess = new Fuse(queries, {
            includeScore: true,
            threshold: 0.2,
            ignoreLocation: true
          });
          if (fuseGuess.search(target).length > 0) {
            isCorrect = true;
          }
        }
        
        autoCorrectResults.value[id] = isCorrect;
        
        if (isCorrect && !pendingPoints.value[id]) {
          let points = 1;
          if (gameSettings.value?.speedPoints && guess?.submittedAt && currentStartTime.value) {
            const effectiveT = (isInfiniteDuration(gameSettings.value?.duration) ? currentTrackDuration.value : gameSettings.value?.duration) || 15;
            points = calculateSpeedPoints(guess.submittedAt, currentStartTime.value, effectiveT);
          }
          award(id, points);
        } else if (!isCorrect && gameSettings.value?.penaltyOnWrongAnswer && !pendingPoints.value[id]) {
          award(id, -1);
        }
      }
    }
  };

  const correctBuzzer = async (points: number = 1, isBonus: boolean = false) => {
    let playerIdToReward = null;
    if (gameSettings.value.mode === 'buzzer' && pressedBuzzer.value) {
      playerIdToReward = pressedBuzzer.value;
    }
    
    if (playerIdToReward) {
      award(playerIdToReward, points, isBonus);
    }
    
    await revealResults();
  };

  const removePlayer = async (playerId: string) => {
    if (await showConfirm({ title: t('dialogs.kick_player.title'), message: t('dialogs.kick_player.message'), confirmText: t('dialogs.kick_player.confirm'), confirmVariant: "danger" })) {
      try {
        await animatorService.removePlayer(gameId.value, playerId);
      } catch(e) {
        console.error("Impossible de supprimer le joueur:", e);
      }
    }
  };
  
  const setPlayerBlock = async (playerId: string, turns: number) => {
    try {
      await animatorService.setPlayerBlock(gameId.value, playerId, turns);
    } catch(e) {
      console.error("Impossible de modifier le blocage du joueur:", e);
    }
  };

  const addPointsManually = async (playerId: string, points: number) => {
    try {
      const currentPlayer = players.value[playerId];
      if (!currentPlayer) return;

      const currentScore = currentPlayer.score || 0;
      let finalPoints = points;

      if (currentScore + points < 0) {
        finalPoints = -currentScore;
      }

      if (finalPoints === 0) return;

      await animatorService.awardPoints(gameId.value, playerId, finalPoints);
      if (currentGameHistory.value.gameId !== gameId.value) {
        currentGameHistory.value = createEmptyCurrentGameHistory(gameId.value);
      }
      currentGameHistory.value = {
        ...currentGameHistory.value,
        gameId: gameId.value,
        manualAdjustments: [
          ...currentGameHistory.value.manualAdjustments,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toISOString(),
            playerId,
            playerName: currentPlayer.name || '',
            points: finalPoints,
            scoreAfter: currentScore + finalPoints
          }
        ]
      };
      await localBackendService.saveCurrentGameHistory(currentGameHistory.value);
      await animatorService.updateRanks(gameId.value, { [playerId]: finalPoints });
    } catch(e) {
      console.error("Impossible d'ajuster les points manuellement:", e);
    }
  };

  const togglePlayerExclusion = async (playerId: string) => {
    try {
      const currentPlayer = players.value[playerId];
      if (!currentPlayer) return;
      await animatorService.setPlayerExclusion(gameId.value, playerId, !currentPlayer.excluded);
    } catch(e) {
      console.error("Impossible de modifier l'exclusion du joueur:", e);
    }
  };

  return {
    displayedPlayers,
    sortedPlayersList,
    playersRoundResults,
    playersWhoWonPoints,
    hasBuzzed,
    award,
    applyPendingPoints,
    revealResults,
    autoCorrect,
    correctBuzzer,
    removePlayer,
    setPlayerBlock,
    addPointsManually,
    togglePlayerExclusion
  };
}
