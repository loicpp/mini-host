import { ref } from 'vue';
import { Players, CurrentGameHistory } from '../../models/Game';

export function createEmptyCurrentGameHistory(gameId: string = ''): CurrentGameHistory {
  return {
    gameId,
    rounds: [],
    manualAdjustments: []
  };
}

const players = ref<Players>({});
const pressedBuzzer = ref<string | null>(null);
const pendingPoints = ref<Record<string, number>>({});
const lastAwardedPoints = ref<Record<string, number>>({});
const pendingBonuses = ref<Record<string, boolean>>({});
const lastAwardedBonuses = ref<Record<string, boolean>>({});
const autoCorrectResults = ref<Record<string, boolean>>({});
const wasAutoCorrected = ref(false);
const responseOrder = ref<string[]>([]);
const currentGameHistory = ref<CurrentGameHistory>(createEmptyCurrentGameHistory());

export function usePlayerStore() {
  return {
    players,
    pressedBuzzer,
    pendingPoints,
    lastAwardedPoints,
    pendingBonuses,
    lastAwardedBonuses,
    autoCorrectResults,
    wasAutoCorrected,
    responseOrder,
    currentGameHistory,
  };
}
