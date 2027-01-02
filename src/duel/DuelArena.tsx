import { useEffect, useReducer, useState, type CSSProperties, type MouseEventHandler } from 'react';
import { ArrowLeft, CircleHelp, Flame, Shield, Swords, Volume2, VolumeX } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { RubyHeart } from '../components/FantasyIcons';
import { activePlayer, AWAKEN_AT, BOSS_HP, createDuel, duelReducer, LANTERN, resolveClash,
  TEAM_HP, type Duel, type Player, type Target } from './rules';
import { DuelHelp, DuelResult } from './DuelDialogs';
import './duel.css';

const targets = ['core', 'fist'] as const;
const soloKeys = ['1', '2'];
const leftKeys = ['A', 'S'];
const rightKeys = ['K', 'L'];
const players = [1, 2] as const;

function Arena({ game, strike }: { game: Duel; strike: (target: Target) => void }) {
  const { history, phase, first, pattern } = game;
  const clash = history.at(-1);
  const impact = phase === 'impact' && clash;
  const round = Math.min(pattern.length - 1, history.length - Number(phase === 'impact'));
  const solo = game.mode === 'solo';
  const action = impact && clash.boss ? (clash.first === clash.second ? clash.first : 'split') : undefined;
  return (
    <div className="duel-field" data-action={action} data-power={pattern[round]}>
      <div className="duel-rig">
        <div className="duel-body">
          <img className="duel-golem" alt="" src="./assets/vainglory_core.png" draggable="false" />
          <div className="duel-core-glow" />
          <div className="duel-arm">
            <img alt="" src="./assets/duel-gauntlet.svg" draggable="false" />
          </div>
        </div>
        {targets.map(target => {
          const name = target === 'core' ? '가슴' : '주먹';
          const mark = <><i aria-hidden="true" /><span>{name}</span>
            {first === target && <b className="duel-spark" aria-hidden="true" />}</>;
          const cls = 'duel-mark ' + target + (first === target ? ' marked' : '');
          return solo ? (
            <button key={target} className={cls} type="button" aria-label={name + ' 직접 타격'}
              disabled={phase !== 'aim'} onClick={() => strike(target)}>{mark}</button>
          ) : <div key={target} className={cls} aria-hidden="true">{mark}</div>;
        })}
        {impact && <div className="duel-impact" aria-hidden="true">
          <b>−{clash.attack}</b>
          <span>{!clash.boss ? '격파!' : action === 'fist' ? '반사!' : clash.awakening ? '각성 +2' : action === 'core' ? '강타!' : '방어!'}</span>
        </div>}
        {phase === 'lantern' && <div className="duel-beam" aria-hidden="true"><b>−{LANTERN}</b></div>}
      </div>
    </div>
  );
}

function VitalBar({ game }: { game: Duel }) {
  const charges = game.history.length - Number(!game.team);
  return (
    <div className="duel-vitals">
      <div role="img" data-critical={game.team === 1} aria-label={`팀 체력 ${game.team} / ${TEAM_HP}`}>
        {Array.from({ length: TEAM_HP }, (_, i) =>
          <span key={i} data-empty={i >= game.team}><RubyHeart size={32} /></span>)}
      </div>
      <div role="img" aria-label={`랜턴 충전 ${charges} / 3, 완충 시 피해 ${LANTERN}`}>
        <Flame size={19} aria-hidden="true" />랜턴
        {game.pattern.map((_, i) => <i key={i} data-lit={i < charges} />)}
        <b>−{LANTERN}</b>
      </div>
    </div>
  );
}

function Actions({ game, player, strike }: {
  game: Duel; player: Player; strike: (target: Target) => void;
}) {
  const solo = game.mode === 'solo';
  const keys = solo ? soloKeys : player === 1 ? leftKeys : rightKeys;
  const enabled = game.phase === 'aim' && activePlayer(game) === player;
  return (
    <div className="duel-pad" data-active={enabled} role="group" aria-label={solo ? '타격' : player + 'P 타격'}>
      {!solo && <strong>{player}P</strong>}
      {targets.map((target, i) => {
        const isCore = target === 'core';
        const preview = game.first && enabled
          ? resolveClash(game, game.pattern[game.history.length], game.first, target) : null;
        const name = isCore ? '가슴' : '주먹';
        const effect = preview ? `피해 ${preview.attack} · 반격 ${preview.hurt}` : isCore ? '강한 공격' : '반격 방어';
        return (
          <button key={target} type="button" className={'duel-strike ' + target} disabled={!enabled}
            onClick={() => strike(target)} aria-keyshortcuts={keys[i]}
            aria-label={`${solo ? '' : player + 'P '}${name} · ${effect}${preview?.awakening ? ' · 각성' : ''}`}>
            <kbd>{keys[i]}</kbd>
            {isCore ? <Swords aria-hidden="true" /> : <Shield aria-hidden="true" />}
            <span>{name}</span>
            {preview ? <small data-lethal={!preview.team}>
              <span>피해 {preview.attack}</span>
              <span>반격 {preview.hurt}</span>
              {preview.awakening && <em>{!preview.hurt ? '각성 방어' : '각성 +2'}</em>}
            </small> : <small>{effect}</small>}
          </button>
        );
      })}
    </div>
  );
}

