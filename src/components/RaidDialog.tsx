import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface Props {
  label: string;
  className: string;
  onClose?: () => void;
  dismissOnBackdrop?: boolean;
  children: ReactNode;
}

export function RaidDialog({ label, className, onClose, dismissOnBackdrop = true, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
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
