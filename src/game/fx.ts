import { DT } from '../sim/physics';
import type { GameEvent, Rect, World } from '../sim/types';

export interface Pulse {
  x: number;
  y: number;
  r: number;
  max: number;
}
export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  gravity: number;
}
export interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}
export interface EchoChunk {
  key: string;
  cx: number;
  cy: number;
  /** Segments [x1, y1, x2, y2] on the boundary of the solid. */
  edges: [number, number, number, number][];
}

const CHUNK = 16;

function buildChunks(solids: readonly Rect[]): EchoChunk[] {
  const chunks: EchoChunk[] = [];
  solids.forEach((s, i) => {
    const nx = Math.ceil(s.w / CHUNK);
    const ny = Math.ceil(s.h / CHUNK);
    for (let ix = 0; ix < nx; ix++) {
      for (let iy = 0; iy < ny; iy++) {
        const x1 = s.x + ix * CHUNK;
        const y1 = s.y + iy * CHUNK;
        const x2 = Math.min(x1 + CHUNK, s.x + s.w);
        const y2 = Math.min(y1 + CHUNK, s.y + s.h);
        const edges: EchoChunk['edges'] = [];
        if (iy === 0) edges.push([x1, y1, x2, y1]);
        if (iy === ny - 1) edges.push([x1, y2, x2, y2]);
        if (ix === 0) edges.push([x1, y1, x1, y2]);
        if (ix === nx - 1) edges.push([x2, y1, x2, y2]);
        if (edges.length > 0) {
          chunks.push({ key: `s${i}_${ix}_${iy}`, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, edges });
        }
      }
    }
  });
  return chunks;
}

/** Cosmetic state derived from simulation events. Never feeds back into the simulation. */
export class Fx {
  pulses: Pulse[] = [];
  reveal = new Map<string, number>();
  particles: Particle[] = [];
  texts: FloatText[] = [];
  toasts: { text: string; life: number; gold: boolean }[] = [];
  shake = 0;
  rollAngle = 0;
  chunks: EchoChunk[] = [];
  private chunkSource = '';
  private pulseTimer = 0;

  reset(): void {
    this.pulses = [];
    this.reveal.clear();
    this.particles = [];
    this.texts = [];
    this.shake = 0;
    this.pulseTimer = 0;
  }

