<template>
  <div>
    <div v-if="tracks.length === 0" class="text-center p-8 bg-muted/50 rounded-2xl border border-dashed border-muted-foreground/30 text-muted-foreground font-medium italic">
      {{ $t('playlists.playlist_empty') }}
    </div>
    
    <div v-else>
      <div class="flex justify-end items-center mb-4 gap-3 bg-muted/30 p-3 rounded-xl border border-[rgba(0,0,0,0.03)]">
        <label class="text-muted-foreground font-bold text-sm flex items-center gap-2"><PlayCircle class="w-4 h-4" /> {{ $t('playlists.test_duration') }}</label>
        <div class="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-[rgba(0,0,0,0.08)] shadow-sm">
          <input type="number" :value="testDuration" @input="$emit('update:testDuration', Number(($event.target as HTMLInputElement).value))" @blur="$emit('update:testDuration', Math.min(Math.max(Number(($event.target as HTMLInputElement).value) || 1, 1), 100))" min="1" max="100" step="1" class="w-12 text-center border-none outline-none font-bold text-primary" />
          <span class="text-xs text-muted-foreground font-bold uppercase tracking-wider">{{ $t('playlists.sec') }}</span>
        </div>
      </div>
      
      <TransitionGroup name="list" tag="div" id="tracks-list" class="flex flex-col gap-3 relative">
        <div
          v-for="(track, index) in tracks"
          :key="track.url"
          :class="[
            'flex flex-col p-4 bg-white border border-[rgba(0,0,0,0.08)] rounded-2xl shadow-sm hover:shadow-md transition-all duration-300',
            (openMismatchUrl === track.url || editingTrackIndex === index) ? 'z-30 relative' : 'relative'
          ]"
        >
          <div class="flex items-center justify-between w-full">
            <div class="flex items-center shrink-0 pr-3" :title="$t(sourceLabelKey(track))" data-testid="track-source-icon">
              <SourceIcon :source="resolveTrackSource(track)" />
            </div>
            <div class="flex flex-col min-w-0 pr-4 flex-1">
              <div v-if="editingTrackIndex === index" class="flex items-center gap-2 w-full bg-slate-50 h-[60px] px-2 rounded-xl border border-slate-200 relative">
                <div class="relative z-50 flex-1 min-w-0">
                  <TextInput 
                    ref="editTrackInput"
                    v-model="searchQuery" 
                    @input="onSearchInput"
                    @focus="onSearchInput"
                    @keydown.enter="saveEditTrack"
                    @keydown.esc="cancelEditTrack"
                    @blur="handleSearchBlur"
                    :placeholder="$t('playlists.search_itunes_placeholder')" 
                    inputClass="bg-white border border-slate-200 text-sm shadow-sm px-3 py-1.5 rounded-lg font-bold text-primary"
                    focusClass="focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
                    clearable
                  />
                  <div v-if="isSearching" class="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-blue-200 border-t-blue-500 rounded-full animate-spin"></div>
                  
                  <ul v-if="suggestions.length > 0" class="absolute bottom-full left-0 right-0 mb-1 bg-white border border-[rgba(0,0,0,0.08)] rounded-xl shadow-xl overflow-hidden max-h-[200px] overflow-y-auto z-50 flex flex-col-reverse">
                      <li 
                        v-for="(item, sIdx) in suggestions" 
                        :key="sIdx"
                        @mousedown.prevent="selectSuggestion(item)"
                        class="flex items-center gap-3 p-2 hover:bg-muted cursor-pointer border-b border-muted transition-colors last:border-b-0"
                        :title="item.title + ' - ' + item.artist"
                      >
                        <img v-if="item.coverUrl" :src="item.coverUrl" alt="cover" class="w-8 h-8 rounded-md object-cover flex-shrink-0 bg-muted" />
                        <div class="flex flex-col min-w-0">
                          <span class="font-bold text-primary truncate text-sm">{{ item.title }}</span>
                          <span class="text-xs text-muted-foreground truncate">{{ item.artist }}<template v-if="item.year"> - {{ item.year }}</template></span>
                        </div>
                      </li>
                  </ul>
                </div>

                <input
                  type="number"
                  v-model="editingYear"
                  min="1900"
                  max="2100"
                  step="1"
                  @keydown.enter="saveEditTrack"
                  @keydown.esc="cancelEditTrack"
                  :placeholder="$t('playlists.year_placeholder')"
                  class="w-20 bg-white border border-slate-200 text-sm shadow-sm px-2 py-1.5 rounded-lg font-bold text-primary text-center outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400 shrink-0"
                />

                <div
                  class="relative flex items-center shrink-0"
                  :title="$t('playlists.start_time_tooltip')"
                >
                  <Timer class="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
                  <input
                    type="text"
                    data-testid="edit-track-start-time"
                    v-model="editingStartTime"
                    @keydown.enter="saveEditTrack"
                    @keydown.esc="cancelEditTrack"
                    :placeholder="$t('playlists.start_time_placeholder')"
                    class="w-20 bg-white border border-slate-200 text-sm shadow-sm pl-6 pr-2 py-1.5 rounded-lg font-mono font-bold text-primary text-center outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400"
                  />
                </div>
                
                <div class="flex items-center gap-1.5 shrink-0">
                  <Btn size="sm" variant="primary" @click="saveEditTrack">{{ $t('playlists.ok') }}</Btn>
                  <Btn size="sm" variant="soft" @click="cancelEditTrack">{{ $t('playlists.cancel') }}</Btn>
                </div>
              </div>
              <div v-else class="flex flex-col justify-center w-full group min-w-0 h-[60px]">
                <div 
                  @click="startEditTrack(index, track)" 
                  class="flex flex-col w-fit max-w-full cursor-pointer"
                  :title="$t('playlists.edit_info')"
                >
                  <div class="flex items-center gap-1.5 min-w-0 w-full">
                    <span class="font-bold text-primary truncate text-base">{{ track.title }}</span>
                    <span
                      v-if="track.isSnippet"
                      data-testid="track-snippet-badge"
                      class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-700 border border-orange-200 text-[10px] font-bold shrink-0"
                      :title="$t('playlists.snippet_tooltip')"
                    >30s</span>
                    <ItunesMismatchPopover
                      v-if="track.itunesSuggestion && track.itunesSuggestion.mismatches?.length"
                      :track="track"
                      :isOpen="openMismatchUrl === track.url"
                      @toggle="toggleMismatchMenu(track.url)"
                      @apply="(fields, values) => applyMismatch(index, track, fields, values)"
                      @resolve="resolveMismatch(index, track)"
                    />
                    <span v-else-if="track.isCertified" :title="$t('playlists.certified')" class="flex shrink-0">
                      <BadgeCheck class="w-4.5 h-4.5 text-blue-500 fill-blue-50" />
                    </span>
                    <Edit3 class="w-3.5 h-3.5 text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"/>
                  </div>
                  <div class="flex items-center gap-2 min-w-0 w-full">
                    <span class="text-sm text-muted-foreground truncate font-medium">{{ track.artist }}<template v-if="track.year"> - {{ track.year }}</template></span>
                    <span
                      v-if="track.startTime && track.startTime > 0"
                      data-testid="track-start-time-badge"
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/80 text-[11px] font-mono font-bold shrink-0"
                      :title="$t('playlists.starts_at_tooltip', { time: formatTimecode(track.startTime) })"
                    >
                      <Timer class="w-3 h-3" />
                      {{ formatTimecode(track.startTime) }}
                    </span>
                  </div>
                </div>
                <p class="text-[10px] text-muted-foreground/50 m-0 truncate w-full mt-0.5" :title="track.url" dir="rtl" style="text-align: left;">{{ track.url }}</p>
              </div>
            </div>
            <div class="flex gap-2 shrink-0">
              <Btn v-if="testingTrackUrl !== track.url" data-testid="test-track-btn" variant="ghost-yellow" size="sm" className="w-[116px] whitespace-nowrap" @click="$emit('test', track.url)">
                <Play class="w-4 h-4 shrink-0" /> {{ $t('playlists.test') }}
              </Btn>
              <Btn v-else-if="isTestPlaying" data-testid="pause-test-btn" variant="dark" size="sm" className="w-[116px] whitespace-nowrap bg-[#FFBA49] hover:bg-[#f0aa30] text-[#3F4739] border-none" @click="$emit('toggle-pause-test')">
                <Pause class="w-4 h-4 shrink-0 fill-current" /> {{ $t('playlists.pause') }}
              </Btn>
              <Btn v-else data-testid="resume-test-btn" variant="soft" size="sm" className="w-[116px] whitespace-nowrap bg-amber-100 hover:bg-[#FFBA49] text-[#3F4739] border border-amber-300/80" @click="$emit('toggle-pause-test')">
                <Play class="w-4 h-4 shrink-0 fill-current" /> {{ $t('playlists.resume') }}
              </Btn>
              <button class="w-9 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-red-50 hover:text-red-600 transition-colors" @click="$emit('remove', index)" :title="$t('playlists.remove')">
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- Interactive test seek bar & icon-only start-time capture controls -->
          <div
            v-if="testingTrackUrl === track.url"
            data-testid="track-test-player"
            class="mt-3 pt-2.5 border-t border-slate-100 w-full animate-in fade-in duration-200"
          >
            <AudioSeekBar
              compact
              :currentTimeSec="testCurrentTimeSec"
              :durationSec="testTotalDurationSec"
              :startTimeSec="track.startTime"
              @seek="$emit('seek-test', $event)"
            >
              <template #actions>
                <button
                  type="button"
                  data-testid="capture-start-time-btn"
                  :title="$t('playlists.set_start_here_tooltip', { time: formatTimecode(testCurrentTimeSec) })"
                  :aria-label="$t('playlists.set_start_here_tooltip', { time: formatTimecode(testCurrentTimeSec) })"
                  @click.stop="captureCurrentStartTime(index, track)"
                  class="w-7 h-7 flex items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-[#FFBA49] hover:text-[#3F4739] hover:border-[#FFBA49] active:scale-95 transition-all cursor-pointer shadow-2xs"
                >
                  <Flag class="w-3.5 h-3.5" />
                </button>
                <button
                  v-if="track.startTime && track.startTime > 0"
                  type="button"
                  data-testid="reset-start-time-btn"
                  :title="$t('playlists.reset_start_time_tooltip')"
                  :aria-label="$t('playlists.reset_start_time_tooltip')"
                  @click.stop="resetTrackStartTime(index, track)"
                  class="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 active:scale-95 transition-all cursor-pointer shadow-2xs"
                >
                  <TimerReset class="w-3.5 h-3.5" />
                </button>
              </template>
            </AudioSeekBar>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, nextTick, onMounted, onUnmounted } from 'vue';