function Guide({ game }: { game: Duel }) {
  const { phase, first, history } = game;
  const last = history.at(-1);
  const turn = game.mode === 'coop' ? activePlayer(game) + 'P · ' : '';
  let text: string;
  if (phase === 'lantern') text = '랜턴 발사!  피해 ' + LANTERN;
  else if (phase === 'impact' && last) {
    text = !last.boss ? '반격 전에 격파!' :
      `피해 ${last.attack} · ${last.awakening ? '각성! ' : ''}${last.hurt ? '반격 ' + last.hurt : '반격 무효'}`;
  } else if (first) {
    text = first === 'core' ? '가슴 적중! 한 대 더 칠까?' : '주먹 적중! 한 번 더 막으면 반사';
  } else if (history.length === 2) {
    text = game.boss <= LANTERN ? '반격만 버티면 랜턴으로 승리!' : `보스 체력 ${LANTERN}까지 깎고 버티면 승리!`;
  } else if (last) {
    text = `직전 피해 ${last.attack} · 받은 반격 ${last.hurt}`;
  } else text = game.mode === 'solo' ? '가슴과 주먹 중 골라 두 번 치세요' : '아래에서 각자 한 대씩 치세요';
  return (
    <div className="duel-guide" role="status" aria-atomic="true">
      {phase === 'aim' && <strong>{turn}{first ? '둘째 타' : '첫 타'}</strong>}
      <span>{text}</span>
    </div>
  );
}

export function DuelArena({ mode, onExit }: { mode: Duel['mode']; onExit: MouseEventHandler<HTMLButtonElement> }) {
  const [game, dispatch] = useReducer(duelReducer, mode, createDuel);
  const [help, setHelp] = useState(false);
  const [muted, setMuted] = useState(!sfx.volume);
  const solo = mode === 'solo';
  const { phase, history, first, boss, pattern } = game;
  const finished = phase === 'victory' || phase === 'defeat';
  const ready = phase === 'aim';
  const active = history.length - Number(phase === 'impact');
  const last = history.at(-1);
  const strike = (player: Player, target: Target) => dispatch({ type: 'hit', player, target });

  useEffect(() => {
    if (first) sfx.playAttributeHit(first === 'core' ? 'red' : 'blue');
    else if (phase === 'impact' && last) {
      if (last.awakening) sfx.playPhaseTwo();
      else if (last.first === 'fist' && last.second === 'fist') sfx.playShieldBreak();
      else if (last.hurt) sfx.playBossCounter();
      else sfx.playElementalReaction('blue');
    } else if (phase === 'lantern') sfx.playAttributeHit('lantern');
    else if (phase === 'victory') sfx.playChainFinisher();
    else if (phase === 'defeat') sfx.playAttributeHit('void');
  }, [first, last, phase]);

  useEffect(() => {
    if (phase !== 'impact' && phase !== 'lantern') return;
    const timer = window.setTimeout(() => dispatch({ type: 'settle' }), phase === 'impact' ? 820 : 680);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (help || !ready) return;
    function press(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const key = e.code.replace(/^(Key|Digit|Numpad)/, '');
      const keys = solo ? soloKeys : leftKeys.includes(key) ? leftKeys : rightKeys;
      const index = keys.indexOf(key);
      if (index === -1) return;
      e.preventDefault();
      dispatch({ type: 'hit', player: keys === rightKeys ? 2 : 1, target: targets[index] });
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [help, ready, solo]);

  return (
    <main className="duel" data-mode={mode} data-phase={phase} data-awake={boss <= AWAKEN_AT}
      aria-label={solo ? '혼자 태엽 결투' : '2인 태엽 결투'}>
      <header className="duel-header">
        <button type="button" onClick={onExit} aria-label="모드 선택으로"><ArrowLeft /></button>
        <div className="duel-heading">
          <h1>바인글로리 코어</h1>
          <div className="duel-track" role="meter" aria-label="보스 체력" aria-valuenow={boss} aria-valuemin={0}
            aria-valuemax={BOSS_HP} style={{ '--duel-hp': (boss / BOSS_HP * 100) + '%' } as CSSProperties}>
            <i /><b>{boss} / {BOSS_HP}</b>
          </div>
        </div>
        <div className="duel-tools">
          <button type="button" aria-label={muted ? '소리 켜기' : '소리 끄기'} onClick={() => {
            sfx.toggleMute(); setMuted(!sfx.volume);
          }}>{muted ? <VolumeX /> : <Volume2 />}</button>
          <button type="button" aria-label="결투 방법" disabled={!ready} onClick={() => setHelp(true)}><CircleHelp /></button>
        </div>
      </header>
      <div className="duel-forecast">
        <span>반격 예고</span>
        <ol>
          {pattern.map((power, i) => (
            <li key={i} data-past={i < active} aria-current={i === active ? 'step' : undefined}
              aria-label={`${i + 1}차 반격 ${power}`}><b>{power}</b></li>
          ))}
        </ol>
        <span>{boss <= AWAKEN_AT ? '각성 완료' : 'HP ' + AWAKEN_AT + ' 각성'}</span>
      </div>
      <Arena game={game} strike={target => strike(1, target)} />
      <section className="duel-dock" aria-label="전투 조작">
        <VitalBar game={game} />
        <Guide game={game} />
        <div className="duel-controls">
          {players.map(player => solo && player === 2 ? null :
            <Actions key={player} game={game} player={player} strike={target => strike(player, target)} />)}
        </div>
      </section>
      {help && <DuelHelp solo={solo} onClose={() => setHelp(false)} />}
      {finished && <DuelResult game={game} retry={() => dispatch({ type: 'retry' })}
        next={() => dispatch({ type: 'next' })} onExit={onExit} />}
    </main>
  );
}
