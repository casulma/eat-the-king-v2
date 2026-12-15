import { hash } from './backdrop';
import { GOLD } from './palette';
import { drawGlob } from './sprites';
import type { GlobPose, Pass } from './sprites';

type Ctx = CanvasRenderingContext2D;

/** Opening cutscene: one tall shaft, a camera that travels along it, three captions. */
export const INTRO_END = 900;
export const INTRO_CAPTIONS: { from: number; to: number; text: string }[] = [
  { from: 40, to: 180, text: 'Vous croupissez ici depuis des siècles.' },
  { from: 195, to: 335, text: 'Vous êtes conscient, mais vous ne pouvez rien faire.' },
  { from: 440, to: 620, text: 'Là-haut, le Roi, touché par la grâce dorée, mange et jette ses restes.' },
  { from: 720, to: 880, text: "Mais un jour, une opportunité s'offre à vous." },
];

const W = 320;
const H = 180;
const SHAFT_H = 560;
const FLOOR = 522;
const HALL = 150;
const WELL_L = 96;
const WELL_R = 224;
const TOSS = 640;
const LAND = 790;

const smooth = (k: number): number => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

function carcassAt(t: number): { x: number; y: number; rot: number } | null {
  if (t < TOSS) return null;
  const k = Math.min(1, (t - TOSS) / (LAND - TOSS));
  return { x: 170 + 10 * Math.min(1, k * 2), y: 100 + k * k * (FLOOR - 106), rot: k < 1 ? k * 9 : 0.4 };
}

function cameraY(t: number): number {
  const bottom = SHAFT_H - H;
  if (t < 340) return bottom;
  if (t < 440) return bottom * (1 - smooth((t - 340) / 100));
  const c = carcassAt(t);
  if (!c) return 0;
  return Math.min(bottom, Math.max(0, c.y - 84));
}

function ballPose(t: number): GlobPose {
  const landed = t >= LAND;
  return {
    x: 150 + (landed ? Math.min(3, (t - LAND) / 12) : 0),
    ground: FLOOR,
    facing: 1,
    body: { skull: null, jaw: null, arms: null, torso: null, legs: null, back: null },
    standing: false,
    ball: true,
    grounded: true,
    frame: t,
    stride: 0,
    roll: Math.sin(t / 50) * 0.25 + (landed ? (t - LAND) / 30 : 0),
    sx: 1 + Math.sin(t / 34) * 0.03,
    sy: 1 - Math.sin(t / 34) * 0.03,
    hurt: false,
    attack: null,
    scale: 1,
  };
}

/** Chewing, then the head dips over the well and lets the scraps go. */
function kingPose(t: number): { chew: number; dip: number } {
  const tossing = t >= TOSS - 50 && t < TOSS + 40;
  return { chew: tossing ? 3 : Math.max(0, Math.sin(t / 11)) * 3, dip: tossing ? smooth((t - (TOSS - 50)) / 50) * (1 - smooth((t - TOSS) / 40)) : 0 };
}

/** The King's neck: a curve from the shoulders, up out of the frame, down to the head over the well. */
function neckAt(u: number, t: number, dip: number): [number, number] {
  const hx = 168 + Math.sin(t / 43) * 2;
  const hy = 74 + Math.sin(t / 31) * 2 + dip * 12;
  const a = (1 - u) ** 3;
  const b = 3 * (1 - u) ** 2 * u;
  const c = 3 * (1 - u) * u * u;
  const d = u ** 3;
  return [a * 246 + b * 226 + c * 150 + d * hx, a * 78 + b * -22 + c * -2 + d * hy];
}

/**
 * The King, touched by the golden grace: a black immensity too large for the hall, of which the
 * light only catches edges. `gold` draws what the grace has cracked open.
 */
