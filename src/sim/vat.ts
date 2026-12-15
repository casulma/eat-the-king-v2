import { emit } from './combat';
import { refreshProfile } from './player';
import { worldRng } from './rng';
import { SLOTS } from './types';
import type { Graft, Slot, World } from './types';

/** Index of the vat the player can reach, or -1. */
export function nearbyVat(world: World): number {
  const p = world.player;
  const range = world.cfg.tuning.vat.interactRange;
  const cx = p.x + p.w / 2;
  const feet = p.y + p.h;
  return world.cfg.room.vats.findIndex((v) => Math.abs(v.x - cx) <= range && Math.abs(v.y - feet) <= 24);
}

export function closeVat(world: World): void {
  if (world.mode === 'vat') world.mode = 'play';
}

export interface GraftResult {
  /** The graft as it ended up, with its outcome. */
  graft: Graft;
  slot: Slot;
  rejected: boolean;
}

/** How a graft takes: healthy, necrosed, thriving, degenerate or rejected. Weights are data. */
export function rollOutcome(world: World, graft: Graft): Graft {
  const table = world.cfg.grafts;
  if (graft.stable) return { ...graft, outcome: 'normal' };
  const rng = worldRng(world);
  const weights = Object.fromEntries(Object.entries(table.outcomes).map(([id, o]) => [id, o.weight]));
  const outcome = rng.weighted(weights);
  const mutations = Object.keys(table.mutations);
  const mutates = table.outcomes[outcome]?.mutates && mutations.length > 0;
  return mutates ? { ...graft, outcome, mutation: rng.pick(mutations) } : { ...graft, outcome };
}

function graftInto(world: World, invIndex: number, slot: Slot, random: boolean): GraftResult | null {
  const p = world.player;
  const raw = p.inventory[invIndex];
  if (!raw) return null;
  p.inventory.splice(invIndex, 1);
  const graft = rollOutcome(world, raw);
  const rejected = world.cfg.grafts.outcomes[graft.outcome ?? 'normal']?.rejected ?? false;
  if (!rejected) {
    const previous = p.body[slot];
    if (previous && world.cfg.tuning.vat.replacedGraftReturns) {
      p.inventory.push({ element: previous.element, golden: previous.golden });
    }
    p.body[slot] = graft;
    refreshProfile(world);
  }
  emit(world, { type: 'graft', slot, graft, random, rejected });
  return { graft, slot, rejected };
}

/** Grafts the chosen inventory element into the chosen slot. The graft may not take as hoped. */
export function applyGraft(world: World, invIndex: number, slot: Slot): GraftResult | null {
  return graftInto(world, invIndex, slot, false);
}

/** Surrenders to chance: random element, random slot, and a reward for it. */
export function applyRandomGraft(world: World): GraftResult | null {
  const p = world.player;
  if (p.inventory.length === 0) return null;
  const rng = worldRng(world);
  const invIndex = rng.int(p.inventory.length);
  const slot = rng.pick(SLOTS);
  const result = graftInto(world, invIndex, slot, true);
  if (!result) return null;
  const v = world.cfg.tuning.vat;
  p.ichor += v.randomRewardIchor;
  p.hp = Math.min(p.maxHp, p.hp + v.randomRewardHeal);
  return result;
}
