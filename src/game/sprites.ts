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
  /** Centre of the body ball. */
  x: number;
  y: number;
  facing: 1 | -1;
  body: Body;
  walk: boolean;
  grounded: boolean;
  frame: number;
  stride: number;
  roll: number;
  sx: number;
  sy: number;
  hurt: boolean;
  attack: { button: Button; phase: 'startup' | 'active' | 'recovery'; k: number } | null;
}

function swing(p: GlobPose, button: Button): { phase: 'startup' | 'active' | 'recovery' | 'none'; k: number } {
  return p.attack && p.attack.button === button ? p.attack : { phase: 'none', k: 0 };
}

type GraftPainter = (ctx: Ctx, s: Shades, p: GlobPose, gold: boolean, dead: boolean, big: number) => void;

/**
 * One painter per cell of the element x slot table. Placeholder art written in code: each graft
 * is drawn large, at the anchor of its slot, so the body reads differently with every graft.
 */
const PAINTERS: Record<string, GraftPainter> = {
  'legs:legs': (ctx, s, p, _g, dead, big) => {
    const { x, y, facing: f } = p;
    const ground = y + GLOB_R + 10;
    for (const i of [0, 1]) {
      const hx = x + (i ? 3 : -3);
      const ph = p.stride + i * Math.PI;
      const moving = p.grounded ? 1 : 0;
      const fx = hx + Math.sin(ph) * 4 * moving * f + (p.grounded ? 0 : (i ? 3 : -2));
      const fy = p.grounded ? ground - Math.max(0, Math.cos(ph)) * 3 * moving : ground - 4 + i * 2;
      const kx = (hx + fx) / 2 - f * (dead ? 0.5 : 2.5);
      const ky = (y + 5 + fy) / 2;
      line(ctx, INK, 4 * big, [hx, y + 4, kx, ky, fx, fy]);
      line(ctx, s.m, 2.4 * big, [hx, y + 4, kx, ky]);
      line(ctx, s.l, 1.6 * big, [kx, ky, fx, fy]);
      line(ctx, s.l, 1.6, [fx, fy, fx + f * 3, fy]);
    }
  },
  'legs:head': (ctx, s, p, _g, dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'special');
    const lift = sw.phase === 'startup' ? -3 : sw.phase === 'active' ? 4 : 0;
    for (const i of [-1, 1]) {
      const w = Math.sin(p.frame / 16 + i) * 1.2;
      const bx = x + i * 3;
      const kx = bx + i * (5 + w) * big;
      const ky = y - GLOB_R - (dead ? 2 : 8) * big + lift;
      const tx = kx + i * 4 + f * (sw.phase === 'active' ? 5 : 0);
      const ty = ky + (dead ? 8 : 6);
      line(ctx, INK, 3.6, [bx, y - 6, kx, ky, tx, ty]);
      line(ctx, s.m, 2, [bx, y - 6, kx, ky]);
      line(ctx, s.l, 1.4, [kx, ky, tx, ty]);
    }
  },
  'legs:arms': (ctx, s, p, _g, dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'attack');
    const reach = sw.phase === 'active' ? 19 : sw.phase === 'startup' ? 7 : 12;
    const sx0 = x + f * 5;
    const ex = x + f * reach * 0.55 * big;
    const ey = sw.phase === 'active' ? y + 2 : y - 4 + (dead ? 5 : 0);
    const tx = x + f * reach * big;
    const ty = sw.phase === 'active' ? y + 3 : y + 5;
    line(ctx, INK, 4.4, [sx0, y + 1, ex, ey, tx, ty]);
    line(ctx, s.m, 2.6, [sx0, y + 1, ex, ey]);
    line(ctx, s.l, 2, [ex, ey, tx, ty]);
    line(ctx, s.l, 1.4, [tx, ty, tx + f * 3, ty - 2, tx, ty, tx + f * 3, ty + 2]);
  },
  'legs:back': (ctx, s, p, _g, dead, big) => {
    const { x, y, facing: f } = p;
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(p.frame / 12 + i * 2) * 1.5;
      const bx = x - f * 5;
      const by = y - 4 + i * 3;
      const kx = x - f * (11 + i * 2) * big;
      const ky = y - (dead ? 2 : 9 - i * 4) + w;
      const tx = x - f * (15 + i) * big;
      const ty = y + (dead ? 8 : 2 + i * 3) + w;
      line(ctx, INK, 3.2, [bx, by, kx, ky, tx, ty]);
      line(ctx, s.m, 1.8, [bx, by, kx, ky]);
      line(ctx, s.l, 1.2, [kx, ky, tx, ty]);
    }
  },
  'maw:head': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'special');
    const open = sw.phase === 'startup' ? 1 : sw.phase === 'active' ? 0.1 : 0.35 + Math.sin(p.frame / 20) * 0.12;
    const reach = (9 + (sw.phase === 'active' ? 6 : 0)) * big;
    const tip = x + f * (GLOB_R - 2 + reach);
    const up = y - 2 - open * 7;
    const low = y + 2 + open * 5;
    // Snout: upper and lower jaws around a dark throat.
    poly(ctx, INK, [x - f * 1, y - 7, tip + f, up - 1, tip + f, low + 2, x - f * 1, y + 7]);
    poly(ctx, gold ? s.d : dead ? ROT.m : '#7c2433', [x, y - 6, tip, up, tip - f * 3, up + 3, x + f * 2, y - 1]);
    poly(ctx, gold ? s.d : dead ? ROT.m : '#4f1622', [x, y + 6, tip - f, low, tip - f * 4, low - 2, x + f * 2, y + 2]);
    poly(ctx, dead ? ROT.d : gold ? INK : '#2a0d14', [x + f * 3, y - 1, tip - f * 3, up + 3, tip - f * 4, low - 2, x + f * 3, y + 2]);
    for (let i = 0; i < 4; i++) {
      const tx = x + f * (5 + i * (reach / 4));
      const k = i / 4;
      poly(ctx, s.l, [tx, up + 2 + (1 - k) * 2, tx + f * 2, up + 2 + (1 - k) * 2, tx + f, up + 5 + (1 - k) * 2]);
      poly(ctx, s.l, [tx, low - 1 - (1 - k), tx + f * 2, low - 1 - (1 - k), tx + f, low - 4 - (1 - k)]);
    }
  },
  'maw:arms': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'attack');
    const reach = (sw.phase === 'active' ? 22 : sw.phase === 'startup' ? 7 : 11) * big;
    for (const i of [-1, 1]) {
      const w = Math.sin(p.frame / 10 + i) * (dead ? 0.3 : 1.5);
      const hx = x + f * reach;
      const hy = y + i * 4 + w + (dead ? 4 : 0);
      line(ctx, INK, 4, [x + f * 5, y + i * 2, x + f * reach * 0.5, y + i * 6 + w, hx, hy]);
      line(ctx, gold ? s.m : dead ? ROT.m : '#7c2433', 2.2, [x + f * 5, y + i * 2, x + f * reach * 0.5, y + i * 6 + w, hx, hy]);
      const gape = sw.phase === 'active' ? 0.5 : 2.5;
      poly(ctx, INK, [hx - f, hy - gape - 2, hx + f * 6, hy - gape, hx + f * 6, hy + gape, hx - f, hy + gape + 2]);
      line(ctx, s.l, 1.3, [hx, hy - gape - 0.5, hx + f * 5, hy - gape]);
      line(ctx, s.l, 1.3, [hx, hy + gape + 0.5, hx + f * 5, hy + gape]);
    }
  },
  'maw:legs': (ctx, s, p, gold, dead, big) => {
    const { x, y } = p;
    const gape = 1 + Math.abs(Math.sin(p.frame / 9)) * (dead ? 0.5 : 2);
    poly(ctx, INK, [x - 8, y + 4, x + 8, y + 4, x + 6, y + 10 + gape, x - 6, y + 10 + gape]);
    poly(ctx, gold ? s.d : dead ? ROT.m : '#4f1622', [x - 7, y + 4, x + 7, y + 4, x + 5, y + 8, x - 5, y + 8]);
    for (let i = -3; i <= 3; i++) {
      const h = (i % 2 === 0 ? 5 : 3) * big;
      poly(ctx, s.l, [x + i * 2 - 1, y + 7, x + i * 2 + 1, y + 7, x + i * 2, y + 7 + h]);
    }
  },
  'maw:back': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const gape = 2 + Math.abs(Math.sin(p.frame / 13)) * (dead ? 0.5 : 3);
    const bx = x - f * 4;
    poly(ctx, INK, [bx, y - 8, bx - f * (5 + gape), y - 5, bx - f * (5 + gape), y + 5, bx, y + 8]);
    poly(ctx, gold ? s.d : dead ? ROT.m : '#4f1622', [bx, y - 6, bx - f * 4, y - 4, bx - f * 4, y + 4, bx, y + 6]);
    for (let i = -2; i <= 2; i++) {
      const len = (i % 2 === 0 ? 6 : 4) * big;
      poly(ctx, s.l, [bx - f * 3, y + i * 2.6 - 1, bx - f * 3, y + i * 2.6 + 1, bx - f * (3 + len), y + i * 2.6]);
    }
  },
  'eyes:head': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const blink = !dead && p.frame % 170 < 6;
    line(ctx, INK, 3.5, [x + f * 2, y - 6, x + f * 3, y - 11 * big]);
    line(ctx, gold ? s.m : '#7c2433', 2, [x + f * 2, y - 6, x + f * 3, y - 11 * big]);
    if (blink) {
      line(ctx, INK, 1.5, [x + f * 0, y - 12 * big, x + f * 7, y - 12 * big]);
    } else {
      eyeball(ctx, s, x + f * 3, y - 12 * big, 4 * big, f, 0.1, dead, gold);
      eyeball(ctx, s, x - f * 4, y - 8, 2.4, f, -0.2, dead, gold);
      eyeball(ctx, s, x + f * 7, y - 5, 1.8, f, 0.3, dead, gold);
    }
  },
  'eyes:arms': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'attack');
    const w = Math.sin(p.frame / 14) * (dead ? 0.3 : 1.5);
    const reach = (sw.phase === 'startup' ? 8 : sw.phase === 'active' ? 16 : 13) * big;
    const ex = x + f * reach;
    const ey = y - 6 + w + (dead ? 8 : 0);
    line(ctx, INK, 4, [x + f * 5, y + 1, x + f * reach * 0.6, y + 3, ex, ey]);
    line(ctx, gold ? s.m : dead ? ROT.m : '#a84050', 2, [x + f * 5, y + 1, x + f * reach * 0.6, y + 3, ex, ey]);
    eyeball(ctx, s, ex + f, ey, (sw.phase === 'active' ? 5 : 4) * big, f, 0, dead, gold);
  },
  'eyes:legs': (ctx, s, p, gold, dead, big) => {
    const { x, y } = p;
    for (const i of [-1, 0, 1]) {
      const r = (i === 0 ? 3.2 : 2.4) * big;
      line(ctx, INK, 3, [x + i * 4, y + 5, x + i * 5, y + 9]);
      eyeball(ctx, s, x + i * 5, y + 9 + (i === 0 ? 1 : 0), r, i * 0.4, 0.9, dead, gold);
    }
  },
  'eyes:back': (ctx, s, p, gold, dead, big) => {
    const { x, y, facing: f } = p;
    const r = 5 * big;
    disc(ctx, INK, x - f * 8, y - 2, r + 2);
    disc(ctx, gold ? s.d : dead ? ROT.m : '#7c2433', x - f * 7, y - 2, r + 1);
    eyeball(ctx, s, x - f * 9, y - 2, r, -f, Math.sin(p.frame / 25) * 0.5, dead, gold);
  },
  'carapace:head': (ctx, s, p, _g, _dead, big) => {
    const { x, y, facing: f } = p;
    const r = GLOB_R + 2;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(x, y - 1, r + 1, r + 1, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = s.m;
    ctx.beginPath();
    ctx.ellipse(x, y - 1, r, r, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = s.d;
    ctx.beginPath();
    ctx.ellipse(x - f * 2, y - 1, r - 2, r - 3, 0, Math.PI, 0);
    ctx.fill();
    line(ctx, s.l, 1, [x - r + 1, y - 2, x + r - 1, y - 2]);
    line(ctx, s.l, 1, [x + f * 3, y - r, x + f * 6, y - 3]);
    // Crest.
    for (let i = -1; i <= 1; i++) {
      const h = (i === 0 ? 7 : 4) * big;
      poly(ctx, INK, [x + i * 4 - 3, y - r + 2, x + i * 4 + 3, y - r + 2, x + i * 4 - f, y - r - h - 1]);
      poly(ctx, s.l, [x + i * 4 - 2, y - r + 2, x + i * 4 + 2, y - r + 2, x + i * 4 - f, y - r - h]);
    }
    poly(ctx, INK, [x + f * 4, y - 1, x + f * (r + 1), y - 1, x + f * (r - 1), y + 3]);
  },
  'carapace:arms': (ctx, s, p, _g, _dead, big) => {
    const { x, y, facing: f } = p;
    const sw = swing(p, 'attack');
    let mx = x + f * 12;
    let my = y + 2;
    if (sw.phase === 'startup') {
      mx = x - f * 2 + f * sw.k * 2;
      my = y - 15;
    } else if (sw.phase === 'active') {
      mx = x + f * 15;
      my = y + 2;
    } else if (sw.phase === 'recovery') {
      mx = x + f * 14;
      my = y + 5;
    }
    line(ctx, INK, 5, [x + f * 4, y + 1, mx, my]);
    line(ctx, s.d, 3, [x + f * 4, y + 1, mx, my]);
    const r = 6 * big;
    poly(ctx, INK, [mx - r - 1, my - r, mx + r + 1, my - r - 1, mx + r + 2, my + r, mx - r, my + r + 1]);
    poly(ctx, s.m, [mx - r, my - r + 1, mx + r, my - r, mx + r + 1, my + r - 1, mx - r + 1, my + r]);
    poly(ctx, s.d, [mx - r + 2, my, mx + r, my - 1, mx + r + 1, my + r - 1, mx - r + 1, my + r]);
    line(ctx, s.l, 1, [mx - r + 1, my - r + 2, mx + r - 1, my - r + 1]);
    for (const i of [-1, 1]) poly(ctx, s.l, [mx + f * r, my + i * 3 - 1, mx + f * r, my + i * 3 + 2, mx + f * (r + 4), my + i * 3]);
  },
  'carapace:legs': (ctx, s, p, _g, _dead, big) => {
    const { x, y } = p;
    for (const i of [-1, 1]) {
      const hx = x + i * 5;
      poly(ctx, INK, [hx - 5, y + 2, hx + 5, y + 2, hx + 5 * big, y + 10, hx - 5 * big, y + 10]);
      poly(ctx, s.m, [hx - 4, y + 3, hx + 4, y + 3, hx + 4 * big, y + 9, hx - 4 * big, y + 9]);
      poly(ctx, s.d, [hx - 4 * big, y + 7, hx + 4 * big, y + 7, hx + 4 * big, y + 9, hx - 4 * big, y + 9]);
      line(ctx, s.l, 1, [hx - 3, y + 4, hx + 3, y + 4]);
    }
  },
  'carapace:back': (ctx, s, p, _g, _dead, big) => {
    const { x, y, facing: f } = p;
    for (let i = 0; i < 3; i++) {
      const cx = x - f * (3 + i);
      const cy = y - 5 + i * 5;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i % 2 ? s.d : s.m;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      line(ctx, s.l, 1, [cx - 4, cy - 3, cx + 3, cy - 3]);
      const len = 6 * big;
      poly(ctx, INK, [cx - f * 5, cy - 3, cx - f * 5, cy + 3, cx - f * (7 + len), cy - 1]);
      poly(ctx, s.l, [cx - f * 6, cy - 1.5, cx - f * 6, cy + 1.5, cx - f * (6 + len), cy - 1]);
    }
  },
};

const BASE_SHADES: Record<string, Shades> = { legs: BONE, maw: GUM, eyes: BONE, carapace: CHITIN };
const BEHIND: Slot[] = ['back', 'legs'];
const FRONT: Slot[] = ['head', 'arms'];

function drawGraft(ctx: Ctx, g: Graft, slot: Slot, p: GlobPose, pass: Pass): void {
  const painter = PAINTERS[`${g.element}:${slot}`];
  if (!painter) return;
  if (pass === 'gold' && !g.golden) return;
  const dead = g.outcome === 'necrosed' || g.outcome === 'rejected';
  const big = g.outcome === 'thriving' ? 1.3 : dead ? 0.85 : 1;
  const base = BASE_SHADES[g.element] ?? BONE;
  const shades = pass === 'gold' ? GOLDS : dead ? ROT : base;
  painter(ctx, shades, p, pass === 'gold', dead && pass !== 'gold', big);
}

const LUMP_AT: Record<Slot, [number, number]> = { head: [0, -7], arms: [6, 3], legs: [-2, 7], back: [-7, -3] };

export interface GlobOptions {
  pass: Pass;
  /** Draw only this slot's graft, without the body (used by the vat animation). */
  only?: Slot;
}

/** The protagonist: a ball of flesh and whatever it has grafted onto itself. */
export function drawGlob(ctx: Ctx, p: GlobPose, opt: GlobOptions): void {
  const { x, y, facing: f } = p;
  if (opt.only) {
    const g = p.body[opt.only];
    if (g) drawGraft(ctx, g, opt.only, p, opt.pass);
    return;
  }
  for (const slot of BEHIND) {
    const g = p.body[slot];
    if (g) drawGraft(ctx, g, slot, p, opt.pass);
  }

  if (opt.pass === 'flesh') {
    const rx = GLOB_R * p.sx;
    const ry = GLOB_R * p.sy;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(x, y, rx + 1.2, ry + 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    if (p.hurt) {
      ctx.fillStyle = '#f0ead2';
    } else {
      const g = ctx.createRadialGradient(x - f * 2, y - 3, 1, x, y, GLOB_R + 2);
      g.addColorStop(0, '#cf6f72');
      g.addColorStop(0.45, '#a84050');
      g.addColorStop(0.8, '#7c2433');
      g.addColorStop(1, '#4f1622');
      ctx.fillStyle = g;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!p.hurt) {
      // Scars turn with the ball so that rolling reads.
      for (let i = 0; i < 3; i++) {
        const a = p.roll + i * 2.3;
        const d = 3 + i * 1.2;
        disc(ctx, i === 0 ? '#2a0d14' : '#4f1622', x + Math.cos(a) * d * p.sx, y + Math.sin(a) * d * p.sy, i === 0 ? 1.6 : 1);
      }
      line(ctx, '#4f1622', 0.8, [x - 5, y + 3, x - 1, y + 5, x + 4, y + 4]);
      disc(ctx, '#f0ead2', x - f * 3, y - 4, 1);
    }
    // Unwanted tissue grown by degenerate grafts.
    for (const slot of [...BEHIND, ...FRONT]) {
      const g = p.body[slot];
      if (!g?.mutation) continue;
      const [ox, oy] = LUMP_AT[slot];
      for (let i = 0; i < 3; i++) {
        const lx = x + f * ox + (hash(i * 7 + ox) - 0.5) * 8;
        const ly = y + oy + (hash(i * 3 + oy) - 0.5) * 7;
        const r = 2 + hash(i + ox * oy) * 1.8 + Math.sin(p.frame / 18 + i) * 0.4;
        disc(ctx, INK, lx, ly, r + 1);
        disc(ctx, i % 2 ? '#cf6f72' : '#a84050', lx, ly, r);
        disc(ctx, '#f0ead2', lx - 0.7, ly - 0.7, 0.6);
      }
    }
  }

  for (const slot of FRONT) {
    const g = p.body[slot];
    if (g) drawGraft(ctx, g, slot, p, opt.pass);
  }
}

/** A stand-alone organ, for menus and loot. */
export function drawOrgan(ctx: Ctx, element: string, golden: boolean, x: number, y: number, frame: number): void {
  const s = golden ? GOLDS : (BASE_SHADES[element] ?? BONE);
  disc(ctx, INK, x, y, 6);
  disc(ctx, golden ? s.d : '#4f1622', x, y, 5);
  if (element === 'eyes') eyeball(ctx, s, x, y, 3.5, Math.sin(frame / 20), 0, false, golden);
  else if (element === 'maw') for (let i = -2; i <= 2; i++) poly(ctx, s.l, [x + i * 2 - 1, y - 2, x + i * 2 + 1, y - 2, x + i * 2, y + 3]);
  else if (element === 'legs') line(ctx, s.l, 2, [x - 3, y - 3, x + 1, y, x - 2, y + 4]);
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
