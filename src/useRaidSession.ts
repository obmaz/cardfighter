import { useCallback, useRef, useState } from 'react';
import { createInitialGameState } from './engine/combatEngine';
import { stepHistory, updateSession, type RaidSession } from './engine/undoHistory';
import type { GameState } from './types/game';

// Scanner callbacks and button presses may arrive before React paints the previous action.
export function useRaidSession() {
  const [view, render] = useState<RaidSession>(() => ({
    game: createInitialGameState(), undoStack: [], redoStack: [],
  }));
  const session = useRef(view);
  const publish = useCallback((next: RaidSession) => {
    if (next === session.current) return false;
    session.current = next;
    render(next);
    return true;
  }, []);
  const setGame = useCallback((next: GameState | ((game: GameState) => GameState),
    history: 'push' | 'clear' | 'keep' = 'keep') => {
    const result = typeof next === 'function' ? next(session.current.game) : next;
    publish(updateSession(session.current, result, history));
  }, [publish]);
  const move = useCallback((direction: 'undo' | 'redo') =>
    publish(stepHistory(session.current, direction)), [publish]);
  return { ...view, session, setGame, move };
}
