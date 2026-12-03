export type TrackMismatchField = 'title' | 'artist' | 'year';

export interface TrackItunesSuggestion {
  title: string;
  artist: string;
  year?: number;
  mismatches: TrackMismatchField[];
}

export interface Track {
  id?: string;
  source?: string;
  title: string;
  artist: string;
  year?: number;
  url: string;
  isCertified?: boolean;
  isTemporary?: boolean;
  itunesSuggestion?: TrackItunesSuggestion;
}

export interface Playlist {
  id: string;
  name: string;
  type?: 'soundcloud' | 'local';
  tracks: Track[];
}
