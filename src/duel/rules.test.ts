import { expect, it } from 'vitest';
import { activePlayer, createDuel, duelReducer, findTurningPoint, PATTERNS, resolveClash,
  type Duel, type Pattern } from './rules';

function hit(game: Duel, key: string) {
  return duelReducer(game, { type: 'hit', player: activePlayer(game), target: key === 'C' ? 'core' : 'fist' });
}
function play(pattern: Pattern, taps: string, mode: Duel['mode'] = 'solo') {
  let game = createDuel(mode, pattern);
  for (const key of taps) {
    game = hit(game, key);
    while (game.phase === 'impact' || game.phase === 'lantern') {
      game = duelReducer(game, { type: 'settle' });
    }
  }
  return game;
}

it('leaves one HP on the first greedy loss and changes the timing of the winning strike', () => {
  const loss = play(PATTERNS[0], 'CFCCCC');
  expect(loss).toMatchObject({ phase: 'defeat', team: 0, boss: 1 });
  expect(findTurningPoint(loss)).toBe(3);
  for (const [index, mid, end] of [[0, true, true], [1, false, true], [2, true, false]] as const) {
    expect(play(PATTERNS[index], 'CFCFCC').phase === 'victory').toBe(mid);
    expect(play(PATTERNS[index], 'CFCCCF').phase === 'victory').toBe(end);
  }
});

it('reflects the original swing, applies awakening once, and checks lethal damage before countering', () => {
  const once = resolveClash({ team: 2, boss: 12 }, 4, 'fist', 'fist');
  expect(once).toMatchObject({ attack: 4, boss: 8, hurt: 0, awakening: true });
  expect(resolveClash(once, 2, 'core', 'fist')).toMatchObject({ hurt: 0, awakening: false });
  expect(resolveClash({ team: 1, boss: 6 }, 4, 'core', 'core')).toMatchObject({ boss: 0, team: 1, hurt: 0 });
});

it('locks the other player and impacts, preserves replay roles and rotates the next opener', () => {
  let state = createDuel('coop');
  const order = [];
  for (const key of 'CFCFCC') {
    const player = activePlayer(state);
    order.push(player);
    expect(duelReducer(state, { type: 'hit', player: player === 1 ? 2 : 1, target: 'core' })).toBe(state);
    state = hit(state, key);
    if (state.phase === 'impact') {
      expect(hit(state, 'C')).toBe(state);
      state = duelReducer(state, { type: 'settle' });
    }
  }
  expect(order).toEqual([1,2,2,1,1,2]);
  expect(state.phase).toBe('lantern');
  expect(hit(state, 'C')).toBe(state);
  state = duelReducer(state, { type: 'settle' });
  expect(duelReducer(state, { type: 'retry' })).toEqual(createDuel('coop'));
  expect(duelReducer(state, { type: 'next' })).toEqual(createDuel('coop', PATTERNS[1], 2));
  const early = play(PATTERNS[0], 'CCCC');
  expect(early.phase).toBe('defeat');
  expect(duelReducer(early, { type: 'next' })).toBe(early);
  expect(findTurningPoint(early)).toBeNull();
});

it('checks all 1,728 input paths, including every suggested one-hit reversal', () => {
  expect(new Set(PATTERNS.map(p => p.join(''))).size).toBe(27);
  let wins = 0, finalLosses = 0, reversals = 0;
  for (const pattern of PATTERNS) {
    const before = wins;
    for (let i = 0; i < 64; i++) {
      const taps = i.toString(2).padStart(6, '0').replaceAll('0','C').replaceAll('1','F');
      const game = play(pattern, taps);
      const coop = play(pattern, taps, 'coop');
      expect(coop.phase).toBe(game.phase);
      if (game.phase === 'victory') wins++;
      else if (game.history.length === 3) finalLosses++;
      const flip = findTurningPoint(game);
      if (flip === null) continue;
      reversals++;
      const next = taps.slice(0, flip) + (taps[flip] === 'F' ? 'C' : 'F') + taps.slice(flip + 1);
      expect(play(pattern, next).phase).toBe('victory');
    }
    expect(wins).toBeGreaterThan(before);
  }
  expect({ wins, finalLosses, reversals }).toEqual({ wins: 284, finalLosses: 880, reversals: 503 });
});
