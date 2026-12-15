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
  return { x: 214 - 34 * Math.min(1, k * 2.2), y: 112 + k * k * (FLOOR - 118), rot: k < 1 ? k * 9 : 0.4 };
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

function kingPose(t: number): { chew: number; arm: number } {
  const tossing = t >= TOSS - 40 && t < TOSS + 20;
  return { chew: tossing ? 0 : Math.max(0, Math.sin(t / 9)) * 2, arm: tossing ? smooth((t - (TOSS - 40)) / 40) : 0 };
}

export function drawIntro(ctx: Ctx, t: number, pass: Pass): void {
  const cam = Math.round(cameraY(t));
  const shake = t >= LAND && t < LAND + 10 ? Math.round(Math.sin(t * 2.4) * (LAND + 10 - t) * 0.4) : 0;
  ctx.save();
  ctx.translate(0, -cam + shake);
  const king = kingPose(t);
  const kx = 262;

  if (pass === 'gold') {
    // The golden grace: a crown of thorns of light, veins of gold under the skin.
    const hx = kx - 12;
    const hy = 92 + king.chew * 0.3;
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI + (i / 8) * Math.PI;
      const len = 9 + (i % 2) * 5 + Math.sin(t / 14 + i * 1.9) * 2;
      ctx.strokeStyle = i % 2 ? GOLD.light : GOLD.mid;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hx + Math.cos(a) * 8, hy + Math.sin(a) * 8);
      ctx.lineTo(hx + Math.cos(a) * (8 + len), hy + Math.sin(a) * (8 + len));
      ctx.stroke();
    }
    ctx.strokeStyle = GOLD.mid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(kx - 8, 104);
    ctx.lineTo(kx - 3, 114);
    ctx.lineTo(kx - 9, 124);
    ctx.lineTo(kx - 2, 136);
    ctx.moveTo(kx - 3, 114);
    ctx.lineTo(kx + 6, 118);
    ctx.stroke();
    ctx.fillStyle = GOLD.light;
    ctx.fillRect(hx - 5, Math.round(hy - 2), 2, 2);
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
    [kx - 20, 100, 150, '168,64,80'],
    [150, FLOOR - 6, 90, '94,68,40'],
  ] as const) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(${c},0.42)`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // The hall: a throne at the lip of the well.
  ctx.fillStyle = '#050406';
  ctx.fillRect(kx - 4, 58, 40, 94);
  ctx.fillStyle = '#2e2530';
  ctx.fillRect(kx - 2, 60, 36, 90);
  ctx.fillStyle = '#16111a';
  ctx.fillRect(kx + 2, 66, 28, 84);
  for (const x of [kx - 4, kx + 32]) {
    ctx.fillStyle = '#3f3540';
    ctx.beginPath();
    ctx.moveTo(x, 58);
    ctx.lineTo(x + 2, 40);
    ctx.lineTo(x + 4, 58);
    ctx.fill();
  }
  // The King: a mountain of grafted flesh, forever eating.
  const blob = (x: number, y: number, rx: number, ry: number): void => {
    ctx.fillStyle = '#050406';
    ctx.beginPath();
    ctx.ellipse(x, y, rx + 1.5, ry + 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(x - rx * 0.4, y - ry * 0.4, 1, x, y, Math.max(rx, ry) + 2);
    g.addColorStop(0, '#cf6f72');
    g.addColorStop(0.5, '#a84050');
    g.addColorStop(1, '#4f1622');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  const limb = (pts: number[], w: number): void => {
    for (const [c, k] of [['#050406', w + 2.4], ['#7c2433', w]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = k;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0]!, pts[1]!);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i]!, pts[i + 1]!);
      ctx.stroke();
    }
  };
  limb([kx + 2, 140, kx - 14, 144, kx - 16, 150], 6);
  blob(kx + 2, 126, 19, 22);
  blob(kx - 6, 110, 13, 10);
  const hy = 92 + king.chew * 0.3;
  blob(kx - 12, hy, 8, 8);
  ctx.fillStyle = '#050406';
  ctx.fillRect(kx - 19, Math.round(hy + 2), 8, Math.round(1 + king.chew));
  ctx.fillStyle = '#f0ead2';
  for (let i = 0; i < 3; i++) ctx.fillRect(kx - 19 + i * 3, Math.round(hy + 2), 1, 1);
  for (const [ex, ey] of [[-15, -3], [-9, -4], [4, 118 - hy], [12, 130 - hy], [-2, 138 - hy]] as const) {
    ctx.fillStyle = '#050406';
    ctx.fillRect(kx + ex - 1, Math.round(hy + ey) - 1, 4, 4);
    ctx.fillStyle = '#d2c7a8';
    ctx.fillRect(kx + ex, Math.round(hy + ey), 2, 2);
    ctx.fillStyle = '#050406';
    ctx.fillRect(kx + ex, Math.round(hy + ey) + (Math.floor(t / 40 + ex) % 5 === 0 ? 0 : 1), 1, 1);
  }
  // The feeding arm: to the mouth, then out over the well.
  const handX = kx - 22 - king.arm * 26;
  const handY = hy + 8 + king.arm * 10 - king.chew;
  limb([kx - 10, 108, kx - 24 - king.arm * 8, 116 - king.arm * 6, handX, handY], 4.5);
  if (t < TOSS) carcass(ctx, handX - 3, handY + 2, 0.5 + king.arm, 0.55);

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
