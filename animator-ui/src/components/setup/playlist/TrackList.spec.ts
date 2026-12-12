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

    await warningBtn.trigger('click');
    await new Promise(r => setTimeout(r, 0));
    expect(wrapper.text()).toContain('playlists.accept_changes');
    expect(wrapper.text()).toContain('playlists.ignore_changes');
    expect(wrapper.text()).toContain('playlists.mismatch_save');

    // Check only the title, then save: year is kept and still flagged
    await wrapper.find('[data-testid="mismatch-check-title"]').trigger('click');
    const saveBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.mismatch_save');
    await saveBtn?.trigger('click');
    const emitted = wrapper.emitted('update-track');
    const saved = emitted?.[0]?.[1] as Track;
    expect(saved.title).toBe('Beat It');
    expect(saved.year).toBe(2010);
    expect(saved.itunesSuggestion).toEqual({ mismatches: ['year'] });

    // Ignore keeps the warning untouched (no update emitted)
    await warningBtn.trigger('click');
    await new Promise(r => setTimeout(r, 0));
    const ignoreBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.ignore_changes');
    await ignoreBtn?.trigger('click');
    expect(wrapper.emitted('update-track')?.length).toBe(1);
  });

  it('allows setting startTime via mm:ss input and capturing/resetting it during track test', async () => {
    const track: Track = {
      id: '/song.mp3',
      title: 'Around the World',
      artist: 'Daft Punk',
      year: 1997,
      startTime: 30,
      url: '/song.mp3',
      source: 'local',
      isCertified: true
    };

    const wrapper = mount(TrackList, {
      props: {
        tracks: [track],
        testingTrackUrl: null,
        testDuration: 30,
        testCurrentTimeSec: 0,
        testTotalDurationSec: 0
      },
      global: {
        mocks: {
          $t: (key: string, params?: Record<string, any>) =>
            params?.time ? `${key}:${params.time}` : key
        }
      }
    });

    // Renders badge for existing startTime (0:30)
    const badge = wrapper.find('[data-testid="track-start-time-badge"]');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toContain('0:30');

    // Edit startTime manually via mm:ss field
    await wrapper.find('.cursor-pointer').trigger('click');
    const startInput = wrapper.find('[data-testid="edit-track-start-time"]');
    expect(startInput.exists()).toBe(true);
    expect((startInput.element as HTMLInputElement).value).toBe('0:30');

    await startInput.setValue('1:15');
    const okBtn = wrapper.findAll('button').find(b => b.text() === 'playlists.ok');
    await okBtn?.trigger('click');

    const emitted = wrapper.emitted('update-track');
    expect((emitted?.[0]?.[1] as Track).startTime).toBe(75);

    // Open test player while playing -> shows Pause button (no Stop button)
    await wrapper.setProps({
      testingTrackUrl: '/song.mp3',
      testCurrentTimeSec: 52.7,
      testTotalDurationSec: 240,
      isTestPlaying: true
    });

    expect(wrapper.find('[data-testid="pause-test-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="resume-test-btn"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('playlists.testing');

    await wrapper.find('[data-testid="pause-test-btn"]').trigger('click');
    expect(wrapper.emitted('toggle-pause-test')?.length).toBe(1);

    // When paused -> shows Resume button while keeping the test menu & flag capture button active
    await wrapper.setProps({ isTestPlaying: false });
    expect(wrapper.find('[data-testid="resume-test-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="track-test-player"]').exists()).toBe(true);

    const captureBtn = wrapper.find('[data-testid="capture-start-time-btn"]');
    expect(captureBtn.exists()).toBe(true);
    expect(captureBtn.text().trim()).toBe('');
    expect(captureBtn.attributes('title')).toContain('0:52');

    await captureBtn.trigger('click');
    expect((wrapper.emitted('update-track')?.[1]?.[1] as Track).startTime).toBe(52);

    // Reset startTime via icon-only reset button
    const resetBtn = wrapper.find('[data-testid="reset-start-time-btn"]');
    expect(resetBtn.exists()).toBe(true);
    expect(resetBtn.text().trim()).toBe('');
    await resetBtn.trigger('click');
    expect((wrapper.emitted('update-track')?.[2]?.[1] as Track).startTime).toBeUndefined();
  });

  it('switches active test menu when clicking Test on another track', async () => {
    const tracks: Track[] = [
      { id: '/1.mp3', title: 'Track 1', artist: 'Artist 1', url: '/1.mp3', source: 'local' },
      { id: '/2.mp3', title: 'Track 2', artist: 'Artist 2', url: '/2.mp3', source: 'local' }
    ];

    const wrapper = mount(TrackList, {
      props: {
        tracks,
        testingTrackUrl: '/1.mp3',
        testDuration: 30,
        testCurrentTimeSec: 12,
        testTotalDurationSec: 180,
        isTestPlaying: false
      },
      global: {
        mocks: {
          $t: (key: string) => key
        }
      }
    });

    // Only 1 test player menu is open (for /1.mp3), and /2.mp3 shows Test button
    expect(wrapper.findAll('[data-testid="track-test-player"]').length).toBe(1);
    const secondTestBtn = wrapper.findAll('[data-testid="test-track-btn"]');
    expect(secondTestBtn.length).toBe(1);

    await secondTestBtn[0].trigger('click');
    expect(wrapper.emitted('test')?.[0]).toEqual(['/2.mp3']);

    await wrapper.setProps({ testingTrackUrl: '/2.mp3', isTestPlaying: true });
    expect(wrapper.findAll('[data-testid="track-test-player"]').length).toBe(1);
    expect(wrapper.find('[data-testid="pause-test-btn"]').exists()).toBe(true);
  });
});
