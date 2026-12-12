import Fuse from 'fuse.js';
import { itunesService } from '../../../../services/itunesService';
import type { Track, TrackItunesSuggestion, TrackMismatchField } from '../types/playlist';

export interface LocalMetadataPresence {
  hasTitle: boolean;
  hasArtist: boolean;
  hasYear: boolean;
}

const normalizeAlphaNum = (str: string) => str.toLowerCase().replace(/[^a-z0-9]/g, '');

const cleanQueryPart = (str: string) =>
  (str || '').replace(/\(.*?\)/g, '').replace(/\[.*?\]/g, '').trim();

const findBestItunesMatch = (
  results: Array<{ title: string; artist: string; year?: number }>,
  rawTitle: string,
  rawArtist: string,
  allowExactTitleOnlyFallback: boolean = false
) => {
  const target = normalizeAlphaNum(rawTitle);
  const targetArtist = normalizeAlphaNum(rawArtist);

  for (const item of results.slice(0, 3)) {
    const found = normalizeAlphaNum(item.title);
    const foundArtist = normalizeAlphaNum(item.artist || '');

    const titleMatch = found.includes(target) || target.includes(found) || found === target;
    const artistMatch =
      targetArtist.length < 2 ||
      foundArtist.includes(targetArtist) ||
      targetArtist.includes(foundArtist) ||
      target.includes(foundArtist);

    if (titleMatch && artistMatch) {
      return item;
    }
  }

  // Fuzzy fallback to catch typos in title or artist metadata
  for (const item of results.slice(0, 3)) {
    const titleFuse = new Fuse([item.title], { includeScore: true, threshold: 0.35, ignoreLocation: true });
    const titleOk = titleFuse.search(rawTitle).length > 0;
    if (!titleOk) continue;

    if (targetArtist.length < 2) {
      return item;
    }
    const artistFuse = new Fuse([item.artist || ''], { includeScore: true, threshold: 0.4, ignoreLocation: true });
    if (artistFuse.search(rawArtist).length > 0) {
      return item;
    }
  }

  if (allowExactTitleOnlyFallback && target.length >= 4 && results[0]) {
    if (normalizeAlphaNum(results[0].title) === target) {
      return results[0];
    }
  }

  return null;
};

export interface ItunesValues {
  title: string;
  artist: string;
  year?: number;
}

/**
 * Applies the chosen fields of an iTunes suggestion to a track.
 * Fields not applied remain flagged as mismatches (only the field names are kept, never the values).
 */
export function applyItunesSuggestionToTrack<T extends Track>(
  track: T,
  fields?: TrackMismatchField[],
  values?: ItunesValues | null
): T {
  const stored = track.itunesSuggestion;
  const source = values ?? (stored && stored.title !== undefined ? (stored as ItunesValues) : null);
  if (!source) return track;
  const all = stored?.mismatches ?? [];
  const toApply = fields ?? all;

  const updated: T = { ...track, isCertified: true };
  if (toApply.includes('title') && source.title) updated.title = source.title;
  if (toApply.includes('artist') && source.artist) updated.artist = source.artist;
  if (toApply.includes('year') && source.year) updated.year = source.year;

  const remaining = all.filter(f => !toApply.includes(f));
  if (remaining.length) {
    updated.itunesSuggestion = { mismatches: remaining };
  } else {
    delete updated.itunesSuggestion;
  }
  return updated;
}

/** Removes the persisted answer values, keeping only which fields are in mismatch. */
export function stripItunesSuggestionValues<T extends Track>(track: T): T {
  if (!track.itunesSuggestion) return track;
  return { ...track, itunesSuggestion: { mismatches: [...track.itunesSuggestion.mismatches] } };
}

export function clearItunesMismatch<T extends Track>(track: T): T {
  const updated: T = { ...track };
  delete updated.itunesSuggestion;
  return updated;
}