import { PlayCircle, BadgeCheck, Edit3, Play, Pause, Trash2, Timer, Flag, TimerReset } from '@lucide/vue';
import Btn from '../../ui/Btn.vue';
import SourceIcon from '../../ui/SourceIcon.vue';
import { TRACK_SOURCES, resolveTrackSource } from '../../../core/domain/setup/playlists/trackSources';
import TextInput from '../../ui/TextInput.vue';
import AudioSeekBar from '../../ui/AudioSeekBar.vue';
import ItunesMismatchPopover from './ItunesMismatchPopover.vue';
import { Track } from '../../../core/domain/setup/types/playlist';
import { useTrackSearch } from '../../../core/domain/setup/playlists/useTrackSearch';
import type { ItunesValues } from '../../../core/domain/setup/playlists/useTrackCertifier';
import type { TrackMismatchField } from '../../../core/domain/setup/types/playlist';
import { applyItunesSuggestionToTrack, clearItunesMismatch } from '../../../core/domain/setup/playlists/useTrackCertifier';
import { formatTimecode, parseTimecodeInput } from '../../../core/domain/music/timecodeUtils';

const sourceLabelKey = (track: Track) =>
  TRACK_SOURCES.find(s => s.id === resolveTrackSource(track))?.labelKey ?? 'playlists.source_local';

