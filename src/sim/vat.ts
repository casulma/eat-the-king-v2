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

function graftInto(world: World, invIndex: number, slot: Slot, random: boolean): Graft | null {
  const p = world.player;
  const graft = p.inventory[invIndex];
  if (!graft) return null;
  p.inventory.splice(invIndex, 1);
  const previous = p.body[slot];
  if (previous && world.cfg.tuning.vat.replacedGraftReturns) p.inventory.push(previous);
  p.body[slot] = graft;
  refreshProfile(world);
  emit(world, { type: 'graft', slot, graft, random });
  return graft;
}

/** Grafts the chosen inventory element into the chosen slot. */
export function applyGraft(world: World, invIndex: number, slot: Slot): Graft | null {
  return graftInto(world, invIndex, slot, false);
}

/** Surrenders to chance: random element, random slot, and a reward for it. */
export function applyRandomGraft(world: World): { graft: Graft; slot: Slot } | null {
  const p = world.player;
  if (p.inventory.length === 0) return null;
  const rng = worldRng(world);
  const invIndex = rng.int(p.inventory.length);
  const slot = rng.pick(SLOTS);
  const graft = graftInto(world, invIndex, slot, true);
  if (!graft) return null;
  const v = world.cfg.tuning.vat;
  p.ichor += v.randomRewardIchor;
  p.hp = Math.min(p.maxHp, p.hp + v.randomRewardHeal);
  return { graft, slot };
}
