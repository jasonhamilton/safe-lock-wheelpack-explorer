import { describe, expect, it } from 'vitest';
import { MECH } from '../src/sim/lockModel';
import { createLock, step, wheel, isOpen } from '../src/sim/simulation';

const BACKLASH = 100 - 2 * MECH.contactHalf + 2 * MECH.flyTravel;

describe('pickup chain', () => {
  it('turning left four times picks up every wheel', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    for (const w of s.wheels) expect(w.moving).toBe(true);
  });

  it('after a reversal, wheel 3 is picked up only after about a full turn', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    const w3 = wheel(s, 3);
    const before = w3.angle;
    step(s, -(BACKLASH - 0.5));
    expect(w3.angle).toBeCloseTo(before, 9);
    step(s, -1);
    expect(w3.angle).toBeLessThan(before);
    expect(before - w3.angle).toBeCloseTo(0.5, 6);
  });

  it('wheel 2 waits for two backlash widths and wheel 1 for three', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    const a2 = wheel(s, 2).angle;
    const a1 = wheel(s, 1).angle;
    step(s, -(2 * BACKLASH - 0.5));
    expect(wheel(s, 2).angle).toBeCloseTo(a2, 9);
    step(s, -1);
    expect(wheel(s, 2).angle).toBeLessThan(a2);
    step(s, -(BACKLASH - 1));
    expect(wheel(s, 1).angle).toBeCloseTo(a1, 9);
    step(s, -1);
    expect(wheel(s, 1).angle).toBeLessThan(a1);
  });

  it('flys swing through their full travel before the wheel moves', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    const w3 = wheel(s, 3);
    expect(w3.fly).toBeCloseTo(MECH.flyTravel, 9);
    // Close the pin gap, then swing the fly across: wheel stays put.
    step(s, -(100 - 2 * MECH.contactHalf) - 2 * MECH.flyTravel + 0.01);
    expect(w3.fly).toBeCloseTo(-MECH.flyTravel + 0.01, 6);
    expect(w3.moving).toBe(false);
  });

  it('the fly travel shifts the pickup point by twice the travel', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    const before = wheel(s, 3).angle;
    step(s, -(100 - 2 * MECH.contactHalf) - 0.01);
    expect(wheel(s, 3).angle).toBeCloseTo(before, 9);
    step(s, -2 * MECH.flyTravel);
    expect(wheel(s, 3).angle).toBeCloseTo(before - 0.01, 6);
  });

  it('stays locked with no combination dialed', () => {
    const s = createLock([30, 60, 90]);
    step(s, 400);
    step(s, -300);
    expect(isOpen(s)).toBe(false);
  });
});
