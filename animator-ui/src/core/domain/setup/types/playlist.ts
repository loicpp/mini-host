export type TrackMismatchField = 'title' | 'artist' | 'year';

export interface TrackItunesSuggestion {
  /** Only present in memory (freshly fetched); never persisted */
  title?: string;
  artist?: string;
  year?: number;
  /** Fields that differ from iTunes. This is the only thing persisted. */
  mismatches: TrackMismatchField[];
}

export interface Track {
  id?: string;
  source?: string;
  title: string;
  artist: string;
  year?: number;
  startTime?: number; // in seconds
  url: string;
  isCertified?: boolean;
  isTemporary?: boolean;
  isSnippet?: boolean; // SoundCloud Go+ preview (30s only)
  itunesSuggestion?: TrackItunesSuggestion;
}

export interface Playlist {
  id: string;
  name: string;
  /** @deprecated Playlists are no longer typed: each track carries its own `source`. Kept to read legacy data. */
  type?: 'soundcloud' | 'local';
  tracks: Track[];
}
