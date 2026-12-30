// Preserve the original 60 Hz tuning. Summing the geometric series for
// displacement also makes the travelled distance independent of frame rate.
const REFERENCE_FPS = 60;
const VELOCITY_DECAY = 0.94;
const SCALE_DECAY = 0.96;

export function particleStep(seconds: number) {
  const frames = seconds * REFERENCE_FPS;
  const velocity = VELOCITY_DECAY ** frames;
  return {
    velocity,
    scale: SCALE_DECAY ** frames,
    travel: (1 - velocity) / (REFERENCE_FPS * (1 - VELOCITY_DECAY)),
  };
}
