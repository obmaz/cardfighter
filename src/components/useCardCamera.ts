import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AutoCapture, type AutoPhase, decodeCardQr, QrPresence } from './cardScanner';

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}

const SCAN_INTERVAL_MS = 75;

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

interface CameraOptions {
  active: boolean;
  retry: number;
  facingMode: 'user' | 'environment';
  blocked: boolean;
  autoVision: boolean;
  onCode: (code: string) => void;
  onCapture: (dataUrl: string, handsFree: boolean) => void;
}

function cameraMessage(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'NotAllowedError') return '카메라 권한이 꺼져 있어요. 브라우저 설정에서 허용한 뒤 다시 시도하세요.';
    if (error.name === 'NotFoundError') return '카메라를 찾지 못했어요. 카드 사진이나 가상 덱으로 공격하세요.';
    if (error.name === 'NotReadableError') return '다른 앱에서 카메라를 사용 중인지 확인해 주세요.';
  }
  return '카메라를 열 수 없어요. 카드 사진이나 가상 덱을 사용하세요.';
}

export function useCardCamera(options: CameraOptions) {
  const { active, facingMode, retry } = options;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [held, setHeld] = useState(false);
  const [phase, setPhase] = useState<AutoPhase>('idle');
  const current = useRef(options);
  const version = useRef(0);
  const syncScanning = useRef<(() => void) | null>(null);

  // Mode changes and file uploads invalidate pending native detections without
  // restarting the camera or requesting permission again.
  useLayoutEffect(() => {
    const changed = current.current.blocked !== options.blocked || current.current.autoVision !== options.autoVision;
    current.current = options;
    if (changed) syncScanning.current?.();
  });

  function capture(handsFree = false) {
    const video = videoRef.current;
    if (current.current.blocked || !video || video.readyState < 2 || !video.videoWidth) return;
    version.current++;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    current.current.onCapture(canvas.toDataURL('image/jpeg', 0.86), handsFree);
  }

  useEffect(() => {
    setReady(false);
    setError(null);
    setHeld(false);
    setPhase('idle');
    if (!active) return;

    const video = videoRef.current;
    if (!video || !navigator.mediaDevices?.getUserMedia) {
      setError('카메라 스캔은 HTTPS 또는 localhost에서 사용할 수 있어요.');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer = 0;
    let detecting = false;
    const presence = new QrPresence();
    const motion = new AutoCapture();
    let lastPhase: AutoPhase = 'idle';
    const showPhase = (next: AutoPhase) => {
      if (next === lastPhase) return;
      lastPhase = next;
      setPhase(next);
    };
    const roi = document.createElement('canvas');
    roi.width = roi.height = 384;
    const ctx = roi.getContext('2d', { willReadFrequently: true });
    const sample = document.createElement('canvas');
    sample.width = sample.height = 96;
    const small = sample.getContext('2d', { willReadFrequently: true });
    let detector: BarcodeDetectorLike | undefined;
    try {
      if (window.BarcodeDetector) detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      // Some cameras expose BarcodeDetector without QR support.
    }

    const canScan = () => !cancelled && !document.hidden && !current.current.blocked;
    const schedule = (delay: number) => {
      if (!detecting && canScan()) timer = window.setTimeout(() => void tick(performance.now()), delay);
    };
    const sync = () => {
      version.current++;
      window.clearTimeout(timer);
      motion.reset();
      showPhase('idle');
      schedule(0);
    };

    const tick = async (now: number) => {
      if (!canScan()) return;
      detecting = true;
      const frame = version.current;
      try {
        if (ctx && video.readyState >= 2 && video.videoWidth) {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const width = video.clientWidth;
          const height = video.clientHeight;
          if (!width || !height) return;
          const scale = Math.max(width / vw, height / vh);
          const crop = Math.min(width, height) / scale;
          ctx.drawImage(video, (vw - crop) / 2, (vh - crop) / 2, crop, crop, 0, 0, roi.width, roi.height);
          let code: string | null = null;
          if (detector) {
            try {
              const results = await detector.detect(roi);
              code = results[0]?.rawValue?.trim() || null;
            } catch {
              detector = undefined;
            }
          }
          if (frame === version.current && canScan()) {
            code ??= decodeCardQr(ctx.getImageData(0, 0, roi.width, roi.height));
            const wasHeld = presence.held;
            const next = presence.observe(code, now);
            if (wasHeld !== presence.held) setHeld(presence.held);

            // Give QR priority. Motion from presenting or removing a QR must
            // not also trigger a vision attack for that same card.
            if (presence.held || !current.current.autoVision || !small) {
              if (!wasHeld && presence.held) motion.reset();
              showPhase('idle');
            } else {
              small.drawImage(roi, 0, 0, sample.width, sample.height);
              const step = motion.observe(small.getImageData(0, 0, sample.width, sample.height).data, now);
              showPhase(step === 'capture' ? 'cooldown' : step);
              if (step === 'capture') capture(true);
            }
            if (next) current.current.onCode(next);
          }
        }
      } catch {
        // Ignore transient unreadable frames and try again on the next tick.
      } finally {
        detecting = false;
        schedule(Math.max(0, SCAN_INTERVAL_MS - (performance.now() - now)));
      }
    };

    async function start(element: HTMLVideoElement) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        element.srcObject = stream;
        await element.play();
        if (cancelled) return;
        setReady(true);
        syncScanning.current = sync;
        document.addEventListener('visibilitychange', sync);
        schedule(0);
      } catch (err) {
        stream?.getTracks().forEach(track => track.stop());
        if (!cancelled) setError(cameraMessage(err));
      }
    }
    queueMicrotask(() => { if (!cancelled) void start(video); });
    return () => {
      cancelled = true;
      syncScanning.current = null;
      document.removeEventListener('visibilitychange', sync);
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    };
  }, [active, facingMode, retry]);

  return { videoRef, ready, error, held, phase, capture };
}
