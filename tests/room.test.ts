import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/sim/config';
import type { InputFrame, World } from '../src/sim/types';
import { applyGraft, closeVat, nearbyVat } from '../src/sim/vat';
import { createWorld, stepWorld } from '../src/sim/world';
import { calm, input, run } from './helpers';

function until(w: World, cond: () => boolean, frame: Partial<InputFrame>, max = 1200): void {
  for (let i = 0; i < max && !cond(); i++) stepWorld(w, input(frame));
  expect(cond()).toBe(true);
}

describe('the first room', () => {
  it('plays out: a creature falls and dies, the glob eats it, grafts, walks and bites', () => {
    const w = createWorld(calm(defaultConfig()), 123);
    expect(w.enemies.map((e) => [e.type, e.golden])).toEqual([
      ['rampant', false],
      ['crieur', false],
    ]);

    // The creature falls from the sky and dies on impact.
    until(w, () => w.corpses.some((c) => c.type === 'carcass' && c.grounded), {});
    const corpse = w.corpses[0]!;
    expect(corpse.loot.map((g) => g.element)).toEqual(['eyes', 'legs', 'maw']);

    // The glob rolls onto it and absorbs it slowly.
    const target = corpse.x + corpse.w / 2;
    for (let i = 0; i < 1500 && w.player.inventory.length < 3; i++) {
      const diff = target - (w.player.x + w.player.w / 2);
      stepWorld(w, input({ moveX: Math.abs(diff) > 6 ? Math.sign(diff) : 0 }));
    }
    expect(w.player.inventory).toHaveLength(3);
    expect(w.corpses).toHaveLength(0);

    // It rolls to the vat and opens it.
    until(w, () => nearbyVat(w) >= 0, { moveX: 1 });
    until(w, () => w.player.grounded && Math.abs(w.player.vx) < 1, {});
    expect(nearbyVat(w)).toBeGreaterThanOrEqual(0);
    stepWorld(w, input({ interact: true }));
    expect(w.mode).toBe('vat');
    const frame = w.frame;
    run(w, 30, { moveX: 1 });
    expect(w.frame).toBe(frame); // paused while grafting

    applyGraft(w, 1, 'legs');
    applyGraft(w, 1, 'jaw');
    closeVat(w);
    expect(w.player.profile.flags.walk).toBe(true);

    // Legs: jump. Maw: bite.
    stepWorld(w, input());
    stepWorld(w, input({ jump: true }));
    expect(w.player.vy).toBeLessThan(0);
    until(w, () => w.player.grounded, {});
    stepWorld(w, input({ special: true }));
    expect(w.player.attackId).toBe('bite');
  });

  it('is deterministic: same seed and inputs, same world', () => {
    const play = (seed: number): string => {
      const w = createWorld(defaultConfig(), seed);
      for (let i = 0; i < 1500; i++) {
        stepWorld(w, input({ moveX: i % 400 < 300 ? 1 : -1, attack: i % 45 === 0, dodge: i % 130 === 0 }));
      }
      return JSON.stringify({ ...w, cfg: null });
    };
    expect(play(5)).toBe(play(5));
  });

  it('a room marked as respawning sends a new wave from the sky once it is emptied', () => {
    const w = createWorld(defaultConfig(), 1);
    w.enemies = [];
    run(w, w.cfg.tuning.room.respawnSeconds * 60 + 5);
    expect(w.enemies.filter((e) => e.type !== 'carcass')).toHaveLength(0);
    w.room.respawns = true;
    run(w, w.cfg.tuning.room.respawnSeconds * 60 + 5);
    expect(w.enemies.filter((e) => e.type !== 'carcass')).toHaveLength(2);
  });
});
