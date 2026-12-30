import { createBossIntent, getScaledBossStats, pickNextRoundWeakness } from '../data/bosses';
import type { GameState, PlayerState } from '../types/game';
import { commitCurrentChain, pushEvent } from './combatState';
import { estimateBossCounter, isFinalRound } from './roundRules';
import { turnProgress } from './turnPath';

export function resolveBossCounterPhase(prevState: GameState): GameState {
  if (prevState.phase !== 'coop_turn' || prevState.pendingColorChoice) return prevState;
  let state = commitCurrentChain(prevState);

  if (state.boss.staggered) {
    state = {
      ...state,
      phase: 'boss_counter',
      teamProtection: 0,
      logs: [
        {
          id: state.nextEventId,
          round: state.round,
          qrCode: 'BOSS_COUNTER',
          cardName: `${state.boss.name} [그로기]`,
          playerName: state.boss.name,
          resolvedColor: 'lantern' as const,
          isBoost: false,
          damageDealt: 0,
          shieldBroken: false,
          note: '그로기 상태로 보스 반격이 무효화되었습니다!',
        },
        ...state.logs,
      ].slice(0, 30),
    };

    state = pushEvent(state, {
      kind: 'boss_counter',
      color: 'lantern',
      amount: 0,
      label: '보스 그로기! 반격 무효화',
    });

    return state;
  }

  const remainingShieldSum =
    state.boss.shields.red + state.boss.shields.green + state.boss.shields.blue;
  const overheatBonus = state.boss.isOverheated ? 2 : 0;
  const challengePenalty = state.boss.challenges.reduce(
    (sum, ch) => sum + ch.penaltyDamage,
    0,
  );
  const { raw: rawBossAttack, absorbed, net: netDamage, weakened } =
    estimateBossCounter(state.boss, state.teamProtection);
  const nextTeamHp = Math.max(0, state.teamHp - netDamage);

  const { intent } = state.boss;
  const nextShieldBonus =
    intent.shieldRegen > 0
      ? {
          red: state.boss.nextShieldBonus.red + intent.shieldRegen,
          green: state.boss.nextShieldBonus.green + intent.shieldRegen,
          blue: state.boss.nextShieldBonus.blue + intent.shieldRegen,
        }
      : state.boss.nextShieldBonus;

  let nextChallenges = state.boss.challenges;
  if (intent.spawnChallenge && nextChallenges.length < 3) {
    nextChallenges = [
      ...nextChallenges,
      {
        id: `CH_VOID_DRAIN_${state.round}`,
        name: '공허 침식 균열',
        requiredColor: 'green',
        penaltyDamage: 2,
        description: '초록 카드로 제거 필요 (미제거 시 반격 페이즈 팀 체력 -2)',
      },
    ];
  }

  const rewindHealed =
    state.boss.id === 'chronos_wyrm' &&
    state.boss.temporalStance === 'rewind' &&
    remainingShieldSum > 0
      ? Math.min(2, state.boss.maxHp - state.boss.hp)
      : 0;
  const nextBossHp = state.boss.hp + rewindHealed;
  const counterBark =
    rewindHealed > 0
      ? '시간이 거꾸로 흐른다… 나의 상처도 아물지!'
      : netDamage > 0
        ? '이것이 심연의 반격이다!'
        : '방어막이 꽤 단단하군… 다음엔 뚫어주마.';

  state = {
    ...state,
    phase: nextTeamHp <= 0 ? 'defeat' : 'boss_counter',
    teamHp: nextTeamHp,
    teamProtection: 0,
    boss: {
      ...state.boss,
      hp: nextBossHp,
      nextShieldBonus,
      challenges: nextChallenges,
      lastBark: counterBark,
    },
    logs: [
      {
        id: state.nextEventId,
        round: state.round,
        qrCode: 'BOSS_COUNTER',
        cardName: `${state.boss.name} [${intent.title}]`,
        playerName: state.boss.name,
        resolvedColor: 'red' as const,
        isBoost: false,
        damageDealt: netDamage,
        shieldBroken: false,
        note: `총공격 ${rawBossAttack} (잔여보호막 ${remainingShieldSum} + 기본 ${state.boss.baseCounterAttack}${
          state.boss.id === 'chronos_wyrm' && state.boss.temporalStance === 'accelerate'
            ? ' + 가속 1'
            : ''
        }${
          intent.bonusDamage > 0 ? ` + ${intent.title} ${intent.bonusDamage}` : ''
        }${overheatBonus > 0 ? ` + 과열 ${overheatBonus}` : ''}${
          challengePenalty > 0 ? ` + 챌린지 ${challengePenalty}` : ''
        }${weakened > 0 ? ` - 균열 ${weakened}` : ''}) · 보호 ${absorbed} 차감${
          intent.pierceGuard > 0 ? ` (관통 ${intent.pierceGuard})` : ''
        }${rewindHealed > 0 ? ` · 역행 재생 +${rewindHealed} HP` : ''} → 팀 -${netDamage} HP`,
      },
      ...state.logs,
    ].slice(0, 30),
    endReason:
      nextTeamHp <= 0 ? '탐구자 공유 체력이 0이 되어 패배했습니다.' : state.endReason,
  };

  state = pushEvent(state, {
    kind: 'boss_counter',
    color:
      state.boss.id === 'kalos_prime'
        ? 'void'
        : state.boss.id === 'chronos_wyrm'
          ? 'lantern'
          : 'red',
    amount: netDamage,
    label:
      netDamage > 0
        ? `[${intent.title}] 팀 체력 -${netDamage} (보호 ${absorbed} 흡수)${rewindHealed > 0 ? ` · 보스 +${rewindHealed} HP` : ''}`
        : `완벽 방어! [${intent.title}] ${rawBossAttack} 전량 흡수${rewindHealed > 0 ? ` · 보스 +${rewindHealed} HP` : ''}`,
  });

  return state;
}

