import { RaidDialog } from './components/RaidDialog';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Flame,
  Gem,
  Heart,
  HelpCircle,
  Layers,
  SlidersHorizontal,
  RotateCcw,
  Printer,
  Sparkles,
  Swords,
  Trophy,
  Undo2,
  Redo2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  BOSS_TEMPLATES,
  DIFFICULTY_META,
  GAUNTLET_ORDER,
  getScaledBossStats,
} from './data/bosses';
import { SEEKER_ROSTER } from './data/cards';
import { RELIC_CATALOG, RELIC_LIST } from './data/relics';
import {
  advanceGauntletStage,
  applyAiCardAction,
  clearPendingColorChoice,
  commitCurrentChain,
  createInitialGameState,
  declareExhaustion,
  estimateBossCounter,
  getTacticalHint,
  proceedToMaintenance,
  resolveBossCounterPhase,
  scanCard,
  startNextRound,
  triggerSynergyUltimate,
} from './engine/combatEngine';
import {
  computeRaidGrade,
  loadRaidCodex,
  recordVictoryToCodex,
  victoryMilestone,
} from './engine/raidCodex';
import {
  clearAiGrimoire,
  loadAiGrimoire,
  recordAiCardToGrimoire,
} from './engine/aiGrimoire';
import { useRaidSession } from './useRaidSession';
import {
  analyzeCardWithAI,
  isAiConfigured,
  loadAiConfig,
  saveAiConfig,
  type AiAgentConfig,
} from './ai/visionAgent';
import { CardForecast } from './components/CardForecast';
import { ElementEmblem } from './components/FantasyIcons';
import { Battlefield } from './components/Battlefield';
import { PrintDeck } from './components/PrintDeck';
import { turnProgress } from './engine/turnPath';
import { loadRunes, rememberRune, RUNES } from './engine/runes';
import { battleTip, COLOR_NAMES as COLOR_KO, findRescue, hitSummary } from './engine/battleHand';
import { QrVisionScanner } from './components/QrVisionScanner';
import { QrTestDrawer, type DeckTab } from './components/QrTestDrawer';
import { AiSettingsModal } from './components/AiSettingsModal';
import { sfx } from './audio/sfx';
import type {
  AiCardAction,
  BaseColor,
  BossClearRecord,
  BossId,
  DifficultyTier,
  DiscoveredAiCard,
  GameState,
  RelicId,
  RoundPhase,
  SeekerId,
} from './types/game';

function getSeekerPortraitUrl(seekerId: SeekerId): string {
  return `./assets/seeker_${seekerId}.jpg`;
}

function getBossPortraitUrl(bossId: BossId): string {
  return `./assets/${bossId}.png`;
}

const PHASE_LABEL: Record<RoundPhase, string> = {
  coop_turn: '협력 턴',
  boss_counter: '보스 반격',
  maintenance: '정비 · 탈진',
  victory: '승리!',
  defeat: '패배',
};

const AI_READING = 'AI 에이전트가 카드를 읽고 있습니다...';

const REACTION_GUIDE = [
  { kind: 'melt', first: 'red', second: 'blue', title: '과부하 융해', detail: '위력 +3 · 각 보호막 -1' },
  { kind: 'chrono', first: 'blue', second: 'green', title: '시간 균열', detail: '반격 -2 · 방어 +2 · 해제' },
  { kind: 'shatter', first: 'red', second: 'green', title: '파쇄 치명타', detail: '위력 ×1.5 증폭' },
] as const;

function VictoryHighlight({ game, score, record }: {
  game: GameState; score: number; record?: BossClearRecord;
}) {
  // The codex is updated just after this result opens. Keep the pre-win comparison.
  const [milestone] = useState(() => victoryMilestone(record, score, game.round));
  const hit = game.logs[0];
  return (
    <div className="victory-highlight">
      <img src={`./assets/card_${hit.resolvedColor}.jpg`} alt="" />
      <div>
        <small><Trophy size={14} />{milestone}</small>
        <strong>결정타 · {hit.cardName}</strong>
        <span>{hitSummary(hit)}　최대 피해 {game.stats.maxSingleHit}</span>
      </div>
    </div>
  );
}

