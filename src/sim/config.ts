import tuning from '../data/tuning.json';
import attacks from '../data/attacks.json';
import enemies from '../data/enemies.json';
import grafts from '../data/grafts.json';
import level from '../data/level.json';
import type { AttackDef, AttackEntry, EnemyDef, GameConfig, GraftTable, LevelDef, RoomDef } from './types';

/** A fresh, mutable copy of the default configuration. */
export function defaultConfig(): GameConfig {
  return structuredClone({
    tuning,
    attacks: attacks as Record<string, AttackEntry>,
    enemies: enemies as Record<string, EnemyDef>,
    grafts: grafts as unknown as GraftTable,
    level: level as LevelDef,
  });
}

/** Resolves an attack by id, following `extends` chains. */
export function getAttack(cfg: GameConfig, id: string): AttackDef {
  const entry = cfg.attacks[id];
  if (!entry) throw new Error(`Unknown attack: ${id}`);
  const { extends: parent, ...own } = entry;
  const merged = parent ? { ...getAttack(cfg, parent), ...own } : own;
  return merged as AttackDef;
}

export function getEnemyDef(cfg: GameConfig, type: string): EnemyDef {
  const def = cfg.enemies[type];
  if (!def) throw new Error(`Unknown enemy: ${type}`);
  return def;
}

export function getRoom(cfg: GameConfig, id: string): RoomDef {
  const room = cfg.level.rooms[id];
  if (!room) throw new Error(`Unknown room: ${id}`);
  return room;
}
