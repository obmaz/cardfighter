// Title times are relative to the first title frame, including when SJ is skipped.
export const STUDIO_MS = 1500;
export const TITLE = 'AETHERIA';
const TURN_STEP = 60;
const FLIP_MS = 280;

type Cue = { start: number; end: number };

function after(duration: number, ...parents: Cue[]): Cue {
  const start = Math.max(0, ...parents.map(parent => parent.end));
  return { start, end: start + duration };
}

const arrive = after(240);
const scan = after(400, arrive);
const deal = after(460, scan);
const turn = after(FLIP_MS + TURN_STEP * (TITLE.length - 1), deal);
const resonance = after(670, deal);
const crest = after(410, turn, resonance);
const subtitle = after(380, turn);
const prompt = after(290, crest, subtitle);

export const cues = { arrive, scan, deal, turn, resonance, crest, subtitle, prompt };

export const timing = Object.fromEntries(
  Object.entries(cues).map(([name, { start, end }]) => [`--${name}`, `${end - start}ms ${start}ms`]),
);

export function cardTiming(index: number) {
  return `${FLIP_MS}ms ${turn.start + TURN_STEP * index}ms`;
}
