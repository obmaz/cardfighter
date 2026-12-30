import jsQR from 'jsqr';

// Map the centre guide through the video's object-fit: cover transform.
// Use the inside of its border and fail closed while the viewfinder is hidden.
export function scanRegion(
  video: Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight' | 'clientWidth' | 'clientHeight'>,
  guide: Pick<HTMLElement, 'clientWidth' | 'clientHeight'> | null,
) {
  const { videoWidth: width, videoHeight: height, clientWidth, clientHeight } = video;
  if (!guide || !width || !height || !clientWidth || !clientHeight) return null;
  const scale = Math.max(clientWidth / width, clientHeight / height);
  const size = Math.floor(Math.min(clientWidth, clientHeight, guide.clientWidth, guide.clientHeight) / scale);
  if (size < 1) return null;
  return { x: (width - size) / 2, y: (height - size) / 2, size };
}

export function decodeCardQr({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>) {
  return jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data.trim() || null;
}

// A missed frame can be caused by autofocus. Wait for sustained absence before
// reading the same card again. A different code is playable immediately.
export class QrPresence {
  private code = '';
  private absentSince = 0;
  private misses = 0;

  get held() {
    return Boolean(this.code);
  }

  observe(value: string | null, now: number) {
    const code = value?.trim();
    if (!code) {
      if (++this.misses === 1) this.absentSince = now;
      if (this.misses >= 3 && now - this.absentSince >= 500) this.code = '';
      return null;
    }
    this.misses = 0;
    if (code === this.code) return null;
    this.code = code;
    return code;
  }
}

export async function scanPhoto(dataUrl: string, signal: AbortSignal) {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  signal.throwIfAborted();

  const canvas = document.createElement('canvas');
  // Scan the entire photo, including QRs in a corner of a printed card.
  const ratio = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('사진을 읽을 수 없습니다.');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return decodeCardQr(ctx.getImageData(0, 0, canvas.width, canvas.height));
}

export type AutoPhase = 'idle' | 'detecting' | 'stabilizing' | 'cooldown';

// Sample luminance in the scan box only when hands-free vision is enabled.
export class AutoCapture {
  private previous: Uint8Array | null = null;
  private energy = 0;
  private armed = false;
  private steadyAt: number | null = null;
  private cooldownUntil = 0;

  reset() {
    this.previous = null;
    this.energy = 0;
    this.armed = false;
    this.steadyAt = null;
  }

  observe(data: Uint8ClampedArray, now: number): AutoPhase | 'capture' {
    if (now < this.cooldownUntil) return 'cooldown';

    if (this.previous && this.previous.length !== data.length / 4) this.reset();
    const luma = this.previous ?? new Uint8Array(data.length / 4);
    let diffSum = 0;
    for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
      const brightness = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      if (this.previous) {
        const delta = Math.abs(brightness - luma[i]);
        if (delta > 18) diffSum += delta;
      }
      luma[i] = brightness;
    }
    this.previous = luma;
    this.energy = this.energy * 0.65 + Math.min(1, diffSum / (luma.length * 14)) * 0.35;
    if (this.energy > 0.14) this.armed = true;
    if (!this.armed) return 'idle';
    if (this.energy >= 0.05) {
      this.steadyAt = null;
      return 'detecting';
    }
    this.steadyAt ??= now;
    if (now - this.steadyAt < 900) return 'stabilizing';

    this.reset();
    this.cooldownUntil = now + 4500;
    return 'capture';
  }
}
