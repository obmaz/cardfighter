import type { CombatEffectEvent, GameState, PlayerState } from '../types/game';

export function pushEvent(
  state: GameState,
  event: Omit<CombatEffectEvent, 'id'>,
): GameState {
  const id = state.nextEventId;
  return {
    ...state,
    nextEventId: id + 1,
    effectQueue: [...state.effectQueue.slice(-14), { ...event, id }],
  };
}

export function commitCurrentChain(state: GameState): GameState {
  if (!state.activeChain.mainCard) return state;
  const ownerSlot = state.activeChain.ownerSlot;
  const nextSlot: 0 | 1 = ownerSlot === 0 ? 1 : 0;
  const players: [PlayerState, PlayerState] = [
    state.players[0].slot === ownerSlot
      ? { ...state.players[0], actedThisRound: true }
      : state.players[0],
    state.players[1].slot === ownerSlot
      ? { ...state.players[1], actedThisRound: true }
      : state.players[1],
  ];

  return {
    ...state,
    players,
    activeChain: {
      ownerSlot: players[nextSlot].actedThisRound ? ownerSlot : nextSlot,
      mainCard: null,
      resolvedColor: null,
      boostCards: [],
    },
  };
}
