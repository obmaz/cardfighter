import { CARDS } from '../data/cards';
import type { BaseColor, GameState } from '../types/game';
import { resolveElementalReaction } from './combatEngine';
import { abyssSeal, turnProgress } from './turnPath';

export const ELEMENTS = ['red', 'green', 'blue'] as const;
export const COLOR_NAMES = { red: '빨강', green: '초록', blue: '파랑', lantern: '랜턴' };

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

export function battleTip(game: GameState): string {
  const { boss } = game;
  const turn = turnProgress(game);
  if (game.phase !== 'coop_turn') {
    return boss.staggered ? '그로기로 반격 무효!' : game.logs[0]?.damageDealt
      ? `반격 피해 ${game.logs[0].damageDealt} · 다음 라운드를 준비하세요` : '완벽 방어!';
  }
  const seal = abyssSeal(game);
  if (seal && !seal.complete && turn.remaining > 0) {
    if (turn.remaining + seal.matched < 3) return '봉인 순서가 어긋났어요 · 방어 또는 되돌리기';
    return `그로기 순서 · ${seal.colors.map((c, i) => (i < seal.matched ? '✓' : '') + COLOR_NAMES[c]).join(' → ')}`;
  }
  const lantern = game.players.some(p => p.lanternCharged);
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
