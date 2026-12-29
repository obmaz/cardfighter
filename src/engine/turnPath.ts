import type { GameState, TurnBonus } from '../types/game';

// A successful elemental card takes one edge. Free skills and prompts never
// move the cursor. The two bonus paths join before the fourth and final play.
export const TURN_PATH = {
  start: { normal: 'first', special: 'weakFirst' },
  first: { normal: 'second' },
  weakFirst: { normal: 'weakSecond' },
  second: { normal: 'spent', special: 'bonus' },
  weakSecond: { normal: 'bonus' },
  bonus: { normal: 'spent' },
  spent: {},
} as const;

export type TurnNode = keyof typeof TURN_PATH;

export function turnProgress({ roundPlays, boss }: Pick<GameState, 'roundPlays' | 'boss'>) {
  let node: TurnNode = 'start';
  let bonus: TurnBonus | null = null;
  const counts = { red: 0, green: 0, blue: 0 };
  for (const play of roundPlays) {
    const edge: { normal?: TurnNode; special?: TurnNode } = TURN_PATH[node];
    if (!edge.normal) break;
    const opener: boolean = node === 'start';
    if (edge.special && (opener ? play.color === boss.weaknessColor : play.finisher)) {
      bonus = opener ? '약점 선공' : '트리플 체인';
      node = edge.special;
    } else {
      node = edge.normal;
    }
    counts[play.color]++;
  }
  const limit = bonus ? 4 : 3;
  return { node, counts, bonus, limit, remaining: node === 'spent' ? 0 : limit - roundPlays.length };
}

// Each Abyss boss has an opening seal. Rotate it between rounds, never
// mid-combo (including when the boss changes phase). Lanterns are transparent.
const SEALS = {
  vainglory_core: ['red', 'blue', 'green'],
  kalos_prime: ['blue', 'red', 'green'],
  chronos_wyrm: ['green', 'blue', 'red'],
} as const;

export function abyssSeal(game: Pick<GameState, 'boss' | 'round' | 'roundPlays' | 'difficulty'>) {
  if (game.difficulty !== 'abyss') return null;
  const opening = SEALS[game.boss.id];
  const colors = opening.map((_, i) => opening[(game.round - 1 + i) % opening.length]);
  let matched = 0;
  for (const play of game.roundPlays) {
    // The three colors are distinct, so only the first can start a new match.
    if (play.color === colors[matched]) matched++;
    else matched = play.color === colors[0] ? 1 : 0;
    if (matched === colors.length) break;
  }
  return { colors, matched, complete: matched === colors.length };
}
