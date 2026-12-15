import { centerOf, emit, resolveEnemyHits, resolvePlayerHits, updateBurn, updateCorpses, updateHazards, updateProjectiles } from './combat';
import { spawnBoss, updateBoss } from './boss';
import { updateClock } from './clock';
import { getEnemyDef, getRoom } from './config';
import { createLevel, useDoor } from './level';
import { spawnEnemy, updateEnemies } from './enemies';
import { overlaps } from './physics';
import { createPlayer, updatePlayer } from './player';
import { NO_INPUT } from './types';
import type { GameConfig, InputFrame, World } from './types';
import { nearbyVat } from './vat';

export function createWorld(cfg: GameConfig, seed: number): World {
  const start = getRoom(cfg, cfg.level.plan.start);
  const world: World = {
    cfg,
    room: start,
    nodes: [],
    node: 0,
    seed,
    rngState: seed | 0,
    frame: 0,
    hitstop: 0,
    mode: 'play',
    deadFrames: 0,
    player: createPlayer(cfg, start.playerSpawn),
    enemies: [],
    corpses: [],
    projectiles: [],
    hazards: [],
    events: [],
    nextId: 1,
    carcassSpawned: false,
    firstKillDone: false,
    respawnTimer: 0,
    boss: null,
    cleared: false,
    clock: { running: false, frame: 0, tolls: 0, huntTimer: 0 },
    prevInput: { ...NO_INPUT },
  };
  createLevel(world);
  spawnWave(world, false);
  return world;
}

/** Spawns the room's enemies, on the ground or falling from the sky. */
export function spawnWave(world: World, fromSky: boolean): void {
  for (const spec of world.room.enemies) {
    const def = getEnemyDef(world.cfg, spec.type);
    // Stand on (or float above) the lowest ground under the spawn point.
    let ground = 0;
    for (const s of world.room.solids) {
      if (spec.x >= s.x && spec.x <= s.x + s.w) ground = Math.max(ground, s.y);
    }
    const y = ground - def.h - (def.hover ?? 0) - 1;
    if (def.ai === 'boss') {
      // There is only one: if it already left its room to hunt, it is not here.
      if (!world.boss) spawnBoss(world, spec.type, spec.x, ground - def.h - 1);
      continue;
    }
    const count = spec.count ?? 1;
    for (let i = 0; i < count; i++) {
      const x = spec.x + (i - (count - 1) / 2) * (def.w + 4);
      spawnEnemy(world, spec.type, x, fromSky ? -40 - i * 12 : y, spec.golden);
    }
  }
}

function updateBuffers(world: World, input: InputFrame, frozen: boolean): void {
  const b = world.player.buffers;
  const prev = world.prevInput;
  const frames = world.cfg.tuning.input.bufferFrames;
  for (const key of ['jump', 'attack', 'special', 'dodge'] as const) {
    if (input[key] && !prev[key]) b[key] = frames;
    else if (!frozen && b[key] > 0) b[key]--;
  }
}

function updateRoomScript(world: World): void {
  const t = world.cfg.tuning.room;
  const carcass = world.room.carcass;
  if (carcass && !world.carcassSpawned && world.frame >= t.carcassFallSeconds * 60) {
    world.carcassSpawned = true;
    spawnEnemy(world, 'carcass', carcass.x, carcass.y, false);
  }
  const fighters = world.enemies.some((e) => e.type !== 'carcass');
  if (fighters || t.respawnSeconds <= 0 || !world.room.respawns) {
    world.respawnTimer = 0;
  } else if (++world.respawnTimer >= t.respawnSeconds * 60) {
    world.respawnTimer = 0;
    spawnWave(world, true);
  }
}

/** Without a maw the glob absorbs slowly; with one it devours. */
function updateEating(world: World): void {
  const p = world.player;
  const t = world.cfg.tuning.eat;
  if (p.state !== 'free') return;
  const reach = { x: p.x - t.reach, y: p.y, w: p.w + t.reach * 2, h: p.h };
  const corpse = world.corpses.find((c) => c.grounded && overlaps(c, reach));
  if (!corpse) return;
  const seconds = p.profile.flags.devour ? t.devourSeconds : t.absorbSeconds;
  corpse.progress += 1 / Math.max(1, seconds * 60);
  if (corpse.progress < 1) return;
  world.corpses = world.corpses.filter((c) => c !== corpse);
  p.inventory.push(...corpse.loot);
  const eaten = getEnemyDef(world.cfg, corpse.type);
  p.hp = Math.min(p.maxHp, p.hp + t.heal + p.profile.stats.eatHeal + (eaten.eatHeal ?? 0));
  const c = centerOf(corpse);
  emit(world, { type: 'eat', x: c.x, y: c.y, loot: corpse.loot });
  // Eating the boss ends the level.
  if (eaten.ai === 'boss' && !world.cleared) {
    world.cleared = true;
    emit(world, { type: 'levelCleared' });
  }
}

/** Advances the world by exactly one sixtieth of a second. */
export function stepWorld(world: World, input: InputFrame): void {
  world.events = [];
  const frozen = world.mode === 'vat' || world.hitstop > 0;
  updateBuffers(world, input, frozen);
  const interactPressed = input.interact && !world.prevInput.interact;
  world.prevInput = { ...input };
  if (world.mode === 'vat') return;
  if (world.hitstop > 0) {
    world.hitstop--;
    return;
  }

  world.frame++;
  if (world.mode === 'dead') world.deadFrames++;
  else {
    updateRoomScript(world);
    updateClock(world);
  }

  updatePlayer(world, input);
  updateEnemies(world);
  updateBoss(world);
  updateProjectiles(world);
  resolvePlayerHits(world);
  resolveEnemyHits(world);
  updateHazards(world);
  updateBurn(world);
  updateCorpses(world);
  updateEating(world);

  const p = world.player;
  if (world.mode === 'play' && interactPressed && p.state === 'free' && p.grounded && nearbyVat(world) >= 0) {
    world.mode = 'vat';
    p.vx = 0;
    emit(world, { type: 'vatOpen' });
  } else if (world.mode === 'play' && interactPressed && p.state === 'free' && p.grounded) {
    useDoor(world, (w) => spawnWave(w, false));
  }
}
