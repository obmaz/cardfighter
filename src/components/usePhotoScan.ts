import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import type { GameState } from '../types/game';
import { scanPhoto } from './cardScanner';

export function usePhotoScan(
  game: GameState,
  disabled: boolean,
  onResult: (code: string | null, dataUrl: string) => void,
  onError: (message: string) => void,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const [photo, setPhoto] = useState<'idle' | 'choosing' | 'reading'>('idle');

  // Undo and redo keep the sheet mounted. Revoke the previous state's upload
  // before its decoder can issue a QR attack or fall through to AI.
  useLayoutEffect(() => {
    if (upload.current) {
      upload.current = null;
      setPhoto('idle');
    }
    return () => upload.current?.abort();
  }, [game]);

  useEffect(() => {
    const input = inputRef.current;
    const cancel = (event: Event) => {
      event.stopPropagation();
      setPhoto('idle');
    };
    input?.addEventListener('cancel', cancel);
    return () => input?.removeEventListener('cancel', cancel);
  }, []);

  function choosePhoto() {
    setPhoto('choosing');
    inputRef.current?.click();
  }

  function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || disabled) {
      setPhoto('idle');
      return;
    }
    upload.current?.abort();
    const controller = new AbortController();
    upload.current = controller;
    const { signal } = controller;
    const reader = new FileReader();
    signal.addEventListener('abort', () => reader.abort(), { once: true });
    setPhoto('reading');
    onError('');
    const fail = () => {
      if (signal.aborted) return;
      upload.current = null;
      setPhoto('idle');
      onError('사진을 열 수 없어요. 다른 이미지를 선택해 주세요.');
    };
    reader.onerror = fail;
    reader.onload = async () => {
      if (signal.aborted) return;
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') return fail();
      let code: string | null;
      try {
        code = await scanPhoto(dataUrl, signal);
      } catch {
        return fail();
      }
      if (signal.aborted) return;
      upload.current = null;
      setPhoto('idle');
      onResult(code, dataUrl);
    };
    reader.readAsDataURL(file);
  }

  return { inputRef, photo, choosePhoto, handleFileUpload };
}
