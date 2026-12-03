<template>
  <div class="relative inline-flex shrink-0" @click.stop>
    <button
      :id="buttonId"
      type="button"
      @click.stop="$emit('toggle')"
      :title="tooltipText"
      class="flex items-center justify-center rounded-full p-0.5 text-amber-500 hover:bg-amber-50 hover:text-amber-600 transition-colors cursor-pointer"
    >
      <AlertTriangle class="w-4.5 h-4.5 fill-amber-50" />
    </button>

    <div
      v-if="isOpen && track.itunesSuggestion"
      @click.stop
      class="absolute top-full left-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-amber-200 p-3.5 z-50 flex flex-col gap-3 text-left"
    >
      <div class="flex items-center gap-2 text-amber-700 font-bold text-xs uppercase tracking-wider">
        <AlertTriangle class="w-4 h-4 text-amber-500 shrink-0" />
        <span>{{ $t('playlists.itunes_mismatch_title') }}</span>
      </div>

      <div class="flex flex-col gap-1.5 text-xs bg-amber-50/50 rounded-lg p-2.5 border border-amber-100">
        <div v-if="mismatches.includes('title')" class="flex flex-col">
          <span class="font-bold text-gray-500">{{ $t('playlists.mismatch_field_title') }}</span>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="line-through text-red-500 truncate max-w-[120px]" :title="track.title">{{ track.title }}</span>
            <span class="text-gray-400">→</span>
            <span class="font-bold text-emerald-700 truncate max-w-[140px]" :title="track.itunesSuggestion.title">{{ track.itunesSuggestion.title }}</span>
          </div>
        </div>

        <div v-if="mismatches.includes('artist')" class="flex flex-col">
          <span class="font-bold text-gray-500">{{ $t('playlists.mismatch_field_artist') }}</span>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="line-through text-red-500 truncate max-w-[120px]" :title="track.artist">{{ track.artist }}</span>
            <span class="text-gray-400">→</span>
            <span class="font-bold text-emerald-700 truncate max-w-[140px]" :title="track.itunesSuggestion.artist">{{ track.itunesSuggestion.artist }}</span>
          </div>
        </div>

        <div v-if="mismatches.includes('year')" class="flex flex-col">
          <span class="font-bold text-gray-500">{{ $t('playlists.mismatch_field_year') }}</span>
          <div class="flex items-center gap-1.5">
            <span class="line-through text-red-500">{{ track.year }}</span>
            <span class="text-gray-400">→</span>
            <span class="font-bold text-emerald-700">{{ track.itunesSuggestion.year }}</span>
          </div>
        </div>
      </div>

      <div class="flex items-center justify-end gap-2">
        <Btn size="sm" variant="soft" className="text-xs px-2.5 py-1" @click.stop="$emit('ignore')">
          {{ $t('playlists.ignore_changes') }}
        </Btn>
        <Btn size="sm" variant="primary" className="text-xs px-2.5 py-1" @click.stop="$emit('accept')">
          {{ $t('playlists.accept_changes') }}
        </Btn>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { AlertTriangle } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import Btn from '../../ui/Btn.vue';
import type { Track } from '../../../core/domain/setup/types/playlist';

const props = defineProps<{
  track: Track;
  isOpen: boolean;
  buttonId?: string;
}>();

defineEmits<{
  (e: 'toggle'): void;
  (e: 'accept'): void;
  (e: 'ignore'): void;
}>();

const { t } = useI18n();

const mismatches = computed(() => props.track.itunesSuggestion?.mismatches || []);

const tooltipText = computed(() => {
  const suggestion = props.track.itunesSuggestion;
  if (!suggestion) return '';
  const parts: string[] = [];
  if (suggestion.mismatches.includes('title')) {
    parts.push(`${t('playlists.mismatch_field_title')} (${suggestion.title})`);
  }
  if (suggestion.mismatches.includes('artist')) {
    parts.push(`${t('playlists.mismatch_field_artist')} (${suggestion.artist})`);
  }
  if (suggestion.mismatches.includes('year') && suggestion.year) {
    parts.push(`${t('playlists.mismatch_field_year')} (${suggestion.year})`);
  }
  return t('playlists.itunes_mismatch_tooltip', { details: parts.join(', ') });
});
</script>
