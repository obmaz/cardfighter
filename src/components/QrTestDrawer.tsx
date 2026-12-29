import { RaidDialog } from './RaidDialog';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { BookOpen, Bot, Gem, Play, Printer, QrCode, Search, Star, Trash2, X } from 'lucide-react';
import { CARDS, getAllowedColors, getCardsForSeeker, SEEKER_ROSTER } from '../data/cards';
import { loadRunes, runeForCode, RUNES } from '../engine/runes';
import { favoriteCards, filterDeck, loadFavorites, toggleFavorite } from '../engine/deckFilter';
import { COLOR_NAMES as ELEMENT_NAMES, ELEMENTS as COLORS } from '../engine/battleHand';
import { ElementEmblem } from './FantasyIcons';
import '../styles/cardDeck.css';
import type {
  BaseColor,
  CardDef,
  DiscoveredAiCard,
  SeekerId,
} from '../types/game';

interface QrTestDrawerProps {
  open: boolean;
  onClose: () => void;
  p1Seeker: SeekerId;
  p2Seeker: SeekerId;
  onSimulateScan: (qrCode: string) => string | undefined;
  onSimulateAiImage?: (imageDataUrl: string, sampleColor: VisionSampleCard['colorKey']) => void;
  grimoire?: DiscoveredAiCard[];
  onCastGrimoireCard?: (card: DiscoveredAiCard) => void;
  onClearGrimoire?: () => void;
  onPrint?: () => void;
}

interface VisionSampleCard {
  id: string;
  title: string;
  colorLabel: string;
  colorKey: BaseColor | 'lantern';
  imageUrl: string;
  fallbackHex: string;
  subtitle: string;
}

const VISION_SAMPLES: VisionSampleCard[] = [
  {
    id: 'sample_red',
    title: '태양망치 강타',
    colorLabel: '빨강 · 힘',
    colorKey: 'red',
    imageUrl: './assets/card_red.jpg',
    fallbackHex: '#dc2626',
    subtitle: '화염 강타 & 융해/파쇄 기폭',
  },
  {
    id: 'sample_green',
    title: '그림자 연격',
    colorLabel: '초록 · 기교',
    colorKey: 'green',
    imageUrl: './assets/card_green.jpg',
    fallbackHex: '#10b981',
    subtitle: '방해 해제 & 시간 균열/파쇄',
  },
  {
    id: 'sample_blue',
    title: '성좌 방벽',
    colorLabel: '파랑 · 지혜',
    colorKey: 'blue',
    imageUrl: './assets/card_blue.jpg',
    fallbackHex: '#0284c7',
    subtitle: '팀 방어 + 플라스크 파쇄',
  },
  {
    id: 'sample_lantern',
    title: '태양의 랜턴',
    colorLabel: '랜턴 · 빛',
    colorKey: 'lantern',
    imageUrl: './assets/card_lantern.jpg',
    fallbackHex: '#f59e0b',
    subtitle: '강력한 관통 일격 & 결계 돌파',
  },
];

async function sampleToJpegDataUrl(sample: VisionSampleCard): Promise<string> {
  const buildFallback = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = sample.fallbackHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(11, 14, 23, 0.35)';
    ctx.fillRect(24, 24, canvas.width - 48, canvas.height - 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(sample.title, canvas.width / 2, canvas.height / 2);
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(sample.colorLabel, canvas.width / 2, canvas.height / 2 + 48);
    return canvas.toDataURL('image/jpeg', 0.86);
  };

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = sample.imageUrl;
    });

    const maxW = 512;
    const scale = Math.min(1, maxW / (img.naturalWidth || maxW));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 480) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 640) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return buildFallback();
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    return buildFallback();
  }
}

type DeckTab = 'p1' | 'p2' | 'lantern' | 'runes' | 'favorites' | 'vision_samples' | 'grimoire';

function RuneCollection({ found, onPick }: {
  found: CardDef[];
  onPick: (word: string) => void;
}) {
  return (
    <section className="rune-collection" aria-label="룬 수집 현황">
      <div className="rune-collection-head">
        <strong>{found.length === RUNES.length ? '모든 룬 발견!' : '발견한 룬'}</strong>
        <span>{found.length} / {RUNES.length}</span>
      </div>
      <div className="rune-progress">
        {COLORS.map(color => {
          const total = RUNES.filter(card => card.color === color).length;
          const count = found.filter(card => card.color === color).length;
          return (
            <div className={`rune-track tag-${color}`} key={color}>
              <span><ElementEmblem color={color} size={18} />{ELEMENT_NAMES[color]} {count}/{total}</span>
              <progress value={count} max={total} aria-label={`${ELEMENT_NAMES[color]} 룬`} />
            </div>
          );
        })}
      </div>
      <p>일반 QR이나 단어마다 정해진 룬이 발동합니다. 원문은 저장하지 않고 발견한 룬만 이 기기에 남겨요.</p>
      <div className="rune-words">
        <span>체험 단어</span>
        {['불꽃', '용', '별빛'].map((word, i) => (
          <button type="button" key={word} className={`mini-btn tag-${COLORS[i]}`}
            onClick={() => onPick(word)}>{word}</button>
        ))}
      </div>
    </section>
  );
}

