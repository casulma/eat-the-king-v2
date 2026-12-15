import { addHitstop, centerOf, emit, spawnProjectile } from './combat';
import { emptyBody, resolveProfile } from './grafts';
import { approach, moveAndCollide, DT } from './physics';
import type { Button, GameConfig, InputFrame, Player, World } from './types';

export function createPlayer(cfg: GameConfig): Player {
  const t = cfg.tuning.player;
  const body = emptyBody();
  return {
    x: cfg.room.playerSpawn.x,
    y: cfg.room.playerSpawn.y,
    w: t.width,
    h: t.height,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    coyote: 0,
    jumpCut: false,
    airJumpsUsed: 0,
    state: 'free',
    stateFrame: 0,
    attackId: null,
    attack: null,
    hitIds: [],
    hp: t.maxHp,
    maxHp: t.maxHp,
    iframes: 0,
    dodgeCooldown: 0,
    buffers: { jump: 0, attack: 0, special: 0, dodge: 0 },
    body,
    profile: resolveProfile(cfg, body),
    inventory: [],
    ichor: 0,
  };
}

/** Recomputes everything derived from the body. Call after any graft or config change. */
export function refreshProfile(world: World): void {
  const p = world.player;
  const t = world.cfg.tuning.player;
  p.profile = resolveProfile(world.cfg, p.body);
  const h = p.profile.flags.walk ? t.walkHeight : t.height;
  p.y += p.h - h;
  p.h = h;
  p.w = t.width;
  p.maxHp = t.maxHp + p.profile.stats.maxHpBonus;
  p.hp = Math.min(p.hp, p.maxHp);
}

function startAttack(world: World, button: Button, input: InputFrame): boolean {
  const p = world.player;
  const entry = p.profile.attacks[button];
  if (!entry) return false;
  if (input.moveX !== 0) p.facing = input.moveX > 0 ? 1 : -1;
  p.state = 'attack';
  p.stateFrame = 0;
  p.attack = entry.def;
  p.attackId = entry.id;
  p.hitIds = [];
  p.buffers[button] = 0;
  p.jumpCut = false;
  return true;
}

function startDodge(world: World, input: InputFrame): boolean {
  const p = world.player;
  if (p.dodgeCooldown > 0) return false;
  if (input.moveX !== 0) p.facing = input.moveX > 0 ? 1 : -1;
  p.state = 'dodge';
  p.stateFrame = 0;
  p.attack = null;
  p.attackId = null;
  p.hitIds = [];
  p.buffers.dodge = 0;
  p.jumpCut = false;
  const c = centerOf(p);
  emit(world, { type: 'dodge', x: c.x, y: c.y });
  return true;
}

function tryJump(world: World): boolean {
  const p = world.player;
  const t = world.cfg.tuning.jump;
  const stats = p.profile.stats;
  if (stats.jumpPower <= 0) return false;
  let speed: number;
  if (p.grounded || p.coyote > 0) {
    speed = t.speed * stats.jumpPower;
  } else if (p.airJumpsUsed < stats.airJumps) {
    p.airJumpsUsed++;
    speed = t.speed * stats.jumpPower * t.airJumpMult;
  } else {
    return false;
  }
  p.vy = -speed;
  p.grounded = false;
  p.coyote = 0;
  p.jumpCut = true;
  p.buffers.jump = 0;
  if (p.state === 'attack') {
    p.state = 'free';
    p.attack = null;
    p.attackId = null;
  }
  const c = centerOf(p);
  emit(world, { type: 'jump', x: c.x, y: p.y + p.h });
  return true;
}

/** Buffered actions, by priority. Returns true when one started. */
function tryActions(world: World, input: InputFrame): boolean {
  const b = world.player.buffers;
  if (b.dodge > 0 && startDodge(world, input)) return true;
  if (b.attack > 0 && startAttack(world, 'attack', input)) return true;
  if (b.special > 0 && startAttack(world, 'special', input)) return true;
  if (b.jump > 0 && tryJump(world)) return true;
  return false;
}

