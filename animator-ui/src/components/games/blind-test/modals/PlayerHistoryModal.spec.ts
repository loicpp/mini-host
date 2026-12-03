// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';

vi.hoisted(() => {
  globalThis.localStorage = {
    getItem: vi.fn().mockReturnValue(null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(),
    length: 0
  };
});

import PlayerHistoryModal from './PlayerHistoryModal.vue';
import { useGameStore } from '../../../../core/domain/general/stores/game';
import { usePlayerStore, createEmptyCurrentGameHistory } from '../../../../core/domain/general/stores/player';
import { useUiStore } from '../../../../core/domain/general/stores/ui';

describe('PlayerHistoryModal.vue', () => {
  const { status } = useGameStore();
  const { currentGameHistory } = usePlayerStore();
  const { currentLanguage } = useUiStore();

  beforeEach(() => {
    status.value = 'waiting';
    currentLanguage.value = 'fr';
    currentGameHistory.value = createEmptyCurrentGameHistory('G1');
  });

  it('closes history modal and opens actions modal when clicking Adjust', async () => {
    const player = { id: 'p1', name: 'Alice', score: 5 };
    const wrapper = mount(PlayerHistoryModal, {
      props: {
        isOpen: true,
        player
      },
      global: {
        mocks: {
          $t: (key: string) => key
        },
        stubs: {
          Teleport: true
        }
      }
    });

    const adjustBtn = wrapper.find('#player-history-adjust-btn');
    expect(adjustBtn.exists()).toBe(true);
    expect(adjustBtn.attributes('disabled')).toBeUndefined();

    await adjustBtn.trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(wrapper.emitted('open-actions')?.[0]).toEqual([player]);
  });

  it('disables Adjust button when game is finished', () => {
    status.value = 'finished';
    const wrapper = mount(PlayerHistoryModal, {
      props: {
        isOpen: true,
        player: { id: 'p1', name: 'Alice', score: 5 }
      },
      global: {
        mocks: {
          $t: (key: string) => key
        },
        stubs: {
          Teleport: true
        }
      }
    });

    expect(wrapper.find('#player-history-adjust-btn').attributes('disabled')).toBeDefined();
  });

  it('formats manual adjustment time in 24h for French and 12h for English', async () => {
    const afternoonIso = new Date(2026, 11, 3, 15, 43, 0).toISOString();
    currentGameHistory.value = {
      gameId: 'G1',
      rounds: [],
      manualAdjustments: [
        {
          id: 'm1',
          timestamp: afternoonIso,
          playerId: 'p1',
          playerName: 'Alice',
          points: 2,
          scoreAfter: 2
        }
      ]
    };

    currentLanguage.value = 'fr';
    const wrapper = mount(PlayerHistoryModal, {
      props: {
        isOpen: true,
        player: { id: 'p1', name: 'Alice', score: 2 }
      },
      global: {
        mocks: {
          $t: (key: string) => key
        },
        stubs: {
          Teleport: true
        }
      }
    });

    expect(wrapper.text()).toContain('15:43');

    currentLanguage.value = 'en';
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('03:43 PM');
  });
});
