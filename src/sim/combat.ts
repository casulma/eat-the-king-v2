import { getEnemyDef } from './config';
import { rollLoot } from './drops';
import { hitboxRect, moveAndCollide, overlaps, DT } from './physics';
import { worldRng } from './rng';
import type { AttackDef, DamageType, Enemy, GameEvent, Rect, Vec, World } from './types';

export function emit(world: World, event: GameEvent): void {
  world.events.push(event);
}

export function centerOf(r: Rect): Vec {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export function addHitstop(world: World, frames: number): void {
  const scaled = Math.round(frames * world.cfg.tuning.combat.hitstopMult);
  world.hitstop = Math.max(world.hitstop, scaled);
}

function killEnemy(world: World, e: Enemy): void {
  world.enemies = world.enemies.filter((other) => other !== e);
  const h = Math.max(6, Math.round(e.h * 0.6));
  let loot = rollLoot(worldRng(world), world.cfg, e.type, e.golden);
  // Sight comes early: the first fighter killed always gives the room's promised element.
  const isFighter = !getEnemyDef(world.cfg, e.type).guaranteed?.length;
  if (isFighter && !world.firstKillDone) {
    world.firstKillDone = true;
    const promised = world.cfg.room.firstKillDrop;
    if (world.cfg.tuning.drops.firstKillGivesRoomDrop && promised) {
      loot = [{ element: promised, golden: loot[0]?.element === promised && loot[0].golden }];
    }
  }
  world.corpses.push({
    id: world.nextId++,
    type: e.type,
    golden: e.golden,
    x: e.x,
    y: e.y + e.h - h,
    w: e.w,
    h,
    vy: 0,
    grounded: false,
    loot,
    progress: 0,
  });
  const c = centerOf(e);
  emit(world, { type: 'death', x: c.x, y: c.y, golden: e.golden });
}

/** `knockback` is already oriented (x signed). */
export function damageEnemy(world: World, e: Enemy, damage: number, knockback: Vec, hitstun: number): void {
  if (!world.enemies.includes(e)) return;
  e.hp -= damage;
  const c = centerOf(e);
  emit(world, { type: 'hit', x: c.x, y: c.y, damage, target: 'enemy', heavy: damage >= 25 });
  if (e.hp <= 0) {
    killEnemy(world, e);
    return;
  }
  e.vx = knockback.x;
  e.vy = knockback.y;
  if (knockback.y < 0) e.grounded = false;
  e.state = 'hurt';
  e.stateFrame = 0;
  e.hurtFrames = hitstun;
}

/** Returns false when the hit was avoided (invulnerability). */
export function damagePlayer(
  world: World,
  damage: number,
  type: DamageType,
  sourceX: number,
  knockback: Vec,
  hitstop: number,
  meleeAttacker?: Enemy,
): boolean {
  const p = world.player;
  const t = world.cfg.tuning;
  if (p.state === 'dead' || p.iframes > 0) return false;
  if (p.state === 'dodge' && p.stateFrame < t.dodge.iframes) return false;

  const stats = p.profile.stats;
  const c = centerOf(p);
  const fromBehind = (sourceX - c.x) * p.facing < 0;
  let reduction = type === 'physical' ? stats.armor : stats.psychicResist;
  if (fromBehind) reduction = 1 - (1 - reduction) * (1 - stats.rearGuard);
  reduction = Math.min(Math.max(reduction, 0), t.combat.maxDamageReduction);
  const dealt = Math.max(1, Math.round(damage * (1 - reduction) * stats.damageTakenMult));

  p.hp -= dealt;
  emit(world, { type: 'hit', x: c.x, y: c.y, damage: dealt, target: 'player', heavy: dealt >= 15 });
  addHitstop(world, hitstop);

  if (meleeAttacker && stats.thorns > 0) {
    const dir = Math.sign(centerOf(meleeAttacker).x - c.x) || 1;
    damageEnemy(world, meleeAttacker, stats.thorns, { x: dir * 120, y: -80 }, t.combat.enemyHurtFrames);
  }

  if (p.hp <= 0) {
    p.hp = 0;
    p.state = 'dead';
    p.stateFrame = 0;
    p.attack = null;
    p.vx = 0;
    world.mode = 'dead';
    world.deadFrames = 0;
    emit(world, { type: 'playerDeath', x: c.x, y: c.y });
    return true;
  }

  const kbScale = 1 - Math.min(Math.max(stats.knockbackResist, 0), 1);
  p.vx = knockback.x * kbScale;
  p.vy = knockback.y * kbScale;
  if (p.vy < 0) p.grounded = false;
  p.state = 'hurt';
  p.stateFrame = 0;
  p.attack = null;
  p.attackId = null;
  p.attackButton = null;
  p.combo.step = 0;
  p.combo.timer = 0;
  p.jumpCut = false;
  p.iframes = t.player.hurtIframes;
  return true;
}

export function spawnProjectile(
  world: World,
  owner: 'player' | 'enemy',
  from: Vec,
  dir: Vec,
  attack: AttackDef,
  damage: number,
): void {
  const def = attack.projectile;
  if (!def) return;
  const len = Math.hypot(dir.x, dir.y) || 1;
  world.projectiles.push({
    id: world.nextId++,
    owner,
    x: from.x - def.w / 2,
    y: from.y - def.h / 2,
    w: def.w,
    h: def.h,
    vx: (dir.x / len) * def.speed,
    vy: (dir.y / len) * def.speed,
    life: def.lifeFrames,
    damage,
    knockback: attack.knockback,
    hitstop: attack.hitstop,
    hitstun: attack.hitstun ?? world.cfg.tuning.combat.enemyHurtFrames,
    type: attack.type,
    pierce: def.pierce,
    hitIds: [],
  });
}

export function updateProjectiles(world: World): void {
  const solids = world.cfg.room.solids;
  const p = world.player;
  const kept = [];
  for (const proj of world.projectiles) {
    proj.x += proj.vx * DT;
    proj.y += proj.vy * DT;
    proj.life--;
    let alive = proj.life > 0 && !solids.some((s) => overlaps(proj, s));
    if (alive && proj.owner === 'player') {
      for (const e of [...world.enemies]) {
        if (proj.hitIds.includes(e.id) || !overlaps(proj, e)) continue;
        proj.hitIds.push(e.id);
        const dir = Math.sign(proj.vx) || 1;
        damageEnemy(world, e, proj.damage, { x: proj.knockback.x * dir, y: proj.knockback.y }, proj.hitstun);
        addHitstop(world, proj.hitstop);
        if (!proj.pierce) {
          alive = false;
          break;
        }
      }
    } else if (alive && overlaps(proj, p)) {
      const dir = Math.sign(proj.vx) || 1;
      const sourceX = centerOf(p).x - dir;
      if (damagePlayer(world, proj.damage, proj.type, sourceX, { x: proj.knockback.x * dir, y: proj.knockback.y }, proj.hitstop)) {
        alive = false;
      }
    }
    if (alive) kept.push(proj);
  }
  world.projectiles = kept;
}

function hitEnemy(world: World, e: Enemy, damage: number, kb: Vec, hitstun: number, hitstop: number): void {
  const p = world.player;
  const dir = Math.sign(centerOf(e).x - centerOf(p).x) || p.facing;
  p.hitIds.push(e.id);
  damageEnemy(world, e, damage, { x: kb.x * dir, y: kb.y }, hitstun);
  addHitstop(world, hitstop);
}

/** Everything the player's body can hurt enemies with this frame. */
export function resolvePlayerHits(world: World): void {
  const p = world.player;
  const t = world.cfg.tuning;
  const stats = p.profile.stats;
  if (p.state === 'dead') return;

  const a = p.attack;
  if (p.state === 'attack' && a?.hitbox && p.stateFrame >= a.startup && (p.activeEnd < 0 || p.stateFrame < p.activeEnd)) {
    const box = hitboxRect(p, p.facing, a.hitbox);
    let connected = false;
    for (const e of [...world.enemies]) {
      if (p.hitIds.includes(e.id) || !overlaps(box, e)) continue;
      hitEnemy(world, e, Math.round(a.damage * stats.damageMult), a.knockback, a.hitstun ?? t.combat.enemyHurtFrames, a.hitstop);
      connected = true;
    }
    if (connected) {
      if (a.healOnHit) p.hp = Math.min(p.maxHp, p.hp + a.healOnHit);
      if (a.recoil) {
        p.vx = a.recoil.x * p.facing;
        p.vy = a.recoil.y;
        p.grounded = false;
      }
    }
  }

  if (p.state === 'dodge' && stats.dodgeDamage > 0) {
    for (const e of [...world.enemies]) {
      if (p.hitIds.includes(e.id) || !overlaps(p, e)) continue;
      hitEnemy(world, e, stats.dodgeDamage, { x: 140, y: -90 }, t.combat.enemyHurtFrames, 4);
    }
  }

  for (const e of [...world.enemies]) {
    if (e.contactCooldown > 0) {
      e.contactCooldown--;
      continue;
    }
    if (!overlaps(p, e)) continue;
    const stomping = stats.stompDamage > 0 && p.vy > 60 && p.y + p.h < e.y + e.h / 2 + 4;
    if (stomping) {
      e.contactCooldown = t.combat.contactTickFrames;
      damageEnemy(world, e, stats.stompDamage, { x: 0, y: 0 }, t.combat.enemyHurtFrames);
      addHitstop(world, 5);
      p.vy = -t.combat.stompBounce;
      p.grounded = false;
    } else if (stats.contactDamage > 0 && Math.abs(p.vx) > 20) {
      e.contactCooldown = t.combat.contactTickFrames;
      const dir = Math.sign(p.vx);
      damageEnemy(world, e, stats.contactDamage, { x: dir * 70, y: -50 }, 8);
      addHitstop(world, 2);
    }
  }
}

/** Melee hitboxes of enemies against the player. */
export function resolveEnemyHits(world: World): void {
  const p = world.player;
  const g = world.cfg.tuning.golden;
  for (const e of [...world.enemies]) {
    const a = getEnemyDef(world.cfg, e.type).attack;
    if (e.state !== 'strike' || e.attackHit || !a?.hitbox) continue;
    if (!overlaps(hitboxRect(e, e.facing, a.hitbox), p)) continue;
    const dir = Math.sign(centerOf(p).x - centerOf(e).x) || e.facing;
    const damage = a.damage * (e.golden ? g.enemyDamageMult : 1);
    if (damagePlayer(world, damage, a.type, centerOf(e).x, { x: a.knockback.x * dir, y: a.knockback.y }, a.hitstop, e)) {
      e.attackHit = true;
    }
  }
}

/** Corpses fall to the ground like everything else. */
export function updateCorpses(world: World): void {
  const gr = world.cfg.tuning.gravity;
  for (const c of world.corpses) {
    if (c.grounded) continue;
    c.vy = Math.min(c.vy + gr.fall * DT, gr.maxFall);
    const mover = { x: c.x, y: c.y, w: c.w, h: c.h, vx: 0, vy: c.vy, grounded: false };
    moveAndCollide(mover, world.cfg.room.solids, DT);
    c.y = mover.y;
    c.vy = mover.vy;
    c.grounded = mover.grounded;
  }
}
