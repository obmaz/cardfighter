import { useCallback, useRef, useState } from 'react';
import { createInitialGameState, clearPendingColorChoice } from './engine/combatEngine';
import { popUndoSnapshot, pushUndoSnapshot } from './engine/undoHistory';
import type { GameState } from './types/game';

interface Session {
  game: GameState;
  undoStack: GameState[];
}

// Scanner callbacks and button presses may arrive before React paints the previous action.
export function useRaidSession() {
  const [view, render] = useState<Session>(() => ({ game: createInitialGameState(), undoStack: [] }));
  const session = useRef(view);
  const publish = useCallback((next: Session) => {
    session.current = next;
    render(next);
  }, []);
  const setGame = useCallback((next: GameState | ((game: GameState) => GameState),
    history: 'push' | 'clear' | 'keep' = 'keep') => {
    const { game, undoStack } = session.current;
    const result = typeof next === 'function' ? next(game) : next;
    if (result === game) return;
    const snapshot = game.pendingColorChoice ? clearPendingColorChoice(game) : game;
    publish({ game: result, undoStack: history === 'clear' ? []
      : history === 'push' ? pushUndoSnapshot(undoStack, snapshot) : undoStack });
  }, [publish]);
  const undo = useCallback(() => {
    const { game, undoStack } = session.current;
    if (game.phase !== 'coop_turn') return false;
    const { previous, nextStack } = popUndoSnapshot(undoStack);
    if (!previous) return false;
    publish({ game: previous, undoStack: nextStack });
    return true;
  }, [publish]);
  return { ...view, session, setGame, undo };
}
