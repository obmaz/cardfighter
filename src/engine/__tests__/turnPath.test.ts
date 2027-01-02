import { expect, it } from 'vitest';
import { TURN_PATH, turnProgress, type TurnNode } from '../turnPath';
import {
  applyAiCardAction, clearPendingColorChoice, createInitialGameState, resolveBossCounterPhase,
  scanCard, startNextRound, triggerSynergyUltimate,
} from '../combatEngine';
import { canUseScanner, ELEMENTS, quickCard } from '../battleHand';
import { computeRaidGrade } from '../raidCodex';
import { GAUNTLET_ORDER } from '../../data/bosses';
import type { GameState, SeekerId } from '../../types/game';

const blank = () => 0.99;
const hit = (game: GameState, code: string) => {
  const result = scanCard(game, code, undefined, blank);
  expect(result.error).toBeUndefined();
  return result.state;
};

it('has only finite paths, converging on the spent node in 3 or 4 plays', () => {
  const visited = new Set<string>();
  function inspect(node: TurnNode, path: TurnNode[]): number[] {
    expect(path).not.toContain(node);
    visited.add(node);
    const next = Object.values(TURN_PATH[node]) as TurnNode[];
    if (!next.length) {
      expect(node).toBe('spent');
      return [path.length];
    }
    return next.flatMap(n => inspect(n, [...path, node]));
  }
  expect(inspect('start', []).sort()).toEqual([3, 4, 4]);
  expect(visited.size).toBe(Object.keys(TURN_PATH).length);
});

it('counts only resolved cards and preserves pending prompts on invalid actions', () => {
  const initial = createInitialGameState();
  initial.synergyGauge = 100;
  const pending = hit(initial, 'KD_KHOR_W01');
  expect(turnProgress(pending).remaining).toBe(3);
  expect(triggerSynergyUltimate(pending).state).toBe(pending);
  expect(resolveBossCounterPhase(pending)).toBe(pending);
  expect(clearPendingColorChoice(pending)).toEqual(initial);
  const resolved = scanCard(pending, 'KD_KHOR_W01', 'green', blank).state;
  expect(turnProgress(resolved).remaining).toBe(2);
  expect(scanCard(resolved, 'KD_MISSING').state).toBe(resolved);
  expect(scanCard(resolved, '   ').state).toBe(resolved);
});

it('enforces a shared budget for QR, vision and quick cards while preserving free skills and reset', () => {
  let state = ['KD_KHOR_R01', 'KD_ASHA_G08', 'KD_KHOR_B01'].reduce(hit, createInitialGameState());
  expect(turnProgress(state).remaining).toBe(0);
  expect(state.boss.isUnstable && state.boss.staggered).toBe(true);
  for (const code of ['KD_ASHA_G08', 'KD_KHOR_W01', 'another card']) {
    expect(scanCard(state, code).state).toBe(state);
    expect(scanCard(state, code).error).toContain('모두');
  }
  expect(applyAiCardAction(state, {
    cardName: 'a', color: 'red', damage: 6, guard: 1, skillTitle: 'b',
    disruptChallenge: false, specialNote: '', battleCry: '',
  }).state).toBe(state);
  state = hit(state, 'KD_LANTERN_01');
  expect(state.logs[0].damageDealt).toBe(12);
  state = triggerSynergyUltimate(state).state;
  expect(state.logs[0].damageDealt).toBe(10);
  expect(turnProgress(state).remaining).toBe(0);
  const next = startNextRound(resolveBossCounterPhase(state));
  expect(turnProgress(next).remaining).toBe(3);
  expect(next.boss.weaknessColor).toBe('blue');
});

it('keeps continuous scanning available for a free lantern, then stops until the next turn', () => {
  const initial = createInitialGameState();
  expect(canUseScanner(initial)).toBe(true);
  const charged = ['KD_KHOR_R01', 'KD_ASHA_G08', 'KD_KHOR_B01'].reduce(hit, initial);
  expect(turnProgress(charged).remaining).toBe(0);
  expect(canUseScanner(charged)).toBe(true);
  expect(canUseScanner(resolveBossCounterPhase(charged))).toBe(false);
  const spent = hit(charged, 'KD_LANTERN_01');
  expect(canUseScanner(spent)).toBe(false);
  expect(canUseScanner(startNextRound(resolveBossCounterPhase(spent)))).toBe(true);
});

