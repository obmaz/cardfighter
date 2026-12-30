import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { guardStartTap, listenForAdvance } from './advance';
import { TitleArt } from './TitleArt';
import { timing, TITLE } from './sequence';
import './title.css';

interface GameTitleProps {
  onStart: () => Promise<void>;
}

export function GameTitle({ onStart }: GameTitleProps) {
  const [phase, setPhase] = useState<'ready' | 'loading' | 'failed'>('ready');
  const start = useCallback(() => {
    if (phase === 'failed') return window.location.reload();
    if (phase === 'loading') return;
    setPhase('loading');
    void onStart().catch(() => setPhase('failed'));
  }, [onStart, phase]);

  useEffect(() => listenForAdvance(start), [start]);

  const label = phase === 'ready' ? '전투 시작' : phase === 'loading' ? '전투 준비 중…' : '연결 확인 후 다시 시도';
  return (
    <button type="button" id="game-title" aria-label={`${TITLE} · 비전 보스 레이드 · ${label}`}
      onClick={event => {
        if (phase === 'ready') guardStartTap(event);
        start();
      }} aria-busy={phase === 'loading'} style={timing as CSSProperties}>
      <TitleArt />
      <span className="title-subtitle">비전 보스 레이드</span>
      <span className="title-prompt" role="status">{label}</span>
    </button>
  );
}
