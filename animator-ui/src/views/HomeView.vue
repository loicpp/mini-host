<template>
  <main class="flex-1 overflow-y-auto relative p-0 w-full h-full">
    <HomeScreen 
      :lastGameId="verifiedLastGameId || ''"
      @open-settings="router.push('/settings')"
      @open-setup="router.push('/setup')"
      @open-history="router.push('/history')"
      @create-game="router.push('/game/selector')"
      @resume-game="handleResumeGame"
      @run-diagnostics="router.push('/diagnostics')"
      @logout="handleLogout"
    />
  </main>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import HomeScreen from '../components/general/HomeScreen.vue';
import { useGameStore } from '../core/domain/general/stores/game';
import { useAuth } from '../core/domain/general/useAuth';
import { useGameSession } from '../core/domain/games/useGameSession';
import { animatorService } from '../services/animatorService';
import { localBackendService } from '../services/localBackendService';

const { lastGameId, lastGameVersion } = useGameStore();

const router = useRouter();
const { logout } = useAuth();
const { resumeGame } = useGameSession();

const verifiedLastGameId = ref<string | null>(null);

onMounted(async () => {
  if (lastGameId.value) {
    try {
      const gameData = await animatorService.getGame(lastGameId.value);
      const localData = await localBackendService.loadGame();
      
      if (!gameData || (localData && localData.corrupted)) {
        lastGameId.value = null;
        lastGameVersion.value = null;
        localStorage.removeItem('minihost_last_game');
        localStorage.removeItem('minihost_last_game_version');
        await localBackendService.saveConfig({ lastGame: null });
      } else {
        if (gameData.version) {
          lastGameVersion.value = gameData.version;
          localStorage.setItem('minihost_last_game_version', gameData.version);
        }
        verifiedLastGameId.value = lastGameId.value;
      }
    } catch (e) {
      console.warn("Impossible de vérifier l'existence de la partie", e);
    }
  }
});

const handleResumeGame = async () => {
  const success = await resumeGame();
  if (success) {
    router.push(`/game/${lastGameId.value}`);
  }
};

const handleLogout = async () => {
  const success = await logout();
  if (success) {
    router.push('/login');
  }
};
</script>
