import { useUiStore } from '../general/stores/ui';
import { useGameStore } from '../general/stores/game';
import { localBackendService } from '../../../services/localBackendService';
import { animatorService } from '../../../services/animatorService';

let projectorWindow: Window | null = null;

export function useProjector() {
  const { isProjectorOpen, isProjectorLeaderboardVisible } = useUiStore();
  const { gameId } = useGameStore();

  const toggleProjector = async () => {
    if (!isProjectorOpen.value) {
      projectorWindow = window.open(`/public?game=${gameId.value}`, 'projectorWindow', 'width=1280,height=720');
      isProjectorOpen.value = true;
      
      if (projectorWindow) {
        const timer = setInterval(() => {
          if (projectorWindow?.closed) {
            clearInterval(timer);
            isProjectorOpen.value = false;
            projectorWindow = null;
          }
        }, 1000);
      }
    } else {
      if (projectorWindow) {
        projectorWindow.close();
        projectorWindow = null;
      }
      isProjectorOpen.value = false;
      await closeProjector();
    }
  };

  const closeProjector = async () => {
    isProjectorLeaderboardVisible.value = false;
    if (gameId.value) {
      try {
        await animatorService.setProjectorLeaderboard(gameId.value, false);
      } catch (e) {
        console.warn("Could not reset projector leaderboard on close", e);
      }
    }
    await localBackendService.closeProjector();
  };

  const toggleProjectorLeaderboard = async () => {
    if (!gameId.value) return;
    const nextValue = !isProjectorLeaderboardVisible.value;
    isProjectorLeaderboardVisible.value = nextValue;
    try {
      await animatorService.setProjectorLeaderboard(gameId.value, nextValue);
    } catch (e) {
      console.warn("Could not toggle projector leaderboard", e);
      isProjectorLeaderboardVisible.value = !nextValue;
    }
  };

  return {
    toggleProjector,
    closeProjector,
    toggleProjectorLeaderboard
  };
}
