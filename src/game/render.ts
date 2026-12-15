import { getEnemyDef } from '../sim/config';
import { hitboxRect } from '../sim/physics';
import { attackPhase } from '../sim/player';
import type { Body, Graft, Slot, World } from '../sim/types';
import { buildBackdrop } from './backdrop';
import type { Backdrop } from './backdrop';
import type { Fx } from './fx';
import { drawIntro, INTRO_END } from './intro';
import { quantize } from './palette';
import { DOORS } from '../sim/types';
import { bossCore, livingLimbs } from '../sim/boss';
import { getAttack } from '../sim/config';
import { drawBoss, drawCorpse, drawDoor, drawEnemy, drawFlames, drawGlob, drawVat, GLOB_R } from './sprites';
import type { BossView } from './sprites';
import type { GlobPose } from './sprites';

/** Internal resolution of the game image. */
export const VIEW_W = 320;
export const VIEW_H = 180;
/** Virtual resolution of the interface, and its ratio to the game image. */
export const UI_W = 480;
export const UI_H = 270;
export const UI_K = UI_W / VIEW_W;

export const PAL = {
  void: '#050406',
  stoneEdge: '#3f3540',
  flesh: '#a84050',
  bone: '#d2c7a8',
  white: '#f0ead2',
  bile: '#86a043',
  psychic: '#a06ad8',
  echo: '170, 200, 205',
  gold: '#f2d568',
};

type Ctx = CanvasRenderingContext2D;
interface Layer {
  canvas: HTMLCanvasElement;
  ctx: Ctx;
}

