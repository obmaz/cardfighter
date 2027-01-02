import { CARDS, CARD_BY_ID } from '../data/cards';
import { pickNextRoundWeakness } from '../data/bosses';
import type { BaseColor, CardDef, GameState, ScanLogEntry } from '../types/game';
import { prepareScan, resolveElementalReaction, triggerSynergyUltimate } from './combatEngine';
import { estimateBossCounter, isFinalRound, losesAtTurnEnd, roundCounter } from './roundRules';
import { abyssSeal, turnProgress } from './turnPath';

export const ELEMENTS = ['red', 'green', 'blue'] as const;
export const COLOR_NAMES = { red: '빨강', green: '초록', blue: '파랑', lantern: '랜턴' };

// A charged lantern is still playable after the last elemental card.
export function canUseScanner(game: GameState, turn = turnProgress(game)) {
  return game.phase === 'coop_turn' && (turn.remaining > 0 || game.players.some(p => p.lanternCharged));
}

export function hitSummary(hit: ScanLogEntry) {
  const shield = hit.shieldDamage ?? 0;
  if (!hit.damageDealt) return '무적 · 랜턴 필요';
  return shield ? `보호막 ${shield} · 본체 ${hit.damageDealt - shield}` : `본체 ${hit.damageDealt}`;
}

// Offer one real, single-color card for each shield. After a main hit the
// matching slot deals from the partner's deck, so two taps can finish a chain.
export function quickCard(game: GameState, color: BaseColor) {
  const chain = game.activeChain;
  const boost = chain.resolvedColor === color && chain.boostCards.length < 2;
  const ally = game.players[chain.ownerSlot === 0 ? 1 : 0];
  const owner = boost ? ally : game.players.find(player => player.primaryColor === color)
    ?? game.players[(game.round - 1) % 2];
  const choices = CARDS.filter(c => c.seeker === owner.seekerId && c.color === color);
  const index = (game.round - 1 + (boost ? chain.boostCards.length : 0)) % choices.length;
  const card = choices[index];
  const reaction = resolveElementalReaction(game.boss.primedElement, color).reaction;
  const finisher = boost && chain.boostCards.length === 1;
  const weak = game.boss.weaknessColor === color;
  const label = finisher ? '트리플 체인' : weak && !game.roundPlays.length ? '약점 선공 +1장'
    : reaction?.title ?? (boost ? '동료 부스트' : weak ? '약점 +2' : null);
  return { card, label, boost };
}

export function upcomingWeakness(game: GameState, turn = turnProgress(game)) {
  if (isFinalRound(game) || !['maintenance', 'boss_counter'].includes(game.phase)) return null;
  return pickNextRoundWeakness(turn.counts, game.round + 1);
}

function range(values: number[]) {
  const min = Math.min(...values), max = Math.max(...values);
  return min === max ? String(min) : `${min}–${max}`;
}

export function forecastCard(game: GameState, color: BaseColor) {
  const { card, label } = quickCard(game, color);
  return forecastPlay(game, card, color, label);
}

// Keep the mapped skill only. Inspecting a QR must not roll dice or add it to the collection.
export function reviewScan(game: GameState, raw: string) {
  const play = prepareScan(game, raw);
  return 'error' in play ? { error: play.error } : { card: play.card };
}

// Awakening can make an intermediate die roll more dangerous than either extreme.
// Simulate each attainable bonus using blank (+0), off-color (+1) and wild (+2).
export function forecastPlay(game: GameState, card: CardDef, color: BaseColor | 'lantern', label?: string | null) {
  const play = prepareScan(game, card.id, color === 'lantern' ? undefined : color);
  if (!('roll' in play)) {
    const move = 'error' in play ? play.error : '속성을 선택하세요.';
    return { card, move, effect: move, disabled: true, lethal: false, minHp: 0, danger: false,
      shield: '–', body: '–', counter: '–' };
  }
  // Every non-blank lantern face counts as +2.
  const step = color === 'lantern' ? 2 : 1;
  const outcomes = Array.from({ length: 2 * card.diceCount / step + 1 }, (_, index) => {
    let bonus = index * step;
    const next = play.roll(() => {
      const left = bonus;
      bonus -= 2;
      return left >= 2 ? .6 : left <= 0 ? .99 : color === 'red' ? .2 : 0;
    });
    const hit = next.logs[0];
    const shield = hit.shieldDamage ?? 0;
    const kill = next.phase === 'victory';
    const counter = kill ? 0 : estimateBossCounter(next.boss, next.teamProtection).net;
    return { hit, reaction: next.lastReaction, shield, body: hit.damageDealt - shield, kill, counter, hp: next.teamHp - counter,
      danger: losesAtTurnEnd(next, counter), stagger: next.boss.staggered && !game.boss.staggered,
      awaken: next.boss.phase !== game.boss.phase };
  });
  const { hit, reaction } = outcomes[0];
  const move = color === 'lantern' ? '카드 소모 없음'
    : hit.earnedBonus ? '추가 카드 +1장'
    : reaction?.id === hit.id ? reaction.title
    : hit.isBoost ? '동료 부스트' : game.boss.weaknessColor === color ? '약점 +2' : '일반 공격';
  const lethal = outcomes.every(o => o.kill);
  const effect = lethal ? '확정 처치'
    : outcomes.some(o => o.kill) ? '처치 가능'
    : outcomes.every(o => o.stagger) ? '그로기 확정'
    : outcomes.some(o => o.awaken) ? '각성 주의' : label;
  return {
    card, effect, move, disabled: false, lethal, minHp: Math.min(...outcomes.map(o => o.hp)), danger: outcomes.some(o => o.danger),
    shield: range(outcomes.map(o => o.shield)),
    body: range(outcomes.map(o => o.body)),
    counter: range(outcomes.map(o => o.counter)),
  };
}

