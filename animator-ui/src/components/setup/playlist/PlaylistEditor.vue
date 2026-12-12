<template>
  <div class="flex flex-col">
    <div class="flex justify-between items-center mb-6 pb-4 border-b border-[rgba(0,0,0,0.05)]">
      <BackButton @click="$emit('back')" id="btn-playlist-back">
        {{ $t('playlists.back') }}
      </BackButton>
      <div class="flex items-center gap-3">
        <button
          type="button"
          data-testid="playlist-problems-btn"
          :disabled="!problems.length"
          :title="problems.length ? $t('playlists.problems_tooltip') : $t('playlists.problems_none_tooltip')"
          :aria-label="problems.length ? $t('playlists.problems_tooltip') : $t('playlists.problems_none_tooltip')"
          :class="[
            'flex items-center justify-center rounded-full p-1 transition-colors',
            problems.length ? 'text-amber-500 hover:bg-amber-50 hover:text-amber-600 cursor-pointer' : 'text-slate-300 cursor-not-allowed'
          ]"
          @click="problems.length && (showProblems = true)"
        >
          <AlertTriangle :class="['w-6 h-6', problems.length ? 'fill-amber-50' : '']" />
        </button>
        <div v-if="isEditingName" class="flex items-center gap-2">
          <span class="text-[#FFBA49] font-bold text-xl">{{ $t('playlists.editing') }}</span>
          <TextInput 
            ref="nameInput"
            v-model="editingName" 
            @keydown.enter="saveName" 
            @keydown.esc="isEditingName = false" 
            inputClass="bg-white border border-slate-200 text-xl shadow-sm px-3 py-1 rounded-lg font-bold text-primary"
            focusClass="focus:border-[#FFBA49] focus:ring-1 focus:ring-[#FFBA49]"
            wrapperClass="w-fit min-w-[250px]"
            clearable
            :maxLength="50"
          />
          <Btn size="sm" variant="primary" @click="saveName">{{ $t('playlists.ok') }}</Btn>
          <Btn size="sm" variant="soft" @click="isEditingName = false">{{ $t('playlists.cancel') }}</Btn>
        </div>
        <h3 v-else class="text-xl font-bold text-primary m-0 flex items-center gap-2 group cursor-pointer" @click="startEditName">
          <span class="text-[#FFBA49]">{{ $t('playlists.editing') }}</span> 
          <span>{{ playlist.name }}</span>
          <Edit3 class="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
          <Badge color="gray" class="ml-2">{{ playlist.tracks.length }} {{ $t('playlists.tracks') }}</Badge>
        </h3>
      </div>
    </div>

    <PlaylistProblemsModal
      v-if="showProblems && problems.length"
      :problems="problems"
      :tracks="playlist.tracks"
      @close="showProblems = false"
    />

    <div id="track-sources-bar" class="flex flex-wrap items-center gap-3 mb-6">
      <span class="text-sm font-bold text-muted-foreground">{{ $t('playlists.add_track_from') }}</span>
      <button
        v-for="src in TRACK_SOURCES"
        :key="src.id"
        type="button"
        :id="`btn-add-source-${src.id}`"
        :data-testid="`add-source-${src.id}`"
        class="flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[rgba(0,0,0,0.1)] shadow-sm hover:bg-muted hover:shadow-md transition-all font-semibold text-sm text-primary cursor-pointer"
        :title="$t(src.addTitleKey)"
        @click="openAddModal(src.id)"
      >
        <component :is="src.icon" :source="src.id" size="sm" />
        {{ $t(src.labelKey) }}
      </button>
    </div>

    <Modal v-if="addSource" @close="closeAddModal" maxW="max-w-2xl" overflowClass="overflow-visible">
      <div class="p-6">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-xl font-bold text-primary flex items-center gap-2 m-0">
            <SourceIcon :source="addSource" />
            {{ $t(TRACK_SOURCES.find(s => s.id === addSource)!.labelKey) }}
          </h2>
          <button type="button" @click="closeAddModal" class="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground transition-colors cursor-pointer">
            <X class="w-5 h-5" />
          </button>
        </div>
        <TrackAdder
          :source="addSource"
          :newTrack="newTrack"
          :autofocusSearch="true"
          @update:newTrack="$emit('update:newTrack', $event)"
          :duplicateWarning="duplicateWarning"
          @reset-duplicate-warning="$emit('reset-duplicate-warning')"
          @clear="$emit('clear-selected-track')"
          @add-sc-track="$emit('add-track')"
          @add-local-file="$emit('add-local-file')"
          @add-local-folder="$emit('add-local-folder')"
          @confirm-local="$emit('confirm-local')"
        />
      </div>
    </Modal>

    <TrackList 
      :tracks="playlist.tracks"
      :testingTrackUrl="testingTrackUrl"
      :testDuration="testDuration"
      :testCurrentTimeSec="testCurrentTimeSec"
      :testTotalDurationSec="testTotalDurationSec"
      :isTestPlaying="isTestPlaying"
      @update:testDuration="$emit('update:testDuration', $event)"
      @test="$emit('test', $event)"
      @seek-test="$emit('seek-test', $event)"
      @toggle-pause-test="$emit('toggle-pause-test')"
      @remove="$emit('remove', $event)"
      @update-track="(index, track) => $emit('update-track', index, track)"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, nextTick, computed, watch } from 'vue';
