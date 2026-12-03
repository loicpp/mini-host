import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  globalThis.localStorage = {
    getItem: vi.fn().mockReturnValue(null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0
  };
});

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, fallback?: string) => fallback || key
  })
}));

vi.mock('../../../services/animatorService', () => ({
  animatorService: {
    awardPoints: vi.fn(),
    updateRanks: vi.fn(),
    updateGameState: vi.fn(),
    clearPressedBuzzer: vi.fn(),
    decrementBlockedTurns: vi.fn(),
  }
}));

vi.mock('../../../components/ui/dialog/useDialog', () => ({
  useDialog: () => ({
    showConfirm: vi.fn().mockResolvedValue(true)
  })
}));

vi.mock('../../../services/localBackendService', () => ({
  localBackendService: {
    saveCurrentGameHistory: vi.fn().mockResolvedValue(true),
    loadCurrentGameHistory: vi.fn().mockResolvedValue(null),
    clearCurrentGameHistory: vi.fn().mockResolvedValue(true),
  }
}));

import { useGamePlayers, recomputeRankingsFromHistory, restoreLastRoundStateFromHistory } from './useGamePlayers';
import { usePlayerStore, createEmptyCurrentGameHistory } from '../general/stores/player';
import { useGameStore } from '../general/stores/game';

describe('useGamePlayers bonus feature', () => {
  const { players, pendingPoints, pendingBonuses, lastAwardedPoints, lastAwardedBonuses, currentGameHistory } = usePlayerStore();
  const { gameId, status, gameSettings } = useGameStore();

  beforeEach(() => {
    vi.clearAllMocks();
    gameId.value = 'TEST_GAME';
    status.value = 'reviewing';
    gameSettings.value = { mode: 'text' } as any;
    players.value = {
      p1: { name: 'Alice', score: 10 } as any,
      p2: { name: 'Bob', score: 0 } as any
    };
    pendingPoints.value = {};
    pendingBonuses.value = {};
    lastAwardedPoints.value = {};
    lastAwardedBonuses.value = {};
    currentGameHistory.value = createEmptyCurrentGameHistory('TEST_GAME');
  });

  it('awards bonus points and sets isBonus flag on displayedPlayers', () => {
    const { award, displayedPlayers } = useGamePlayers();

    // Award normal points
    award('p1', 1, false);
    expect(pendingPoints.value['p1']).toBe(1);
    expect(pendingBonuses.value['p1']).toBeUndefined();
    expect(displayedPlayers.value['p1'].isBonus).toBe(false);

    // Award bonus points of 3
    award('p2', 3, true);
    expect(pendingPoints.value['p2']).toBe(3);
    expect(pendingBonuses.value['p2']).toBe(true);
    expect(displayedPlayers.value['p2'].isBonus).toBe(true);
  });

  it('clears bonus state when awarding 0 points (cancellation)', () => {
    const { award, displayedPlayers } = useGamePlayers();

    award('p2', 4, true);
    expect(pendingBonuses.value['p2']).toBe(true);

    award('p2', 0);
    expect(pendingPoints.value['p2']).toBeUndefined();
    expect(pendingBonuses.value['p2']).toBeUndefined();
    expect(displayedPlayers.value['p2'].isBonus).toBe(false);
  });

  it('transfers bonus state to lastAwardedBonuses on applyPendingPoints and sets hasBonus in round results', async () => {
    const { award, applyPendingPoints, playersRoundResults } = useGamePlayers();

    award('p1', 1, false);
    award('p2', 5, true);

    await applyPendingPoints();

    expect(pendingBonuses.value).toEqual({});
    expect(lastAwardedBonuses.value['p2']).toBe(true);
    expect(lastAwardedBonuses.value['p1']).toBeUndefined();

    const p2Result = playersRoundResults.value.find(p => p.id === 'p2');
    const p1Result = playersRoundResults.value.find(p => p.id === 'p1');

    expect(p2Result?.hasBonus).toBe(true);
    expect(p1Result?.hasBonus).toBe(false);
  });

  it('recomputes rankings and rank changes from game history after reload', () => {
    const history = {
      gameId: 'TEST_GAME',
      rounds: [
        {
          roundNumber: 1,
          timestamp: '2026-12-03T15:00:00.000Z',
          expectedAnswer: 'Track 1',
          mode: 'text',
          players: {
            p1: { playerId: 'p1', playerName: 'Alice', guess: { title: 'Track 1' }, points: 2, isBonus: false, scoreAfter: 2 },
            p2: { playerId: 'p2', playerName: 'Bob', guess: null, points: 0, isBonus: false, scoreAfter: 0 }
          }
        },
        {
          roundNumber: 2,
          timestamp: '2026-12-03T15:01:00.000Z',
          expectedAnswer: 'Track 2',
          mode: 'text',
          players: {
            p1: { playerId: 'p1', playerName: 'Alice', guess: null, points: 0, isBonus: false, scoreAfter: 2 },
            p2: { playerId: 'p2', playerName: 'Bob', guess: { title: 'Track 2' }, points: 3, isBonus: true, scoreAfter: 3 }
          }
        }
      ],
      manualAdjustments: []
    };

    const currentPlayers = {
      p1: { name: 'Alice', score: 2 },
      p2: { name: 'Bob', score: 3 }
    };

    restoreLastRoundStateFromHistory(history);
    expect(lastAwardedPoints.value).toEqual({ p2: 3 });
    expect(lastAwardedBonuses.value).toEqual({ p2: true });

    const recomputed = recomputeRankingsFromHistory(currentPlayers, history);
    expect(recomputed['p2']).toEqual({ rank: 1, rankChange: 1 });
    expect(recomputed['p1']).toEqual({ rank: 2, rankChange: -1 });
  });

  it('sorts sortedPlayersList by score descending with rank and places excluded players last', () => {
    players.value = {
      p1: { name: 'Alice', score: 2 } as any,
      p2: { name: 'Bob', score: 5 } as any,
      p3: { name: 'Charlie', score: 10, excluded: true } as any,
      p4: { name: 'Diana', score: 5 } as any
    };

    const { sortedPlayersList } = useGamePlayers();
    expect(sortedPlayersList.value.map(p => ({ name: p.name, rank: p.currentRank }))).toEqual([
      { name: 'Bob', rank: 1 },
      { name: 'Diana', rank: 2 },
      { name: 'Alice', rank: 3 },
      { name: 'Charlie', rank: null }
    ]);
  });
});
