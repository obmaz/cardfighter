import { useCallback, useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { ScanLine, UserRound, UsersRound } from 'lucide-react';
import { guardStartTap, listenForAdvance } from './advance';
import { TitleArt } from './TitleArt';
import { timing, TITLE } from './sequence';
import './title.css';

export type PlayMode = 'solo' | 'coop' | 'raid';
interface GameTitleProps { onStart: (mode: PlayMode) => Promise<void> }

export function GameTitle({ onStart }: GameTitleProps) {
  const [phase, setPhase] = useState<'ready' | 'loading' | 'failed'>('ready');
  const start = useCallback((mode: PlayMode = 'solo') => {
    if (phase === 'failed') return window.location.reload();
    if (phase === 'loading') return;
    setPhase('loading');
    void onStart(mode).catch(() => setPhase('failed'));
  }, [onStart, phase]);

  useEffect(() => listenForAdvance(start), [start]);

  const choose = (event: MouseEvent, mode: PlayMode) => {
    if (phase === 'ready') guardStartTap(event);
    start(mode);
  };
  return (
    <main id="game-title" aria-label={`${TITLE} · 비전 보스 레이드 · 전투 시작`}
      aria-busy={phase === 'loading'} style={timing as CSSProperties}
      onClick={event => {
        if (!(event.target as Element).closest('button')) choose(event, 'solo');
      }}>
      <TitleArt />
      <span className="title-subtitle">30초 태엽 결투</span>
      <div className="title-options">
        {phase === 'ready' ? <>
          <button type="button" data-mode="solo" className="title-prompt" onClick={e => choose(e, 'solo')}>
            <UserRound />혼자 도전
          </button>
          <button type="button" data-mode="coop" className="title-prompt" onClick={e => choose(e, 'coop')}>
            <UsersRound />2인 협동
          </button>
          <button type="button" data-mode="raid" className="title-raid" onClick={e => choose(e, 'raid')}>
            <ScanLine />QR 카드 레이드
          </button>
        </> : <button type="button" className="title-raid" disabled={phase === 'loading'} onClick={() => start()}>
          {phase === 'loading' ? '전투 준비 중…' : '연결 확인 후 다시 시도'}
        </button>}
      </div>
    </main>
  );
}
