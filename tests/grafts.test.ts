import { describe, expect, it } from 'vitest';
import { defaultConfig, getAttack } from '../src/sim/config';
import { cellEffects, emptyBody, resolveProfile } from '../src/sim/grafts';
import { FLAGS, SLOTS, STATS } from '../src/sim/types';
import type { Body } from '../src/sim/types';
import { applyGraft, applyRandomGraft } from '../src/sim/vat';
import { quietWorld } from './helpers';

const cfg = defaultConfig();
const body = (b: Partial<Record<keyof Body, string>>, golden = false): Body => {
  const out = emptyBody();
  for (const [slot, element] of Object.entries(b)) out[slot as keyof Body] = { element, golden };
  return out;
};

describe('graft table (data)', () => {
  it('defines every element on every slot, with a golden variant', () => {
    expect(Object.keys(cfg.grafts.elements).sort()).toEqual(['carapace', 'eyes', 'gland', 'legs', 'maw']);
    for (const element of Object.values(cfg.grafts.elements)) {
      for (const slot of SLOTS) {
        const cell = element.cells[slot];
        expect(cell.name.length).toBeGreaterThan(0);
        expect(cell.effects.length).toBeGreaterThan(0);
        expect(cell.golden.effects.length).toBeGreaterThan(0);
      }
    }
  });

  it('only uses known primitives and existing attacks', () => {
    for (const id of Object.keys(cfg.grafts.elements)) {
      for (const slot of SLOTS) {
        for (const e of cellEffects(cfg, { element: id, golden: true }, slot)) {
          if (e.type === 'stat') expect(STATS).toContain(e.stat);
          else if (e.type === 'flag') expect(FLAGS).toContain(e.flag);
          else if (e.type === 'attack') expect(getAttack(cfg, e.attack).damage).toBeGreaterThan(0);
          else expect(['full', 'radius', 'cone', 'band']).toContain(e.mode);
        }
      }
    }
  });

  it('resolves inherited attacks', () => {
    const base = getAttack(cfg, 'bite');
    const golden = getAttack(cfg, 'bite_golden');
    expect(golden.damage).toBeGreaterThan(base.damage);
    expect(golden.startup).toBe(base.startup);
    expect(golden.hitbox).toEqual(base.hitbox);
  });
});

describe('body profile', () => {
  it('a bare glob rolls, is blind, absorbs slowly and can only lunge', () => {
    const p = resolveProfile(cfg, emptyBody());
    expect(p.flags.walk).toBe(false);
    expect(p.flags.devour).toBe(false);
    expect(p.stats.jumpPower).toBe(0);
    expect(p.fullVision).toBe(false);
    expect(p.vision).toEqual([]);
    expect(p.attacks.attack?.id).toBe('lunge');
    expect(p.attacks.special).toBeUndefined();
  });

  it('legs on legs: walk and jump; maw on head: bite and devour', () => {
    const p = resolveProfile(cfg, body({ legs: 'legs', jaw: 'maw' }));
    expect(p.flags.walk).toBe(true);
    expect(p.stats.jumpPower).toBe(1);
    expect(p.attacks.special?.id).toBe('bite');
    expect(p.flags.devour).toBe(true);
  });

  it('the same element does something different in each slot', () => {
    for (const element of Object.keys(cfg.grafts.elements)) {
      const signatures = SLOTS.map((slot) => JSON.stringify(resolveProfile(cfg, body({ [slot]: element }))));
      expect(new Set(signatures).size).toBe(SLOTS.length);
    }
  });

  it('carapace: melee on arms, physical and psychic protection on head', () => {
    expect(resolveProfile(cfg, body({ arms: 'carapace' })).attacks.attack?.id).toBe('mace');
    const head = resolveProfile(cfg, body({ skull: 'carapace' }));
    expect(head.stats.armor).toBeGreaterThan(0);
    expect(head.stats.psychicResist).toBeGreaterThan(0);
  });

  it('eyes: full vision on head, ranged attack and partial vision on arms', () => {
    expect(resolveProfile(cfg, body({ skull: 'eyes' })).fullVision).toBe(true);
    const arms = resolveProfile(cfg, body({ arms: 'eyes' }));
    expect(arms.fullVision).toBe(false);
    expect(arms.vision[0]?.mode).toBe('cone');
    expect(arms.attacks.attack?.def.projectile).toBeDefined();
  });

  it('golden grafts are better and slightly different', () => {
    const normal = resolveProfile(cfg, body({ skull: 'carapace' }));
    const golden = resolveProfile(cfg, body({ skull: 'carapace' }, true));
    expect(golden.stats.armor).toBeGreaterThan(normal.stats.armor);
    expect(golden.stats.maxHpBonus).toBeGreaterThan(0);
    expect(resolveProfile(cfg, body({ skull: 'eyes' }, true)).flags.seeLoot).toBe(true);
    expect(resolveProfile(cfg, body({ jaw: 'maw' }, true)).attacks.special?.def.healOnHit).toBeGreaterThan(0);
  });
});

describe('vat', () => {
  it('grafts the chosen element into the chosen slot and consumes it', () => {
    const w = quietWorld();
    w.player.inventory = [
      { element: 'legs', golden: false },
      { element: 'maw', golden: false },
    ];
    const feet = w.player.y + w.player.h;
    applyGraft(w, 0, 'legs');
    expect(w.player.body.legs).toEqual({ element: 'legs', golden: false, outcome: 'normal' });
    expect(w.player.inventory).toEqual([{ element: 'maw', golden: false }]);
    expect(w.player.profile.flags.walk).toBe(true);
    expect(w.player.y + w.player.h).toBe(feet); // taller, feet still on the floor
  });

  it('loses the replaced graft by default, returns it when configured', () => {
    const lose = quietWorld();
    lose.player.inventory = [{ element: 'legs', golden: false }, { element: 'maw', golden: false }];
    applyGraft(lose, 0, 'jaw');
    applyGraft(lose, 0, 'jaw');
    expect(lose.player.inventory).toEqual([]);

    const keep = quietWorld(1, (c) => (c.tuning.vat.replacedGraftReturns = true));
    keep.player.inventory = [{ element: 'legs', golden: false }, { element: 'maw', golden: false }];
    applyGraft(keep, 0, 'jaw');
    applyGraft(keep, 0, 'jaw');
    expect(keep.player.inventory).toEqual([{ element: 'legs', golden: false }]);
  });

  it('rewards the random graft and is reproducible from the seed', () => {
    const results = [9, 9, 10].map((seed) => {
      const w = quietWorld(seed);
      w.player.hp = 50;
      w.player.inventory = [
        { element: 'legs', golden: false },
        { element: 'maw', golden: false },
        { element: 'eyes', golden: true },
      ];
      const r = applyRandomGraft(w)!;
      expect(w.player.ichor).toBe(w.cfg.tuning.vat.randomRewardIchor);
      expect(w.player.hp).toBe(50 + w.cfg.tuning.vat.randomRewardHeal);
      expect(w.player.body[r.slot]).toEqual(r.graft);
      expect(r.rejected).toBe(false);
      expect(w.player.inventory).toHaveLength(2);
      return r;
    });
    expect(results[0]).toEqual(results[1]);
  });

  it('does nothing with an empty inventory', () => {
    const w = quietWorld();
    expect(applyRandomGraft(w)).toBeNull();
    expect(w.player.ichor).toBe(0);
  });
});
