import { expect, it } from 'vitest';
import { getDeckSheets } from './PrintDeck';
import { CARDS, SEEKER_ROSTER } from '../data/cards';
import { createInitialGameState, scanCard } from '../engine/combatEngine';
import { turnProgress } from '../engine/turnPath';
import type { SeekerId } from '../types/game';

it('prints a complete starter sheet with a working chain for every possible party', () => {
  const ids = Object.keys(SEEKER_ROSTER) as SeekerId[];
  for (const a of ids) for (const b of ids) {
    let game = createInitialGameState('vainglory_core', a, b);
    const sheets = getDeckSheets(game.players, 'starter');
    expect(sheets).toHaveLength(1);
    const cards = sheets[0];
    expect(new Set(cards.map(card => card.id)).size).toBe(10);
    for (const slot of [0, 1]) {
      expect(cards.filter((_, i) => i % 2 === slot).map(c => c.color))
        .toEqual(['red', 'green', 'blue', 'colorless', 'lantern']);
    }
    for (const i of [0, 1, 7]) {
      const result = scanCard(game, cards[i].id, undefined, () => 0.99);
      expect(result.error).toBeUndefined();
      game = result.state;
    }
    expect(turnProgress(game).bonus).toBe('트리플 체인');
  }
});

it('paginates the active party and full collection without gaps or extra cards', () => {
  const { players } = createInitialGameState();
  expect(getDeckSheets(players, 'party').map(cards => cards.length)).toEqual([10, 10, 10, 8]);
  const sheets = getDeckSheets(players, 'all');
  expect(sheets.map(cards => cards.length)).toEqual([10, 10, 10, 10, 10, 6]);
  expect(sheets.flat()).toEqual(CARDS);
});
