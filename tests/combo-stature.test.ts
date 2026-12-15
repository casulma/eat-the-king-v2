import { describe, expect, it } from 'vitest';
import { defaultConfig, getAttack } from '../src/sim/config';
import { resolveProfile } from '../src/sim/grafts';
import { spawnEnemy } from '../src/sim/enemies';
import { SLOTS } from '../src/sim/types';
import type { Body, World } from '../src/sim/types';
import { stepWorld } from '../src/sim/world';
import { calm, input, quietWorld, run, setBody } from './helpers';

function finishAttack(w: World): void {
  for (let i = 0; i < 200 && w.player.state === 'attack'; i++) stepWorld(w, input());
}

describe('combos', () => {
  it('three presses in a row walk the chain to its finisher, a fourth starts over', () => {
    const w = quietWorld();
    setBody(w, { jaw: 'maw', legs: 'legs' });
    const ids: (string | null)[] = [];
    for (let i = 0; i < 4; i++) {
      stepWorld(w, input({ special: true }));
      ids.push(w.player.attackId);
      finishAttack(w);
    }
    expect(ids).toEqual(['bite', 'bite_2', 'bite_3', 'bite']);
    expect(getAttack(w.cfg, 'bite_3').damage).toBeGreaterThan(getAttack(w.cfg, 'bite').damage);
  });

  it('a buffered press during recovery chains from the cancel window', () => {
    const w = quietWorld();
    setBody(w, { jaw: 'maw', legs: 'legs' });
    stepWorld(w, input({ special: true }));
    const bite = w.player.attack!;
    while (w.player.stateFrame < bite.cancelFrom! - 2) stepWorld(w, input());
    stepWorld(w, input({ special: true }));
    run(w, 4);
    expect(w.player.attackId).toBe('bite_2');
  });

  it('waiting too long drops the combo', () => {
    const w = quietWorld();
    setBody(w, { jaw: 'maw', legs: 'legs' });
    stepWorld(w, input({ special: true }));
    finishAttack(w);
    run(w, w.cfg.tuning.combat.comboWindowFrames + 2);
    stepWorld(w, input({ special: true }));
    expect(w.player.attackId).toBe('bite');
  });
});

describe('held attacks', () => {
  const gazer = (): World => {
    const w = quietWorld();
    setBody(w, { jaw: 'eyes', legs: 'legs' });
    return w;
  };

  it('stays active while held, hits on every tick, then cools down in proportion', () => {
    const w = gazer();
    const e = spawnEnemy(w, 'rampant', 0, 0, false);
    e.x = w.player.x + 30;
    e.y = w.player.y + w.player.h - e.h;
    e.hp = e.maxHp = 10_000;
    const gaze = w.player.profile.attacks.special!.def;
    const channel = gaze.channel!;
    for (let i = 0; i < gaze.startup + 40 + 40; i++) stepWorld(w, input({ special: true }));
    expect(w.player.state).toBe('attack');
    expect(w.player.activeEnd).toBe(-1);
    const hits = Math.round((e.maxHp - e.hp) / Math.round(gaze.damage * w.player.profile.stats.damageMult));
    expect(hits).toBeGreaterThanOrEqual(3);

    stepWorld(w, input());
    expect(w.player.activeEnd).toBeGreaterThan(0);
    const cooldown = w.player.cooldowns.special;
    expect(cooldown).toBeGreaterThan(20);
    expect(cooldown).toBeLessThanOrEqual(Math.round(channel.maxFrames * channel.cooldownPerFrame));
    finishAttack(w);
    stepWorld(w, input({ special: true }));
    run(w, 3);
    expect(w.player.state).toBe('free'); // refused: still cooling down
  });

  it('cannot be held forever', () => {
    const w = gazer();
    const gaze = w.player.profile.attacks.special!.def;
    run(w, gaze.startup + gaze.channel!.maxFrames + gaze.recovery + 10, { special: true });
    expect(w.player.state).toBe('free');
    expect(w.player.cooldowns.special).toBeGreaterThan(60);
  });

  it('a short tap gives a short burst and a short cooldown', () => {
    const w = gazer();
    stepWorld(w, input({ special: true }));
    finishAttack(w);
    expect(w.player.cooldowns.special).toBeLessThan(30);
  });
});

describe('stature', () => {
  const cfg = calm(defaultConfig());
  const body = (grafts: Partial<Body>): Body => ({ skull: null, jaw: null, arms: null, torso: null, legs: null, back: null, ...grafts });

  it('grows with healthy, thriving and golden grafts, not with necrosed ones', () => {
    const bare = resolveProfile(cfg, body({}));
    const one = resolveProfile(cfg, body({ legs: { element: 'legs', golden: false } }));
    const thriving = resolveProfile(cfg, body({ legs: { element: 'legs', golden: false, outcome: 'thriving' } }));
    const golden = resolveProfile(cfg, body({ legs: { element: 'legs', golden: true } }));
    const necrosed = resolveProfile(cfg, body({ legs: { element: 'legs', golden: false, outcome: 'necrosed' } }));
    expect(bare.stature).toBe(0);
    expect(bare.scale).toBe(1);
    expect(one.stature).toBe(1);
    expect(thriving.stature).toBe(2);
    expect(golden.stature).toBe(2);
    expect(necrosed.stature).toBe(0);
    expect(thriving.scale).toBeGreaterThan(one.scale);
    expect(thriving.stats.maxHpBonus).toBeGreaterThan(one.stats.maxHpBonus);
    expect(thriving.stats.damageMult).toBeGreaterThan(one.stats.damageMult);
  });

  it('is capped, and makes the standing body taller', () => {
    const full = body({});
    for (const slot of SLOTS) full[slot] = { element: 'legs', golden: true, outcome: 'thriving' };
    expect(resolveProfile(cfg, full).scale).toBe(cfg.tuning.stature.maxScale);

    const w = quietWorld();
    setBody(w, { legs: 'legs' });
    const small = w.player.h;
    const feet = w.player.y + w.player.h;
    setBody(w, { legs: 'legs', skull: 'eyes', jaw: 'maw', arms: 'carapace', torso: 'carapace', back: 'carapace' }, true);
    expect(w.player.h).toBeGreaterThan(small);
    expect(w.player.y + w.player.h).toBeCloseTo(feet);
  });
});

describe('any slot is a real choice', () => {
  const cfg = calm(defaultConfig());
  it('eyes give usable sight and legs give a way to move, wherever they are grafted', () => {
    for (const slot of SLOTS) {
      const eyes = resolveProfile(cfg, { skull: null, jaw: null, arms: null, torso: null, legs: null, back: null, [slot]: { element: 'eyes', golden: false } });
      expect(eyes.fullVision || eyes.vision.length > 0, `eyes on ${slot}`).toBe(true);
      const legs = resolveProfile(cfg, { skull: null, jaw: null, arms: null, torso: null, legs: null, back: null, [slot]: { element: 'legs', golden: false } });
      expect(legs.stats.jumpPower, `legs on ${slot}`).toBeGreaterThan(0);
    }
  });

  it('agile legs outside the legs slot stop on a dime like walking ones', () => {
    const stopDistance = (slot: 'torso' | 'skull'): number => {
      const w = quietWorld();
      setBody(w, { [slot]: 'legs' });
      run(w, 60, { moveX: 1 });
      const x = w.player.x;
      run(w, 60);
      return w.player.x - x;
    };
    expect(stopDistance('torso')).toBeLessThan(stopDistance('skull'));
  });
});