export function App() {
  const [bossId, setBossId] = useState<BossId>('vainglory_core');
  const [p1Seeker, setP1Seeker] = useState<SeekerId>('khor');
  const [p2Seeker, setP2Seeker] = useState<SeekerId>('asha');
  const [relicId, setRelicId] = useState<RelicId>('prism_lens');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('normal');
  const [gauntletMode, setGauntletMode] = useState(false);

  const { game, undoStack, redoStack, session, setGame, move } = useRaidSession();
  const handleUndo = useCallback(() => {
    if (move('undo')) {
      sfx.playUndo();
      setScanStatus({ text: '직전 행동을 되돌렸습니다.' });
    }
  }, [move]);
  const handleRedo = useCallback(() => {
    if (move('redo')) setScanStatus({ text: '직전 행동을 다시 적용했습니다.' });
  }, [move]);
  const [volume, setVolume] = useState(sfx.volume);
  const muted = volume === 0;
  const [printOpen, setPrintOpen] = useState(false);
  const [dangerOpen, setDangerOpen] = useState(false);
  const [deckTab, setDeckTab] = useState<DeckTab>('p1');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [scanSheetOpen, setScanSheetOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiConfig, setAiConfig] = useState<AiAgentConfig>(() => loadAiConfig());
  const [aiBusy, setAiBusy] = useState(false);
  const [codex, setCodex] = useState<Partial<Record<BossId, BossClearRecord>>>(() =>
    loadRaidCodex(),
  );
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

  const victoryRecordedRef = useRef(false);
  const [scanStatus, setScanStatus] = useState<{
    text: string;
    isError?: boolean;
    discovery?: boolean;
    impactId?: number;
  } | null>(null);

  useEffect(() => {
    if (game.phase === 'victory' && !victoryRecordedRef.current) {
      victoryRecordedRef.current = true;
      setCodex(recordVictoryToCodex(game));
      setScanSheetOpen(false);
    }
  }, [game]);

  const advance = useCallback((confirmed = false) => {
    const current = session.current.game;
    if (current.pendingColorChoice || analysis.current) return;
    if (current.phase === 'coop_turn' && !confirmed &&
        (current.round === current.maxRounds ||
          estimateBossCounter(current.boss, current.teamProtection).net >= current.teamHp)) {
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

  const turn = useMemo(() => turnProgress(game), [game]);
  const lanternReady = game.players.some(p => p.lanternCharged);
  useEffect(() => {
    if (turn.remaining === 0 || game.phase !== 'coop_turn') setScanSheetOpen(false);
  }, [turn.remaining, game.phase, lanternReady]);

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

  const handleToggleMute = useCallback(() => {
    sfx.toggleMute();
    setVolume(sfx.volume);
  }, []);

  const openSetup = () => {
    setBossId(game.boss.id);
    setP1Seeker(game.players[0].seekerId);
    setP2Seeker(game.players[1].seekerId);
    setRelicId(game.relicId);
    setDifficulty(game.difficulty);
    setGauntletMode(game.gauntletMode);
    setSetupOpen(true);
  };

  const handleRestart = (
    nextBoss: BossId = game.boss.id,
    nextP1: SeekerId = game.players[0].seekerId,
    nextP2: SeekerId = game.players[1].seekerId,
    nextRelic: RelicId = game.relicId,
    nextDifficulty: DifficultyTier = game.difficulty,
    nextGauntlet: boolean = game.gauntletMode,
  ) => {
    victoryRecordedRef.current = false;
    setBossId(nextBoss);
    setP1Seeker(nextP1);
    setP2Seeker(nextP2);
    setRelicId(nextRelic);
    setDifficulty(nextDifficulty);
    setGauntletMode(nextGauntlet);
    setGame(createInitialGameState(
        nextBoss,
        nextP1,
        nextP2,
        nextRelic,
        nextDifficulty,
        nextGauntlet,
      ), 'clear');
    setScanStatus({
      text: nextGauntlet
        ? '3연전 건틀릿 시작! 첫 번째 보스 출현!'
        : '레이드 시작! 카드를 스캔하세요.',
    });
    setSetupOpen(false);
    setInfoOpen(false);
    setDrawerOpen(false);
    setScanSheetOpen(false);
  };

  const handleAdvanceGauntlet = () => {
    victoryRecordedRef.current = false;
    setGame(advanceGauntletStage, 'clear');
    setScanStatus({ text: '다음 보스 출현! 팀 체력 +4 회복' });
  };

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

  const controls = useMemo(() => ({
    onHelp: () => setHelpOpen(true),
    onInfo: () => setInfoOpen(true),
    onMenu: () => setMenuOpen(true),
    onScan: () => { setScanStatus(null); setScanSheetOpen(true); },
    onDeck: () => setDrawerOpen(true),
    onAdvance: () => advance(),
  }), [advance]);

  const cancelColorChoice = () => {
    setGame(clearPendingColorChoice);
    setScanStatus(null);
  };

  const bossTpl = BOSS_TEMPLATES[game.boss.id];
  const activeRelic = RELIC_CATALOG[game.relicId];
  const scaledCurrentBoss = useMemo(() => getScaledBossStats(game.boss.id, game.difficulty),
    [game.boss.id, game.difficulty]);
  const counterEst = useMemo(() => estimateBossCounter(game.boss, game.teamProtection),
    [game.boss, game.teamProtection]);
  const rescue = dangerOpen ? findRescue(game) : null;
  const scanHint = `보스 HP ${game.boss.hp} · 남은 카드 ${turn.remaining}장 · 반격 ${counterEst.net}`;
  const raidGrade =
    game.phase === 'victory' || game.phase === 'defeat'
      ? computeRaidGrade(game)
      : null;
  const bossRecord = codex[game.boss.id];
  const openPrint = () => {
    setMenuOpen(false);
    setDrawerOpen(false);
    setScanSheetOpen(false);
    setPrintOpen(true);
  };

  return (
    <div className="fantasy-app-bg">
      <Battlefield
        game={game} status={scanStatus} muted={muted} busy={aiBusy} canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0} onRedo={handleRedo}
        {...controls} turn={turn} counterDamage={counterEst.net} phaseThreshold={scaledCurrentBoss.phase2HpThreshold}
        onMute={handleToggleMute} onPlay={handleScanCode} onSynergy={handleTriggerSynergy} onUndo={handleUndo}
      />

      {printOpen && <PrintDeck players={game.players} onClose={() => setPrintOpen(false)} />}

      {dangerOpen && (
        <RaidDialog label={game.round === game.maxRounds ? '마지막 라운드' : '치명적인 반격'}
          className="modal-backdrop" onClose={() => setDangerOpen(false)}>
          <div className="choice-modal raid-warning">
            <h3>지금 턴을 끝내면 패배합니다</h3>
            <p>{game.round === game.maxRounds ? `마지막 라운드 · 보스 체력 ${game.boss.hp}`
              : `남은 체력 ${game.teamHp} · 예상 반격 ${counterEst.net}`}</p>
            {rescue ? (
              <button type="button" className="rescue-play" onClick={() => {
                setDangerOpen(false);
                if (rescue.id === 'SYNERGY_ULTIMATE') handleTriggerSynergy();
                else handleScanCode(rescue.id);
              }}>
                <Sparkles size={20} />
                <span><strong>{rescue.name} 사용</strong>
                  <small>{rescue.lethal ? '이번 공격으로 확정 처치' : `바로 턴을 끝내도 체력 최소 ${rescue.minHp} 남음`}</small>
                </span>
              </button>
            ) : <p>다른 카드를 스캔하거나 직전 행동을 되돌려 공격 순서를 바꿔 보세요.</p>}
            <div className="result-actions">
              <button type="button" data-initial-focus className="btn-phase-next" onClick={() => setDangerOpen(false)}>다시 선택</button>
              {!rescue && !!undoStack.length && <button type="button" className="btn-ghost"
                onClick={() => { setDangerOpen(false); handleUndo(); }}>되돌리기</button>}
              <button type="button" className="btn-ghost" onClick={() => advance(true)}>턴 종료</button>
            </div>
          </div>
        </RaidDialog>
      )}

      {menuOpen && (
        <RaidDialog label="메뉴" className="sheet-backdrop" onClose={() => setMenuOpen(false)}>
          <div className="sheet-panel menu-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h3>메뉴</h3>
              <button
                type="button"
                className="sheet-close"
                onClick={() => setMenuOpen(false)}
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
            <div className="sheet-body menu-body">
              <div className="menu-brand-row">
                <img src={getBossPortraitUrl(game.boss.id)} alt="" />
                <span className="menu-brand">AETHERIA</span>
                <span className="menu-brand-sub">
                  {game.boss.name} · R{game.round}/{game.maxRounds} · {PHASE_LABEL[game.phase]}
                </span>
              </div>

              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setInfoOpen(true);
                }}
              >
                <Swords size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>전투 정보</strong>
                  <small>콤보 · 반격 예측 · 유물 · 최근 액션</small>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setDrawerOpen(true);
                }}
              >
                <Layers size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>카드 덱 / 룬 도감</strong>
                  <small>가상 카드 · 발견한 룬 · AI 도감</small>
                </span>
              </button>
              <button type="button" className="menu-item" onClick={openPrint}>
                <Printer size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>실물 QR 카드 인쇄</strong>
                  <small>입문 덱 10장 · 현재 편성 · 전체 덱</small>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  openSetup();
                }}
              >
                <SlidersHorizontal size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>덱 / 유물</strong>
                  <small>보스·난이도·탐구자·유물 변경</small>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setHelpOpen(true);
                }}
              >
                <HelpCircle size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>보스 기믹</strong>
                  <small>원소 반응표 · 보스 패턴 안내</small>
                </span>
              </button>

              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setAiSettingsOpen(true);
                }}
              >
                <Bot size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>AI 설정</strong>
                  <small>
                    현재:{' '}
                    {aiConfig.mode === 'demo'
                      ? '데모 AI'
                      : aiConfig.mode === 'local'
                        ? '로컬 AI'
                        : aiConfig.mode === 'gemini'
                          ? 'Gemini'
                          : 'OpenAI'}
                  </small>
                </span>
              </button>

              <div className="menu-item sound-options">
                <button type="button" onClick={handleToggleMute}>
                  {muted ? <VolumeX size={18} className="menu-icon" /> : <Volume2 size={18} className="menu-icon" />}
                  <strong>사운드 {muted ? '켜기' : '끄기'}</strong>
                </button>
                <input type="range" min="0" max="100" step="1" aria-label="효과음 크기"
                  aria-valuetext={`${volume}%`} value={volume}
                  onChange={event => {
                    sfx.setVolume(event.target.valueAsNumber);
                    setVolume(sfx.volume);
                  }} />
                <span>{volume}%</span>
              </div>

              <button
                type="button"
                className="menu-item menu-item-danger"
                onClick={() => {
                  setMenuOpen(false);
                  handleRestart();
                }}
              >
                <RotateCcw size={18} className="menu-icon" />
                <span className="menu-item-text">
                  <strong>레이드 다시 시작</strong>
                </span>
              </button>
            </div>
          </div>
        </RaidDialog>
      )}

      {scanSheetOpen && game.phase === 'coop_turn' && (
        <RaidDialog label="카드 스캔" className="sheet-backdrop" onClose={() => setScanSheetOpen(false)}>
          <div
            className="sheet-panel sheet-panel-tall"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-head">
              <h3>카드 스캔</h3>
              <div className="reader-history">
                <button type="button" className="sheet-close" aria-label="되돌리기" title="되돌리기"
                  disabled={aiBusy || !undoStack.length} onClick={handleUndo}><Undo2 size={17} /></button>
                <button type="button" className="sheet-close" aria-label="다시 실행" title="다시 실행"
                  disabled={aiBusy || !redoStack.length} onClick={handleRedo}><Redo2 size={17} /></button>
              </div>
              <button
                type="button"
                className="sheet-close"
                onClick={() => setScanSheetOpen(false)}
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
            <div className="scanner-sheet-body">
              <QrVisionScanner
                game={game}
                battleHint={scanHint}
                scanTip={!turn.remaining ? '남은 카드가 없어 충전된 랜턴만 쓸 수 있어요.'
                  : game.difficulty === 'abyss' ? battleTip(game, turn) : undefined}
                onScan={(code, handsFree, color) => {
                  const error = handleScanCode(code, color);
                  if (!handsFree && !error) setScanSheetOpen(false);
                  return error;
                }}
                onCaptureForAi={(img, handsFree) => {
                  if (!handsFree) setScanSheetOpen(false);
                  void handleCaptureForAi(img);
                }}
                onRequireAiConfig={() => {
                  setScanSheetOpen(false);
                  setScanStatus({
                    text: '자동 인식을 사용하려면 먼저 AI 에이전트를 설정하세요.',
                    isError: true,
                  });
                  setAiSettingsOpen(true);
                }}
                aiConfigured={isAiConfigured(aiConfig)}
                aiBusy={aiBusy}
                disabled={!!game.pendingColorChoice || (!turn.remaining && !lanternReady)}
                lastScanStatus={scanStatus}
              />
            </div>
            <div className="sheet-foot-row">
              <button
                type="button"
                className="quick-action"
                onClick={() => {
                  setScanSheetOpen(false);
                  setDrawerOpen(true);
                }}
              >
                <Layers size={16} />
                카드 덱
              </button>
              <button type="button" className="quick-action" onClick={openPrint}>
                <Printer size={15} /> QR 카드 인쇄
              </button>
            </div>
          </div>
        </RaidDialog>
      )}

      {infoOpen && (
        <RaidDialog label="전술 정보" className="sheet-backdrop" onClose={() => setInfoOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h3>전술 정보</h3>
              <button
                type="button"
                className="sheet-close"
                onClick={() => setInfoOpen(false)}
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
            <div className="sheet-body">
              <div className="sheet-quick-actions">
                <button
                  type="button"
                  className="quick-action"
                  onClick={() => {
                    setInfoOpen(false);
                    setDrawerOpen(true);
                  }}
                >
                  <Layers size={16} />
                  카드 덱
                </button>
                <button
                  type="button"
                  className="quick-action"
                  onClick={() => {
                    setInfoOpen(false);
                    openSetup();
                  }}
                >
                  <SlidersHorizontal size={16} />
                  덱/유물
                </button>
                <button
                  type="button"
                  className="quick-action"
                  onClick={() => {
                    setInfoOpen(false);
                    setHelpOpen(true);
                  }}
                >
                  <HelpCircle size={15} />
                  보스 기믹
                </button>
                <button
                  type="button"
                  className="quick-action"
                  onClick={() => {
                    setInfoOpen(false);
                    setAiSettingsOpen(true);
                  }}
                >
                  <Bot size={15} className="accent-amber" />
                  {aiConfig.mode === 'demo'
                    ? '데모 AI'
                    : aiConfig.mode === 'local'
                      ? '로컬 AI'
                      : aiConfig.mode === 'gemini'
                        ? 'Gemini'
                        : 'OpenAI'}
                </button>
              </div>

              <div className="relic-badge-pill" title={activeRelic.description}>
                <Gem size={13} className="accent-amber" />
                <span className="relic-badge-name">유물 · {activeRelic.name}</span>
                <small className="relic-badge-sub">{activeRelic.subtitle}</small>
              </div>

              {game.lastReaction && (
                <section
                  key={game.lastReaction.id}
                  className={`hud-block reaction-banner reaction-${game.lastReaction.kind}`}
                >
                  <div className="reaction-head">
                    <Sparkles size={13} />
                    <strong>원소 반응 · {game.lastReaction.title}</strong>
                  </div>
                  <span className="reaction-detail">{game.lastReaction.detail}</span>
                </section>
              )}

              {game.fieldEcho && (
                <div className={`field-echo-pill echo-${game.fieldEcho.kind}`}>
                  <Sparkles size={12} />
                  <span>
                    {game.fieldEcho.title} · {game.fieldEcho.effectText}
                  </span>
                </div>
              )}

              {game.lastAiAction && (
                <section className="hud-block ai-callout-block">
                  <div className="hud-label">
                    <Bot size={14} className="accent-amber" /> AI: {game.lastAiAction.cardName}
                  </div>
                  <p className="ai-battle-cry">“{game.lastAiAction.battleCry}”</p>
                  {game.lastAiAction.reactionHint && (
                    <span className="ai-reaction-hint">{game.lastAiAction.reactionHint}</span>
                  )}
                </section>
              )}

              <section className="hud-block intent-block">
                <div className="hud-head-row">
                  <span className="hud-label">
                    <Swords size={14} /> {game.boss.intent.title}
                  </span>
                  {counterEst.weakened > 0 && (
                    <span className="intent-tag-weaken">-균열 {counterEst.weakened}</span>
                  )}
                </div>
                <div className="intent-number-row">
                  <span className="intent-dmg">{counterEst.net}</span>
                  <span className="intent-sub">
                    예상 {counterEst.raw} · 방어 -{counterEst.absorbed}
                    {game.boss.intent.pierceGuard > 0
                      ? ` (관통 ${game.boss.intent.pierceGuard})`
                      : ''}
                  </span>
                </div>
                <p className="intent-desc">{game.boss.intent.description}</p>
                {game.boss.challenges.length > 0 && (
                  <div className="challenge-chips">
                    {game.boss.challenges.map((ch) => (
                      <span key={ch.id} className="challenge-pill">
                        <Zap size={11} /> {ch.name} ({COLOR_KO[ch.requiredColor]}으로 제거)
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <section className="hud-block">
                <div className="hud-head-row">
                  <span className="hud-label">
                    <Flame size={14} /> 콤보 체인
                  </span>
                  <button
                    type="button"
                    className="btn-ghost btn-undo"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0 || game.phase !== 'coop_turn'}
                    title="직전 스캔 취소 (Ctrl+Z)"
                  >
                    <Undo2 size={11} />
                    되돌리기
                  </button>
                  {game.activeChain.mainCard && (
                    <button
                      type="button"
                      className="btn-ghost btn-confirm-chain"
                      onClick={() =>
                        setGame(commitCurrentChain, 'push')
                      }
                    >
                      확정
                    </button>
                  )}
                </div>
                <div className="combo-slots">
                  <div
                    className={`combo-pill ${
                      game.activeChain.mainCard
                        ? `filled dot-${game.activeChain.resolvedColor ?? 'red'}`
                        : ''
                    }`}
                  >
                    <small>메인</small>
                    <strong>
                      {game.activeChain.mainCard
                        ? game.activeChain.mainCard.name
                        : '카드 스캔'}
                    </strong>
                  </div>
                  <div className="combo-boosts">
                    {[0, 1].map((idx) => {
                      const b = game.activeChain.boostCards[idx];
                      return (
                        <div key={idx} className={`combo-pill boost ${b ? 'filled' : ''}`}>
                          <small>부스트 {idx + 1}</small>
                          <strong>{b ? `+${b.boostValue}` : '—'}</strong>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="tactical-hint-line">{getTacticalHint(game)}</div>
              </section>

              {game.phase === 'boss_counter' && (
                <button type="button" className="quick-action" onClick={() => setGame(proceedToMaintenance)}>
                  정비로 · 탈진 선언
                </button>
              )}
              <section className="hud-block feed-block">
                <div className="hud-label">최근 액션</div>
                <div className="recent-feed">
                  {game.logs.length === 0 ? (
                    <span className="feed-empty">스캔 대기 중</span>
                  ) : (
                    game.logs.slice(0, 6).map((entry, idx) => (
                      <div
                        key={`${entry.id}-${idx}`}
                        className={`feed-row feed-${entry.resolvedColor}`}
                      >
                        <span className="feed-name">
                          {entry.isBoost ? '↳ ' : ''}
                          {entry.cardName}
                          <small className="raid-log-note">
                            {entry.shieldDamage != null && `${hitSummary(entry)} · `}{entry.note}
                          </small>
                        </span>
                        <strong className="feed-val">
                          {entry.damageDealt > 0 ? `-${entry.damageDealt}` : '발동'}
                        </strong>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="hud-block">
                <div className="hud-head-row">
                  <span className="hud-label">
                    <Heart size={14} /> 팀
                  </span>
                  <span className="intent-sub">
                    체력 {game.teamHp}/{game.maxTeamHp} · 방어막 +{game.teamProtection}
                  </span>
                </div>
                <div className="players-strip">
                  {game.players.map((player) => (
                    <div
                      key={player.slot}
                      className={`player-card player-${player.primaryColor}`}
                    >
                      <div className="player-identity">
                        <img className="player-portrait" src={getSeekerPortraitUrl(player.seekerId)} alt="" />
                        <span className="player-slot-badge">P{player.slot + 1}</span>
                        <strong>{player.name.split(' ')[0]}</strong>
                        <span
                          className={`lantern-icon ${
                            player.lanternCharged ? 'charged' : ''
                          }`}
                        >
                          <Flame size={14} />
                          {player.lanternCharged ? 'ON' : '랜턴'}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-exhaust"
                        disabled={
                          game.phase !== 'maintenance' && game.phase !== 'coop_turn'
                        }
                        onClick={() =>
                          setGame(g => declareExhaustion(g, player.slot), game.phase === 'coop_turn' ? 'push' : 'keep')
                        }
                      >
                        탈진
                      </button>
                    </div>
                  ))}
                </div>
                <div className="synergy-box">
                  <div className="synergy-meter-card">
                    <div className="synergy-meter-head">
                      <span>
                        <Sparkles size={12} /> 합동 궁극기
                      </span>
                      <strong>{game.synergyGauge}%</strong>
                    </div>
                    <div className="synergy-track">
                      <div
                        className="synergy-fill"
                        style={{ width: `${Math.min(100, game.synergyGauge)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </RaidDialog>
      )}

      {game.pendingColorChoice && (
        <CardForecast game={game} card={game.pendingColorChoice.card}
          onPlay={handleScanCode} onClose={cancelColorChoice} />
      )}

      {helpOpen && (
        <RaidDialog label="보스 기믹" className="modal-backdrop" onClose={() => setHelpOpen(false)}>
          <div className="choice-modal help-modal" onClick={(e) => e.stopPropagation()}>
            <span className="modal-eyebrow">AETHERIA · 비전 보스 레이드</span>
            <div className="help-heading">
              <img src={getBossPortraitUrl(game.boss.id)} alt="" />
              <div><h3>{game.boss.name}</h3><span>{game.boss.subtitle}</span></div>
              <button type="button" className="icon-btn" aria-label="닫기" onClick={() => setHelpOpen(false)}><X size={18} /></button>
            </div>
            <p>매 턴 카드를 3장까지 쓰고 턴을 종료하세요. 같은 색 보호막을 먼저 깨고 남은 위력으로 본체를 공격합니다. 남은 보호막만큼 반격이 강해집니다.</p>
            <p>실물 QR은 카드 스캔으로 읽고, 화면의 카드도 눌러 쓸 수 있습니다. 일반 QR을 읽으면 전용 룬이 생깁니다.</p>
            <p>피해 예측에서 세 카드의 피해와 반격을 비교하세요. 되돌린 뒤 다시 실행하면 주사위 결과도 그대로 돌아옵니다.</p>
            <p className="cheat-rules-line">단축키　1 빨강 · 2 초록 · 3 파랑 · S 스캔 · D 덱 · P 피해 예측 · L 공명 · N 턴 진행 · Ctrl/⌘ + Z 되돌리기 · Ctrl/⌘ + Shift + Z 다시 실행</p>
            <div className="reaction-cheatsheet">
              {REACTION_GUIDE.map(({ kind, first, second, title, detail }) => (
                <div className={`cheat-pill cheat-${kind}`} key={kind}>
                  <span>
                    <ElementEmblem color={first} size={19} />{COLOR_KO[first]} +
                    <ElementEmblem color={second} size={19} />{COLOR_KO[second]}
                  </span>
                  <div><strong>{title}</strong><small>{detail}</small></div>
                </div>
              ))}
            </div>
            <p className="cheat-rules-line">
              {game.difficulty === 'abyss'
                ? '심연에서는 표시된 세 가지 색을 순서대로 이어 내면 그로기가 발동합니다. 랜턴과 공명은 순서에 영향을 주지 않습니다.'
                : '한 라운드에 원소 반응을 두 번 일으키거나 마지막 보호막을 파쇄하면 그로기가 발동합니다.'}{' '} 그로기 중에는 반격이 무효화되고 속성 카드의 본체 피해가 25% 증가합니다. 충전된 랜턴과 공명은 카드 수를 소모하지 않으며 피해 배율이 적용되지 않습니다.
            </p>
            <p className="cheat-rules-line">
              동료의 같은 색 카드 두 장을 연달아 부스트하면 트리플 체인으로 위력 +4와 공명 +15를 얻습니다. 첫 3장으로 트리플 체인을 완성하거나 2라운드부터 첫 카드로 약점을 맞히면 한 장을 더 쓸 수 있습니다. 두 조건을 다 만족해도 최대 4장입니다.
            </p>
            <ul className="gimmick-list">
              <li>현재 난이도에서 보스 체력이 {scaledCurrentBoss.phase2HpThreshold} 이하가 되면 2페이즈에 진입합니다.</li>
              {bossTpl.gimmickSummary.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
            <button
              type="button"
              className="btn-phase-next"
              onClick={() => setHelpOpen(false)}
            >
              확인
            </button>
          </div>
        </RaidDialog>
      )}

      {(game.phase === 'victory' || game.phase === 'defeat') && raidGrade && (
        <RaidDialog label="레이드 결과" className={`modal-backdrop raid-outcome-${game.phase}`}
          deferPause={game.phase === 'victory'}>
          <div className={`result-modal result-${game.phase}`}>
            <span className="modal-eyebrow">AETHERIA · 비전 보스 레이드</span>
            <div className="result-header-row">
              <div>
                <h2>{game.phase === 'victory' ? '레이드 승리!' : '레이드 패배'}</h2>
                <p className="result-end-reason">{game.endReason}</p>
              </div>
              <div className={`rank-badge rank-${raidGrade.rank}`}>
                <strong>{raidGrade.rank}</strong>
                <span>{raidGrade.label}</span>
                <small>{raidGrade.score}점</small>
              </div>
            </div>

            {game.phase === 'victory' && <VictoryHighlight game={game} score={raidGrade.score} record={bossRecord} />}
            {game.phase === 'defeat' && (
              <p className="raid-retry-tip">{game.difficulty === 'abyss'
                ? '세 색을 화면 순서대로 이어 그로기를 노려보세요. 두 번째 라운드부터는 약점 선공으로 한 장을 더 쓸 수 있습니다.'
                : game.boss.id === 'kalos_prime'
                  ? '파랑 보호막을 먼저 깨고 충전된 랜턴으로 무적 결계를 해제하세요.'
                  : '보호막 세 개를 모두 깨면 반격을 막을 수 있어요. 빨강과 파랑을 조합하면 모든 보호막이 1씩 줄어듭니다.'}</p>
            )}
            <div className="result-stats-grid">
              <div className="stat-cell">
                <small>라운드</small>
                <strong>
                  {game.round}/{game.maxRounds}
                </strong>
              </div>
              <div className="stat-cell">
                <small>팀 체력</small>
                <strong>
                  {game.teamHp}/{game.maxTeamHp}
                </strong>
              </div>
              <div className="stat-cell">
                <small>총 피해</small>
                <strong>{game.stats.totalDamageDealt}</strong>
              </div>
              <div className="stat-cell">
                <small>원소 반응</small>
                <strong>{game.stats.reactionsTriggered}</strong>
              </div>
              <div className="stat-cell">
                <small>방패 파쇄</small>
                <strong>{game.stats.shieldsBroken}</strong>
              </div>
              <div className="stat-cell">
                <small>그로기</small>
                <strong>{game.boss.staggerCount}</strong>
              </div>
            </div>

            {game.phase === 'victory' &&
              game.gauntletMode &&
              game.gauntletStage === GAUNTLET_ORDER.length - 1 && (
                <div className="gauntlet-complete-banner">
                  <Trophy size={14} />
                  <strong>
                    3연전 건틀릿 완전 제패! · 총합{' '}
                    {game.gauntletTotalScore + raidGrade.score}점
                  </strong>
                </div>
              )}

            {bossRecord && (
              <div className="codex-record-bar">
                <Trophy size={13} className="accent-amber" />
                <span>
                  {bossRecord.clears}회 토벌 · 최고 <strong>{bossRecord.bestRank}랭크 {bossRecord.bestScore}점</strong> · 최단 {bossRecord.bestRounds}R
                </span>
              </div>
            )}

            <div className="result-actions">
              {game.phase === 'victory' &&
              game.gauntletMode &&
              game.gauntletStage < GAUNTLET_ORDER.length - 1 ? (
                <button
                  type="button"
                  className="btn-phase-next"
                  onClick={handleAdvanceGauntlet}
                >
                  다음 보스 진격! ({game.gauntletStage + 2}/{GAUNTLET_ORDER.length})
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-phase-next"
                  onClick={() => handleRestart()}
                >
                  다시 도전
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                onClick={() => openSetup()}
              >
                보스 변경
              </button>
            </div>
          </div>
        </RaidDialog>
      )}

      {setupOpen && (
        <RaidDialog label="보스 및 덱 편성" className="modal-backdrop" onClose={() => setSetupOpen(false)}>
          <div className="setup-modal" onClick={(e) => e.stopPropagation()}>
            <span className="modal-eyebrow">AETHERIA · 비전 보스 레이드</span>
            <h3>보스 및 덱 편성</h3>
            <div className="setup-group">
              <label>레이드 모드</label>
              <div className="mode-toggle-row">
                <button
                  type="button"
                  className={`mode-toggle-btn ${!gauntletMode ? 'selected' : ''}`}
                  onClick={() => setGauntletMode(false)}
                >
                  단일 보스
                </button>
                <button
                  type="button"
                  className={`mode-toggle-btn ${gauntletMode ? 'selected' : ''}`}
                  onClick={() => setGauntletMode(true)}
                >
                  3연전 건틀릿 (보스 러시)
                </button>
              </div>
              {gauntletMode && (
                <div className="gauntlet-preview-strip">
                  바인글로리 코어 → 칼로스 프라임 → 크로노스 웜 (연전 시 공명·유물 유지, 팀 체력 +4 회복)
                </div>
              )}
            </div>

            <div className="setup-group">
              <label>난이도 선택</label>
              <div className="difficulty-picker-grid">
                {(['normal', 'heroic', 'abyss'] as DifficultyTier[]).map((tier) => {
                  const meta = DIFFICULTY_META[tier];
                  return (
                    <button
                      key={tier}
                      type="button"
                      className={`difficulty-opt difficulty-opt-${tier} ${
                        difficulty === tier ? 'selected' : ''
                      }`}
                      onClick={() => setDifficulty(tier)}
                      title={meta.description}
                    >
                      <strong>{meta.label}</strong>
                      <small>{meta.description}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="setup-group">
              <label>보스 선택</label>
              <div className="setup-options">
                {(Object.keys(BOSS_TEMPLATES) as BossId[]).map((id) => {
                  const tpl = BOSS_TEMPLATES[id];
                  const scaled = getScaledBossStats(id, difficulty);
                  const rec = codex[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={gauntletMode}
                      className={`setup-opt ${
                        !gauntletMode && bossId === id ? 'selected' : ''
                      }`}
                      onClick={() => setBossId(id)}
                    >
                      <div className="setup-boss-row">
                        <img
                          src={getBossPortraitUrl(id)}
                          alt={tpl.name}
                          className="setup-boss-thumb"
                        />
                        <div className="setup-boss-info">
                          <div className="setup-opt-top">
                            <strong>{tpl.name}</strong>
                            {rec && (
                              <span className="codex-clear-pill">
                                최고 {rec.bestRank} · {rec.clears}승
                                {rec.bestDifficulty && rec.bestDifficulty !== 'normal'
                                  ? ` (${rec.bestDifficulty.toUpperCase()})`
                                  : ''}
                              </span>
                            )}
                          </div>
                          <span>
                            {tpl.subtitle} · {scaled.maxHp} HP · 방패 {scaled.baseShields.red}/
                            {scaled.baseShields.green}/{scaled.baseShields.blue}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="setup-row">
              <div className="setup-group">
                <label htmlFor="p1Seeker">P1 카드 덱</label>
                <div className="setup-seeker-select-row">
                  <img
                    src={getSeekerPortraitUrl(p1Seeker)}
                    alt={SEEKER_ROSTER[p1Seeker].name}
                    className="setup-seeker-thumb"
                  />
                  <select id="p1Seeker"
                    value={p1Seeker}
                    onChange={(e) => setP1Seeker(e.target.value as SeekerId)}
                  >
                    {(Object.keys(SEEKER_ROSTER) as SeekerId[]).map((sid) => (
                      <option key={sid} value={sid}>
                        {SEEKER_ROSTER[sid].name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="setup-group">
                <label htmlFor="p2Seeker">P2 카드 덱</label>
                <div className="setup-seeker-select-row">
                  <img
                    src={getSeekerPortraitUrl(p2Seeker)}
                    alt={SEEKER_ROSTER[p2Seeker].name}
                    className="setup-seeker-thumb"
                  />
                  <select id="p2Seeker"
                    value={p2Seeker}
                    onChange={(e) => setP2Seeker(e.target.value as SeekerId)}
                  >
                    {(Object.keys(SEEKER_ROSTER) as SeekerId[]).map((sid) => (
                      <option key={sid} value={sid}>
                        {SEEKER_ROSTER[sid].name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="setup-group">
              <label>전술 유물 선택 (1개 장착)</label>
              <div className="relic-picker-grid">
                {RELIC_LIST.map((relic) => (
                  <button
                    key={relic.id}
                    type="button"
                    className={`relic-opt ${relicId === relic.id ? 'selected' : ''}`}
                    onClick={() => setRelicId(relic.id)}
                  >
                    <div className="relic-opt-head">
                      <strong>{relic.name}</strong>
                      <span>{relic.subtitle}</span>
                    </div>
                    <small>{relic.description}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="setup-footer">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setSetupOpen(false)}
              >
                닫기
              </button>
              <button
                type="button"
                className="btn-phase-next"
                onClick={() =>
                  handleRestart(
                    bossId,
                    p1Seeker,
                    p2Seeker,
                    relicId,
                    difficulty,
                    gauntletMode,
                  )
                }
              >
                {gauntletMode ? '3연전 건틀릿 시작' : '레이드 시작'}
              </button>
            </div>
          </div>
        </RaidDialog>
      )}

      {drawerOpen && <QrTestDrawer
        tab={deckTab} setTab={setDeckTab}
        onPrint={openPrint}
        onClose={() => setDrawerOpen(false)}
        p1Seeker={game.players[0].seekerId}
        p2Seeker={game.players[1].seekerId}
        onSimulateScan={handleScanCode}
        onSimulateAiImage={!aiBusy && game.phase === 'coop_turn' ? handleCaptureForAi : undefined}
        grimoire={grimoire}
        onCastGrimoireCard={game.phase === 'coop_turn' ? card => castAiAction(card, '도감') : undefined}
        onClearGrimoire={handleClearGrimoire}
      />}

      {aiSettingsOpen && <AiSettingsModal
        config={aiConfig}
        onClose={() => setAiSettingsOpen(false)}
        onSave={handleSaveAiConfig}
      />}
    </div>
  );
}

export default App;
