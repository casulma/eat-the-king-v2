import { describe, expect, it } from 'vitest';
import { damageEnemy, ignite } from '../src/sim/combat';
import { defaultConfig } from '../src/sim/config';
import { rollLoot } from '../src/sim/drops';
import { spawnEnemy } from '../src/sim/enemies';
import { buildLevel } from '../src/sim/level';
import { Rng } from '../src/sim/rng';
import type { Enemy, World } from '../src/sim/types';
import { createWorld, stepWorld } from '../src/sim/world';
import { calm, input, quietWorld, run, setBody } from './helpers';

function shell(w: World, offset: number): Enemy {
  const e = spawnEnemy(w, 'porte_coque', 0, 0, false);
  e.x = w.player.x + w.player.w / 2 + offset - e.w / 2;
  e.y = w.player.y + w.player.h - e.h;
  e.grounded = true;
  e.state = 'chase';
  e.facing = offset > 0 ? -1 : 1; // looking at the player
  return e;
}

describe('the Porte-coque', () => {
  it('shrugs off blows to the front, takes them in full from behind and from above', () => {
    const w = quietWorld();
    const e = shell(w, 40);
    const armor = w.cfg.enemies.porte_coque!.frontArmor!;
    damageEnemy(w, e, 20, { x: 100, y: 0 }, 10); // pushed away from the player: hit in the face
    expect(e.maxHp - e.hp).toBe(Math.round(20 * (1 - armor)));
    expect(e.state).not.toBe('hurt');
    expect(w.events.some((ev) => ev.type === 'block')).toBe(true);
    const before = e.hp;
    damageEnemy(w, e, 20, { x: -100, y: 0 }, 10); // from behind
    expect(before - e.hp).toBe(20);
    expect(e.state).toBe('hurt');
    const mid = e.hp;
    damageEnemy(w, e, 10, { x: 0, y: 0 }, 10); // stomped
    expect(mid - e.hp).toBe(10);
  });

  it('fire goes through the shell', () => {
    const w = quietWorld();
    const e = shell(w, 200);
    ignite(w, e, w.cfg.tuning.burn.tickFrames * 2);
    run(w, w.cfg.tuning.burn.tickFrames * 2 + 2);
    expect(e.maxHp - e.hp).toBe(2 * w.cfg.tuning.burn.enemyDamage);
  });

  it('turns slowly, and does not strike while its back is to the player', () => {
    const w = quietWorld();
    const e = shell(w, 26);
    e.facing = 1; // back to the player
    const turn = w.cfg.enemies.porte_coque!.turnFrames!;
    run(w, turn - 2);
    expect(e.facing).toBe(1);
    expect(e.state).toBe('chase');
    run(w, 4);
    expect(e.facing).toBe(-1);
  });

  it('a real bite in the back hurts far more than one in the face', () => {
    const dealt = (behind: boolean): number => {
      const w = quietWorld();
      w.cfg.enemies.porte_coque!.speed = 0;
      w.cfg.enemies.porte_coque!.attackRange = 0;
      setBody(w, { jaw: 'maw', legs: 'legs' });
      const e = shell(w, 18);
      if (behind) {
        e.facing = 1;
        w.cfg.enemies.porte_coque!.turnFrames = 9999;
      }
      stepWorld(w, input({ special: true }));
      run(w, 30);
      return e.maxHp - e.hp;
    };
    expect(dealt(true)).toBeGreaterThan(dealt(false) * 3);
  });
});

describe('vermin', () => {
  it('comes as a pack, spread out, and not all at the same pace', () => {
    const w = createWorld(calm(defaultConfig()), 1);
    w.cfg.level.rooms.pit!.enemies = [{ type: 'vermine', x: 500, golden: false, count: 6 }];
    const again = createWorld(w.cfg, 1);
    const pack = again.enemies.filter((e) => e.type === 'vermine');
    expect(pack).toHaveLength(6);
    expect(new Set(pack.map((e) => Math.round(e.x))).size).toBe(6);
    again.player.x = 300;
    run(again, 150);
    expect(new Set(pack.map((e) => Math.round(e.x))).size).toBeGreaterThan(2);
  });

  it('rarely gives anything', () => {
    const cfg = defaultConfig();
    const rng = Rng.fromSeed(8);
    let drops = 0;
    for (let i = 0; i < 4000; i++) if (rollLoot(rng, cfg, 'vermine', false).length) drops++;
    expect(drops / 4000).toBeGreaterThan(0.08);
    expect(drops / 4000).toBeLessThan(0.16);
  });
});

describe('the golden niche', () => {
  it('hangs off a room that is neither the pit, nor the boss gate, nor the vat room', () => {
    const cfg = defaultConfig();
    for (let seed = 0; seed < 100; seed++) {
      const nodes = buildLevel(cfg, Rng.fromSeed(seed));
      const niche = nodes.length - 1;
      const host = nodes.findIndex((n) => n.links.branch?.to === niche);
      expect(host).toBeGreaterThan(0);
      expect(nodes[host]!.room).not.toBe(cfg.level.plan.vat);
      expect(nodes[niche]!.links.entry).toEqual({ to: host, door: 'branch', sealed: false });
      expect(nodes.filter((n) => n.links.branch?.sealed)).toHaveLength(1);
    }
  });

  it('holds something golden', () => {
    const cfg = defaultConfig();
    expect(cfg.level.rooms[cfg.level.plan.golden!]!.enemies.some((e) => e.golden)).toBe(true);
    expect(cfg.level.rooms.pit!.enemies.some((e) => e.golden)).toBe(false);
  });
});
