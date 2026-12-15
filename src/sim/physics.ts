import type { Rect } from './types';

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function approach(value: number, target: number, step: number): number {
  if (value < target) return Math.min(value + step, target);
  return Math.max(value - step, target);
}

export interface Mover extends Rect {
  vx: number;
  vy: number;
  grounded: boolean;
}

/** Moves a box by its velocity, axis by axis, stopping against solids. Returns the landing speed. */
export function moveAndCollide(body: Mover, solids: readonly Rect[], dt: number): number {
  let landingSpeed = 0;
  body.x += body.vx * dt;
  for (const s of solids) {
    if (!overlaps(body, s)) continue;
    if (body.vx > 0) body.x = s.x - body.w;
    else if (body.vx < 0) body.x = s.x + s.w;
    body.vx = 0;
  }
  body.y += body.vy * dt;
  body.grounded = false;
  for (const s of solids) {
    if (!overlaps(body, s)) continue;
    if (body.vy > 0) {
      body.y = s.y - body.h;
      body.grounded = true;
      landingSpeed = body.vy;
    } else if (body.vy < 0) {
      body.y = s.y + s.h;
    }
    body.vy = 0;
  }
  // Resting on a floor: one pixel below the feet is solid.
  if (!body.grounded && body.vy === 0) {
    const probe = { x: body.x, y: body.y + body.h, w: body.w, h: 1 };
    body.grounded = solids.some((s) => overlaps(probe, s));
  }
  return landingSpeed;
}

/** World-space box of a hitbox defined relative to its owner's center, mirrored by facing. */
export function hitboxRect(owner: Rect, facing: 1 | -1, hb: Rect): Rect {
  const cx = owner.x + owner.w / 2;
  const cy = owner.y + owner.h / 2;
  return {
    x: facing === 1 ? cx + hb.x : cx - hb.x - hb.w,
    y: cy + hb.y - hb.h / 2,
    w: hb.w,
    h: hb.h,
  };
}

export const DT = 1 / 60;
