import { describe, expect, it } from 'vitest';
import { travelFor } from '../src/sim/combination';
import { lessonSteps, timesReached } from '../src/ui/lesson';

describe('dialing walkthrough', () => {
  it('gives one instruction per number, then the turn to open', () => {
    expect(lessonSteps([50, 25, 75]).map((s) => s.title)).toEqual([
      'Turn the dial left 4 times and land on 50',
      'Turn the dial right 3 times and land on 25',
      'Turn the dial left 2 times and land on 75',
      'Turn the dial right until it stops',
    ]);
  });

  it('counts each time the number reaches the mark', () => {
    const total = travelFor(0, { dir: 'L', times: 4, target: 50 }); // 350
    expect(timesReached(4, total)).toBe(0);
    expect(timesReached(4, total - 49)).toBe(0);
    expect(timesReached(4, total - 50)).toBe(1);
    expect(timesReached(4, total - 150)).toBe(2);
    expect(timesReached(4, 0)).toBe(4);
  });
});
