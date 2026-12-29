import { afterEach, expect, it, vi } from 'vitest';
import { getRuneById, loadRunes, rememberRune, RUNES, runeForCode } from '../runes';

afterEach(() => vi.unstubAllGlobals());

it('maps trimmed QR text to stable local cards without normalizing case or punctuation', () => {
  expect(runeForCode('  https://example.org/A\n').id).toBe('RUNE_16');
  expect(runeForCode('https://example.org/a').id).toBe('RUNE_24');
  expect(runeForCode('https://example.org/a?item=123').id).toBe('RUNE_18');
  expect(runeForCode('시리얼 🍎').id).toBe('RUNE_21');
  expect(['불꽃', '용', '별빛'].map(text => runeForCode(text).color)).toEqual(['red', 'green', 'blue']);
});

it('provides 24 unique shared skills with equal access to each element', () => {
  expect(new Set(RUNES.map(card => card.id)).size).toBe(24);
  expect(new Set(RUNES.map(card => card.name)).size).toBe(24);
  for (const color of ['red', 'green', 'blue']) {
    expect(RUNES.filter(card => card.color === color)).toHaveLength(8);
  }
  for (const card of RUNES) {
    expect(card.id).toMatch(/^RUNE_\d{2}$/);
    expect(getRuneById(card.id)).toBe(card);
    expect(card.seeker).toBe('shared');
    expect(card.power + card.diceCount * 2).toBeLessThanOrEqual(7);
  }
  expect(getRuneById('RUNE_25')).toBeUndefined();
});

it('keeps only discovered IDs, ignoring duplicates, broken records and arbitrary text', () => {
  vi.stubGlobal('window', {});
  let raw = JSON.stringify(['RUNE_01', 'RUNE_01', null, {}, 'RUNE_58', 'KD_KHOR_R01']);
  const setItem = vi.fn((_key: string, value: string) => { raw = value; });
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem });
  const qr = 'https://example.org/a?item=123';
  const card = runeForCode(qr);
  expect(rememberRune(qr)).toBe(false);
  expect(rememberRune(card.id)).toBe(true);
  expect(rememberRune(card.id)).toBe(false);
  expect(setItem).toHaveBeenCalledOnce();
  expect(JSON.parse(raw)).toEqual(['RUNE_01', 'RUNE_18']);
  expect(loadRunes()).toEqual([getRuneById('RUNE_01'), card]);
});
