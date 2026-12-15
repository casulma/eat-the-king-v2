/**
 * Restricted palette and ordered dithering. The scene is drawn with soft shapes and gradients,
 * then every pixel is snapped to this palette: that is what gives the grimy, dithered look.
 * Gold is deliberately absent: golden things are drawn afterwards, on their own layer.
 */
export const PALETTE = [
  '#050406', '#0d0a10', '#16111a', '#211a24', '#2e2530', '#3f3540', '#574a52', '#7a6a68',
  '#a39684', '#d2c7a8', '#f0ead2',
  '#2a0d14', '#4f1622', '#7c2433', '#a84050', '#cf6f72',
  '#16200f', '#2c3d1a', '#4f6b2a', '#86a043',
  '#241a36', '#5a3a8c', '#a06ad8',
  '#3a2a1a', '#5e4428',
] as const;

export const GOLD = { dark: '#7a5a14', mid: '#c8962a', light: '#f2d568' };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const rgb = PALETTE.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]) as [number, number, number][];

// 15-bit colour -> palette index, built once.
const lut = new Uint8Array(32768);
for (let i = 0; i < 32768; i++) {
  const r = ((i >> 10) & 31) * 8 + 4;
  const g = ((i >> 5) & 31) * 8 + 4;
  const b = (i & 31) * 8 + 4;
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < rgb.length; k++) {
    const c = rgb[k]!;
    // Weighted distance: the eye is most sensitive to green, then red.
    const d = (r - c[0]) ** 2 * 3 + (g - c[1]) ** 2 * 4 + (b - c[2]) ** 2 * 2;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  lut[i] = best;
}

/** Snaps a canvas to the palette with a 4x4 ordered dither. Transparent pixels stay transparent. */
export function quantize(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number): void {
  const image = ctx.getImageData(0, 0, w, h);
  const d = image.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = d[i + 3]!;
      if (a < 128) {
        d[i + 3] = 0;
        continue;
      }
      const t = (BAYER[(y & 3) * 4 + (x & 3)]! / 16 - 0.47) * strength;
      const r = Math.min(255, Math.max(0, d[i]! + t));
      const g = Math.min(255, Math.max(0, d[i + 1]! + t));
      const b = Math.min(255, Math.max(0, d[i + 2]! + t));
      const c = rgb[lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)]!]!;
      d[i] = c[0];
      d[i + 1] = c[1];
      d[i + 2] = c[2];
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}
