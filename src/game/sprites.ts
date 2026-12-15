import type { Body, Button, Corpse, Enemy, Graft, Slot } from '../sim/types';
import { hash } from './backdrop';
import { GOLD } from './palette';

type Ctx = CanvasRenderingContext2D;
export type Pass = 'flesh' | 'gold';

interface Shades {
  d: string;
  m: string;
  l: string;
}
const BONE: Shades = { d: '#7a6a68', m: '#a39684', l: '#d2c7a8' };
const CHITIN: Shades = { d: '#2e2530', m: '#574a52', l: '#a39684' };
const GUM: Shades = { d: '#2a0d14', m: '#4f1622', l: '#f0ead2' };
const ROT: Shades = { d: '#16200f', m: '#3a2a1a', l: '#5e4428' };
const GOLDS: Shades = { d: GOLD.dark, m: GOLD.mid, l: GOLD.light };
const GLAND: Shades = { d: '#2c3d1a', m: '#4f6b2a', l: '#86a043' };
const INK = '#050406';

/** Visual radius of the glob's body. */
export const GLOB_R = 8;

function line(ctx: Ctx, color: string, width: number, pts: number[]): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
  ctx.stroke();
}
function disc(ctx: Ctx, color: string, x: number, y: number, r: number): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
function poly(ctx: Ctx, color: string, pts: number[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
  ctx.closePath();
  ctx.fill();
}
function eyeball(ctx: Ctx, s: Shades, x: number, y: number, r: number, lx: number, ly: number, dead: boolean, gold: boolean): void {
  disc(ctx, INK, x, y, r + 1);
  disc(ctx, dead ? ROT.l : gold ? s.l : '#f0ead2', x, y, r);
  if (r >= 2) disc(ctx, dead ? ROT.d : gold ? s.d : '#86a043', x + lx * r * 0.35, y + ly * r * 0.35, r * 0.55);
  disc(ctx, INK, x + lx * r * 0.45, y + ly * r * 0.45, Math.max(0.6, r * 0.28));
}

export interface GlobPose {
  /** Horizontal centre, and the y of the ground under the feet. */
  x: number;
  ground: number;
  facing: 1 | -1;
  body: Body;
  /** Upright on walking legs; otherwise the torso drags itself on the ground. */
  standing: boolean;
  /** Curled into its original ball: the bare glob, or any body while dodging. */
  ball: boolean;
  grounded: boolean;
  frame: number;
  stride: number;
  roll: number;
  sx: number;
  sy: number;
  hurt: boolean;
  /** `step` is the position in a combo: 0, 1, then 2 for the finisher. */
  attack: { button: Button; phase: 'startup' | 'active' | 'recovery'; k: number; step: number } | null;
  /** Stature: a body of good grafts is drawn larger, from the feet up. */
  scale: number;
}

/** Anchor points of the humanoid body for one frame. Every graft is drawn relative to these. */
interface Rig {
  f: 1 | -1;
  t: number;
  hx: number;
  hy: number;
  tx: number;
  ty: number;
  try: number;
  sx: number;
  sy: number;
  hip: number;
  ground: number;
  p: GlobPose;
}

function rigOf(p: GlobPose): Rig {
  const breathe = Math.sin(p.frame / 28) * 0.6;
  const lean = p.attack?.phase === 'startup' ? -1 : p.attack?.phase === 'active' ? 2 : 0;
  const hip = p.standing ? p.ground - 11 : p.ground - 1;
  const ry = p.standing ? 8 : 7;
  const ty = hip - ry + 2;
  const tx = p.x + p.facing * lean * 0.5;
  return {
    f: p.facing,
    t: p.frame,
    tx,
    ty,
    try: ry,
    hx: tx + p.facing * (1 + lean),
    hy: ty - ry - 5 + breathe,
    sx: tx + p.facing * 1,
    sy: ty - ry + 3,
    hip,
    ground: p.ground,
    p,
  };
}

function swing(r: Rig, button: Button): { phase: 'startup' | 'active' | 'recovery' | 'none'; k: number; step: number } {
  const a = r.p.attack;
  return a && a.button === button ? a : { phase: 'none', k: 0, step: 0 };
}
function oval(ctx: Ctx, color: string, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.3, rx), Math.max(0.3, ry), rot, 0, Math.PI * 2);
  ctx.fill();
}

type GraftPainter = (ctx: Ctx, s: Shades, r: Rig, gold: boolean, dead: boolean, big: number) => void;
const fleshOf = (s: Shades, gold: boolean, dead: boolean, c = '#7c2433'): string => (gold ? s.m : dead ? ROT.m : c);

/**
 * One painter per cell of the element x slot table (24). Placeholder art written in code: each
 * graft is drawn large, at the anchor of its slot, so the silhouette changes with every graft.
 */
