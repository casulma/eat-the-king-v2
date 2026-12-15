import { describe, expect, it } from 'vitest';
import { bossCore, livingLimbs, spawnBoss, summonBoss } from '../src/sim/boss';
import { damageEnemy } from '../src/sim/combat';
import { defaultConfig, getAttack } from '../src/sim/config';
import type { DoorId, Enemy, World } from '../src/sim/types';
import { createWorld, stepWorld } from '../src/sim/world';
import { calm, input, quietWorld, run } from './helpers';

/** A quiet arena with the boss standing `offset` pixels to the right of the player. */
function arena(offset = 120, tweak?: (w: World) => void): { w: World; core: Enemy } {
  const w = quietWorld(4);
  tweak?.(w);
  const p = w.player;
  const def = w.cfg.enemies.trieuse!;
  const core = spawnBoss(w, 'trieuse', p.x + offset, p.y + p.h - def.h - 1);
  run(w, 3);
  return { w, core };
}
const hit = (w: World, e: Enemy, damage: number): void => damageEnemy(w, e, damage, { x: 50, y: 0 }, 10);
const limb = (w: World, type: string): Enemy => livingLimbs(w).find((l) => l.type === type)!;

function goTo(w: World, door: DoorId): void {
  const at = w.room.doors[door]!;
  w.player.x = at.x - w.player.w / 2;
  w.player.y = at.y - w.player.h;
  w.player.vx = 0;
  run(w, 3);
  stepWorld(w, input({ interact: true }));
  stepWorld(w, input());
}

describe('the Trieuse', () => {
  it('has three limbs that follow its body, one of them golden', () => {
    const { w, core } = arena();
    const limbs = livingLimbs(w);
    expect(limbs.map((l) => l.type).sort()).toEqual(['trieuse_eyes', 'trieuse_mace', 'trieuse_maw']);
    expect(limbs.filter((l) => l.golden)).toHaveLength(1);
    const before = limbs.map((l) => l.x - core.x);
    w.player.x = core.x + 200; // walk around it: it turns, the limbs swap sides
    run(w, 200);
    const after = limbs.map((l) => l.x - core.x);
    expect(after).not.toEqual(before);
    for (const l of limbs) expect(Math.abs(l.x + l.w / 2 - (core.x + core.w / 2))).toBeLessThan(40);
  });

  it('its core shrugs off most damage while it has limbs, none once they are all cut', () => {
    const { w, core } = arena();
    const armor = w.cfg.enemies.trieuse!.armorWithLimbs!;
    hit(w, core, 50);
    expect(core.maxHp - core.hp).toBe(Math.round(50 * (1 - armor)));
    expect(core.state).not.toBe('hurt');
    for (const l of livingLimbs(w)) hit(w, l, 9999);
    expect(livingLimbs(w)).toHaveLength(0);
    const hp = core.hp;
    hit(w, core, 50);
    expect(hp - core.hp).toBe(50);
  });

  it('a severed limb falls as a corpse with its guaranteed graft, golden if the limb was', () => {
    const { w } = arena();
    const golden = livingLimbs(w).find((l) => l.golden)!;
    const plain = livingLimbs(w).find((l) => !l.golden)!;
    const promised = w.cfg.enemies[plain.type]!.guaranteed![0];
    hit(w, plain, 9999);
    expect(w.events.some((e) => e.type === 'sever')).toBe(true);
    expect(w.corpses.at(-1)!.loot).toEqual([{ element: promised, golden: false, stable: true }]);
    hit(w, golden, 9999);
    expect(w.corpses.at(-1)!.loot[0]!.golden).toBe(true);
    expect(w.boss!.limbs).toHaveLength(1);
  });

  it('only uses the attacks of the limbs it still has, then throws and charges', () => {
    const used = (cut: string[]): Set<string> => {
      const { w, core } = arena(60);
      for (const type of cut) hit(w, limb(w, type), 9999);
      const seen = new Set<string>();
      w.player.hp = w.player.maxHp = 1e9;
      for (let i = 0; i < 3000; i++) {
        // Stay on the ground, a little away, so that every attack can be chosen.
        const gap = i % 600 < 300 ? 38 : 150; // centre to centre
        w.player.x = Math.max(core.x + core.w / 2 - gap - w.player.w / 2, 4);
        w.player.vx = 0;
        stepWorld(w, input());
        if (w.boss!.action) seen.add(w.boss!.action);
      }
      return seen;
    };
    const full = used([]);
    expect([...full].sort()).toEqual(['boss_bite', 'boss_gaze', 'boss_slam']);
    const noMace = used(['trieuse_mace']);
    expect(noMace.has('boss_slam')).toBe(false);
    const bare = used(['trieuse_mace', 'trieuse_eyes', 'trieuse_maw']);
    expect([...bare].sort()).toEqual(['boss_charge', 'boss_throw']);
  });

  it('the gaze sweeps the floor: it hits a body on the ground and misses one in the air', () => {
    const struck = (airborne: boolean): boolean => {
      const { w, core } = arena(150);
      const gaze = getAttack(w.cfg, 'boss_gaze');
      w.boss!.action = 'boss_gaze';
      w.boss!.frame = 0;
      w.boss!.hit = false;
      const hp = w.player.hp;
      for (let i = 0; i < gaze.startup + gaze.active; i++) {
        if (airborne) {
          w.player.y = core.y - 20;
          w.player.vy = 0;
        }
        stepWorld(w, input());
      }
      return w.player.hp < hp;
    };
    expect(struck(false)).toBe(true);
    expect(struck(true)).toBe(false);
  });

  it('dies with what it still carries, and eating it clears the level', () => {
    const { w, core } = arena(40);
    hit(w, limb(w, 'trieuse_eyes'), 9999);
    const corpses = w.corpses.length;
    for (let i = 0; i < 100 && bossCore(w); i++) hit(w, core, 100);
    expect(w.boss!.defeated).toBe(true);
    expect(w.enemies).toHaveLength(0); // limbs not severed are lost with it
    expect(w.corpses.length).toBe(corpses + 1);
    const body = w.corpses.at(-1)!;
    w.player.hp = 1;
    let cleared = false;
    for (let i = 0; i < 600 && !cleared; i++) {
      w.player.x = body.x;
      w.player.vx = 0;
      stepWorld(w, input());
      cleared = w.events.some((e) => e.type === 'levelCleared');
    }
    expect(cleared).toBe(true);
    expect(w.cleared).toBe(true);
    expect(w.player.hp).toBeGreaterThan(w.cfg.enemies.trieuse!.eatHeal!);
  });
});

