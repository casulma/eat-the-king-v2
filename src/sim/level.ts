import { emit } from './combat';
import { getRoom } from './config';
import { worldRng } from './rng';
import { DOORS } from './types';
import type { DoorId, DoorLink, GameConfig, LevelNode, World } from './types';
import type { Rng } from './rng';

const node = (room: string): LevelNode => ({ room, links: {}, visited: false, enemies: [], corpses: [] });

/**
 * Chains the hand-made rooms of the level for one run: the start, then combat rooms drawn by the
 * seed with the vat room slipped among them. The boss waits behind a branch of the first room.
 */
export function buildLevel(cfg: GameConfig, rng: Rng): LevelNode[] {
  const plan = cfg.level.plan;
  const pool = [...plan.combat];
  const combat: string[] = [];
  while (combat.length < plan.combatCount && pool.length > 0) combat.push(...pool.splice(rng.int(pool.length), 1));
  // Never straight after the start: the first vat room must be earned.
  if (cfg.level.rooms[plan.vat]) combat.splice(Math.min(combat.length, 1 + rng.int(Math.max(1, combat.length))), 0, plan.vat);
  const nodes = [plan.start, ...combat].map(node);
  for (let i = 0; i + 1 < nodes.length; i++) {
    nodes[i]!.links.exit = { to: i + 1, door: 'entry', sealed: false };
    nodes[i + 1]!.links.entry = { to: i, door: 'exit', sealed: false };
  }
  const gate = nodes.find((n, i) => i > 0 && getRoom(cfg, n.room).doors.branch);
  if (gate && plan.bossSealed) gate.links.branch = { to: -1, door: 'entry', sealed: true };
  else if (gate && plan.boss && cfg.level.rooms[plan.boss]) {
    nodes.push(node(plan.boss));
    gate.links.branch = { to: nodes.length - 1, door: 'entry', sealed: false };
    nodes[nodes.length - 1]!.links.entry = { to: nodes.indexOf(gate), door: 'branch', sealed: false };
  }
  // The golden niche: an optional detour off a later room, for those who want the risk.
  if (plan.golden && cfg.level.rooms[plan.golden]) {
    const hosts = [...nodes.keys()].filter((i) => i > 0 && nodes[i] !== gate && getRoom(cfg, nodes[i]!.room).doors.branch && !nodes[i]!.links.branch);
    if (hosts.length > 0) {
      const host = hosts[rng.int(hosts.length)]!;
      nodes.push(node(plan.golden));
      nodes[host]!.links.branch = { to: nodes.length - 1, door: 'entry', sealed: false };
      nodes[nodes.length - 1]!.links.entry = { to: host, door: 'branch', sealed: false };
    }
  }
  return nodes;
}

/** The door the player stands in front of, if it leads somewhere. */
export function nearbyDoor(world: World): { id: DoorId; link: DoorLink } | null {
  const p = world.player;
  const range = world.cfg.tuning.level.doorRange;
  const cx = p.x + p.w / 2;
  const feet = p.y + p.h;
  const links = world.nodes[world.node]?.links ?? {};
  for (const id of DOORS) {
    const at = world.room.doors[id];
    const link = links[id];
    if (at && link && Math.abs(at.x - cx) <= range && Math.abs(at.y - feet) <= 24) return { id, link };
  }
  return null;
}

/** Walks through a door: the room left behind keeps its enemies and corpses as they were. */
export function useDoor(world: World, spawn: (world: World) => void): boolean {
  const near = nearbyDoor(world);
  if (!near) return false;
  const fighting = world.enemies.some((e) => e.type !== 'carcass');
  if (near.link.sealed || near.link.to < 0) {
    emit(world, { type: 'doorRefused', reason: 'sealed' });
    return true;
  }
  if (fighting && world.cfg.tuning.level.doorsLockedInCombat) {
    emit(world, { type: 'doorRefused', reason: 'combat' });
    return true;
  }
  const from = world.nodes[world.node];
  const to = world.nodes[near.link.to];
  if (!from || !to) return false;
  from.enemies = world.enemies;
  from.corpses = world.corpses;
  world.node = near.link.to;
  world.room = getRoom(world.cfg, to.room);
  world.enemies = to.enemies;
  world.corpses = to.corpses;
  world.projectiles = [];
  world.hazards = [];
  world.player.burn = 0;
  world.respawnTimer = 0;
  const first = !to.visited;
  to.visited = true;
  if (first) spawn(world);

  const p = world.player;
  const at = world.room.doors[near.link.door] ?? world.room.playerSpawn;
  p.x = at.x - p.w / 2;
  p.y = at.y - p.h;
  p.vx = 0;
  p.vy = 0;
  emit(world, { type: 'room', name: world.room.name, first });
  return true;
}

export function createLevel(world: World): void {
  world.nodes = buildLevel(world.cfg, worldRng(world));
  world.node = 0;
  world.nodes[0]!.visited = true;
}
