import { describe, expect, it } from 'vitest';
import { damagePlayer } from '../src/sim/combat';
import { spawnEnemy } from '../src/sim/enemies';
import type { Enemy, World } from '../src/sim/types';
import { stepWorld } from '../src/sim/world';
import { input, quietWorld, run, setBody } from './helpers';

/** A passive enemy standing next to the glob. */
function dummy(w: World, offset = 16, type = 'rampant'): Enemy {
  w.cfg.enemies[type]!.aggroRange = 0;
  const e = spawnEnemy(w, type, w.player.x + w.player.w / 2 + offset, 200, false);
  run(w, 20);
  e.vx = 0;
  e.x = w.player.x + w.player.w / 2 + offset - e.w / 2;
  return e;
}

describe('player attacks', () => {
  it('bite: hits during active frames only, with hitstop and knockback', () => {
    const w = quietWorld();
    setBody(w, { jaw: 'maw', legs: 'legs' });
    const e = dummy(w);
    const bite = w.player.profile.attacks.special!.def;
    const dealt = Math.round(bite.damage * w.player.profile.stats.damageMult);
    stepWorld(w, input({ special: true }));
    run(w, bite.startup - 1);
    expect(e.hp).toBe(e.maxHp);
    run(w, 1);
    expect(e.hp).toBe(e.maxHp - dealt);
    expect(w.hitstop).toBe(bite.hitstop);
    expect(e.state).toBe('hurt');
    expect(e.vx).toBeGreaterThan(0);
    const frame = w.frame;
    run(w, bite.hitstop);
    expect(w.frame).toBe(frame); // the world froze
    run(w, 10);
    expect(e.hp).toBe(e.maxHp - dealt); // one hit per swing
  });

  it('lunge hits and bounces the glob back', () => {
    const w = quietWorld();
    const e = dummy(w, 30);
    stepWorld(w, input({ attack: true }));
    let recoiled = false;
    for (let i = 0; i < 40; i++) {
      stepWorld(w, input());
      if (e.hp < e.maxHp && w.player.vx < 0) recoiled = true;
    }
    expect(e.hp).toBe(e.maxHp - w.player.profile.attacks.attack!.def.damage);
    expect(recoiled).toBe(true);
  });

  it('recovery can be cancelled into a dodge from the cancel frame', () => {
    const w = quietWorld();
    setBody(w, { jaw: 'maw' });
    const bite = w.player.profile.attacks.special!.def;
    stepWorld(w, input({ special: true }));
    run(w, bite.startup + 1);
    stepWorld(w, input({ dodge: true }));
    expect(w.player.state).toBe('attack'); // too early, but buffered
    while (w.player.stateFrame < bite.cancelFrom! - 1 && w.player.state === 'attack') stepWorld(w, input());
    stepWorld(w, input({ dodge: true }));
    stepWorld(w, input());
    expect(w.player.state).toBe('dodge');
    expect(bite.cancelFrom!).toBeLessThan(bite.startup + bite.active + bite.recovery);
  });

  it('kills, leaves a corpse, and eating it is slow without a maw, fast with one', () => {
    const eatFrames = (maw: boolean): number => {
      const w = quietWorld(11);
      if (maw) setBody(w, { jaw: 'maw' });
      const e = dummy(w, 0);
      e.hp = 1;
      w.player.body.arms = { element: 'carapace', golden: false };
      setBody(w, {});
      stepWorld(w, input({ attack: true }));
      run(w, 60);
      expect(w.enemies).toHaveLength(0);
      expect(w.corpses).toHaveLength(1);
      let frames = 0;
      while (w.corpses.length > 0 && frames < 600) {
        stepWorld(w, input());
        frames++;
      }
      return frames;
    };
    const slow = eatFrames(false);
    const fast = eatFrames(true);
    expect(slow).toBeGreaterThan(60);
    expect(slow).toBeLessThan(600);
    expect(fast).toBeLessThan(slow / 3);
  });

  it('eye stalks shoot a projectile', () => {
    const w = quietWorld();
    setBody(w, { arms: 'eyes' });
    const e = dummy(w, 80);
    stepWorld(w, input({ attack: true }));
    run(w, 10);
    expect(w.projectiles).toHaveLength(1);
    run(w, 40);
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(w.projectiles).toHaveLength(0);
  });

  it('passive bodies hurt: ventral maw on contact, hooves from above, armoured dodge', () => {
    const maw = quietWorld();
    setBody(maw, { torso: 'maw' });
    const e1 = dummy(maw, 20);
    run(maw, 30, { moveX: 1 });
    expect(e1.hp).toBeLessThan(e1.maxHp);

    const hooves = quietWorld();
    setBody(hooves, { legs: 'carapace' });
    const e2 = dummy(hooves, 0);
    hooves.player.y -= 40;
    hooves.player.grounded = false;
    let bounced = false;
    for (let i = 0; i < 40; i++) {
      stepWorld(hooves, input());
      if (e2.hp < e2.maxHp && hooves.player.vy < 0) bounced = true;
    }
    expect(bounced).toBe(true);

    const back = quietWorld();
    setBody(back, { back: 'carapace' });
    const e3 = dummy(back, 24);
    stepWorld(back, input({ dodge: true }));
    run(back, 12);
    expect(e3.hp).toBe(e3.maxHp - back.player.profile.stats.dodgeDamage);
  });
});

