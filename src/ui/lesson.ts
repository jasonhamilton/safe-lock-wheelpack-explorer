import { Combination, DialStep, openingSequence } from '../sim/combination';

/** One instruction of the "Dial it for me" walkthrough. */
export interface LessonStep {
  /** What to do, short enough to remember while dialing. */
  title: string;
  /** How to do it, and why. */
  detail: string;
  /** Shown for a moment after the dial lands. */
  done: string;
  /** The dial move; the last step has none and turns right until the dial stops. */
  move?: DialStep;
  /** Wheel this step sets. */
  wheel?: 1 | 2 | 3;
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];
const timesWord = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export function lessonSteps(c: Combination): LessonStep[] {
  const moves = openingSequence(c).map((move, i): LessonStep => {
    const left = move.dir === 'L';
    const wheel = (i + 1) as 1 | 2 | 3;
    return {
      move,
      wheel,
      title: `Turn the dial ${left ? 'left' : 'right'} ${move.times} times and land on ${move.target}`,
      detail:
        `${left ? 'Left is counter-clockwise' : 'Right is clockwise'}. Let ${move.target} pass the top mark ` +
        `${timesWord(move.times - 1)}, then stop on it the ${ORDINAL[move.times]} time.`,
      done: `Stopped on ${move.target}. Wheel ${wheel} is set.`,
    };
  });
  return [
    ...moves,
    {
      title: 'Turn the dial right until it stops',
      detail: 'Go slowly clockwise. The lever drops into the gates and pulls the bolt back. Don\'t force it.',
      done: '',
    },
  ];
}

/** How many times the target has reached the mark, given the travel still to go. */
export const timesReached = (times: number, remaining: number) =>
  Math.max(0, times - Math.ceil(Math.abs(remaining) / 100 - 1e-9));
