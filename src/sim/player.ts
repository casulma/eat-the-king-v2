import { addHitstop, centerOf, emit, spawnProjectile } from './combat';
import { getAttack } from './config';
import { emptyBody, resolveProfile, scaleAttack } from './grafts';
import { approach, moveAndCollide, DT } from './physics';
import type { Button, GameConfig, InputFrame, Player, Vec, World } from './types';

export function createPlayer(cfg: GameConfig, spawn: Vec): Player {
  const t = cfg.tuning.player;
  const body = emptyBody();
  return {
    x: spawn.x,
    y: spawn.y,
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
    attackButton: null,
    activeEnd: 0,
    combo: { button: null, step: 0, timer: 0 },
    cooldowns: { attack: 0, special: 0 },
    burn: 0,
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
  const st = world.cfg.tuning.stature;
  const grown = Math.min(st.maxExtraHeight, Math.round(p.profile.stature * st.heightPerPoint));
  const h = p.profile.flags.walk ? t.walkHeight + grown : t.height;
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
  if (p.cooldowns[button] > 0) {
    p.buffers[button] = 0;
    return false;
  }
  // Pressing the same button again in time walks down the combo chain to its finisher.
  const chain = entry.def.combo ?? [];
  let id = entry.id;
  let def = entry.def;
  const chained = p.combo.button === button && p.combo.timer > 0 && p.combo.step < chain.length;
  if (chained) {
    id = chain[p.combo.step] as string;
    def = scaleAttack(getAttack(world.cfg, id), entry.scale);
    p.combo.step++;
  } else {
    p.combo.step = 0;
  }
  p.combo.button = button;
  p.combo.timer = 0;
  if (input.moveX !== 0) p.facing = input.moveX > 0 ? 1 : -1;
  p.state = 'attack';
  p.stateFrame = 0;
  p.attack = def;
  p.attackId = id;
  p.attackButton = button;
  p.activeEnd = def.channel ? -1 : def.startup + def.active;
  p.hitIds = [];
  p.buffers[button] = 0;
  p.jumpCut = false;
  return true;
}

/** Where the current attack is in its startup / active / recovery. */
export function attackPhase(p: Player): { phase: 'startup' | 'active' | 'recovery'; k: number } | null {
  const a = p.attack;
  if (p.state !== 'attack' || !a) return null;
  const f = p.stateFrame;
  if (f < a.startup) return { phase: 'startup', k: f / Math.max(1, a.startup) };
  if (p.activeEnd < 0 || f < p.activeEnd) return { phase: 'active', k: p.activeEnd < 0 ? 0 : (f - a.startup) / Math.max(1, a.active) };
  return { phase: 'recovery', k: (f - p.activeEnd) / Math.max(1, a.recovery) };
}

function endAttack(world: World): void {
  const p = world.player;
  p.state = 'free';
  p.attack = null;
  p.attackId = null;
  p.attackButton = null;
  p.combo.timer = world.cfg.tuning.combat.comboWindowFrames;
}

function startDodge(world: World, input: InputFrame): boolean {
  const p = world.player;
  if (p.dodgeCooldown > 0) return false;
  if (input.moveX !== 0) p.facing = input.moveX > 0 ? 1 : -1;
  p.state = 'dodge';
  p.stateFrame = 0;
  p.attack = null;
  p.attackId = null;
  p.attackButton = null;
  p.hitIds = [];
  p.buffers.dodge = 0;
  p.jumpCut = false;
  // Rolling on the ground smothers the flames.
  if (world.cfg.tuning.burn.dodgeExtinguishes) p.burn = 0;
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
  if (p.state === 'attack') endAttack(world);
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
    moveAndCollide(p, world.room.solids, DT);
    return;
  }

  if (p.iframes > 0) p.iframes--;
  if (p.dodgeCooldown > 0) p.dodgeCooldown--;
  if (p.coyote > 0) p.coyote--;
  if (p.cooldowns.attack > 0) p.cooldowns.attack--;
  if (p.cooldowns.special > 0) p.cooldowns.special--;
  if (p.state !== 'attack' && p.combo.timer > 0 && --p.combo.timer === 0) p.combo.step = 0;

  const walking = p.profile.flags.walk || p.profile.flags.agile;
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
      // A held attack lasts as long as its button, up to a limit, then must cool down.
      if (a.channel && p.activeEnd < 0 && p.stateFrame >= a.startup) {
        const held = p.stateFrame - a.startup;
        const pressed = p.attackButton ? input[p.attackButton] : false;
        if ((!pressed && held >= a.active) || held >= a.channel.maxFrames) {
          p.activeEnd = p.stateFrame;
          if (p.attackButton) p.cooldowns[p.attackButton] = Math.round(held * a.channel.cooldownPerFrame);
        } else if (held > 0 && held % a.channel.tickFrames === 0) {
          p.hitIds = [];
        }
      }
      if (p.activeEnd >= 0) {
        const total = p.activeEnd + a.recovery;
        const cancelAt = a.channel ? p.activeEnd + Math.ceil(a.recovery / 2) : (a.cancelFrom ?? total);
        if (p.stateFrame >= cancelAt) {
          // The combo window opens with the cancel window, so that a chained press continues it.
          p.combo.timer = Math.max(p.combo.timer, 1);
          if (tryActions(world, input)) break;
        }
        if (p.stateFrame >= total) endAttack(world);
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
  // Nozzle on the back: holding jump while falling turns the fall into a glide.
  if (p.profile.flags.glide && input.jump && !p.grounded && p.vy > t.glide.fallSpeed) p.vy = t.glide.fallSpeed;

  const wasGrounded = p.grounded;
  const landing = moveAndCollide(p, world.room.solids, DT);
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