describe('damage taken', () => {
  const hit = (w: World, type: 'physical' | 'psychic', fromRight = true): number => {
    const before = w.player.hp;
    const cx = w.player.x + w.player.w / 2;
    w.player.iframes = 0;
    damagePlayer(w, 20, type, cx + (fromRight ? 10 : -10), { x: 100, y: -50 }, 4);
    return before - w.player.hp;
  };

  it('hurts, knocks back and grants invulnerability frames', () => {
    const w = quietWorld();
    expect(hit(w, 'physical')).toBe(20);
    expect(w.player.state).toBe('hurt');
    expect(w.player.iframes).toBe(w.cfg.tuning.player.hurtIframes);
    expect(damagePlayer(w, 20, 'physical', 0, { x: 0, y: 0 }, 0)).toBe(false);
  });

  it('dodge is invulnerable during its first frames only', () => {
    const w = quietWorld();
    stepWorld(w, input({ dodge: true }));
    expect(damagePlayer(w, 20, 'physical', 0, { x: 0, y: 0 }, 0)).toBe(false);
    run(w, w.cfg.tuning.dodge.iframes);
    expect(damagePlayer(w, 20, 'physical', 0, { x: 0, y: 0 }, 0)).toBe(true);
  });

  it('carapace on the skull protects against physical and psychic damage', () => {
    const w = quietWorld();
    setBody(w, { skull: 'carapace' });
    expect(hit(w, 'physical')).toBe(16);
    expect(hit(w, 'psychic')).toBe(10);
  });

  it('back grafts only protect the back', () => {
    const w = quietWorld();
    setBody(w, { back: 'carapace' });
    w.player.facing = 1;
    expect(hit(w, 'physical', true)).toBe(20);
    w.player.facing = 1;
    expect(hit(w, 'physical', false)).toBe(8);
  });

  it('dorsal maw bites back melee attackers', () => {
    const w = quietWorld();
    setBody(w, { back: 'maw' });
    const e = dummy(w);
    damagePlayer(w, 5, 'physical', e.x, { x: 0, y: 0 }, 0, e);
    expect(e.hp).toBe(e.maxHp - w.player.profile.stats.thorns);
  });

  it('dies at zero', () => {
    const w = quietWorld();
    w.player.hp = 5;
    hit(w, 'physical');
    expect(w.player.state).toBe('dead');
    expect(w.mode).toBe('dead');
  });
});

describe('enemies', () => {
  it('a rampant telegraphs, then hurts a glob that stays put', () => {
    const w = quietWorld();
    const e = spawnEnemy(w, 'rampant', w.player.x + 80, 200, true);
    const states = new Set<string>();
    for (let i = 0; i < 300 && w.player.hp === w.player.maxHp; i++) {
      stepWorld(w, input());
      states.add(e.state);
    }
    expect(states.has('chase')).toBe(true);
    expect(states.has('windup')).toBe(true);
    const base = w.cfg.enemies.rampant!.attack!.damage;
    expect(w.player.maxHp - w.player.hp).toBe(Math.round(base * w.cfg.tuning.golden.enemyDamageMult));
  });

  it('a crieur shoots psychic orbs from a distance', () => {
    const w = quietWorld();
    spawnEnemy(w, 'crieur', w.player.x + 140, 200, false);
    let sawProjectile = false;
    for (let i = 0; i < 400 && w.player.hp === w.player.maxHp; i++) {
      stepWorld(w, input());
      if (w.projectiles.some((p) => p.owner === 'enemy' && p.type === 'psychic')) sawProjectile = true;
    }
    expect(sawProjectile).toBe(true);
    expect(w.player.hp).toBeLessThan(w.player.maxHp);
  });
});

describe('floaters', () => {
  it('a corolle hovers above the ground and still gets to attack', () => {
    const w = quietWorld();
    const e = spawnEnemy(w, 'crieur', w.player.x + 150, 150, false);
    run(w, 90);
    const floor = w.cfg.room.solids[0]!.y;
    expect(floor - (e.y + e.h)).toBeGreaterThan(6);
    expect(floor - (e.y + e.h)).toBeLessThan(20);
    expect(e.state).not.toBe('fall');
  });
});
