import { memo, useLayoutEffect, useRef } from 'react';
import { BookOpen, ChevronRight, Gem, HelpCircle, Layers, Redo2, Shield, Sparkles, Swords, Undo2, Volume2, VolumeX } from 'lucide-react';
import { GAUNTLET_ORDER } from '../data/bosses';
import { getPhaseAdvanceLabel, SYNERGY_BUTTON_LABEL } from '../engine/combatEngine';
import { COLOR_NAMES, ELEMENTS } from '../engine/battleHand';
import { isFinalRound, losesAtTurnEnd, roundCounter } from '../engine/roundRules';
import type { turnProgress } from '../engine/turnPath';
import { BossViewportPixi } from './BossViewportPixi';
import { GearEmblem, HourglassIcon, RubyHeart, ShieldCrest } from './FantasyIcons';
import { BattleHand } from './BattleHand';
import type { GameState } from '../types/game';

interface BattleProps {
  game: GameState;
  turn: ReturnType<typeof turnProgress>;
  counterDamage: number;
  phaseThreshold: number;
  status: { text: string; isError?: boolean; discovery?: boolean; impactId?: number } | null;
  canUndo: boolean;
  canRedo: boolean;
  muted: boolean;
  busy: boolean;
  onMenu: () => void;
  onHelp: () => void;
  onInfo: () => void;
  onDeck: () => void;
  onMute: () => void;
  onScan: () => void;
  onPlay: (code: string) => void;
  onSynergy: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onAdvance: () => void;
}

function BossHealth({ game, onHelp, phaseThreshold }: Pick<BattleProps, 'game' | 'onHelp' | 'phaseThreshold'>) {
  const { boss } = game;
  return (
    <button type="button" className="raid-boss" onClick={onHelp} title="보스 기믹과 원소 반응 보기">
      <span className="raid-boss-name">{boss.name}{boss.phase === 2 && <small>각성</small>}</span>
      <span className="raid-track">
        <i className="raid-loss" aria-hidden="true" style={{ width: `${100 * boss.hp / boss.maxHp}%` }} />
        <i style={{ width: `${100 * boss.hp / boss.maxHp}%` }} />
        {boss.phase === 1 && <b style={{ left: `${100 * phaseThreshold / boss.maxHp}%` }} />}
        <strong>{boss.hp} / {boss.maxHp}</strong>
      </span>
      <span className="raid-shields">
        {ELEMENTS.map(color => (
          <span key={color} data-color={color} data-broken={!boss.shields[color]}
            aria-label={`${COLOR_NAMES[color]} 보호막 ${boss.shields[color]}`}>
            <ShieldCrest color={color} broken={!boss.shields[color]} size={44} />
            <strong>{boss.shields[color]}</strong>
            {boss.weaknessColor === color && <small>약점 +2</small>}
          </span>
        ))}
      </span>
    </button>
  );
}

function Team({ game, turn, busy, onInfo, onPlay, onSynergy }: BattleProps) {
  const ready = game.phase === 'coop_turn' && !busy;
  const charged = game.synergyGauge >= 100;
  return (
    <section className="raid-team" aria-label="팀 상태">
      <div className="raid-party" data-playable={ready && turn.remaining > 0}>
        {game.players.map(p => (
          <button type="button" key={p.slot} data-charged={p.lanternCharged} data-color={p.primaryColor}
            onClick={ready && p.lanternCharged ? () => onPlay(`KD_LANTERN_0${p.slot + 1}`) : onInfo}
            title={p.lanternCharged ? '랜턴 사용' : '탐구자 전술 정보'}>
            <img src={`./assets/seeker_${p.seekerId}.jpg`} alt={p.name} />
            {p.lanternCharged && <span>랜턴</span>}
          </button>
        ))}
      </div>
      <button className="raid-vitals" type="button" onClick={onInfo} aria-label={`팀 체력 ${game.teamHp}/${game.maxTeamHp} · 방어 ${game.teamProtection} · 전술 정보`}>
        <span data-hurt={game.logs[0]?.qrCode === 'BOSS_COUNTER' && game.logs[0].round === game.round && game.logs[0].damageDealt > 0}>
          <RubyHeart size={30} /><strong>{game.teamHp}</strong> / {game.maxTeamHp}
        </span>
        <span><Shield size={18} /> {game.teamProtection}</span>
      </button>
      <button type="button" className="raid-ult" data-ready={charged} disabled={!charged || !ready}
        title="공명 100%에 보스 관통 10 · 팀 방어 +3 (L)" aria-keyshortcuts="L" onClick={onSynergy}>
        <i style={{ width: `${game.synergyGauge}%` }} />
        <Sparkles size={17} /><strong>{charged ? SYNERGY_BUTTON_LABEL : '공명'}</strong><span>{game.synergyGauge}%</span>
      </button>
    </section>
  );
}

