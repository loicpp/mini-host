// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, any>) =>
      params?.time ? `${key}:${params.time}` : key
  })
}));

import AudioSeekBar from './AudioSeekBar.vue';

describe('AudioSeekBar.vue', () => {
  const createWrapper = (props: Partial<InstanceType<typeof AudioSeekBar>['$props']> = {}) =>
    mount(AudioSeekBar, {
      props: {
        currentTimeSec: 30,
        durationSec: 180,
        ...props
      },
      global: {
        mocks: {
          $t: (key: string, params?: Record<string, any>) =>
            params?.time ? `${key}:${params.time}` : key
        }
      }
    });

  it('renders icon-only buttons without visible text and with explanatory tooltips', () => {
    const wrapper = createWrapper({ startTimeSec: 20 });

    const buttons = wrapper.findAll('button');
    expect(buttons.length).toBe(3);

    // Every button must be icon-only (no text content inside) and have a tooltip title
    for (const btn of buttons) {
      expect(btn.text().trim()).toBe('');
      expect(btn.attributes('title')).toBeTruthy();
    }

    expect(wrapper.find('[data-testid="audio-restart-btn"]').attributes('title')).toBe(
      'audio_player.restart_from_timecode_tooltip:0:20'
    );
    expect(wrapper.find('[data-testid="audio-rewind-5s-btn"]').attributes('title')).toBe(
      'audio_player.rewind_5s_tooltip'
    );
    expect(wrapper.find('[data-testid="audio-forward-5s-btn"]').attributes('title')).toBe(
      'audio_player.forward_5s_tooltip'
    );
  });

  it('emits seek events for -5s, +5s, and restart buttons with proper clamping', async () => {
    const wrapper = createWrapper({ currentTimeSec: 3, durationSec: 100, startTimeSec: 15 });

    // Rewind 5s from 3s -> clamped to 0s
    await wrapper.find('[data-testid="audio-rewind-5s-btn"]').trigger('click');
    expect(wrapper.emitted('seek')?.[0]).toEqual([0]);

    // Forward 5s from 3s -> 8s
    await wrapper.find('[data-testid="audio-forward-5s-btn"]').trigger('click');
    expect(wrapper.emitted('seek')?.[1]).toEqual([8]);

    // Restart -> jumps to configured startTimeSec (15s)
    await wrapper.find('[data-testid="audio-restart-btn"]').trigger('click');
    expect(wrapper.emitted('seek')?.[2]).toEqual([15]);

    // Near end: forward 5s from 98s on 100s track -> clamped to 100s
    await wrapper.setProps({ currentTimeSec: 98 });
    await wrapper.find('[data-testid="audio-forward-5s-btn"]').trigger('click');
    expect(wrapper.emitted('seek')?.[3]).toEqual([100]);
  });

  it('displays formatted current time and total duration, optional label, and emits seek on slider change', async () => {
    const wrapper = createWrapper({ currentTimeSec: 65, durationSec: 200, startTimeSec: 40, label: 'Musique' });

    expect(wrapper.find('[data-testid="audio-seekbar-label"]').text()).toBe('Musique');
    expect(wrapper.find('[data-testid="audio-current-time"]').text()).toBe('1:05');
    expect(wrapper.find('[data-testid="audio-total-duration"]').text()).toBe('3:20');
    expect(wrapper.find('[data-testid="audio-start-marker"]').exists()).toBe(true);

    const slider = wrapper.find('[data-testid="audio-seek-slider"]');
    (slider.element as HTMLInputElement).value = '120';
    await slider.trigger('change');

    expect(wrapper.emitted('seek')).toBeTruthy();
    expect(wrapper.emitted('seek')?.[0]).toEqual([120]);
  });

  it('renders icon-only Play/Pause button between -5s and +5s when showPlayPause is true', async () => {
    const wrapper = createWrapper({ showPlayPause: true, isPlaying: true });

    const buttons = wrapper.findAll('button');
    expect(buttons.length).toBe(4);
    expect(buttons[0].attributes('data-testid')).toBe('audio-restart-btn');
    expect(buttons[1].attributes('data-testid')).toBe('audio-rewind-5s-btn');
    expect(buttons[2].attributes('data-testid')).toBe('audio-play-pause-btn');
    expect(buttons[3].attributes('data-testid')).toBe('audio-forward-5s-btn');

    const playPauseBtn = buttons[2];
    expect(playPauseBtn.text().trim()).toBe('');
    expect(playPauseBtn.attributes('title')).toBe('audio_player.pause_tooltip');

    await playPauseBtn.trigger('click');
    expect(wrapper.emitted('toggle-play')?.length).toBe(1);

    await wrapper.setProps({ isPlaying: false });
    expect(playPauseBtn.attributes('title')).toBe('audio_player.resume_tooltip');
  });
});
