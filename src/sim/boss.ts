import { centerOf, damagePlayer, emit, spawnProjectile } from './combat';
import { getAttack, getEnemyDef } from './config';
import { spawnEnemy } from './enemies';
import { approach, hitboxRect, moveAndCollide, overlaps, DT } from './physics';
import { worldRng } from './rng';
import type { Enemy, World } from './types';

/** Creates the boss and its limbs. One limb, drawn by the seed, is golden. */
export function spawnBoss(world: World, type: string, x: number, y: number): Enemy {
  const def = getEnemyDef(world.cfg, type);
  const core = spawnEnemy(world, type, x, y, false);
  const specs = def.limbs ?? [];
  const goldenIndex = specs.length > 0 ? worldRng(world).int(specs.length) : -1;
  const limbs = specs.map((spec, i) => {
    const limb = spawnEnemy(world, spec.type, x, y, i === goldenIndex);
    return { id: limb.id, type: spec.type };
  });
  world.boss = { id: core.id, type, limbs, action: null, frame: 0, cooldown: def.cooldownFrames ?? 60, hit: false, box: null, defeated: false, followTimer: 0 };
  placeLimbs(world, core);
  return core;
}

export function bossCore(world: World): Enemy | null {
  const boss = world.boss;
  if (!boss || boss.defeated) return null;
  return world.enemies.find((e) => e.id === boss.id) ?? null;
}

/** Limbs still attached, wherever the boss is. */
export function livingLimbs(world: World, list: Enemy[] = world.enemies): Enemy[] {
  const ids = new Set(world.boss?.limbs.map((l) => l.id));
  return list.filter((e) => ids.has(e.id));
}

function placeLimbs(world: World, core: Enemy): void {
  const specs = getEnemyDef(world.cfg, core.type).limbs ?? [];
  const c = centerOf(core);
  for (const limb of livingLimbs(world)) {
    const spec = specs.find((s) => s.type === limb.type);
    if (!spec) continue;
    limb.x = c.x + core.facing * spec.dx - limb.w / 2;
    limb.y = c.y + spec.dy - limb.h / 2;
    limb.vx = 0;
    limb.vy = 0;
    limb.facing = core.facing;
    limb.grounded = core.grounded;
    limb.state = 'idle';
  }
}

/** Called when a boss part dies: a severed limb just falls off; the core takes the rest with it. */
export function onBossPartKilled(world: World, e: Enemy): void {
  const boss = world.boss;
  if (!boss) return;
  const c = centerOf(e);
  if (e.id === boss.id) {
    const attached = new Set(boss.limbs.map((l) => l.id));
    world.enemies = world.enemies.filter((o) => !attached.has(o.id));
    boss.limbs = [];
    boss.defeated = true;
    boss.action = null;
    boss.box = null;
    emit(world, { type: 'bossDeath', x: c.x, y: c.y });
    return;
  }
  const before = boss.limbs.length;
  boss.limbs = boss.limbs.filter((l) => l.id !== e.id);
  if (boss.limbs.length === before) return;
  emit(world, { type: 'sever', x: c.x, y: c.y, name: getEnemyDef(world.cfg, e.type).name, golden: e.golden });
  // Losing the limb it was striking with cuts the attack short.
  const spec = getEnemyDef(world.cfg, boss.type).limbs?.find((s) => s.type === e.type);
  if (spec && boss.action === spec.attack) {
    boss.action = null;
    boss.box = null;
    boss.cooldown = 30;
  }
}

/** Brings the boss into the room the player is in: it drops from above, limbs and wounds intact. */
export function summonBoss(world: World): void {
  const plan = world.cfg.level.plan;
  if (world.cleared || world.boss?.defeated) return;
  const t = world.cfg.tuning.clock;
  const p = world.player;
  const px = p.x + p.w / 2;
  const side = px < world.room.width / 2 ? 1 : -1;
  const x = Math.min(Math.max(px + side * t.dropMaxDistance, 40), world.room.width - 40);
  if (!world.boss) {
    const bossRoom = plan.boss ? world.cfg.level.rooms[plan.boss] : undefined;
    const type = bossRoom?.enemies.find((spec) => getEnemyDef(world.cfg, spec.type).ai === 'boss')?.type;
    if (!type) return;
    spawnBoss(world, type, x, -90);
  } else if (!bossCore(world)) {
    const boss = world.boss;
    const ids = new Set([boss.id, ...boss.limbs.map((l) => l.id)]);
    const here = world.nodes[world.node];
    for (const node of world.nodes) {
      // The current room's list is the live one: nothing to fetch from it.
      if (node === here || node.enemies === world.enemies) continue;
      const parts = node.enemies.filter((e) => ids.has(e.id));
      if (parts.length === 0) continue;
      node.enemies = node.enemies.filter((e) => !ids.has(e.id));
      world.enemies.push(...parts);
    }
    const core = bossCore(world);
    if (!core) return;
    core.x = x - core.w / 2;
    core.y = -90;
    core.vx = 0;
    core.vy = 0;
    core.grounded = false;
    core.state = 'fall';
    boss.action = null;
    boss.box = null;
    boss.cooldown = 60;
    placeLimbs(world, core);
  } else {
    return;
  }
  if (world.boss) world.boss.followTimer = 0;
  emit(world, { type: 'bossArrives' });
}