export function updatePlayer(world: World, input: InputFrame): void {
  const p = world.player;
  const t = world.cfg.tuning;
  if (p.state === 'dead') {
    p.vy = Math.min(p.vy + t.gravity.fall * DT, t.gravity.maxFall);
    p.vx = approach(p.vx, 0, t.roll.friction * DT);
    moveAndCollide(p, world.cfg.room.solids, DT);
    return;
  }

  if (p.iframes > 0) p.iframes--;
  if (p.dodgeCooldown > 0) p.dodgeCooldown--;
  if (p.coyote > 0) p.coyote--;

  const walking = p.profile.flags.walk;
  const move = walking ? t.walk : t.roll;
  let control = 0;
  let forcedVx: number | null = null;

  switch (p.state) {
    case 'free':
      control = 1;
      if (input.moveX !== 0) p.facing = input.moveX > 0 ? 1 : -1;
      tryActions(world, input);
      break;
    case 'attack': {
      const a = p.attack;
      if (!a) {
        p.state = 'free';
        break;
      }
      p.stateFrame++;
      control = a.moveControl ?? 0;
      if (p.stateFrame === a.startup) {
        const c = centerOf(p);
        emit(world, { type: 'attack', x: c.x, y: c.y, by: 'player' });
        if (a.impulse) {
          p.vx = a.impulse.x * p.facing;
          if (a.impulse.y !== 0) {
            p.vy = a.impulse.y;
            p.grounded = false;
            p.coyote = 0;
          }
        }
        if (a.projectile) spawnProjectile(world, 'player', c, { x: p.facing, y: 0 }, a, Math.round(a.damage * p.profile.stats.damageMult));
      }
      const total = a.startup + a.active + a.recovery;
      if (p.stateFrame >= (a.cancelFrom ?? total) && tryActions(world, input)) break;
      if (p.stateFrame >= total) {
        p.state = 'free';
        p.attack = null;
        p.attackId = null;
      }
      break;
    }
    case 'dodge':
      p.stateFrame++;
      forcedVx = p.facing * t.dodge.speed;
      if (p.stateFrame >= t.dodge.frames) {
        p.state = 'free';
        p.dodgeCooldown = t.dodge.cooldownFrames;
        p.vx = p.facing * Math.min(t.dodge.speed, move.maxSpeed);
        forcedVx = null;
      }
      break;
    case 'hurt':
      p.stateFrame++;
      if (p.stateFrame >= t.player.hurtFrames) p.state = 'free';
      break;
  }

  // The state may have changed above (a dodge or an attack just started).
  if (p.state === 'dodge' && forcedVx === null && p.stateFrame === 0) forcedVx = p.facing * t.dodge.speed;

  if (forcedVx !== null) {
    p.vx = forcedVx;
  } else if (control > 0 && input.moveX !== 0) {
    const target = input.moveX * move.maxSpeed * p.profile.stats.moveSpeedMult * control;
    const overSpeed = Math.abs(p.vx) > Math.abs(target) && Math.sign(p.vx) === Math.sign(target);
    const rate = overSpeed ? (p.grounded ? move.friction : t.air.drag) : p.grounded ? move.accel : move.airAccel;
    p.vx = approach(p.vx, target, rate * DT);
  } else {
    p.vx = approach(p.vx, 0, (p.grounded ? move.friction : t.air.drag) * DT);
  }

  // Variable jump height: releasing the button cuts the rise.
  if (p.jumpCut && p.vy < 0 && !input.jump) {
    p.vy *= t.jump.cutMult;
    p.jumpCut = false;
  }
  if (p.vy >= 0) p.jumpCut = false;

  p.vy = Math.min(p.vy + (p.vy < 0 ? t.gravity.rise : t.gravity.fall) * DT, t.gravity.maxFall);

  const wasGrounded = p.grounded;
  const landing = moveAndCollide(p, world.cfg.room.solids, DT);
  if (p.grounded) {
    p.airJumpsUsed = 0;
    if (!wasGrounded && landing > 250) {
      emit(world, { type: 'land', x: p.x + p.w / 2, y: p.y + p.h });
      if (landing > 480) addHitstop(world, 1);
    }
  } else if (wasGrounded && p.vy >= 0) {
    p.coyote = t.jump.coyoteFrames;
  }
}
