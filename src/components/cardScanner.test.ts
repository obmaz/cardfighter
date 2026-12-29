import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import { AutoCapture, decodeCardQr, QrPresence } from './cardScanner';

describe('card scanner', () => {
  it('decodes an off-centre QR and preserves mixed case and punctuation', () => {
    const { modules } = QRCode.create('  https://example.org/Card?ID=x4A&v=1  ');
    const width = 400;
    const height = 360;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let y = 0; y < modules.size * 4; y++) {
      for (let x = 0; x < modules.size * 4; x++) {
        if (modules.get(Math.floor(y / 4), Math.floor(x / 4))) {
          const offset = ((y + 168) * width + x + 192) * 4;
          data.fill(0, offset, offset + 3);
        }
      }
    }
    expect(decodeCardQr({ data, width, height })).toBe('https://example.org/Card?ID=x4A&v=1');
    expect(decodeCardQr({ data: data.fill(255), width, height })).toBeNull();
  });

  it('does not retrigger a stationary card after a timeout or brief lost focus', () => {
    const gate = new QrPresence();
    expect(gate.observe(' A ', 0)).toBe('A');
    expect(gate.observe('A', 2000)).toBeNull();
    expect(gate.observe(null, 3000)).toBeNull();
    expect(gate.observe(null, 3200)).toBeNull();
    expect(gate.held).toBe(true);
    expect(gate.observe('A', 3400)).toBeNull();
    expect(gate.observe('B', 3475)).toBe('B');
    gate.observe(null, 3600);
    gate.observe(null, 3900);
    gate.observe(null, 4200);
    expect(gate.held).toBe(false);
    expect(gate.observe('B', 4275)).toBe('B');
  });

  it('requires motion and stabilization before each automatic AI attack', () => {
    const motion = new AutoCapture();
    const dark = new Uint8ClampedArray(4);
    const light = new Uint8ClampedArray(4).fill(255);
    expect(motion.observe(dark, 0)).toBe('idle');
    expect(motion.observe(dark, 100)).toBe('idle');
    expect(motion.observe(light, 200)).toBe('detecting');
    for (let t = 300; t <= 800; t += 100) motion.observe(light, t);
    expect(motion.observe(light, 900)).toBe('stabilizing');
    expect(motion.observe(light, 1700)).toBe('capture');
    expect(motion.observe(dark, 1800)).toBe('cooldown');
    expect(motion.observe(dark, 6300)).toBe('idle');
    expect(motion.observe(dark, 8300)).toBe('idle');
  });

  it('forgets stale motion when a QR, upload or pause interrupts an automatic scan', () => {
    const motion = new AutoCapture();
    const pixels = new Uint8ClampedArray(4);
    motion.observe(pixels, 0);
    motion.observe(pixels.fill(255), 100);
    motion.reset();
    expect(motion.observe(pixels, 1300)).toBe('idle');
  });

  it('resets the motion baseline when the sample dimensions change', () => {
    const motion = new AutoCapture();
    const pixels = new Uint8ClampedArray(8);
    motion.observe(pixels, 0);
    expect(motion.observe(pixels.fill(255), 100)).toBe('detecting');
    expect(motion.observe(new Uint8ClampedArray(4), 200)).toBe('idle');
    expect(motion.observe(pixels, 400)).toBe('idle');
  });
});