function Commands({ game, turn, counterDamage: net, busy, onDeck, canUndo, onUndo, canRedo, onRedo, onInfo, onAdvance }: BattleProps) {
  const { boss } = game;
  const ready = game.phase === 'coop_turn';
  const danger = ready && losesAtTurnEnd(game, net);
  const intent = isFinalRound(game) ? '마지막 라운드' : boss.staggered ? '반격 무효' : boss.intent.title;
  const next = getPhaseAdvanceLabel(game);
  return (
    <section className="raid-commands" aria-label="전투 조작">
      <button type="button" className="raid-intent" onClick={onInfo} data-danger={danger} title={boss.intent.description}>
        <Swords />
        <span>{ready ? (boss.staggered ? '그로기' : '예상 반격') : '받은 피해'}
          <small>{ready ? intent : '반격 완료'}</small>
        </span>
        <strong>{ready ? net : roundCounter(game)?.damageDealt ?? '–'}</strong>
      </button>
      <div className="raid-tools" data-redo={canRedo}>
        <button type="button" onClick={onDeck} title="카드 덱과 룬 도감 (D)" aria-label="카드 덱" aria-keyshortcuts="D"><Layers /><span>카드 덱</span></button>
        <button type="button" onClick={onUndo} disabled={!canUndo || !ready} title="되돌리기 (Ctrl+Z)" aria-label="되돌리기"><Undo2 /></button>
        {canRedo && <button type="button" onClick={onRedo} disabled={!ready} title="다시 실행 (Ctrl+Shift+Z)" aria-label="다시 실행"><Redo2 /></button>}
      </div>
      <button type="button" onClick={onAdvance} disabled={busy} className="raid-next" data-active={!ready || !turn.remaining} aria-keyshortcuts="N" title={`${next} (N)`}>
        {next}<ChevronRight />
      </button>
    </section>
  );
}

export const Battlefield = memo(function Battlefield(props: BattleProps) {
  const { game, muted, status, onInfo, onMute, onMenu, onHelp } = props;
  const { boss } = game;
  const hit = game.logs[0];
  const impact = hit && status?.impactId === hit.id ? hit : null;
  const quote = impact && game.effectQueue.some(e => e.id >= impact.id &&
    ['phase_two', 'boss_stagger', 'chain_finisher', 'elemental_reaction', 'synergy_ultimate'].includes(e.kind))
    ? boss.lastBark : null;
  const origin = useRef<DOMRect | null>(null);
  const trail = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = trail.current;
    if (!svg || !impact || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = origin.current ?? svg.parentElement?.querySelector('.raid-reader')?.getBoundingClientRect();
    origin.current = null;
    if (!start) return;
    const { left, top, width, height } = svg.getBoundingClientRect();
    const x = start.left + start.width / 2 - left, y = start.top + start.height / 3 - top;
    const cx = width / 2, cy = height * (width > height ? .424 : .4);
    const bend = (x < cx ? -1 : 1) * Math.min(width * .13, 95);
    svg.querySelectorAll('path').forEach(path => {
      path.setAttribute('d', `M ${x} ${y} Q ${x + bend} ${cy} ${cx} ${cy}`);
    });
  }, [impact]);
  const rolling = game.phase === 'coop_turn' && hit?.round === game.round && hit.id === game.lastDiceRoll?.id;
  return (
    <main className="raid-stage" aria-label="Aetheria 보스 레이드" onClickCapture={event => {
      const button = (event.target as Element).closest('.raid-card, .raid-ult, .raid-finishes button, .raid-party button[data-charged=true]');
      origin.current = button?.getBoundingClientRect() ?? null;
    }}>
      <div className="raid-scene">
        <BossViewportPixi boss={boss} effectQueue={game.effectQueue} lastDiceRoll={rolling ? game.lastDiceRoll : null} />
      </div>
      {impact && <svg ref={trail} key={impact.id} className="cast-trail" data-color={impact.resolvedColor} aria-hidden="true">
        <path pathLength="1" /><path pathLength="1" />
      </svg>}
      <button type="button" className="raid-round" onClick={onInfo} aria-label={`라운드 ${game.round}/${game.maxRounds} · 전술 정보`}>
        <HourglassIcon size={50} />
        <span><small>{game.gauntletMode ? `보스 ${game.gauntletStage + 1}/${GAUNTLET_ORDER.length}` : 'ROUND'}</small>
          <strong>{String(game.round).padStart(2, '0')}</strong> / {game.maxRounds}</span>
      </button>
      <BossHealth game={game} onHelp={onHelp} phaseThreshold={props.phaseThreshold} />
      <div className="raid-options">
        <button type="button" onClick={onHelp} aria-label="게임 방법"><HelpCircle /></button>
        <button type="button" onClick={onMute} aria-label={muted ? '사운드 켜기' : '사운드 끄기'}>{muted ? <VolumeX /> : <Volume2 />}</button>
        <button type="button" onClick={onMenu} aria-label="메뉴 및 설정"><GearEmblem size={50} /></button>
      </div>
      <div className="raid-conditions">
        {boss.invulnerable && <span>무적 결계</span>}
        {boss.temporalStance && <span>{boss.temporalStance === 'accelerate' ? '가속 +1' : '역행'}</span>}
        {boss.isOverheated && <span>과열 +2</span>}
        {boss.isUnstable && <span>불안정 ×1.5</span>}
        {boss.challenges.length > 0 && <button type="button" onClick={onInfo}><BookOpen size={14} />방해 {boss.challenges.length}</button>}
      </div>
      {status && <div className="raid-notices" key={game.nextEventId + status.text}>
        <div className="raid-feedback" role="status" data-quote={!!quote}
          data-error={status.isError} data-discovery={status.discovery}>
          {status.discovery && <Gem size={20} aria-hidden="true" />}{status.text}
        </div>
        {quote && <div className="raid-feedback boss-quote">
          <img src={`./assets/${boss.id}.png`} alt={boss.name} />
          <span>“{quote}”</span>
        </div>}
      </div>}
      <Team {...props} />
      <BattleHand game={game} turn={props.turn} busy={props.busy} onScan={props.onScan}
        onPlay={props.onPlay} onSynergy={props.onSynergy} />
      <Commands {...props} />
    </main>
  );
});