const PAINTERS: Record<string, GraftPainter> = {
  // ---- legs
  'legs:skull': (ctx, s, r, _g, dead, big) => {
    for (const i of [-2, -1, 1, 2]) {
      const w = Math.sin(r.t / 11 + i * 1.7) * (dead ? 0.3 : 1.6);
      const kx = r.hx + i * 4 * big;
      const ky = r.hy - (dead ? 4 : 9 + Math.abs(i)) * big + w;
      const tx = r.hx + i * 7 * big + w;
      const ty = r.hy - (dead ? -2 : 3);
      line(ctx, INK, 3, [r.hx + i, r.hy - 3, kx, ky, tx, ty]);
      line(ctx, s.m, 1.6, [r.hx + i, r.hy - 3, kx, ky]);
      line(ctx, s.l, 1.1, [kx, ky, tx, ty]);
    }
  },
  'legs:jaw': (ctx, s, r, _g, dead, big) => {
    const sw = swing(r, 'special');
    const open = sw.phase === 'startup' ? 6 : sw.phase === 'active' ? 0.5 : 3 + Math.sin(r.t / 14) * 1;
    const reach = (sw.phase === 'active' ? 13 : 8) * big;
    for (const i of [-1, 1]) {
      const kx = r.hx + r.f * reach * 0.6;
      const ky = r.hy + 2 + i * (open + 2);
      const tx = r.hx + r.f * reach;
      const ty = r.hy + 2 + i * open * (dead ? 1.6 : 0.4);
      line(ctx, INK, 3.2, [r.hx + r.f * 3, r.hy + 2 + i, kx, ky, tx, ty]);
      line(ctx, s.m, 1.8, [r.hx + r.f * 3, r.hy + 2 + i, kx, ky]);
      line(ctx, s.l, 1.3, [kx, ky, tx, ty]);
    }
  },
  'legs:arms': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'attack');
    const f = r.f;
    const reach = (sw.phase === 'active' ? 19 : sw.phase === 'startup' ? 4 : 9) * big;
    const ex = r.sx + f * reach * 0.5;
    const ey = sw.phase === 'active' ? r.sy + 2 : sw.phase === 'startup' ? r.sy - 5 : r.sy + 6 + (dead ? 3 : 0);
    const tx = r.sx + f * reach;
    const ty = sw.phase === 'active' ? r.sy + 3 : r.sy + 11;
    line(ctx, INK, 5.4, [r.sx, r.sy, ex, ey, tx, ty]);
    line(ctx, fleshOf(s, gold, dead), 3.6, [r.sx, r.sy, ex, ey]);
    line(ctx, s.l, 2.2, [ex, ey, tx, ty]);
    disc(ctx, s.m, ex, ey, 1.6);
    for (const k of [-2, 0, 2]) line(ctx, s.l, 1.2, [tx, ty, tx + f * 4, ty + k]);
  },
  'legs:torso': (ctx, s, r, _g, dead, big) => {
    for (let i = 0; i < 3; i++) {
      const y = r.ty - 4 + i * 4;
      const w = Math.sin(r.t / 7 + i * 2) * (dead ? 0.2 : 1.8);
      const kx = r.tx + r.f * (8 + i) * big;
      line(ctx, INK, 2.8, [r.tx + r.f * 4, y, kx, y - 2 + w, kx + r.f * 2, y + 4 + w]);
      line(ctx, s.m, 1.4, [r.tx + r.f * 4, y, kx, y - 2 + w]);
      line(ctx, s.l, 1, [kx, y - 2 + w, kx + r.f * 2, y + 4 + w]);
    }
  },
  'legs:legs': (ctx, s, r, gold, dead, big) => {
    const p = r.p;
    for (const i of [0, 1]) {
      const hx = r.tx + (i ? 3 : -3);
      const ph = p.stride + i * Math.PI;
      const moving = p.grounded ? 1 : 0;
      const fx = hx + Math.sin(ph) * 4.5 * moving + (p.grounded ? 0 : i ? 3 : -2);
      const fy = p.grounded ? r.ground - Math.max(0, Math.cos(ph)) * 3 * moving : r.ground - 4 + i * 2;
      const kx = (hx + fx) / 2 - r.f * (dead ? 0.5 : 3);
      const ky = (r.hip + fy) / 2;
      line(ctx, INK, 4.8 * big, [hx, r.hip - 1, kx, ky, fx, fy]);
      line(ctx, fleshOf(s, gold, dead), 3.2 * big, [hx, r.hip - 1, kx, ky]);
      line(ctx, s.l, 1.8 * big, [kx, ky, fx, fy]);
      disc(ctx, s.m, kx, ky, 1.5 * big);
      line(ctx, s.l, 1.6, [fx, fy, fx + r.f * 3, fy]);
    }
  },
  'legs:back': (ctx, s, r, _g, dead, big) => {
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(r.t / 12 + i * 2) * 1.5;
      const by = r.ty - 5 + i * 3;
      const kx = r.tx - r.f * (11 + i * 2) * big;
      const ky = r.ty - (dead ? 0 : 12 - i * 5) + w;
      const tx = r.tx - r.f * (15 + i) * big;
      const ty = r.ty + (dead ? 9 : 1 + i * 4) + w;
      line(ctx, INK, 3.2, [r.tx - r.f * 4, by, kx, ky, tx, ty]);
      line(ctx, s.m, 1.8, [r.tx - r.f * 4, by, kx, ky]);
      line(ctx, s.l, 1.2, [kx, ky, tx, ty]);
    }
  },
  // ---- maw
  'maw:skull': (ctx, s, r, gold, dead, big) => {
    const gape = (2 + Math.abs(Math.sin(r.t / 16)) * (dead ? 0.5 : 3)) * big;
    for (const i of [-1, 1]) {
      poly(ctx, INK, [r.hx + i, r.hy - 1, r.hx + i * (5 + gape), r.hy - 9 * big, r.hx + i * (7 + gape), r.hy - 2, r.hx + i * 5, r.hy + 2]);
      poly(ctx, fleshOf(s, gold, dead), [r.hx + i * 2, r.hy - 1, r.hx + i * (5 + gape), r.hy - 8 * big, r.hx + i * (6 + gape), r.hy - 2, r.hx + i * 5, r.hy + 1]);
      for (let k = 0; k < 3; k++) {
        const bx = r.hx + i * (2 + (k * (2 + gape)) / 2.2);
        const by = r.hy - 2 - k * 2.2 * big;
        poly(ctx, s.l, [bx, by - 1, bx, by + 1, bx - i * 2.5, by - 1]);
      }
    }
    line(ctx, dead ? ROT.d : '#2a0d14', 2, [r.hx, r.hy - 1, r.hx, r.hy - 4]);
  },
  'maw:jaw': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'special');
    const f = r.f;
    const open = sw.phase === 'startup' ? 1 : sw.phase === 'active' ? 0.1 : 0.35 + Math.sin(r.t / 20) * 0.12;
    const reach = (8 + (sw.phase === 'active' ? 6 : 0)) * big;
    const x = r.hx + f * 2;
    const y = r.hy + 2;
    const tip = x + f * reach;
    const up = y - 1 - open * 6;
    const low = y + 2 + open * 5;
    poly(ctx, INK, [x - f, y - 5, tip + f, up - 1, tip + f, low + 2, x - f, y + 6]);
    poly(ctx, fleshOf(s, gold, dead), [x, y - 4, tip, up, tip - f * 3, up + 3, x + f, y]);
    poly(ctx, fleshOf(s, gold, dead, '#4f1622'), [x, y + 5, tip - f, low, tip - f * 4, low - 2, x + f, y + 2]);
    poly(ctx, dead ? ROT.d : gold ? INK : '#2a0d14', [x + f * 2, y, tip - f * 3, up + 3, tip - f * 4, low - 2, x + f * 2, y + 2]);
    for (let i = 0; i < 3; i++) {
      const tx = x + f * (2 + i * (reach / 3.4));
      poly(ctx, s.l, [tx, up + 2, tx + f * 2, up + 2, tx + f, up + 5]);
      poly(ctx, s.l, [tx, low - 1, tx + f * 2, low - 1, tx + f, low - 4]);
    }
  },
  'maw:arms': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'attack');
    const f = r.f;
    const reach = (sw.phase === 'active' ? 22 : sw.phase === 'startup' ? 5 : 10) * big;
    for (const i of [-1, 1]) {
      const w = Math.sin(r.t / 10 + i) * (dead ? 0.3 : 1.5);
      const hx = r.sx + f * reach;
      const hy = r.sy + 4 + i * 3 + w + (dead ? 5 : 0);
      const mid = [r.sx + f * reach * 0.5, r.sy + 8 + i * 2 + w];
      line(ctx, INK, 4.2, [r.sx, r.sy, mid[0]!, mid[1]!, hx, hy]);
      line(ctx, fleshOf(s, gold, dead), 2.4, [r.sx, r.sy, mid[0]!, mid[1]!, hx, hy]);
      const gape = sw.phase === 'active' ? 0.5 : 2.5;
      poly(ctx, INK, [hx - f, hy - gape - 2, hx + f * 6, hy - gape, hx + f * 6, hy + gape, hx - f, hy + gape + 2]);
      line(ctx, s.l, 1.3, [hx, hy - gape - 0.5, hx + f * 5, hy - gape]);
      line(ctx, s.l, 1.3, [hx, hy + gape + 0.5, hx + f * 5, hy + gape]);
    }
  },
  'maw:torso': (ctx, s, r, gold, dead, big) => {
    const gape = (1.5 + Math.abs(Math.sin(r.t / 13)) * (dead ? 0.4 : 2.5)) * big;
    const x = r.tx + r.f * 2;
    poly(ctx, INK, [x, r.ty - 7, x + gape + 2, r.ty, x, r.ty + 7, x - gape - 2, r.ty]);
    poly(ctx, dead ? ROT.d : gold ? s.d : '#2a0d14', [x, r.ty - 6, x + gape, r.ty, x, r.ty + 6, x - gape, r.ty]);
    for (let i = -2; i <= 2; i++) {
      const y = r.ty + i * 2.4;
      const w = (gape + 1.5) * (1 - Math.abs(i) / 3.2);
      poly(ctx, s.l, [x - w, y - 1, x - w, y + 1, x - w + 2.4, y]);
      poly(ctx, s.l, [x + w, y - 1, x + w, y + 1, x + w - 2.4, y]);
    }
  },
  'maw:legs': (ctx, s, r, gold, dead, big) => {
    const gape = 1 + Math.abs(Math.sin(r.t / 9)) * (dead ? 0.5 : 2);
    const y = r.ground - 6;
    poly(ctx, INK, [r.tx - 9, y - 1, r.tx + 9, y - 1, r.tx + 7, r.ground + gape * 0.3, r.tx - 7, r.ground + gape * 0.3]);
    poly(ctx, fleshOf(s, gold, dead, '#4f1622'), [r.tx - 8, y, r.tx + 8, y, r.tx + 6, y + 3, r.tx - 6, y + 3]);
    for (let i = -3; i <= 3; i++) {
      const h = (i % 2 === 0 ? 5 : 3) * big;
      poly(ctx, s.l, [r.tx + i * 2.2 - 1, y + 2, r.tx + i * 2.2 + 1, y + 2, r.tx + i * 2.2, y + 2 + h]);
    }
  },
  'maw:back': (ctx, s, r, gold, dead, big) => {
    const f = r.f;
    const gape = 2 + Math.abs(Math.sin(r.t / 13)) * (dead ? 0.5 : 3);
    const bx = r.tx - f * 3;
    poly(ctx, INK, [bx, r.ty - 8, bx - f * (5 + gape), r.ty - 5, bx - f * (5 + gape), r.ty + 5, bx, r.ty + 8]);
    poly(ctx, fleshOf(s, gold, dead, '#4f1622'), [bx, r.ty - 6, bx - f * 4, r.ty - 4, bx - f * 4, r.ty + 4, bx, r.ty + 6]);
    for (let i = -2; i <= 2; i++) {
      const len = (i % 2 === 0 ? 6 : 4) * big;
      poly(ctx, s.l, [bx - f * 3, r.ty + i * 2.6 - 1, bx - f * 3, r.ty + i * 2.6 + 1, bx - f * (3 + len), r.ty + i * 2.6]);
    }
  },
  // ---- eyes
  // Eyes take their place in the sockets of the head; a third opens on the brow.
  'eyes:skull': (ctx, s, r, gold, dead, big) => {
    const f = r.f;
    const blink = !dead && r.t % 170 < 6;
    if (blink) {
      line(ctx, INK, 1.4, [r.hx + f * 0.5, r.hy - 1, r.hx + f * 5, r.hy - 1]);
      line(ctx, INK, 1.2, [r.hx - f * 3.5, r.hy - 1.5, r.hx - f * 0.5, r.hy - 1.5]);
    } else {
      eyeball(ctx, s, r.hx - f * 2, r.hy - 1.5, 1.7 * big, f, 0, dead, gold);
      eyeball(ctx, s, r.hx + f * 2.8, r.hy - 1, 2.7 * big, f, 0.1, dead, gold);
    }
    eyeball(ctx, s, r.hx + f * 1, r.hy - 5.5, 1.2 * big, f, 0.3, dead, gold);
  },
  'eyes:jaw': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'special');
    const f = r.f;
    const x = r.hx + f * 5;
    const y = r.hy + 2;
    const rad = (sw.phase === 'startup' ? 3 + sw.k * 2 : sw.phase === 'active' ? 5 : 3.6) * big;
    poly(ctx, INK, [r.hx, y - 5, x + f * 2, y - rad - 2, x + f * 2, y + rad + 2, r.hx, y + 5]);
    poly(ctx, fleshOf(s, gold, dead), [r.hx + f, y - 4, x, y - rad - 1, x, y + rad + 1, r.hx + f, y + 4]);
    eyeball(ctx, s, x, y, rad, f, 0, dead, gold);
  },
  'eyes:arms': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'attack');
    const f = r.f;
    for (const i of [0, 1]) {
      const w = Math.sin(r.t / 14 + i * 2) * (dead ? 0.3 : 1.8);
      const reach = (sw.phase === 'startup' ? 6 : sw.phase === 'active' ? 15 : 11) * big - i * 3;
      const ex = r.sx + f * reach;
      const ey = r.sy - 3 + i * 7 + w + (dead ? 7 : 0);
      line(ctx, INK, 3.8, [r.sx, r.sy, r.sx + f * reach * 0.5, r.sy + 6 + i * 2, ex, ey]);
      line(ctx, fleshOf(s, gold, dead, '#a84050'), 2, [r.sx, r.sy, r.sx + f * reach * 0.5, r.sy + 6 + i * 2, ex, ey]);
      eyeball(ctx, s, ex + f, ey, (i ? 2.6 : sw.phase === 'active' ? 4.4 : 3.6) * big, f, 0, dead, gold);
    }
  },
  'eyes:torso': (ctx, s, r, gold, dead, big) => {
    const spots: [number, number, number][] = [[2, -4, 2.2], [-2, -1, 1.6], [3, 1, 1.8], [-1, 4, 2], [4, 5, 1.3], [-4, -5, 1.2]];
    spots.forEach(([dx, dy, rad], i) => {
      if (!dead && (r.t + i * 37) % 190 < 5) return;
      eyeball(ctx, s, r.tx + r.f * dx, r.ty + dy, rad * big, r.f, Math.sin(r.t / 30 + i) * 0.4, dead, gold);
    });
  },
  'eyes:legs': (ctx, s, r, gold, dead, big) => {
    for (const i of [-1, 0, 1]) {
      const rad = (i === 0 ? 3.2 : 2.4) * big;
      line(ctx, INK, 3, [r.tx + i * 4, r.ground - 6, r.tx + i * 6, r.ground - 3]);
      eyeball(ctx, s, r.tx + i * 6, r.ground - 3 + (i === 0 ? 1 : 0), rad, i * 0.4, 0.9, dead, gold);
    }
  },
  'eyes:back': (ctx, s, r, gold, dead, big) => {
    const rad = 5 * big;
    disc(ctx, INK, r.tx - r.f * 7, r.ty - 2, rad + 2);
    disc(ctx, fleshOf(s, gold, dead), r.tx - r.f * 6, r.ty - 2, rad + 1);
    eyeball(ctx, s, r.tx - r.f * 8, r.ty - 2, rad, -r.f, Math.sin(r.t / 25) * 0.5, dead, gold);
  },
  // ---- gland: sacs of flammable bile, swollen under the skin
  'gland:skull': (ctx, s, r, _g, dead, big) => {
    for (const i of [-1, 0, 1]) {
      const x = r.hx + i * 3 - r.f;
      const y = r.hy - 5 - (i === 0 ? 2 : 0);
      line(ctx, INK, 3.4, [x, r.hy - 3, x + i, y - 2 * big]);
      line(ctx, s.m, 1.8, [x, r.hy - 3, x + i, y - 2 * big]);
      if (dead) continue;
      for (let k = 0; k < 2; k++) {
        const up = ((r.t * 0.35 + i * 7 + k * 9) % 14) * big;
        ctx.fillStyle = k ? s.l : '#f0ead2';
        ctx.fillRect(Math.round(x + i + Math.sin(r.t / 9 + k + i) * 1.5), Math.round(y - 3 - up), 1, 1);
      }
    }
  },
  'gland:jaw': (ctx, s, r, _g, dead, big) => {
    const sw = swing(r, 'special');
    const swell = (sw.phase === 'startup' ? 1 + sw.k * 0.5 : sw.phase === 'active' ? 0.8 : 1 + Math.sin(r.t / 20) * 0.08) * big;
    const x = r.hx + r.f * 2;
    const y = r.hy + 5;
    oval(ctx, INK, x, y, 4.6 * swell + 1, 3.6 * swell + 1);
    oval(ctx, s.m, x, y, 4.6 * swell, 3.6 * swell);
    if (!dead) oval(ctx, s.l, x - r.f, y - 1, 1.8 * swell, 1.2 * swell);
    line(ctx, INK, 3, [r.hx + r.f * 3, r.hy + 2, r.hx + r.f * 7, r.hy + 2]);
    line(ctx, s.d, 1.6, [r.hx + r.f * 3, r.hy + 2, r.hx + r.f * 7, r.hy + 2]);
  },
  'gland:arms': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'attack');
    const f = r.f;
    const reach = (sw.phase === 'active' ? (sw.step === 2 ? 20 : 16) : sw.phase === 'startup' ? 2 : 7) * big;
    const hx = r.sx + f * reach;
    const hy = sw.phase === 'active' ? r.sy + 2 - (sw.step === 1 ? 3 : 0) : sw.phase === 'startup' ? r.sy + 1 : r.sy + 11;
    const ex = r.sx + f * reach * 0.4 - f * (sw.phase === 'startup' ? 4 : 0);
    const ey = (r.sy + hy) / 2 + 3;
    line(ctx, INK, 5.4, [r.sx, r.sy, ex, ey, hx, hy]);
    line(ctx, fleshOf(s, gold, dead), 3.4, [r.sx, r.sy, ex, ey, hx, hy]);
    const rr = 3.6 * big * (sw.step === 2 && sw.phase !== 'none' ? 1.3 : 1);
    oval(ctx, INK, hx, hy, rr + 1, rr + 1);
    oval(ctx, s.m, hx, hy, rr, rr);
    if (!dead) oval(ctx, sw.phase === 'active' ? '#f0ead2' : s.l, hx - f, hy - 1, rr * 0.5, rr * 0.4);
    line(ctx, s.d, 0.8, [ex, ey, hx - f * rr, hy]);
  },
  'gland:torso': (ctx, s, r, _g, dead, big) => {
    const pulse = dead ? 0 : Math.sin(r.t / 18) * 0.5;
    const x = r.tx + r.f * 2;
    const y = r.ty + 2;
    oval(ctx, INK, x, y, 5 * big + 1, 5.4 * big + 1 + pulse);
    oval(ctx, s.m, x, y, 5 * big, 5.4 * big + pulse);
    if (!dead) oval(ctx, s.l, x - r.f * 1.5, y - 1.5, 2 * big, 2.2 * big);
    for (const k of [-1, 1]) line(ctx, s.d, 0.8, [x, y + k * 2, x - r.f * 6, y + k * 5]);
  },
  'gland:legs': (ctx, s, r, _g, dead, big) => {
    for (const i of [-1, 1]) {
      const x = r.tx + i * 4;
      oval(ctx, INK, x, r.ground - 2.5, 3.4 * big + 1, 2.6 * big + 1);
      oval(ctx, s.m, x, r.ground - 2.5, 3.4 * big, 2.6 * big);
      if (dead) continue;
      ctx.fillStyle = (r.t >> 3) % 2 ? s.l : '#f0ead2';
      ctx.fillRect(Math.round(x + Math.sin(r.t / 7 + i) * 2), Math.round(r.ground - 6 - ((r.t / 4 + i * 3) % 4)), 1, 1);
    }
  },
  'gland:back': (ctx, s, r, _g, dead, big) => {
    const f = r.f;
    const x = r.tx - f * 6;
    const y = r.ty - 2;
    oval(ctx, INK, x, y, 4 * big + 1, 5 * big + 1);
    oval(ctx, s.m, x, y, 4 * big, 5 * big);
    if (!dead) oval(ctx, s.l, x - f, y - 2, 1.4, 1.8);
    line(ctx, INK, 4, [x - f, y + 4, x - f * 4, y + 10]);
    line(ctx, s.d, 2.2, [x - f, y + 4, x - f * 4, y + 10]);
    if (!dead && !r.p.grounded) {
      const len = 5 + ((r.t >> 1) % 3) * 2;
      poly(ctx, s.l, [x - f * 5.5, y + 10, x - f * 2.5, y + 10, x - f * 5, y + 10 + len]);
      poly(ctx, '#f0ead2', [x - f * 4.8, y + 10, x - f * 3.2, y + 10, x - f * 4.4, y + 10 + len * 0.5]);
    }
  },
  // ---- carapace
  'carapace:skull': (ctx, s, r, _g, _dead, big) => {
    const f = r.f;
    const rr = 8;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(r.hx, r.hy, rr + 1, rr + 1, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = s.m;
    ctx.beginPath();
    ctx.ellipse(r.hx, r.hy, rr, rr, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = s.d;
    ctx.beginPath();
    ctx.ellipse(r.hx - f * 2, r.hy, rr - 2, rr - 3, 0, Math.PI, 0);
    ctx.fill();
    line(ctx, s.l, 1, [r.hx - rr + 1, r.hy - 1, r.hx + rr - 1, r.hy - 1]);
    for (let i = -1; i <= 1; i++) {
      const h = (i === 0 ? 7 : 4) * big;
      poly(ctx, INK, [r.hx + i * 3 - 3, r.hy - rr + 2, r.hx + i * 3 + 3, r.hy - rr + 2, r.hx + i * 3 - f, r.hy - rr - h - 1]);
      poly(ctx, s.l, [r.hx + i * 3 - 2, r.hy - rr + 2, r.hx + i * 3 + 2, r.hy - rr + 2, r.hx + i * 3 - f, r.hy - rr - h]);
    }
    poly(ctx, INK, [r.hx + f * 3, r.hy, r.hx + f * (rr + 1), r.hy, r.hx + f * (rr - 1), r.hy + 3]);
  },
  'carapace:jaw': (ctx, s, r, _g, _dead, big) => {
    const sw = swing(r, 'special');
    const f = r.f;
    const thrust = sw.phase === 'active' ? 7 : sw.phase === 'startup' ? -2 : 0;
    const x = r.hx + f * (2 + thrust);
    const y = r.hy + 2;
    const len = 10 * big;
    poly(ctx, INK, [x - f, y - 5, x + f * (len + 1), y + 1, x - f, y + 5]);
    poly(ctx, s.m, [x, y - 4, x + f * len, y + 1, x, y + 1]);
    poly(ctx, s.d, [x, y + 1, x + f * (len - 2), y + 2, x, y + 4]);
    line(ctx, s.l, 1, [x, y - 3, x + f * (len - 2), y]);
  },
  // A forearm swollen into a club of flesh: chitin grows over the knuckles in scales, spurs break through.
  'carapace:arms': (ctx, s, r, gold, dead, big) => {
    const sw = swing(r, 'attack');
    const f = r.f;
    const rising = sw.step === 1;
    const heavy = sw.step === 2;
    let mx = r.sx + f * 6;
    let my = r.sy + 12 + Math.sin(r.t / 26) * 0.6;
    if (sw.phase === 'startup') {
      mx = rising ? r.sx + f * 1 : r.sx - f * (5 - sw.k * 2);
      my = rising ? r.sy + 14 : r.sy - 13 - (heavy ? 4 : 0);
    } else if (sw.phase === 'active') {
      mx = r.sx + f * (heavy ? 17 : 15);
      my = rising ? r.sy - 7 : r.sy + (heavy ? 12 : 6);
    } else if (sw.phase === 'recovery') {
      mx = r.sx + f * (rising ? 10 : 14);
      my = rising ? r.sy - 10 + sw.k * 12 : r.sy + 11;
    }
    const ex = (r.sx + mx) / 2 - f * 2;
    const ey = (r.sy + my) / 2 + (my > r.sy ? 1 : -2);
    const flesh = fleshOf(s, gold, dead);
    const rr = 5.2 * big * (heavy ? 1.2 : 1);
    line(ctx, INK, 6.4, [r.sx, r.sy, ex, ey, mx, my]);
    line(ctx, flesh, 3.6, [r.sx, r.sy, ex, ey]);
    line(ctx, flesh, 4.8, [ex, ey, mx, my]);
    if (!gold && !dead) line(ctx, '#a84050', 1.2, [r.sx + f, r.sy - 1, ex + f, ey - 1.5, mx, my - 2]);
    line(ctx, gold ? s.d : '#4f1622', 0.8, [ex - f, ey + 1, (ex + mx) / 2, (ey + my) / 2 + 2, mx - f * 2, my + 1]);
    oval(ctx, INK, mx, my, rr + 1.3, rr + 1.1);
    oval(ctx, flesh, mx, my, rr, rr - 0.2);
    if (!gold && !dead) oval(ctx, '#cf6f72', mx - f * rr * 0.35, my - rr * 0.4, rr * 0.35, rr * 0.25);
    // Bone spurs first, so that the scales grow over their roots.
    for (const a of [-0.9, -0.15, 0.6]) {
      const ca = Math.cos(a) * f;
      const sa = Math.sin(a);
      const bx = mx + ca * (rr - 1);
      const by = my + sa * (rr - 1);
      poly(ctx, INK, [bx - sa * 2.2, by + ca * 2.2 * f, bx + sa * 2.2, by - ca * 2.2 * f, mx + ca * (rr + 4.6), my + sa * (rr + 4.6)]);
      poly(ctx, s.l, [bx - sa * 1.2, by + ca * 1.2 * f, bx + sa * 1.2, by - ca * 1.2 * f, mx + ca * (rr + 3.4), my + sa * (rr + 3.4)]);
    }
    for (let i = 0; i < 3; i++) {
      const px = mx + f * (i * 1.7 - 0.8);
      const py = my - rr * 0.45 + i * rr * 0.5;
      const w = rr * (0.62 - i * 0.08);
      oval(ctx, INK, px, py, w + 0.8, rr * 0.38 + 0.8, f * 0.35);
      oval(ctx, i === 1 ? s.d : s.m, px, py, w, rr * 0.38, f * 0.35);
      line(ctx, s.l, 0.8, [px - f * w * 0.6, py - rr * 0.22, px + f * w * 0.5, py - rr * 0.3]);
    }
  },
  'carapace:torso': (ctx, s, r, _g, _dead, big) => {
    const f = r.f;
    for (let i = 0; i < 3; i++) {
      const y = r.ty - 6 + i * 4.5;
      const w = (7 - i) * big;
      poly(ctx, INK, [r.tx - w - 1, y - 1, r.tx + w + 1 + f, y - 1, r.tx + w + f, y + 5, r.tx - w, y + 5]);
      poly(ctx, i % 2 ? s.d : s.m, [r.tx - w, y, r.tx + w + f, y, r.tx + w - 1 + f, y + 4, r.tx - w + 1, y + 4]);
      line(ctx, s.l, 1, [r.tx - w + 1, y + 0.5, r.tx + w - 1, y + 0.5]);
    }
    poly(ctx, s.l, [r.tx + f * 5, r.ty - 6, r.tx + f * 5, r.ty - 3, r.tx + f * 10 * big, r.ty - 6]);
  },
  'carapace:legs': (ctx, s, r, _g, _dead, big) => {
    for (const i of [-1, 1]) {
      const hx = r.tx + i * 5;
      const y = r.ground - 8;
      poly(ctx, INK, [hx - 5, y, hx + 5, y, hx + 5 * big, r.ground, hx - 5 * big, r.ground]);
      poly(ctx, s.m, [hx - 4, y + 1, hx + 4, y + 1, hx + 4 * big, r.ground - 1, hx - 4 * big, r.ground - 1]);
      poly(ctx, s.d, [hx - 4 * big, r.ground - 3, hx + 4 * big, r.ground - 3, hx + 4 * big, r.ground - 1, hx - 4 * big, r.ground - 1]);
      line(ctx, s.l, 1, [hx - 3, y + 2, hx + 3, y + 2]);
    }
  },
  'carapace:back': (ctx, s, r, _g, _dead, big) => {
    const f = r.f;
    for (let i = 0; i < 3; i++) {
      const cx = r.tx - f * (3 + i * 0.5);
      const cy = r.ty - 6 + i * 5;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i % 2 ? s.d : s.m;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      line(ctx, s.l, 1, [cx - 3, cy - 3, cx + 3, cy - 3]);
      const len = 6 * big;
      poly(ctx, INK, [cx - f * 4, cy - 3, cx - f * 4, cy + 3, cx - f * (6 + len), cy - 1]);
      poly(ctx, s.l, [cx - f * 5, cy - 1.5, cx - f * 5, cy + 1.5, cx - f * (5 + len), cy - 1]);
    }
  },
};

const BASE_SHADES: Record<string, Shades> = { legs: BONE, maw: GUM, eyes: BONE, carapace: CHITIN, gland: GLAND };

function drawGraft(ctx: Ctx, g: Graft, slot: Slot, r: Rig, pass: Pass): void {
  const painter = PAINTERS[`${g.element}:${slot}`];
  if (!painter) return;
  if (pass === 'gold' && !g.golden) return;
  const dead = g.outcome === 'necrosed' || g.outcome === 'rejected';
  const big = g.outcome === 'thriving' ? 1.3 : dead ? 0.85 : 1;
  const base = BASE_SHADES[g.element] ?? BONE;
  const shades = pass === 'gold' ? GOLDS : dead ? ROT : base;
  painter(ctx, shades, r, pass === 'gold', dead && pass !== 'gold', big);
  // The body's flesh creeps over the root of the graft: a swollen collar and a few veins.
  const root = ROOT_AT[slot]?.(r);
  if (pass !== 'flesh' || !root || (slot === 'skull' && g.element === 'eyes')) return;
  const [x, y, rad, dx, dy] = root;
  const sick = dead && pass === 'flesh';
  disc(ctx, INK, x, y, rad + 1);
  disc(ctx, r.p.hurt ? '#f0ead2' : sick ? ROT.m : '#a84050', x, y, rad);
  if (r.p.hurt) return;
  disc(ctx, sick ? ROT.l : '#cf6f72', x - r.f * rad * 0.3, y - rad * 0.35, rad * 0.4);
  for (const k of [-1, 1]) {
    line(ctx, sick ? ROT.d : '#7c2433', 0.9, [x, y, x + dx * (rad + 2) - dy * k * 1.5, y + dy * (rad + 2) + dx * k * 1.5, x + dx * (rad + 4.5) - dy * k * 0.5, y + dy * (rad + 4.5) + dx * k * 0.5]);
  }
}

/** Where each slot's graft takes root: x, y, radius of the collar, and the direction it grows in. */
const ROOT_AT: Partial<Record<Slot, (r: Rig) => [number, number, number, number, number]>> = {
  skull: (r) => [r.hx - r.f * 0.5, r.hy - 3.5, 2.6, 0, -1],
  jaw: (r) => [r.hx + r.f * 2.5, r.hy + 2.5, 2.2, r.f, 0],
  arms: (r) => [r.sx, r.sy, 3, r.f * 0.6, 0.8],
  back: (r) => [r.tx - r.f * 4.5, r.ty - 3, 2.8, -r.f, -0.2],
};

function fleshBlob(ctx: Ctx, x: number, y: number, rx: number, ry: number, f: number, hurt: boolean): void {
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(x, y, rx + 1.2, ry + 1.2, 0, 0, Math.PI * 2);
  ctx.fill();
  if (hurt) {
    ctx.fillStyle = '#f0ead2';
  } else {
    const g = ctx.createRadialGradient(x - f * rx * 0.3, y - ry * 0.4, 1, x, y, Math.max(rx, ry) + 2);
    g.addColorStop(0, '#cf6f72');
    g.addColorStop(0.45, '#a84050');
    g.addColorStop(0.8, '#7c2433');
    g.addColorStop(1, '#4f1622');
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBall(ctx: Ctx, p: GlobPose): void {
  const x = p.x;
  const y = p.ground - GLOB_R;
  fleshBlob(ctx, x, y, GLOB_R * p.sx, GLOB_R * p.sy, p.facing, p.hurt);
  if (p.hurt) return;
  // Scars turn with the ball so that rolling reads.
  for (let i = 0; i < 3; i++) {
    const a = p.roll + i * 2.3;
    const d = 3 + i * 1.2;
    disc(ctx, i === 0 ? '#2a0d14' : '#4f1622', x + Math.cos(a) * d * p.sx, y + Math.sin(a) * d * p.sy, i === 0 ? 1.6 : 1);
  }
  disc(ctx, '#f0ead2', x - p.facing * 3, y - 4, 1);
}

const LUMP_AT: Record<Slot, (r: Rig) => [number, number]> = {
  skull: (r) => [r.hx - r.f * 3, r.hy - 3],
  jaw: (r) => [r.hx + r.f * 2, r.hy + 5],
  arms: (r) => [r.sx + r.f * 3, r.sy + 1],
  torso: (r) => [r.tx + r.f * 3, r.ty + 2],
  legs: (r) => [r.tx - r.f * 2, r.hip],
  back: (r) => [r.tx - r.f * 6, r.ty - 5],
};

export interface GlobOptions {
  pass: Pass;
  /** Draw only this slot's graft, without the body (used by the vat animation). */
  only?: Slot;
}

/** The protagonist: a ball of flesh that grafts itself into something almost human. */
export function drawGlob(ctx: Ctx, p: GlobPose, opt: GlobOptions): void {
  const r = rigOf(p);
  const b = p.body;
  if (opt.only) {
    const g = b[opt.only];
    if (g) drawGraft(ctx, g, opt.only, r, opt.pass);
    return;
  }
  ctx.save();
  if (p.scale !== 1) {
    ctx.translate(p.x, p.ground);
    ctx.scale(p.scale, p.scale);
    ctx.translate(-p.x, -p.ground);
  }
  try {
    drawBody(ctx, p, r, opt);
  } finally {
    ctx.restore();
  }
}

function drawBody(ctx: Ctx, p: GlobPose, r: Rig, opt: GlobOptions): void {
  const b = p.body;
  if (p.ball) {
    if (opt.pass === 'flesh') drawBall(ctx, p);
    return;
  }
  const flesh = opt.pass === 'flesh';
  const f = r.f;
  const graft = (slot: Slot): void => {
    const g = b[slot];
    if (g) drawGraft(ctx, g, slot, r, opt.pass);
  };

  graft('back');
  // Far arm: a boneless tendril unless something better was grafted.
  if (flesh && !b.arms) {
    const sw = Math.sin(p.stride + Math.PI) * 2;
    line(ctx, INK, 3.4, [r.sx - f * 3, r.sy + 1, r.sx - f * 4 - sw, r.sy + 8, r.sx - f * 3 - sw, r.sy + 13]);
    line(ctx, p.hurt ? '#f0ead2' : '#7c2433', 1.8, [r.sx - f * 3, r.sy + 1, r.sx - f * 4 - sw, r.sy + 8, r.sx - f * 3 - sw, r.sy + 13]);
  }
  graft('legs');
  if (flesh) {
    // Torso, neck and head: the old ball, stretched upright.
    fleshBlob(ctx, r.tx, r.ty, 6.5, r.try, f, p.hurt);
    // Shoulders and chest thicken as the body grows.
    if (p.scale > 1.08) fleshBlob(ctx, r.tx + f * 0.5, r.ty - r.try + 4, 5 + (p.scale - 1) * 9, 3.6, f, p.hurt);
    line(ctx, INK, 6.6, [r.tx + f, r.ty - r.try + 2, r.hx - f, r.hy + 3]);
    line(ctx, p.hurt ? '#f0ead2' : '#7c2433', 4.6, [r.tx + f, r.ty - r.try + 2, r.hx - f, r.hy + 3]);
    if (!p.hurt) {
      line(ctx, '#4f1622', 0.8, [r.tx - 4, r.ty + 3, r.tx, r.ty + 5, r.tx + 4, r.ty + 3]);
      line(ctx, '#4f1622', 0.8, [r.tx - 3, r.ty - 1, r.tx + 3, r.ty]);
    }
  }
  graft('torso');
  if (flesh) {
    // A real head: a cranium, a short muzzle, a jawline. Without grafts its face is sealed over.
    fleshBlob(ctx, r.hx + f * 2.5, r.hy + 2.5, 4.2, 3.6, f, p.hurt);
    fleshBlob(ctx, r.hx, r.hy - 0.5, 6, 6.2, f, p.hurt);
    if (!p.hurt) {
      oval(ctx, '#a84050', r.hx + f * 2.5, r.hy + 2.5, 3.6, 2.8);
      // Brow ridge and cheekbone.
      line(ctx, '#7c2433', 1, [r.hx - f * 3, r.hy - 3.2, r.hx + f * 5, r.hy - 3]);
      line(ctx, '#7c2433', 0.8, [r.hx + f * 1, r.hy + 1.6, r.hx + f * 5, r.hy + 1.2]);
      disc(ctx, '#f0ead2', r.hx - f * 2.5, r.hy - 4, 0.7);
      if (b.skull?.element !== 'eyes') {
        // Blind sockets, grown shut.
        oval(ctx, '#2a0d14', r.hx + f * 2.8, r.hy - 1, 2.1, 1.7);
        oval(ctx, '#2a0d14', r.hx - f * 2, r.hy - 1.5, 1.5, 1.3);
        line(ctx, '#7c2433', 0.7, [r.hx + f * 1.2, r.hy - 1.8, r.hx + f * 4.4, r.hy - 0.2]);
      }
      // Slits for a nose; a lipless seam where a mouth should be.
      ctx.fillStyle = '#2a0d14';
      ctx.fillRect(Math.round(r.hx + f * 5.2), Math.round(r.hy + 1), 1, 2);
      if (!b.jaw) line(ctx, '#4f1622', 1, [r.hx + f * 1.5, r.hy + 4, r.hx + f * 6, r.hy + 4.2]);
    }
    // Unwanted tissue grown by degenerate grafts.
    for (const slot of Object.keys(LUMP_AT) as Slot[]) {
      if (!b[slot]?.mutation) continue;
      const [ax, ay] = LUMP_AT[slot](r);
      for (let i = 0; i < 3; i++) {
        const lx = ax + (hash(i * 7 + ax) - 0.5) * 7;
        const ly = ay + (hash(i * 3 + ay) - 0.5) * 7;
        const rad = 2 + hash(i + 3.3) * 1.8 + Math.sin(p.frame / 18 + i) * 0.4;
        disc(ctx, INK, lx, ly, rad + 1);
        disc(ctx, i % 2 ? '#cf6f72' : '#a84050', lx, ly, rad);
        disc(ctx, '#f0ead2', lx - 0.7, ly - 0.7, 0.6);
      }
    }
  }
  graft('skull');
  graft('jaw');
  if (flesh && !b.arms) {
    const sw = Math.sin(p.stride) * 2;
    line(ctx, INK, 3.6, [r.sx, r.sy, r.sx + f * 2 + sw, r.sy + 7, r.sx + f * 1 + sw, r.sy + 13]);
    line(ctx, p.hurt ? '#f0ead2' : '#a84050', 2, [r.sx, r.sy, r.sx + f * 2 + sw, r.sy + 7, r.sx + f * 1 + sw, r.sy + 13]);
  }
  graft('arms');
}

/** A stand-alone organ, for menus and loot. */
export function drawOrgan(ctx: Ctx, element: string, golden: boolean, x: number, y: number, frame: number): void {
  const s = golden ? GOLDS : (BASE_SHADES[element] ?? BONE);
  disc(ctx, INK, x, y, 6);
  disc(ctx, golden ? s.d : '#4f1622', x, y, 5);
  if (element === 'eyes') eyeball(ctx, s, x, y, 3.5, Math.sin(frame / 20), 0, false, golden);
  else if (element === 'maw') for (let i = -2; i <= 2; i++) poly(ctx, s.l, [x + i * 2 - 1, y - 2, x + i * 2 + 1, y - 2, x + i * 2, y + 3]);
  else if (element === 'legs') line(ctx, s.l, 2, [x - 3, y - 3, x + 1, y, x - 2, y + 4]);
  else if (element === 'gland') {
    oval(ctx, s.m, x, y + 0.5, 3.6, 3 + Math.sin(frame / 16) * 0.4);
    disc(ctx, s.l, x - 1, y - 1, 1.2);
  }
  else poly(ctx, s.m, [x - 4, y - 2, x + 4, y - 3, x + 4, y + 3, x - 4, y + 3]);
}

export function drawEnemy(ctx: Ctx, e: Enemy, ai: string, frame: number, pass: Pass): void {
  const f = e.facing;
  const cx = e.x + e.w / 2;
  const base = e.y + e.h;
  const hurt = e.state === 'hurt' && e.stateFrame < 5;
  const windup = e.state === 'windup';
  const strike = e.state === 'strike';
  const flash = windup && (e.stateFrame >> 2) % 2 === 0;
  const gold = pass === 'gold';
  if (gold && !e.golden) return;
  const W = '#f0ead2';
  const skin = (c: string): string => (hurt ? W : c);
  const iris = gold ? GOLDS.l : flash ? W : '#86a043';
  const eye = (x: number, y: number, r: number): void => {
    if (!gold) disc(ctx, INK, x, y, r + 0.8);
    disc(ctx, gold ? GOLDS.m : W, x, y, r);
    disc(ctx, gold ? GOLDS.d : iris === W ? '#a84050' : iris, x + f * r * 0.3, y, r * 0.55);
    if (r >= 1.4) disc(ctx, INK, x + f * r * 0.4, y, r * 0.25);
  };

  if (e.type === 'bouilleur') {
    // A sac of boiling bile on stubby legs, a puckered spout on top.
    const swell = windup ? 1 + Math.min(1, e.stateFrame / 30) * 0.3 : strike ? 0.85 : 1 + Math.sin(frame / 22 + e.id) * 0.05;
    const rx = (e.w / 2 + 1) * swell;
    const ry = (e.h / 2) * swell;
    const cy = base - 4 - ry;
    if (gold) {
      for (let i = 0; i < 4; i++) disc(ctx, GOLDS.m, cx + (hash(e.id + i) - 0.5) * rx * 1.5, cy + (hash(e.id * 2 + i) - 0.5) * ry * 1.4, 1);
      return;
    }
    const step = Math.abs(e.vx) > 3 && e.grounded ? Math.sin(frame / 4) * 1.5 : 0;
    for (const i of [-1, 0, 1]) {
      line(ctx, INK, 3.2, [cx + i * 4, base - 5, cx + i * 5 + (i === 0 ? -step : step), base]);
      line(ctx, skin('#7c2433'), 1.6, [cx + i * 4, base - 5, cx + i * 5 + (i === 0 ? -step : step), base]);
    }
    oval(ctx, INK, cx, cy, rx + 1.2, ry + 1.2);
    const g = ctx.createRadialGradient(cx - f * 2, cy + 1, 1, cx, cy, rx + 2);
    g.addColorStop(0, hurt ? W : flash ? W : '#86a043');
    g.addColorStop(0.45, hurt ? W : '#4f6b2a');
    g.addColorStop(0.8, hurt ? W : '#7c2433');
    g.addColorStop(1, hurt ? W : '#4f1622');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const by = cy + ry * 0.5 - ((frame * 0.3 + i * 5 + e.id) % (ry * 1.2));
      ctx.fillStyle = '#f0ead2';
      ctx.fillRect(Math.round(cx - 3 + i * 3), Math.round(by), 1, 1);
    }
    line(ctx, INK, 4.4, [cx + f * 2, cy - ry + 1, cx + f * 4, cy - ry - 3]);
    line(ctx, skin('#a84050'), 2.6, [cx + f * 2, cy - ry + 1, cx + f * 4, cy - ry - 3]);
    disc(ctx, INK, cx + f * 4.5, cy - ry - 3.5, windup ? 1.8 : 1.1);
    eye(cx + f * (rx - 2), cy - 1, 1.6);
    eye(cx + f * (rx - 5), cy - ry * 0.55, 1.1);
    return;
  }

  // The boss and its limbs are drawn as one figure (see drawBoss).
  if (ai === 'boss' || ai === 'limb') return;

  if (e.type === 'vermine') {
    // A scrap of meat on too many legs.
    const cy = base - 3;
    const run = Math.abs(e.vx) > 5 ? frame / 2 + e.id : e.id;
    if (gold) {
      disc(ctx, GOLDS.m, cx, cy, 1);
      return;
    }
    for (const i of [-1, 0, 1]) {
      const sway = Math.sin(run + i * 2) * 1.5;
      line(ctx, skin(BONE.m), 1, [cx + i * 2.5, cy, cx + i * 4 + sway, base]);
      line(ctx, skin(BONE.d), 1, [cx + i * 2.5, cy, cx + i * 4 - sway, base]);
    }
    oval(ctx, INK, cx, cy - 1, 4.6, 3.2);
    oval(ctx, skin(strike ? '#a84050' : '#7c2433'), cx, cy - 1, 3.6, 2.2);
    ctx.fillStyle = flash ? W : '#f0ead2';
    ctx.fillRect(Math.round(cx + f * 2), Math.round(cy - 2), 1, 1);
    return;
  }

  if (e.type === 'porte_coque') {
    // A soft, slow body hauling a dome of chitin in front of it. The back is bare.
    const step = Math.abs(e.vx) > 3 && e.grounded ? Math.sin(frame / 6 + e.id) * 2 : 0;
    const lunge = strike ? 3 : windup ? -2 : 0;
    const bx = cx - f * 3;
    const by = base - 9;
    const shellX = cx + f * (4 + lunge);
    if (gold) {
      ctx.strokeStyle = GOLDS.m;
      ctx.lineWidth = 1.2;
      for (const r of [5, 9]) {
        ctx.beginPath();
        ctx.arc(shellX - f * 2, base - 9, r, f > 0 ? -1.2 : Math.PI - 1.2 + 2.4 - 2.4, f > 0 ? 1.2 : Math.PI + 1.2);
        ctx.stroke();
      }
      disc(ctx, GOLDS.l, shellX + f * 3, base - 12, 1);
      return;
    }
    for (const i of [-1, 1]) {
      line(ctx, INK, 3.4, [bx + i * 4, base - 5, bx + i * 5 + i * step, base]);
      line(ctx, skin('#7c2433'), 1.8, [bx + i * 4, base - 5, bx + i * 5 + i * step, base]);
    }
    oval(ctx, INK, bx, by, 9.5, 8);
    const g = ctx.createRadialGradient(bx - f * 3, by - 3, 1, bx, by, 11);
    g.addColorStop(0, hurt ? W : '#cf6f72');
    g.addColorStop(0.5, hurt ? W : '#a84050');
    g.addColorStop(1, hurt ? W : '#4f1622');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(bx, by, 8.4, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // The weak spot: a staring eye and raw folds on the back.
    eye(bx - f * 6, by - 1, 1.8);
    line(ctx, '#4f1622', 0.8, [bx - f * 3, by - 5, bx - f * 5, by + 3]);
    // The dome, in overlapping plates.
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(shellX - f * 3, base - 10, 9.5, 11.5, 0, f > 0 ? -Math.PI / 2 : Math.PI / 2, f > 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = flash ? W : i === 1 ? CHITIN.d : CHITIN.m;
      ctx.beginPath();
      ctx.ellipse(shellX - f * 3, base - 10, 8.2 - i * 2.4, 10.2 - i * 2.6, 0, f > 0 ? -Math.PI / 2 : Math.PI / 2, f > 0 ? Math.PI / 2 : (Math.PI * 3) / 2);
      ctx.fill();
    }
    line(ctx, CHITIN.l, 1, [shellX - f * 2, base - 19, shellX + f * 4, base - 13]);
    for (const k of [-6, 0, 6]) poly(ctx, BONE.l, [shellX + f * 4, base - 11 + k, shellX + f * 4, base - 8 + k, shellX + f * 8, base - 9.5 + k]);
    return;
  }

  if (ai === 'melee') {
    // A hunched, misgrown humanoid: arms too long, eyes where they should not be.
    const walk = Math.abs(e.vx) > 5 && e.grounded ? frame / 5 : 0;
    const lean = windup ? -2 : strike ? 5 : 2;
    const hipY = base - 11;
    const shX = cx + f * lean;
    const shY = base - 21 + (windup ? 2 : 0);
    const headX = shX + f * 4;
    const headY = shY - 4;
    if (!gold) {
      // Legs, bent the wrong way.
      for (const i of [-1, 1]) {
        const s = Math.sin(walk + (i > 0 ? Math.PI : 0)) * 3;
        const hx = cx + i * 2;
        const fx = hx + s * f + i;
        const fy = base - Math.max(0, Math.cos(walk + (i > 0 ? Math.PI : 0))) * (walk ? 2 : 0);
        const kx = (hx + fx) / 2 - f * 3;
        line(ctx, INK, 4, [hx, hipY, kx, base - 5, fx, fy]);
        line(ctx, skin('#7a6a68'), 2.2, [hx, hipY, kx, base - 5]);
        line(ctx, skin('#574a52'), 1.8, [kx, base - 5, fx, fy, fx + f * 3, fy]);
      }
      // Torso.
      line(ctx, INK, 10, [cx, hipY, shX, shY]);
      line(ctx, skin(flash ? '#a84050' : '#7c2433'), 7.5, [cx, hipY, shX, shY]);
      line(ctx, skin(flash ? '#cf6f72' : '#a84050'), 3, [cx + f, hipY - 1, shX + f, shY + 1]);
      for (let i = 0; i < 3; i++) line(ctx, '#4f1622', 0.8, [cx + f * (1 + i * 0.6) - 3, hipY - 2 - i * 3, cx + f * (1 + i * 0.6) + 3, hipY - 3 - i * 3]);
      // Growths on the back.
      for (let i = 0; i < 3; i++) {
        const gx = cx - f * (3 + i * 0.5) + f * lean * (i / 3);
        const gy = hipY - 2 - i * 4.5;
        const r = 2.6 - i * 0.4 + Math.sin(frame / 15 + i) * 0.3;
        disc(ctx, INK, gx - f * 2, gy, r + 1);
        disc(ctx, skin(i % 2 ? '#a84050' : '#cf6f72'), gx - f * 2, gy, r);
      }
      // Head: small, jawed.
      const gape = windup ? 3 : strike ? 0.5 : 1.2;
      disc(ctx, INK, headX, headY, 5);
      disc(ctx, skin('#a39684'), headX, headY - 0.5, 4);
      poly(ctx, INK, [headX - f, headY + 1, headX + f * 6, headY + 1, headX + f * 5, headY + 3 + gape, headX - f, headY + 4 + gape]);
      line(ctx, W, 1, [headX + f, headY + 1.5, headX + f * 5, headY + 1.5]);
      line(ctx, W, 1, [headX + f, headY + 3 + gape, headX + f * 4, headY + 2.5 + gape]);
    }
    // Eyes: on the head, the shoulder, the belly.
    eye(headX + f * 2, headY - 1.5, 1.5);
    eye(headX - f * 1.5, headY - 2.5, 1);
    eye(shX - f * 2, shY + 3, 1.8);
    eye(cx + f * 2, hipY - 3, 1.3);
    // Arms: long enough to drag on the floor.
    for (const i of [0, 1]) {
      const sx = shX - f * i * 2;
      let ex = sx + f * 4;
      let ey = shY + 8;
      let hx = sx + f * 7;
      let hy = base - 2 - i;
      if (windup) {
        ex = sx - f * 5;
        ey = shY - 4;
        hx = sx - f * 8;
        hy = shY - 12 + i * 3;
      } else if (strike) {
        ex = sx + f * 7;
        ey = shY + 2;
        hx = sx + f * 15;
        hy = shY + 6 + i * 3;
      } else {
        hx += Math.sin(walk + i * 3) * 2;
      }
      if (!gold) {
        line(ctx, INK, 3.6, [sx, shY + 1, ex, ey, hx, hy]);
        line(ctx, skin('#a39684'), 2, [sx, shY + 1, ex, ey]);
        line(ctx, skin('#7a6a68'), 1.6, [ex, ey, hx, hy]);
      }
      // Claws.
      for (const k of [-1.5, 0, 1.5]) line(ctx, gold ? GOLDS.l : W, 1, [hx, hy, hx + f * 3, hy + k]);
    }
    if (gold) {
      for (let i = 0; i < 3; i++) poly(ctx, GOLDS.l, [cx - f * 4 - 1, hipY - 3 - i * 4.5, cx - f * 4 + 1, hipY - 5 - i * 4.5, cx - f * 9, hipY - 7 - i * 4.5]);
    }
  } else if (ai === 'ranged') {
    // A flower of flesh that floats and watches.
    const bob = Math.sin(frame / 26 + e.id) * 2;
    const hx = cx;
    const hy = e.y + 8 + bob;
    const open = windup ? 1 + Math.min(0.6, e.stateFrame / 40) : 1;
    const petals = 7;
    const spin = frame / 90 + e.id;
    if (!gold) {
      // Roots trailing beneath.
      for (let i = -2; i <= 2; i++) {
        const sway = Math.sin(frame / 18 + i * 1.3) * 2.5;
        const len = 12 + (i % 2 === 0 ? 5 : 0);
        line(ctx, INK, 2.4, [hx + i * 2, hy + 4, hx + i * 3 + sway, hy + 4 + len * 0.6, hx + i * 2.5 - sway, hy + 4 + len]);
        line(ctx, skin(i % 2 ? '#5a3a8c' : '#7c2433'), 1, [hx + i * 2, hy + 4, hx + i * 3 + sway, hy + 4 + len * 0.6, hx + i * 2.5 - sway, hy + 4 + len]);
      }
    }
    for (let i = 0; i < petals; i++) {
      const a = spin + (i / petals) * Math.PI * 2;
      const r = 9 * open + Math.sin(frame / 12 + i) * 0.8;
      const px0 = hx + Math.cos(a) * r;
      const py0 = hy + Math.sin(a) * r * 0.85;
      if (!gold) {
        line(ctx, INK, 6, [hx, hy, px0, py0]);
        line(ctx, skin(i % 2 ? '#7c2433' : '#5a3a8c'), 4, [hx, hy, px0, py0]);
        line(ctx, skin(i % 2 ? '#a84050' : '#a06ad8'), 1.5, [hx + Math.cos(a) * 3, hy + Math.sin(a) * 3, px0, py0]);
      }
      eye(px0, py0, 1.6);
    }
    if (!gold) {
      disc(ctx, INK, hx, hy, 6);
      disc(ctx, skin('#4f1622'), hx, hy, 5);
    }
    // The great eye at the heart gathers the scream.
    const r = windup ? 3.4 + Math.min(1.6, e.stateFrame / 14) : 3.4;
    if (!gold) disc(ctx, INK, hx, hy, r + 1);
    disc(ctx, gold ? GOLDS.m : W, hx, hy, r);
    disc(ctx, gold ? GOLDS.d : windup ? '#a06ad8' : '#5a3a8c', hx + f * 1.2, hy, r * 0.6);
    disc(ctx, INK, hx + f * 1.5, hy, r * 0.28);
  } else {
    // The creature that falls from the sky.
    const flap = Math.sin(frame / 3) * 4;
    for (const i of [-1, 1]) {
      poly(ctx, INK, [cx + i * 4, e.y + 5, cx + i * 20, e.y - 6 + flap, cx + i * 16, e.y + 9, cx + i * 7, e.y + 11]);
      poly(ctx, '#4f1622', [cx + i * 5, e.y + 6, cx + i * 18, e.y - 4 + flap, cx + i * 15, e.y + 8, cx + i * 7, e.y + 10]);
      line(ctx, BONE.d, 1, [cx + i * 5, e.y + 6, cx + i * 18, e.y - 4 + flap]);
    }
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(cx, e.y + e.h / 2, e.w / 2 + 1, e.h / 2 + 1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7c2433';
    ctx.beginPath();
    ctx.ellipse(cx, e.y + e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const i of [-2, 0, 2]) eye(cx + i * 3.5, e.y + e.h / 2 - 1 + Math.abs(i), i === 0 ? 2.4 : 1.5);
    for (const i of [-1, 1]) line(ctx, BONE.m, 1.4, [cx + i * 5, e.y + e.h - 2, cx + i * 7, e.y + e.h + 5]);
  }
}

export function drawCorpse(ctx: Ctx, c: Corpse, pass: Pass, showLoot: boolean, frame: number): void {
  const k = 1 - c.progress * 0.65;
  const cx = c.x + c.w / 2;
  const base = c.y + c.h;
  const rx = (c.w / 2 + 3) * k;
  const ry = (c.h + 1) * k;
  if (pass === 'gold') {
    if (c.golden) for (let i = 0; i < 3; i++) disc(ctx, GOLDS.m, cx + (hash(c.id + i) - 0.5) * rx * 1.4, base - 2 - hash(c.id * 3 + i) * ry * 0.7, 0.9);
    if (showLoot && c.loot.some((g) => g.golden) && (frame >> 3) % 2 === 0) disc(ctx, GOLDS.l, cx, c.y - 6, 1.6);
    return;
  }
  ctx.fillStyle = '#2a0d14';
  ctx.fillRect(cx - rx - 4, base - 1, rx * 2 + 8, 2);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(cx, base, rx + 1, ry + 1, 0, Math.PI, 0);
  ctx.fill();
  const g = ctx.createLinearGradient(0, base - ry, 0, base);
  g.addColorStop(0, '#7c2433');
  g.addColorStop(1, '#2a0d14');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, base, rx, ry, 0, Math.PI, 0);
  ctx.fill();
  for (let i = -2; i <= 2; i++) {
    const x = cx + i * rx * 0.33;
    line(ctx, i % 2 ? BONE.d : BONE.m, 1, [x, base - 1, x + i * 0.6, base - ry * (0.9 - Math.abs(i) * 0.2) - 2 * k]);
  }
  if (showLoot && c.loot.length > 0 && !c.loot.some((l) => l.golden) && (frame >> 3) % 2 === 0) disc(ctx, '#f0ead2', cx, c.y - 6, 1.4);
}

/** A grafting vat: glass, bile and something that used to be alive. */
export function drawVat(ctx: Ctx, x: number, floor: number, frame: number): void {
  const top = floor - 44;
  ctx.fillStyle = INK;
  ctx.fillRect(x - 17, top - 5, 34, 49);
  // Pipes.
  line(ctx, '#3f3540', 2, [x + 14, top + 6, x + 22, top + 6, x + 22, floor]);
  line(ctx, '#2e2530', 2, [x - 14, top + 14, x - 21, top + 14, x - 21, floor]);
  const liquid = ctx.createLinearGradient(0, top, 0, floor);
  liquid.addColorStop(0, '#86a043');
  liquid.addColorStop(0.25, '#4f6b2a');
  liquid.addColorStop(1, '#16200f');
  ctx.fillStyle = liquid;
  ctx.fillRect(x - 13, top + 4, 26, 34);
  // Something suspended inside.
  const bob = Math.sin(frame / 40) * 2;
  disc(ctx, '#16200f', x + 1, top + 20 + bob, 6);
  line(ctx, '#16200f', 2, [x + 1, top + 24 + bob, x - 2, top + 32 + bob]);
  line(ctx, '#16200f', 1.4, [x + 3, top + 24 + bob, x + 5, top + 31 + bob]);
  for (let i = 0; i < 5; i++) {
    const by = ((frame * (0.25 + i * 0.07) + i * 11) % 32) | 0;
    ctx.fillStyle = '#86a043';
    ctx.fillRect(x - 10 + i * 5 + Math.round(Math.sin(frame / 10 + i)), floor - 8 - by, 1, 1);
  }
  // Glass glare, cap and plinth.
  ctx.fillStyle = 'rgba(240,234,210,0.25)';
  ctx.fillRect(x - 11, top + 6, 2, 28);
  const metal = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
  metal.addColorStop(0, '#574a52');
  metal.addColorStop(0.5, '#3f3540');
  metal.addColorStop(1, '#16111a');
  ctx.fillStyle = metal;
  ctx.fillRect(x - 16, top - 4, 32, 8);
  ctx.fillRect(x - 17, floor - 7, 34, 7);
  ctx.fillStyle = '#7a6a68';
  ctx.fillRect(x - 16, top - 4, 32, 1);
  ctx.fillRect(x - 17, floor - 7, 34, 1);
  for (const i of [-12, -4, 4, 12]) {
    ctx.fillStyle = '#16111a';
    ctx.fillRect(x + i, top - 1, 2, 2);
  }
}

/** A passage: an arch of ribs around a black gullet. Sealed ones are sewn shut with living flesh. */
export function drawDoor(ctx: Ctx, x: number, floor: number, big: boolean, sealed: boolean, frame: number): void {
  const w = big ? 15 : 11;
  const h = big ? 42 : 32;
  const top = floor - h;
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(x - w - 3, floor);
  ctx.lineTo(x - w - 3, top + w);
  ctx.quadraticCurveTo(x, top - w - 2, x + w + 3, top + w);
  ctx.lineTo(x + w + 3, floor);
  ctx.fill();
  const gullet = ctx.createLinearGradient(0, top, 0, floor);
  gullet.addColorStop(0, sealed ? '#4f1622' : '#050406');
  gullet.addColorStop(1, sealed ? '#7c2433' : '#16111a');
  ctx.fillStyle = gullet;
  ctx.beginPath();
  ctx.moveTo(x - w + 2, floor);
  ctx.lineTo(x - w + 2, top + w);
  ctx.quadraticCurveTo(x, top - w + 6, x + w - 2, top + w);
  ctx.lineTo(x + w - 2, floor);
  ctx.fill();
  // Ribs bent into an arch.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = floor - 4 - i * (h / 3.2);
      ctx.strokeStyle = i % 2 ? BONE.m : BONE.l;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + side * (w + 4), y);
      ctx.quadraticCurveTo(x + side * (w + 1), y - h / 5, x + side * (w - 3 - i * 2), y - h / 3.4);
      ctx.stroke();
    }
  }
  if (big) {
    for (let i = -2; i <= 2; i++) poly(ctx, BONE.l, [x + i * 5 - 2, top + 3 + Math.abs(i) * 2.5, x + i * 5 + 2, top + 3 + Math.abs(i) * 2.5, x + i * 5, top + 10 + Math.abs(i) * 2.5]);
  }
  if (sealed) {
    const pulse = Math.sin(frame / 34) * 0.8;
    for (let i = 0; i < 4; i++) {
      const y = top + w + 2 + i * ((h - w) / 4.4);
      line(ctx, '#2a0d14', 1.2, [x - w + 3, y, x - 2, y + 2 + pulse, x + w - 3, y]);
      line(ctx, BONE.m, 1, [x - 3, y - 2, x + 3, y + 5]);
    }
  } else {
    // A breath of cold air comes down the gullet.
    for (let i = 0; i < 3; i++) {
      const k = ((frame * 0.4 + i * 13) % 30) / 30;
      ctx.fillStyle = `rgba(210,199,168,${0.5 * (1 - k)})`;
      ctx.fillRect(Math.round(x - 5 + i * 5 + Math.sin(frame / 20 + i) * 2), Math.round(top + 8 + k * (h - 12)), 1, 2);
    }
  }
}