import { Edit3, AlertTriangle, X } from '@lucide/vue';
import Modal from '../../ui/Modal.vue';
import SourceIcon from '../../ui/SourceIcon.vue';
import { TRACK_SOURCES, type TrackSourceId } from '../../../core/domain/setup/playlists/trackSources';
import Btn from '../../ui/Btn.vue';
import BackButton from '../../ui/BackButton.vue';
import Badge from '../../ui/Badge.vue';
import TextInput from '../../ui/TextInput.vue';
import TrackAdder from './TrackAdder.vue';
import TrackList from './TrackList.vue';
import PlaylistProblemsModal from './PlaylistProblemsModal.vue';
import { detectPlaylistProblems } from '../../../core/domain/setup/playlists/playlistProblems';
import { Playlist, Track } from '../../../core/domain/setup/types/playlist';

const props = defineProps<{
  playlist: Playlist;
  newTrack: Track;
  duplicateWarning: string | null;
  testingTrackUrl: string | null;
  testDuration: number;
  testCurrentTimeSec?: number;
  testTotalDurationSec?: number;
  isTestPlaying?: boolean;
}>();



const emit = defineEmits<{
  (e: 'back'): void;
  (e: 'update-playlist-name', name: string): void;
  (e: 'update:newTrack', track: Track): void;
  (e: 'reset-duplicate-warning'): void;
  (e: 'clear-selected-track'): void;
  (e: 'add-track'): void;
  (e: 'add-local-file'): void;
  (e: 'add-local-folder'): void;
  (e: 'confirm-local'): void;
  (e: 'update:testDuration', val: number): void;
  (e: 'test', url: string): void;
  (e: 'seek-test', seconds: number): void;
  (e: 'toggle-pause-test'): void;
  (e: 'remove', index: number): void;
  (e: 'update-track', index: number, track: Track): void;
}>();

const addSource = ref<TrackSourceId | null>(null);

const openAddModal = (source: TrackSourceId) => {
  emit('clear-selected-track');
  addSource.value = source;
};

const closeAddModal = () => {
  addSource.value = null;
  emit('clear-selected-track');
};

// Close the modal as soon as one or more tracks were added to the playlist
watch(() => props.playlist.tracks.length, (len, oldLen) => {
  if (addSource.value && len > oldLen) addSource.value = null;
});

const showProblems = ref(false);
const problems = computed(() => detectPlaylistProblems(props.playlist.tracks));



const isEditingName = ref(false);
const editingName = ref('');
const nameInput = ref<any>(null);

const startEditName = async () => {
  editingName.value = props.playlist.name;
  isEditingName.value = true;
  await nextTick();
  nameInput.value?.focus();
};

const saveName = () => {
  const newName = editingName.value.trim().substring(0, 50);
  if (newName) {
    emit('update-playlist-name', newName);
  }
  isEditingName.value = false;
};
</script>
