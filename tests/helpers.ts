import { defaultConfig } from '../src/sim/config';
import { refreshProfile } from '../src/sim/player';
import { NO_INPUT } from '../src/sim/types';
import type { Body, GameConfig, InputFrame, World } from '../src/sim/types';
import { createWorld, stepWorld } from '../src/sim/world';

/** Every graft takes normally, and no scripted first drop. */
export function calm(cfg: GameConfig): GameConfig {
  for (const [id, o] of Object.entries(cfg.grafts.outcomes)) o.weight = id === 'normal' ? 1 : 0;
  cfg.tuning.drops.firstKillGivesRoomDrop = false;
  return cfg;
}

/** A quiet world: no scripted carcass, no enemies, no respawn. */
export function quietWorld(seed = 1, tweak?: (cfg: GameConfig) => void): World {
  const cfg = calm(defaultConfig());
  for (const room of Object.values(cfg.level.rooms)) room.enemies = [];
  cfg.tuning.room.carcassFallSeconds = 1e9;
  cfg.tuning.room.respawnSeconds = 0;
  cfg.tuning.clock.enabled = false;
  tweak?.(cfg);
  const world = createWorld(cfg, seed);
  run(world, 30); // let the glob settle on the floor
  return world;
}

export function input(partial: Partial<InputFrame> = {}): InputFrame {
  return { ...NO_INPUT, ...partial };
}

export function run(world: World, frames: number, partial: Partial<InputFrame> = {}): void {
  const frame = input(partial);
  for (let i = 0; i < frames; i++) stepWorld(world, frame);
}

export function setBody(world: World, body: Partial<Record<keyof Body, string>>, golden = false): void {
  for (const [slot, element] of Object.entries(body)) {
    world.player.body[slot as keyof Body] = { element, golden };
  }
  refreshProfile(world);
}
