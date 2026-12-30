import { expect, it } from 'vitest';
import { particleStep } from './particleMotion';

it.each([30, 60, 90, 120, 240])('preserves burst size, speed and distance at %d Hz', hz => {
  let position = 0, speed = 260, scale = 1;
  for (let i = 0; i < hz * 0.4; i++) {
    const step = particleStep(1 / hz);
    position += speed * step.travel;
    speed *= step.velocity;
    scale *= step.scale;
  }
  expect(position).toBeCloseTo(260 / 60 * (1 - 0.94 ** 24) / (1 - 0.94), 8);
  expect(speed).toBeCloseTo(260 * 0.94 ** 24, 8);
  expect(scale).toBeCloseTo(0.96 ** 24, 8);
});

it('does not move or shrink particles while paused', () => {
  expect(particleStep(0)).toEqual({ travel: 0, scale: 1, velocity: 1 });
});
