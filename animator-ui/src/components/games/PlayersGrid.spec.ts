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

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key
  })
}));

vi.mock('../../firebase', () => ({
  db: {},
  auth: {},
  getServerTime: vi.fn().mockReturnValue(1000)
}));

import PlayersGrid from './PlayersGrid.vue';
import { usePlayerStore } from '../../core/domain/general/stores/player';
import { useGameStore } from '../../core/domain/general/stores/game';
import { syncResponseOrder, useGamePlayers } from '../../core/domain/games/useGamePlayers';

describe('PlayersGrid.vue text mode live correction & response order', () => {
  const { players, pendingPoints, pendingBonuses, autoCorrectResults, responseOrder } = usePlayerStore();
  const { gameSettings, currentStartTime } = useGameStore();

  beforeEach(() => {
    players.value = {};
    pendingPoints.value = {};
    pendingBonuses.value = {};
    autoCorrectResults.value = {};
    responseOrder.value = [];
    gameSettings.value = { mode: 'text', speedPoints: false, duration: 30, musicDuration: 15 };
    currentStartTime.value = 1000;
  });

  const mountGrid = (status: string) => {
    const { displayedPlayers } = useGamePlayers();
    return mount(PlayersGrid, {
      props: {
        players: displayedPlayers.value,
        gameMode: 'text',
        status
      },
      global: {
        mocks: {
          $t: (key: string) => key
        }
      }
    });
  };

  it('displays loading cards for players without answers while playing and no_answer while reviewing', async () => {
    players.value = {
      p1: { name: 'Alice', score: 0 },
      p2: { name: 'Bob', score: 0, currentGuess: { title: 'Song A', artist: 'Artist A', submittedAt: 2000 } }
    };
    syncResponseOrder(players.value);

    const { displayedPlayers } = useGamePlayers();
    const wrapper = mount(PlayersGrid, {
      props: {
        players: displayedPlayers.value,
        gameMode: 'text',
        status: 'playing'
      },
      global: {
        mocks: {
          $t: (key: string) => key
        }
      }
    });

    const cards = wrapper.findAll('h4');
    expect(cards.map(c => c.text())).toEqual(['Bob', 'Alice']);
    expect(wrapper.text()).toContain('Song A');
    expect(wrapper.text()).toContain('players_grid.waiting_answer');
    expect(wrapper.text()).not.toContain('players_grid.no_answer');

    // Can grade Bob directly during playing
    const bobButtons = wrapper.findAll('button');
    const correctBtn = bobButtons.find(b => b.text().includes('players_grid.correct_answer'));
    expect(correctBtn?.attributes('disabled')).toBeUndefined();
    await correctBtn?.trigger('click');
    expect(wrapper.emitted('award')?.[0]).toEqual(['p2', 1, false]);

    // Transitioning to reviewing changes Alice's loading card to no_answer without changing card order
    await wrapper.setProps({ status: 'reviewing' });
    expect(wrapper.findAll('h4').map(c => c.text())).toEqual(['Bob', 'Alice']);
    expect(wrapper.text()).toContain('players_grid.no_answer');
    expect(wrapper.text()).not.toContain('players_grid.waiting_answer');
  });

  it('orders answers by response arrival and always appends late answers at the end', async () => {
    players.value = {
      p1: { name: 'Alice', score: 0 },
      p2: { name: 'Bob', score: 0 },
      p3: { name: 'Charlie', score: 0 }
    };
    syncResponseOrder(players.value);

    const wrapper = mountGrid('playing');
    expect(wrapper.findAll('h4').map(c => c.text())).toEqual(['Alice', 'Bob', 'Charlie']);

    // Charlie answers first
    players.value = {
      ...players.value,
      p3: { name: 'Charlie', score: 0, currentGuess: { title: 'Track 1', artist: 'A1', submittedAt: 5000 } }
    };
    syncResponseOrder(players.value);
    const { displayedPlayers } = useGamePlayers();
    await wrapper.setProps({ players: displayedPlayers.value });
    expect(wrapper.findAll('h4').map(c => c.text())).toEqual(['Charlie', 'Alice', 'Bob']);

    // Alice answers second (even with an earlier client timestamp due to clock skew, it appends after Charlie)
    players.value = {
      ...players.value,
      p1: { name: 'Alice', score: 0, currentGuess: { title: 'Track 2', artist: 'A2', submittedAt: 4000 } }
    };
    syncResponseOrder(players.value);
    await wrapper.setProps({ players: displayedPlayers.value });
    expect(wrapper.findAll('h4').map(c => c.text())).toEqual(['Charlie', 'Alice', 'Bob']);

    // Bob answers last -> appended after Alice
    players.value = {
      ...players.value,
      p2: { name: 'Bob', score: 0, currentGuess: { title: 'Track 3', artist: 'A3', submittedAt: 6000 } }
    };
    syncResponseOrder(players.value);
    await wrapper.setProps({ players: displayedPlayers.value });
    expect(wrapper.findAll('h4').map(c => c.text())).toEqual(['Charlie', 'Alice', 'Bob']);
  });

  it('greys out priority sort toggle with tooltip while playing and enables it while reviewing', async () => {
    players.value = {
      p1: { name: 'Alice', score: 0, currentGuess: { title: 'Track 1', artist: 'A1', submittedAt: 1000 } }
    };
    const wrapper = mountGrid('playing');
    const toggleLabel = wrapper.find('label');
    const toggleInput = wrapper.find('input[type="checkbox"]');

    expect(toggleLabel.attributes('title')).toBe('players_grid.sort_uncorrected_disabled_tooltip');
    expect(toggleInput.attributes('disabled')).toBeDefined();

    await wrapper.setProps({ status: 'reviewing' });
    expect(toggleLabel.attributes('title')).toBeUndefined();
    expect(toggleInput.attributes('disabled')).toBeUndefined();
  });

  it('displays the full player name without ellipsis truncation', () => {
    players.value = {
      p1: { name: 'Super Long Player Name That Should Not Truncate', score: 3, currentGuess: { title: 'Track 1', artist: 'A1', submittedAt: 1000 } }
    };
    const wrapper = mountGrid('reviewing');
    const nameEl = wrapper.find('h4');
    expect(nameEl.text()).toBe('Super Long Player Name That Should Not Truncate');
    expect(nameEl.classes()).not.toContain('truncate');
    expect(nameEl.classes()).toContain('break-words');
  });
});