function layer(w = VIEW_W, h = VIEW_H): Layer {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function px(ctx: Ctx, color: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

/** What the vat menu asks the renderer to show while a graft is being sewn on. */
export interface VatAnim {
  before: Body;
  after: Body;
  slot: Slot;
  graft: Graft;
  rejected: boolean;
  t: number;
}
export const VAT_ANIM = { attach: 55, reveal: 70, end: 150 };

const SPRITE = 72;

/** The boss as the renderer needs it, or null when it is not in this room. */
export function bossViewOf(world: World): BossView | null {
  const core = bossCore(world);
  const boss = world.boss;
  if (!core || !boss) return null;
  let phase: BossView['phase'] = null;
  let k = 0;
  if (boss.action) {
    const a = getAttack(world.cfg, boss.action);
    const f = boss.frame;
    if (f < a.startup) [phase, k] = ['startup', f / Math.max(1, a.startup)];
    else if (f < a.startup + a.active) [phase, k] = ['active', (f - a.startup) / Math.max(1, a.active)];
    else [phase, k] = ['recovery', (f - a.startup - a.active) / Math.max(1, a.recovery)];
  }
  return { core, limbs: livingLimbs(world), action: boss.action, phase, k };
}

export function poseOf(world: World, fx: Fx): GlobPose {
  const p = world.player;
  const walk = p.profile.flags.walk;
  const phase = attackPhase(p);
  const attack: GlobPose['attack'] = phase ? { button: p.attackButton ?? 'attack', ...phase, step: p.combo.step } : null;
  let sx = 1;
  let sy = 1;
  if (p.state === 'dodge') {
    sx = 1.25;
    sy = 0.78;
  } else if (!p.grounded) {
    sy = 1 + Math.min(0.22, Math.abs(p.vy) / 1800);
    sx = 2 - sy;
  }
  const bare = Object.values(p.body).every((g) => g === null);
  return {
    x: Math.round(p.x + p.w / 2),
    ground: Math.round(p.y + p.h),
    facing: p.facing,
    body: p.body,
    standing: walk,
    ball: bare || p.state === 'dodge',
    grounded: p.grounded,
    frame: world.frame,
    stride: p.x / 4,
    roll: fx.rollAngle,
    sx,
    sy,
    hurt: p.state === 'hurt',
    attack,
    scale: p.profile.scale,
  };
}

export class Renderer {
  private readonly scene = layer();
  private readonly light = layer();
  private readonly goldLayer = layer();
  private readonly echo = layer();
  private readonly sprite = layer(SPRITE, SPRITE);
  private readonly organ = layer(SPRITE, SPRITE);
  readonly view = layer();
  private backdrop: Backdrop | null = null;
  private backdropSource = '';
  cameraX = 0;
  cameraY = 0;
  shakeX = 0;
  shakeY = 0;
  forceFullVision = false;
  /** Frames of black left after walking through a passage. */
  fade = 0;

  updateCamera(world: World, snap = false): void {
    const p = world.player;
    const room = world.room;
    const tx = Math.min(Math.max(p.x + p.w / 2 + p.facing * 18 - VIEW_W / 2, 0), room.width - VIEW_W);
    const ty = Math.min(Math.max(p.y + p.h / 2 - VIEW_H * 0.62, 0), room.height - VIEW_H - 14);
    this.cameraX = snap ? tx : this.cameraX + (tx - this.cameraX) * 0.12;
    this.cameraY = snap ? ty : this.cameraY + (ty - this.cameraY) * 0.1;
  }

  get offsetX(): number {
    return -Math.round(this.cameraX) + this.shakeX;
  }
  get offsetY(): number {
    return -Math.round(this.cameraY) + this.shakeY;
  }

  draw(world: World, fx: Fx, anim: VatAnim | null): void {
    this.shakeX = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake) : 0;
    this.shakeY = fx.shake > 0 ? Math.round((Math.random() - 0.5) * fx.shake) : 0;
    const out = this.view.ctx;
    if (anim) {
      this.drawVatAnim(world, anim);
      out.drawImage(this.scene.canvas, 0, 0);
      return;
    }
    const profile = world.player.profile;
    if (this.forceFullVision || profile.fullVision) {
      this.drawLit(world, fx);
      out.drawImage(this.scene.canvas, 0, 0);
      return;
    }

    this.drawEcho(world, fx);
    // Blurred hearing: the echo image wobbles line by line.
    out.fillStyle = '#000';
    out.fillRect(0, 0, VIEW_W, VIEW_H);
    const band = 4;
    for (let y = 0; y < VIEW_H; y += band) {
      const dx = Math.round(Math.sin(world.frame / 9 + y * 0.4) * 1.1);
      out.drawImage(this.echo.canvas, 0, y, VIEW_W, band, dx, y, VIEW_W, band);
    }
    out.globalAlpha = 0.3;
    out.drawImage(this.echo.canvas, 1, 0);
    out.globalAlpha = 1;
    for (let i = 0; i < 50; i++) {
      px(out, `rgba(${PAL.echo}, ${0.04 + Math.random() * 0.08})`, Math.random() * VIEW_W, Math.random() * VIEW_H);
    }
    if (profile.vision.length === 0) return;

    // Partial sight: the real scene shows through the shapes the eyes can see.
    this.drawLit(world, fx);
    const p = world.player;
    const cx = p.x + p.w / 2 + this.offsetX;
    const cy = p.y + p.h / 2 + this.offsetY;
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
        out.moveTo(cx + 14, cy);
        out.arc(cx, cy, 14, 0, Math.PI * 2);
      } else if (v.mode === 'band') {
        out.rect(0, p.y + p.h - v.height + this.offsetY, VIEW_W, v.height + 10);
      }
    }
    out.clip();
    out.drawImage(this.scene.canvas, 0, 0);
    out.restore();
  }

  /** The opening cutscene, through the same palette and gold layer as the game. */
  drawIntroFrame(t: number, dither: number): void {
    const ctx = this.scene.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawIntro(ctx, t, 'flesh');
    quantize(ctx, VIEW_W, VIEW_H, dither);
    const gc = this.goldLayer.ctx;
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.clearRect(0, 0, VIEW_W, VIEW_H);
    if (t > 50 && t < INTRO_END - 40) drawIntro(gc, t, 'gold');
    this.hardenAlpha(gc, VIEW_W, VIEW_H);
    ctx.drawImage(this.goldLayer.canvas, 0, 0);
    this.view.ctx.drawImage(this.scene.canvas, 0, 0);
  }

  /** The seen world: soft shapes, then light, then the palette with dithering, then gold. */
  private drawLit(world: World, fx: Fx): void {
    const ctx = this.scene.ctx;
    const room = world.room;
    const look = world.cfg.tuning.look;
    const source = JSON.stringify(room.solids);
    if (!this.backdrop || source !== this.backdropSource) {
      this.backdrop = buildBackdrop(room);
      this.backdropSource = source;
    }
    const ox = this.offsetX;
    const oy = this.offsetY;
    const p = world.player;
    const pose = poseOf(world, fx);
    const blink = p.iframes > 0 && p.state !== 'hurt' && (world.frame >> 1) % 2 === 0;
    const showLoot = p.profile.flags.seeLoot;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050406';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(this.backdrop.wall, Math.round(-this.cameraX * 0.6) + this.shakeX, Math.round(-this.cameraY * 0.8) + this.shakeY - 20);
    ctx.fillStyle = 'rgba(5,4,6,0.15)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.translate(ox, oy);
    ctx.drawImage(this.backdrop.solids, 0, 0);
    const links = world.nodes[world.node]?.links ?? {};
    for (const id of DOORS) {
      const at = room.doors[id];
      const link = links[id];
      if (at && link) drawDoor(ctx, at.x, at.y, id === 'branch', link.sealed, world.frame);
    }
    for (const v of room.vats) drawVat(ctx, v.x, v.y, world.frame);
    for (const c of world.corpses) {
      drawCorpse(ctx, c, 'flesh', showLoot, world.frame);
      if (c.progress > 0) {
        px(ctx, '#050406', c.x, c.y - 7, c.w, 2);
        px(ctx, '#86a043', c.x, c.y - 7, Math.round(c.w * c.progress), 2);
      }
    }
    for (const e of world.enemies) {
      drawEnemy(ctx, e, getEnemyDef(world.cfg, e.type).ai, world.frame, 'flesh');
      if (e.hp < e.maxHp) {
        px(ctx, '#050406', e.x, e.y - 14, e.w, 2);
        px(ctx, '#a84050', e.x, e.y - 14, Math.max(1, Math.round((e.w * e.hp) / e.maxHp)), 2);
      }
    }
    const bossView = bossViewOf(world);
    if (bossView) {
      drawBoss(ctx, bossView, world.frame, 'flesh');
      const c = bossView.core;
      const box = world.boss?.box;
      if (box && bossView.action === 'boss_gaze') {
        // The gaze rakes the floor.
        const y = Math.round(box.y + box.h / 2 + Math.sin(world.frame * 1.3));
        ctx.fillStyle = 'rgba(160,106,216,0.55)';
        ctx.fillRect(box.x, y - 3, box.w, 7);
        ctx.fillStyle = '#f0ead2';
        ctx.fillRect(box.x, y, box.w, 1);
      } else if (bossView.action === 'boss_gaze' && bossView.phase === 'startup') {
        // The warning: a thin line where the beam will pass.
        const a = getAttack(world.cfg, 'boss_gaze');
        if (a.hitbox && (world.frame >> 2) % 2 === 0) {
          const warn = hitboxRect(c, c.facing, a.hitbox);
          ctx.fillStyle = 'rgba(160,106,216,0.5)';
          ctx.fillRect(warn.x, Math.round(warn.y + warn.h / 2), warn.w, 1);
        }
      }
    }
    for (const e of world.enemies) if (e.burn > 0) drawFlames(ctx, e.x - 1, e.y + e.h * 0.55, e.w + 2, e.h * 0.7, world.frame, e.id);
    for (const h of world.hazards) {
      const dying = Math.min(1, h.life / 30);
      drawFlames(ctx, h.x, h.y + h.h, h.w, (h.owner === 'enemy' ? 11 : 8) * dying, world.frame, h.id);
    }
    for (const pr of world.projectiles) {
      const enemy = pr.owner === 'enemy';
      const cx = pr.x + pr.w / 2;
      const cy = pr.y + pr.h / 2;
      if (pr.gravity > 0 && pr.burn <= 0) {
        ctx.fillStyle = '#050406';
        ctx.fillRect(Math.round(cx - 6), Math.round(cy - 5), 12, 10);
        ctx.fillStyle = '#4f1622';
        ctx.fillRect(Math.round(cx - 5), Math.round(cy - 4), 10, 8);
        ctx.fillStyle = '#a39684';
        ctx.fillRect(Math.round(cx - 3 + ((world.frame >> 2) % 3)), Math.round(cy - 2), 5, 1);
        ctx.fillRect(Math.round(cx - 2), Math.round(cy + 1), 4, 1);
        continue;
      }
      if (pr.gravity > 0) {
        ctx.fillStyle = '#050406';
        ctx.fillRect(Math.round(cx - 4), Math.round(cy - 4), 8, 8);
        ctx.fillStyle = '#86a043';
        ctx.fillRect(Math.round(cx - 3), Math.round(cy - 3), 6, 6);
        ctx.fillStyle = '#f0ead2';
        ctx.fillRect(Math.round(cx - 1), Math.round(cy - 2), 2, 2);
        continue;
      }
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 7);
      g.addColorStop(0, '#f0ead2');
      g.addColorStop(0.35, enemy ? '#a06ad8' : '#d2c7a8');
      g.addColorStop(1, enemy ? 'rgba(90,58,140,0)' : 'rgba(122,106,104,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 7, cy - 7, 14, 14);
    }

    if (p.state === 'dead') {
      ctx.fillStyle = '#4f1622';
      ctx.beginPath();
      ctx.ellipse(p.x + p.w / 2, p.y + p.h, 12, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (!blink) {
      drawGlob(ctx, pose, { pass: 'flesh' });
      if (p.burn > 0) drawFlames(ctx, p.x - 1, p.y + p.h * 0.5, p.w + 2, p.h * 0.6, world.frame, 7);
    }

    // The active hitbox reads as a pale slash; a held attack, as a trembling beam.
    const a = p.attack;
    const phase = attackPhase(p);
    if (a?.hitbox && phase?.phase === 'active') {
      const box = hitboxRect(p, p.facing, a.hitbox);
      if (a.channel && a.burn) {
        // A cone of burning bile, wider as it goes.
        for (let i = 0; i < box.w; i += 3) {
          const k = i / box.w;
          const x = p.facing > 0 ? box.x + i : box.x + box.w - i - 3;
          const spread = 2 + k * box.h * 0.5;
          const wob = Math.sin(world.frame * 0.9 + i * 0.6) * (1 + k * 2);
          const cy = box.y + box.h / 2 + wob;
          ctx.fillStyle = k > 0.75 ? '#4f6b2a' : '#86a043';
          ctx.fillRect(Math.round(x), Math.round(cy - spread), 3, Math.round(spread * 2));
          if (k < 0.5) {
            ctx.fillStyle = '#f0ead2';
            ctx.fillRect(Math.round(x), Math.round(cy - spread * 0.4), 3, Math.max(1, Math.round(spread * 0.8)));
          }
        }
      } else if (a.channel) {
        const cy = Math.round(box.y + box.h / 2 + Math.sin(world.frame * 1.7));
        ctx.fillStyle = 'rgba(160,106,216,0.5)';
        ctx.fillRect(box.x, cy - 2 - (world.frame % 3 === 0 ? 1 : 0), box.w, 5);
        ctx.fillStyle = '#f0ead2';
        ctx.fillRect(box.x, cy, box.w, 1);
      } else {
        const finisher = p.combo.step >= 2;
        ctx.strokeStyle = finisher ? `rgba(207,111,114,${1 - phase.k * 0.8})` : `rgba(240,234,210,${0.8 * (1 - phase.k)})`;
        ctx.lineWidth = finisher ? 3.5 : 2;
        ctx.beginPath();
        const mid = p.facing > 0 ? 0 : Math.PI;
        ctx.ellipse(box.x + box.w / 2 - p.facing * box.w * 0.3, box.y + box.h / 2, box.w * 0.75, box.h * 0.6, 0, mid - 1.1, mid + 1.1);
        ctx.stroke();
      }
    }

    for (const pt of fx.particles) {
      ctx.globalAlpha = Math.min(1, (pt.life / pt.max) * 1.5);
      px(ctx, pt.color, pt.x, pt.y, 2, 2);
    }
    ctx.globalAlpha = 1;

    // Fog crawling on the floor.
    const floor = room.solids[0]?.y ?? room.height;
    for (let x = -ox - 8; x < -ox + VIEW_W + 8; x += 6) {
      const k = 0.5 + 0.5 * Math.sin(x * 0.045 + world.frame / 70) * Math.sin(x * 0.013 - world.frame / 110);
      const h = 10 + k * 22;
      const g = ctx.createLinearGradient(0, floor - h, 0, floor + 2);
      g.addColorStop(0, 'rgba(60,84,48,0)');
      g.addColorStop(1, `rgba(60,84,48,${look.fog * (0.4 + k)})`);
      ctx.fillStyle = g;
      ctx.fillRect(x, floor - h, 6, h + 2);
    }

    // Light: darkness everywhere, pierced by the glob, the vats and what burns.
    const lc = this.light.ctx;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, VIEW_W, VIEW_H);
    lc.fillStyle = `rgba(5,4,6,${look.darkness})`;
    lc.fillRect(0, 0, VIEW_W, VIEW_H);
    lc.globalCompositeOperation = 'destination-out';
    const hole = (x: number, y: number, r: number, strength: number): void => {
      const g = lc.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    };
    hole(p.x + p.w / 2, p.y + p.h / 2, look.lightRadius + p.profile.stats.lightBonus, 1);
    for (const h of world.hazards) hole(h.x + h.w / 2, h.y, 44, 0.8);
    for (const e of world.enemies) {
      if (e.burn > 0) hole(e.x + e.w / 2, e.y + e.h / 2, 40, 0.8);
      else if (p.profile.flags.senseEnemies) hole(e.x + e.w / 2, e.y + e.h / 2, 26, 0.7);
    }
    if (p.burn > 0 || (a?.channel && a.burn && phase?.phase === 'active')) hole(p.x + p.w / 2 + p.facing * 20, p.y + p.h / 2, 70, 0.9);
    if (bossView) hole(bossView.core.x + bossView.core.w / 2, bossView.core.y + 10, 70, 0.6);
    for (const v of room.vats) hole(v.x, v.y - 22, 62 + Math.sin(world.frame / 30) * 4, 0.85);
    for (const id of DOORS) {
      const at = room.doors[id];
      if (at && links[id]) hole(at.x, at.y - 18, 40, 0.55);
    }
    for (const pr of world.projectiles) hole(pr.x, pr.y, 30, 0.8);
    for (const e of world.enemies) if (e.golden) hole(e.x + e.w / 2, e.y, 34, 0.5);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.light.canvas, 0, 0);

    const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${look.vignette})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    quantize(ctx, VIEW_W, VIEW_H, look.dither);

    // Gold is not in the palette: it is laid over the finished image, and it never dims.
    const gc = this.goldLayer.ctx;
    gc.setTransform(1, 0, 0, 1, 0, 0);
    gc.clearRect(0, 0, VIEW_W, VIEW_H);
    gc.translate(ox, oy);
    for (const c of world.corpses) drawCorpse(gc, c, 'gold', showLoot, world.frame);
    for (const e of world.enemies) drawEnemy(gc, e, getEnemyDef(world.cfg, e.type).ai, world.frame, 'gold');
    if (bossView) drawBoss(gc, bossView, world.frame, 'gold');
    if (p.state !== 'dead' && !blink) drawGlob(gc, pose, { pass: 'gold' });
    this.hardenAlpha(gc, VIEW_W, VIEW_H);
    ctx.drawImage(this.goldLayer.canvas, 0, 0);
  }

  /** Removes anti-aliasing from a layer so that it stays pixel-sharp. */
  private hardenAlpha(ctx: Ctx, w: number, h: number): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const image = ctx.getImageData(0, 0, w, h);
    const d = image.data;
    for (let i = 3; i < d.length; i += 4) d[i] = d[i]! < 110 ? 0 : 255;
    ctx.putImageData(image, 0, 0);
  }

  /** Close-up inside the vat while a graft is sewn on. */
  private drawVatAnim(world: World, anim: VatAnim): void {
    const ctx = this.scene.ctx;
    const t = anim.t;
    const frame = world.frame + t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const liquid = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    liquid.addColorStop(0, '#4f6b2a');
    liquid.addColorStop(0.3, '#2c3d1a');
    liquid.addColorStop(1, '#0d0a10');
    ctx.fillStyle = liquid;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Murk, bubbles, and the glass walls of the vat.
    for (let i = 0; i < 26; i++) {
      const x = (i * 53.7) % VIEW_W;
      const y = VIEW_H - ((t * (0.5 + (i % 5) * 0.22) + i * 37) % (VIEW_H + 20));
      ctx.fillStyle = i % 3 ? 'rgba(134,160,67,0.5)' : 'rgba(240,234,210,0.35)';
      ctx.fillRect(Math.round(x + Math.sin(t / 12 + i) * 3), Math.round(y), 1 + (i % 3 === 0 ? 1 : 0), 1 + (i % 4 === 0 ? 1 : 0));
    }
    for (const x of [0, VIEW_W - 46]) {
      const g = ctx.createLinearGradient(x, 0, x + 46, 0);
      g.addColorStop(x === 0 ? 0 : 1, '#050406');
      g.addColorStop(x === 0 ? 0.7 : 0.3, '#211a24');
      g.addColorStop(x === 0 ? 1 : 0, 'rgba(33,26,36,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 46, VIEW_H);
    }
    ctx.fillStyle = 'rgba(240,234,210,0.12)';
    ctx.fillRect(52, 0, 3, VIEW_H);
    const vg = ctx.createRadialGradient(VIEW_W / 2, 90, 30, VIEW_W / 2, 90, 190);
    vg.addColorStop(0, 'rgba(134,160,67,0.18)');
    vg.addColorStop(0.5, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.7)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    const attached = t >= VAT_ANIM.attach;
    const zoom = 3;
    const bob = Math.sin(t / 22) * 2;
    const shake = attached && t < VAT_ANIM.attach + 10 ? Math.round((Math.random() - 0.5) * 6) : 0;
    const left = Math.round(VIEW_W / 2 - (SPRITE * zoom) / 2) + shake;
    const top = Math.round(84 - (SPRITE * zoom) / 2 + bob);
    const body = attached ? anim.after : anim.before;
    const standing = body.legs?.element === 'legs';
    const pose: GlobPose = {
      x: SPRITE / 2 - 2,
      ground: standing ? SPRITE / 2 + 22 : SPRITE / 2 + 12,
      facing: 1,
      body,
      standing,
      ball: false,
      grounded: false,
      frame,
      stride: 0,
      roll: t / 60,
      sx: attached && t < VAT_ANIM.attach + 8 ? 1.15 : 1,
      sy: attached && t < VAT_ANIM.attach + 8 ? 0.88 : 1,
      hurt: attached && t < VAT_ANIM.attach + 4,
      attack: null,
      scale: 1,
    };

    // The organ: lowered on a cord, then sewn on, or cast off when rejected.
    const incoming: Graft = attached ? anim.graft : { element: anim.graft.element, golden: anim.graft.golden };
    const showOrgan = !attached || anim.rejected;
    let dropY = 0;
    if (!attached) {
      const k = t / VAT_ANIM.attach;
      dropY = -(1 - k * k * (3 - 2 * k)) * 150;
    } else if (anim.rejected) {
      const k = Math.max(0, t - VAT_ANIM.reveal);
      dropY = k * k * 0.06;
    }
    const oc = this.organ.ctx;
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.clearRect(0, 0, SPRITE, SPRITE);
    if (showOrgan) {
      const organPose = { ...pose, body: { ...pose.body, [anim.slot]: incoming } };
      drawGlob(oc, organPose, { pass: 'flesh', only: anim.slot });
      quantize(oc, SPRITE, SPRITE, 20);
      if (incoming.golden) drawGlob(oc, organPose, { pass: 'gold', only: anim.slot });
      this.hardenAlpha(oc, SPRITE, SPRITE);
    }

    const sc = this.sprite.ctx;
    sc.setTransform(1, 0, 0, 1, 0, 0);
    sc.clearRect(0, 0, SPRITE, SPRITE);
    drawGlob(sc, pose, { pass: 'flesh' });
    quantize(sc, SPRITE, SPRITE, 20);
    drawGlob(sc, pose, { pass: 'gold' });
    this.hardenAlpha(sc, SPRITE, SPRITE);

    quantize(ctx, VIEW_W, VIEW_H, world.cfg.tuning.look.dither);
    ctx.imageSmoothingEnabled = false;
    if (!attached) {
      ctx.fillStyle = '#16111a';
      ctx.fillRect(VIEW_W / 2 - 1, 0, 3, Math.max(0, top + dropY + SPRITE * zoom * 0.35));
    }
    ctx.drawImage(this.sprite.canvas, left, top, SPRITE * zoom, SPRITE * zoom);
    if (showOrgan) ctx.drawImage(this.organ.canvas, left, Math.round(top + dropY), SPRITE * zoom, SPRITE * zoom);

    // The moment of the suture.
    const since = t - VAT_ANIM.attach;
    if (since >= 0 && since < 14) {
      ctx.strokeStyle = anim.rejected ? '#5e4428' : anim.graft.golden ? '#f2d568' : '#f0ead2';
      ctx.lineWidth = 3;
      for (const r of [since * 7, since * 4]) {
        ctx.beginPath();
        ctx.arc(VIEW_W / 2, 84, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  private drawEcho(world: World, fx: Fx): void {
    const ctx = this.echo.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.translate(this.offsetX, this.offsetY);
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
    // Passages are felt as a draught, even blind.
    const links = world.nodes[world.node]?.links ?? {};
    for (const id of DOORS) {
      const at = world.room.doors[id];
      if (!at || !links[id]) continue;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${0.25 + 0.15 * Math.sin(world.frame / 20)})`;
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(at.x - 10.5, at.y - 32.5, 21, 32);
      ctx.setLineDash([]);
    }
    world.room.vats.forEach((v, i) => {
      const a = fx.reveal.get(`v${i}`);
      if (!a) return;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${a})`;
      ctx.strokeRect(v.x - 13.5, v.y - 40.5, 27, 40);
      ctx.strokeRect(v.x - 16.5, v.y - 48.5, 33, 8);
    });
    for (const c of world.corpses) {
      const a = fx.reveal.get(`e${c.id}`);
      if (!a) continue;
      ctx.strokeStyle = `rgba(${PAL.echo}, ${a * 0.7})`;
      ctx.setLineDash([2, 2]);
      ctx.beginPath();
      ctx.ellipse(c.x + c.w / 2, c.y + c.h, c.w / 2 + 2, c.h, 0, Math.PI, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      if (c.progress > 0) px(ctx, `rgba(${PAL.echo}, 0.8)`, c.x, c.y - 6, Math.round(c.w * c.progress), 1);
    }
    for (const e of world.enemies) {
      const a = world.player.profile.flags.senseEnemies || e.burn > 0 ? 1 : fx.reveal.get(`e${e.id}`);
      if (!a) continue;
      ctx.strokeStyle = e.golden ? `rgba(242, 213, 104, ${a})` : `rgba(${PAL.echo}, ${a})`;
      ctx.strokeRect(Math.round(e.x) + 0.5, Math.round(e.y) + 0.5, e.w - 1, e.h - 1);
      if (e.state === 'windup') ctx.strokeRect(Math.round(e.x) - 1.5, Math.round(e.y) - 1.5, e.w + 3, e.h + 3);
    }
    // Heat is felt too: burning ground shows even to a blind body.
    for (const h of world.hazards) {
      for (let x = h.x; x < h.x + h.w; x += 3) px(ctx, `rgba(${PAL.echo}, ${0.35 + 0.3 * Math.sin(world.frame / 4 + x)})`, x, h.y + h.h - 2 - ((world.frame >> 2) + x) % 4, 1, 2);
    }
    // Psychic things are felt, not seen: always present in the dark.
    for (const pr of world.projectiles) {
      px(ctx, pr.owner === 'enemy' ? PAL.psychic : `rgb(${PAL.echo})`, pr.x + 1, pr.y + 1, pr.w - 2, pr.h - 2);
    }
    // The glob always feels its own body.
    const p = world.player;
    const pose = poseOf(world, fx);
    ctx.strokeStyle = p.state === 'hurt' ? '#fff' : `rgba(${PAL.echo}, 0.75)`;
    ctx.save();
    ctx.translate(pose.x, pose.ground);
    ctx.scale(pose.scale, pose.scale);
    ctx.translate(-pose.x, -pose.ground);
    ctx.lineWidth = 1 / pose.scale;
    ctx.beginPath();
    if (pose.ball) {
      ctx.ellipse(pose.x, pose.ground - GLOB_R, GLOB_R * pose.sx, GLOB_R * pose.sy, 0, 0, Math.PI * 2);
    } else {
      const hip = pose.standing ? pose.ground - 11 : pose.ground - 1;
      ctx.ellipse(pose.x, hip - 6, 6.5, 8, 0, 0, Math.PI * 2);
      ctx.moveTo(pose.x + pose.facing + 5, hip - 17);
      ctx.arc(pose.x + pose.facing, hip - 17, 5, 0, Math.PI * 2);
      if (pose.standing) {
        for (const i of [-3, 3]) {
          ctx.moveTo(pose.x + i, hip);
          ctx.lineTo(pose.x + i + Math.sin(pose.stride + i) * 3, pose.ground);
        }
      }
    }
    ctx.stroke();
    ctx.restore();
    const a = p.attack;
    if (a?.hitbox && attackPhase(p)?.phase === 'active') {
      const box = hitboxRect(p, p.facing, a.hitbox);
      ctx.strokeStyle = `rgba(${PAL.echo}, 0.5)`;
      ctx.strokeRect(Math.round(box.x) + 0.5, Math.round(box.y) + 0.5, box.w, box.h);
    }
    for (const pt of fx.particles) px(ctx, `rgba(${PAL.echo}, ${(pt.life / pt.max) * 0.5})`, pt.x, pt.y);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
}
