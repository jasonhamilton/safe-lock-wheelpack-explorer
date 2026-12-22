import type { DialStep } from './combination';

/**
 * Dial commands, separated by spaces:
 *   3l50  -> turn LEFT, stopping the 3rd time 50 reaches the index
 *   2r20  -> turn RIGHT, stopping the 2nd time 20 reaches the index
 *   l50   -> count defaults to 1
 *   r     -> turn RIGHT until the dial stops (or one full turn)
 * Commas also work as separators, and case doesn't matter.
 */
export type Command = { kind: 'step'; step: DialStep; text: string } | { kind: 'rightToStop'; text: string };

export interface ParseResult {
  commands: Command[];
  errors: string[];
}

const TOKEN = /^(\d+)?([lr])(\d+(?:\.\d+)?)?$/i;

export function parseCommands(input: string): ParseResult {
  const commands: Command[] = [];
  const errors: string[] = [];
  for (const text of input.trim().split(/[\s,]+/).filter(Boolean)) {
    const m = TOKEN.exec(text);
    if (!m) {
      errors.push(`"${text}" isn't a command. Use forms like 3l50, 2r20 or r.`);
      continue;
    }
    const [, count, dirRaw, target] = m;
    const dir = dirRaw.toUpperCase() as 'L' | 'R';
    if (target === undefined) {
      if (dir === 'R' && count === undefined) commands.push({ kind: 'rightToStop', text });
      else errors.push(`"${text}" needs a number to stop on, like ${count ?? 1}${dirRaw}50.`);
      continue;
    }
    const times = count === undefined ? 1 : Number(count);
    const n = Number(target);
    if (times < 1 || times > 20) {
      errors.push(`"${text}": the turn count must be between 1 and 20.`);
      continue;
    }
    if (n < 0 || n >= 100) {
      errors.push(`"${text}": the number must be from 0 to 99.`);
      continue;
    }
    commands.push({ kind: 'step', step: { dir, times, target: n }, text });
  }
  return { commands, errors };
}