export function updateBoss(world: World): void {
  const boss = world.boss;
  const core = bossCore(world);
  if (!boss || !core) return;
  const t = world.cfg.tuning;
  const def = getEnemyDef(world.cfg, core.type);
  const p = world.player;
  const friction = t.combat.enemyFriction * DT;
  boss.box = null;

  const wasGrounded = core.grounded;
  core.vy = Math.min(core.vy + t.gravity.fall * DT, t.gravity.maxFall);
  const pc = centerOf(p);
  const cc = centerOf(core);
  const dx = pc.x - cc.x;
  const dist = Math.abs(dx);
  const alive = p.state !== 'dead';
  const limbs = livingLimbs(world);

  if (core.state === 'fall') {
    core.vx = 0;
  } else if (boss.action) {
    const a = getAttack(world.cfg, boss.action);
    boss.frame++;
    const f = boss.frame;
    if (f === a.startup) {
      emit(world, { type: 'attack', x: cc.x, y: cc.y, by: 'enemy' });
      if (a.impulse) core.vx = a.impulse.x * core.facing;
      if (a.projectile) spawnProjectile(world, 'enemy', { x: cc.x, y: core.y + 8 }, { x: pc.x - cc.x, y: pc.y - (core.y + 8) }, a, a.damage);
    }
    const active = f >= a.startup && f < a.startup + a.active;
    if (active && a.hitbox) {
      boss.box = hitboxRect(core, core.facing, a.hitbox);
      if (!boss.hit && overlaps(boss.box, p)) {
        const dir = Math.sign(dx) || core.facing;
        if (damagePlayer(world, a.damage, a.type, cc.x, { x: a.knockback.x * dir, y: a.knockback.y }, a.hitstop)) boss.hit = true;
      }
    }
    // A charge keeps its speed until it ends; everything else plants its feet.
    if (!(active && a.impulse)) core.vx = approach(core.vx, 0, friction);
    if (f >= a.startup + a.active + a.recovery) {
      boss.action = null;
      const total = Math.max(1, def.limbs?.length ?? 1);
      boss.cooldown = Math.round((def.cooldownFrames ?? 60) * (0.5 + (0.5 * limbs.length) / total));
    }
  } else {
    if (alive) core.facing = dx >= 0 ? 1 : -1;
    const speed = def.speed ?? 0;
    core.vx = alive && dist > (def.keepAway ?? 0) ? core.facing * speed : approach(core.vx, 0, friction);
    if (boss.cooldown > 0) boss.cooldown--;
    if (alive && boss.cooldown === 0 && core.grounded && dist < (def.aggroRange ?? 0)) {
      const options = (def.limbs ?? []).filter((spec) => limbs.some((l) => l.type === spec.type)).map((spec) => ({ attack: spec.attack, range: spec.range }));
      if (limbs.length < (def.soloBelowLimbs ?? 1)) options.push(...(def.solo ?? []));
      const inRange = options.filter((o) => dist <= o.range);
      if (inRange.length > 0) {
        boss.action = worldRng(world).pick(inRange).attack;
        boss.frame = 0;
        boss.hit = false;
        emit(world, { type: 'windup', x: cc.x, y: cc.y });
      }
    }
  }

  const landing = moveAndCollide(core, world.room.solids, DT);
  if (core.state === 'fall' && core.grounded) {
    core.state = 'idle';
    emit(world, { type: 'impact', x: core.x + core.w / 2, y: core.y + core.h });
  } else if (!wasGrounded && landing > 300) {
    emit(world, { type: 'land', x: core.x + core.w / 2, y: core.y + core.h });
  }
  placeLimbs(world, core);
}