const props = withDefaults(
  defineProps<{
    tracks: Track[];
    testingTrackUrl: string | null;
    testDuration: number;
    testCurrentTimeSec?: number;
    testTotalDurationSec?: number;
    isTestPlaying?: boolean;
  }>(),
  {
    testCurrentTimeSec: 0,
    testTotalDurationSec: 0,
    isTestPlaying: false
  }
);

const emit = defineEmits<{
  (e: 'update:testDuration', val: number): void;
  (e: 'test', url: string): void;
  (e: 'seek-test', seconds: number): void;
  (e: 'toggle-pause-test'): void;
  (e: 'remove', index: number): void;
  (e: 'update-track', index: number, track: Track): void;
}>();

const { searchQuery, suggestions, isSearching, handleSearch, handleSearchBlur, clearSearch } = useTrackSearch();

const editingTrackIndex = ref<number | null>(null);
const editingTrackData = ref<{title: string, artist: string, year?: number, isCertified?: boolean}>({ title: '', artist: '', isCertified: false });
const editingYear = ref<string>('');
const editingStartTime = ref<string>('');
const initialEditQuery = ref<string>('');
const editTrackInput = ref<any>(null);
const openMismatchUrl = ref<string | null>(null);

const toggleMismatchMenu = (url: string) => {
  openMismatchUrl.value = openMismatchUrl.value === url ? null : url;
};

const closeMismatchMenu = () => {
  openMismatchUrl.value = null;
};

onMounted(() => {
  document.addEventListener('click', closeMismatchMenu);
});

onUnmounted(() => {
  document.removeEventListener('click', closeMismatchMenu);
});

