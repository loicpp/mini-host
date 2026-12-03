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

export function applyItunesSuggestionToTrack<T extends Track>(track: T): T {
  const suggestion = track.itunesSuggestion;
  if (!suggestion) return track;

  const updated: T = { ...track, isCertified: true };
  if (suggestion.mismatches.includes('title') && suggestion.title) {
    updated.title = suggestion.title;
  }
  if (suggestion.mismatches.includes('artist') && suggestion.artist) {
    updated.artist = suggestion.artist;
  }
  if (suggestion.mismatches.includes('year') && suggestion.year) {
    updated.year = suggestion.year;
  }
  delete updated.itunesSuggestion;
  return updated;
}

export function ignoreItunesSuggestionOnTrack<T extends Track>(track: T): T {
  const updated: T = { ...track, isCertified: true };
  delete updated.itunesSuggestion;
  return updated;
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