interface Rescue {
  id: string;
  name: string;
  lethal: boolean;
  minHp: number;
}

// Recommend only moves that survive every roll, including a possible phase change.
export function findRescue(game: GameState): Rescue | undefined {
  if (game.phase !== 'coop_turn' || game.pendingColorChoice) return;
  const options: Rescue[] = [];
  if (game.synergyGauge >= 100) {
    const next = triggerSynergyUltimate(game).state;
    const lethal = next.phase === 'victory';
    const counter = lethal ? 0 : estimateBossCounter(next.boss, next.teamProtection).net;
    if (!losesAtTurnEnd(next, counter)) {
      options.push({ id: 'SYNERGY_ULTIMATE', name: '성좌 공명', lethal, minHp: next.teamHp - counter });
    }
  }
  for (const player of game.players) {
    if (!player.lanternCharged) continue;
    const id = `KD_LANTERN_0${player.slot + 1}`;
    const { disabled, danger, lethal, minHp } = forecastPlay(game, CARD_BY_ID[id], 'lantern');
    if (!disabled && !danger) options.push({ id, name: `P${player.slot + 1} 랜턴`, lethal, minHp });
  }
  if (turnProgress(game).remaining) {
    for (const color of ELEMENTS) {
      const { card, disabled, danger, lethal, minHp } = forecastCard(game, color);
      if (!disabled && !danger) options.push({ id: card.id, name: `${COLOR_NAMES[color]} · ${card.name}`, lethal, minHp });
    }
  }
  return options.sort((a, b) => Number(b.lethal) - Number(a.lethal) || b.minHp - a.minHp)[0];
}

export function battleTip(game: GameState, turn = turnProgress(game)): string {
  const { boss } = game;
  if (game.phase !== 'coop_turn') {
    if (game.phase === 'victory' || game.phase === 'defeat') return game.endReason ?? '레이드 종료';
    if (isFinalRound(game)) return '마지막 라운드가 끝났습니다';
    const counter = roundCounter(game);
    if (!counter) return '다음 라운드를 준비하세요';
    if (boss.staggered) return '그로기로 반격 무효!';
    return counter.damageDealt ? `반격 피해 ${counter.damageDealt} · 다음 라운드를 준비하세요` : '완벽 방어!';
  }
  const lantern = game.players.some(p => p.lanternCharged);
  if (game.synergyGauge >= 100 && boss.hp <= 10) return '성좌 공명으로 확정 처치!';
  if (lantern && boss.hp <= 12) return '랜턴으로 확정 처치!';
  if (game.synergyGauge >= 100 && !boss.phase2Triggered && !boss.staggered && !game.pendingColorChoice) {
    const next = triggerSynergyUltimate(game).state;
    if (next.boss.phase !== boss.phase) {
      const before = estimateBossCounter(boss, game.teamProtection).net;
      const after = estimateBossCounter(next.boss, next.teamProtection).net;
      return `공명 시 각성 · 종료 시 반격 ${before} → ${after}`;
    }
  }
  if (isFinalRound(game)) return '마지막 라운드 · 턴 종료 전에 보스를 처치하세요';
  const seal = abyssSeal(game);
  if (seal && !seal.complete && turn.remaining > 0) {
    if (turn.remaining + seal.matched < 3) return '봉인 순서가 어긋났어요 · 방어 또는 되돌리기';
    return `그로기 순서 · ${seal.colors.map((c, i) => (i < seal.matched ? '✓' : '') + COLOR_NAMES[c]).join(' → ')}`;
  }
  if (boss.invulnerable && lantern) return '랜턴으로 무적 결계를 깨세요';
  if (game.synergyGauge >= 100) return '공명 발동 가능 · 관통 10, 방어 +3';
  if (lantern) return '랜턴 충전 완료 · 카드 소모 없이 공격!';
  if (!turn.remaining) return boss.staggered ? '그로기! 반격 없이 턴을 넘기세요' : '반격을 확인하고 턴을 종료하세요';
  if (turn.node === 'bonus') return `${turn.bonus}! 추가 카드 1장`;
  if (boss.weaknessColor && !game.roundPlays.length) return `${COLOR_NAMES[boss.weaknessColor]} 선공 시 카드 +1장`;
  if (boss.invulnerable && boss.shields.blue) return '파랑 보호막을 깨고 랜턴을 쓰세요';
  if (boss.temporalStance === 'accelerate') return '초록과 파랑으로 가속을 끊으세요';
  if (game.activeChain.boostCards.length === 1) return turn.bonus ? '한 번 더 부스트하면 위력 +4' : '같은 색 부스트 한 번 더! 카드 +1장';
  if (game.fieldEcho) return game.fieldEcho.effectText;
  if (boss.primedElement) return game.activeChain.mainCard && game.activeChain.boostCards.length < 2
    ? '동료와 같은 색은 부스트, 다른 색은 반응' : '다른 색을 내서 원소 반응을 일으키세요';
  return '카드를 스캔하거나 아래에서 고르세요';
}
