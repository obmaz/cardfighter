import { expect, it, vi } from 'vitest';
import { battleTip, ELEMENTS, forecastCard, hitSummary, quickCard, upcomingWeakness } from '../battleHand';
import * as engine from '../combatEngine';
import { createInitialGameState, resolveBossCounterPhase, scanCard, startNextRound } from '../combatEngine';

it('warns before using charged synergy at the end of a turn without changing the battle', () => {
  const game = createInitialGameState();
  game.boss.shields = { red: 0, green: 0, blue: 3 };
  game.boss.hp = 30;
  game.synergyGauge = 100;
  game.roundPlays = Array.from({ length: 3 }, () => ({ color: 'red', finisher: false }));
  const before = structuredClone(game);
  expect(battleTip(game)).toContain('각성 · 종료 시 반격 5 → 14');
  expect(game).toEqual(before);
  game.boss.staggered = true;
  expect(battleTip(game)).not.toContain('각성');
});

it('splits shield and health before awakening, even when shields regenerate', () => {
  const game = createInitialGameState();
  game.boss.hp = 26;
  const next = scanCard(game, quickCard(game, 'red').card.id, undefined, () => .6).state;
  expect(next.boss.phase).toBe(2);
  expect(hitSummary(next.logs[0])).toBe('보호막 4 · 본체 3');
  expect(next.stats.totalDamageDealt).toBe(7);
});

it('counts all shields hit by melt without attributing damage to a sealed boss', () => {
  const game = createInitialGameState('kalos_prime');
  game.boss.primedElement = 'blue';
  game.boss.shields = { red: 2, green: 1, blue: 1 };
  const next = scanCard(game, 'KD_KHOR_R03').state;
  expect(hitSummary(next.logs[0])).toBe('보호막 4 · 본체 0');
  expect(hitSummary(scanCard(next, 'KD_ASHA_R01').state.logs[0])).toBe('무적 · 랜턴 필요');
});

it('forecasts every possible die bonus without changing the actual hand or dice', () => {
  const game = createInitialGameState();
  const before = structuredClone(game);
  expect(forecastCard(game, 'red')).toMatchObject({ shield: '4', body: '1–3', counter: '7' });
  expect(game).toEqual(before);
  game.boss.hp = 2;
  expect(forecastCard(game, 'red')).toMatchObject({ body: '1–2', effect: '처치 가능', danger: true });
  game.boss.hp = 1;
  expect(forecastCard(game, 'red')).toMatchObject({ counter: '0', effect: '확정 처치', danger: false });
});

it('prepares each hand slot only once across all forecast rolls', () => {
  const game = createInitialGameState();
  const prepare = vi.spyOn(engine, 'prepareScan');
  try {
    for (const color of ELEMENTS) forecastCard(game, color);
    expect(prepare).toHaveBeenCalledTimes(ELEMENTS.length);
  } finally {
    prepare.mockRestore();
  }
});

it('includes awakening penalties when only some rolls cross the phase threshold', () => {
  const game = createInitialGameState();
  game.boss.hp = 27;
  const forecast = forecastCard(game, 'red');
  expect(forecast.counter).toBe('7–19');
});

it('previews exactly the next weakness at the counter, except on the last round', () => {
  const game = createInitialGameState();
  expect(upcomingWeakness(game)).toBeNull();
  const counter = resolveBossCounterPhase(scanCard(game, 'KD_KHOR_R03').state);
  expect(upcomingWeakness(counter)).toBe('blue');
  expect(upcomingWeakness(counter)).toBe(startNextRound(counter).boss.weaknessColor);
  expect(upcomingWeakness({ ...counter, round: game.maxRounds })).toBeNull();
});
