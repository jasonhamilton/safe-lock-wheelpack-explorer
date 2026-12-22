import { describe, expect, it } from 'vitest';
import { nextSpeed } from '../src/ui/easing';

function run(distance: number, cruise: number, dt = 1 / 60) {
  const speeds: number[] = [];
  let toGo = distance;
  let v = 0;
  while (toGo > 1e-9 && speeds.length < 100_000) {
    v = nextSpeed(v, toGo, cruise, dt);
    toGo -= Math.min(toGo, v * dt);
    speeds.push(v);
  }
  return { speeds, seconds: speeds.length * dt, toGo };
}

describe('dial easing', () => {
  it.each([[350, 90], [350, 300], [350, 10], [5, 90], [0.5, 90]])('lands on the number (%d at %d/s)', (dist, cruise) => {
    expect(run(dist, cruise).toGo).toBeLessThan(1e-9);
  });

  it('starts slowly, cruises, and takes longer to stop than to start', () => {
    const { speeds } = run(350, 90);
    const first = speeds.findIndex((v) => v >= 90);
    const last = speeds.lastIndexOf(90);
    expect(speeds[0]).toBeLessThan(3);
    expect(first).toBeGreaterThan(0);
    expect(speeds.length - 1 - last).toBeGreaterThan(2 * first);
    expect(speeds.at(-1)).toBeLessThan(5);
  });

  it('never jumps in speed on the way down', () => {
    const { speeds } = run(350, 300);
    for (let i = 1; i < speeds.length; i++) expect(speeds[i - 1] - speeds[i]).toBeLessThan(0.05 * 300);
  });
});
