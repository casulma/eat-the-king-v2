import { centerOf, damageEnemy, emit, spawnProjectile } from './combat';
import { getEnemyDef } from './config';
import { approach, moveAndCollide, DT } from './physics';
import type { Enemy, World } from './types';

export function spawnEnemy(world: World, type: string, x: number, y: number, golden: boolean): Enemy {
  const def = getEnemyDef(world.cfg, type);
  const hp = Math.round(def.hp * (golden ? world.cfg.tuning.golden.enemyHpMult : 1));
  const e: Enemy = {
    id: world.nextId++,
    type,
    golden,
    x: x - def.w / 2,
    y,
    w: def.w,
    h: def.h,
    vx: 0,
    vy: 0,
    facing: -1,
    grounded: false,
    hp,
    maxHp: hp,
    state: 'fall',
    stateFrame: 0,
    hurtFrames: 0,
    cooldown: 0,
    attackHit: false,
    homeX: x,
    patrolDir: -1,
    contactCooldown: 0,
    burn: 0,
    turn: 0,
  };
  world.enemies.push(e);
  return e;
}

function setState(e: Enemy, state: Enemy['state']): void {
  e.state = state;
  e.stateFrame = 0;
}

function updateEnemy(world: World, e: Enemy): void {
  const t = world.cfg.tuning;
  const def = getEnemyDef(world.cfg, e.type);
  const p = world.player;
  // Individuals of a pack do not all run at the same pace, or they would move as one.
  const pace = 1 + (def.scatter ?? 0) * (((e.id * 7) % 5) / 4 - 0.5);
  const speed = (def.speed ?? 0) * pace * (e.golden ? t.golden.enemySpeedMult : 1);
  const pc = centerOf(p);
  const ec = centerOf(e);
  const dx = pc.x - ec.x;
  const dist = Math.abs(dx);
  const playerAlive = p.state !== 'dead';
  const friction = t.combat.enemyFriction * DT;
  if (e.cooldown > 0) e.cooldown--;
  e.stateFrame++;

  switch (e.state) {
    case 'fall':
      break;
    case 'idle': {
      if (Math.abs(ec.x - e.homeX) > 40) e.patrolDir = ec.x < e.homeX ? 1 : -1;
      e.facing = e.patrolDir;
      e.vx = e.patrolDir * speed * 0.4;
      if (playerAlive && dist < (def.aggroRange ?? 0) && Math.abs(pc.y - ec.y) < 90) setState(e, 'chase');
      break;
    }
    case 'chase': {
      if (!playerAlive || dist > (def.aggroRange ?? 0) * 1.6) {
        setState(e, 'idle');
        break;
      }
      const toward = dx >= 0 ? 1 : -1;
      // Heavy things turn slowly: that is the time to strike their back.
      if (toward === e.facing) e.turn = 0;
      else if (++e.turn >= (def.turnFrames ?? 0)) {
        e.facing = toward;
        e.turn = 0;
      }
      const range = def.attackRange ?? 0;
      if (dist < (def.keepAway ?? 0)) e.vx = -e.facing * speed;
      else if (dist > range * 0.8) e.vx = e.facing * speed;
      else e.vx = approach(e.vx, 0, friction);
      const aligned = def.ai === 'ranged' || Math.abs(pc.y - ec.y) < 48;
      const facingIt = toward === e.facing;
      if (def.attack && e.cooldown === 0 && dist <= range && aligned && facingIt && e.grounded) {
        setState(e, 'windup');
        emit(world, { type: 'windup', x: ec.x, y: ec.y });
      }
      break;
    }
    case 'windup': {
      e.vx = approach(e.vx, 0, friction);
      const a = def.attack;
      if (!a) {
        setState(e, 'chase');
        break;
      }
      if (e.stateFrame >= a.startup) {
        setState(e, 'strike');
        e.attackHit = false;
        emit(world, { type: 'attack', x: ec.x, y: ec.y, by: 'enemy' });
        if (a.impulse) {
          e.vx = a.impulse.x * e.facing;
          e.vy = a.impulse.y;
          e.grounded = false;
        }
        if (a.projectile) {
          const damage = a.damage * (e.golden ? t.golden.enemyDamageMult : 1);
          spawnProjectile(world, 'enemy', ec, { x: pc.x - ec.x, y: pc.y - ec.y }, a, damage);
        }
      }
      break;
    }
    case 'strike':
      if (e.grounded && e.stateFrame > 2) e.vx = approach(e.vx, 0, friction * 0.5);
      if (e.stateFrame >= (def.attack?.active ?? 0)) setState(e, 'recover');
      break;
    case 'recover':
      if (e.grounded) e.vx = approach(e.vx, 0, friction);
      if (e.stateFrame >= (def.attack?.recovery ?? 0)) {
        setState(e, 'chase');
        e.cooldown = def.cooldownFrames ?? 0;
      }
      break;
    case 'hurt':
      if (e.grounded) e.vx = approach(e.vx, 0, friction);
      if (e.stateFrame >= e.hurtFrames) setState(e, 'chase');
      break;
  }

  let hoverTarget: number | null = null;
  if (def.hover) {
    // Floaters hold a height above whatever ground lies beneath them.
    const cx = e.x + e.w / 2;
    let ground = world.room.height;
    for (const s of world.room.solids) {
      if (cx >= s.x && cx <= s.x + s.w && s.y >= e.y + e.h - 6) ground = Math.min(ground, s.y);
    }
    hoverTarget = ground - e.h - def.hover;
    const wanted = Math.min(Math.max((hoverTarget - e.y) * 6, -160), t.gravity.maxFall);
    e.vy = approach(e.vy, wanted, 1400 * DT);
  } else {
    e.vy = Math.min(e.vy + t.gravity.fall * DT, t.gravity.maxFall);
  }
  const landing = moveAndCollide(e, world.room.solids, DT);
  if (hoverTarget !== null) e.grounded = Math.abs(e.y - hoverTarget) < 4;
  if (e.state === 'fall' && e.grounded) {
    emit(world, { type: 'impact', x: e.x + e.w / 2, y: e.y + e.h });
    if (def.ai === 'carcass') damageEnemy(world, e, e.hp, { x: 0, y: 0 }, 0);
    else setState(e, 'idle');
  } else if (landing > 300) {
    emit(world, { type: 'land', x: e.x + e.w / 2, y: e.y + e.h });
  }
}

export function updateEnemies(world: World): void {
  for (const e of [...world.enemies]) {
    // The boss and its limbs have their own brain (see boss.ts).
    const ai = getEnemyDef(world.cfg, e.type).ai;
    if (ai !== 'boss' && ai !== 'limb') updateEnemy(world, e);
  }
}
