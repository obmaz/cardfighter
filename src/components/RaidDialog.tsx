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
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={`raid-dialog ${className}`} aria-label={label}
      onCancel={event => { event.preventDefault(); onClose?.(); }}
      onClick={event => { if (dismissOnBackdrop && event.target === event.currentTarget) onClose?.(); }}>
      {children}
    </dialog>
  );
}
