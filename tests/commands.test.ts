import { describe, expect, it } from 'vitest';
import { parseCommands } from '../src/sim/commands';

describe('parseCommands', () => {
  it('parses count, direction and target', () => {
    const r = parseCommands('4l50 3R25  2l75 r');
    expect(r.errors).toEqual([]);
    expect(r.commands.map((c) => (c.kind === 'step' ? c.step : c.kind))).toEqual([
      { dir: 'L', times: 4, target: 50 },
      { dir: 'R', times: 3, target: 25 },
      { dir: 'L', times: 2, target: 75 },
      'rightToStop',
    ]);
  });
  it('defaults the count to 1 and accepts decimals and commas', () => {
    const r = parseCommands('l12.5,r3');
    expect(r.commands.map((c) => c.kind === 'step' && c.step)).toEqual([
      { dir: 'L', times: 1, target: 12.5 },
      { dir: 'R', times: 1, target: 3 },
    ]);
  });
  it('reports bad tokens', () => {
    expect(parseCommands('3x50 2l100 4l').errors).toHaveLength(3);
  });
});
