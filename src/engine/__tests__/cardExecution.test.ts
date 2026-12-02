import { describe, expect, it } from 'vitest';
import {
  advanceGauntletStage, clearPendingColorChoice, createInitialGameState, declareExhaustion, scanCard,
} from '../combatEngine';

describe('card resolution', () => {
  it('keeps the chain intact until the player confirms the new color', () => {
    const main = scanCard(createInitialGameState(), 'KD_KHOR_R06').state;
    const pending = scanCard(main, 'KD_ASHA_DGB1').state;
    expect(clearPendingColorChoice(pending)).toEqual(main);
    expect(scanCard(pending, 'KD_KHOR_R03').state).toBe(pending);
    const next = scanCard(pending, 'KD_ASHA_DGB1', 'blue').state;
    expect(next.players[0].actedThisRound).toBe(true);
    expect(next.activeChain.ownerSlot).toBe(1);
    const explicit = scanCard(main, 'KD_KHOR_DRG1', 'green').state;
    expect(explicit.players[0].actedThisRound).toBe(true);
  });

  it('debits the owner of a physical card and refuses decks outside the party', () => {
    const main = scanCard(createInitialGameState(), 'KD_KHOR_R06').state;
    const next = scanCard(main, 'KD_KHOR_R02').state;
    expect(next.logs[0].isBoost).toBe(false);
    expect(next.players.map(p => p.cardsInHandEstimate)).toEqual([5, 7]);
    expect(scanCard(next, 'KD_ROLAND_B01').error).toBeTruthy();
    expect(declareExhaustion(next, 0).players[0].cardsInHandEstimate).toBe(6);
  });

  it('spends the charge of the player printed on a lantern', () => {
    const state = createInitialGameState();
    state.players.forEach(p => { p.lanternCharged = true; });
    const next = scanCard(state, 'KD_LANTERN_02').state;
    expect(next.players.map(p => p.lanternCharged)).toEqual([true, false]);
    expect(scanCard(next, 'KD_LANTERN_02').error).toBeTruthy();
  });
});

it('counts all shields broken by Melt and charges the Kalos lantern', () => {
  const state = createInitialGameState('kalos_prime', 'khor', 'asha', 'aegis_core');
  state.boss.primedElement = 'blue';
  state.boss.shields = { red: 2, green: 1, blue: 1 };
  const next = scanCard(state, 'KD_KHOR_R03').state;
  expect(next.stats.shieldsBroken).toBe(3);
  expect(next.stats.totalDamageDealt).toBe(4);
  expect(next.teamProtection).toBe(6);
  expect(next.players[0].lanternCharged).toBe(true);
  expect(next.boss.staggered).toBe(true);
});

it('records only remaining health on a lethal hit', () => {
  const state = createInitialGameState();
  state.boss.hp = 1;
  state.boss.shields.red = 0;
  expect(scanCard(state, 'KD_KHOR_R03').state.stats.maxSingleHit).toBe(1);
});

it('starts each gauntlet boss with its own grade inputs, logs and first boost', () => {
  let state = createInitialGameState('kalos_prime', 'khor', 'asha', 'chrono_dial', 'normal', true);
  state = declareExhaustion(state, 0);
  state = scanCard(state, 'KD_KHOR_R02').state;
  state = scanCard(state, 'KD_ASHA_R01').state;
  state = scanCard(state, 'KD_ASHA_G08').state;
  const next = advanceGauntletStage({ ...state, phase: 'victory' });
  expect(next.stats.totalDamageDealt).toBe(0);
  expect(next.stats.reactionsTriggered).toBe(0);
  expect(next.logs).toEqual([]);
  expect(next.boostedThisRound).toBe(false);
  expect(next.players[0].exhaustionCount).toBe(0);
  expect(next.players[0].cardsInHandEstimate).toBe(6);
  expect(next.gauntletTotalScore).toBeGreaterThan(0);
  expect(next.synergyGauge).toBe(state.synergyGauge);
});
