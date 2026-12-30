import { STUDIO_MS } from './sequence';

// The title unmounts on the first tap. Catch a second tap in the same spot
// before it can hit a newly mounted card. Keyboard clicks have detail 0.
export function guardStartTap({ clientX, clientY, detail }: Pick<MouseEvent, 'clientX' | 'clientY' | 'detail'>) {
  if (!detail) return;
  const stop = new AbortController();
  window.addEventListener('click', event => {
    if (!event.detail || Math.hypot(event.clientX - clientX, event.clientY - clientY) > 32) return;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true, signal: stop.signal });
  window.setTimeout(() => stop.abort(), 400);
}

export function listenForAdvance(advance: () => void) {
  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape') return;
    // Suppress the native button click too, especially on a held Enter key.
    event.preventDefault();
    if (!event.repeat) advance();
  }

  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

export function playStudio(intro: HTMLButtonElement, showTitle: () => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const logo = intro.querySelector('svg')!;
  const [entrance] = logo.getAnimations({ subtree: true });
  const fade = logo.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: reduced ? 650 : STUDIO_MS - 180,
    duration: reduced ? 0 : 180,
    fill: 'forwards',
  });
  // On a slow connection some or all of the CSS intro has already played.
  if (entrance?.startTime != null) fade.startTime = entrance.startTime;

  const skip = () => fade.finish();
  const stopListening = listenForAdvance(skip);
  intro.addEventListener('click', skip);
  fade.onfinish = () => {
    stopListening();
    intro.removeEventListener('click', skip);
    showTitle();
  };
}