export function proceedToMaintenance(state: GameState): GameState {
  if (state.phase !== 'boss_counter') return state;
  return {
    ...state,
    phase: 'maintenance',
  };
}

export function declareExhaustion(prevState: GameState, playerSlot: 0 | 1): GameState {
  if (prevState.phase !== 'maintenance' && prevState.phase !== 'coop_turn') {
    return prevState;
  }

  let state = prevState;
  const target = state.players[playerSlot];
  const nextMaxHand = Math.max(4, target.maxHandSize - 1);

  const players: [PlayerState, PlayerState] = [
    playerSlot === 0
      ? {
          ...state.players[0],
          exhaustionCount: state.players[0].exhaustionCount + 1,
          maxHandSize: nextMaxHand,
          cardsInHandEstimate: nextMaxHand,
        }
      : state.players[0],
    playerSlot === 1
      ? {
          ...state.players[1],
          exhaustionCount: state.players[1].exhaustionCount + 1,
          maxHandSize: nextMaxHand,
          cardsInHandEstimate: nextMaxHand,
        }
      : state.players[1],
  ];

  let teamHp = state.teamHp;
  let voidGauge = state.boss.voidGauge;
  let note = `손패 ${nextMaxHand}장 보충 (최대 핸드 ${nextMaxHand})`;

  if (state.boss.id === 'kalos_prime') {
    voidGauge += 1;
    if (voidGauge >= 3) {
      voidGauge = 0;
      teamHp = Math.max(0, teamHp - 4);
      note += ' · 공허 게이지 3칸 폭발! 팀 체력 -4!';
    } else {
      note += ` · 공허 게이지 ${voidGauge}/3 누적`;
    }
  } else {
    teamHp = Math.max(0, teamHp - 1);
    note += ' · 탈진 반동 팀 체력 -1';
  }

  state = {
    ...state,
    players,
    teamHp,
    boss: {
      ...state.boss,
      voidGauge,
    },
    phase: teamHp <= 0 ? 'defeat' : state.phase,
    endReason: teamHp <= 0 ? '탈진 대미지로 팀 체력이 0이 되었습니다.' : state.endReason,
    logs: [
      {
        id: state.nextEventId,
        round: state.round,
        qrCode: 'EXHAUSTION',
        cardName: '탈진 선언',
        playerName: target.name,
        resolvedColor: 'blue' as const,
        isBoost: false,
        damageDealt: 0,
        shieldBroken: false,
        note,
      },
      ...state.logs,
    ].slice(0, 30),
  };

  state = pushEvent(state, {
    kind: 'exhaustion',
    color: 'void',
    label: `${target.name} 탈진! 손패 ${nextMaxHand}장 보충`,
  });

  return state;
}

export function startNextRound(prevState: GameState): GameState {
  if (prevState.phase !== 'maintenance' && prevState.phase !== 'boss_counter') {
    return prevState;
  }

  if (isFinalRound(prevState)) {
    return {
      ...prevState,
      phase: 'defeat',
      endReason: `제한 시간인 ${prevState.maxRounds}라운드가 끝났습니다. 보스 잔여 체력 ${prevState.boss.hp}.`,
    };
  }

  const nextRound = prevState.round + 1;
  const scaled = getScaledBossStats(prevState.boss.id, prevState.difficulty);
  const nextShields = {
    red: scaled.baseShields.red + prevState.boss.nextShieldBonus.red,
    green: scaled.baseShields.green + prevState.boss.nextShieldBonus.green,
    blue: scaled.baseShields.blue + prevState.boss.nextShieldBonus.blue,
  };
  const nextIntent = createBossIntent(
    prevState.boss.id,
    nextRound,
    prevState.boss.phase,
  );
  const nextTemporalStance =
    prevState.boss.id === 'chronos_wyrm'
      ? prevState.boss.temporalStance === 'accelerate'
        ? 'rewind'
        : 'accelerate'
      : null;

  let state: GameState = {
    ...prevState,
    round: nextRound,
    phase: 'coop_turn',
    fieldEcho: null,
    lastReaction: null,
    boostedThisRound: false,
    roundPlays: [],
    activeChain: {
      ownerSlot: 0,
      mainCard: null,
      resolvedColor: null,
      boostCards: [],
    },
    players: [
      { ...prevState.players[0], actedThisRound: false },
      { ...prevState.players[1], actedThisRound: false },
    ],
    boss: {
      ...prevState.boss,
      shields: nextShields,
      maxShields: { ...nextShields },
      nextShieldBonus: { red: 0, green: 0, blue: 0 },
      isUnstable: false,
      isOverheated: false,
      overheatedColor: null,
      invulnerable: prevState.boss.id === 'kalos_prime',
      primedElement: null,
      counterWeakened: 0,
      intent: nextIntent,
      temporalStance: nextTemporalStance,
      staggered: false,
      lastBark: null,
      roundReactions: 0,
      weaknessColor: pickNextRoundWeakness(
        turnProgress(prevState).counts,
        nextRound,
      ),
    },
  };

  state = pushEvent(state, {
    kind: 'boss_enrage',
    color:
      prevState.boss.id === 'kalos_prime'
        ? 'void'
        : prevState.boss.id === 'chronos_wyrm'
          ? 'lantern'
          : 'red',
    label: `${nextRound}라운드 시작 · [${nextIntent.title}]${nextTemporalStance ? ` (${nextTemporalStance === 'accelerate' ? '가속' : '역행'})` : ''} 전개!`,
  });

  return state;
}
