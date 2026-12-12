<template>
  <div class="flex flex-col w-full select-none">
    <div
      v-if="label"
      data-testid="audio-seekbar-label"
      class="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-0.5"
    >
      <Music class="w-3 h-3 text-[#FFBA49] shrink-0" />
      <span>{{ label }}</span>
    </div>
    <div
      :class="[
        'flex items-center w-full',
        compact ? 'gap-2 py-1' : 'gap-2.5 py-1',
        disabled ? 'opacity-50 pointer-events-none' : ''
      ]"
    >
    <!-- Icon-only transport buttons (with explanatory tooltips) -->
    <div class="flex items-center gap-1 shrink-0">
      <button
        v-if="showRestart"
        type="button"
        data-testid="audio-restart-btn"
        :disabled="disabled"
        :title="restartTooltip"
        :aria-label="restartTooltip"
        @click.stop="handleRestart"
        :class="[
          'flex items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 active:scale-95 transition-all cursor-pointer shadow-2xs',
          compact ? 'w-7 h-7' : 'w-8 h-8'
        ]"
      >
        <SkipBack :class="compact ? 'w-3.5 h-3.5' : 'w-4 h-4'" />
      </button>

      <button
        type="button"
        data-testid="audio-rewind-5s-btn"
        :disabled="disabled"
        :title="$t('audio_player.rewind_5s_tooltip')"
        :aria-label="$t('audio_player.rewind_5s_tooltip')"
        @click.stop="handleStep(-5, $event)"
        :class="[
          'flex items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 active:scale-95 transition-all cursor-pointer shadow-2xs',
          compact ? 'w-7 h-7' : 'w-8 h-8'
        ]"
      >
        <Rewind :class="compact ? 'w-3.5 h-3.5' : 'w-4 h-4'" />
      </button>

      <button
        v-if="showPlayPause"
        type="button"
        data-testid="audio-play-pause-btn"
        :disabled="disabled"
        :title="isPlaying ? $t('audio_player.pause_tooltip') : $t('audio_player.resume_tooltip')"
        :aria-label="isPlaying ? $t('audio_player.pause_tooltip') : $t('audio_player.resume_tooltip')"
        @click.stop="handleTogglePlay"
        :class="[
          'flex items-center justify-center rounded-lg border active:scale-95 transition-all cursor-pointer shadow-2xs',
          isPlaying
            ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-[#FFBA49] hover:text-[#3F4739] hover:border-[#FFBA49]'
            : 'border-slate-200/80 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200',
          compact ? 'w-7 h-7' : 'w-8 h-8'
        ]"
      >
        <Pause v-if="isPlaying" :class="[compact ? 'w-3.5 h-3.5' : 'w-4 h-4', 'fill-current']" />
        <Play v-else :class="[compact ? 'w-3.5 h-3.5' : 'w-4 h-4', 'fill-current']" />
      </button>

      <button
        type="button"
        data-testid="audio-forward-5s-btn"
        :disabled="disabled"
        :title="$t('audio_player.forward_5s_tooltip')"
        :aria-label="$t('audio_player.forward_5s_tooltip')"
        @click.stop="handleStep(5, $event)"
        :class="[
          'flex items-center justify-center rounded-lg border border-slate-200/80 bg-white text-slate-600 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200 active:scale-95 transition-all cursor-pointer shadow-2xs',
          compact ? 'w-7 h-7' : 'w-8 h-8'
        ]"
      >
        <FastForward :class="compact ? 'w-3.5 h-3.5' : 'w-4 h-4'" />
      </button>
    </div>

    <!-- Current position -->
    <span
      data-testid="audio-current-time"
      :class="[
        'font-mono font-bold text-slate-600 tabular-nums shrink-0 text-right',
        compact ? 'text-[11px] min-w-[34px]' : 'text-xs min-w-[38px]'
      ]"
    >
      {{ formatTimecode(displayedTimeSec) }}
    </span>

    <!-- Interactive seek slider -->
    <div
      class="relative flex-1 h-5 flex items-center group/seek"
      :title="$t('audio_player.seek_tooltip')"
    >
      <div class="relative w-full h-1.5 bg-slate-200/90 rounded-full overflow-visible">
        <div
          class="absolute left-0 top-0 h-full rounded-full bg-[#FFBA49]"
          :style="{ width: `${progressPercent}%` }"
        ></div>
        <div
          v-if="startMarkerPercent !== null"
          data-testid="audio-start-marker"
          class="absolute -top-0.5 w-1 h-2.5 rounded-full bg-blue-500 z-10 pointer-events-none"
          :style="{ left: `${startMarkerPercent}%` }"
        ></div>
      </div>

      <input
        ref="rangeInputRef"
        data-testid="audio-seek-slider"
        type="range"
        min="0"
        :max="effectiveDuration"
        step="0.5"
        :disabled="disabled || durationSec <= 0"
        :value="displayedTimeSec"
        :aria-label="$t('audio_player.seek_tooltip')"
        @mousedown="onDragStart"
        @touchstart.passive="onDragStart"
        @input="onRangeInput"
        @change="onRangeCommit"
        class="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-20"
      />

      <div
        v-if="durationSec > 0"
        class="absolute w-3.5 h-3.5 rounded-full bg-[#FFBA49] border-2 border-white shadow-sm pointer-events-none transition-transform duration-100 group-hover/seek:scale-115 z-10"
        :style="{ left: `calc(${progressPercent}% - 7px)` }"
      ></div>
    </div>

    <!-- Total track duration -->
    <span
      data-testid="audio-total-duration"
      :class="[
        'font-mono font-semibold text-slate-400 tabular-nums shrink-0',
        compact ? 'text-[11px] min-w-[34px]' : 'text-xs min-w-[38px]'
      ]"
    >
      {{ durationSec > 0 ? formatTimecode(durationSec) : '--:--' }}
    </span>

      <!-- Optional extra icon-only action buttons (e.g. capture/reset timecode in playlist editor) -->
      <div v-if="$slots.actions" class="flex items-center gap-1 shrink-0">
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { SkipBack, Rewind, FastForward, Music, Play, Pause } from '@lucide/vue';
import { useI18n } from 'vue-i18n';
import { formatTimecode } from '../../core/domain/music/timecodeUtils';

