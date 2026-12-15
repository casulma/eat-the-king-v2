import type { RoomDef } from '../sim/types';

type Ctx = CanvasRenderingContext2D;

export function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function canvasOf(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

/** The far wall: rotten masonry, arches, stains and hanging flesh. Drawn once. */
function drawWall(ctx: Ctx, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#08060a');
  sky.addColorStop(0.6, '#15101a');
  sky.addColorStop(1, '#1d1620');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Brick courses with uneven tones and missing stones.
  const tones = ['#191320', '#1f1826', '#241c2a', '#2a2130', '#15101a'];
  for (let row = 0, y = 0; y < h; row++, y += 9) {
    const shift = (row % 2) * 11 + Math.floor(hash(row) * 5);
    for (let x = -shift; x < w; x += 22) {
      const k = hash(x * 0.37 + row * 17.3);
      if (k < 0.08) continue;
      ctx.fillStyle = tones[Math.floor(k * tones.length)]!;
      ctx.fillRect(x, y, 21, 8);
      if (k > 0.8) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x + 3 + k * 8, y + 2, 5, 1);
      }
    }
  }

  // Arches and pillars.
  for (let i = 0, x = 70; x < w; i++, x += 150 + Math.floor(hash(i + 5) * 50)) {
    const aw = 52 + Math.floor(hash(i) * 22);
    const top = 70 + Math.floor(hash(i + 9) * 40);
    ctx.fillStyle = '#2e2530';
    ctx.beginPath();
    ctx.moveTo(x - 4, h);
    ctx.lineTo(x - 4, top + aw / 2);
    ctx.arc(x + aw / 2, top + aw / 2, aw / 2 + 4, Math.PI, 0);
    ctx.lineTo(x + aw + 4, h);
    ctx.fill();
    const depth = ctx.createLinearGradient(0, top, 0, h);
    depth.addColorStop(0, '#030204');
    depth.addColorStop(1, '#0d0a10');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x, top + aw / 2);
    ctx.arc(x + aw / 2, top + aw / 2, aw / 2, Math.PI, 0);
    ctx.lineTo(x + aw, h);
    ctx.fill();
    // Bars or ribs inside the arch.
    ctx.fillStyle = '#16111a';
    for (let b = 8; b < aw - 4; b += 9) ctx.fillRect(x + b, top + 6 + hash(b + i) * 14, 2, h);
    // Pillar beside it.
    const px = x + aw + 14;
    const pg = ctx.createLinearGradient(px, 0, px + 16, 0);
    pg.addColorStop(0, '#3f3540');
    pg.addColorStop(0.4, '#2e2530');
    pg.addColorStop(1, '#16111a');
    ctx.fillStyle = pg;
    ctx.fillRect(px, 30 + hash(i + 2) * 30, 16, h);
    ctx.fillStyle = '#3f3540';
    ctx.fillRect(px - 3, 30 + hash(i + 2) * 30, 22, 5);
  }

  // Stains running down the stone.
  for (let i = 0; i < 90; i++) {
    const x = hash(i * 3.1) * w;
    const y = hash(i * 7.7) * h * 0.8;
    const len = 20 + hash(i * 1.3) * 90;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    const color = hash(i) > 0.6 ? '74,20,30' : hash(i) > 0.3 ? '58,42,26' : '30,50,22';
    g.addColorStop(0, `rgba(${color},0.55)`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1 + Math.floor(hash(i + 50) * 4), len);
  }

  // Moss and rot blotches.
  for (let i = 0; i < 500; i++) {
    const cx = hash(Math.floor(i / 12) * 9.1) * w;
    const cy = h * 0.35 + hash(Math.floor(i / 12) * 4.3) * h * 0.65;
    ctx.fillStyle = hash(i) > 0.5 ? 'rgba(44,61,26,0.6)' : 'rgba(22,32,15,0.7)';
    ctx.fillRect(cx + (hash(i * 2.2) - 0.5) * 26, cy + (hash(i * 5.5) - 0.5) * 12, 2, 1);
  }

  // Flesh hanging from the vault.
  for (let i = 0; i < 46; i++) {
    let x = hash(i * 11.3) * w;
    const len = 18 + hash(i * 2.9) * 80;
    ctx.fillStyle = hash(i) > 0.5 ? '#2a0d14' : '#3a1019';
    for (let y = 0; y < len; y++) {
      x += (hash(i * 31 + y) - 0.5) * 1.2;
      ctx.fillRect(Math.round(x), y, y < len * 0.3 ? 2 : 1, 1);
    }
    if (hash(i + 7) > 0.55) {
      ctx.fillStyle = '#4f1622';
      ctx.fillRect(Math.round(x) - 1, len - 1, 3, 3);
    }
  }
  // Chains.
  for (let i = 0; i < 9; i++) {
    const x = Math.round(40 + hash(i * 77.7) * (w - 80));
    const len = 40 + hash(i * 5.1) * 90;
    for (let y = 0; y < len; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? '#3f3540' : '#211a24';
      ctx.fillRect(x + (y % 6 === 0 ? 0 : 1), y, y % 6 === 0 ? 3 : 1, 2);
    }
  }
}

