import { describe, expect, it } from 'vitest';
import { ignite } from '../src/sim/combat';
import { spawnEnemy } from '../src/sim/enemies';
import type { Enemy, World } from '../src/sim/types';
import { stepWorld } from '../src/sim/world';
import { input, quietWorld, run, setBody } from './helpers';

function dummy(w: World, offset = 24, type = 'rampant'): Enemy {
  const e = spawnEnemy(w, type, 0, 0, false);
  e.x = w.player.x + w.player.w / 2 + offset - e.w / 2;
  e.y = w.player.y + w.player.h - e.h;
  e.hp = e.maxHp = 1000;
  return e;
}
const still = (w: World): void => {
  w.cfg.enemies.rampant!.aggroRange = 0;
  w.cfg.enemies.rampant!.speed = 0;
};

describe('burn', () => {
  it('ticks damage over time, then goes out; a longer burn replaces, it does not stack', () => {
    const w = quietWorld();
    still(w);
    const e = dummy(w, 200);
    const t = w.cfg.tuning.burn;
    ignite(w, e, t.tickFrames * 3);
    ignite(w, e, t.tickFrames);
    expect(e.burn).toBe(t.tickFrames * 3);
    run(w, t.tickFrames * 3 + 5);
    expect(e.burn).toBe(0);
    expect(e.hp).toBe(e.maxHp - 3 * t.enemyDamage);
    expect(e.state).not.toBe('hurt'); // fire does not stun
  });

  it('can kill, and the kill leaves a corpse', () => {
    const w = quietWorld();
    const e = dummy(w, 200);
    e.hp = 1;
    ignite(w, e, 200);
    run(w, w.cfg.tuning.burn.tickFrames + 1);
    expect(w.enemies).toHaveLength(0);
    expect(w.corpses).toHaveLength(1);
  });

  it('burns the player too, and a dodge puts it out', () => {
    const w = quietWorld();
    const t = w.cfg.tuning.burn;
    ignite(w, 'player', 600);
    run(w, t.tickFrames * 2);
    expect(w.player.hp).toBe(w.player.maxHp - 2 * t.playerDamage);
    stepWorld(w, input({ dodge: true }));
    stepWorld(w, input());
    expect(w.player.burn).toBe(0);
  });
});

describe('the gland', () => {
  it('breath: held, sets alight, then cools down', () => {
    const w = quietWorld();
    still(w);
    setBody(w, { jaw: 'gland', legs: 'legs' });
    const e = dummy(w, 30);
    run(w, 50, { special: true });
    expect(e.burn).toBeGreaterThan(0);
    stepWorld(w, input());
    expect(w.player.cooldowns.special).toBeGreaterThan(30);
  });

  it('fists: only the finisher sets alight', () => {
    const w = quietWorld();
    still(w);
    setBody(w, { arms: 'gland', legs: 'legs' });
    const e = dummy(w, 16);
    const burnsAfter: number[] = [];
    for (let i = 0; i < 3; i++) {
      e.x = w.player.x + w.player.w / 2 + w.player.facing * 16 - e.w / 2;
      e.vx = 0;
      stepWorld(w, input({ attack: true }));
      for (let k = 0; k < 200 && w.player.state === 'attack'; k++) stepWorld(w, input());
      burnsAfter.push(e.burn);
    }
    expect(w.player.combo.step).toBe(2);
    expect(burnsAfter[0]).toBe(0);
    expect(burnsAfter[1]).toBe(0);
    expect(burnsAfter[2]).toBeGreaterThan(0);
  });

  it('furnace: whoever touches the body catches fire', () => {
    const w = quietWorld();
    still(w);
    setBody(w, { torso: 'gland' });
    const e = dummy(w, 0);
    run(w, 2);
    expect(e.burn).toBeGreaterThan(0);
  });

  it('ember soles: the dodge leaves a trail that burns enemies, not the player', () => {
    const w = quietWorld();
    still(w);
    setBody(w, { legs: 'gland' });
    stepWorld(w, input({ dodge: true }));
    run(w, 12);
    expect(w.hazards.length).toBeGreaterThan(1);
    const patch = w.hazards[0]!;
    const e = dummy(w, 200);
    e.x = patch.x;
    run(w, 2);
    expect(e.burn).toBeGreaterThan(0);
    expect(w.player.burn).toBe(0);
    run(w, 200);
    expect(w.hazards).toHaveLength(0);
  });

  it('nozzle: holding jump in the air slows the fall', () => {
    const fallTime = (hold: boolean): number => {
      const w = quietWorld();
      setBody(w, { back: 'gland' });
      w.player.y -= 120;
      w.player.grounded = false;
      let frames = 0;
      while (!w.player.grounded && frames < 2000) {
        stepWorld(w, input({ jump: hold && frames > 2 }));
        frames++;
      }
      return frames;
    };
    expect(fallTime(true)).toBeGreaterThan(fallTime(false) * 2);
  });

  it('fumaroles: lights further and senses enemies', () => {
    const w = quietWorld();
    setBody(w, { skull: 'gland' });
    expect(w.player.profile.stats.lightBonus).toBeGreaterThan(0);
    expect(w.player.profile.flags.senseEnemies).toBe(true);
  });
});

describe('the Bouilleur', () => {
  const arena = (): { w: World; e: Enemy } => {
    const w = quietWorld();
    const e = spawnEnemy(w, 'bouilleur', w.player.x + 120, 0, false);
    e.y = w.player.y + w.player.h - e.h;
    return { w, e };
  };

  it('lobs bile that comes down where the player stood and leaves a burning puddle', () => {
    const { w } = arena();
    const px = w.player.x + w.player.w / 2;
    let landed: number | null = null;
    for (let i = 0; i < 400 && landed === null; i++) {
      stepWorld(w, input());
      const puddle = w.events.find((ev) => ev.type === 'puddle');
      if (puddle && puddle.type === 'puddle') landed = puddle.x;
      if (w.player.burn > 0) landed = px; // took it in the face
    }
    expect(landed).not.toBeNull();
    expect(Math.abs(landed! - px)).toBeLessThan(24);
  });

  it('standing in the puddle sets the player alight; dodging through it does not', () => {
    const { w, e } = arena();
    w.enemies = w.enemies.filter((o) => o !== e);
    const p = w.player;
    w.hazards.push({ id: 999, owner: 'enemy', x: p.x - 4, y: p.y + p.h - 6, w: 60, h: 6, life: 30, burn: 90 });
    stepWorld(w, input({ dodge: true }));
    run(w, 6);
    expect(p.burn).toBe(0);
    w.hazards.push({ id: 1000, owner: 'enemy', x: p.x - 40, y: p.y + p.h - 6, w: 200, h: 6, life: 100, burn: 90 });
    run(w, 60);
    expect(p.burn).toBeGreaterThan(0);
  });

  it('bursts into a puddle when it dies, and gives the gland more often than not', () => {
    const { w, e } = arena();
    e.hp = 1;
    ignite(w, e, 100);
    run(w, w.cfg.tuning.burn.tickFrames + 1);
    expect(w.hazards.some((h) => h.owner === 'enemy')).toBe(true);
    const table = w.cfg.enemies.bouilleur!.dropTable!;
    const total = Object.values(table).reduce((a, b) => a + b, 0);
    expect(table.gland! / total).toBeGreaterThan(0.5);
  });
});
