import { describe, it, expect, vi, beforeEach } from 'vitest';

const { searchMock } = vi.hoisted(() => ({
  searchMock: vi.fn()
}));

vi.mock('../../../../services/itunesService', () => ({
  itunesService: {
    search: searchMock
  }
}));

import {
  useTrackCertifier,
  applyItunesSuggestionToTrack,
  stripItunesSuggestionValues
} from './useTrackCertifier';
import type { Track } from '../types/playlist';

describe('useTrackCertifier local metadata verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fills missing artist and year from iTunes without creating a mismatch', async () => {
    searchMock.mockResolvedValue([
      { title: 'Beat It', artist: 'Michael Jackson', year: 1982, coverUrl: '' }
    ]);

    const { certifyLocalTrackWithMetadata } = useTrackCertifier();
    const track: Track = {
      id: '/music/beat_it.mp3',
      title: 'Beat It',
      artist: 'Artiste Inconnu',
      year: undefined,
      url: '/music/beat_it.mp3',
      source: 'local',
      isCertified: false
    };

    const result = await certifyLocalTrackWithMetadata(track, {
      hasTitle: true,
      hasArtist: false,
      hasYear: false
    });

    expect(result.title).toBe('Beat It');
    expect(result.artist).toBe('Michael Jackson');
    expect(result.year).toBe(1982);
    expect(result.isCertified).toBe(true);
    expect(result.itunesSuggestion).toBeUndefined();
  });

  it('keeps file metadata when present and flags mismatches via itunesSuggestion', async () => {
    searchMock.mockResolvedValue([
      { title: 'Beat It', artist: 'Michael Jackson', year: 1982, coverUrl: '' }
    ]);

    const { certifyLocalTrackWithMetadata } = useTrackCertifier();
    const track: Track = {
      id: '/music/beat_it.mp3',
      title: 'Beat Itt',
      artist: 'Micheal Jackson',
      year: 2010,
      url: '/music/beat_it.mp3',
      source: 'local',
      isCertified: false
    };

    const result = await certifyLocalTrackWithMetadata(track, {
      hasTitle: true,
      hasArtist: true,
      hasYear: true
    });

    expect(result.title).toBe('Beat Itt');
    expect(result.artist).toBe('Micheal Jackson');
    expect(result.year).toBe(2010);
    expect(result.itunesSuggestion).toEqual({
      title: 'Beat It',
      artist: 'Michael Jackson',
      year: 1982,
      mismatches: ['title', 'artist', 'year']
    });
  });

  it('falls back to title-only search when file artist tag is completely wrong', async () => {
    searchMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { title: 'Thriller', artist: 'Michael Jackson', year: 1982, coverUrl: '' }
      ]);

    const { certifyLocalTrackWithMetadata } = useTrackCertifier();
    const track: Track = {
      id: '/music/thriller.mp3',
      title: 'Thriller',
      artist: 'Wrong Artist',
      year: 1982,
      url: '/music/thriller.mp3',
      source: 'local',
      isCertified: false
    };

    const result = await certifyLocalTrackWithMetadata(track, {
      hasTitle: true,
      hasArtist: true,
      hasYear: true
    });

    expect(result.artist).toBe('Wrong Artist');
    expect(result.itunesSuggestion).toEqual({
      title: 'Thriller',
      artist: 'Michael Jackson',
      year: 1982,
      mismatches: ['artist']
    });
  });

  it('applies iTunes suggestions fully or per field', () => {
    const baseTrack: Track = {
      id: '/music/song.mp3',
      title: 'Beat Itt',
      artist: 'Michael Jackson',
      year: 2009,
      url: '/music/song.mp3',
      source: 'local',
      isCertified: true,
      itunesSuggestion: {
        title: 'Beat It',
        artist: 'Michael Jackson',
        year: 1982,
        mismatches: ['title', 'year']
      }
    };

    const accepted = applyItunesSuggestionToTrack(baseTrack);
    expect(accepted.title).toBe('Beat It');
    expect(accepted.year).toBe(1982);
    expect(accepted.isCertified).toBe(true);
    expect(accepted.itunesSuggestion).toBeUndefined();

    const partial = applyItunesSuggestionToTrack(baseTrack, ['title']);
    expect(partial.title).toBe('Beat It');
    expect(partial.year).toBe(2009);
    expect(partial.itunesSuggestion).toEqual({ mismatches: ['year'] });

    const stripped = stripItunesSuggestionValues(baseTrack);
    expect(stripped.itunesSuggestion).toEqual({ mismatches: ['title', 'year'] });
  });
});