function drawKing(ctx: Ctx, t: number, gold: boolean): void {
  const { chew, dip } = kingPose(t);
  const [hx, hy] = neckAt(1, t, dip);
  const BLACK = '#050406';
  const RIM = '#3f3540';
  const blob = (x: number, y: number, rx: number, ry: number): void => {
    ctx.fillStyle = RIM;
    ctx.beginPath();
    ctx.ellipse(x - 1.5, y - 1.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BLACK;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const stroke = (color: string, width: number, pts: number[]): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    ctx.stroke();
  };

  if (gold) {
    // Cracks of gold run under the black, from the shoulders to the skull.
    for (const side of [-1, 1]) {
      const pts: number[] = [];
      for (let i = 0; i <= 14; i++) {
        const u = 0.12 + (i / 14) * 0.8;
        const [x, y] = neckAt(u, t, dip);
        pts.push(x + side * 3 + (hash(i * 3.1 + side) - 0.5) * 6, y + (hash(i * 5.7 - side) - 0.5) * 6);
      }
      stroke(side > 0 ? GOLD.mid : GOLD.dark, 1, pts);
    }
    stroke(GOLD.mid, 1, [262, 84, 276, 102, 268, 118, 284, 132, 280, 150]);
    stroke(GOLD.dark, 1, [276, 102, 296, 98, 308, 112]);
    stroke(GOLD.dark, 1, [232, 96, 240, 116, 232, 134]);
    // A crown of thorns of light, and the two eyes that matter.
    for (let i = 0; i < 7; i++) {
      const a = -2.5 + i * 0.36;
      const len = 7 + (i % 2) * 6 + Math.sin(t / 13 + i * 1.7) * 2;
      stroke(i % 2 ? GOLD.light : GOLD.mid, 1.3, [hx + 4 + Math.cos(a) * 7, hy - 6 + Math.sin(a) * 7, hx + 4 + Math.cos(a) * (7 + len), hy - 6 + Math.sin(a) * (7 + len)]);
    }
    ctx.fillStyle = GOLD.light;
    ctx.fillRect(Math.round(hx - 5), Math.round(hy - 2), 3, 2);
    ctx.fillRect(Math.round(hx + 3), Math.round(hy - 4), 2, 2);
    return;
  }

  // Tatters of something like wings rise from the back and leave the frame.
  for (let i = 0; i < 4; i++) {
    const x0 = 262 + i * 16;
    const pts: number[] = [];
    for (let k = 0; k <= 6; k++) pts.push(x0 + Math.sin(t / 37 + i * 1.9 + k * 0.8) * (2 + k * 1.6) + (i - 1.5) * k * 2.5, 70 - k * 16);
    stroke(RIM, 9 - i, pts.map((v, n) => (n % 2 ? v : v - 1.5)));
    stroke(BLACK, 8 - i, pts);
  }
  // Legs, too many of them, planted on the hall floor and on the lip of the well.
  for (let i = 0; i < 6; i++) {
    const hip = 232 + i * 19;
    const foot = 220 + i * 21 + Math.sin(t / 50 + i) * 1.5;
    const knee = [hip - 14 + (i % 2) * 6, 96 - (i % 3) * 7];
    stroke(RIM, 5.5, [hip - 1, 118, knee[0]! - 1.5, knee[1]! - 1.5, foot - 1.5, HALL]);
    stroke(BLACK, 5, [hip, 120, knee[0]!, knee[1]!, foot, HALL]);
    stroke(BLACK, 2, [foot, HALL, foot - 5, HALL]);
  }
  // The body: it does not fit in the hall.
  blob(296, 112, 74, 52);
  blob(262, 84, 44, 34);
  // The neck, with its ridge of spines.
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const [x, y] = neckAt(u, t, dip);
    const [nx, ny] = neckAt(Math.min(1, u + 0.02), t, dip);
    const r = 19 - u * 11;
    if (i % 3 === 0 && i < 38) {
      const dx = nx - x;
      const dy = ny - y;
      const len = Math.hypot(dx, dy) || 1;
      const ox = (dy / len) * (r + 7 + (i % 2) * 4);
      const oy = (-dx / len) * (r + 7 + (i % 2) * 4);
      ctx.fillStyle = BLACK;
      ctx.beginPath();
      ctx.moveTo(x - (dx / len) * 4, y - (dy / len) * 4);
      ctx.lineTo(x + ox - 1.5, y + oy - 1.5);
      ctx.lineTo(x + (dx / len) * 4, y + (dy / len) * 4);
      ctx.fill();
    }
    ctx.fillStyle = RIM;
    ctx.beginPath();
    ctx.arc(x - 1.3, y - 1.3, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = BLACK;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Small pale eyes open along the neck, never all at once.
  for (let i = 0; i < 9; i++) {
    const [x, y] = neckAt(0.18 + i * 0.085, t, dip);
    if (Math.floor(t / 28 + i * 2.3) % 4 === 0) continue;
    ctx.fillStyle = '#a39684';
    ctx.fillRect(Math.round(x + (hash(i) - 0.5) * 10), Math.round(y + (hash(i + 4) - 0.5) * 8), 1, 1);
  }
  // The head: a long wedge of a skull hanging over the well, jaw working.
  const poly = (color: string, pts: number[]): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
    ctx.fill();
  };
  poly(RIM, [hx + 9, hy - 12, hx - 9, hy - 7, hx - 19, hy + 12, hx - 13, hy + 15, hx + 7, hy + 5]);
  poly(BLACK, [hx + 10, hy - 10, hx - 8, hy - 5, hx - 18, hy + 13, hx - 12, hy + 15, hx + 8, hy + 6]);
  poly(BLACK, [hx + 8, hy + 4, hx - 4, hy + 9 + chew, hx - 15, hy + 17 + chew * 1.6, hx - 9, hy + 19 + chew * 1.6, hx + 6, hy + 10]);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#a39684';
    ctx.fillRect(Math.round(hx - 14 + i * 3.4), Math.round(hy + 13 - i * 1.6), 1, 2);
  }
  for (const k of [0, 1, 2]) poly(BLACK, [hx + 6 + k * 3, hy - 9 + k * 2, hx + 26 + k * 5, hy - 22 + k * 9 + Math.sin(t / 29 + k) * 1.5, hx + 9 + k * 3, hy - 3 + k * 2]);
}

