import { ref } from 'vue';
import { Playlist, Track } from '../types/playlist';
import { musicManager } from '../../../../services/music/MusicManager';
import { useDialog } from '../../general/useDialog';
import { useI18n } from 'vue-i18n';
import jsmediatags from 'jsmediatags';
import { useTrackCertifier } from './useTrackCertifier';
import { resolveTrackSource } from './trackSources';

const BASE_URL = `${import.meta.env.VITE_BACKEND_URL}/api`;

export function usePlaylistEditor(savePlaylistsCallback: () => Promise<void>) {
  const { showAlert } = useDialog();
  const { t } = useI18n();
  const { autoCertifyTrack, certifyLocalTrackWithMetadata } = useTrackCertifier();

  const selectedPlaylist = ref<Playlist | null>(null);
  
  const deletedTrackInfo = ref<{ track: Track, index: number, playlistId: string } | null>(null);
  let deleteToastTimeout: number | null = null;
  
  const testingTrackUrl = ref<string | null>(null);
  const testingTrackId = ref<string | null>(null);
  const testingTrackSource = ref<string>('youtube');
  const testDuration = ref<number>(30);
  const testTimeout = ref<number | null>(null);
  const testCurrentTimeSec = ref<number>(0);
  const testTotalDurationSec = ref<number>(0);
  const isTestPlaying = ref<boolean>(false);
  let testProgressInterval: number | null = null;

  const newTrack = ref<Track>({ title: '', artist: '', url: '', isCertified: false });
  const duplicateWarning = ref<string | null>(null);
  const forceAdd = ref(false);
  const pendingLocalPath = ref<string | null>(null);

  const getUrlSource = (url: string) => {
    if (url.includes("soundcloud.com")) return "soundcloud";
    return "youtube";
  };
  
  const extractYoutubeId = (url: string): string | null => {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
  };
  
  const extractSoundCloudId = (url: string): string | null => {
    if (url.includes("soundcloud.com")) return url;
    return null;
  };

  const checkForDuplicate = (track: Track, urlToCheck?: string): string | null => {
    if (!selectedPlaylist.value) return null;
    const tracks = selectedPlaylist.value.tracks;
    
    if (urlToCheck && tracks.some(t => t.url === urlToCheck)) {
      return t('playlists.duplicate_warning');
    }
    
    const title = track.title?.toLowerCase().trim();
    const artist = track.artist?.toLowerCase().trim();
    if (title && tracks.some(t => t.title.toLowerCase().trim() === title && t.artist.toLowerCase().trim() === artist)) {
      return "Une musique avec ce même titre et artiste est déjà dans la playlist. Cliquez à nouveau pour forcer l'ajout.";
    }
    
    return null;
  };

  const clearSelectedTrack = () => {
    newTrack.value = { title: '', artist: '', year: undefined, startTime: undefined, url: '', isCertified: false };
    duplicateWarning.value = null;
    forceAdd.value = false;
    pendingLocalPath.value = null;
  };

  const addTrack = async () => {
    if (!newTrack.value.url.trim() || !selectedPlaylist.value) return;
    
    const url = newTrack.value.url.trim();
    
    if (!forceAdd.value) {
      const warning = checkForDuplicate(newTrack.value, url);
      if (warning) {
        duplicateWarning.value = warning;
        forceAdd.value = true;
        return;
      }
    }
    
    const source = getUrlSource(url);
    let id = null;
    if (source === 'youtube') id = extractYoutubeId(url);
    if (source === 'soundcloud') id = extractSoundCloudId(url);
    
    if (!id) {
      await showAlert({ title: t('dialogs.invalid_url.title'), message: t('dialogs.invalid_url.message') });
      return;
    }
    
    const trackToAdd = { ...newTrack.value, id, url };

    if (source === 'soundcloud') {
      try {
        const res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(url)}`);
        if (!res.ok) {
          await showAlert({ title: t('dialogs.invalid_url.title'), message: t('dialogs.launch_error.track_not_found') });
          return;
        }
      } catch (_err) {
        // ignore network errors
      }

      if (!trackToAdd.isCertified) {
        await autoCertifyTrack(trackToAdd);
      }

      if (trackToAdd.isSnippet === undefined) {
        try {
          const snip = await musicManager.probeSnippet(url);
          if (snip !== null) trackToAdd.isSnippet = snip;
        } catch {
          // ignore probe errors
        }
      }
    }
    
    selectedPlaylist.value.tracks.unshift({
      id: trackToAdd.id,
      title: trackToAdd.title.trim() || 'Titre Inconnu',
      artist: trackToAdd.artist.trim() || 'Artiste Inconnu',
      year: trackToAdd.year,
      ...(trackToAdd.startTime ? { startTime: trackToAdd.startTime } : {}),
      url: trackToAdd.url,
      source: source as any,
      isCertified: trackToAdd.isCertified,
      ...(trackToAdd.isSnippet ? { isSnippet: true } : {}),
      ...(trackToAdd.itunesSuggestion ? { itunesSuggestion: { mismatches: trackToAdd.itunesSuggestion.mismatches } } : {})
    });
    
    clearSelectedTrack();
    await savePlaylistsCallback();
  };

  const readTagsFromUrl = (url: string): Promise<{title?: string, artist?: string, year?: number} | null> => {
    return new Promise((resolve) => {
      jsmediatags.read(url, {
        onSuccess: (tag: any) => {
          let year: number | undefined;
          const rawYear = tag.tags?.year || tag.tags?.TYER?.data || tag.tags?.TDRC?.data || tag.tags?.date;
          if (rawYear) {
            const match = String(rawYear).match(/\b(19\d{2}|20\d{2})\b/);
            if (match) {
              year = parseInt(match[0], 10);
            }
          }
          resolve({
            title: tag.tags?.title,
            artist: tag.tags?.artist,
            year
          });
        },
        onError: () => {
          resolve(null);
        }
      });
    });
  };

  const confirmLocalTrackAdded = async () => {
    if (!selectedPlaylist.value || !pendingLocalPath.value) return;
    
    if (!forceAdd.value) {
      const warning = checkForDuplicate(newTrack.value, pendingLocalPath.value);
      if (warning) {
        duplicateWarning.value = warning;
        forceAdd.value = true;
        return;
      }
    }
    
    selectedPlaylist.value.tracks.unshift({
      id: pendingLocalPath.value,
      title: newTrack.value.title.trim() || 'Titre Inconnu',
      artist: newTrack.value.artist.trim() || 'Artiste Inconnu',
      year: newTrack.value.year,
      ...(newTrack.value.startTime ? { startTime: newTrack.value.startTime } : {}),
      url: pendingLocalPath.value,
      source: 'local',
      isCertified: newTrack.value.isCertified,
      ...(newTrack.value.itunesSuggestion ? { itunesSuggestion: { mismatches: newTrack.value.itunesSuggestion.mismatches } } : {})
    });
    
    clearSelectedTrack();
    await savePlaylistsCallback();
  };

  const readAndVerifyLocalTrack = async (path: string): Promise<Track> => {
    const filename = path.split(/[\/\\]/).pop() || '';
    const nameWithoutExt = filename.replace(/\.[^/.]+$/, "");

    let title = nameWithoutExt;
    let artist = "Artiste Inconnu";
    let year: number | undefined;
    let hasTitle = false;
    let hasArtist = false;
    let hasYear = false;

    try {
      const streamUrl = `${BASE_URL}/stream?path=${encodeURIComponent(path)}`;
      const tags = await readTagsFromUrl(streamUrl);
      if (tags) {
        if (tags.title && tags.title.trim()) {
          title = tags.title.trim();
          hasTitle = true;
        }
        if (tags.artist && tags.artist.trim() && !/^(artiste inconnu|unknown artist|unknown)$/i.test(tags.artist.trim())) {
          artist = tags.artist.trim();
          hasArtist = true;
        }
        if (tags.year) {
          year = tags.year;
          hasYear = true;
        }
      }
    } catch (_e) {
      console.warn("Could not extract ID3 tags from file:", _e);
    }

    const trackWithMeta: Track = {
      id: path,
      title: title.trim() || 'Titre Inconnu',
      artist: artist.trim() || 'Artiste Inconnu',
      year,
      url: path,
      source: 'local',
      isCertified: false
    };

    return certifyLocalTrackWithMetadata(trackWithMeta, { hasTitle, hasArtist, hasYear });
  };

  const addLocalTrackFileFirst = async () => {
    if (!selectedPlaylist.value) return;
    try {
      const res = await fetch(`${BASE_URL}/dialog/file`);
      const paths = await res.json();
      if (Array.isArray(paths) && paths.length > 0) {
        const path = paths[0];
        pendingLocalPath.value = path;
        const verifiedTrack = await readAndVerifyLocalTrack(path);
        newTrack.value = { ...verifiedTrack };
      }
    } catch (_e) {
      console.error("Error opening file dialog", _e);
    }
  };

  const addLocalPaths = async (paths: string[]) => {
    if (!selectedPlaylist.value || paths.length === 0) return;
    let addedCount = 0;
    
    for (const path of paths) {
      if (selectedPlaylist.value.tracks.some(t => t.url === path)) continue;
      const verifiedTrack = await readAndVerifyLocalTrack(path);
      if (!checkForDuplicate(verifiedTrack, path)) {
        selectedPlaylist.value.tracks.unshift(verifiedTrack);
        addedCount++;
      }
    }
    
    if (addedCount > 0) {
      await savePlaylistsCallback();
    }
    
    await showAlert({ 
      title: 'Import terminé', 
      message: `${addedCount} musique(s) importée(s) avec succès.` 
    });
  };

  const addLocalFolder = async () => {
    try {
      const res = await fetch(`${BASE_URL}/dialog/folder`);
      const paths = await res.json();
      if (Array.isArray(paths) && paths.length > 0) {
        await addLocalPaths(paths);
      }
    } catch (_e) {
      console.error("Error opening folder dialog", _e);
    }
  };

  const removeTrack = async (index: number) => {
    if (!selectedPlaylist.value) return;
    const track = selectedPlaylist.value.tracks[index];
    if (testingTrackUrl.value && track?.url === testingTrackUrl.value) {
      await stopTest();
    }
    
    selectedPlaylist.value.tracks.splice(index, 1);
    await savePlaylistsCallback();
  
    deletedTrackInfo.value = { track, index, playlistId: selectedPlaylist.value.id };
    
    if (deleteToastTimeout) clearTimeout(deleteToastTimeout);
    deleteToastTimeout = window.setTimeout(() => {
      deletedTrackInfo.value = null;
    }, 3000);
  };
  
  const undoDelete = async (playlists: Playlist[]) => {
    if (!deletedTrackInfo.value) return;
    
    const { track, index, playlistId } = deletedTrackInfo.value;
    
    const pl = playlists.find(p => p.id === playlistId);
    if (pl) {
      pl.tracks.splice(index, 0, track);
      await savePlaylistsCallback();
    }
    
    deletedTrackInfo.value = null;
    if (deleteToastTimeout) clearTimeout(deleteToastTimeout);
  };

  const clearTestProgressLoop = () => {
    if (testProgressInterval !== null) {
      window.clearInterval(testProgressInterval);
      testProgressInterval = null;
    }
  };

  const clearTestAutoPause = () => {
    if (testTimeout.value !== null) {
      window.clearTimeout(testTimeout.value);
      testTimeout.value = null;
    }
  };

  const scheduleTestAutoPause = (url: string, durationSec: number) => {
    clearTestAutoPause();
    testTimeout.value = window.setTimeout(() => {
      if (testingTrackUrl.value === url && isTestPlaying.value) {
        pauseTest();
      }
    }, durationSec * 1000);
  };

  const startTestProgressLoop = (url: string) => {
    clearTestProgressLoop();
    let fetchingDuration = false;
    testProgressInterval = window.setInterval(async () => {
      if (testingTrackUrl.value !== url || !isTestPlaying.value) {
        clearTestProgressLoop();
        return;
      }
      try {
        const posMs = await musicManager.getCurrentTime();
        if (testingTrackUrl.value === url) {
          const posSec = Math.max(0, posMs / 1000);
          testCurrentTimeSec.value = posSec;
          if (testTotalDurationSec.value > 0 && posSec >= testTotalDurationSec.value - 0.25) {
            await pauseTest();
            return;
          }
        }
        if (testTotalDurationSec.value <= 0 && !fetchingDuration) {
          fetchingDuration = true;
          const durMs = await musicManager.getDuration();
          fetchingDuration = false;
          if (testingTrackUrl.value === url && durMs > 0) {
            testTotalDurationSec.value = Math.round(durMs / 1000);
          }
        }
      } catch {
        fetchingDuration = false;
      }
    }, 100);
  };

  const pauseTest = async () => {
    if (!testingTrackUrl.value) return;
    isTestPlaying.value = false;
    clearTestAutoPause();
    clearTestProgressLoop();
    try {
      const posMs = await musicManager.getCurrentTime();
      testCurrentTimeSec.value = Math.max(0, posMs / 1000);
    } catch {
      // Keep last known position
    }
    await musicManager.pause();
  };

  const resumeTest = async () => {
    if (!testingTrackUrl.value) return;
    const url = testingTrackUrl.value;
    if (testTotalDurationSec.value > 0 && testCurrentTimeSec.value >= testTotalDurationSec.value - 0.5) {
      const matchedTrack = selectedPlaylist.value?.tracks.find(t => t.url === url);
      const restartSec = matchedTrack?.startTime && matchedTrack.startTime > 0 ? matchedTrack.startTime : 0;
      testCurrentTimeSec.value = restartSec;
      await musicManager.seek(restartSec * 1000);
    }
    isTestPlaying.value = true;
    await musicManager.resume();
    if (testingTrackUrl.value === url) {
      let dur = Math.floor(testDuration.value);
      if (isNaN(dur) || dur < 1) dur = 1;
      if (dur > 100) dur = 100;
      startTestProgressLoop(url);
      scheduleTestAutoPause(url, dur);
    }
  };

  const togglePauseTest = async () => {
    if (!testingTrackUrl.value) return;
    if (isTestPlaying.value) {
      await pauseTest();
    } else {
      await resumeTest();
    }
  };

  const stopTest = async () => {
    testingTrackUrl.value = null;
    testingTrackId.value = null;
    isTestPlaying.value = false;
    clearTestProgressLoop();
    clearTestAutoPause();
    testCurrentTimeSec.value = 0;
    testTotalDurationSec.value = 0;
    await musicManager.stop();
  };

  const seekTest = async (targetSec: number) => {
    if (!testingTrackUrl.value) return;
    const url = testingTrackUrl.value;
    const clampedSec =
      testTotalDurationSec.value > 0
        ? Math.min(testTotalDurationSec.value, Math.max(0, targetSec))
        : Math.max(0, targetSec);
    testCurrentTimeSec.value = clampedSec;
    await musicManager.seek(clampedSec * 1000);
    if (testingTrackUrl.value === url && isTestPlaying.value) {
      let dur = Math.floor(testDuration.value);
      if (isNaN(dur) || dur < 1) dur = 1;
      if (dur > 100) dur = 100;
      scheduleTestAutoPause(url, dur);
    }
  };

  const testTrack = async (url: string) => {
    const matched = selectedPlaylist.value?.tracks.find(t => t.url === url);
    const source = matched ? resolveTrackSource(matched) : getUrlSource(url);
    let id = null;
    if (source === 'youtube') id = extractYoutubeId(url);
    else if (source === 'soundcloud') id = extractSoundCloudId(url);
    else if (source === 'local') id = url;
    
    if (id) {
      let dur = Math.floor(testDuration.value);
      if (isNaN(dur) || dur < 1) dur = 1;
      if (dur > 100) dur = 100;
      testDuration.value = dur;
  
      try {
        if (testingTrackUrl.value) {
          await stopTest();
        }
        const matchedTrack = selectedPlaylist.value?.tracks.find(t => t.url === url);
        const startOffsetSec = matchedTrack?.startTime && matchedTrack.startTime > 0 ? matchedTrack.startTime : 0;

        testingTrackUrl.value = url;
        testingTrackId.value = id;
        testingTrackSource.value = source;
        testCurrentTimeSec.value = startOffsetSec;
        testTotalDurationSec.value = 0;
        isTestPlaying.value = true;
        
        await musicManager.play({
          id: id,
          url: url,
          title: "Test",
          artist: "Test",
          startTime: startOffsetSec,
          duration: dur * 1000,
          source: source as any
        });

        const initialDurMs = await musicManager.getDuration();
        if (testingTrackUrl.value === url && initialDurMs > 0) {
          testTotalDurationSec.value = Math.round(initialDurMs / 1000);
        }
        
        if (testingTrackUrl.value !== url) {
          await musicManager.stop();
        } else {
          startTestProgressLoop(url);
          scheduleTestAutoPause(url, dur);
        }
      } catch(err) {
        isTestPlaying.value = false;
        console.error(err);
      }
    } else {
      await showAlert({ title: t('dialogs.invalid_link_sc.title'), message: t('dialogs.invalid_link_sc.message') });
    }
  };

  const clearToast = () => {
    deletedTrackInfo.value = null;
    if (deleteToastTimeout) {
      clearTimeout(deleteToastTimeout);
      deleteToastTimeout = null;
    }
  };

  return {
    selectedPlaylist,
    newTrack,
    duplicateWarning,
    forceAdd,
    pendingLocalPath,
    deletedTrackInfo,
    testingTrackUrl,
    testDuration,
    testCurrentTimeSec,
    testTotalDurationSec,
    isTestPlaying,
    addTrack,
    confirmLocalTrackAdded,
    addLocalTrackFileFirst,
    addLocalFolder,
    removeTrack,
    undoDelete,
    testTrack,
    togglePauseTest,
    seekTest,
    stopTest,
    clearSelectedTrack,
    clearToast,
    readTagsFromUrl
  };
}