function QrPreview({ card, onClose }: { card: CardDef; onClose: () => void }) {
  const [qrDataUrl, setQrDataUrl] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(card.id, {
      width: 290, margin: 4, color: { dark: '#0b0e17', light: '#ffffff' },
    }).then(url => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { if (!cancelled) setQrDataUrl(''); });
    return () => { cancelled = true; };
  }, [card.id]);

  return (
    <RaidDialog label="카드 QR" className="modal-backdrop deck-qr-dialog" onClose={onClose}>
      <div className="qr-preview-box">
        <div className="qr-preview-head"><strong>{card.name}</strong><span>{card.id}</span></div>
        {qrDataUrl ? <img src={qrDataUrl} alt={card.id} className="qr-preview-img" /> :
          <span role="status">{qrDataUrl === '' ? 'QR을 만들 수 없습니다.' : 'QR 생성 중…'}</span>}
        <p>다른 기기의 카드 스캔으로 읽어 보세요.</p>
        <button type="button" className="btn-primary-sm" onClick={onClose}>목록으로</button>
      </div>
    </RaidDialog>
  );
}

function DeckCard({ card, onPlay, onPreview, favorite, onFavorite }: {
  card: CardDef;
  onPlay: (id: string) => void;
  onPreview?: (card: CardDef) => void;
  favorite: boolean;
  onFavorite: () => void;
}) {
  const colors = getAllowedColors(card.color);
  return (
    <div className={`sim-card sim-${card.color}`}>
      <div className="sim-card-top">
        <span className="sim-card-element">
          {colors.map(color => <ElementEmblem key={color} color={color} size={18} />)}
          {colors.length ? colors.map(color => ELEMENT_NAMES[color]).join('·') : '랜턴'}
        </span>
        <span className="sim-code">{card.id}</span>
      </div>
      <strong className="sim-card-name">{card.name}</strong>
      <span className="sim-stats">
        위력 {card.power}
        {card.boostValue > 0 && ` · 부스트 ${card.boostValue}`}
        {card.protection > 0 && ` · 보호 ${card.protection}`}
        {card.diceCount > 0 && ` · 주사위 ${card.diceCount}`}
      </span>
      <div className="sim-card-desc">{card.description}</div>
      <div className="sim-card-actions">
        <button type="button" className="btn-sim-play" onClick={() => onPlay(card.id)}
          aria-label={`${card.name} ${onPreview ? '가상 스캔' : '룬 발동'}`}>
          <Play size={13} />{onPreview ? '가상 스캔' : '룬 발동'}
        </button>
        {onPreview && (
          <button type="button" className="btn-sim-qr" onClick={() => onPreview(card)}
            aria-label={`${card.name} QR 보기`}>
            <QrCode size={14} /> QR 보기
          </button>
        )}
        <button type="button" className="favorite-toggle" onClick={onFavorite}
          aria-pressed={favorite} aria-label={`${card.name} 즐겨찾기`} title={favorite ? '즐겨찾기 해제' : '즐겨찾기에 추가'}>
          <Star size={17} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
    </div>
  );
}

