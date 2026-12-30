import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { listenForAdvance } from './advance';
import { GameTitle } from './GameTitle';
import { cardTiming, cues, TITLE } from './sequence';

afterEach(() => { vi.unstubAllGlobals(); });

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
