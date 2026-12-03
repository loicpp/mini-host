// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, any>) =>
      params?.details ? `${key}:${params.details}` : key
  })
}));

vi.mock('../../../../services/itunesService', () => ({
  itunesService: {
    search: vi.fn().mockResolvedValue([])
  }
}));

import TrackList from './TrackList.vue';
import type { Track } from '../../../core/domain/setup/types/playlist';

describe('TrackList.vue year editing and iTunes mismatch menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows editing the track year for local or soundcloud tracks', async () => {
    const track: Track = {
      id: 'sc-1',
      title: 'Beat It',
      artist: 'Michael Jackson',
      year: 1982,
      url: 'https://soundcloud.com/example/beat-it',
      source: 'soundcloud',
      isCertified: true
    };

    const wrapper = mount(TrackList, {
      props: {
        tracks: [track],
        testingTrackUrl: null,
        testDuration: 30
      },
      global: {
        mocks: {
          $t: (key: string) => key
        }
      }
    });

    await wrapper.find('.cursor-pointer').trigger('click');
    const yearInput = wrapper.find('input[placeholder="playlists.year_placeholder"]');
    expect(yearInput.exists()).toBe(true);
    await yearInput.setValue('1983');

    const okBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.ok');
    await okBtn?.trigger('click');

    const emitted = wrapper.emitted('update-track');
    expect(emitted).toBeTruthy();
    expect(emitted?.[0]?.[0]).toBe(0);
    expect((emitted?.[0]?.[1] as Track).year).toBe(1983);
    expect((emitted?.[0]?.[1] as Track).title).toBe('Beat It');
  });

  it('renders warning icon with tooltip and lets host accept or ignore iTunes suggestion', async () => {
    const track: Track = {
      id: '/song.mp3',
      title: 'Beat Itt',
      artist: 'Michael Jackson',
      year: 2010,
      url: '/song.mp3',
      source: 'local',
      isCertified: true,
      itunesSuggestion: {
        title: 'Beat It',
        artist: 'Michael Jackson',
        year: 1982,
        mismatches: ['title', 'year']
      }
    };

    const wrapper = mount(TrackList, {
      props: {
        tracks: [track],
        testingTrackUrl: null,
        testDuration: 30
      },
      global: {
        mocks: {
          $t: (key: string, params?: Record<string, any>) =>
            params?.details ? `${key}:${params.details}` : key
        }
      }
    });

    const warningBtn = wrapper.find('button[title*="playlists.itunes_mismatch_tooltip"]');
    expect(warningBtn.exists()).toBe(true);
    expect(warningBtn.attributes('title')).toContain('Beat It');
    expect(warningBtn.attributes('title')).toContain('1982');

    await warningBtn.trigger('click');
    expect(wrapper.text()).toContain('playlists.accept_changes');
    expect(wrapper.text()).toContain('playlists.ignore_changes');

    const acceptBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.accept_changes');
    await acceptBtn?.trigger('click');
    const emittedAccept = wrapper.emitted('update-track');
    expect((emittedAccept?.[0]?.[1] as Track).title).toBe('Beat It');
    expect((emittedAccept?.[0]?.[1] as Track).year).toBe(1982);
    expect((emittedAccept?.[0]?.[1] as Track).itunesSuggestion).toBeUndefined();

    // Re-open and test Ignore
    await warningBtn.trigger('click');
    const ignoreBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.ignore_changes');
    await ignoreBtn?.trigger('click');
    const emittedIgnore = wrapper.emitted('update-track');
    expect((emittedIgnore?.[1]?.[1] as Track).title).toBe('Beat Itt');
    expect((emittedIgnore?.[1]?.[1] as Track).year).toBe(2010);
    expect((emittedIgnore?.[1]?.[1] as Track).itunesSuggestion).toBeUndefined();
  });
});
