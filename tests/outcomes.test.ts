import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/sim/config';
import { damageEnemy } from '../src/sim/combat';
import { spawnEnemy } from '../src/sim/enemies';
import { emptyBody, resolveProfile } from '../src/sim/grafts';
import type { Graft } from '../src/sim/types';
import { applyGraft, rollOutcome } from '../src/sim/vat';
import { createWorld } from '../src/sim/world';
import { quietWorld, run } from './helpers';

const cfg = defaultConfig();
const profile = (slot: 'head' | 'arms' | 'legs' | 'back', graft: Graft) =>
  resolveProfile(cfg, { ...emptyBody(), [slot]: graft });

describe('graft outcomes', () => {
  it('necrosis weakens a graft, vigour strengthens it', () => {
    const dmg = (outcome: string): number =>
      profile('head', { element: 'maw', golden: false, outcome }).attacks.special!.def.damage;
    expect(dmg('necrosed')).toBeLessThan(dmg('normal'));
    expect(dmg('thriving')).toBeGreaterThan(dmg('normal'));

    const jump = (outcome: string): number => profile('legs', { element: 'legs', golden: false, outcome }).stats.jumpPower;
    expect(jump('necrosed')).toBeLessThan(1);
    expect(jump('thriving')).toBeGreaterThan(1);
    expect(profile('legs', { element: 'legs', golden: false, outcome: 'necrosed' }).flags.walk).toBe(true);
  });

  it('necrosed eyes see poorly instead of fully', () => {
    const bad = profile('head', { element: 'eyes', golden: false, outcome: 'necrosed' });
    expect(bad.fullVision).toBe(false);
    expect(bad.vision[0]).toMatchObject({ mode: 'radius' });
    expect(profile('head', { element: 'eyes', golden: false, outcome: 'thriving' }).fullVision).toBe(true);
  });

  it('a degenerate graft grows tissue that trades one thing for another', () => {
    const p = profile('head', { element: 'maw', golden: false, outcome: 'degenerate', mutation: 'tumor' });
    expect(p.stats.damageMult).toBeGreaterThan(1);
    expect(p.stats.moveSpeedMult).toBeLessThan(1);
    for (const m of Object.values(cfg.grafts.mutations)) expect(m.effects.length).toBeGreaterThanOrEqual(2);
  });

  it('rolls outcomes at the configured weights, reproducibly', () => {
    const roll = (seed: number): Record<string, number> => {
      const w = createWorld(defaultConfig(), seed);
      const counts: Record<string, number> = {};
      for (let i = 0; i < 5000; i++) {
        const g = rollOutcome(w, { element: 'eyes', golden: false });
        counts[g.outcome!] = (counts[g.outcome!] ?? 0) + 1;
        expect(Boolean(g.mutation)).toBe(g.outcome === 'degenerate');
      }
      return counts;
    };
    const counts = roll(8);
    expect(counts).toEqual(roll(8));
    const total = Object.values(cfg.grafts.outcomes).reduce((s, o) => s + o.weight, 0);
    for (const [id, o] of Object.entries(cfg.grafts.outcomes)) {
      expect(counts[id]! / 5000).toBeCloseTo(o.weight / total, 1);
    }
  });

  it('stable organs (the first creature) always take', () => {
    const w = createWorld(defaultConfig(), 2);
    for (let i = 0; i < 200; i++) {
      expect(rollOutcome(w, { element: 'legs', golden: false, stable: true }).outcome).toBe('normal');
    }
  });

  it('a rejected graft is lost and leaves the body untouched', () => {
    const w = quietWorld(1, (c) => {
      for (const [id, o] of Object.entries(c.grafts.outcomes)) o.weight = id === 'rejected' ? 1 : 0;
    });
    w.player.body.head = { element: 'maw', golden: false, outcome: 'normal' };
    w.player.inventory = [{ element: 'eyes', golden: false }];
    const r = applyGraft(w, 0, 'head')!;
    expect(r.rejected).toBe(true);
    expect(w.player.inventory).toEqual([]);
    expect(w.player.body.head?.element).toBe('maw');
  });
});

describe('sight comes early', () => {
  it('the first fighter killed gives eyes, the next ones roll normally', () => {
    const w = quietWorld(1, (c) => {
      c.tuning.drops.firstKillGivesRoomDrop = true;
      c.tuning.drops.baseChance = 0;
    });
    const a = spawnEnemy(w, 'rampant', 300, 200, false);
    const b = spawnEnemy(w, 'crieur', 400, 200, false);
    run(w, 30);
    damageEnemy(w, a, 999, { x: 0, y: 0 }, 0);
    damageEnemy(w, b, 999, { x: 0, y: 0 }, 0);
    expect(w.corpses.map((c) => c.loot.map((g) => g.element))).toEqual([['eyes'], []]);
  });
});
