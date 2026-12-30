import { useMemo } from 'react';
import { X } from 'lucide-react';
import { getAllowedColors } from '../data/cards';
import { COLOR_NAMES, ELEMENTS, forecastCard, forecastPlay } from '../engine/battleHand';
import type { BaseColor, CardDef, GameState } from '../types/game';
import { RaidDialog } from './RaidDialog';
import { isFinalRound } from '../engine/roundRules';
import { ElementEmblem } from './FantasyIcons';

interface Props {
  game: GameState;
  card?: CardDef;
  onPlay: (id: string, color?: BaseColor) => void;
  onClose: () => void;
}

// The quick hand, scanned cards and pending color choices share one damage model.
export function CardForecast({ game, card, onPlay, onClose }: Props) {
  const rows = useMemo(() => {
    if (!card) return ELEMENTS.map(color => ({ color, result: forecastCard(game, color) }));
    const colors: (BaseColor | 'lantern')[] = card.color === 'lantern' ? ['lantern'] : getAllowedColors(card.color);
    return colors.map(color => ({ color, result: forecastPlay(game, card, color) }));
  }, [game, card]);
  const title = !card ? '피해 예측' : rows.length > 1 ? '속성 선택' : '카드 확인';
  const lastRound = isFinalRound(game);
  return (
    <RaidDialog label={title} className="modal-backdrop" onClose={onClose} dismissOnBackdrop={!game.pendingColorChoice}>
      <div className="choice-modal raid-forecast">
        <header><h3>{title}</h3><button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><X size={18} /></button></header>
        {card ? (
          <div className="forecast-identity">
            <div className="forecast-art" aria-hidden="true">
              {rows.map(({ color }) => <img key={color} src={`./assets/card_${color}.jpg`} alt="" />)}
            </div>
            <div><strong>{card.name}</strong><p>{card.description}</p></div>
          </div>
        ) : <p>카드 한 장을 내고 바로 턴을 끝낼 때의 피해입니다. 주사위에 따라 달라집니다.</p>}
        <div className="forecast-row"><span>{card ? '속성' : '카드'}</span><span>보호막</span><span>본체</span><span>반격</span></div>
        {rows.map(({ color, result }) => {
          const name = card ? `${COLOR_NAMES[color]} 사용` : `${COLOR_NAMES[color]} · ${result.card.name}`;
          return (
            <button className="forecast-row" key={color} data-color={color} type="button" disabled={result.disabled}
              onClick={() => onPlay(result.card.id, color === 'lantern' ? undefined : color)}>
              <span>
                {color !== 'lantern' && <ElementEmblem color={color} size={17} />}
                {name}
                <small>{result.effect || (card ? result.move : result.card.description)}</small>
              </span>
              <strong>{result.shield}</strong><strong>{result.body}</strong>
              <strong data-danger={result.danger}>{result.counter}
                {result.danger && <small>{lastRound ? '시간 제한' : '패배 위험'}</small>}
              </strong>
            </button>
          );
        })}
        <p>{lastRound ? '마지막 라운드입니다. 보스를 처치하지 못하고 턴을 끝내면 패배합니다.'
          : card ? '반격은 이 카드를 쓰고 바로 턴을 끝낼 때 받는 피해입니다.' : '원하는 줄을 누르면 그 카드를 사용합니다.'}</p>
        {card && <button type="button" className="btn-ghost" onClick={onClose}>취소</button>}
      </div>
    </RaidDialog>
  );
}
