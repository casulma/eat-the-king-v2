import { describe, expect, it } from 'vitest';
import { defaultConfig } from '../src/sim/config';
import { rollLoot } from '../src/sim/drops';
import { Rng } from '../src/sim/rng';

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = Rng.fromSeed(42);
    const b = Rng.fromSeed(42);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(new Set(seqA).size).toBe(20);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('differs between seeds', () => {
    expect(Rng.fromSeed(1).next()).not.toBe(Rng.fromSeed(2).next());
  });

  it('respects weights', () => {
    const rng = Rng.fromSeed(7);
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 10000; i++) counts[rng.weighted({ a: 3, b: 1, c: 0 })]!++;
    expect(counts.c).toBe(0);
    expect(counts.a! / counts.b!).toBeGreaterThan(2.6);
    expect(counts.a! / counts.b!).toBeLessThan(3.4);
  });
});

describe('drops', () => {
  const cfg = defaultConfig();
  const N = 20000;

  it('gives every guaranteed element of the first creature', () => {
    expect(rollLoot(Rng.fromSeed(1), cfg, 'carcass', false)).toEqual([
      { element: 'eyes', golden: false, stable: true },
      { element: 'legs', golden: false, stable: true },
      { element: 'maw', golden: false, stable: true },
    ]);
  });

  it('is a chance, never a certainty, at the configured rate', () => {
    const rng = Rng.fromSeed(3);
    let drops = 0;
    let golden = 0;
    for (let i = 0; i < N; i++) {
      const loot = rollLoot(rng, cfg, 'rampant', false);
      expect(loot.length).toBeLessThanOrEqual(1);
      if (loot[0]) drops++;
      if (loot[0]?.golden) golden++;
    }
    expect(drops / N).toBeCloseTo(cfg.tuning.drops.baseChance, 1);
    expect(golden / drops).toBeCloseTo(cfg.tuning.drops.goldenGraftChance, 1);
  });

  it('golden enemies drop more often and more golden grafts', () => {
    const rng = Rng.fromSeed(4);
    let drops = 0;
    let golden = 0;
    for (let i = 0; i < N; i++) {
      const loot = rollLoot(rng, cfg, 'rampant', true);
      if (loot[0]) drops++;
      if (loot[0]?.golden) golden++;
    }
    expect(drops / N).toBeCloseTo(cfg.tuning.drops.goldenEnemyChance, 1);
    expect(golden / drops).toBeCloseTo(cfg.tuning.drops.goldenGraftChanceFromGolden, 1);
  });

  it('follows the enemy drop table', () => {
    const rng = Rng.fromSeed(5);
    const counts: Record<string, number> = {};
    for (let i = 0; i < N; i++) {
      const g = rollLoot(rng, cfg, 'crieur', true)[0];
      if (g) counts[g.element] = (counts[g.element] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(['carapace', 'eyes', 'legs', 'maw']);
    expect(counts.eyes!).toBeGreaterThan(counts.carapace!);
  });

  it('reads the rate from the live configuration', () => {
    const local = defaultConfig();
    local.tuning.drops.baseChance = 0;
    const rng = Rng.fromSeed(6);
    for (let i = 0; i < 200; i++) expect(rollLoot(rng, local, 'rampant', false)).toEqual([]);
  });
});
