import { getAttack } from './config';
import { FLAGS, SLOTS, STATS } from './types';
import type { Body, BodyProfile, Effect, GameConfig, Graft, GraftCell, Slot } from './types';

export function emptyBody(): Body {
  return { head: null, arms: null, legs: null, back: null };
}

export function getCell(cfg: GameConfig, element: string, slot: Slot): GraftCell {
  const cell = cfg.grafts.elements[element]?.cells[slot];
  if (!cell) throw new Error(`No graft cell for ${element} on ${slot}`);
  return cell;
}

/** Effects of one graft in one slot; golden grafts add their extra effects after the base ones. */
export function cellEffects(cfg: GameConfig, graft: Graft, slot: Slot): Effect[] {
  const cell = getCell(cfg, graft.element, slot);
  return graft.golden ? [...cell.effects, ...cell.golden.effects] : cell.effects;
}

export function describeCell(cfg: GameConfig, graft: Graft, slot: Slot): { name: string; desc: string } {
  const cell = getCell(cfg, graft.element, slot);
  return graft.golden
    ? { name: `${cell.name} (doré)`, desc: `${cell.desc} ${cell.golden.desc}` }
    : { name: cell.name, desc: cell.desc };
}

/** Turns a body into what the simulation and the renderer need to know about it. */
export function resolveProfile(cfg: GameConfig, body: Body): BodyProfile {
  const stats = Object.fromEntries(STATS.map((s) => [s, s === 'moveSpeedMult' ? 1 : 0])) as BodyProfile['stats'];
  const flags = Object.fromEntries(FLAGS.map((f) => [f, false])) as BodyProfile['flags'];
  const profile: BodyProfile = { stats, flags, vision: [], fullVision: false, attacks: {} };

  const effects: Effect[] = [...cfg.grafts.base];
  for (const slot of SLOTS) {
    const graft = body[slot];
    if (graft) effects.push(...cellEffects(cfg, graft, slot));
  }

  for (const e of effects) {
    switch (e.type) {
      case 'stat':
        if (e.op === 'add') stats[e.stat] += e.value;
        else if (e.op === 'mul') stats[e.stat] *= e.value;
        else stats[e.stat] = Math.max(stats[e.stat], e.value);
        break;
      case 'flag':
        flags[e.flag] = true;
        break;
      case 'vision':
        if (e.mode === 'full') profile.fullVision = true;
        profile.vision.push(e);
        break;
      case 'attack':
        profile.attacks[e.button] = { id: e.attack, def: getAttack(cfg, e.attack) };
        break;
    }
  }
  return profile;
}
