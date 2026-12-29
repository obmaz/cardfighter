import { memo, useState } from 'react';
import { Dices, Eye, ScanLine, Shield, Sparkles, Swords } from 'lucide-react';
import { battleTip, COLOR_NAMES, ELEMENTS, quickCard, upcomingWeakness } from '../engine/battleHand';
import type { turnProgress } from '../engine/turnPath';
import { CardForecast } from './CardForecast';
import type { GameState } from '../types/game';

interface HandProps {
  game: GameState;
  turn: ReturnType<typeof turnProgress>;
  busy: boolean;
  onScan: () => void;
  onPlay: (id: string) => void;
  onSynergy: () => void;
}

function Finishers({ game, onPlay, onSynergy }: Pick<HandProps, 'game' | 'onPlay' | 'onSynergy'>) {
  const ready = game.phase === 'coop_turn';
  const lanterns = game.players.filter(p => p.lanternCharged);
  if (ready && (lanterns.length || game.synergyGauge >= 100)) {
    return (
      <div className="raid-finishes">
        {lanterns.map(p => (
          <button type="button" key={p.slot} onClick={() => onPlay(`KD_LANTERN_0${p.slot + 1}`)}>
            <strong>P{p.slot + 1} 랜턴</strong><small>관통 12 + 주사위 2</small>
          </button>
        ))}
        {game.synergyGauge >= 100 && (
          <button type="button" className="raid-synergy-card" onClick={onSynergy}>
            <Sparkles strokeWidth={1.3} />
            <strong>성좌 공명</strong><small>관통 10 · 방어 +3</small>
          </button>
        )}
      </div>
    );
  }
  const attacks = game.logs.filter(log => log.round === game.round && log.qrCode !== 'BOSS_COUNTER');
  return (
    <div className="raid-recap">
      <small>{game.round}라운드 · 보호막 포함</small>
      <strong>총 피해 {attacks.reduce((total, entry) => total + entry.damageDealt, 0)}</strong>
      <span>원소 반응 {game.boss.roundReactions}회 {game.boss.staggered && ' · 그로기'}</span>
    </div>
  );
}

function Preview({ game, busy, onPlay }: Pick<HandProps, 'game' | 'busy' | 'onPlay'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="raid-preview" disabled={busy} onClick={() => setOpen(true)}
        aria-keyshortcuts="P" aria-haspopup="dialog" title="피해 예측 (P)"><Eye size={15} />피해 예측</button>
      {open && !busy && <CardForecast game={game} onPlay={id => { setOpen(false); onPlay(id); }} onClose={() => setOpen(false)} />}
    </>
  );
}

export const BattleHand = memo(function BattleHand({ game, turn, busy, onScan, onPlay, onSynergy }: HandProps) {
  const ready = game.phase === 'coop_turn';
  const canScan = ready && (turn.remaining > 0 || game.players.some(p => p.lanternCharged));
  const weakness = upcomingWeakness(game, turn);
  return (
    <section className="battle-hand" aria-label="카드 선택">
      <div className="raid-guide" aria-live="polite">
        <div className="raid-progress">
          <span className="raid-pips" aria-hidden="true">
            {Array.from({ length: turn.limit }, (_, i) => (
              <i key={i} data-color={game.roundPlays[i]?.color} />
            ))}
          </span>
          <strong>{ready ? `남은 카드 ${turn.remaining}장` : '반격 결과'}</strong>
          {ready && !!turn.remaining && <Preview game={game} busy={busy} onPlay={onPlay} />}
        </div>
        <span>{busy ? '카드 분석 중…' : battleTip(game, turn)}</span>
      </div>
      <div className="raid-fan" key={game.round}>
        {weakness ? (
          <div className="raid-card raid-weakness" data-color={weakness}>
            <img src={`./assets/ui/icon_${weakness}.png`} alt="" />
            <strong>다음 약점</strong>
            <small>{COLOR_NAMES[weakness]} 선공 +1장</small>
          </div>
        ) : <button type="button" className="raid-card raid-reader" onClick={onScan}
          aria-label="카드 스캔 열기" aria-keyshortcuts="S" disabled={!canScan || busy}>
          <kbd aria-hidden="true">S</kbd>
          <span className="raid-sigil"><ScanLine strokeWidth={1.6} /></span>
          <strong>카드 스캔</strong>
          <small>QR · 사진</small>
        </button>}
        {ready && turn.remaining > 0 ? ELEMENTS.map((color, i) => {
          const { card, label, boost } = quickCard(game, color);
          const attack = boost ? card.boostValue : card.power;
          return (
            <button type="button" key={color} className="raid-card raid-skill" data-color={color}
              disabled={busy} onClick={() => onPlay(card.id)} aria-keyshortcuts={String(i + 1)}
              aria-label={`${COLOR_NAMES[color]} ${card.name} · ${boost ? '부스트' : '위력'} ${attack} · 주사위 ${card.diceCount} · 보호 ${card.protection} ${label ?? ''}`}
              title={`${card.name} · ${card.description}`}>
              <img alt="" draggable={false} className="raid-art" src={`./assets/card_${color}.jpg`} />
              <img alt="" draggable={false} className="raid-element" src={`./assets/ui/icon_${color}.png`} />
              <kbd aria-hidden="true">{i + 1}</kbd>
              {label && <span className="raid-combo">{label}</span>}
              <strong>{card.name}</strong>
              <span className="raid-stats">
                <span><Swords />{attack}</span>
                {card.diceCount > 0 && <span><Dices />{card.diceCount}</span>}
                {card.protection > 0 && <span><Shield />{card.protection}</span>}
              </span>
            </button>
          );
        }) : <Finishers game={game} onPlay={onPlay} onSynergy={onSynergy} />}
      </div>
    </section>
  );
});
