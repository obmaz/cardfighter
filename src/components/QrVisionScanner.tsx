import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Bot, Camera, CameraOff, ImagePlus, RefreshCw, ScanEye, ScanLine } from 'lucide-react';
import { sfx } from '../audio/sfx';
import { scanPhoto } from './cardScanner';
import { useCardCamera } from './useCardCamera';
import './qrScanner.css';

interface QrVisionScannerProps {
  onScan: (qrCode: string, handsFree?: boolean) => void;
  onCaptureForAi: (imageDataUrl: string, handsFree?: boolean) => void;
  onRequireAiConfig?: () => void;
  battleHint?: string;
  scanTip?: string;
  aiConfigured?: boolean;
  aiBusy?: boolean;
  disabled?: boolean;
  lastScanStatus?: { text: string; isError?: boolean } | null;
}

const AUTO_TEXT = {
  idle: '카드를 비추고 잠시 멈추세요',
  detecting: '카드 감지 중',
  stabilizing: '초점 고정 중',
  cooldown: '다음 카드 대기 중',
};

export function QrVisionScanner({
  onScan,
  onCaptureForAi,
  onRequireAiConfig,
  battleHint,
  scanTip,
  aiConfigured = false,
  aiBusy = false,
  disabled = false,
  lastScanStatus,
}: QrVisionScannerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<AbortController | null>(null);
  const pulseTimer = useRef<number | undefined>(undefined);
  const [active, setActive] = useState(true);
  const [retry, setRetry] = useState(0);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [mode, setMode] = useState<'single' | 'continuous' | 'auto'>('single');
  const [photo, setPhoto] = useState<'idle' | 'choosing' | 'reading'>('idle');
  const [uploadError, setUploadError] = useState('');
  const [pulse, setPulse] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const blocked = disabled || aiBusy || photo !== 'idle';

  function signalScan() {
    setUploadError('');
    setHasScanned(true);
    window.clearTimeout(pulseTimer.current);
    setPulse(true);
    pulseTimer.current = window.setTimeout(() => setPulse(false), 450);
    sfx.playScanBeep();
  }

  const { videoRef, ready, error, held, phase, capture } = useCardCamera({
    active, retry, facingMode, blocked,
    autoVision: mode === 'auto' && aiConfigured,
    onCode(code) {
      signalScan();
      onScan(code, mode === 'continuous');
    },
    onCapture(dataUrl, handsFree) {
      signalScan();
      onCaptureForAi(dataUrl, handsFree);
    },
  });

  useEffect(() => {
    const input = inputRef.current;
    const cancel = (event: Event) => {
      event.stopPropagation();
      setPhoto('idle');
    };
    input?.addEventListener('cancel', cancel);
    return () => {
      input?.removeEventListener('cancel', cancel);
      uploadRef.current?.abort();
      window.clearTimeout(pulseTimer.current);
    };
  }, []);

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || disabled || aiBusy) {
      setPhoto('idle');
      return;
    }
    uploadRef.current?.abort();
    const controller = new AbortController();
    uploadRef.current = controller;
    const { signal } = controller;
    const reader = new FileReader();
    signal.addEventListener('abort', () => reader.abort(), { once: true });
    setPhoto('reading');
    setUploadError('');
    const fail = () => {
      if (signal.aborted) return;
      setPhoto('idle');
      setUploadError('사진을 열 수 없어요. 다른 이미지를 선택해 주세요.');
    };
    reader.onerror = fail;
    reader.onload = async () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') return fail();
      let code: string | null;
      try {
        code = await scanPhoto(dataUrl, signal);
      } catch {
        return fail();
      }
      if (signal.aborted) return;
      setPhoto('idle');
      signalScan();
      if (code) onScan(code);
      else onCaptureForAi(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const live = active && !error;
  const guidance = !ready ? '카메라 연결 중…'
    : held ? '카드를 치우거나 다른 QR을 비추세요'
    : mode === 'auto' ? AUTO_TEXT[phase]
    : mode === 'continuous' ? '창을 닫지 않고 QR을 연속으로 읽어요'
    : '중앙에 카드 QR을 맞추면 공격합니다';
  const status = uploadError || (photo === 'reading' ? '사진에서 QR을 찾고 있어요…'
    : aiBusy ? 'AI가 카드를 읽고 있어요…'
    : hasScanned ? lastScanStatus?.text : null);

  return (
    <div className={`qr-scanner-panel card-reader ${pulse ? 'scan-pulse' : ''}`}>
      <div className="qr-viewfinder-box">
        <video ref={videoRef} className={`qr-video ${facingMode === 'user' ? 'mirrored' : ''}`}
          hidden={!live} playsInline muted />
        {live ? (
          <div className="vision-reticle" aria-hidden="true">
            <span className="reticle-corner tl" /><span className="reticle-corner tr" />
            <span className="reticle-corner bl" /><span className="reticle-corner br" />
          </div>
        ) : (
          <div className="camera-fallback">
            <CameraOff aria-hidden="true" />
            <p className="camera-fallback-msg">{error ?? '카메라가 일시 정지되었습니다.'}</p>
            <button type="button" className="fallback-btn" onClick={() => {
              setActive(true);
              setRetry(n => n + 1);
            }}>
              <Camera size={16} />{error ? '다시 시도' : '카메라 켜기'}
            </button>
          </div>
        )}
      </div>

      <div className="reader-info" role="status">
        {battleHint && <strong>{battleHint}</strong>}
        {scanTip && (mode !== 'single' || hasScanned) && <span>{scanTip}</span>}
        {status && <span className={uploadError || lastScanStatus?.isError ? 'status-err' : 'status-ok'}>{status}</span>}
        {live && !blocked && <span>{guidance}</span>}
      </div>

      <input ref={inputRef} type="file" accept="image/*" hidden onChange={handleFileUpload} />
      <div className="reader-tools">
        {live && <div className="reader-modes">
          <button type="button" className="scan-icon-btn" aria-pressed={mode === 'continuous'}
            disabled={blocked} onClick={() => setMode(mode === 'continuous' ? 'single' : 'continuous')}>
            <ScanLine size={16} />연속 QR
          </button>
          <button type="button" className="scan-icon-btn" aria-pressed={mode === 'auto'}
            disabled={blocked} onClick={() => {
              if (mode !== 'auto' && !aiConfigured) return onRequireAiConfig?.();
              setMode(mode === 'auto' ? 'single' : 'auto');
            }}>
            <ScanEye size={16} />자동 AI
          </button>
          <button type="button" className="scan-icon-btn" aria-label="카메라 전환" title="카메라 전환"
            onClick={() => setFacingMode(m => m === 'user' ? 'environment' : 'user')}>
            <RefreshCw size={17} />
          </button>
          <button type="button" className="scan-icon-btn" aria-label="카메라 끄기" title="카메라 끄기"
            onClick={() => setActive(false)}><CameraOff size={17} /></button>
        </div>}
        <button type="button" className="scan-primary-btn scan-ai-btn" disabled={blocked}
          onClick={() => {
            setPhoto('choosing');
            inputRef.current?.click();
          }}>
          <ImagePlus size={17} />사진으로 스캔
        </button>
        {live && <button type="button" className="scan-primary-btn"
          disabled={blocked || !ready || held} onClick={() => capture()}>
          <Bot size={17} />AI 카드 인식
        </button>}
        <small>일반 QR은 룬이 됩니다. 사진에 QR이 없으면 설정한 비전 모드로 읽어요.</small>
      </div>
    </div>
  );
}
