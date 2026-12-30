import type { BossState, GameState } from '../types/game';

export function isFinalRound({ round, maxRounds }: GameState) {
  return round >= maxRounds;
}

// A surviving team can still lose on time, even against a staggered boss.
export function losesAtTurnEnd(game: GameState, counter: number) {
  return game.phase !== 'victory' && (isFinalRound(game) || counter >= game.teamHp);
}

export function roundCounter(game: GameState) {
  return game.logs.find(entry => entry.round === game.round && entry.qrCode === 'BOSS_COUNTER');
}

export function estimateBossCounter(
  boss: BossState,
  teamProtection: number,
): { raw: number; absorbed: number; net: number; weakened: number } {
  if (boss.staggered) {
    return {
      raw: 0,
      absorbed: 0,
      net: 0,
      weakened: boss.counterWeakened,
    };
  }
  const remainingShieldSum =
    boss.shields.red + boss.shields.green + boss.shields.blue;
  const overheatBonus = boss.isOverheated ? 2 : 0;
  const stanceBonus =
    boss.id === 'chronos_wyrm' && boss.temporalStance === 'accelerate' ? 1 : 0;
  const challengePenalty = boss.challenges.reduce(
    (sum, ch) => sum + ch.penaltyDamage,
    0,
  );
  const raw = Math.max(
    0,
    boss.baseCounterAttack +
      remainingShieldSum +
      overheatBonus +
      stanceBonus +
      challengePenalty +
      boss.intent.bonusDamage -
      boss.counterWeakened,
  );
  const effectiveProtection = Math.max(
    0,
    teamProtection - boss.intent.pierceGuard,
  );
  const absorbed = Math.min(effectiveProtection, raw);
  const net = Math.max(0, raw - absorbed);

  return {
    raw,
    absorbed,
    net,
    weakened: boss.counterWeakened,
  };
}