export function QrTestDrawer({
  open,
  onClose,
  p1Seeker,
  p2Seeker,
  onSimulateScan,
  onSimulateAiImage,
  grimoire = [],
  onCastGrimoireCard,
  onClearGrimoire,
  onPrint,
}: QrTestDrawerProps) {
  const [tab, setTab] = useState<DeckTab>('p1');
  const [favorites, setFavorites] = useState(loadFavorites);
  const [selectedQrCard, setSelectedQrCard] = useState<CardDef | null>(null);
  const [scanError, setScanError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [query, setQuery] = useState('');
  const [color, setColor] = useState<BaseColor | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const resetFilter = () => { setQuery(''); setColor(null); };
  useLayoutEffect(() => { list.current?.scrollTo(0, 0); }, [query, color]);
  const [busySampleId, setBusySampleId] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const runes = useMemo(() => open ? loadRunes() : [], [open]);

  const pendingSample = useRef<symbol | null>(null);
  useLayoutEffect(() => {
    setBusySampleId(null);
    setScanError('');
    setSelectedQrCard(null);
    setManualInput('');
    resetFilter();
    return () => { pendingSample.current = null; };
  }, [open]);

  const cards = useMemo(() => {
    if (tab === 'favorites') return favoriteCards(favorites, [p1Seeker, p2Seeker], runes);
    if (tab === 'p1') return getCardsForSeeker(p1Seeker);
    if (tab === 'p2') return getCardsForSeeker(p2Seeker);
    if (tab === 'lantern') return CARDS.filter((c) => c.color === 'lantern');
    if (tab === 'runes') return runes;
    return [];
  }, [tab, p1Seeker, p2Seeker, runes, favorites]);

  if (!open) return null;

  const filteredCards = filterDeck(cards, query, color);
  const filteredGrimoire = filterDeck(grimoire, query, color);
  const showFilter = tab === 'grimoire' ? grimoire.length > 0 : tab !== 'lantern' && cards.length > 0;
  const count = tab === 'grimoire' ? filteredGrimoire.length : filteredCards.length;
  const tabs: { id: DeckTab; label: string; icon?: React.ReactNode }[] = [
    { id: 'p1', label: `P1 ${SEEKER_ROSTER[p1Seeker].name.split(' ')[0]}` },
    { id: 'p2', label: `P2 ${SEEKER_ROSTER[p2Seeker].name.split(' ')[0]}` },
    { id: 'lantern', label: '공유 랜턴' },
    { id: 'runes', label: '룬 도감', icon: <Gem size={14} /> },
    { id: 'favorites', label: '즐겨찾기', icon: <Star size={14} /> },
    { id: 'vision_samples', label: '비전 샘플', icon: <Bot size={14} /> },
    { id: 'grimoire', label: 'AI 도감', icon: <BookOpen size={14} /> },
  ];
  const text = manualInput.trim();
  const rune = text && !/^(KD|RUNE)_/i.test(text) ? runeForCode(text) : null;
  const play = (code: string) => {
    if (!code) return;
    const error = onSimulateScan(code);
    if (error) {
      setScanError(error);
      form.current?.scrollIntoView({ block: 'nearest' });
    } else {
      onClose();
    }
  };

  const handleSampleAiAnalyze = async (sample: VisionSampleCard) => {
    if (!onSimulateAiImage || busySampleId) return;
    const request = Symbol();
    pendingSample.current = request;
    setBusySampleId(sample.id);
    try {
      const dataUrl = await sampleToJpegDataUrl(sample);
      if (pendingSample.current === request && dataUrl) {
        onSimulateAiImage(dataUrl, sample.colorKey);
        onClose();
      }
    } finally {
      if (pendingSample.current === request) setBusySampleId(null);
    }
  };

  return (
    <RaidDialog label="카드 덱" className="modal-backdrop card-deck-dialog" onClose={onClose}>
      <div className="drawer-panel">
        <div className="drawer-header">
          <h2>카드 덱</h2>
          {onPrint && (
            <button type="button" className="btn-ghost" onClick={onPrint}>
              <Printer size={15} /> QR 카드 인쇄
            </button>
          )}
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <form ref={form} className="manual-qr-form" onSubmit={event => {
          event.preventDefault();
          play(text);
        }}>
          <input
            type="text"
            value={manualInput}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            onChange={event => { setScanError(''); setManualInput(event.target.value); }}
            aria-label="QR 코드 또는 단어 입력"
            aria-describedby="deck-input-hint"
            placeholder="카드 코드 또는 단어 입력"
          />
          <button type="submit" className="btn-primary-sm" disabled={!text}>
            {rune ? '룬 발동' : '카드 사용'}
          </button>
        </form>
        <p id="deck-input-hint" className="drawer-sub">
          {rune ? (
            <>룬 미리보기 · {rune.name} · {ELEMENT_NAMES[rune.color as BaseColor]} · 위력 {rune.power}</>
          ) : '일반 QR이나 단어로 룬을 발견하세요. KD_로 시작하는 코드는 전용 카드에만 쓸 수 있어요.'}
        </p>
        {scanError && <p className="deck-error" role="alert">{scanError}</p>}
        <div className="drawer-tabs" role="tablist" aria-label="카드 종류">
          {tabs.map(({ id, label, icon }, index) => (
            <button
              key={id}
              id={`deck-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="deck-panel"
              tabIndex={tab === id ? 0 : -1}
              className={tab === id ? 'active' : ''}
              onClick={() => { setTab(id); setScanError(''); resetFilter(); }}
              onKeyDown={event => {
                const n = tabs.length;
                const next = event.key === 'ArrowRight' ? (index + 1) % n
                  : event.key === 'ArrowLeft' ? (index + n - 1) % n
                  : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : -1;
                if (next < 0) return;
                event.preventDefault();
                const button = event.currentTarget.parentElement?.querySelectorAll('button')[next];
                button?.focus();
                button?.click();
              }}
            >
              {icon}{label}
            </button>
          ))}
        </div>

        {showFilter && (
          <div className="deck-filter">
            <label>
              <Search size={16} />
              <input type="search" aria-label="현재 덱 검색" placeholder="이름·효과·코드 검색" value={query}
                onChange={event => setQuery(event.target.value)} />
              <span role="status">{count}장</span>
            </label>
            {COLORS.map(c => <button key={c} type="button" aria-label={`${ELEMENT_NAMES[c]} 카드 필터`}
              aria-pressed={color === c} onClick={() => setColor(color === c ? null : c)}>
              <ElementEmblem color={c} size={22} />
            </button>)}
          </div>
        )}
        <div key={tab} className="drawer-body" role="tabpanel" id="deck-panel" ref={list}
          aria-labelledby={`deck-tab-${tab}`} tabIndex={0}>
          {showFilter && !count ? (
            <div className="grimoire-empty">
              <strong>조건에 맞는 카드가 없습니다.</strong>
              <button type="button" className="btn-ghost" onClick={resetFilter}>필터 지우기</button>
            </div>
          ) : tab === 'vision_samples' ? (
            <div className="vision-samples-grid">
              {VISION_SAMPLES.map((sample) => (
                <div
                  key={sample.id}
                  className={`vision-sample-card sim-${sample.colorKey}`}
                >
                  <div className="vision-sample-thumb-wrap">
                    <img
                      src={sample.imageUrl}
                      alt={sample.title}
                      className="vision-sample-thumb"
                    />
                    <span className={`vision-sample-tag tag-${sample.colorKey}`}>
                      {sample.colorLabel}
                    </span>
                  </div>
                  <div className="vision-sample-body">
                    <strong>{sample.title}</strong>
                    <small>{sample.subtitle}</small>
                    <button
                      type="button"
                      className="btn-sample-ai"
                      disabled={!onSimulateAiImage || busySampleId !== null}
                      onClick={() => void handleSampleAiAnalyze(sample)}
                    >
                      <Bot size={13} />
                      {busySampleId === sample.id ? '전송 중...' : 'AI 비전 분석'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'grimoire' ? (
            <div className="grimoire-panel">
              {grimoire.length === 0 ? (
                <div className="grimoire-empty">
                  <BookOpen size={24} />
                  <strong>아직 발견한 AI 카드가 없습니다.</strong>
                  <p>
                    카메라에서 [AI 카드 인식]을 누르거나 [비전 카드 샘플] 탭에서 카드를 분석하면
                    자동으로 도감에 기록됩니다.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grimoire-toolbar">
                    <span>총 {grimoire.length}종의 실물 카드 기록됨</span>
                    {onClearGrimoire && (
                      <button
                        type="button"
                        className="mini-btn"
                        onClick={onClearGrimoire}
                      >
                        <Trash2 size={12} /> 초기화
                      </button>
                    )}
                  </div>
                  <div className="card-sim-grid">
                    {filteredGrimoire.map((card) => (
                      <div key={card.id} className={`sim-card sim-${card.color}`}>
                        <div className="sim-card-top">
                          <span className="sim-code">×{card.timesUsed} 사용</span>
                          <span className="sim-stats">
                            위력 {card.damage} / 방어 +{card.guard}
                            {card.disruptChallenge ? ' / 해제' : ''}
                          </span>
                        </div>
                        <div className="sim-card-name">{card.cardName}</div>
                        <div className="sim-card-desc">
                          {card.skillTitle}
                          {card.specialNote ? ` · ${card.specialNote}` : ''}
                        </div>
                        <div className="sim-card-actions">
                          <button
                            type="button"
                            className="btn-sim-play"
                            disabled={!onCastGrimoireCard}
                            onClick={() => {
                              onCastGrimoireCard?.(card);
                              onClose();
                            }}
                          >
                            <Play size={12} />
                            재발동
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {tab === 'favorites' && cards.length === 0 && (
                <div className="grimoire-empty">
                  <Star size={22} />
                  <strong>현재 편성에 즐겨찾기가 없습니다.</strong>
                  <p>탐구자 카드와 랜턴, 발견한 룬의 별을 누르면 이곳에 모입니다.</p>
                </div>
              )}
              {tab === 'runes' && !query && !color && (
                <RuneCollection found={runes} onPick={word => {
                  setManualInput(word);
                  setScanError('');
                  form.current?.scrollIntoView({ block: 'nearest' });
                }} />
              )}
              {filteredCards.length > 0 && (
                <div className="card-sim-grid">
                  {filteredCards.map(card => (
                    <DeckCard key={card.id} card={card} onPlay={play}
                      favorite={favorites.includes(card.id)}
                      onFavorite={() => setFavorites(toggleFavorite(favorites, card.id))}
                      onPreview={card.id.startsWith('RUNE_') ? undefined : setSelectedQrCard} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {selectedQrCard && <QrPreview card={selectedQrCard} onClose={() => setSelectedQrCard(null)} />}
      </div>
    </RaidDialog>
  );
}
