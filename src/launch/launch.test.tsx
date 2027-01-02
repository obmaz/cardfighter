import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { guardStartTap, listenForAdvance } from './advance';
import { GameTitle } from './GameTitle';
import { cardTiming, cues, TITLE } from './sequence';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('rejects only a repeat tap over the title, leaving shortcuts and other cards responsive', () => {
  vi.useFakeTimers();
  const target = Object.assign(new EventTarget(), { setTimeout });
  vi.stubGlobal('window', target);
  const start = { clientX: 465, clientY: 319, timeStamp: 4400 };
  const tap = (elapsed: number, clientX = 465, detail = 1) => {
    const click = Object.assign(new Event('click', { cancelable: true }), { clientX, clientY: 319, detail });
    Object.defineProperty(click, 'timeStamp', { value: start.timeStamp + elapsed });
    return target.dispatchEvent(click);
  };
  guardStartTap({ ...start, detail: 0 });
  expect(tap(120)).toBe(true);
  guardStartTap({ ...start, detail: 1 });
  // A 120 ms double tap was queued while the renderer occupied the main thread.
  vi.advanceTimersByTime(800);
  expect(tap(120, 470, 2)).toBe(false);
  expect(tap(220)).toBe(false);
  expect(tap(250, 465, 0)).toBe(true);
  expect(tap(280, 380)).toBe(true);
  expect(tap(400)).toBe(true);
  expect(tap(740)).toBe(true);
});

it('finishes the two parallel reveals before showing the battle prompt', () => {
  const { arrive, scan, deal, turn, resonance, crest, subtitle, prompt } = cues;
  expect(arrive.start).toBe(0);
  expect(scan.start).toBe(arrive.end);
  expect(deal.start).toBe(scan.end);
  expect(turn.start).toBe(resonance.start);
  expect(turn.start).toBe(deal.end);
  expect(crest.start).toBe(Math.max(turn.end, resonance.end));
  expect(subtitle.start).toBe(turn.end);
  expect(prompt.start).toBe(Math.max(crest.end, subtitle.end));
  expect(prompt.end).toBe(2500);
});

it('flips all eight cards in order and finishes on the last letter', () => {
  const flips = Array.from(TITLE, (_, i) => cardTiming(i).split(' ').map(parseFloat));
  const [duration, start] = flips[flips.length - 1];
  expect(flips[0][1]).toBe(cues.turn.start);
  expect(flips.every(([, at], i) => i === 0 || at > flips[i - 1][1])).toBe(true);
  expect(start + duration).toBe(cues.turn.end);

  const html = renderToStaticMarkup(<GameTitle onStart={vi.fn()} />);
  expect(html).toContain('AETHERIA · 비전 보스 레이드 · 전투 시작');
  expect(html).toContain('혼자 도전');
  expect(html).toContain('2인 협동');
  expect(html).toContain('QR 카드 레이드');
  expect(html.match(/class="title-face"/g)).toHaveLength(8);
  expect(html).not.toMatch(/<canvas|<video|<image|<img|undefined/);
});

it('reserves only launch keys, ignores held keys and releases its handler on exit', () => {
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  const next = vi.fn();
  const stop = listenForAdvance(next);
  function press(key: string, options = {}) {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key }, options);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  for (const key of ['1', 's', 'n']) expect(press(key)).toBe(false);
  for (const options of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
    expect(press('Enter', options)).toBe(false);
  }
  expect(press('Enter', { repeat: true })).toBe(true);
  expect(next).not.toHaveBeenCalled();
  for (const key of ['Enter', ' ', 'Escape']) expect(press(key)).toBe(true);
  stop();
  expect(press(' ')).toBe(false);
  expect(next).toHaveBeenCalledTimes(3);
});
