import { getEnemyDef } from '../sim/config';
import { hitboxRect } from '../sim/physics';
import type { Corpse, Enemy, Graft, Rect, Slot, World } from '../sim/types';
import type { Fx } from './fx';

export const VIEW_W = 480;
export const VIEW_H = 270;

/** Restrained palette. Gold is reserved for the golden grace. */
export const PAL = {
  void: '#07060a',
  wall: '#100d14',
  wallDetail: '#17131c',
  stone: '#221d26',
  stoneEdge: '#3a3140',
  flesh: '#8c3b4a',
  fleshDark: '#4d1f2b',
  fleshLight: '#b8566a',
  bone: '#c9bfa8',
  chitin: '#74778a',
  white: '#e8e0d0',
  bile: '#6f8f3a',
  bileDark: '#2f4420',
  psychic: '#a06ad8',
  echo: '170, 200, 205',
  gold: '#e2b33c',
  blood: '#6e1f2c',
};

const ELEMENT_COLOR: Record<string, string> = {
  legs: PAL.bone,
  maw: PAL.white,
  eyes: PAL.white,
  carapace: PAL.chitin,
};

type Ctx = CanvasRenderingContext2D;

function makeCanvas(): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function px(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

/** Placeholder shapes for a graft, drawn at the anchor point of its slot. */
function drawGraft(ctx: Ctx, g: Graft, slot: Slot, ax: number, ay: number, f: number, frame: number, stride: number): void {
  const c = g.golden ? PAL.gold : (ELEMENT_COLOR[g.element] ?? PAL.white);
  const dark = PAL.void;
  switch (`${g.element}:${slot}`) {
    case 'legs:legs': {
      const s = Math.round(Math.sin(stride) * 2);
      px(ctx, c, ax - 3 + s, ay - 1, 2, 7);
      px(ctx, c, ax + 1 - s, ay - 1, 2, 7);
      break;
    }
    case 'legs:head':
      px(ctx, c, ax - 3, ay - 5, 1, 6);
      px(ctx, c, ax + 2, ay - 5, 1, 6);
      px(ctx, c, ax - 4, ay - 6, 2, 1);
      px(ctx, c, ax + 2, ay - 6, 2, 1);
      break;
    case 'legs:arms':
      px(ctx, c, f > 0 ? ax - 1 : ax - 5, ay, 6, 2);
      px(ctx, c, f > 0 ? ax + 4 : ax - 6, ay + 1, 2, 4);
      break;
    case 'legs:back':
      px(ctx, c, f > 0 ? ax - 5 : ax + 1, ay - 3, 5, 1);
      px(ctx, c, f > 0 ? ax - 5 : ax + 1, ay + 1, 5, 1);
      px(ctx, c, f > 0 ? ax - 6 : ax + 5, ay - 3, 1, 3);
      px(ctx, c, f > 0 ? ax - 6 : ax + 5, ay + 1, 1, 3);
      break;
    case 'maw:head':
      px(ctx, dark, ax + f * 1 - (f < 0 ? 5 : 0), ay + 4, 6, 3);
      for (let i = 0; i < 3; i++) px(ctx, c, ax + f * (1 + i * 2) - (f < 0 ? 1 : 0), ay + 4 + (i % 2), 1, 2);
      break;
    case 'maw:arms': {
      const open = 1 + Math.round(Math.abs(Math.sin(frame / 14)));
      px(ctx, c, f > 0 ? ax : ax - 7, ay - open, 7, 1);
      px(ctx, c, f > 0 ? ax : ax - 7, ay + open, 7, 1);
      px(ctx, PAL.blood, f > 0 ? ax : ax - 3, ay - open + 1, 3, open * 2 - 1);
      break;
    }
    case 'maw:legs':
      for (let i = -2; i <= 2; i++) px(ctx, c, ax + i * 2, ay - 1, 1, 2 + (Math.abs(i) % 2));
      break;
    case 'maw:back':
      for (let i = -2; i <= 2; i++) px(ctx, c, f > 0 ? ax - 2 : ax + 1, ay + i * 2, 2, 1);
      break;
    case 'eyes:head':
      px(ctx, c, ax + f * 2 - 1, ay + 3, 3, 3);
      px(ctx, dark, ax + f * 3 - (f < 0 ? 1 : 0), ay + 4);
      px(ctx, c, ax - f * 2 - 1, ay + 2, 2, 2);
      break;
    case 'eyes:arms':
      px(ctx, PAL.fleshLight, f > 0 ? ax : ax - 5, ay, 5, 1);
      px(ctx, c, f > 0 ? ax + 4 : ax - 7, ay - 1, 3, 3);
      px(ctx, dark, f > 0 ? ax + 6 : ax - 7, ay);
      break;
    case 'eyes:legs':
      px(ctx, c, ax - 4, ay - 2, 2, 2);
      px(ctx, c, ax + 2, ay - 2, 2, 2);
      px(ctx, dark, ax - 4, ay - 1);
      px(ctx, dark, ax + 3, ay - 1);
      break;
    case 'eyes:back':
      px(ctx, c, f > 0 ? ax - 1 : ax - 2, ay - 2, 3, 3);
      px(ctx, dark, f > 0 ? ax - 1 : ax, ay - 1);
      break;
    case 'carapace:head':
      px(ctx, c, ax - 5, ay, 10, 3);
      px(ctx, c, ax - 3, ay - 2, 6, 2);
      px(ctx, PAL.void, ax - 5, ay + 3, 10, 1);
      break;
    case 'carapace:arms':
      px(ctx, c, f > 0 ? ax - 1 : ax - 6, ay - 3, 7, 7);
      px(ctx, PAL.void, f > 0 ? ax + 1 : ax - 4, ay - 1, 3, 3);
      break;
    case 'carapace:legs':
      px(ctx, c, ax - 5, ay - 2, 4, 3);
      px(ctx, c, ax + 1, ay - 2, 4, 3);
      break;
    case 'carapace:back':
      px(ctx, c, f > 0 ? ax - 2 : ax - 1, ay - 5, 3, 10);
      px(ctx, PAL.void, f > 0 ? ax - 2 : ax + 1, ay - 2, 1, 4);
      break;
    default:
      px(ctx, c, ax - 1, ay - 1, 3, 3);
  }
}

export class Renderer {
  private readonly scene = makeCanvas();
  private readonly echo = makeCanvas();
  readonly view = makeCanvas();
  cameraX = 0;
  shakeX = 0;
  shakeY = 0;
  forceFullVision = false;

  updateCamera(world: World, snap = false): void {
    const p = world.player;
    const target = Math.min(Math.max(p.x + p.w / 2 + p.facing * 24 - VIEW_W / 2, 0), world.cfg.room.width - VIEW_W);
    this.cameraX = snap ? target : this.cameraX + (target - this.cameraX) * 0.12;
  }

  /** Screen-space x offset to apply to world coordinates. */
  get offsetX(): number {
    return -Math.round(this.cameraX) + this.shakeX;
  }

  draw(world: World, fx: Fx): void {
    this.shakeX = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake) : 0;
    this.shakeY = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake) : 0;
    const profile = world.player.profile;
    const full = this.forceFullVision || profile.fullVision;
    const out = this.view.ctx;

    if (full) {
      this.drawScene(world, fx);
      out.drawImage(this.scene.canvas, 0, 0);
      return;
    }

    this.drawEcho(world, fx);
    // Blurred hearing: the echo image wobbles line by line.
    out.fillStyle = '#000';
    out.fillRect(0, 0, VIEW_W, VIEW_H);
    const band = 6;
    for (let y = 0; y < VIEW_H; y += band) {
      const dx = Math.round(Math.sin(world.frame / 9 + y * 0.35) * 1.2);
      out.drawImage(this.echo.canvas, 0, y, VIEW_W, band, dx, y, VIEW_W, band);
    }
    out.globalAlpha = 0.35;
    out.drawImage(this.echo.canvas, 1, 0);
    out.globalAlpha = 1;
    for (let i = 0; i < 90; i++) {
      const a = 0.04 + Math.random() * 0.08;
      px(out, `rgba(${PAL.echo}, ${a})`, Math.random() * VIEW_W, Math.random() * VIEW_H);
    }

    if (profile.vision.length === 0) return;
    // Partial sight: the real scene shows through the shapes the eyes can see.
    this.drawScene(world, fx);
    const p = world.player;
    const cx = p.x + p.w / 2 + this.offsetX;
    const cy = p.y + p.h / 2 + this.shakeY;
    out.save();
    out.beginPath();
    for (const v of profile.vision) {
      if (v.mode === 'radius') {
        out.moveTo(cx + v.radius, cy);
        out.arc(cx, cy, v.radius, 0, Math.PI * 2);
      } else if (v.mode === 'cone') {
        const half = (v.halfAngleDeg * Math.PI) / 180;
        const mid = p.facing > 0 ? 0 : Math.PI;
        out.moveTo(cx, cy);
        out.arc(cx, cy, v.range, mid - half, mid + half);
        out.closePath();
        out.moveTo(cx + 12, cy);
        out.arc(cx, cy, 12, 0, Math.PI * 2);
      } else if (v.mode === 'band') {
        out.rect(0, p.y + p.h - v.height + this.shakeY, VIEW_W, v.height + 8);
      }
    }
    out.clip();
    out.drawImage(this.scene.canvas, 0, 0);
    out.restore();
  }

  private drawScene(world: World, fx: Fx): void {
    const ctx = this.scene.ctx;
    const room = world.cfg.room;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAL.wall;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Far wall: slow parallax of pillars and stains.
    const par = Math.round(this.cameraX * 0.5);
    for (let i = 0; i < 16; i++) {
      const x = i * 90 - par;
      if (x < -60 || x > VIEW_W) continue;
      px(ctx, PAL.wallDetail, x, 20 + hash(i) * 30, 26, VIEW_H);
      px(ctx, PAL.void, x + 6, 60 + hash(i + 40) * 60, 14, 40 + hash(i + 80) * 50);
      px(ctx, PAL.wallDetail, x + 40, 90 + hash(i + 9) * 80, 30 + hash(i + 3) * 20, 3);
    }

    ctx.translate(this.offsetX, this.shakeY);

    for (const s of room.solids) {
      px(ctx, PAL.stone, s.x, s.y, s.w, s.h);
      px(ctx, PAL.stoneEdge, s.x, s.y, s.w, 2);
      for (let x = s.x + 5; x < s.x + s.w - 3; x += 11) {
        const k = hash(x + s.y);
        if (k > 0.55) px(ctx, PAL.fleshDark, x, s.y + 2, 2, 2 + Math.round(k * 5));
        else if (k < 0.2 && s.h > 12) px(ctx, PAL.wall, x, s.y + 8 + k * 60, 7, 2);
      }
    }

    room.vats.forEach((v) => this.drawVat(ctx, v.x, v.y, world.frame));
    for (const c of world.corpses) this.drawCorpse(ctx, c, world);
    for (const e of world.enemies) this.drawEnemy(ctx, e, world, false);

    for (const pr of world.projectiles) {
      const color = pr.owner === 'enemy' ? PAL.psychic : '#9ad0d8';
      px(ctx, color, pr.x, pr.y, pr.w, pr.h);
      px(ctx, PAL.white, pr.x + 2, pr.y + 2, pr.w - 4, pr.h - 4);
    }

    this.drawPlayer(ctx, world, fx, false);

    for (const pt of fx.particles) {
      ctx.globalAlpha = Math.min(1, (pt.life / pt.max) * 1.5);
      px(ctx, pt.color, pt.x, pt.y, 2, 2);
    }
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private drawVat(ctx: Ctx, x: number, floor: number, frame: number): void {
    px(ctx, PAL.stoneEdge, x - 14, floor - 4, 28, 4);
    px(ctx, PAL.bileDark, x - 10, floor - 30, 20, 26);
    px(ctx, PAL.bile, x - 10, floor - 22 + Math.round(Math.sin(frame / 20)), 20, 2);
    for (let i = 0; i < 3; i++) {
      const by = ((frame * (0.3 + i * 0.13) + i * 9) % 18) | 0;
      px(ctx, PAL.bile, x - 6 + i * 5, floor - 6 - by);
    }
    ctx.strokeStyle = PAL.stoneEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 10.5, floor - 30.5, 21, 27);
    px(ctx, PAL.stoneEdge, x - 12, floor - 33, 24, 3);
  }

  private drawCorpse(ctx: Ctx, c: Corpse, world: World): void {
    const shrink = 1 - c.progress * 0.7;
    const w = Math.max(3, Math.round(c.w * shrink));
    const h = Math.max(2, Math.round(c.h * shrink));
    const x = c.x + (c.w - w) / 2;
    const y = c.y + c.h - h;
    px(ctx, PAL.blood, x, y, w, h);
    px(ctx, PAL.fleshDark, x + 2, y, Math.max(1, w - 4), 1);
    if (c.golden) px(ctx, PAL.gold, x + w / 2, y + 1, 2, 1);
    if (c.progress > 0) {
      px(ctx, PAL.void, c.x, c.y - 5, c.w, 2);
      px(ctx, PAL.bile, c.x, c.y - 5, Math.round(c.w * c.progress), 2);
    }
    if (world.player.profile.flags.seeLoot && c.loot.length > 0 && (world.frame >> 3) % 2 === 0) {
      px(ctx, c.loot.some((g) => g.golden) ? PAL.gold : PAL.white, c.x + c.w / 2 - 1, c.y - 9, 2, 2);
    }
  }

  private drawEnemy(ctx: Ctx, e: Enemy, world: World, outline: boolean): void {
    const def = getEnemyDef(world.cfg, e.type);
    const windup = e.state === 'windup';
    const pulse = windup && (e.stateFrame >> 2) % 2 === 0;
    if (outline) {
      ctx.strokeRect(Math.round(e.x) + 0.5, Math.round(e.y) + 0.5, e.w - 1, e.h - 1);
      if (windup) ctx.strokeRect(Math.round(e.x) - 1.5, Math.round(e.y) - 1.5, e.w + 3, e.h + 3);
      return;
    }
    const hurt = e.state === 'hurt' && e.stateFrame < 5;
    const body = hurt ? PAL.white : pulse ? PAL.fleshLight : def.ai === 'ranged' ? '#3d3a55' : '#4a2f3c';
    let { x, y, w, h } = e;
    if (windup && def.ai === 'melee') {
      y += 3;
      h -= 3;
    }
    if (e.state === 'strike' && def.ai === 'melee') {
      x -= 2;
      w += 4;
    }
    px(ctx, body, x, y, w, h);
    px(ctx, PAL.void, x, y + h - 2, w, 2);
    if (def.ai === 'melee') {
      for (let i = 0; i < 4; i++) px(ctx, PAL.bone, x + 2 + i * 4, y - 2, 2, 3);
      px(ctx, pulse ? PAL.white : PAL.bile, e.facing > 0 ? x + w - 4 : x + 2, y + 4, 2, 2);
    } else if (def.ai === 'ranged') {
      const r = windup ? 2 + Math.min(3, e.stateFrame / 8) : 2;
      ctx.fillStyle = windup ? PAL.psychic : PAL.void;
      ctx.beginPath();
      ctx.arc(Math.round(x + w / 2 + e.facing * 2), Math.round(y + 7), r, 0, Math.PI * 2);
      ctx.fill();
      px(ctx, PAL.bone, x + 2, y + 2, 2, 1);
      px(ctx, PAL.bone, x + w - 4, y + 2, 2, 1);
    } else {
      px(ctx, PAL.bone, x - 3, y + 3, 4, 2);
      px(ctx, PAL.bone, x + w - 1, y + 5, 4, 2);
    }
    if (e.golden) {
      ctx.strokeStyle = PAL.gold;
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, w - 1, h - 1);
      const k = (world.frame >> 2) + e.id * 7;
      px(ctx, PAL.gold, x + hash(k) * w, y + hash(k + 1) * h - 3, 1, 2);
    }
    if (e.hp < e.maxHp) {
      px(ctx, PAL.void, e.x, e.y - 6, e.w, 2);
      px(ctx, e.golden ? PAL.gold : PAL.flesh, e.x, e.y - 6, Math.max(1, Math.round((e.w * e.hp) / e.maxHp)), 2);
    }
  }

  private drawPlayer(ctx: Ctx, world: World, fx: Fx, outline: boolean): void {
    const p = world.player;
    const r = 7;
    const cx = Math.round(p.x + p.w / 2);
    const cy = Math.round(p.y + r);
    const f = p.facing;
    const a = p.attack;

    if (outline) {
      ctx.beginPath();
      ctx.arc(cx, cy + (p.h - 14) / 2, r + (p.h - 14) / 2, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    if (p.state === 'dead') {
      px(ctx, PAL.fleshDark, cx - 9, p.y + p.h - 3, 18, 3);
      return;
    }
    if (p.iframes > 0 && p.state !== 'hurt' && (world.frame >> 1) % 2 === 0) ctx.globalAlpha = 0.45;

    let sx = 1;
    let sy = 1;
    if (p.state === 'dodge') {
      sx = 1.25;
      sy = 0.75;
    } else if (p.state === 'attack' && a && p.stateFrame < a.startup) {
      sx = 0.85;
      sy = 1.1;
    } else if (!p.grounded) {
      sy = 1 + Math.min(0.2, Math.abs(p.vy) / 2000);
      sx = 2 - sy;
    }

    const stride = (p.x / 5) * (p.grounded ? 1 : 0);
    const anchors: Record<Slot, [number, number]> = {
      head: [cx, cy - r],
      arms: [cx + f * (r - 1), cy + 1],
      legs: [cx, cy + r],
      back: [cx - f * (r - 1), cy - 1],
    };
    // Back and legs go behind the body, head and arms in front.
    for (const slot of ['back', 'legs'] as const) {
      const g = p.body[slot];
      if (g) drawGraft(ctx, g, slot, anchors[slot][0], anchors[slot][1], f, world.frame, stride);
    }

    ctx.fillStyle = p.state === 'hurt' ? PAL.white : PAL.flesh;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * sx, r * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.fleshDark;
    ctx.lineWidth = 1;
    ctx.stroke();
    px(ctx, PAL.fleshLight, cx - 3, cy - 4, 2, 2);
    if (!p.profile.flags.walk) {
      px(ctx, PAL.fleshDark, cx + Math.cos(fx.rollAngle) * 4 - 1, cy + Math.sin(fx.rollAngle) * 4 - 1, 2, 2);
    }

    for (const slot of ['head', 'arms'] as const) {
      const g = p.body[slot];
      if (g) drawGraft(ctx, g, slot, anchors[slot][0], anchors[slot][1], f, world.frame, stride);
    }
    ctx.globalAlpha = 1;

    // The active hitbox reads as a pale slash.
    if (p.state === 'attack' && a?.hitbox && p.stateFrame >= a.startup && p.stateFrame < a.startup + a.active) {
      const box = hitboxRect(p, f, a.hitbox);
      const k = (p.stateFrame - a.startup) / a.active;
      ctx.globalAlpha = 0.55 * (1 - k);
      ctx.fillStyle = PAL.white;
      ctx.beginPath();
      ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  private drawEcho(world: World, fx: Fx): void {
    const ctx = this.echo.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.translate(this.offsetX, this.shakeY);
    ctx.lineWidth = 1;

    for (const pulse of fx.pulses) {
      ctx.strokeStyle = `rgba(${PAL.echo}, ${0.3 * (1 - pulse.r / pulse.max)})`;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const chunk of fx.chunks) {
      const a = fx.reveal.get(chunk.key);
      if (!a) continue;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${a * 0.8})`;
      ctx.beginPath();
      for (const [x1, y1, x2, y2] of chunk.edges) {
        ctx.moveTo(x1 + 0.5, y1 + 0.5);
        ctx.lineTo(x2 + 0.5, y2 + 0.5);
      }
      ctx.stroke();
    }

    world.cfg.room.vats.forEach((v, i) => {
      const a = fx.reveal.get(`v${i}`);
      if (!a) return;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${a})`;
      ctx.strokeRect(v.x - 10.5, v.y - 30.5, 21, 30);
      ctx.strokeRect(v.x - 12.5, v.y - 33.5, 25, 3);
    });

    for (const c of world.corpses) {
      const a = fx.reveal.get(`e${c.id}`);
      if (!a) continue;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${a * 0.7})`;
      ctx.setLineDash([2, 2]);
      ctx.strokeRect(Math.round(c.x) + 0.5, Math.round(c.y) + 0.5, c.w - 1, c.h - 1);
      ctx.setLineDash([]);
      if (c.progress > 0) px(ctx, `rgba(${PAL.echo}, 0.8)`, c.x, c.y - 5, Math.round(c.w * c.progress), 1);
    }

    for (const e of world.enemies) {
      const a = fx.reveal.get(`e${e.id}`);
      if (!a) continue;
      ctx.strokeStyle = e.golden ? `rgba(226, 179, 60, ${a})` : `rgba(${PAL.echo}, ${a})`;
      this.drawEnemy(ctx, e, world, true);
    }

    // Psychic things are felt, not seen: always present in the dark.
    for (const pr of world.projectiles) {
      px(ctx, pr.owner === 'enemy' ? PAL.psychic : `rgb(${PAL.echo})`, pr.x + 1, pr.y + 1, pr.w - 2, pr.h - 2);
    }

    // The glob always feels its own body.
    const p = world.player;
    ctx.strokeStyle = p.state === 'hurt' ? '#fff' : `rgba(${PAL.echo}, 0.75)`;
    this.drawPlayer(ctx, world, fx, true);
    const a = p.attack;
    if (p.state === 'attack' && a?.hitbox && p.stateFrame >= a.startup && p.stateFrame < a.startup + a.active) {
      const box = hitboxRect(p, p.facing, a.hitbox);
      ctx.strokeStyle = `rgba(${PAL.echo}, 0.5)`;
      ctx.strokeRect(Math.round(box.x) + 0.5, Math.round(box.y) + 0.5, box.w, box.h);
    }
    for (const pt of fx.particles) px(ctx, `rgba(${PAL.echo}, ${(pt.life / pt.max) * 0.5})`, pt.x, pt.y);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}

export function worldToScreen(r: Rect, renderer: Renderer): Rect {
  return { x: r.x + renderer.offsetX, y: r.y + renderer.shakeY, w: r.w, h: r.h };
}

