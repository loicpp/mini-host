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
      v-if="isOpen"
      @click.stop
      class="absolute top-full left-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-amber-200 p-3.5 z-50 flex flex-col gap-3 text-left"
    >
      <div class="flex items-center gap-2 text-amber-700 font-bold text-xs uppercase tracking-wider">
        <AlertTriangle class="w-4 h-4 text-amber-500 shrink-0" />
        <span>{{ $t('playlists.itunes_mismatch_title') }}</span>
      </div>

      <div v-if="loading" class="text-xs text-gray-500">{{ $t('playlists.mismatch_loading') }}</div>
      <div v-else-if="!values" class="text-xs text-gray-500">{{ $t('playlists.mismatch_not_found') }}</div>
      <div v-else-if="!liveMismatches.length" class="flex flex-col gap-2 text-xs text-gray-500">
        <span>{{ $t('playlists.mismatch_resolved') }}</span>
        <Btn size="sm" variant="soft" className="text-xs px-2.5 py-1 self-end" :title="$t('playlists.mismatch_clear_tooltip')" @click.stop="$emit('resolve')">
          {{ $t('playlists.mismatch_clear') }}
        </Btn>
      </div>

      <template v-else>
        <div class="flex flex-col gap-1.5 text-xs bg-amber-50/50 rounded-lg p-2.5 border border-amber-100">
          <div v-for="field in liveMismatches" :key="field" class="flex items-center gap-2">
            <div class="flex flex-col flex-1 min-w-0">
              <span class="font-bold text-gray-500">{{ $t(`playlists.mismatch_field_${field}`) }}</span>
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="line-through text-red-500 truncate max-w-[110px]" :title="String(current(field) ?? '')">{{ current(field) ?? '—' }}</span>
                <span class="text-gray-400">→</span>
                <span class="font-bold text-emerald-700 truncate max-w-[110px]" :title="String(suggested(field) ?? '')">{{ suggested(field) }}</span>
              </div>
            </div>
            <button
              type="button"
              :data-testid="`mismatch-check-${field}`"
              :title="selected.includes(field) ? $t('playlists.mismatch_check_tooltip_on') : $t('playlists.mismatch_check_tooltip')"
              :aria-label="selected.includes(field) ? $t('playlists.mismatch_check_tooltip_on') : $t('playlists.mismatch_check_tooltip')"
              :aria-pressed="selected.includes(field)"
              @click.stop="toggleField(field)"
              :class="[
                'flex items-center justify-center w-7 h-7 rounded-lg border transition-all cursor-pointer shrink-0',
                selected.includes(field)
                  ? 'bg-emerald-500 border-emerald-500 text-white'
                  : 'bg-white border-slate-200 text-slate-400 hover:text-emerald-600 hover:border-emerald-300'
              ]"
            >
              <Check class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2">
          <Btn size="sm" variant="soft" className="text-xs px-2.5 py-1" :title="$t('playlists.mismatch_ignore_tooltip')" @click.stop="$emit('toggle')">
            {{ $t('playlists.ignore_changes') }}
          </Btn>
          <Btn size="sm" variant="soft" className="text-xs px-2.5 py-1" :title="$t('playlists.mismatch_accept_all_tooltip')" @click.stop="acceptAll">
            {{ $t('playlists.accept_changes') }}
          </Btn>
          <Btn size="sm" variant="primary" className="text-xs px-2.5 py-1" :disabled="!selected.length" :title="$t('playlists.mismatch_save_tooltip')" @click.stop="save">
            {{ $t('playlists.mismatch_save') }}
          </Btn>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { AlertTriangle, Check } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import Btn from '../../ui/Btn.vue';
import type { Track, TrackMismatchField } from '../../../core/domain/setup/types/playlist';
import {
  computeMismatches,
  fetchItunesValues,
  type ItunesValues
} from '../../../core/domain/setup/playlists/useTrackCertifier';

const props = defineProps<{
  track: Track;
  isOpen: boolean;
  buttonId?: string;
}>();

const emit = defineEmits<{
  (e: 'toggle'): void;
  (e: 'apply', fields: TrackMismatchField[], values: ItunesValues): void;
  (e: 'resolve'): void;
}>();

const { t } = useI18n();

const loading = ref(false);
const values = ref<ItunesValues | null>(null);
const selected = ref<TrackMismatchField[]>([]);

const liveMismatches = computed<TrackMismatchField[]>(() =>
  values.value ? computeMismatches(props.track, values.value) : []
);

const current = (field: TrackMismatchField) => props.track[field];
const suggested = (field: TrackMismatchField) => values.value?.[field];

const toggleField = (field: TrackMismatchField) => {
  selected.value = selected.value.includes(field)
    ? selected.value.filter(f => f !== field)
    : [...selected.value, field];
};

const save = () => {
  if (values.value && selected.value.length) emit('apply', [...selected.value], values.value);
};
const acceptAll = () => {
  if (values.value) emit('apply', [...liveMismatches.value], values.value);
};

// Only the field names are persisted: the iTunes answer is fetched again each time the warning is opened.
watch(
  () => props.isOpen,
  async (open) => {
    if (!open) return;
    selected.value = [];
    const inMemory = props.track.itunesSuggestion;
    if (inMemory && inMemory.title !== undefined) {
      values.value = { title: inMemory.title, artist: inMemory.artist ?? '', year: inMemory.year };
      return;
    }
    loading.value = true;
    values.value = null;
    const fetched = await fetchItunesValues(props.track);
    if (props.isOpen) values.value = fetched;
    loading.value = false;
  },
  { immediate: true }
);

const tooltipText = computed(() => {
  const fields = props.track.itunesSuggestion?.mismatches ?? [];
  const details = fields.map(f => t(`playlists.mismatch_field_${f}`)).join(', ');
  return t('playlists.itunes_mismatch_tooltip', { details });
});
</script>
