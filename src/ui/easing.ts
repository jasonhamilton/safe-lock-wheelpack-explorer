/**
 * Speed profile for animated dial turns: a steady ramp up, then a longer glide
 * down that creeps onto the number, the way you'd dial a real safe.
 */
const RAMP_UP_SECONDS = 1.2;
/** Slowing speed per number still to go. Lower = starts slowing earlier and glides longer. */
const GLIDE = 1.4;
/** Final creep, numbers per second. Keeps the glide from taking forever to land. */
const CREEP = 2.5;

/**
 * Speed (numbers per second) for the next `dt` seconds.
 * @param current speed over the last frame; 0 at the start of a turn
 * @param toGo distance left to the target number
 * @param cruise top speed
 */
export function nextSpeed(current: number, toGo: number, cruise: number, dt: number): number {
  const rampedUp = current + (cruise / RAMP_UP_SECONDS) * dt;
  const glide = Math.max(CREEP, GLIDE * toGo);
  return Math.min(rampedUp, glide, cruise);
}