/** Looks up the current track on iTunes (used when the host opens a track's warning). */
export async function fetchItunesValues(track: Track): Promise<ItunesValues | null> {
  const rawTitle = cleanQueryPart(track.title);
  const rawArtist = cleanQueryPart(track.artist).replace(/Artiste Inconnu/i, '').trim();
  const query = `${rawTitle} ${rawArtist}`.trim();
  if (query.length < 3) return null;
  try {
    let results = await itunesService.search(query);
    let matched = results?.length ? findBestItunesMatch(results, rawTitle, rawArtist, true) : null;
    if (!matched && rawArtist && rawTitle.length >= 4) {
      results = await itunesService.search(rawTitle);
      matched = results?.length ? findBestItunesMatch(results, rawTitle, rawArtist, true) : null;
    }
    return matched ? { title: matched.title, artist: matched.artist, year: matched.year } : null;
  } catch {
    return null;
  }
}

export function computeMismatches(track: Track, values: ItunesValues): TrackMismatchField[] {
  const result: TrackMismatchField[] = [];
  if (track.title.trim().toLowerCase() !== values.title.trim().toLowerCase()) result.push('title');
  if (track.artist.trim().toLowerCase() !== values.artist.trim().toLowerCase()) result.push('artist');
  if (values.year && track.year && track.year !== values.year) result.push('year');
  return result;
}

export function useTrackCertifier() {
  const autoCertifyTrack = async (trackData: { title: string; artist: string; year?: number; isCertified?: boolean }) => {
    console.log("Try to auto-certify track:", trackData);
    if (trackData.isCertified) return trackData;
    const rawTitle = cleanQueryPart(trackData.title);
    const rawArtist = cleanQueryPart(trackData.artist).replace(/Artiste Inconnu/i, '').trim();

    const query = `${rawTitle} ${rawArtist}`.trim();
    if (query.length < 3) return trackData;

    try {
      const results = await itunesService.search(query);
      if (results && results.length > 0) {
        const matched = findBestItunesMatch(results, rawTitle, rawArtist);
        if (matched) {
          trackData.title = matched.title;
          trackData.artist = matched.artist;
          if (matched.year) {
            trackData.year = matched.year;
          }
          trackData.isCertified = true;
        }
      }
    } catch (e) {
      console.error("Auto-certify error:", e);
    }
    return trackData;
  };

  /**
   * For local file imports: fills missing metadata from iTunes, keeps existing file
   * metadata intact, and flags discrepancies via itunesSuggestion for host review.
   */
  const certifyLocalTrackWithMetadata = async <T extends Track>(
    trackData: T,
    presence: LocalMetadataPresence
  ): Promise<T> => {
    const rawTitle = cleanQueryPart(trackData.title);
    const rawArtist = presence.hasArtist ? cleanQueryPart(trackData.artist) : '';
    const query = `${rawTitle} ${rawArtist}`.trim();
    if (query.length < 3) return trackData;

    try {
      let results = await itunesService.search(query);
      let matched = results?.length ? findBestItunesMatch(results, rawTitle, rawArtist, true) : null;

      if (!matched && presence.hasArtist && rawTitle.length >= 4) {
        results = await itunesService.search(rawTitle);
        matched = results?.length ? findBestItunesMatch(results, rawTitle, rawArtist, true) : null;
      }

      if (!matched) {
        return trackData;
      }

      if (!presence.hasTitle) {
        trackData.title = matched.title;
      }
      if (!presence.hasArtist) {
        trackData.artist = matched.artist;
      }
      if (!presence.hasYear && matched.year) {
        trackData.year = matched.year;
      }

      const mismatches: TrackMismatchField[] = [];
      if (presence.hasTitle && trackData.title.trim().toLowerCase() !== matched.title.trim().toLowerCase()) {
        mismatches.push('title');
      }
      if (presence.hasArtist && trackData.artist.trim().toLowerCase() !== matched.artist.trim().toLowerCase()) {
        mismatches.push('artist');
      }
      if (presence.hasYear && matched.year && trackData.year !== matched.year) {
        mismatches.push('year');
      }

      if (mismatches.length > 0) {
        const suggestion: TrackItunesSuggestion = {
          title: matched.title,
          artist: matched.artist,
          year: matched.year,
          mismatches
        };
        trackData.itunesSuggestion = suggestion;
      } else {
        delete trackData.itunesSuggestion;
      }
      trackData.isCertified = true;
    } catch (e) {
      console.error("Local track verify error:", e);
    }

    return trackData;
  };

  return {
    autoCertifyTrack,
    certifyLocalTrackWithMetadata
  };
}