/** Bile fire: green tongues with a pale core. `seed` keeps neighbouring fires out of step. */
export function drawFlames(ctx: Ctx, x: number, base: number, w: number, height: number, frame: number, seed: number): void {
  for (let i = 0; i < w; i += 2) {
    const n = Math.sin(frame / 5 + i * 1.3 + seed) * 0.5 + Math.sin(frame / 3 + i * 0.7 + seed * 2) * 0.5;
    const edge = 1 - Math.abs(i / Math.max(1, w - 2) - 0.5) * 1.2;
    const h = Math.max(1, Math.round(height * edge * (0.65 + 0.35 * n)));
    ctx.fillStyle = '#4f6b2a';
    ctx.fillRect(Math.round(x + i), Math.round(base - h), 2, h);
    ctx.fillStyle = '#86a043';
    ctx.fillRect(Math.round(x + i), Math.round(base - h * 0.7), 2, Math.round(h * 0.7));
    if (h > 3 && (i >> 1) % 2 === 0) {
      ctx.fillStyle = '#f0ead2';
      ctx.fillRect(Math.round(x + i), Math.round(base - h * 0.35), 1, Math.max(1, Math.round(h * 0.35)));
    }
  }
}

export interface BossView {
  core: Enemy;
  limbs: Enemy[];
  /** Current attack, and where it is in its startup / active / recovery. */
  action: string | null;
  phase: 'startup' | 'active' | 'recovery' | null;
  k: number;
}

