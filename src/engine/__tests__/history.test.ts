import { expect, it } from 'vitest';
import { createInitialGameState, resolveBossCounterPhase, scanCard } from '../combatEngine';
import { stepHistory, updateSession } from '../undoHistory';

const initial = () => ({ game: createInitialGameState(), undoStack: [], redoStack: [] });

it('restores the exact roll and branches only on a committed action', () => {
  const start = initial();
  const hit = scanCard(start.game, 'KD_KHOR_R01').state;
  const played = updateSession(start, hit, 'push');
  const undo = stepHistory(played, 'undo');
  expect(undo.game).toBe(start.game);
  expect(stepHistory(undo, 'redo').game).toBe(hit);
  const choice = updateSession(undo, scanCard(undo.game, 'KD_KHOR_W01').state, 'keep');
  expect(choice.redoStack).toEqual([hit]);
  expect(stepHistory(choice, 'redo')).toBe(choice);
  const branch = updateSession(choice, scanCard(choice.game, 'KD_KHOR_W01', 'green').state, 'push');
  expect(branch.redoStack).toEqual([]);
  expect(stepHistory(branch, 'undo').game).toEqual(start.game);
});

it('drops both histories at a round boundary', () => {
  const start = initial();
  const played = updateSession(start, scanCard(start.game, 'KD_KHOR_R01').state, 'push');
  const again = updateSession(played, scanCard(played.game, 'KD_ASHA_R01').state, 'push');
  const undo = stepHistory(again, 'undo');
  const done = updateSession(undo, resolveBossCounterPhase(undo.game), 'clear');
  expect(done.undoStack).toEqual([]);
  expect(done.redoStack).toEqual([]);
  expect(stepHistory(done, 'redo')).toBe(done);
});