it('grants at most one extra action for a triple chain, a weakness opener or both', () => {
  for (const weak of [null, 'red'] as const) {
    const initial = createInitialGameState();
    initial.boss.weaknessColor = weak;
    let game = ['KD_KHOR_R01', 'KD_ASHA_R01', 'KD_ASHA_R02'].reduce(hit, initial);
    expect(game.logs.map(log => log.earnedBonus)).toEqual(weak
      ? [undefined, undefined, '약점 선공'] : ['트리플 체인', undefined, undefined]);
    expect(turnProgress(game)).toMatchObject({ node: 'bonus', limit: 4, remaining: 1 });
    game = hit(game, 'KD_KHOR_B01');
    expect(turnProgress(game).node).toBe('spent');
    expect(scanCard(game, 'KD_KHOR_R01').state).toBe(game);
  }
  const late = createInitialGameState();
  late.boss.weaknessColor = 'green';
  expect(turnProgress(hit(hit(late, 'KD_KHOR_R01'), 'KD_ASHA_G08')).limit).toBe(3);
});

it('maps ordinary scans locally and never stores QR content in game state', () => {
  const code = 'https://example.org/CaseSensitive?item=Aa';
  const game = hit(createInitialGameState(), code);
  expect(game.logs[0].qrCode).toMatch(/^RUNE_/);
  expect(JSON.stringify(game)).not.toContain(code);
  expect(hit(createInitialGameState(), game.logs[0].qrCode)).toEqual(game);
});

it('always deals usable, matching quick cards and offers the partner chain for all parties', () => {
  const seekers: SeekerId[] = ['khor', 'asha', 'roland'];
  for (const first of seekers) for (const second of seekers) for (const color of ELEMENTS) {
    let game = createInitialGameState('vainglory_core', first, second);
    for (let i = 0; i < 3; i++) {
      const choice = quickCard(game, color);
      expect(choice.card.color).toBe(color);
      expect(choice.boost).toBe(i > 0);
      game = hit(game, choice.card.id);
    }
    expect(turnProgress(game).remaining).toBe(1);
  }
});

it('allows each standard boss to be beaten with the visible hand even with blank dice', () => {
  for (const id of GAUNTLET_ORDER) {
    let game = createInitialGameState(id);
    while (game.phase === 'coop_turn') {
      const first = game.boss.weaknessColor;
      const sequence = id === 'kalos_prime' ? ['blue', 'red', 'green'] as const : ELEMENTS;
      for (const color of first ? [first, ...sequence] : sequence) {
        game = hit(game, quickCard(game, color).card.id);
        if (game.phase === 'victory') break;
        for (const player of game.players) {
          if (player.lanternCharged) game = hit(game, `KD_LANTERN_0${player.slot + 1}`);
        }
        if (game.synergyGauge === 100) game = triggerSynergyUltimate(game).state;
        if (game.boss.hp <= 0) break;
      }
      game = startNextRound(resolveBossCounterPhase(game));
    }
    expect(game.phase, id).toBe('victory');
    expect(computeRaidGrade(game).score).toBeGreaterThan(0);
  }
});

it('requires the displayed Abyss order, preserves partial progress across lanterns and rotates each round', () => {
  let core = createInitialGameState('vainglory_core', 'khor', 'asha', 'prism_lens', 'abyss');
  const wrong = ['KD_KHOR_R10', 'KD_ASHA_G08', 'KD_KHOR_B01'].reduce(hit, core);
  expect(wrong.boss.shields).toEqual({ red: 0, green: 0, blue: 0 });
  expect(wrong.boss.staggered).toBe(false);
  core = ['KD_KHOR_R10', 'KD_KHOR_B01', 'KD_ASHA_G08'].reduce(hit, core);
  expect(core.boss.staggered).toBe(true);
  core = startNextRound(resolveBossCounterPhase(core));
  expect(core.boss.staggered).toBe(false);
  core = ['KD_KHOR_B01', 'KD_ASHA_G08', 'KD_KHOR_R10'].reduce(hit, core);
  expect(core.boss.staggered).toBe(true);
  let kalos = createInitialGameState('kalos_prime', 'khor', 'roland', 'prism_lens', 'abyss');
  kalos = ['KD_ROLAND_B10', 'KD_LANTERN_02', 'KD_KHOR_R01', 'KD_KHOR_G02'].reduce(hit, kalos);
  expect(kalos.boss.staggered).toBe(true);
});
