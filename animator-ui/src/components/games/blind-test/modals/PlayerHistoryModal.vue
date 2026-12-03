<template>
  <Modal v-if="isOpen && player" @close="$emit('close')" maxW="max-w-xl">
    <div id="player-history-modal" class="p-6">
      <div class="flex items-center justify-between mb-6">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 bg-blue-50 rounded-xl flex items-center justify-center shadow-sm shrink-0">
            <History class="w-5 h-5 text-blue-600" />
          </div>
          <div class="min-w-0">
            <h2 class="text-xl font-bold text-primary truncate m-0">{{ $t('control_panel.player_history_title') }} - {{ player.name || $t('control_panel.anonymous') }}</h2>
            <p class="text-xs font-bold text-[#FFBA49] m-0">{{ player.score || 0 }} {{ $t('gameroom.pts') }}</p>
          </div>
        </div>
        <button @click="$emit('close')" class="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground transition-colors shrink-0">
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="flex flex-col gap-3 max-h-[60vh] overflow-y-auto pr-2">
        <div v-if="timelineEntries.length === 0" class="text-center p-8 bg-muted/50 rounded-xl border border-dashed border-muted-foreground/30 text-muted-foreground font-medium italic">
          {{ $t('control_panel.player_history_empty') }}
        </div>

        <div
          v-for="entry in timelineEntries"
          :key="entry.key"
          class="rounded-xl border border-[rgba(0,0,0,0.08)] bg-[#f5f6fa] p-4 flex flex-col gap-2 shrink-0"
        >
          <template v-if="entry.type === 'round'">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded-md bg-white border border-gray-200 text-xs font-bold text-gray-700 shrink-0">
                  {{ $t('control_panel.round_label', { n: entry.roundNumber }) }}
                </span>
                <span class="font-bold text-sm text-primary truncate" :title="entry.expectedAnswer">
                  {{ entry.expectedAnswer || $t('control_panel.unknown_answer') }}
                </span>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                <span
                  v-if="entry.isBonus"
                  class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-700 border border-purple-200 flex items-center gap-1"
                >
                  <Sparkles class="w-3 h-3 text-purple-500" /> {{ $t('control_panel.bonus') }}
                </span>
                <Badge :color="entry.points > 0 ? 'green' : entry.points < 0 ? 'red' : 'gray'">
                  {{ formatPoints(entry.points) }}
                </Badge>
              </div>
            </div>

            <div class="flex items-center justify-between gap-3 bg-white rounded-lg px-3 py-2 border border-gray-100">
              <div class="min-w-0">
                <template v-if="entry.guessText">
                  <p class="font-semibold text-sm text-primary truncate m-0">{{ entry.guessText }}</p>
                  <p v-if="entry.guessArtist" class="text-xs text-muted-foreground truncate m-0">{{ entry.guessArtist }}</p>
                </template>
                <p v-else class="text-xs text-muted-foreground italic m-0">{{ $t('players_grid.no_answer') }}</p>
              </div>
              <span class="text-xs font-bold text-gray-500 tabular-nums shrink-0">
                {{ $t('control_panel.total_after', { score: entry.scoreAfter }) }}
              </span>
            </div>
          </template>

          <template v-else>
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2 min-w-0">
                <span class="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-xs font-bold text-amber-700 shrink-0">
                  {{ $t('control_panel.manual_adjustment') }}
                </span>
                <span class="text-xs text-muted-foreground">{{ formatClock(entry.timestamp) }}</span>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <Badge :color="entry.points > 0 ? 'green' : entry.points < 0 ? 'red' : 'gray'">
                  {{ formatPoints(entry.points) }}
                </Badge>
                <span class="text-xs font-bold text-gray-500 tabular-nums">
                  {{ $t('control_panel.total_after', { score: entry.scoreAfter }) }}
                </span>
              </div>
            </div>
          </template>
        </div>
      </div>

      <div class="flex justify-end mt-6 gap-3">
        <Btn variant="dark" size="md" @click="$emit('close')">{{ $t('control_panel.close') }}</Btn>
        <Btn
          id="player-history-adjust-btn"
          variant="primary"
          size="md"
          :disabled="status === 'finished'"
          @click="handleAdjust"
        >
          <Settings class="w-4 h-4" /> {{ $t('control_panel.adjust') }}
        </Btn>
      </div>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { History, X, Sparkles, Settings } from '@lucide/vue';
import Modal from '../../../ui/Modal.vue';
import Badge from '../../../ui/Badge.vue';
import Btn from '../../../ui/Btn.vue';
import { usePlayerStore } from '../../../../core/domain/general/stores/player';
import { useGameStore } from '../../../../core/domain/general/stores/game';
import { useUiStore } from '../../../../core/domain/general/stores/ui';

const props = defineProps<{
  isOpen: boolean;
  player: any | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'open-actions', player: any): void;
}>();

const { currentGameHistory } = usePlayerStore();
const { status } = useGameStore();
const { currentLanguage } = useUiStore();

const handleAdjust = () => {
  if (!props.player) return;
  const targetPlayer = props.player;
  emit('close');
  emit('open-actions', targetPlayer);
};

const formatPoints = (points: number) => {
  const prefix = points > 0 ? '+' : '';
  return `${prefix}${points} pts`;
};

const formatClock = (iso: string) => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const isFr = currentLanguage.value === 'fr';
  return date.toLocaleTimeString(isFr ? 'fr-FR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !isFr
  });
};

const timelineEntries = computed(() => {
  if (!props.player) return [];
  const pid = props.player.id;
  const items: any[] = [];

  for (const round of currentGameHistory.value.rounds || []) {
    const rec = round.players?.[pid];
    if (!rec) continue;
    const guessObj = typeof rec.guess === 'object' && rec.guess !== null ? rec.guess : null;
    const guessText = guessObj ? (guessObj.title || '') : (typeof rec.guess === 'string' ? rec.guess : '');
    const guessArtist = guessObj ? (guessObj.artist || '') : '';
    items.push({
      key: `round-${round.roundNumber}-${round.timestamp}`,
      type: 'round',
      timestamp: round.timestamp,
      roundNumber: round.roundNumber,
      expectedAnswer: round.expectedAnswer,
      guessText,
      guessArtist,
      points: rec.points,
      isBonus: rec.isBonus,
      scoreAfter: rec.scoreAfter
    });
  }

  for (const adj of currentGameHistory.value.manualAdjustments || []) {
    if (adj.playerId !== pid) continue;
    items.push({
      key: `manual-${adj.id}`,
      type: 'manual',
      timestamp: adj.timestamp,
      points: adj.points,
      scoreAfter: adj.scoreAfter
    });
  }

  return items.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
});
</script>
