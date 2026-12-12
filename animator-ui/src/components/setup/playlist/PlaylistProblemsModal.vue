<template>
  <Modal maxW="max-w-lg" @close="$emit('close')">
    <div class="flex flex-col max-h-[80vh]">
      <div class="flex items-center gap-2 px-5 py-4 border-b border-[rgba(0,0,0,0.06)]">
        <AlertTriangle class="w-5 h-5 text-amber-500 shrink-0" />
        <h3 class="m-0 text-lg font-bold text-primary flex-1">{{ $t('playlists.problems_title') }}</h3>
        <Btn size="sm" variant="soft" @click="$emit('close')">{{ $t('playlists.problems_close') }}</Btn>
      </div>
      <div class="flex flex-col gap-2 p-4 overflow-y-auto">
        <div v-for="problem in problems" :key="problem.type" class="rounded-xl border border-amber-200 bg-amber-50/40">
          <button
            type="button"
            class="w-full flex items-center gap-2 px-3 py-2.5 text-left cursor-pointer"
            :title="$t('playlists.problems_show_tracks')"
            :aria-expanded="expanded === problem.type"
            @click="expanded = expanded === problem.type ? null : problem.type"
          >
            <span class="flex-1 text-sm font-semibold text-primary">{{ $t(`playlists.problem_${problem.type}`) }}</span>
            <Badge color="amber">{{ problem.trackIndexes.length }}</Badge>
            <ChevronDown :class="['w-4 h-4 text-slate-500 transition-transform', expanded === problem.type ? 'rotate-180' : '']" />
          </button>
          <ul v-if="expanded === problem.type" class="m-0 px-3 pb-3 pt-0 list-none flex flex-col gap-1">
            <li v-for="i in problem.trackIndexes" :key="i" class="text-xs bg-white rounded-lg border border-slate-200 px-2.5 py-1.5 truncate">
              <span class="font-bold text-primary">{{ tracks[i]?.title || '—' }}</span>
              <span class="text-muted-foreground"> — {{ tracks[i]?.artist || '—' }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </Modal>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { AlertTriangle, ChevronDown } from '@lucide/vue';
import Modal from '../../ui/Modal.vue';
import Btn from '../../ui/Btn.vue';
import Badge from '../../ui/Badge.vue';
import type { Track } from '../../../core/domain/setup/types/playlist';
import type { PlaylistProblem } from '../../../core/domain/setup/playlists/playlistProblems';

defineProps<{ problems: PlaylistProblem[]; tracks: Track[] }>();
defineEmits<{ (e: 'close'): void }>();

const expanded = ref<string | null>(null);
</script>
