import type { Component } from 'vue';
import SourceIcon from '../../../../components/ui/SourceIcon.vue';

export type TrackSourceId = 'soundcloud' | 'local';

export interface TrackSourceDef {
  id: TrackSourceId;
  /** i18n key of the human readable source name */
  labelKey: string;
  /** i18n key of the title shown in the "add a track" modal */
  addTitleKey: string;
  icon: Component;
}

/**
 * Registry of the music sources a playlist track can come from.
 * To support a new source (YouTube, Spotify, Deezer...), add an entry here,
 * a logo in SourceIcon.vue and the matching "card" in TrackAdder.vue.
 */
export const TRACK_SOURCES: TrackSourceDef[] = [
  { id: 'soundcloud', labelKey: 'playlists.source_soundcloud', addTitleKey: 'playlists.add_sc', icon: SourceIcon },
  { id: 'local', labelKey: 'playlists.source_local', addTitleKey: 'playlists.add_local', icon: SourceIcon },
];

/** Resolve the source of a track, with a fallback for legacy tracks without `source`. */
export const resolveTrackSource = (track: { source?: string; url?: string }): string => {
  if (track.source) return track.source;
  if (track.url && track.url.includes('soundcloud.com')) return 'soundcloud';
  return 'local';
};
