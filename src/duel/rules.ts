export type Target = 'core' | 'fist';
export type Player = 1 | 2;
type Power = 1 | 2 | 4;
export type Pattern = readonly [Power, Power, Power];

// Teach timing by moving one heavy blow, then introduce reflection.
export const PATTERNS: readonly Pattern[] = [
  [2,1,1], [2,1,2], [2,2,1], [2,1,4], [1,4,1], [4,1,2],
  [1,2,1], [4,2,1], [1,1,4], [2,4,2], [1,2,2], [4,1,4],
  [2,2,2], [1,4,4], [4,2,2], [1,1,1], [2,4,1], [4,4,2],
  [1,1,2], [4,2,4], [2,2,4], [4,1,1], [1,4,2], [4,4,1],
  [1,2,4], [2,4,4], [4,4,4],
];

export const BOSS_HP = 16;
export const TEAM_HP = 4;
export const AWAKEN_AT = 8;
export const LANTERN = 6;

interface Vitals { boss: number; team: number }

interface Clash extends Vitals {
  first: Target;
  second: Target;
  attack: number;
  hurt: number;
  awakening: boolean;
}

export interface Duel extends Vitals {
  mode: 'solo' | 'coop';
  pattern: Pattern;
  opener: Player;
  first: Target | null;
  history: Clash[];
  phase: 'aim' | 'impact' | 'lantern' | 'victory' | 'defeat';
}

export function createDuel(mode: Duel['mode'], pattern = PATTERNS[0], opener: Player = 1): Duel {
  return { mode, pattern, opener, team: TEAM_HP, boss: BOSS_HP, first: null, history: [], phase: 'aim' };
}

export function activePlayer(game: Duel): Player {
  if (game.mode === 'solo') return 1;
  const swap = (game.history.length + Number(!!game.first)) % 2;
  return swap ? (game.opener === 1 ? 2 : 1) : game.opener;
}

// Previews, actual hits and the post-match review all use this same resolution.
export function resolveClash(hp: Vitals, power: Power, first: Target, second: Target): Clash {
  const split = first !== second;
  const reflect = !split && first === 'fist';
  const attack = reflect ? power : split ? 3 : 6;
  const boss = Math.max(0, hp.boss - attack);
  const awakening = hp.boss > AWAKEN_AT && boss > 0 && boss <= AWAKEN_AT;
  const hurt = !boss || reflect ? 0 : Math.max(0, power + (awakening ? 2 : 0) - (split ? 2 : 0));
  return { boss, team: Math.max(0, hp.team - hurt), first, second, attack, hurt, awakening };
}

type Action =
  | { type: 'hit'; player: Player; target: Target }
  | { type: 'settle' | 'retry' | 'next' };

export function duelReducer(game: Duel, action: Action): Duel {
  switch (action.type) {
    case 'hit': {
      if (game.phase !== 'aim' || activePlayer(game) !== action.player) return game;
      if (!game.first) return { ...game, first: action.target };
      const result = resolveClash(game, game.pattern[game.history.length], game.first, action.target);
      return { ...game, first: null, history: [...game.history, result],
        team: result.team, boss: result.boss, phase: 'impact' };
    }
    case 'settle':
      if (game.phase === 'lantern') {
        return { ...game, phase: game.boss === 0 ? 'victory' : 'defeat' };
      }
      if (game.phase !== 'impact') return game;
      if (!game.boss) return { ...game, phase: 'victory' };
      if (!game.team) return { ...game, phase: 'defeat' };
      if (game.history.length < game.pattern.length) return { ...game, phase: 'aim' };
      return { ...game, phase: 'lantern', boss: Math.max(0, game.boss - LANTERN) };
    case 'retry':
      if (game.phase !== 'victory' && game.phase !== 'defeat') return game;
      return createDuel(game.mode, game.pattern, game.opener);
    case 'next': {
      if (game.phase !== 'victory') return game;
      const current = PATTERNS.findIndex(p => p.every((power, i) => power === game.pattern[i]));
      const next = (current + 1) % PATTERNS.length;
      return createDuel(game.mode, PATTERNS[next], game.opener === 1 ? 2 : 1);
    }
  }
}

// Never invent a move the player didn't make. Only compare completed six-hit fights.
export function findTurningPoint(game: Duel): number | null {
  if (game.phase !== 'defeat' || game.history.length !== game.pattern.length) return null;
  const taps = game.history.flatMap(({ first, second }) => [first, second]);
  // Prefer a chance to pull back the second hit of a pair, or to take a risk if we survived.
  for (const target of game.team ? ['fist', 'core'] : ['core', 'fist']) {
    for (const i of [1, 0, 3, 2, 5, 4]) {
      if (taps[i] !== target) continue;
      const changed = taps.slice();
      changed[i] = target === 'core' ? 'fist' : 'core';
      let hp: Vitals = { team: TEAM_HP, boss: BOSS_HP };
      for (let j = 0; j < game.pattern.length && hp.team && hp.boss; j++) {
        hp = resolveClash(hp, game.pattern[j], changed[j * 2], changed[j * 2 + 1]);
      }
      if (hp.team && hp.boss <= LANTERN) return i;
    }
  }
  return null;
}