const props = withDefaults(
  defineProps<{
    currentTimeSec: number;
    durationSec: number;
    startTimeSec?: number;
    label?: string;
    showRestart?: boolean;
    showPlayPause?: boolean;
    isPlaying?: boolean;
    disabled?: boolean;
    compact?: boolean;
  }>(),
  {
    startTimeSec: undefined,
    label: undefined,
    showRestart: true,
    showPlayPause: false,
    isPlaying: false,
    disabled: false,
    compact: false
  }
);

const emit = defineEmits<{
  (e: 'seek', seconds: number): void;
  (e: 'toggle-play'): void;
}>();

const { t } = useI18n();

const rangeInputRef = ref<HTMLInputElement | null>(null);
const isDragging = ref(false);
const dragTimeSec = ref(0);

const effectiveDuration = computed(() => {
  if (!props.durationSec || !Number.isFinite(props.durationSec) || props.durationSec <= 0) {
    return 1;
  }
  return Math.max(1, props.durationSec);
});

const displayedTimeSec = computed(() => {
  if (isDragging.value) {
    return Math.min(effectiveDuration.value, Math.max(0, dragTimeSec.value));
  }
  const cur = Number.isFinite(props.currentTimeSec) ? props.currentTimeSec : 0;
  if (props.durationSec > 0) {
    return Math.min(effectiveDuration.value, Math.max(0, cur));
  }
  return Math.max(0, cur);
});

const progressPercent = computed(() => {
  if (!props.durationSec || props.durationSec <= 0) return 0;
  return Math.min(100, Math.max(0, (displayedTimeSec.value / effectiveDuration.value) * 100));
});

const startMarkerPercent = computed(() => {
  if (
    !props.startTimeSec ||
    props.startTimeSec <= 0 ||
    !props.durationSec ||
    props.durationSec <= 0 ||
    props.startTimeSec >= props.durationSec
  ) {
    return null;
  }
  return Math.min(100, Math.max(0, (props.startTimeSec / effectiveDuration.value) * 100));
});

const restartTooltip = computed(() => {
  if (props.startTimeSec && props.startTimeSec > 0) {
    return t('audio_player.restart_from_timecode_tooltip', { time: formatTimecode(props.startTimeSec) });
  }
  return t('audio_player.restart_from_beginning_tooltip');
});

const handleRestart = (e: MouseEvent) => {
  (e.currentTarget as HTMLElement | null)?.blur?.();
  if (props.disabled) return;
  const target =
    props.startTimeSec &&
    props.startTimeSec > 0 &&
    (!props.durationSec || props.startTimeSec < props.durationSec)
      ? props.startTimeSec
      : 0;
  emit('seek', target);
};

const handleTogglePlay = (e: MouseEvent) => {
  (e.currentTarget as HTMLElement | null)?.blur?.();
  if (props.disabled) return;
  emit('toggle-play');
};

const handleStep = (deltaSec: number, e: MouseEvent) => {
  (e.currentTarget as HTMLElement | null)?.blur?.();
  if (props.disabled) return;
  const current = Number.isFinite(props.currentTimeSec) ? props.currentTimeSec : 0;
  const maxSec = props.durationSec > 0 ? props.durationSec : Number.MAX_SAFE_INTEGER;
  const next = Math.max(0, Math.min(maxSec, current + deltaSec));
  emit('seek', Math.round(next * 10) / 10);
};

const onDragStart = () => {
  if (props.disabled || props.durationSec <= 0) return;
  isDragging.value = true;
  dragTimeSec.value = displayedTimeSec.value;
};

const onRangeInput = (e: Event) => {
  if (props.disabled || props.durationSec <= 0) return;
  const val = Number((e.target as HTMLInputElement).value);
  isDragging.value = true;
  dragTimeSec.value = val;
};

const onRangeCommit = (e: Event) => {
  const target = e.target as HTMLInputElement;
  const val = Number(target.value);
  isDragging.value = false;
  if (!props.disabled && props.durationSec > 0) {
    emit('seek', val);
  }
  target.blur();
};
</script>
