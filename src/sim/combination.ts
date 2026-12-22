import { MECH, NUMBERS, mod100 } from './lockModel';
import {
  LockState,
  createLock,
  isOpen,
  step,
  wheel,
} from './simulation';

export type Direction = 'L' | 'R';
export type Combination = [number, number, number];

export interface DialStep {
  dir: Direction;
  /** Stop on the Nth time the target passes the index. */
  times: number;
  target: number;
}

/** Signed travel (numbers) for "turn DIR, stopping the Nth time at target". */
export function travelFor(current: number, { dir, times, target }: DialStep): number {
  const cur = mod100(current);
  if (dir === 'L') {
    const first = mod100(target - cur) || NUMBERS;
    return first + (times - 1) * NUMBERS;
  }
  const first = mod100(cur - target) || NUMBERS;
  return -(first + (times - 1) * NUMBERS);
}

export const openingSequence = (c: Combination): DialStep[] => [
  { dir: 'L', times: 4, target: c[0] },
  { dir: 'R', times: 3, target: c[1] },
  { dir: 'L', times: 2, target: c[2] },
];

/** Turn right until the dial stops (or one full turn passes). */
export function turnRightToStop(s: LockState): number {
  return step(s, -NUMBERS);
}

export function dialSteps(s: LockState, steps: DialStep[]) {
  for (const st of steps) step(s, travelFor(s.dial, st));
}

/** Dial the full combination and turn right to the stop. Returns true if it opened. */
export function dialCombination(s: LockState, c: Combination): boolean {
  dialSteps(s, openingSequence(c));
  turnRightToStop(s);
  return isOpen(s);
}

export interface CombinationResult {
  /** Gate offsets in drive order [wheel 3, wheel 2, wheel 1]. */
  gates: [number, number, number];
  warnings: string[];
}

/**
 * Work out where each wheel's gate must sit for this combination. A fresh
 * virtual lock is dialed exactly as the user would, and each wheel's gate is
 * placed under the fence. A change key does the same job on a real lock.
 */
export function computeGates(
  c: Combination,
  tolerances?: [number, number, number],
): CombinationResult {
  const warnings: string[] = [];
  const s = createLock([0, 0, 0], tolerances);
  s.leverHeld = true; // like a change key: dial freely while the gates are set
  const [l4, r3, l2] = openingSequence(c);

  step(s, travelFor(s.dial, l4));
  const w1AfterFirst = wheel(s, 1).angle;
  step(s, travelFor(s.dial, r3));
  const w2AfterSecond = wheel(s, 2).angle;
  if (Math.abs(wheel(s, 1).angle - w1AfterFirst) > 1e-6) {
    warnings.push(
      `The 2nd number (${c[1]}) sits just past the 1st on the right turn, so wheel 1 gets nudged. ` +
        'Spread the numbers further apart.',
    );
  }
  step(s, travelFor(s.dial, l2));
  if (Math.abs(wheel(s, 2).angle - w2AfterSecond) > 1e-6) {
    warnings.push(
      `The 3rd number (${c[2]}) is too close to the 2nd, so wheel 2 gets nudged. Spread the numbers apart.`,
    );
  }

  const gates = s.wheels.map((w) => MECH.fenceWorld - w.angle) as [number, number, number];

  // Dial it for real, step by step, from where the previous number was set.
  const check = createLock(gates, tolerances);
  dialSteps(check, [{ dir: 'L', times: 4, target: c[0] }]);
  step(check, travelFor(check.dial, r3));
  if (isOpen(check) || check.engageAt !== null) {
    warnings.push(
      'Weak combination: after just the first number, all three gates are already close enough to the fence, ' +
        'so the lock opens on the right turn for the 2nd number. Avoid repeated or very close numbers.',
    );
  } else {
    step(check, travelFor(check.dial, l2));
    turnRightToStop(check);
    if (!isOpen(check)) {
      warnings.push(
        `With ${c[2]} as the last number, the right turn to open picks up wheel 3 before the cam ` +
          'gate reaches the nose, so this combination will not open.',
      );
    }
  }
  const last = mod100(c[2]);
  if (last < 20) {
    warnings.push(
      'Last numbers from 0 to 20 sit close to the cam gate, where the lock opens. ' +
        'S&G recommends against using them.',
    );
  }
  return { gates, warnings };
}

export function setCombination(s: LockState, c: Combination): CombinationResult {
  const res = computeGates(c, s.wheels.map((w) => w.tol) as [number, number, number]);
  s.wheels.forEach((w, i) => (w.gate = res.gates[i]));
  return res;
}
