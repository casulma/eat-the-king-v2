import { emit } from './combat';
import { getEnemyDef } from './config';
import { bossCore, summonBoss } from './boss';
import { spawnEnemy } from './enemies';
import { worldRng } from './rng';
import type { Reinforcement, World } from './types';

/** Number of tolls in the level: one per planned wave, plus the last one. */
export function totalTolls(world: World): number {
  return world.cfg.level.plan.tolls.length + 1;
}

/** Leftovers of the King's meal fall into the room the player is in, never right on top of them. */
export function dropReinforcements(world: World, wave: Reinforcement[]): void {
  const t = world.cfg.tuning.clock;
  const rng = worldRng(world);
  const p = world.player;
  const px = p.x + p.w / 2;
  let fallen = 0;
  for (const spec of wave) {
    const def = getEnemyDef(world.cfg, spec.type);
    for (let i = 0; i < spec.count; i++) {
      const side = rng.chance(0.5) ? 1 : -1;
      const offset = t.dropMinDistance + rng.next() * (t.dropMaxDistance - t.dropMinDistance);
      const margin = def.w / 2 + 4;
      let x = px + side * offset;
      // Against a wall, fall on the other side of the player.
      if (x < margin || x > world.room.width - margin) x = px - side * offset;
      x = Math.min(Math.max(x, margin), world.room.width - margin);
      spawnEnemy(world, spec.type, x, -40 - fallen * 14, false);
      fallen++;
    }
  }
}

/**
 * The level clock. The bell rings at fixed intervals and each toll drops reinforcements; after
 * the last toll they keep coming. It only runs while the player is playing, and (by default)
 * only once they have left the starting room.
 */
export function updateClock(world: World): void {
  const t = world.cfg.tuning.clock;
  const clock = world.clock;
  if (!t.enabled || world.cleared) return;
  if (!clock.running) {
    if (t.startsOnLeavingStart && world.node === 0) return;
    clock.running = true;
  }
  const total = totalTolls(world);
  const hasBoss = Boolean(world.cfg.level.plan.boss) && !world.cfg.level.plan.bossSealed;
  if (clock.tolls >= total && hasBoss) {
    // The boss hunts: if the player slips into another room, it follows after a moment.
    const boss = world.boss;
    if (boss && !boss.defeated && !bossCore(world) && ++boss.followTimer >= t.bossFollowSeconds * 60) summonBoss(world);
    return;
  }
  if (clock.tolls >= total) {
    if (t.huntWaveSeconds > 0 && ++clock.huntTimer >= t.huntWaveSeconds * 60) {
      clock.huntTimer = 0;
      dropReinforcements(world, world.cfg.level.plan.huntWave);
    }
    return;
  }
  clock.frame++;
  if (clock.frame < (clock.tolls + 1) * t.bellSeconds * 60) return;
  clock.tolls++;
  const last = clock.tolls >= total;
  emit(world, { type: 'bell', toll: clock.tolls, last });
  if (last && hasBoss) summonBoss(world);
  else dropReinforcements(world, last ? world.cfg.level.plan.huntWave : (world.cfg.level.plan.tolls[clock.tolls - 1] ?? []));
}

/** 0..1 progress toward the next toll, for the display. */
export function clockProgress(world: World): number {
  const span = world.cfg.tuning.clock.bellSeconds * 60;
  return Math.min(1, (world.clock.frame - world.clock.tolls * span) / Math.max(1, span));
}
