import { livingLimbs, onBossPartKilled } from './boss';
import { getEnemyDef } from './config';
import { rollLoot } from './drops';
import { hitboxRect, moveAndCollide, overlaps, DT } from './physics';
import { worldRng } from './rng';
import type { AttackDef, DamageType, Enemy, GameEvent, PuddleDef, Rect, Vec, World } from './types';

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
  const kind = getEnemyDef(world.cfg, e.type).ai;
  if (kind === 'boss' || kind === 'limb') onBossPartKilled(world, e);
  const h = Math.max(6, Math.round(e.h * 0.6));
  let loot = rollLoot(worldRng(world), world.cfg, e.type, e.golden);
  // Sight comes early: the first fighter killed always gives the room's promised element.
  const isFighter = !getEnemyDef(world.cfg, e.type).guaranteed?.length;
  if (isFighter && !world.firstKillDone) {
    world.firstKillDone = true;
    const promised = world.room.firstKillDrop;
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
  const burst = getEnemyDef(world.cfg, e.type).deathPuddle;
  if (burst) spawnPuddle(world, 'enemy', c.x, e.y + e.h, burst);
}

/** Sets something alight; a longer burn replaces a shorter one, it never stacks. */
export function ignite(world: World, target: Enemy | 'player', frames: number): void {
  if (frames <= 0) return;
  const body = target === 'player' ? world.player : target;
  if (target === 'player' && world.player.state === 'dead') return;
  if (body.burn <= 0) {
    const c = centerOf(body);
    emit(world, { type: 'ignite', x: c.x, y: c.y, target: target === 'player' ? 'player' : 'enemy' });
  }
  body.burn = Math.max(body.burn, frames);
}

export function spawnPuddle(world: World, owner: 'player' | 'enemy', cx: number, floorY: number, def: PuddleDef): void {
  world.hazards.push({ id: world.nextId++, owner, x: cx - def.w / 2, y: floorY - 6, w: def.w, h: 6, life: def.lifeFrames, burn: def.burn });
  emit(world, { type: 'puddle', x: cx, y: floorY });
}

function killPlayer(world: World): void {
  const p = world.player;
  const c = centerOf(p);
  p.hp = 0;
  p.burn = 0;
  p.state = 'dead';
  p.stateFrame = 0;
  p.attack = null;
  p.vx = 0;
  world.mode = 'dead';
  world.deadFrames = 0;
  emit(world, { type: 'playerDeath', x: c.x, y: c.y });
}

/** Fire eats at whatever is alight, without knockback or hitstun. */
export function updateBurn(world: World): void {
  const t = world.cfg.tuning.burn;
  for (const e of [...world.enemies]) {
    if (e.burn <= 0) continue;
    e.burn--;
    if (e.burn % t.tickFrames !== 0) continue;
    e.hp -= t.enemyDamage;
    const c = centerOf(e);
    emit(world, { type: 'hit', x: c.x, y: c.y, damage: t.enemyDamage, target: 'enemy', heavy: false, dot: true });
    if (e.hp <= 0) killEnemy(world, e);
  }
  const p = world.player;
  if (p.burn > 0 && p.state !== 'dead') {
    p.burn--;
    if (p.burn % t.tickFrames === 0) {
      p.hp -= t.playerDamage;
      const c = centerOf(p);
      emit(world, { type: 'hit', x: c.x, y: c.y, damage: t.playerDamage, target: 'player', heavy: false, dot: true });
      if (p.hp <= 0) killPlayer(world);
    }
  }
}

/** Burning ground: puddles of bile, trails of embers. */
export function updateHazards(world: World): void {
  const p = world.player;
  const dodging = p.state === 'dodge' && p.stateFrame < world.cfg.tuning.dodge.iframes;
  for (const h of world.hazards) {
    h.life--;
    if (h.owner === 'enemy') {
      if (!dodging && p.state !== 'dead' && overlaps(h, p)) ignite(world, 'player', h.burn);
    } else {
      for (const e of world.enemies) if (overlaps(h, e)) ignite(world, e, h.burn);
    }
  }
  world.hazards = world.hazards.filter((h) => h.life > 0);
}

