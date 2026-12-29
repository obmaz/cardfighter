import { expect, it, vi } from 'vitest';
import { favoriteCards, filterDeck, loadFavorites, toggleFavorite } from '../deckFilter';
import { getCardsForSeeker } from '../../data/cards';
import { RUNES } from '../runes';

it('filters by playable color, including dual and wild cards, in the current deck only', () => {
  const cards = getCardsForSeeker('khor');
  const ids = filterDeck(cards, '', 'green').map(c => c.id);
  expect(ids).toContain('KD_KHOR_DRG1');
  expect(ids).toContain('KD_KHOR_W01');
  expect(ids).not.toContain('KD_KHOR_R01');
  expect(filterDeck(cards, 'kd_khor_r02  방어', null)[0].name).toBe('용광로 방패막');
  expect(filterDeck(cards, '  태양망치  ', 'blue')).toEqual([]);
  expect(filterDeck(cards, '', null)).toBe(cards);
});

it('matches discovered skills, rune names and guard keywords', () => {
  expect(filterDeck(RUNES, '봄비', 'green')).toHaveLength(1);
  const ai = { cardName: '불꽃', id: 'beam', color: 'red' as const, skillTitle: '장벽', guard: 2,
    damage: 3, specialNote: '', battleCry: '', disruptChallenge: false, timesUsed: 1, lastSeenAt: '2026' };
  expect(filterDeck([ai], '불꽃 장벽 보호', 'red')).toEqual([ai]);
});

it('remembers only valid favorites, scoped to the party and discovered runes', () => {
  let raw = JSON.stringify(['KD_KHOR_R01', 'RUNE_01', null, 'KD_KHOR_R01', 'unknown']);
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } });
  try {
    const ids = loadFavorites();
    expect(ids).toEqual(['KD_KHOR_R01', 'RUNE_01']);
    expect(favoriteCards(ids, ['asha', 'roland'], [])).toEqual([]);
    const pinned = toggleFavorite(ids, 'KD_LANTERN_02');
    expect(loadFavorites()).toEqual(pinned);
    expect(favoriteCards(pinned, ['asha', 'roland'], [RUNES[0]]).map(c => c.id))
      .toEqual(['KD_LANTERN_02', 'RUNE_01']);
    expect(toggleFavorite(pinned, 'KD_LANTERN_02')).toEqual(ids);
    expect(toggleFavorite(ids, 'https://example.org/private')).toEqual(ids);
    expect(loadFavorites()).toEqual(ids);
  } finally { vi.unstubAllGlobals(); }
});