describe('the hunt', () => {
  function hunted(): World {
    const cfg = calm(defaultConfig());
    cfg.tuning.room.carcassFallSeconds = 1e9;
    cfg.tuning.clock.bellSeconds = 1;
    cfg.tuning.clock.bossFollowSeconds = 1;
    cfg.level.plan.tolls = [];
    for (const [id, room] of Object.entries(cfg.level.rooms)) if (id !== cfg.level.plan.boss) room.enemies = [];
    const w = createWorld(cfg, 3);
    w.player.hp = w.player.maxHp = 1e9;
    run(w, 30);
    return w;
  }

  it('waits in its room behind the gate until the last toll', () => {
    const w = hunted();
    w.cfg.tuning.clock.enabled = false;
    goTo(w, 'exit');
    goTo(w, 'branch');
    expect(w.room).toBe(w.cfg.level.rooms[w.cfg.level.plan.boss!]);
    expect(bossCore(w)).not.toBeNull();
    expect(livingLimbs(w)).toHaveLength(3);
  });

  it('at the last toll it drops into the room the player is in, then follows from room to room', () => {
    const w = hunted();
    goTo(w, 'exit');
    expect(w.boss).toBeNull();
    let arrived = false;
    for (let i = 0; i < 70 && !arrived; i++) {
      stepWorld(w, input());
      arrived = w.events.some((e) => e.type === 'bossArrives');
    }
    expect(arrived).toBe(true);
    const core = bossCore(w)!;
    expect(core.y).toBeLessThan(0);
    run(w, 120);
    expect(core.grounded).toBe(true);

    hit(w, limb(w, 'trieuse_maw'), 9999);
    goTo(w, 'exit');
    expect(w.node).toBe(2);
    expect(bossCore(w)).toBeNull();
    run(w, 70);
    expect(bossCore(w)).toBe(core); // the same one, with the same wounds
    expect(livingLimbs(w)).toHaveLength(2);
    expect(w.nodes[1]!.enemies).toHaveLength(0);
  });

  it('there is never a second one, even when its room is entered later', () => {
    const w = hunted();
    goTo(w, 'exit');
    summonBoss(w);
    run(w, 120);
    const id = w.boss!.id;
    goTo(w, 'branch');
    run(w, 5);
    expect(w.boss!.id).toBe(id);
    expect(w.enemies.filter((e) => e.type === 'trieuse').length).toBeLessThanOrEqual(1);
  });
});
