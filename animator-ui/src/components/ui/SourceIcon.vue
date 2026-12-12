<template>
  <svg
    v-if="source === 'soundcloud'"
    viewBox="0 0 24 24"
    :class="sizeClass"
    role="img"
    aria-label="SoundCloud"
    fill="currentColor"
    class="text-[#FF5500]"
  >
    <path d="M1 14.5h1.2v3H1zM3.4 13h1.2v4.5H3.4zM5.8 11.8H7v5.7H5.8zM8.2 11H9.4v6.5H8.2zM10.6 9.5c.4-.2.8-.3 1.2-.3v8.3h-1.2zM13 9.3c2.5 0 4.2 1.6 4.4 3.5.3-.1.5-.1.8-.1 1.5 0 2.8 1.200 2.800 2.700 0 1.400-1.200 2.600-2.600 2.600H13z" />
  </svg>
  <FolderMusic v-else :class="[sizeClass, 'text-amber-500']" aria-label="Local" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { FolderOpen as FolderMusic } from '@lucide/vue';

const props = withDefaults(defineProps<{ source?: string; size?: 'sm' | 'md' }>(), { source: 'local', size: 'md' });

const sizeClass = computed(() => (props.size === 'sm' ? 'w-4 h-4' : 'w-6 h-6') + ' shrink-0');
</script>