const applyMismatch = (index: number, track: Track, fields: TrackMismatchField[], values: ItunesValues) => {
  emit('update-track', index, applyItunesSuggestionToTrack(track, fields, values));
  openMismatchUrl.value = null;
};

const resolveMismatch = (index: number, track: Track) => {
  emit('update-track', index, clearItunesMismatch(track));
  openMismatchUrl.value = null;
};

const captureCurrentStartTime = (index: number, track: Track) => {
  const captured = Math.floor(props.testCurrentTimeSec || 0);
  const updated: Track = { ...track };
  if (captured > 0) {
    updated.startTime = captured;
  } else {
    delete updated.startTime;
  }
  emit('update-track', index, updated);
};

const resetTrackStartTime = (index: number, track: Track) => {
  const updated: Track = { ...track };
  delete updated.startTime;
  emit('update-track', index, updated);
};

const parseYearInput = (raw: string): number | undefined => {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return undefined;
  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed < 1000 || parsed > 9999) return undefined;
  return parsed;
};

const startEditTrack = async (index: number, track: Track) => {
  openMismatchUrl.value = null;
  editingTrackIndex.value = index;
  editingTrackData.value = { title: track.title, artist: track.artist, year: track.year, isCertified: track.isCertified };
  editingYear.value = track.year ? String(track.year) : '';
  editingStartTime.value = track.startTime && track.startTime > 0 ? formatTimecode(track.startTime) : '';
  const initialQuery = `${track.title} - ${track.artist}`;
  initialEditQuery.value = initialQuery;
  searchQuery.value = initialQuery;
  suggestions.value = [];
  handleSearch('local');
  await nextTick();
  if (Array.isArray(editTrackInput.value)) {
    editTrackInput.value[0]?.focus();
  } else {
    editTrackInput.value?.focus();
  }
};

const onSearchInput = () => {
  handleSearch('local'); // iTunes search
};

const selectSuggestion = (item: {title: string, artist: string, year?: number}) => {
  editingTrackData.value.title = item.title;
  editingTrackData.value.artist = item.artist;
  editingTrackData.value.year = item.year;
  editingTrackData.value.isCertified = true;
  
  // Directly emit the update here to avoid applyCustomEditSearch overwriting it
  if (editingTrackIndex.value !== null) {
    const originalTrack = { ...props.tracks[editingTrackIndex.value] };
    delete originalTrack.itunesSuggestion;
    const parsedStart = parseTimecodeInput(editingStartTime.value);
    if (parsedStart) {
      originalTrack.startTime = parsedStart;
    } else {
      delete originalTrack.startTime;
    }
    emit('update-track', editingTrackIndex.value, {
      ...originalTrack,
      title: editingTrackData.value.title,
      artist: editingTrackData.value.artist,
      year: editingTrackData.value.year,
      isCertified: editingTrackData.value.isCertified
    });
    editingTrackIndex.value = null;
  }
  clearSearch();
};

const applyCustomEditSearch = () => {
  if (!searchQuery.value.trim()) return;
  const customText = searchQuery.value.trim();
  let title = customText;
  let artist = '';
  if (customText.includes('-')) {
    const parts = customText.split('-');
    title = parts[0].trim();
    artist = parts.slice(1).join('-').trim();
  }
  
  editingTrackData.value.title = title;
  editingTrackData.value.artist = artist;
  editingTrackData.value.isCertified = false;
};

const saveEditTrack = () => {
  if (searchQuery.value.trim() && searchQuery.value.trim() !== initialEditQuery.value.trim()) {
    applyCustomEditSearch();
  }
  
  if (editingTrackIndex.value !== null) {
    const originalTrack = { ...props.tracks[editingTrackIndex.value] };
    delete originalTrack.itunesSuggestion;
    const parsedStart = parseTimecodeInput(editingStartTime.value);
    if (parsedStart) {
      originalTrack.startTime = parsedStart;
    } else {
      delete originalTrack.startTime;
    }
    emit('update-track', editingTrackIndex.value, {
      ...originalTrack,
      title: editingTrackData.value.title,
      artist: editingTrackData.value.artist,
      year: parseYearInput(editingYear.value),
      isCertified: editingTrackData.value.isCertified
    });
    editingTrackIndex.value = null;
  }
  clearSearch();
};

const cancelEditTrack = () => {
  editingTrackIndex.value = null;
  clearSearch();
};
</script>

<style scoped>
.list-move,
.list-enter-active,
.list-leave-active {
  transition: all 0.4s ease;
}
.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateY(-20px);
}
.list-leave-active {
  position: absolute;
  width: 100%;
}
</style>
