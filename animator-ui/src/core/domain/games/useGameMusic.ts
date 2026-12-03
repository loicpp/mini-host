import { watch, computed } from 'vue';
import { useGameStore } from '../general/stores/game';
import { useMusicStore } from '../general/stores/music';
import { usePlayerStore } from '../general/stores/player';
import { useUiStore } from '../general/stores/ui';
import { animatorService } from '../../../services/animatorService';
import { musicManager } from '../../../services/music/MusicManager';
import { Track } from '../../../services/music/MusicProvider';
import { getServerTime } from '../../../firebase';
import { useDialog } from '../general/useDialog';
import { useI18n } from 'vue-i18n';
import { useGamePlayers, hasPlayerAnswered, syncResponseOrder } from './useGamePlayers';
import { localBackendService } from '../../../services/localBackendService';
import { isInfiniteDuration } from '../models/Game';

const { gameId, status, gameSettings, nextTrackInfo, currentStartTime } = useGameStore();
const { selectedTrack, playedTracks, localTracks, musicProgress, musicTimeLeft, currentTrackDuration, trackEnded } = useMusicStore();
const { pressedBuzzer, players, responseOrder } = usePlayerStore();
const { isProjectorLeaderboardVisible } = useUiStore();


let hasMusicStopped = false;
let animationFrameId: number | null = null;
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
let pauseTime: number | null = null;

let isEndedListenerSetup = false;

