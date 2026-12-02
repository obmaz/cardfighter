import { afterEach, expect, it, vi } from 'vitest';
import { loadAiConfig } from '../../ai/visionAgent';
import { clearAiGrimoire, loadAiGrimoire, recordAiCardToGrimoire } from '../aiGrimoire';
import { loadRaidCodex } from '../raidCodex';

afterEach(() => vi.unstubAllGlobals());

const action = { cardName: 'test', color: 'blue' as const, skillTitle: 'ice', damage: 4,
  guard: 1, disruptChallenge: false, specialNote: '', battleCry: '' };

it('keeps valid entries beside corrupt records and supports codices predating difficulty', () => {
  vi.stubGlobal('window', {});
  const card = { ...action, id: 'blue:test', lastSeenAt: '2024', timesUsed: 1 };
  const record = { bossId: 'kalos_prime', clears: 1, bestRank: 'A', bestRounds: 2,
    bestScore: 82, updatedAt: '2024', lastRelicId: 'aegis_core' };
  const data: Record<string, unknown> = { aetheria_ai_grimoire_v1: [null, card, { ...card, damage: 'no' }],
    aetheria_raid_codex_v1: { kalos_prime: record, vainglory_core: { bestDifficulty: 3 } },
    kinfire_ai_config_v1: { mode: 'gemini', geminiApiKey: 5, localModel: 'custom' } };
  vi.stubGlobal('localStorage', { getItem: (key: string) => JSON.stringify(data[key]) });
  expect(loadAiGrimoire()).toEqual([card]);
  expect(loadRaidCodex()).toEqual({ kalos_prime: record });
  expect(loadAiConfig()).toMatchObject({ mode: 'gemini', geminiApiKey: '', localModel: 'custom' });
});

it('can record, reuse and clear cards with browser storage unavailable', () => {
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', undefined);
  expect(recordAiCardToGrimoire(action, false)[0].timesUsed).toBe(0);
  recordAiCardToGrimoire(action);
  expect(recordAiCardToGrimoire(action)[0].timesUsed).toBe(2);
  clearAiGrimoire();
  expect(loadAiGrimoire()).toEqual([]);
});
