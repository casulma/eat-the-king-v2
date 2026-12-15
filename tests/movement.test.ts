import { describe, expect, it } from 'vitest';
import { input, quietWorld, run, setBody } from './helpers';
import { stepWorld } from '../src/sim/world';
import type { World } from '../src/sim/types';

/** Holds jump for `hold` frames and returns the apex height in pixels. */
function jumpApex(w: World, hold: number): number {
  const floor = w.player.y;
  let apex = 0;
  for (let i = 0; i < 90; i++) {
    stepWorld(w, input({ jump: i < hold }));
    apex = Math.max(apex, floor - w.player.y);
  }
  return apex;
}

describe('rolling glob', () => {
  it('rolls with inertia and cannot jump', () => {
    const w = quietWorld();
    const x0 = w.player.x;
    run(w, 10, { moveX: 1 });
    const early = w.player.vx;
    run(w, 60, { moveX: 1 });
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(w.cfg.tuning.roll.maxSpeed);
    expect(w.player.vx).toBeCloseTo(w.cfg.tuning.roll.maxSpeed, 5);
    expect(w.player.x).toBeGreaterThan(x0);
    run(w, 5);
    expect(w.player.vx).toBeGreaterThan(0); // still rolling after release
    expect(jumpApex(w, 20)).toBe(0);
  });

  it('can throw itself forward', () => {
    const w = quietWorld();
    const y0 = w.player.y;
    stepWorld(w, input({ attack: true }));
    expect(w.player.state).toBe('attack');
    expect(w.player.attackId).toBe('lunge');
    let minY = y0;
    let maxVx = 0;
    for (let i = 0; i < 30; i++) {
      stepWorld(w, input());
      minY = Math.min(minY, w.player.y);
      maxVx = Math.max(maxVx, w.player.vx);
    }
    expect(minY).toBeLessThan(y0 - 4);
    expect(maxVx).toBeGreaterThan(w.cfg.tuning.roll.maxSpeed);
  });
});

describe('legs', () => {
  it('walks: snappy acceleration and stop', () => {
    const w = quietWorld();
    setBody(w, { legs: 'legs' });
    run(w, 8, { moveX: 1 });
    expect(w.player.vx).toBeCloseTo(w.cfg.tuning.walk.maxSpeed, 5);
    run(w, 6);
    expect(w.player.vx).toBe(0);
  });

  it('jumps higher when the button is held', () => {
    const tap = quietWorld();
    setBody(tap, { legs: 'legs' });
    const held = quietWorld();
    setBody(held, { legs: 'legs' });
    const low = jumpApex(tap, 3);
    const high = jumpApex(held, 40);
    expect(low).toBeGreaterThan(8);
    expect(high).toBeGreaterThan(low * 1.5);
    expect(held.player.grounded).toBe(true);
  });

  it('buffers a jump pressed just before landing', () => {
    const w = quietWorld();
    setBody(w, { legs: 'legs' });
    w.player.y -= 30;
    w.player.grounded = false;
    let jumped = false;
    let pressed = false;
    for (let i = 0; i < 60 && !jumped; i++) {
      // press 3 frames before touching the floor, then release
      const feet = w.player.y + w.player.h;
      const press = !pressed && 230 - feet < 12 && w.player.vy > 0;
      if (press) pressed = true;
      stepWorld(w, input({ jump: press }));
      if (pressed && w.player.vy < -100) jumped = true;
    }
    expect(pressed).toBe(true);
    expect(jumped).toBe(true);
  });

  it('allows a jump shortly after leaving a ledge (coyote time)', () => {
    const w = quietWorld();
    setBody(w, { legs: 'legs' });
    const platform = w.cfg.room.solids[3]!;
    w.player.x = platform.x + platform.w - w.player.w - 1;
    w.player.y = platform.y - w.player.h;
    run(w, 2);
    expect(w.player.grounded).toBe(true);
    while (w.player.grounded) stepWorld(w, input({ moveX: 1 }));
    run(w, 2, { moveX: 1 });
    expect(w.player.grounded).toBe(false);
    stepWorld(w, input({ moveX: 1, jump: true }));
    expect(w.player.vy).toBeLessThan(-200);

    const late = quietWorld();
    setBody(late, { legs: 'legs' });
    late.player.x = platform.x + platform.w - late.player.w - 1;
    late.player.y = platform.y - late.player.h;
    run(late, 2);
    while (late.player.grounded) stepWorld(late, input({ moveX: 1 }));
    run(late, late.cfg.tuning.jump.coyoteFrames + 2, { moveX: 1 });
    stepWorld(late, input({ moveX: 1, jump: true }));
    expect(late.player.vy).toBeGreaterThan(0);
  });

  it('dorsal legs give a small hop and an air jump to a rolling glob', () => {
    const w = quietWorld();
    setBody(w, { back: 'legs' });
    expect(w.player.profile.flags.walk).toBe(false);
    stepWorld(w, input({ jump: true }));
    expect(w.player.vy).toBeLessThan(0);
    run(w, 6, { jump: true });
    run(w, 1);
    stepWorld(w, input({ jump: true }));
    expect(w.player.airJumpsUsed).toBe(1);
    run(w, 3);
    stepWorld(w, input({ jump: true }));
    expect(w.player.airJumpsUsed).toBe(1);
  });
});

describe('dodge', () => {
  it('moves fast, then goes on cooldown', () => {
    const w = quietWorld();
    const x0 = w.player.x;
    stepWorld(w, input({ dodge: true }));
    expect(w.player.state).toBe('dodge');
    run(w, w.cfg.tuning.dodge.frames);
    expect(w.player.state).toBe('free');
    expect(w.player.x - x0).toBeGreaterThan(50);
    stepWorld(w, input({ dodge: true }));
    expect(w.player.state).toBe('free');
  });
});