export function useGameMusic() {
  const { t } = useI18n();
  const { showAlert } = useDialog();
  const { setPlayerBlock, revealResults, award } = useGamePlayers();

  if (!isEndedListenerSetup) {
    isEndedListenerSetup = true;
    musicManager.onEnded(() => {
      trackEnded.value = true;
      hasMusicStopped = true;
      if (status.value === 'playing') {
        if (isInfiniteDuration(gameSettings.value?.duration)) {
          stopMusic();
        }
      }
    });
  }

  const lastPlayedTrack = computed(() => {
    if (playedTracks.value.length === 0) return null;
    const lastId = playedTracks.value[playedTracks.value.length - 1];
    return localTracks.value.find((t: Track) => t.id === lastId) || null;
  });

  const selectTrack = (track: Track | null) => {
    selectedTrack.value = track;
    if (track) {
      const isUnknownArtist = !track.artist || /^(artiste inconnu|unknown artist|unknown)$/i.test(track.artist.trim());
      nextTrackInfo.value.answer = isUnknownArtist ? track.title : `${track.title} - ${track.artist}`;
      
      if (typeof musicManager.preload === 'function') {
        musicManager.preload(track).catch((e: any) => console.warn("Preload failed", e));
      }
    } else {
      nextTrackInfo.value.answer = '';
    }
  };

  const playMusic = async () => {
    if (!selectedTrack.value) return;
    
    try {
      const hasValidUrl = !!selectedTrack.value.url || selectedTrack.value.id.startsWith('http') || selectedTrack.value.id.startsWith('/');
      if (!hasValidUrl || !selectedTrack.value.source) {
        throw new Error(t('dialogs.launch_error.missing_info'));
      }

      if (selectedTrack.value.source === 'soundcloud') {
        const checkUrl = selectedTrack.value.url || selectedTrack.value.id;
        try {
          const res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(checkUrl)}`);
          if (!res.ok) {
            throw new Error(t('dialogs.launch_error.track_not_found'));
          }
        } catch (err: any) {
          if (err.message === t('dialogs.launch_error.track_not_found')) {
            throw err;
          }
          // If fetch fails (network error, cors blocked), we ignore and try to play anyway.
        }
      }

      if (typeof musicManager.activate === 'function') {
        musicManager.activate().catch(() => console.warn("Activate error"));
      }
      
      status.value = 'playing';
      responseOrder.value = [];
      const delay = 3000;
      const startTime = getServerTime() + delay;
      currentStartTime.value = startTime;
      pauseTime = null;
      
      await animatorService.clearPressedBuzzer(gameId.value);
  
      hasMusicStopped = false;
      trackEnded.value = false;

      // Determine track duration if needed
      let trackDurMs = (selectedTrack.value.duration && selectedTrack.value.duration > 0) ? selectedTrack.value.duration : 0;
      if (!trackDurMs) {
        trackDurMs = await musicManager.getDuration();
        if (trackDurMs > 0 && selectedTrack.value) {
          selectedTrack.value.duration = Math.round(trackDurMs);
        }
      }
      const trackDurSec = trackDurMs > 0 ? Math.round(trackDurMs / 1000) : 120;

      const effectiveDuration = isInfiniteDuration(gameSettings.value?.duration) 
        ? trackDurSec 
        : (gameSettings.value?.duration || 15);

      const effectiveMusicDuration = isInfiniteDuration(gameSettings.value?.musicDuration)
        ? trackDurSec
        : Math.min(gameSettings.value?.musicDuration || effectiveDuration, effectiveDuration);

      currentTrackDuration.value = effectiveDuration;
  
      await animatorService.updateGameState(gameId.value, 'playing', {
        startTime: startTime,
        duration: effectiveDuration * 1000,
        musicDuration: effectiveMusicDuration * 1000,
        blockDuration: (gameSettings.value?.blockDuration || 0) * 1000,
        answer: nextTrackInfo.value.answer,
        mode: gameSettings.value?.mode
      });
      
      if (!playedTracks.value.includes(selectedTrack.value.id)) {
        playedTracks.value.push(selectedTrack.value.id);
        await localBackendService.saveGameData({ playedTracks: playedTracks.value });
      }
      
      const timeToWait = startTime - getServerTime();
      
      try {
        if (status.value === 'playing') {
          await musicManager.play(selectedTrack.value!, Math.max(0, timeToWait));
        }
      } catch (err: any) {
        await showAlert({ title: t('dialogs.playback_error.title'), message: t('dialogs.playback_error.message', { err: err.message }) });
        stopMusic();
      }
    } catch (err: any) {
      await showAlert({ title: t('dialogs.launch_error.title'), message: t('dialogs.launch_error.message', { err: err.message }) });
    }
  };

  const stopMusic = async () => {
    if (gameSettings.value?.mode !== 'text') {
      await musicManager.pause();
    }
    if (gameSettings.value.mode === 'buzzer' && !pressedBuzzer.value) {
      await revealResults();
    } else {
      status.value = 'reviewing';
      await animatorService.updateGameState(gameId.value, 'reviewing');
    }
  };

  const pauseMusic = async () => {
    await musicManager.pause();
    pauseTime = getServerTime();
    status.value = 'reviewing';
    await animatorService.updateGameState(gameId.value, 'reviewing');
  };

  const resumeMusic = async () => {
    let playerIdToBlock = null;
    if (gameSettings.value.mode === 'buzzer' && pressedBuzzer.value) {
      playerIdToBlock = pressedBuzzer.value;
    }
  
    if (playerIdToBlock) {
      if (gameSettings.value.penaltyOnWrongAnswer) {
        award(playerIdToBlock, -1);
      }
      if (gameSettings.value.blockPlayerOnWrongAnswer !== false) {
        await setPlayerBlock(playerIdToBlock, 1);
      }
      await animatorService.clearPlayerGuess(gameId.value, playerIdToBlock);
      await animatorService.clearPressedBuzzer(gameId.value);
    }

    // Check if all players are blocked after this action
    let allBlocked = false;
    if (gameSettings.value.mode === 'buzzer') {
      const playerIds = Object.keys(players.value).filter(id => {
        const p = (players.value as Record<string, any>)[id];
        return p.role !== 'animator' && p.role !== 'projector' && !p.excluded;
      });
      
      if (playerIds.length > 0) {
        allBlocked = playerIds.every(id => {
          if (id === playerIdToBlock && gameSettings.value.blockPlayerOnWrongAnswer !== false) return true;
          const p = (players.value as Record<string, any>)[id];
          return p.blockedTurns === -1 || p.blockedTurns > 0;
        });
      }
    }

    if (allBlocked) {
      await revealResults();
      return;
    }
    
    const now = getServerTime();
    if (pauseTime && currentStartTime.value) {
      const pausedDuration = now - pauseTime;
      currentStartTime.value += pausedDuration;
      pauseTime = null;
    }

    status.value = 'playing';
    await animatorService.updateGameState(gameId.value, 'playing', { startTime: currentStartTime.value, answer: nextTrackInfo.value.answer });
    
    const effectiveMusicSec = isInfiniteDuration(gameSettings.value?.musicDuration)
      ? (currentTrackDuration.value || 120)
      : (gameSettings.value?.musicDuration || 15);

    if (currentStartTime.value && now >= currentStartTime.value + (effectiveMusicSec * 1000)) {
      hasMusicStopped = true;
    }
    
    if (!hasMusicStopped) {
      await musicManager.resume();
    }
  };

  const startProgressLoop = () => {
    if (animationFrameId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animationFrameId);
    
    const loop = () => {
      if (status.value !== 'playing') return;
      
      const now = getServerTime();
      if (currentStartTime.value) {
        const elapsed = now - currentStartTime.value;
        const totalSec = currentTrackDuration.value || (isInfiniteDuration(gameSettings.value?.duration) ? 120 : (gameSettings.value?.duration || 15));
        const total = totalSec * 1000;
        
        if (elapsed < 0) {
          musicProgress.value = 0;
          musicTimeLeft.value = Math.ceil(Math.abs(elapsed) / 1000);
        } else {
          musicProgress.value = Math.min(100, Math.max(0, (elapsed / total) * 100));
          musicTimeLeft.value = Math.max(0, Math.ceil((total - elapsed) / 1000));
        }
      }
      
      if (typeof requestAnimationFrame !== 'undefined') {
        animationFrameId = requestAnimationFrame(loop);
      }
    };
    
    loop();
  };

  watch(() => status.value, (newStatus) => {
    isProjectorLeaderboardVisible.value = false;
    if (newStatus === 'playing') {
      startProgressLoop();
      if (autoStopTimer) clearTimeout(autoStopTimer);
      const checkTimer = () => {
        if (status.value !== 'playing') return;
        const now = getServerTime();
        
        const effectiveMusicSec = isInfiniteDuration(gameSettings.value?.musicDuration)
          ? (currentTrackDuration.value || 120)
          : (gameSettings.value?.musicDuration || 15);
        const effectiveTotalSec = currentTrackDuration.value || (isInfiniteDuration(gameSettings.value?.duration) ? 120 : (gameSettings.value?.duration || 15));

        if (currentStartTime.value && !hasMusicStopped && now >= currentStartTime.value + (effectiveMusicSec * 1000)) {
          musicManager.pause();
          hasMusicStopped = true;
        }
  
        if (currentStartTime.value && now >= currentStartTime.value + (effectiveTotalSec * 1000)) {
          stopMusic();
        } else {
          autoStopTimer = setTimeout(checkTimer, 500);
        }
      };
      checkTimer();
    } else if (newStatus === 'reviewing') {
      if (autoStopTimer) clearTimeout(autoStopTimer);
      if (animationFrameId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animationFrameId);
      if (gameSettings.value?.mode === 'text' && hasMusicStopped && !trackEnded.value && selectedTrack.value) {
        hasMusicStopped = false;
        musicManager.resume().catch((e: any) => console.warn("Could not resume music on reviewing", e));
      }
    } else if (newStatus === 'results') {
      if (autoStopTimer) clearTimeout(autoStopTimer);
      if (animationFrameId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animationFrameId);
      if (!trackEnded.value && selectedTrack.value) {
        musicManager.resume().catch((e: any) => console.warn("Could not resume music on results", e));
      }
    } else {
      if (autoStopTimer) clearTimeout(autoStopTimer);
      if (animationFrameId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(animationFrameId);
    }
  });
  
  watch(() => pressedBuzzer.value, (newBuzzer) => {
    if (status.value === 'playing' && newBuzzer && gameSettings.value.mode === 'buzzer') {
      pauseMusic();
    }
  });
  
  watch(() => players.value, (newPlayers) => {
    syncResponseOrder(newPlayers);
    if (status.value === 'playing' && newPlayers) {
      const playerIds = Object.keys(newPlayers).filter(id => {
        const p = (newPlayers as Record<string, any>)[id];
        return p.role !== 'animator' && p.role !== 'projector' && !p.excluded;
      });
      if (playerIds.length > 0) {
        if (gameSettings.value.mode === 'buzzer') {
          const allBlocked = playerIds.every(id => {
            const p = (newPlayers as Record<string, any>)[id];
            return p.blockedTurns === -1 || p.blockedTurns > 0;
          });
          if (allBlocked) {
            stopMusic();
          }
        } else {
          const allSubmitted = playerIds.every(id => {
            const p = (newPlayers as Record<string, any>)[id];
            const isBlocked = p.blockedTurns === -1 || p.blockedTurns > 0;
            const hasGuess = hasPlayerAnswered(p.currentGuess);
            return isBlocked || hasGuess;
          });
          if (allSubmitted) {
            stopMusic();
          }
        }
      }
    }
  }, { deep: true });

  return {
    lastPlayedTrack,
    selectTrack,
    playMusic,
    stopMusic,
    pauseMusic,
    resumeMusic
  };
}