/** Floor and platforms: worn slabs, dripping undersides, bones. Drawn once. */
function drawSolids(ctx: Ctx, room: RoomDef): void {
  for (const s of room.solids) {
    const body = ctx.createLinearGradient(0, s.y, 0, s.y + Math.max(s.h, 30));
    body.addColorStop(0, '#2e2530');
    body.addColorStop(0.35, '#211a24');
    body.addColorStop(1, '#0d0a10');
    ctx.fillStyle = body;
    ctx.fillRect(s.x, s.y, s.w, s.h);

    // Slab joints.
    for (let y = s.y + 3, row = 0; y < s.y + s.h; y += 8, row++) {
      for (let x = s.x - ((row % 2) * 9); x < s.x + s.w; x += 18) {
        const k = hash(x * 1.7 + y * 3.3);
        ctx.fillStyle = k > 0.6 ? 'rgba(63,53,64,0.5)' : 'rgba(5,4,6,0.45)';
        const bx = Math.max(x, s.x);
        ctx.fillRect(bx, y, Math.min(17, s.x + s.w - bx), k > 0.6 ? 1 : 7);
        ctx.fillStyle = 'rgba(5,4,6,0.6)';
        if (x > s.x) ctx.fillRect(x, y, 1, 8);
      }
    }
    // Worn top lip.
    ctx.fillStyle = '#574a52';
    ctx.fillRect(s.x, s.y, s.w, 1);
    ctx.fillStyle = '#3f3540';
    ctx.fillRect(s.x, s.y + 1, s.w, 2);
    for (let x = s.x; x < s.x + s.w; x += 3) {
      const k = hash(x * 9.13 + s.y);
      if (k > 0.78) {
        ctx.fillStyle = '#7a6a68';
        ctx.fillRect(x, s.y, 2, 1);
      } else if (k < 0.12) {
        ctx.fillStyle = '#16111a';
        ctx.fillRect(x, s.y, 2, 2);
      }
      // Blood and bile seeping from the joints.
      if (k > 0.9) {
        ctx.fillStyle = '#4f1622';
        ctx.fillRect(x, s.y + 1, 1, 3 + Math.floor(k * 30) % 9);
      } else if (k > 0.86) {
        ctx.fillStyle = '#2c3d1a';
        ctx.fillRect(x, s.y + 1, 2, 2);
      }
    }
    // Thin platforms drip from below.
    if (s.h <= 12 && s.w > 20) {
      for (let x = s.x + 2; x < s.x + s.w - 2; x += 4) {
        const k = hash(x * 4.4 + s.y * 2);
        if (k < 0.45) continue;
        ctx.fillStyle = k > 0.8 ? '#4f1622' : '#16111a';
        ctx.fillRect(x, s.y + s.h, 1, 2 + Math.floor(k * 9));
      }
    }
    // Bones and rubble on wide floors.
    if (s.w > 200) {
      for (let i = 0; i < s.w / 26; i++) {
        const x = s.x + hash(i * 13.7 + s.y) * s.w;
        const k = hash(i * 3.3);
        ctx.fillStyle = k > 0.5 ? '#7a6a68' : '#574a52';
        ctx.fillRect(x, s.y - 1, 2 + Math.floor(k * 4), 1);
        if (k > 0.7) ctx.fillRect(x + 1, s.y - 2, 1, 1);
      }
    }
  }
}

export interface Backdrop {
  wall: HTMLCanvasElement;
  solids: HTMLCanvasElement;
  /** World-space y of the top of both canvases. */
  top: number;
}

export function buildBackdrop(room: RoomDef): Backdrop {
  const wall = canvasOf(room.width, room.height);
  drawWall(wall.ctx, room.width, room.height);
  const solids = canvasOf(room.width, room.height);
  drawSolids(solids.ctx, room);
  return { wall: wall.canvas, solids: solids.canvas, top: 0 };
}
