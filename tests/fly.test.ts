import { describe, expect, it } from 'vitest';
import { wrapDiff } from '../src/sim/lockModel';
import { createLock, step } from '../src/sim/simulation';

describe('flys', () => {
  it.each([['left', 1], ['right', -1]])('land every wheel on the dial number turning %s', (_name, dir) => {
    const s = createLock([0, 0, 0]);
    s.leverHeld = true;
    step(s, -dir * 600); // pick everything up the other way first
    step(s, dir * 637);
    for (const w of s.wheels) expect(wrapDiff(w.angle - s.dial)).toBeCloseTo(0, 6);
  });
});
