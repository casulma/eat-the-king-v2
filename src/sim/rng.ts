import type { World } from './types';

/** mulberry32: returns the next state and a float in [0, 1). */
export function nextRandom(state: number): { state: number; value: number } {
  const s = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { state: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

/** Seeded generator. Its state lives in an object so that it can sit in the world. */
export class Rng {
  constructor(private readonly holder: { rngState: number }) {}

  static fromSeed(seed: number): Rng {
    return new Rng({ rngState: seed | 0 });
  }

  next(): number {
    const r = nextRandom(this.holder.rngState);
    this.holder.rngState = r.state;
    return r.value;
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('pick() on an empty list');
    return items[this.int(items.length)] as T;
  }

  /** Picks a key with a probability proportional to its weight. */
  weighted(weights: Record<string, number>): string {
    const entries = Object.entries(weights).filter(([, w]) => w > 0);
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    if (total <= 0) throw new Error('weighted() needs a positive weight');
    let roll = this.next() * total;
    for (const [key, w] of entries) {
      roll -= w;
      if (roll < 0) return key;
    }
    return (entries[entries.length - 1] as [string, number])[0];
  }
}

export function worldRng(world: World): Rng {
  return new Rng(world);
}
