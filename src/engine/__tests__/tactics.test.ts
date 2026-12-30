import { expect, it, vi } from 'vitest';
import { battleTip, findRescue, forecastPlay, reviewScan } from '../battleHand';
import {
  createInitialGameState, declareExhaustion, prepareScan, proceedToMaintenance,
  resolveBossCounterPhase, scanCard, startNextRound,
} from '../combatEngine';
import { roundCounter } from '../roundRules';
import { CARD_BY_ID } from '../../data/cards';

it('keeps the counter damage after exhaustion and never reports a previous round', () => {
  const play = scanCard(createInitialGameState(), 'KD_KHOR_R01', undefined, () => .99).state;
  const maintenance = proceedToMaintenance(resolveBossCounterPhase(play));
  const exhausted = declareExhaustion(maintenance, 0);
  expect(exhausted.logs[0].qrCode).toBe('EXHAUSTION');
  expect(exhausted.teamHp).toBe(2);
  expect(roundCounter(exhausted)?.damageDealt).toBe(7);
  expect(battleTip(exhausted)).toContain('반격 피해 7');
  expect(roundCounter(startNextRound(exhausted))).toBeUndefined();
});

it('distinguishes a full block from a stagger after maintenance', () => {
  const blocked = createInitialGameState();
  blocked.teamProtection = 99;
  const tip = () => battleTip(declareExhaustion(proceedToMaintenance(resolveBossCounterPhase(blocked)), 0));
  expect(tip()).toBe('완벽 방어!');
  blocked.boss.staggered = true;
  expect(tip()).toContain('그로기');
});

it('warns on a final-round timeout even when all counter damage is absorbed', () => {
  const state = createInitialGameState();
  state.teamProtection = 99;
  const card = CARD_BY_ID.KD_KHOR_R01;
  expect(forecastPlay(state, card, 'red')).toMatchObject({ danger: false, counter: '0' });
  state.round = state.maxRounds;
  expect(forecastPlay(state, card, 'red')).toMatchObject({ danger: true, counter: '0' });
  const next = scanCard(state, card.id, undefined, () => .99).state;
  expect(startNextRound(resolveBossCounterPhase(next))).toMatchObject({ teamHp: 10, phase: 'defeat' });
  state.boss.staggered = true;
  expect(forecastPlay(state, card, 'red')).toMatchObject({ danger: true, counter: '0' });
  expect(findRescue(state)).toBeUndefined();
});

it('distinguishes an uncertain final-round kill from a guaranteed win', () => {
  const state = createInitialGameState();
  state.round = state.maxRounds;
  state.teamProtection = 99;
  state.boss.hp = 2;
  const forecast = () => forecastPlay(state, CARD_BY_ID.KD_KHOR_R01, 'red');
  expect(forecast()).toMatchObject({ effect: '처치 가능', danger: true });
  state.boss.hp = 1;
  expect(forecast()).toMatchObject({ effect: '확정 처치', danger: false });
});

it('only returns the mapped skill on review, with no real roll or state change', () => {
  const state = createInitialGameState();
  const before = structuredClone(state);
  const random = vi.spyOn(Math, 'random');
  try {
    const raw = 'https://example.org/A';
    const reviewed = reviewScan(state, raw);
    expect(reviewed).toMatchObject({ card: { id: 'RUNE_16' } });
    expect(JSON.stringify(reviewed)).not.toContain(raw);
    expect(reviewScan(state, 'KD_INCORRECT')).toHaveProperty('error');
    expect(reviewScan(state, 'KD_ROLAND_B01')).toHaveProperty('error');
    expect(reviewScan(state, 'KD_LANTERN_01')).toHaveProperty('error');
    expect(state).toEqual(before);
    expect(random).not.toHaveBeenCalled();
  } finally { random.mockRestore(); }
});

it('previews a pending colorless card per element without picking a color', () => {
  const pending = scanCard(createInitialGameState(), 'KD_KHOR_W01').state;
  const card = pending.pendingColorChoice!.card;
  expect(forecastPlay(pending, card, 'red')).toMatchObject({ body: '0–1', shield: '3–4', counter: '5–6' });
  expect(forecastPlay(pending, card, 'green')).toMatchObject({ body: '1–3', shield: '2', counter: '7' });
  expect(pending.logs).toEqual([]);
  expect(findRescue(pending)).toBeUndefined();
});

it('replays rolls independently from the same pending choice, including a phase change', () => {
  const initial = createInitialGameState();
  initial.boss.hp = 26;
  const pending = scanCard(initial, 'KD_KHOR_W01').state;
  const before = structuredClone(pending);
  const play = prepareScan(pending, 'KD_KHOR_W01', 'red');
  if (!('roll' in play)) throw new Error('Expected a playable card');
  const blank = play.roll(() => .99);
  const wild = play.roll(() => .6);
  expect(blank.boss.phase).toBe(1);
  expect(wild.boss.phase).toBe(2);
  expect(play.roll(() => .99)).toEqual(blank);
  expect(wild).toEqual(scanCard(pending, 'KD_KHOR_W01', 'red', () => .6).state);
  expect(pending).toEqual(before);
});

it('prevents a rejected card from forecasting the previous hit', () => {
  const state = scanCard(createInitialGameState(), 'KD_KHOR_R01').state;
  expect(forecastPlay(state, CARD_BY_ID.KD_LANTERN_02, 'lantern'))
    .toMatchObject({ disabled: true, body: '–', counter: '–', lethal: false });
  expect(reviewScan(state, 'KD_LANTERN_02')).toEqual({ error: scanCard(state, 'KD_LANTERN_02').error });
});

it('only promises survival if the worst case roll survives', () => {
  const state = createInitialGameState();
  expect(findRescue(state)).toMatchObject({ id: 'KD_KHOR_R01', minHp: 3, lethal: false });
  state.boss.hp = 27;
  expect(findRescue(state)?.id).not.toBe('KD_KHOR_R01');
  state.teamHp = 1;
  expect(findRescue(state)).toBeUndefined();
});

it('considers free finishers after the hand is spent and requires a kill on the last round', () => {
  const state = createInitialGameState();
  state.round = state.maxRounds;
  expect(findRescue(state)).toBeUndefined();
  state.roundPlays = Array.from({ length: 3 }, () => ({ color: 'red', finisher: false }));
  state.boss.hp = 12;
  state.players[0].lanternCharged = true;
  expect(findRescue(state)).toMatchObject({ id: 'KD_LANTERN_01', lethal: true });
  expect(battleTip(state)).toContain('랜턴으로 확정 처치');
  expect(forecastPlay(state, CARD_BY_ID.KD_LANTERN_01, 'lantern').counter).toBe('0');
  state.players[0].lanternCharged = false;
  state.synergyGauge = 100;
  expect(findRescue(state)).toBeUndefined();
  state.boss.hp = 10;
  expect(findRescue(state)).toMatchObject({ id: 'SYNERGY_ULTIMATE', lethal: true });
  expect(battleTip(state)).toContain('공명으로 확정 처치');
});
