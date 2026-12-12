import type { Track } from '../types/playlist';

export type PlaylistProblemType = 'snippet' | 'mismatch' | 'missing_info' | 'duplicates';

export interface PlaylistProblem {
  type: PlaylistProblemType;
  /** Indexes in the playlist's track array */
  trackIndexes: number[];
}

export function detectPlaylistProblems(tracks: Track[]): PlaylistProblem[] {
  const snippet: number[] = [];
  const mismatch: number[] = [];
  const missing: number[] = [];
  const duplicates: number[] = [];
  const seen = new Map<string, number>();

  tracks.forEach((t, i) => {
    if (t.isSnippet) snippet.push(i);
    if (t.itunesSuggestion?.mismatches?.length) mismatch.push(i);
    if (!t.title?.trim() || !t.artist?.trim()) missing.push(i);
    if (t.url) {
      if (seen.has(t.url)) {
        if (!duplicates.includes(seen.get(t.url)!)) duplicates.push(seen.get(t.url)!);
        duplicates.push(i);
      } else {
        seen.set(t.url, i);
      }
    }
  });

  const result: PlaylistProblem[] = [];
  if (snippet.length) result.push({ type: 'snippet', trackIndexes: snippet });
  if (mismatch.length) result.push({ type: 'mismatch', trackIndexes: mismatch });
  if (missing.length) result.push({ type: 'missing_info', trackIndexes: missing });
  if (duplicates.length) result.push({ type: 'duplicates', trackIndexes: duplicates.sort((a, b) => a - b) });
  return result;
}
