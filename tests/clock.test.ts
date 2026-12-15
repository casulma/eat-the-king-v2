import { describe, expect, it } from 'vitest';
import { clockProgress, totalTolls } from '../src/sim/clock';
import { defaultConfig } from '../src/sim/config';
import type { World } from '../src/sim/types';
import { createWorld, stepWorld } from '../src/sim/world';
import { calm, input, run } from './helpers';

function world(seed = 3): World {
  const cfg = calm(defaultConfig());
  cfg.tuning.room.carcassFallSeconds = 1e9;
  cfg.tuning.clock.bellSeconds = 2;
  cfg.tuning.clock.huntWaveSeconds = 1;
  for (const room of Object.values(cfg.level.rooms)) room.enemies = [];
  // Reinforcements that stand still and never attack, so that the clock is the only actor.
  for (const def of Object.values(cfg.enemies)) {
    def.aggroRange = 0;
    def.speed = 0;
  }
  return createWorld(cfg, seed);
}
function leavePit(w: World): void {
  run(w, 30);
  const at = w.room.doors.exit!;
  w.player.x = at.x - w.player.w / 2;
  run(w, 2);
  stepWorld(w, input({ interact: true }));
  stepWorld(w, input());
  expect(w.node).toBe(1);
}
const size = (wave: { count: number }[]): number => wave.reduce((n, s) => n + s.count, 0);

describe('the bell', () => {
  it('does not run in the pit, starts on leaving it', () => {
    const w = world();
    run(w, 600);
    expect(w.clock.running).toBe(false);
    expect(w.clock.tolls).toBe(0);
    leavePit(w);
    run(w, 10);
    expect(w.clock.running).toBe(true);
    expect(clockProgress(w)).toBeGreaterThan(0);
  });

  it('rings at fixed intervals and each toll drops its wave into the room, inside the walls', () => {
    const w = world();
    leavePit(w);
    const span = w.cfg.tuning.clock.bellSeconds * 60;
    const plan = w.cfg.level.plan;
    let expected = 0;
    for (let toll = 1; toll <= plan.tolls.length; toll++) {
      let rung = false;
      for (let i = 0; i < span + 2 && !rung; i++) {
        stepWorld(w, input());
        rung = w.events.some((e) => e.type === 'bell' && e.toll === toll && !e.last);
      }
      expect(rung, `toll ${toll}`).toBe(true);
      expected += size(plan.tolls[toll - 1]!);
      expect(w.enemies).toHaveLength(expected);
    }
    for (const e of w.enemies) {
      expect(e.x).toBeGreaterThanOrEqual(0);
      expect(e.x + e.w).toBeLessThanOrEqual(w.room.width);
      expect(Math.abs(e.x + e.w / 2 - (w.player.x + w.player.w / 2))).toBeGreaterThan(40);
    }
  });

  it('without a boss, after the last toll the remains keep falling', () => {
    const w = world();
    w.cfg.level.plan.boss = undefined;
    leavePit(w);
    const t = w.cfg.tuning.clock;
    const total = totalTolls(w);
    let last = false;
    for (let i = 0; i < total * t.bellSeconds * 60 + 5; i++) {
      stepWorld(w, input());
      if (w.events.some((e) => e.type === 'bell' && e.last)) last = true;
    }
    expect(last).toBe(true);
    expect(w.clock.tolls).toBe(total);
    const before = w.enemies.length;
    run(w, t.huntWaveSeconds * 60 * 2 + 2);
    expect(w.enemies.length).toBe(before + 2 * size(w.cfg.level.plan.huntWave));
    expect(w.clock.tolls).toBe(total);
  });

  it('stops while a vat menu is open, and can be switched off', () => {
    const w = world();
    leavePit(w);
    run(w, 30);
    const frame = w.clock.frame;
    w.mode = 'vat';
    run(w, 100);
    expect(w.clock.frame).toBe(frame);
    w.mode = 'play';
    w.cfg.tuning.clock.enabled = false;
    run(w, 600);
    expect(w.clock.frame).toBe(frame);
    expect(w.enemies).toHaveLength(0);
  });

  it('is the same run for the same seed', () => {
    const play = (): string => {
      const w = world(9);
      leavePit(w);
      run(w, 500);
      return w.enemies.map((e) => `${e.type}@${Math.round(e.x)}`).join(',');
    };
    expect(play()).toBe(play());
  });
});
