import type { GameState } from '../types/game';

export const MAX_UNDO_STEPS = 5;

export function pushUndoSnapshot(
  stack: GameState[],
  snapshot: GameState,
): GameState[] {
  return [...stack, snapshot].slice(-MAX_UNDO_STEPS);
}

export function popUndoSnapshot(stack: GameState[]): {
  previous: GameState | null;
  nextStack: GameState[];
} {
  if (stack.length === 0) {
    return { previous: null, nextStack: [] };
  }
  return {
    previous: stack[stack.length - 1] ?? null,
    nextStack: stack.slice(0, -1),
  };
}

export function clearUndoStack(): GameState[] {
  return [];
}

export interface RaidSession {
  game: GameState;
  undoStack: GameState[];
  redoStack: GameState[];
}

export function updateSession(
  session: RaidSession,
  game: GameState,
  history: 'push' | 'clear' | 'keep',
): RaidSession {
  if (game === session.game) return session;
  if (history === 'clear') return { game, undoStack: [], redoStack: [] };
  if (history === 'keep') return { ...session, game };
  const snapshot = session.game.pendingColorChoice ? { ...session.game, pendingColorChoice: null } : session.game;
  return { game, undoStack: pushUndoSnapshot(session.undoStack, snapshot), redoStack: [] };
}

export function stepHistory(session: RaidSession, direction: 'undo' | 'redo'): RaidSession {
  const { game, undoStack, redoStack } = session;
  if (game.phase !== 'coop_turn' || game.pendingColorChoice) return session;
  const { previous, nextStack } = popUndoSnapshot(direction === 'undo' ? undoStack : redoStack);
  if (!previous) return session;
  return direction === 'undo'
    ? { game: previous, undoStack: nextStack, redoStack: pushUndoSnapshot(redoStack, game) }
    : { game: previous, undoStack: pushUndoSnapshot(undoStack, game), redoStack: nextStack };
}
