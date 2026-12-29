import { useLayoutEffect, useRef, type ReactNode } from 'react';

export const DIALOG_CHANGE = 'raid-dialog-change';
const coveringDialogs = new Set<HTMLDialogElement>();

export function isBattleCovered() {
  return coveringDialogs.size > 0;
}

interface Props {
  label: string;
  className: string;
  onClose?: () => void;
  dismissOnBackdrop?: boolean;
  deferPause?: boolean;
  children: ReactNode;
}

export function RaidDialog({ label, className, onClose, dismissOnBackdrop = true, deferPause, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // Keep the final hit visible until the victory dialog finishes fading in.
    const reveal = deferPause && dialog.getAnimations?.()[0];
    let closed = false;
    const pause = () => {
      if (closed) return;
      coveringDialogs.add(dialog);
      if (coveringDialogs.size === 1) document.dispatchEvent(new Event(DIALOG_CHANGE));
    };
    if (reveal) void reveal.finished.then(pause, pause);
    else pause();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => {
      closed = true;
      dialog.close();
      if (coveringDialogs.delete(dialog) && !isBattleCovered()) document.dispatchEvent(new Event(DIALOG_CHANGE));
    };
  }, [deferPause]);
  return (
    <dialog ref={ref} className={`raid-dialog ${className}`} aria-label={label}
      onCancel={event => {
        // Escape should dismiss the QR preview without also dismissing its deck.
        event.preventDefault();
        event.stopPropagation();
        onClose?.();
      }}
      onClick={event => { if (dismissOnBackdrop && event.target === event.currentTarget) onClose?.(); }}>
      {children}
    </dialog>
  );
}
