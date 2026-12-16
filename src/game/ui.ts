import { getEnemyDef } from '../sim/config';
import { describeCell } from '../sim/grafts';
import { hitboxRect } from '../sim/physics';
import { attackPhase } from '../sim/player';
import { SLOTS } from '../sim/types';
import type { Rect, World } from '../sim/types';
import { bossCore, livingLimbs } from '../sim/boss';
import { clockProgress, totalTolls } from '../sim/clock';
import { nearbyDoor } from '../sim/level';
import { nearbyVat } from '../sim/vat';
import type { Fx } from './fx';
import { INTRO_CAPTIONS } from './intro';
import { graftName } from './menu';
import type { VatMenu } from './menu';
import { PAL, UI_H, UI_K, UI_W, VAT_ANIM } from './render';
import type { Renderer } from './render';

const MONO = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
const SERIF = '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, "DejaVu Serif", serif';

/** Draws crisp text and boxes over the low-resolution game, in game-pixel coordinates. */
export class Ui {
  private s = 1;
  private font = SERIF;
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  begin(scale: number): void {
    this.s = scale;
  }

  text(str: string, x: number, y: number, color: string = PAL.white, size = 7, align: CanvasTextAlign = 'left'): void {
    const ctx = this.ctx;
    ctx.font = `${Math.round(size * this.s)}px ${this.font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillText(str, Math.round(x * this.s) + 1, Math.round(y * this.s) + 1);
    ctx.fillStyle = color;
    ctx.fillText(str, Math.round(x * this.s), Math.round(y * this.s));
  }

  wrap(str: string, x: number, y: number, maxWidth: number, color: string, size = 7): number {
    const ctx = this.ctx;
    ctx.font = `${Math.round(size * this.s)}px ${this.font}`;
    let line = '';
    let cy = y;
    for (const word of str.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth * this.s && line) {
        this.text(line, x, cy, color, size);
        line = word;
        cy += size + 3;
      } else line = next;
    }
    if (line) this.text(line, x, cy, color, size);
    return cy + size + 3;
  }

  box(r: Rect, fill: string | null, stroke: string | null): void {
    const ctx = this.ctx;
    const s = this.s;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(r.x * s, r.y * s, r.w * s, r.h * s);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1, Math.round(s / 3));
      ctx.strokeRect(r.x * s, r.y * s, r.w * s, r.h * s);
    }
  }

  intro(t: number, waiting = false): void {
    const ctx = this.ctx;
    if (waiting) {
      this.box({ x: 0, y: UI_H / 2 - 30, w: UI_W, h: 56 }, 'rgba(5,4,6,0.7)', null);
      this.text('Eat the King', UI_W / 2, UI_H / 2 - 22, PAL.bone, 18, 'center');
      this.text('Espace / A : commencer', UI_W / 2, UI_H / 2 + 8, '#8a8090', 8, 'center');
      return;
    }
    for (const c of INTRO_CAPTIONS) {
      if (t < c.from || t >= c.to) continue;
      ctx.globalAlpha = Math.min(1, (t - c.from) / 25, (c.to - t) / 25);
      this.box({ x: 0, y: UI_H - 52, w: UI_W, h: 30 }, 'rgba(5,4,6,0.7)', null);
      this.text(c.text, UI_W / 2, UI_H - 44, PAL.bone, 11, 'center');
      ctx.globalAlpha = 1;
    }
    this.text('Espace / A : passer', UI_W - 8, UI_H - 12, '#4a4450', 6, 'right');
  }

  /** The rooms of the run: the spine left to right, detours hanging under the room they leave from. */
  map(world: World): void {
    const spine: number[] = [];
    for (let i: number | undefined = 0; i !== undefined && i >= 0 && !spine.includes(i); i = world.nodes[i]?.links.exit?.to) spine.push(i);
    const x0 = UI_W - 10 - spine.length * 11;
    const y = 22;
    this.text(world.cfg.level.name, UI_W - 8, 8, '#8a8090', 6, 'right');
    const cell = (index: number, x: number, cy: number, gold: boolean): void => {
      const node = world.nodes[index];
      if (!node) return;
      const here = index === world.node;
      const vat = node.visited && world.cfg.level.rooms[node.room]?.vats.length;
      const seen = gold ? PAL.gold : vat ? PAL.bile : '#574a52';
      this.box({ x, y: cy, w: 7, h: 7 }, here ? PAL.bone : node.visited ? seen : PAL.void, here ? PAL.white : gold ? '#7a5a14' : '#3f3540');
    };
    spine.forEach((index, col) => {
      const x = x0 + col * 11;
      if (col > 0) this.box({ x: x - 4, y: y + 3, w: 4, h: 1 }, '#3f3540', null);
      cell(index, x, y, false);
      const branch = world.nodes[index]?.links.branch;
      if (!branch) return;
      this.box({ x: x + 3, y: y + 7, w: 1, h: 4 }, '#3f3540', null);
      if (branch.sealed) this.box({ x: x + 1, y: y + 11, w: 5, h: 5 }, '#4f1622', PAL.flesh);
      else if (world.nodes[branch.to]?.room === world.cfg.level.plan.boss) {
        const here = branch.to === world.node;
        this.box({ x: x + 1, y: y + 11, w: 5, h: 5 }, here ? PAL.bone : world.boss?.defeated ? '#574a52' : '#4f1622', PAL.flesh);
      } else cell(branch.to, x, y + 11, true);
    });
  }

  /** The King's meal: one mark per toll, and the time left before the next. */
  clock(world: World): void {
    const t = world.cfg.tuning.clock;
    if (!t.enabled || !world.clock.running) return;
    const total = totalTolls(world);
    const rung = world.clock.tolls;
    const k = clockProgress(world);
    const hunting = rung >= total;
    const left = (1 - k) * t.bellSeconds;
    const warn = !hunting && left <= t.warningSeconds && (world.frame >> 3) % 2 === 0;
    const w = 64;
    const x0 = 292;
    for (let i = 0; i < total; i++) {
      const x = x0 + i * (w / total) + (w / total - 6) / 2;
      const lit = i < rung || (i === rung && warn);
      this.box({ x, y: 8, w: 6, h: 6 }, lit ? (i === total - 1 ? PAL.flesh : PAL.bone) : PAL.void, i === total - 1 ? PAL.flesh : PAL.stoneEdge);
    }
    this.box({ x: x0, y: 17, w, h: 3 }, PAL.void, PAL.stoneEdge);
    if (hunting) this.box({ x: x0, y: 17, w, h: 3 }, (world.frame >> 4) % 2 ? PAL.flesh : '#4f1622', null);
    else this.box({ x: x0, y: 17, w: w * k, h: 3 }, warn ? PAL.flesh : PAL.bone, null);
  }

  hud(world: World, fx: Fx, renderer: Renderer): void {
    const p = world.player;
    this.box({ x: 8, y: 8, w: 102, h: 7 }, PAL.void, PAL.stoneEdge);
    this.box({ x: 9, y: 9, w: Math.max(0, (100 * p.hp) / p.maxHp), h: 5 }, PAL.flesh, null);
    this.text(`${Math.ceil(p.hp)}/${p.maxHp}`, 114, 8, PAL.white, 6);
    this.text(`Ichor ${p.ichor}`, 160, 8, PAL.bile, 6);
    if (p.profile.stature > 0) this.text(`Stature ${p.profile.stature}`, 210, 8, PAL.bone, 6);

    let y = 20;
    for (const slot of SLOTS) {
      const g = p.body[slot];
      const label = g ? describeCell(world.cfg, g, slot).name : '—';
      this.text(`${world.cfg.grafts.slots[slot]}`, 8, y, '#6d6474', 6);
      this.text(label, 40, y, g?.golden ? PAL.gold : PAL.bone, 6);
      y += 9;
    }
    if (p.inventory.length > 0) {
      this.text(`Sac : ${p.inventory.map((g) => graftName(world, g)).join(', ')}`, 8, y + 2, PAL.bile, 6);
    }

    const atk = p.profile.attacks;
    const hint = (key: string, button: 'attack' | 'special'): string => {
      const def = atk[button]?.def;
      if (!def) return `${key} —`;
      const cd = p.cooldowns[button];
      const tag = cd > 0 ? ` (${(cd / 60).toFixed(1)} s)` : def.channel ? ' (maintenir)' : def.combo?.length ? ' ×3' : '';
      return `${key} ${def.name}${tag}`;
    };
    const hints = [
      hint('J', 'attack'),
      hint('K', 'special'),
      'L Esquive',
      p.profile.stats.jumpPower > 0 ? 'Espace Saut' : '',
    ].filter(Boolean);
    this.text(hints.join('   '), 8, UI_H - 12, '#8a8090', 6);
    this.text('F1 debug   F2 réglages', UI_W - 8, UI_H - 12, '#4a4450', 6, 'right');

    fx.toasts.forEach((t, i) => {
      this.text(t.text, UI_W / 2, 34 + i * 11, t.gold ? PAL.gold : PAL.white, 8, 'center');
    });
    for (const t of fx.texts) {
      this.text(t.text, (t.x + renderer.offsetX) * UI_K, (t.y + renderer.offsetY) * UI_K, t.color, 7, 'center');
    }

    if (world.mode === 'play') {
      const vat = world.room.vats[nearbyVat(world)];
      if (vat) this.text('E  Cuve', (vat.x + renderer.offsetX) * UI_K, (vat.y - 64 + renderer.offsetY) * UI_K, PAL.bile, 8, 'center');
      const door = vat ? null : nearbyDoor(world);
      const at = door ? world.room.doors[door.id] : null;
      if (door && at) {
        const label = door.link.sealed ? 'Scellé' : door.id === 'entry' ? 'E  Revenir' : 'E  Passage';
        this.text(label, (at.x + renderer.offsetX) * UI_K, (at.y - 56 + renderer.offsetY) * UI_K, door.link.sealed ? PAL.flesh : PAL.bone, 8, 'center');
      }
      this.map(world);
      this.clock(world);
    }
    const core = bossCore(world);
    if (core && world.mode === 'play') {
      const w = 220;
      const x = UI_W / 2 - w / 2;
      const y = UI_H - 30;
      this.text(world.cfg.enemies[core.type]?.name ?? '', UI_W / 2, y - 10, PAL.bone, 8, 'center');
      this.box({ x, y, w, h: 5 }, PAL.void, PAL.stoneEdge);
      this.box({ x: x + 1, y: y + 1, w: Math.max(0, ((w - 2) * core.hp) / core.maxHp), h: 3 }, PAL.flesh, null);
      const specs = world.cfg.enemies[core.type]?.limbs ?? [];
      const alive = livingLimbs(world);
      specs.forEach((spec, i) => {
        const limb = alive.find((l) => l.type === spec.type);
        const lx = x + i * (w / specs.length);
        const lw = w / specs.length - 4;
        this.box({ x: lx + 2, y: y + 7, w: lw, h: 2 }, PAL.void, null);
        if (limb) this.box({ x: lx + 2, y: y + 7, w: (lw * limb.hp) / limb.maxHp, h: 2 }, limb.golden ? PAL.gold : PAL.bone, null);
      });
    }
    if (world.cleared && world.mode === 'play') {
      this.box({ x: 0, y: UI_H / 2 - 26, w: UI_W, h: 44 }, 'rgba(5,4,6,0.75)', null);
      this.text('Le Charnier est derrière vous.', UI_W / 2, UI_H / 2 - 20, PAL.bone, 12, 'center');
      this.text("La suite du puits n'est pas encore creusée.   R : nouvelle descente", UI_W / 2, UI_H / 2, '#8a8090', 7, 'center');
    }
    if (world.mode === 'dead') {
      this.box({ x: 0, y: 0, w: UI_W, h: UI_H }, 'rgba(0,0,0,0.55)', null);
      this.text('Vous retournez à la boue.', UI_W / 2, UI_H / 2 - 8, PAL.flesh, 12, 'center');
    }
  }

  vatMenu(world: World, menu: VatMenu): void {
    if (menu.stage === 'anim' && menu.anim) {
      this.box({ x: 0, y: UI_H - 66, w: UI_W, h: 66 }, 'rgba(5,4,6,0.78)', null);
      if (menu.anim.t >= VAT_ANIM.reveal) {
        const color = menu.anim.rejected ? '#a84050' : menu.anim.graft.golden ? PAL.gold : PAL.white;
        this.text(menu.message, UI_W / 2, UI_H - 58, color, 10, 'center');
        if (menu.detail) this.text(menu.detail, UI_W / 2, UI_H - 42, PAL.bone, 8, 'center');
        this.text('Entrée pour continuer', UI_W / 2, UI_H - 16, '#6d6474', 6, 'center');
      } else {
        this.text('La cuve travaille…', UI_W / 2, UI_H - 30, PAL.bile, 8, 'center');
      }
      return;
    }
    const panel = { x: 70, y: 34, w: 340, h: 202 };
    this.box({ x: 0, y: 0, w: UI_W, h: UI_H }, 'rgba(0,0,0,0.6)', null);
    this.box(panel, 'rgba(10,12,8,0.96)', PAL.bile);
    this.text(menu.title(world), panel.x + 12, panel.y + 10, PAL.bile, 10);
    if (menu.message) this.text(menu.message, panel.x + 12, panel.y + 26, PAL.bone, 7);

    const rows = menu.rows(world);
    let y = panel.y + 42;
    rows.forEach((row, i) => {
      const selected = i === menu.cursor;
      if (selected) this.box({ x: panel.x + 8, y: y - 2, w: panel.w - 16, h: 12 }, 'rgba(111,143,58,0.22)', null);
      const color = row.disabled ? '#4a4450' : row.gold ? PAL.gold : selected ? PAL.white : PAL.bone;
      this.text(`${selected ? '›' : ' '} ${row.label}`, panel.x + 12, y, color, 8);
      y += 13;
    });

    const detail = rows[menu.cursor]?.detail;
    if (detail) this.wrap(detail, panel.x + 12, panel.y + panel.h - 44, panel.w - 24, PAL.white, 7);
    this.text('↑↓ choisir   Entrée / J valider   L / Échap retour', panel.x + 12, panel.y + panel.h - 13, '#6d6474', 6);
  }

  /** Debug overlay: hitboxes, character state, frame rate. */
  debug(world: World, renderer: Renderer, fps: number, stepsPerSecond: number): void {
    this.font = MONO;
    const ox = renderer.offsetX;
    const oy = renderer.offsetY;
    const rect = (r: Rect, color: string): void =>
      this.box({ x: (r.x + ox) * UI_K, y: (r.y + oy) * UI_K, w: r.w * UI_K, h: r.h * UI_K }, null, color);
    for (const s of world.room.solids) rect(s, 'rgba(120,120,140,0.5)');
    const p = world.player;
    rect(p, p.iframes > 0 || (p.state === 'dodge' && p.stateFrame < world.cfg.tuning.dodge.iframes) ? '#4fd0ff' : '#5dff7a');
    const a = p.attack;
    if (p.state === 'attack' && a?.hitbox) {
      const active = attackPhase(p)?.phase === 'active';
      rect(hitboxRect(p, p.facing, a.hitbox), active ? '#ff3030' : 'rgba(255,220,80,0.6)');
    }
    for (const e of world.enemies) {
      rect(e, '#ff9a3c');
      const ea = getEnemyDef(world.cfg, e.type).attack;
      if (ea?.hitbox && (e.state === 'strike' || e.state === 'windup')) {
        rect(hitboxRect(e, e.facing, ea.hitbox), e.state === 'strike' ? '#ff3030' : 'rgba(255,220,80,0.6)');
      }
      this.text(`${e.state} ${e.hp}`, (e.x + ox + e.w / 2) * UI_K, (e.y - 20 + oy) * UI_K, '#ff9a3c', 5, 'center');
    }
    for (const c of world.corpses) rect(c, '#b06cff');
    for (const pr of world.projectiles) rect(pr, '#ff40ff');
    for (const v of world.room.vats) {
      const range = world.cfg.tuning.vat.interactRange;
      rect({ x: v.x - range, y: v.y - 24, w: range * 2, h: 24 }, 'rgba(111,143,58,0.6)');
    }

    const b = p.buffers;
    const lines = [
      `${fps.toFixed(0)} img/s   ${stepsPerSecond.toFixed(0)} pas/s   image ${world.frame}   graine ${world.seed}`,
      `état ${p.state}:${p.stateFrame}${p.attackId ? ` (${p.attackId})` : ''}   sol ${p.grounded ? 'oui' : 'non'}   coyote ${p.coyote}`,
      `pos ${p.x.toFixed(1)}, ${p.y.toFixed(1)}   vit ${p.vx.toFixed(0)}, ${p.vy.toFixed(0)}`,
      `tampons saut ${b.jump} att ${b.attack} spé ${b.special} esq ${b.dodge}   invuln ${p.iframes}   hitstop ${world.hitstop}`,
      `ennemis ${world.enemies.length}   cadavres ${world.corpses.length}   projectiles ${world.projectiles.length}`,
    ];
    this.box({ x: UI_W - 232, y: 4, w: 228, h: lines.length * 8 + 4 }, 'rgba(0,0,0,0.7)', null);
    lines.forEach((line, i) => this.text(line, UI_W - 229, 6 + i * 8, '#9dff9d', 5.5));
    this.font = SERIF;
  }
}