/**
 * The Trieuse: a heap of sorted flesh that kept the best pieces for itself. Its three limbs are
 * drawn where the simulation puts them; a severed one leaves a raw stump.
 */
export function drawBoss(ctx: Ctx, v: BossView, frame: number, pass: Pass): void {
  const e = v.core;
  const f = e.facing;
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  const base = e.y + e.h;
  const gold = pass === 'gold';
  const limb = (type: string): Enemy | undefined => v.limbs.find((l) => l.type === type);
  const at = (l: Enemy): [number, number] => [l.x + l.w / 2, l.y + l.h / 2];
  const during = (action: string): 'startup' | 'active' | 'recovery' | null => (v.action === action ? v.phase : null);
  const breathe = Math.sin(frame / 30) * 0.8;
  const shoulder: [number, number] = [cx + f * 8, base - 40 + breathe];
  const head: [number, number] = [cx + f * 9, base - 49 + breathe];

  const mace = limb('trieuse_mace');
  const eyes = limb('trieuse_eyes');
  const maw = limb('trieuse_maw');

  // Where the club is: hanging, raised for the slam, or driven into the floor.
  const slam = during('boss_slam');
  let club: [number, number] | null = null;
  if (mace) {
    const [mx, my] = at(mace);
    club = slam === 'startup' ? [mx - f * 14 + f * v.k * 6, my - 34] : slam === 'active' ? [mx + f * 22, base - 8] : slam === 'recovery' ? [mx + f * (22 - v.k * 20), base - 8 - v.k * 4] : [mx + f * 2, my + 6];
  }
  const gaze = during('boss_gaze');
  const bite = during('boss_bite');

  if (gold) {
    if (mace?.golden && club) {
      for (let i = 0; i < 3; i++) oval(ctx, i % 2 ? GOLDS.l : GOLDS.m, club[0] + f * (i * 2 - 2), club[1] - 3 + i * 3, 5 - i, 2);
      line(ctx, GOLDS.d, 1.2, [shoulder[0] + f * 6, shoulder[1], (shoulder[0] + club[0]) / 2 + f * 6, (shoulder[1] + club[1]) / 2 - 3, club[0], club[1]]);
    }
    if (eyes?.golden) {
      const [ex, ey] = at(eyes);
      for (const [dx, dy, r] of [[0, 0, 3.4], [-5, 2, 2.2], [5, 1, 2.4], [-2, -4, 1.8], [3, -4, 1.6]] as const) eyeball(ctx, GOLDS, ex + dx, ey + dy, r, f, 0, false, true);
    }
    if (maw?.golden) {
      const [mx, my] = at(maw);
      for (let i = 0; i < 4; i++) for (const side of [-1, 1]) poly(ctx, GOLDS.l, [mx + side * 5, my - 6 + i * 4, mx + side * 5, my - 3 + i * 4, mx + side * 1.5, my - 4.5 + i * 4]);
    }
    return;
  }

  // Legs: four stumps that do not bend.
  const walk = Math.abs(e.vx) > 3 && e.grounded ? frame / 7 : 0;
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const lift = Math.max(0, Math.sin(walk + i * 2)) * 2;
    line(ctx, INK, 8, [cx + i * 9, base - 14, cx + i * 10, base - 1 - lift]);
    line(ctx, '#4f1622', 5.4, [cx + i * 9, base - 14, cx + i * 10, base - 1 - lift]);
  }
  // The heap of the body, and the hump of the shoulders.
  const heap = (x: number, y: number, rx: number, ry: number, hi: string, lo: string): void => {
    oval(ctx, INK, x, y, rx + 1.5, ry + 1.5);
    const g = ctx.createRadialGradient(x - f * rx * 0.3, y - ry * 0.4, 2, x, y, Math.max(rx, ry) + 2);
    g.addColorStop(0, hi);
    g.addColorStop(0.6, lo);
    g.addColorStop(1, '#2a0d14');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  heap(cx - f * 2, base - 25 + breathe * 0.5, 20, 19, '#a84050', '#7c2433');
  heap(cx - f * 6, base - 41 + breathe, 15, 12, '#7c2433', '#4f1622');
  // Patches of other bodies, sewn in.
  oval(ctx, ROT.m, cx - f * 10, base - 22, 6, 5);
  oval(ctx, ROT.l, cx - f * 11, base - 23, 3, 2.4);
  oval(ctx, BONE.d, cx + f * 3, base - 14, 5, 3);
  for (let i = 0; i < 5; i++) line(ctx, BONE.m, 0.8, [cx - f * 16 + f * i * 3, base - 28 - (i % 2) * 2, cx - f * 15 + f * i * 3, base - 16 + (i % 2) * 2]);
  for (let i = 0; i < 4; i++) line(ctx, BONE.l, 1, [cx - 9 + i * 6, base - 9, cx - 10 + i * 6 + Math.sin(frame / 20 + i), base - 2]);
  // A small head sunk between the shoulders: it only looks at what it sorts.
  oval(ctx, INK, head[0], head[1], 6.2, 5.6);
  oval(ctx, '#7c2433', head[0], head[1], 5, 4.4);
  oval(ctx, '#2a0d14', head[0] + f * 2, head[1], 1.6, 1.2);
  line(ctx, BONE.l, 1, [head[0] + f * 1, head[1] + 2.6, head[0] + f * 4.5, head[1] + 2.8]);
  // Two thin hands that never stop sorting.
  for (const i of [0, 1]) {
    const hx = cx + f * (15 + i * 3 + Math.sin(frame / 9 + i * 2) * 2);
    const hy = base - 26 + i * 5 + Math.cos(frame / 9 + i * 2) * 2;
    line(ctx, INK, 3, [cx + f * 8, base - 32 + i * 4, hx, hy]);
    line(ctx, '#a84050', 1.6, [cx + f * 8, base - 32 + i * 4, hx, hy]);
    disc(ctx, BONE.l, hx + f, hy, 1.2);
  }
  const stump = (x: number, y: number): void => {
    disc(ctx, INK, x, y, 4.4);
    disc(ctx, '#4f1622', x, y, 3.4);
    disc(ctx, BONE.l, x, y, 1.3);
    if ((frame >> 3) % 3 === 0) px1(ctx, '#a84050', x, y + 4 + ((frame >> 2) % 4));
  };

  // The ventral maw.
  if (maw) {
    const [mx, my] = at(maw);
    const open = bite === 'startup' ? 2 + v.k * 5 : bite === 'active' ? 1 : 3.5 + Math.sin(frame / 15) * 1;
    const jut = bite === 'active' ? f * 6 : 0;
    oval(ctx, INK, mx + jut, my, 4 + open, 9);
    oval(ctx, '#2a0d14', mx + jut, my, 2.6 + open, 7.6);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const tx = mx + jut + side * (2.6 + open);
        poly(ctx, BONE.l, [tx, my - 6.5 + i * 4, tx, my - 3.5 + i * 4, tx - side * 3, my - 5 + i * 4]);
      }
    }
  } else stump(cx + f * 14, cy + 12);

  // The cluster of eyes, on its stalk above the head.
  if (eyes) {
    const [ex, ey] = at(eyes);
    line(ctx, INK, 4.4, [head[0] - f * 2, head[1] - 3, ex - f * 3, ey + 8, ex, ey + 2]);
    line(ctx, '#7c2433', 2.6, [head[0] - f * 2, head[1] - 3, ex - f * 3, ey + 8, ex, ey + 2]);
    const flare = gaze === 'startup' && (frame >> 2) % 2 === 0;
    const down = gaze ? 0.9 : 0.2;
    for (const [dx, dy, r] of [[0, 0, 3.4], [-5, 2, 2.2], [5, 1, 2.4], [-2, -4, 1.8], [3, -4, 1.6]] as const) {
      if (flare) {
        disc(ctx, INK, ex + dx, ey + dy, r + 1);
        disc(ctx, '#f0ead2', ex + dx, ey + dy, r);
      } else eyeball(ctx, BONE, ex + dx, ey + dy, r, f, down, false, false);
    }
  } else stump(head[0] - f * 2, head[1] - 6);

  // The mace arm, drawn last: it is what comes at the player.
  if (mace && club) {
    const ex = (shoulder[0] + club[0]) / 2 + f * 6;
    const ey = (shoulder[1] + club[1]) / 2 - (slam === 'startup' ? 6 : 2);
    line(ctx, INK, 9, [shoulder[0], shoulder[1], ex, ey, club[0], club[1]]);
    line(ctx, '#7c2433', 6, [shoulder[0], shoulder[1], ex, ey]);
    line(ctx, '#a84050', 6.6, [ex, ey, club[0], club[1]]);
    oval(ctx, INK, club[0], club[1], 9.5, 9);
    oval(ctx, '#7c2433', club[0], club[1], 8, 7.6);
    for (const a of [-1, -0.3, 0.4, 1.1]) {
      const ca = Math.cos(a) * f;
      const sa = Math.sin(a);
      poly(ctx, BONE.l, [club[0] + ca * 6 - sa * 1.6, club[1] + sa * 6 + ca * 1.6 * f, club[0] + ca * 6 + sa * 1.6, club[1] + sa * 6 - ca * 1.6 * f, club[0] + ca * 13, club[1] + sa * 13]);
    }
    for (let i = 0; i < 3; i++) {
      oval(ctx, INK, club[0] + f * (i * 2.4 - 1.5), club[1] - 3.4 + i * 3.6, 6 - i * 0.6, 2.8, f * 0.3);
      oval(ctx, i === 1 ? CHITIN.d : CHITIN.m, club[0] + f * (i * 2.4 - 1.5), club[1] - 3.4 + i * 3.6, 5.2 - i * 0.6, 2, f * 0.3);
    }
  } else if (!mace) stump(shoulder[0] + f * 8, shoulder[1] + 2);
}

function px1(ctx: Ctx, color: string, x: number, y: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}