  toast(text: string, gold = false): void {
    this.toasts.push({ text, life: 240, gold });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  private burst(x: number, y: number, count: number, color: string, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const max = 18 + Math.random() * 22;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: max, max, color, gravity: 500 });
    }
  }

  private onEvent(e: GameEvent, world: World, elementName: (id: string) => string): void {
    const echo = world.cfg.tuning.echo;
    const pulse = (x: number, y: number, scale: number): void => {
      this.pulses.push({ x, y, r: 0, max: echo.eventRadius * scale });
    };
    switch (e.type) {
      case 'hit':
        if (e.dot) {
          this.texts.push({ x: e.x, y: e.y - 8, text: String(Math.round(e.damage)), life: 30, color: '#86a043' });
          break;
        }
        this.shake = Math.max(this.shake, e.heavy ? 6 : 3);
        this.burst(e.x, e.y, e.heavy ? 14 : 7, e.target === 'player' ? '#b8475a' : '#6e1f2c', e.heavy ? 190 : 130);
        this.texts.push({ x: e.x, y: e.y - 8, text: String(Math.round(e.damage)), life: 40, color: e.target === 'player' ? '#ff8a8a' : '#e8e0d0' });
        pulse(e.x, e.y, 1);
        break;
      case 'death':
        this.shake = Math.max(this.shake, 5);
        this.burst(e.x, e.y, 18, e.golden ? '#e2b33c' : '#6e1f2c', 200);
        pulse(e.x, e.y, 1.4);
        break;
      case 'playerDeath':
        this.shake = 10;
        this.burst(e.x, e.y, 40, '#8c3b4a', 240);
        break;
      case 'impact':
        this.shake = Math.max(this.shake, 7);
        this.burst(e.x, e.y, 12, '#3a3140', 150);
        pulse(e.x, e.y, 2.2);
        break;
      case 'land':
        this.burst(e.x, e.y, 4, '#3a3140', 60);
        pulse(e.x, e.y, 0.6);
        break;
      case 'windup':
        pulse(e.x, e.y, 0.7);
        break;
      case 'attack':
        if (e.by === 'enemy') pulse(e.x, e.y, 1);
        break;
      case 'bell':
        this.shake = Math.max(this.shake, e.last ? 9 : 5);
        this.toast(e.last ? 'Dernier coup de cloche.' : `La cloche sonne : le Roi mange. Des restes tombent. (${e.toll})`);
        pulse(world.player.x, world.player.y, 4);
        break;
      case 'sever':
        this.shake = Math.max(this.shake, 9);
        this.burst(e.x, e.y, 26, e.golden ? '#e2b33c' : '#6e1f2c', 230);
        this.toast(`${e.name} tranché${e.name.startsWith('Gr') || e.name.startsWith('Gu') ? 'e' : ''}. Mangez-le.`, e.golden);
        pulse(e.x, e.y, 2);
        break;
      case 'bossArrives':
        this.shake = 10;
        this.toast('La Trieuse a quitté sa table. Elle vient vous chercher.');
        break;
      case 'bossDeath':
        this.shake = 14;
        this.burst(e.x, e.y, 60, '#6e1f2c', 280);
        this.toast('La Trieuse est morte. Mangez-la.');
        pulse(e.x, e.y, 4);
        break;
      case 'levelCleared':
        this.shake = 6;
        this.toasts = this.toasts.filter((t) => t.text !== 'Mangé. Rien à en tirer.');
        this.toast('La Trieuse est en vous.');
        break;
      case 'block':
        this.burst(e.x, e.y, 6, '#a39684', 150);
        this.texts.push({ x: e.x, y: e.y - 16, text: 'Coque', life: 30, color: '#a39684' });
        pulse(e.x, e.y, 0.8);
        break;
      case 'ignite':
        this.burst(e.x, e.y, 8, '#86a043', 110);
        if (e.target === 'player') this.toast('Vous brûlez. Esquivez pour étouffer les flammes.');
        break;
      case 'puddle':
        this.burst(e.x, e.y, 10, '#4f6b2a', 120);
        pulse(e.x, e.y, 0.8);
        break;
      case 'room':
        this.particles = [];
        this.toast(e.name);
        break;
      case 'doorRefused':
        this.toast(e.reason === 'sealed' ? 'Scellé. Quelque chose trie, derrière.' : 'Pas tant qu’ils vivent.');
        break;
      case 'eat':
        this.burst(e.x, e.y, 10, '#6f8f3a', 90);
        if (e.loot.length === 0) this.toast('Mangé. Rien à en tirer.');
        for (const g of e.loot) this.toast(`+ ${elementName(g.element)}${g.golden ? ' doré' : ''}`, g.golden);
        break;
      default:
        break;
    }
  }

  /** Called once per simulation step, after `stepWorld`. */
  step(world: World, elementName: (id: string) => string): void {
    for (const e of world.events) this.onEvent(e, world, elementName);
    for (const t of this.toasts) t.life--;
    this.toasts = this.toasts.filter((t) => t.life > 0);
    if (world.mode === 'vat' || world.hitstop > 0) return;

    const source = JSON.stringify(world.room.solids);
    if (source !== this.chunkSource) {
      this.chunkSource = source;
      this.chunks = buildChunks(world.room.solids);
    }

    const echo = world.cfg.tuning.echo;
    const p = world.player;
    if (!p.profile.flags.walk) this.rollAngle += (p.vx * DT) / 7;
    if (p.state !== 'dead' && ++this.pulseTimer >= echo.periodSeconds * 60) {
      this.pulseTimer = 0;
      this.pulses.push({ x: p.x + p.w / 2, y: p.y + p.h / 2, r: 0, max: echo.maxRadius });
    }

    const fade = 1 / Math.max(1, echo.fadeSeconds * 60);
    for (const [key, value] of this.reveal) {
      if (value - fade <= 0) this.reveal.delete(key);
      else this.reveal.set(key, value - fade);
    }

    const targets: { key: string; x: number; y: number }[] = this.chunks.map((c) => ({ key: c.key, x: c.cx, y: c.cy }));
    for (const e of world.enemies) targets.push({ key: `e${e.id}`, x: e.x + e.w / 2, y: e.y + e.h / 2 });
    for (const c of world.corpses) targets.push({ key: `e${c.id}`, x: c.x + c.w / 2, y: c.y + c.h / 2 });
    world.room.vats.forEach((v, i) => targets.push({ key: `v${i}`, x: v.x, y: v.y - 14 }));

    const grow = echo.speed * DT;
    for (const pulse of this.pulses) {
      const prev = pulse.r;
      pulse.r += grow;
      const strength = 1 - 0.5 * (pulse.r / pulse.max);
      for (const t of targets) {
        const d = Math.hypot(t.x - pulse.x, t.y - pulse.y);
        if (d >= prev && d < pulse.r) this.reveal.set(t.key, Math.max(this.reveal.get(t.key) ?? 0, strength));
      }
    }
    this.pulses = this.pulses.filter((pl) => pl.r < pl.max);

    for (const pt of this.particles) {
      pt.vy += pt.gravity * DT;
      pt.x += pt.vx * DT;
      pt.y += pt.vy * DT;
      pt.life--;
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    for (const t of this.texts) {
      t.y -= 0.4;
      t.life--;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    this.shake = Math.max(0, this.shake - 0.5);
  }
}