export function drawIntro(ctx: Ctx, t: number, pass: Pass): void {
  const cam = Math.round(cameraY(t));
  const shake = t >= LAND && t < LAND + 10 ? Math.round(Math.sin(t * 2.4) * (LAND + 10 - t) * 0.4) : 0;
  ctx.save();
  ctx.translate(0, -cam + shake);
  const kx = 262;

  if (pass === 'gold') {
    drawKing(ctx, t, true);
    ctx.fillStyle = GOLD.light;
    // Motes of grace drifting down the well.
    for (let i = 0; i < 7; i++) {
      const y = ((t * (0.35 + hash(i) * 0.3) + i * 83) % 330) + 60;
      if (y < 260) ctx.fillRect(Math.round(WELL_L + 20 + hash(i + 9) * 90 + Math.sin(t / 30 + i) * 4), Math.round(y), 1, 1);
    }
    ctx.restore();
    return;
  }

  // Masonry.
  ctx.fillStyle = '#0d0a10';
  ctx.fillRect(0, cam - 4, W, H + 8);
  const row0 = Math.floor((cam - 4) / 12);
  for (let row = row0; row < row0 + 17; row++) {
    for (let col = -1; col < 15; col++) {
      const n = hash(row * 31 + col * 7);
      ctx.fillStyle = n > 0.7 ? '#211a24' : n > 0.3 ? '#16111a' : '#0d0a10';
      ctx.fillRect(col * 24 + (row % 2) * 12, row * 12, 23, 11);
    }
  }
  // Glow of the hall above, cold glimmer in the pit below.
  for (const [x, y, r, c] of [
    [kx - 30, 70, 170, '87,74,82'],
    [150, FLOOR - 6, 90, '94,68,40'],
  ] as const) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(${c},0.42)`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  drawKing(ctx, t, false);
  if (t < TOSS) {
    const pose = kingPose(t);
    const [mx, my] = neckAt(1, t, pose.dip);
    carcass(ctx, mx - 8, my + 16 + pose.chew, 0.6, 0.55);
  }

  // Floors of the hall, walls of the well, ribs and roots.
  for (const [x, w] of [[0, WELL_L], [WELL_R, W - WELL_R]] as const) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(x === 0 ? 0 : 1, '#050406');
    g.addColorStop(x === 0 ? 1 : 0, '#211a24');
    ctx.fillStyle = g;
    ctx.fillRect(x, HALL, w, SHAFT_H - HALL);
    ctx.fillStyle = '#574a52';
    ctx.fillRect(x, HALL, w, 2);
    ctx.fillStyle = '#3f3540';
    ctx.fillRect(x === 0 ? WELL_L - 2 : WELL_R, HALL + 2, 2, SHAFT_H - HALL);
  }
  for (let y = HALL + 30; y < FLOOR - 20; y += 46) {
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? WELL_L : WELL_R;
      ctx.strokeStyle = '#7a6a68';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.quadraticCurveTo(x0 - side * (16 + hash(y) * 10), y + 10, x0 - side * (8 + hash(y + side) * 8), y + 26);
      ctx.stroke();
      ctx.strokeStyle = '#2c3d1a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 - side * 2, y + 14);
      ctx.lineTo(x0 - side * (3 + Math.sin(t / 40 + y) * 1.5), y + 30 + hash(y * 3) * 14);
      ctx.stroke();
    }
  }
  // Drips.
  for (let i = 0; i < 5; i++) {
    const y = HALL + ((t * (2 + i * 0.4) + i * 131) % (FLOOR - HALL));
    ctx.fillStyle = '#86a043';
    ctx.fillRect(WELL_L + 12 + Math.round(hash(i * 5.5) * 100), Math.round(y), 1, 3);
  }

  // The pit: centuries of leftovers.
  for (let i = 0; i < 16; i++) {
    const x = WELL_L + 4 + hash(i * 2.7) * (WELL_R - WELL_L - 8);
    const y = FLOOR - hash(i * 9.1) * 7;
    ctx.strokeStyle = i % 3 ? '#7a6a68' : '#a39684';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (i % 4 === 0) ctx.arc(x, y, 3, 0, Math.PI * 2);
    else ctx.arc(x, y + 4, 6 + hash(i) * 5, Math.PI * 1.05, Math.PI * (1.5 + hash(i + 1) * 0.4));
    ctx.stroke();
  }
  const mud = ctx.createLinearGradient(0, FLOOR - 2, 0, SHAFT_H);
  mud.addColorStop(0, '#3a2a1a');
  mud.addColorStop(0.3, '#16200f');
  mud.addColorStop(1, '#050406');
  ctx.fillStyle = mud;
  ctx.fillRect(WELL_L, FLOOR - 1, WELL_R - WELL_L, SHAFT_H - FLOOR + 1);
  for (let x = WELL_L; x < WELL_R; x += 5) {
    ctx.fillStyle = hash(x) > 0.5 ? '#5e4428' : '#2c3d1a';
    ctx.fillRect(x, FLOOR - 1 - Math.round(hash(x * 3) * 2), 4, 2);
  }
  drawGlob(ctx, ballPose(t), { pass: 'flesh' });

  const c = carcassAt(t);
  if (c) {
    carcass(ctx, c.x, c.y, c.rot, 1);
    if (t >= LAND && t < LAND + 26) {
      const k = (t - LAND) / 26;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i / 8) * Math.PI;
        ctx.fillStyle = i % 2 ? '#5e4428' : '#4f6b2a';
        ctx.fillRect(Math.round(c.x + Math.cos(a) * k * 26), Math.round(FLOOR - 2 + Math.sin(a) * 22 * k * (1 - k) * 2.4), 2, 2);
      }
    }
  }

  // Darkness: the pit is black, the hall barely less.
  const dark = ctx.createLinearGradient(0, HALL, 0, SHAFT_H);
  dark.addColorStop(0, 'rgba(5,4,6,0)');
  dark.addColorStop(0.35, 'rgba(5,4,6,0.55)');
  dark.addColorStop(0.8, 'rgba(5,4,6,0.5)');
  dark.addColorStop(1, 'rgba(5,4,6,0.15)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, HALL, W, SHAFT_H - HALL);
  ctx.restore();

  const fade = Math.max(1 - t / 50, (t - (INTRO_END - 40)) / 40, 0);
  if (fade > 0) {
    ctx.fillStyle = `rgba(5,4,6,${Math.min(1, fade)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

/** A gnawed carcass: a lump of dark meat, a few ribs, one leg left. */
function carcass(ctx: Ctx, x: number, y: number, rot: number, size: number): void {
  ctx.save();
  ctx.translate(x, y - 5 * size);
  ctx.rotate(rot);
  ctx.scale(size, size);
  ctx.fillStyle = '#050406';
  ctx.beginPath();
  ctx.ellipse(0, 0, 11, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4f1622';
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.5, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7c2433';
  ctx.beginPath();
  ctx.ellipse(-3, -1.5, 5, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#a39684';
  ctx.lineWidth = 1;
  for (const i of [-4, -1, 2, 5]) {
    ctx.beginPath();
    ctx.arc(i, 4, 5, Math.PI * 1.15, Math.PI * 1.75);
    ctx.stroke();
  }
  ctx.strokeStyle = '#7a6a68';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(8, 1);
  ctx.lineTo(14, 3);
  ctx.lineTo(15, 8);
  ctx.stroke();
  ctx.restore();
}
