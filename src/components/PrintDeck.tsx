import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsUp, Dices, Printer, Shield, Swords, X } from 'lucide-react';
import QRCode from 'qrcode';
import { CARD_BY_ID, CARDS, SEEKER_ROSTER } from '../data/cards';
import type { CardColor, CardDef, GameState, SeekerId } from '../types/game';
import { RaidDialog } from './RaidDialog';
import './printDeck.css';

type Players = GameState['players'];
type Deck = 'starter' | 'party' | 'all';

const DECK_LABELS = { starter: '입문 덱', party: '현재 편성', all: '전체 덱' };
const ELEMENTS: Record<CardColor, string> = {
  red: '빨강', green: '초록', blue: '파랑', lantern: '충전 필요',
  dual_rg: '빨강 / 초록', dual_gb: '초록 / 파랑', dual_rb: '빨강 / 파랑', colorless: '3색 선택',
};

// Each column gets red, green, blue, a wild boost and its own lantern.
// A second copy of the same seeker gets different skills and QR codes.
const SKILLS: Record<SeekerId, string[]> = {
  khor: ['R10', 'G02', 'B02', 'W01'],
  asha: ['R02', 'G10', 'B01', 'W02'],
  roland: ['R02', 'G02', 'B10', 'W02'],
};
const ALTERNATES: Record<SeekerId, string[]> = {
  khor: ['R08', 'G01', 'B01', 'W02'],
  asha: ['R01', 'G08', 'B02', 'W01'],
  roland: ['R01', 'G01', 'B05', 'W01'],
};

export function getDeckSheets(players: Players, deck: Deck): CardDef[][] {
  if (deck === 'starter') {
    const [first, second] = players.map(player => player.seekerId);
    const partner = first === second ? ALTERNATES[second] : SKILLS[second];
    const cards = SKILLS[first].flatMap((skill, i) => [
      CARD_BY_ID[`KD_${first.toUpperCase()}_${skill}`],
      CARD_BY_ID[`KD_${second.toUpperCase()}_${partner[i]}`],
    ]);
    return [[...cards, CARD_BY_ID.KD_LANTERN_01, CARD_BY_ID.KD_LANTERN_02]];
  }
  const cards = deck === 'all' ? CARDS : CARDS.filter(card =>
    card.seeker === 'shared' || players.some(player => player.seekerId === card.seeker));
  const sheets: CardDef[][] = [];
  for (let i = 0; i < cards.length; i += 10) sheets.push(cards.slice(i, i + 10));
  return sheets;
}

function renderCardCode(id: string) {
  // Synchronous vector marks stay sharp in PDFs, even with background printing off.
  const { data, size } = QRCode.create(id, { errorCorrectionLevel: 'Q' }).modules;
  let path = '';
  data.forEach((black, i) => {
    if (black) path += `M${i % size} ${Math.floor(i / size)}h1v1h-1z`;
  });
  return (
    <svg className="paper-code" role="img" aria-label={`QR 코드 ${id}`}
      viewBox={`-4 -4 ${size + 8} ${size + 8}`} shapeRendering="crispEdges">
      <rect x="-4" y="-4" width={size + 8} height={size + 8} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

function renderPaperCard(card: CardDef, slot?: number) {
  const lantern = card.color === 'lantern';
  const illustration = card.color === 'colorless' || card.color.startsWith('dual')
    ? `seeker_${card.seeker}` : `card_${card.color}`;
  const owner = card.seeker === 'shared' ? '무적 관통' : SEEKER_ROSTER[card.seeker].name.split(' ')[0];
  return (
    <article key={card.id} className="paper-card" data-element={card.color}>
      <div className="paper-face">
        <div className="paper-art">
          <img src={`./assets/${illustration}.jpg`} alt="" />
          <strong>{slot && `P${slot} · `}{owner}</strong>
        </div>
        <div className="paper-ability">
          <div className="paper-element">
            <strong>{ELEMENTS[card.color]}</strong>
            {card.keywords.includes('disrupt') && <span>방해 해제</span>}
            {card.keywords.includes('heal') && <span>회복 +1</span>}
            {lantern && <span>궁극기</span>}
          </div>
          <h3>{card.name}</h3>
          <div className="paper-details">
            <div className="paper-stats">
              <span><Swords />위력<b>{card.power}</b></span>
              {!lantern && <span><ChevronsUp />부스트<b>+{card.boostValue}</b></span>}
              <span><Shield />보호<b>+{card.protection}</b></span>
              <span><Dices />주사위<b>{card.diceCount}</b></span>
            </div>
            {renderCardCode(card.id)}
          </div>
          <code>{card.id}</code>
        </div>
      </div>
    </article>
  );
}

export function PrintDeck({ players, onClose }: { players: Players; onClose: () => void }) {
  const [deck, setDeck] = useState<Deck>('starter');
  const sheets = useMemo(() => getDeckSheets(players, deck), [players, deck]);
  const starter = sheets[0];
  // The dialog and print portal share one set of generated SVG paths.
  const pages = useMemo(() => sheets.map((cards, page) => (
    <section className="paper-sheet" key={page} aria-label={`인쇄 용지 ${page + 1}`}>
      {cards.map((card, i) => renderPaperCard(card, deck === 'starter' ? i % 2 + 1 : undefined))}
    </section>
  )), [sheets, deck]);

  return (
    <>
      <RaidDialog className="modal-backdrop print-deck" label="실물 QR 카드" onClose={onClose}>
        <div className="print-deck-panel">
          <div className="print-deck-title">
            <h2>실물 QR 카드</h2>
            <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><X size={18} /></button>
          </div>
          <div className="print-deck-options" role="group" aria-label="인쇄할 카드">
            {(Object.keys(DECK_LABELS) as Deck[]).map(key =>
              <button type="button" key={key} aria-pressed={deck === key} onClick={() => setDeck(key)}>
                {DECK_LABELS[key]}
              </button>
            )}
          </div>
          <div className="print-deck-preview" key={deck} role="region" aria-label="카드 미리보기" tabIndex={0}>
            {deck === 'starter'
              ? <p><strong>트리플 체인</strong> {starter[0].name} → {starter[1].name} → {starter[7].name}</p>
              : <p>탐구자를 편성한 뒤 해당 탐구자의 카드를 스캔하세요.</p>}
            {pages}
          </div>
          <div className="print-deck-footer">
            <div aria-live="polite">
              <strong>카드 {sheets.flat().length}장 · A4 {sheets.length}매</strong>
              <span>테두리를 따라 잘라 쓰세요.</span>
            </div>
            <button type="button" onClick={() => window.print()}><Printer size={17} /> 인쇄 / PDF</button>
          </div>
        </div>
      </RaidDialog>
      {/* A native dialog is fixed in the top layer and clips subsequent printed pages. */}
      {createPortal(
        <div className="print-deck-pages" aria-hidden="true">
          <style media="print">{'@page { size: A4 portrait; margin: 10mm; }'}</style>
          {pages}
        </div>,
        document.body,
      )}
    </>
  );
}
