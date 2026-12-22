import { describe, expect, it } from 'vitest';
import {
  Combination,
  computeGates,
  dialCombination,
  dialSteps,
  openingSequence,
  setCombination,
  travelFor,
  turnRightToStop,
} from '../src/sim/combination';
import { MECH, mod100 } from '../src/sim/lockModel';
import { createLock, isOpen, noseDrop, setLeverHeld, step, wheelReading } from '../src/sim/simulation';

const combos: Combination[] = [
  [50, 25, 75],
  [33, 66, 44],
  [80, 40, 60],
  [21, 92, 37],
];

describe('travelFor', () => {
  it('counts arrivals at the target', () => {
    expect(travelFor(0, { dir: 'L', times: 4, target: 50 })).toBe(350);
    expect(travelFor(50, { dir: 'L', times: 4, target: 50 })).toBe(400);
    expect(travelFor(50, { dir: 'R', times: 3, target: 25 })).toBe(-225);
    expect(travelFor(25, { dir: 'L', times: 2, target: 75 })).toBe(150);
  });
});

describe('dialing', () => {
  for (const c of combos) {
    it(`opens with ${c.join('-')}`, () => {
      const res = computeGates(c);
      expect(res.warnings).toEqual([]);
      const s = createLock();
      // Scramble first so the starting state is arbitrary.
      step(s, 123.4);
      step(s, -287.6);
      s.wheels.forEach((w, i) => (w.gate = res.gates[i]));
      expect(dialCombination(s, c)).toBe(true);
      // The dial is stopped by the retracted bolt.
      expect(s.atStop).toBe(true);
      expect(mod100(s.dial)).toBeGreaterThan(80);
    });

    it(`does not open ${c.join('-')} with a wrong number`, () => {
      for (let k = 0; k < 3; k++) {
        const s = createLock();
        setCombination(s, c);
        const wrong = [...c] as Combination;
        wrong[k] = mod100(wrong[k] + 5);
        expect(dialCombination(s, wrong)).toBe(false);
      }
    });

    it(`does not open ${c.join('-')} with wrong turn counts or directions`, () => {
      const s = createLock();
      setCombination(s, c);
      dialSteps(s, [
        { dir: 'L', times: 4, target: c[0] },
        { dir: 'R', times: 2, target: c[1] }, // one turn short
        { dir: 'L', times: 2, target: c[2] },
      ]);
      turnRightToStop(s);
      expect(isOpen(s)).toBe(false);

      const t = createLock();
      setCombination(t, c);
      dialSteps(t, [
        { dir: 'R', times: 4, target: c[0] }, // wrong direction
        { dir: 'L', times: 3, target: c[1] },
        { dir: 'R', times: 2, target: c[2] },
      ]);
      turnRightToStop(t);
      expect(isOpen(t)).toBe(false);
    });
  }

  it('tolerates being one number off on each wheel', () => {
    const c: Combination = [50, 25, 75];
    for (let k = 0; k < 3; k++) {
      const s = createLock();
      setCombination(s, c);
      const near = [...c] as Combination;
      near[k] += 1;
      expect(dialCombination(s, near)).toBe(true);
    }
  });

  it('left turn re-extends the bolt', () => {
    const c: Combination = [50, 25, 75];
    const s = createLock();
    setCombination(s, c);
    expect(dialCombination(s, c)).toBe(true);
    step(s, 30);
    expect(s.bolt).toBe(0);
    expect(s.engageAt).toBeNull();
  });

  it('warns about last numbers in the 0-20 zone', () => {
    expect(computeGates([50, 30, 10]).warnings.some((w) => w.includes('0 to 20'))).toBe(true);
  });

  it('flags 50-50-50 as weak: it opens right after the first number', () => {
    expect(computeGates([50, 50, 50]).warnings.some((w) => w.startsWith('Weak'))).toBe(true);
    const s = createLock();
    setCombination(s, [50, 50, 50]);
    dialSteps(s, [{ dir: 'L', times: 4, target: 50 }]);
    turnRightToStop(s);
    expect(isOpen(s)).toBe(true);
  });

  for (const c of [
    [50, 40, 50],
    [50, 50, 70],
    [50, 51, 52],
    [50, 49, 48],
    [30, 30, 75],
    [30, 75, 75],
  ] as Combination[]) {
    it(`never disturbs a parked wheel with close/repeated numbers ${c.join('-')}`, () => {
      const s = createLock();
      setCombination(s, c);
      const [l4, r3, l2] = openingSequence(c);
      step(s, travelFor(s.dial, l4));
      const w1 = s.wheels[2];
      // Wheel 1's gate sits under the fence as soon as the first number is dialed...
      expect(mod100(w1.angle + w1.gate - MECH.fenceWorld + 50) - 50).toBeCloseTo(0, 6);
      const a1 = w1.angle;
      step(s, travelFor(s.dial, r3));
      // ...and the later turns never move it.
      expect(w1.angle).toBe(a1);
      const a2 = s.wheels[1].angle;
      step(s, travelFor(s.dial, l2));
      expect(s.wheels[1].angle).toBe(a2);
      expect(w1.angle).toBe(a1);
      turnRightToStop(s);
      expect(isOpen(s)).toBe(true);
    });
  }

  it('places gates under the fence after the opening sequence', () => {
    const c: Combination = [10 + 50, 40, 70];
    const s = createLock();
    setCombination(s, c);
    dialSteps(s, openingSequence(c));
    for (const w of s.wheels) expect(mod100(w.angle + w.gate - MECH.fenceWorld + 50) - 50).toBeCloseTo(0, 6);
  });
});

describe('lever held up', () => {
  it('never lets the fence drop or the lock open, so every turn completes', () => {
    const s = createLock();
    setCombination(s, [50, 50, 50]);
    setLeverHeld(s, true);
    dialSteps(s, [
      { dir: 'L', times: 4, target: 50 },
      { dir: 'R', times: 3, target: 60 },
      { dir: 'L', times: 2, target: 60 },
    ]);
    expect(mod100(s.dial)).toBeCloseTo(60, 6);
    expect(noseDrop(s)).toBe(0);
    turnRightToStop(s);
    expect(isOpen(s)).toBe(false);
    expect(s.atStop).toBe(false);
    // Wheels land a few tenths from where they were dropped: W1 at 50, W2 and W3 at 60.
    const at = (l: 1 | 2 | 3) => wheelReading(s.wheels[3 - l]);
    expect(Math.abs(at(1) - 50)).toBeLessThan(1);
  });
});
