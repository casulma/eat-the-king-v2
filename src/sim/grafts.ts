import { getAttack } from './config';
import { FLAGS, MULT_STATS, SLOTS, STATS } from './types';
import type { AttackDef, Body, BodyProfile, Effect, GameConfig, Graft, GraftCell, Slot } from './types';

export function emptyBody(): Body {
  return { skull: null, jaw: null, arms: null, torso: null, legs: null, back: null };
}

export function getCell(cfg: GameConfig, element: string, slot: Slot): GraftCell {
  const cell = cfg.grafts.elements[element]?.cells[slot];
  if (!cell) throw new Error(`No graft cell for ${element} on ${slot}`);
  return cell;
}

export function efficiencyOf(cfg: GameConfig, graft: Graft): number {
  return cfg.grafts.outcomes[graft.outcome ?? 'normal']?.efficiency ?? 1;
}

/** Scales the numeric part of an effect by the efficiency of the graft. */
function scaleEffect(cfg: GameConfig, e: Effect, k: number): Effect {
  if (k === 1) return e;
  switch (e.type) {
    case 'stat':
      return { ...e, value: e.op === 'mul' ? 1 + (e.value - 1) * k : e.value * k };
    case 'attack':
      return { ...e, scale: (e.scale ?? 1) * k };
    case 'vision':
      if (e.mode === 'full') return k < 1 ? { type: 'vision', mode: 'radius', radius: cfg.grafts.impairedSightRadius * k } : e;
      if (e.mode === 'radius') return { ...e, radius: e.radius * k };
      if (e.mode === 'cone') return { ...e, range: e.range * k };
      return { ...e, height: e.height * k };
    default:
      return e;
  }
}

/**
 * Effects of one graft in one slot: the cell, its golden extras, scaled by how the graft took,
 * plus the unwanted tissue of a degenerate graft.
 */
export function cellEffects(cfg: GameConfig, graft: Graft, slot: Slot): Effect[] {
  const cell = getCell(cfg, graft.element, slot);
  const own = graft.golden ? [...cell.effects, ...cell.golden.effects] : cell.effects;
  const k = efficiencyOf(cfg, graft);
  const mutation = graft.mutation ? (cfg.grafts.mutations[graft.mutation]?.effects ?? []) : [];
  return [...own.map((e) => scaleEffect(cfg, e, k)), ...mutation];
}

export function describeCell(cfg: GameConfig, graft: Graft, slot: Slot): { name: string; desc: string } {
  const cell = getCell(cfg, graft.element, slot);
  const tags: string[] = [];
  if (graft.golden) tags.push('doré');
  if (graft.outcome && graft.outcome !== 'normal') tags.push(cfg.grafts.outcomes[graft.outcome]?.name ?? graft.outcome);
  const mutation = graft.mutation ? cfg.grafts.mutations[graft.mutation] : undefined;
  return {
    name: tags.length ? `${cell.name} (${tags.join(', ')})` : cell.name,
    desc: [cell.desc, graft.golden ? cell.golden.desc : '', mutation ? `${mutation.name} : ${mutation.desc}` : '']
      .filter(Boolean)
      .join(' '),
  };
}
/** Turns a body into what the simulation and the renderer need to know about it. */
export function resolveProfile(cfg: GameConfig, body: Body): BodyProfile {
  const stats = Object.fromEntries(STATS.map((s) => [s, MULT_STATS.includes(s) ? 1 : 0])) as BodyProfile['stats'];
  const flags = Object.fromEntries(FLAGS.map((f) => [f, false])) as BodyProfile['flags'];
  const profile: BodyProfile = { stats, flags, vision: [], fullVision: false, attacks: {}, stature: 0, scale: 1 };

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
        {
          const def = getAttack(cfg, e.attack);
          const scale = e.scale ?? 1;
          profile.attacks[e.button] = { id: e.attack, def: scaleAttack(def, scale), scale };
        }
        break;
    }
  }
  // A body made of grafts that took well grows taller and stronger.
  const st = cfg.tuning.stature;
  for (const slot of SLOTS) {
    const graft = body[slot];
    if (!graft) continue;
    const k = efficiencyOf(cfg, graft);
    profile.stature += (k < 1 ? 0 : k > 1 ? 2 : 1) + (graft.golden ? 1 : 0);
  }
  stats.maxHpBonus += profile.stature * st.hpPerPoint;
  stats.damageMult *= 1 + profile.stature * st.damagePerPoint;
  profile.scale = Math.min(st.maxScale, 1 + profile.stature * st.scalePerPoint);
  return profile;
}

export function scaleAttack(def: AttackDef, scale: number): AttackDef {
  return scale === 1 ? def : { ...def, damage: Math.max(1, Math.round(def.damage * scale)) };
}
