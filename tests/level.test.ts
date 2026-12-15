import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/sim/config';
import { buildLevel, nearbyDoor } from '../src/sim/level';
import { Rng } from '../src/sim/rng';
import type { DoorId, World } from '../src/sim/types';
import { createWorld, stepWorld } from '../src/sim/world';
import { calm, input, quietWorld, run } from './helpers';

function goTo(w: World, door: DoorId): void {
  const at = w.room.doors[door]!;
  w.player.x = at.x - w.player.w / 2;
  w.player.y = at.y - w.player.h;
  run(w, 3);
  stepWorld(w, input({ interact: true }));
  stepWorld(w, input());
}

describe('level layout', () => {
  const cfg = defaultConfig();
  const layout = (seed: number): string[] => buildLevel(cfg, Rng.fromSeed(seed)).map((n) => n.room);

  it('is the same for the same seed and varies with it', () => {
    expect(layout(5)).toEqual(layout(5));
    const seen = new Set(Array.from({ length: 30 }, (_, seed) => layout(seed).join('>')));
    expect(seen.size).toBeGreaterThan(5);
  });

  it('always starts in the pit, has every planned room once, and never opens on the vat room', () => {
    const plan = cfg.level.plan;
    for (let seed = 0; seed < 200; seed++) {
      const rooms = layout(seed);
      expect(rooms[0]).toBe(plan.start);
      expect(rooms.length).toBe(1 + plan.combatCount + 3);
      expect(rooms[rooms.length - 2]).toBe(plan.boss);
      expect(rooms[rooms.length - 1]).toBe(plan.golden);
      expect(new Set(rooms).size).toBe(rooms.length);
      expect(rooms.indexOf(plan.vat)).toBeGreaterThan(1);
      for (const id of rooms.slice(1, -2)) expect(id === plan.vat || plan.combat.includes(id)).toBe(true);
    }
  });

  it('links every door both ways, onto doors that exist', () => {
    for (let seed = 0; seed < 50; seed++) {
      const nodes = buildLevel(cfg, Rng.fromSeed(seed));
      let sealed = 0;
      nodes.forEach((n, i) => {
        for (const [id, link] of Object.entries(n.links)) {
          expect(cfg.level.rooms[n.room]!.doors[id as DoorId], `${n.room}.${id}`).toBeDefined();
          if (link.sealed) {
            sealed++;
            continue;
          }
          const back = nodes[link.to]!.links[link.door]!;
          expect(back.to).toBe(i);
          expect(back.door).toBe(id);
        }
      });
      expect(sealed).toBe(0);
    }
  });
});

describe('walking between rooms', () => {
  it('goes through, spawns the room once, and comes back to the door it left by', () => {
    const w = createWorld(calm(defaultConfig()), 3);
    w.cfg.tuning.room.carcassFallSeconds = 1e9;
    run(w, 30);
    const pitEnemies = w.enemies.length;
    expect(nearbyDoor(w)).toBeNull();
    goTo(w, 'exit');
    expect(w.node).toBe(1);
    expect(w.room).toBe(w.cfg.level.rooms[w.nodes[1]!.room]);
    const entry = w.room.doors.entry!;
    expect(w.player.x + w.player.w / 2).toBeCloseTo(entry.x);
    const here = w.enemies.length;
    expect(here).toBe(w.room.enemies.reduce((n, spec) => n + (spec.count ?? 1), 0));
    expect(w.enemies.every((e) => e.x >= 0 && e.x <= w.room.width)).toBe(true);

    w.enemies.pop();
    goTo(w, 'entry');
    expect(w.node).toBe(0);
    expect(w.enemies.length).toBe(pitEnemies);
    expect(w.player.x + w.player.w / 2).toBeCloseTo(w.room.doors.exit!.x);
    goTo(w, 'exit');
    expect(w.enemies.length).toBe(here - 1); // what was killed stays dead
  });

  it('a sealed gate refuses, and combat can lock the doors when configured', () => {
    const w = quietWorld(3, (cfg) => (cfg.level.plan.bossSealed = true));
    goTo(w, 'exit');
    goTo(w, 'branch');
    expect(w.node).toBe(1);
    expect(w.events.length).toBe(0);
    const at = w.room.doors.branch!;
    w.player.x = at.x - w.player.w / 2;
    run(w, 2);
    stepWorld(w, input({ interact: true }));
    expect(w.events).toContainEqual({ type: 'doorRefused', reason: 'sealed' });

    const locked = createWorld(calm(defaultConfig()), 3);
    locked.cfg.tuning.level.doorsLockedInCombat = true;
    locked.cfg.tuning.room.carcassFallSeconds = 1e9;
    run(locked, 30);
    goTo(locked, 'exit');
    expect(locked.node).toBe(0);
  });

  it('every room can be crossed on the floor, door to door', () => {
    const cfg = defaultConfig();
    for (const [id, room] of Object.entries(cfg.level.rooms)) {
      const floor = room.solids[0]!;
      for (const door of Object.values(room.doors)) {
        expect(door.y, id).toBe(floor.y);
        expect(door.x).toBeGreaterThan(20);
        expect(door.x).toBeLessThan(room.width - 20);
      }
      for (const v of room.vats) for (const door of Object.values(room.doors)) expect(Math.abs(v.x - door.x), id).toBeGreaterThan(50);
    }
  });
});