/** `knockback` is already oriented (x signed). */
export function damageEnemy(world: World, e: Enemy, damage: number, knockback: Vec, hitstun: number): void {
  if (!world.enemies.includes(e)) return;
  const c = centerOf(e);
  // A shell only covers the front: a blow that pushes it backwards came from where it faces.
  const armor = getEnemyDef(world.cfg, e.type).frontArmor ?? 0;
  if (armor > 0 && knockback.x * e.facing < 0) {
    const through = Math.max(1, Math.round(damage * (1 - armor)));
    e.hp -= through;
    emit(world, { type: 'block', x: c.x, y: c.y });
    emit(world, { type: 'hit', x: c.x, y: c.y, damage: through, target: 'enemy', heavy: false });
    if (e.hp <= 0) killEnemy(world, e);
    return;
  }
  const def = getEnemyDef(world.cfg, e.type);
  // While it still has limbs, the core of a boss is hard to hurt: cut first.
  if (def.armorWithLimbs && livingLimbs(world).length > 0) damage = Math.max(1, Math.round(damage * (1 - def.armorWithLimbs)));
  e.hp -= damage;
  emit(world, { type: 'hit', x: c.x, y: c.y, damage, target: 'enemy', heavy: damage >= 25 });
  if (e.hp <= 0) {
    killEnemy(world, e);
    return;
  }
  if (def.unstoppable) return;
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

  if (meleeAttacker && stats.contactBurn > 0) ignite(world, meleeAttacker, stats.contactBurn);
  if (meleeAttacker && stats.thorns > 0) {
    const dir = Math.sign(centerOf(meleeAttacker).x - c.x) || 1;
    damageEnemy(world, meleeAttacker, stats.thorns, { x: dir * 120, y: -80 }, t.combat.enemyHurtFrames);
  }

  if (p.hp <= 0) {
    killPlayer(world);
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
  // A lobbed shot is aimed to come down on the target after a fixed flight time.
  const arc = def.gravity && def.arcSeconds ? def.arcSeconds : 0;
  world.projectiles.push({
    id: world.nextId++,
    owner,
    x: from.x - def.w / 2,
    y: from.y - def.h / 2,
    w: def.w,
    h: def.h,
    vx: arc ? dir.x / arc : (dir.x / len) * def.speed,
    vy: arc ? dir.y / arc - ((def.gravity ?? 0) * arc) / 2 : (dir.y / len) * def.speed,
    life: def.lifeFrames,
    damage,
    knockback: attack.knockback,
    hitstop: attack.hitstop,
    hitstun: attack.hitstun ?? world.cfg.tuning.combat.enemyHurtFrames,
    type: attack.type,
    pierce: def.pierce,
    hitIds: [],
    gravity: def.gravity ?? 0,
    burn: attack.burn ?? 0,
    puddle: def.puddle ?? null,
  });
}

export function updateProjectiles(world: World): void {
  const solids = world.room.solids;
  const p = world.player;
  const kept = [];
  for (const proj of world.projectiles) {
    proj.vy += proj.gravity * DT;
    proj.x += proj.vx * DT;
    proj.y += proj.vy * DT;
    proj.life--;
    const wall = solids.find((s) => overlaps(proj, s));
    let alive = proj.life > 0 && !wall;
    // Spilled on a floor, burning bile keeps burning.
    if (wall && proj.puddle && proj.vy > 0 && proj.y < wall.y + 6) spawnPuddle(world, proj.owner, proj.x + proj.w / 2, wall.y, proj.puddle);
    if (alive && proj.owner === 'player') {
      for (const e of [...world.enemies]) {
        if (proj.hitIds.includes(e.id) || !overlaps(proj, e)) continue;
        proj.hitIds.push(e.id);
        const dir = Math.sign(proj.vx) || 1;
        damageEnemy(world, e, proj.damage, { x: proj.knockback.x * dir, y: proj.knockback.y }, proj.hitstun);
        ignite(world, e, world.enemies.includes(e) ? proj.burn : 0);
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
        ignite(world, 'player', proj.burn);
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
      if (a.burn && world.enemies.includes(e)) ignite(world, e, a.burn);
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

  // Ember soles: a dodge along the ground leaves fire behind.
  if (p.state === 'dodge' && stats.dodgeTrail > 0 && p.grounded && p.stateFrame % t.burn.trailEveryFrames === 0) {
    world.hazards.push({ id: world.nextId++, owner: 'player', x: p.x + p.w / 2 - t.burn.trailWidth / 2, y: p.y + p.h - 6, w: t.burn.trailWidth, h: 6, life: stats.dodgeTrail, burn: t.burn.trailBurnFrames });
  }

  for (const e of [...world.enemies]) {
    if (stats.contactBurn > 0 && overlaps(p, e)) ignite(world, e, stats.contactBurn);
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
    moveAndCollide(mover, world.room.solids, DT);
    c.y = mover.y;
    c.vy = mover.vy;
    c.grounded = mover.grounded;
  }
}
