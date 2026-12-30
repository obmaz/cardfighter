import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeCardWithAI, isAiConfigured, loadAiConfig, saveAiConfig, type AiAgentConfig } from './ai/visionAgent';
import { sfx } from './audio/sfx';
import { clearAiGrimoire, loadAiGrimoire, recordAiCardToGrimoire } from './engine/aiGrimoire';
import { hitSummary } from './engine/battleHand';
import {
  applyAiCardAction, clearPendingColorChoice, scanCard, triggerSynergyUltimate,
} from './engine/combatEngine';
import { resolveBossCounterPhase, startNextRound } from './engine/roundActions';
import { estimateBossCounter, losesAtTurnEnd } from './engine/roundRules';
import { loadRunes, rememberRune, RUNES } from './engine/runes';
import type { AiCardAction, BaseColor, DiscoveredAiCard, GameState } from './types/game';
import type { useRaidSession } from './useRaidSession';

const AI_READING = 'AI 에이전트가 카드를 읽고 있습니다...';

export type BattleActions = ReturnType<typeof useBattleActions>;

export function useBattleActions({ game, session, setGame, move, undoStack, redoStack }: ReturnType<typeof useRaidSession>) {
  const [scanStatus, setScanStatus] = useState<{
    text: string;
    isError?: boolean;
    discovery?: boolean;
    impactId?: number;
  } | null>(null);

  const [dangerOpen, setDangerOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiAgentConfig>(() => loadAiConfig());
  const [aiBusy, setAiBusy] = useState(false);
  const [grimoire, setGrimoire] = useState<DiscoveredAiCard[]>(() =>
    loadAiGrimoire(),
  );
  const analysis = useRef<{ game: GameState; controller: AbortController } | null>(null);
  useEffect(() => {
    const request = analysis.current;
    if (request && request.game !== session.current.game) {
      request.controller.abort();
      analysis.current = null;
      setAiBusy(false);
      setScanStatus(status => status?.text === AI_READING ? null : status);
    }
  }, [game, session]);
  useEffect(() => () => { analysis.current?.controller.abort(); }, []);

  const handleUndo = useCallback(() => {
    if (move('undo')) {
      sfx.playUndo();
      setScanStatus({ text: '직전 행동을 되돌렸습니다.' });
    }
  }, [move]);
  const handleRedo = useCallback(() => {
    if (move('redo')) setScanStatus({ text: '직전 행동을 다시 적용했습니다.' });
  }, [move]);

  const advance = useCallback((confirmed = false) => {
    const current = session.current.game;
    if (current.pendingColorChoice || analysis.current) return;
    if (current.phase === 'coop_turn' && !confirmed &&
        losesAtTurnEnd(current, estimateBossCounter(current.boss, current.teamProtection).net)) {
      setDangerOpen(true);
      return;
    }
    setDangerOpen(false);
    setScanStatus(null);
    setGame(current.phase === 'coop_turn' ? resolveBossCounterPhase : startNextRound, 'clear');
  }, [session, setGame]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.isComposing || e.altKey || document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, select, textarea, [contenteditable]')) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ' || e.code === 'KeyY') {
          e.preventDefault();
          if (e.shiftKey || e.code === 'KeyY') handleRedo();
          else handleUndo();
        }
        return;
      }
      if (e.shiftKey || aiBusy) return;
      if (e.code === 'Space' && !target?.closest('button')) {
        e.preventDefault();
        advance();
        return;
      }
      // Use the active button so disabled and absent cards cannot be played.
      const key = /^(?:Digit|Numpad|Key)([123SDPNL])$/.exec(e.code)?.[1];
      if (!key) return;
      const action = document.querySelector<HTMLButtonElement>(`.raid-stage button[aria-keyshortcuts="${key}"]:enabled`);
      if (!action) return;
      e.preventDefault();
      action.click();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advance, handleUndo, handleRedo, aiBusy]);

  const handleSaveAiConfig = (next: AiAgentConfig) => {
    saveAiConfig(next);
    setAiConfig(next);
  };

  const castAiAction = useCallback((action: AiCardAction, source: 'AI' | '도감') => {
    const result = applyAiCardAction(session.current.game, action);
    setGame(result.state, result.error ? 'keep' : 'push');
    if (source === 'AI' || !result.error) {
      setGrimoire(recordAiCardToGrimoire(action, !result.error));
    }
    if (result.error) {
      setScanStatus({ text: result.error, isError: true });
      return;
    }
    const hit = result.state.logs[0];
    setScanStatus({ text: `[${source}] ${action.skillTitle || action.cardName} · ${hitSummary(hit)}`, impactId: hit.id });
  }, [session, setGame]);

  const handleCaptureForAi = async (imageDataUrl: string, sampleColor?: AiCardAction['color']) => {
    if (analysis.current || game !== session.current.game || game.phase !== 'coop_turn' || game.pendingColorChoice) return;
    if (!isAiConfigured(aiConfig)) {
      setScanStatus({ text: '먼저 AI 연결 정보를 입력하세요.', isError: true });
      setAiSettingsOpen(true);
      return;
    }
    const controller = new AbortController();
    analysis.current = { game, controller };
    setAiBusy(true);
    setScanStatus({ text: AI_READING });
    try {
      const action = await analyzeCardWithAI(imageDataUrl, game.boss, aiConfig, controller.signal, sampleColor);
      if (!controller.signal.aborted && game === session.current.game) castAiAction(action, 'AI');
    } catch (err) {
      if (!controller.signal.aborted && game === session.current.game) {
        setScanStatus({ text: err instanceof Error ? err.message : 'AI 카드 인식 실패', isError: true });
      }
    } finally {
      if (analysis.current?.controller === controller) {
        analysis.current = null;
        setAiBusy(false);
      }
    }
  };

  const handleClearGrimoire = useCallback(() => {
    clearAiGrimoire();
    setGrimoire([]);
  }, []);

  const handleScanCode = useCallback((qrCode: string, chosenColor?: BaseColor) => {
    const before = session.current.game;
    const result = scanCard(before, qrCode, chosenColor);
    const pending = result.state.pendingColorChoice;
    setGame(result.state, result.error || pending ? 'keep' : 'push');
    if (result.error) {
      setScanStatus({ text: result.error, isError: true });
    } else if (pending) {
      setScanStatus({ text: `${pending.card.name} 속성을 선택하세요.` });
    } else {
      const hit = result.state.logs[0];
      const found = hit.qrCode.startsWith('RUNE_') && rememberRune(hit.qrCode);
      const reaction = result.state.lastReaction;
      const bonus = hit.earnedBonus;
      const title = bonus ? `${bonus} +1장` : reaction?.id === hit.id ? reaction.title : hit.isBoost ? '부스트' : '';
      const prefix = found ? `새 룬 발견! ${loadRunes().length}/${RUNES.length} · ` : title ? `${title} · ` : '';
      setScanStatus({ text: `${prefix}${hit.cardName} · ${hitSummary(hit)}`, discovery: found, impactId: hit.id });
    }
    return result.error;
  }, [session, setGame]);

  const handleTriggerSynergy = useCallback(() => {
    const result = triggerSynergyUltimate(session.current.game);
    setGame(result.state, result.error ? 'keep' : 'push');
    setScanStatus(result.error ? { text: result.error, isError: true }
      : { text: `성좌 공명! 관통 ${result.state.logs[0].damageDealt} · 팀 방어 +3`, impactId: result.state.logs[0].id });
  }, [session, setGame]);

  // The session ref updates before React commits an undo or a new battle.
  // A late scanner callback must never spend a card in that new session.
  function handleReaderScan(code: string, color?: BaseColor) {
    if (game !== session.current.game) return '전투 상태가 바뀌어 스캔을 취소했습니다.';
    return handleScanCode(code, color);
  }

  const cancelColorChoice = () => {
    setGame(clearPendingColorChoice);
    setScanStatus(null);
  };

  return {
    canUndo: undoStack.length > 0, canRedo: redoStack.length > 0, handleUndo, handleRedo,
    advance, dangerOpen, setDangerOpen, handleTriggerSynergy, handleScanCode, cancelColorChoice,
    handleReaderScan, scanStatus, setScanStatus, aiBusy, aiConfig, aiSettingsOpen, setAiSettingsOpen,
    handleSaveAiConfig, handleCaptureForAi, grimoire, castAiAction, handleClearGrimoire,
  };
}
