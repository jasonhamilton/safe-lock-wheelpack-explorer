import { LockScene, ViewOptions } from './render3d/scene';
import { PART_INFO, VISIBILITY_LABELS, VisibilityKey } from './render3d/partInfo';
import { FrontView } from './render2d/frontView';
import { AlignmentStrip } from './render2d/alignmentStrip';
import { DialWidget } from './ui/dial';
import {
  Combination,
  DialStep,
  openingSequence,
  setCombination,
  travelFor,
} from './sim/combination';
import { nextSpeed } from './ui/easing';
import { LessonStep, lessonSteps, timesReached } from './ui/lesson';
import { parseCommands } from './sim/commands';
import { LEVER } from './sim/lockModel';
import {
  createLock,
  dialReading,
  isOpen,
  setLeverHeld,
  step,
} from './sim/simulation';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const num = (id: string) => Number(($<HTMLInputElement>(`#${id}`)).value);

// ---------------------------------------------------------------- state
const lock = createLock([30, 60, 90]);
let combo: Combination = [50, 25, 75];

const view: ViewOptions = {
  explode: 0,
  xray: false,
  labels: true,
  visible: { dial: false, case: false, wheel: true, fly: true, cam: true, lever: true },
};
// ---------------------------------------------------------------- animation queue
type Action =
  | {
      kind: 'turn';
      remaining: number;
      /** Current speed, numbers per second. Starts at 0 and is eased by nextSpeed(). */
      v: number;
      /** "Turn right until it stops": no slowing down, the bolt ends the turn. */
      toStop?: boolean;
    }
  | { kind: 'wait'; remaining: number; total: number } // seconds
  | { kind: 'call'; fn: () => void };
let queue: Action[] = [];
const DEFAULT_SPEED = 90;
let speed = DEFAULT_SPEED; // top speed, numbers per second

function enqueueSteps(steps: DialStep[]) {
  // Travel is worked out when each step starts, from wherever the dial is then.
  for (const st of steps) {
    queue.push({
      kind: 'call',
      fn: () => queue.unshift({ kind: 'turn', remaining: travelFor(lock.dial, st), v: 0 }),
    });
  }
}
const enqueueRightToStop = () => queue.push({ kind: 'turn', remaining: -100, v: 0, toStop: true });
/** Top speed of the turn to the stop, as a share of the normal one: a steady pull, so the bolt can be seen moving. */
const TO_STOP_SPEED = 0.6;

/** Called when the dial hits the bolt stop partway through a turn that wasn't meant to stop there. */
let onInterrupted: () => void = () => {};

const MAX_SLICE = 1 / 60; // seconds
function runQueue(realDt: number) {
  // Above the default speed, play everything faster: ramps, landings and pauses as well as the
  // turning. Below it, only the top speed drops, so the final creep doesn't take forever.
  const rate = Math.max(1, speed / DEFAULT_SPEED);
  const cruise = speed / rate;
  // Small slices keep the motion exact when a single frame covers a lot of dialing.
  const slices = Math.max(1, Math.ceil((realDt * rate) / MAX_SLICE));
  const dt = (realDt * rate) / slices;
  for (let i = 0; i < slices && queue.length && !lesson?.paused; i++) advanceQueue(dt, cruise);
}

function advanceQueue(dt: number, cruise: number) {
  while (queue.length) {
    const a = queue[0];
    if (a.kind === 'call') {
      queue.shift();
      a.fn();
      continue;
    }
    if (a.kind === 'wait') {
      a.remaining -= dt;
      if (a.remaining <= 0) queue.shift();
      return;
    }
    // Turning to the stop, the dial keeps its speed until the bolt is fully back and halts it dead.
    a.v = a.toStop
      ? nextSpeed(a.v, Infinity, cruise * TO_STOP_SPEED, dt)
      : nextSpeed(a.v, Math.abs(a.remaining), cruise, dt);
    const d = Math.sign(a.remaining) * Math.min(Math.abs(a.remaining), a.v * dt);
    const got = step(lock, d);
    a.remaining -= d;
    if (lock.atStop || Math.abs(got - d) > 1e-9) {
      // The dial hit the stop: the bolt is fully back and the dial won't turn further.
      // A real dial ends here, so drop whatever was queued after this turn.
      if (a.toStop) {
        queue.shift(); // "turn right until it stops" ended where it should
        return;
      }
      queue = [];
      onInterrupted();
      return;
    }
    if (Math.abs(a.remaining) < 1e-9) queue.shift();
    return; // one stretch of turning per frame
  }
}

// ---------------------------------------------------------------- views
const scene = new LockScene($('#viewport'));
const front = new FrontView($('#front-host'));
const strip = new AlignmentStrip($('#strip'));
// Matches the small-screen breakpoint in ui/styles.css, where the strip shares a half-width panel.
const smallScreen = matchMedia('(max-width: 1000px)');
strip.setCompact(smallScreen.matches);
smallScreen.addEventListener('change', (e) => strip.setCompact(e.matches));
const dial = new DialWidget($('#dial-host'), (d) => {
  queue = [];
  endLesson();
  step(lock, d);
});

scene.onSelect = (id) => {
  const box = $('#part-info');
  if (!id) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.querySelector('h3')!.textContent = PART_INFO[id].name;
  box.querySelector('p')!.textContent = PART_INFO[id].text;
};
$('#part-info .close').addEventListener('click', () => ($('#part-info').hidden = true));

// Tooltips on "?" buttons. Hover shows them (CSS); a tap or click toggles one and closes the others.
const tipButtons = document.querySelectorAll<HTMLButtonElement>('.tip-btn');
document.addEventListener('click', (e) => {
  for (const b of tipButtons) {
    const open = b.contains(e.target as Node) && b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') tipButtons.forEach((b) => b.setAttribute('aria-expanded', 'false'));
});

// ---------------------------------------------------------------- dialing panel
function applyCombination(c: Combination) {
  combo = c;
  const res = setCombination(lock, c);
  const ul = $('#combo-warnings');
  ul.replaceChildren(
    ...res.warnings.map((w) => Object.assign(document.createElement('li'), { textContent: w })),
  );
}

// The combination takes effect as soon as a number is typed (like setting it with the change key).
for (const id of ['c1', 'c2', 'c3']) {
  $(`#${id}`).addEventListener('input', () => {
    const raw = ['c1', 'c2', 'c3'].map((k) => $<HTMLInputElement>(`#${k}`).value.trim());
    const msg = $('#combo-msg');
    if (raw.some((v) => v === '')) return; // still typing
    const nums = raw.map(Number);
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || n >= 100)) {
      msg.textContent = `Each number must be from 0 to 99. The combination is still ${combo.join('-')}.`;
      return;
    }
    msg.textContent = '';
    const next = nums.map((n) => Math.round(n)) as Combination;
    if (next.every((n, i) => n === combo[i])) return;
    if (lesson) {
      queue = []; // the instructions on screen are for the old numbers
      endLesson();
    }
    applyCombination(next);
  });
}
$('#scramble').addEventListener('click', () => {
  queue = [];
  endLesson();
  step(lock, 37 + Math.random() * 300);
  step(lock, -(37 + Math.random() * 300));
  step(lock, Math.random() * 150);
});
// With "Show instructions" on, "Dial it for me" is a lesson: show an instruction, give time to read it, then dial it.
const READ_SECONDS = 5;
const DONE_SECONDS = 1.6;
interface Lesson {
  step: LessonStep;
  phase: 'read' | 'turn' | 'landed' | 'finished';
  /** Holds the countdown, or the dial if it is turning. */
  paused: boolean;
}
let lesson: Lesson | null = null;
const guide = $('#guide');

function showLesson(step: LessonStep, index: number, count: number) {
  lesson = { step, phase: 'read', paused: false };
  $('#guide-step').textContent = `Step ${index + 1} of ${count}`;
  $('#guide-title').textContent = step.title;
  $('#guide-detail').textContent = step.detail;
  guide.className = `panel guide${step.wheel ? ` wheel-${step.wheel}` : ''}`;
}
function finishLesson(title: string, detail: string) {
  if (!lesson) return;
  lesson.phase = 'finished';
  $('#guide-step').textContent = 'Finished';
  $('#guide-title').textContent = title;
  $('#guide-detail').textContent = detail;
}
function endLesson() {
  lesson = null;
  guide.hidden = true;
  $('main').classList.remove('guided');
}
function startLesson() {
  const steps = lessonSteps(combo);
  steps.forEach((s, i) => {
    queue.push(
      { kind: 'call', fn: () => lesson && showLesson(s, i, steps.length) },
      { kind: 'wait', remaining: READ_SECONDS, total: READ_SECONDS },
      { kind: 'call', fn: () => lesson && (lesson.phase = 'turn') },
    );
    if (s.move) {
      enqueueSteps([s.move]);
      queue.push(
        { kind: 'call', fn: () => lesson && (lesson.phase = 'landed') },
        { kind: 'wait', remaining: DONE_SECONDS, total: DONE_SECONDS },
      );
    } else enqueueRightToStop();
  });
  queue.push({
    kind: 'call',
    fn: () => {
      if (isOpen(lock)) finishLesson('The lock is open', `That was ${combo.join('-')}. Now try it yourself: drag the dial and follow the same steps.`);
      else if (lock.leverHeld) finishLesson('The lock stayed shut', 'The lever is held up, so the fence can\'t drop. Untick "Hold the lever up" and dial again.');
      else finishLesson('The lock did not open', 'See the warning under the combination, then try different numbers.');
    },
  });
  showLesson(steps[0], 0, steps.length);
  guide.hidden = false;
  $('main').classList.add('guided');
  renderLesson();
  guide.scrollIntoView({ block: smallScreen.matches ? 'start' : 'nearest' });
}
/** Keep the count, timer and buttons in step with the animation. */
function renderLesson() {
  if (!lesson) return;
  const { step: s, phase, paused } = lesson;
  const a = queue[0];
  $('#guide-go').hidden = phase !== 'read';
  $('#guide-close').hidden = phase !== 'finished';
  const pauseBtn = $('#guide-pause');
  pauseBtn.hidden = phase === 'finished';
  if (pauseBtn.classList.contains('paused') !== paused) {
    pauseBtn.classList.toggle('paused', paused);
    pauseBtn.title = paused ? 'Continue' : 'Pause';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
  }
  $('#guide-timer').style.width = phase === 'read' && a?.kind === 'wait' ? `${(100 * a.remaining) / a.total}%` : '0';
  let count = '';
  if (phase === 'read' && paused) count = 'Paused. Press play to continue.';
  else if (phase === 'landed') count = s.done;
  else if (phase === 'turn' && s.move && a?.kind === 'turn')
    count = `${s.move.target} has reached the mark ${timesReached(s.move.times, a.remaining)} of ${s.move.times} times`;
  else if (phase === 'turn' && !s.move) count = 'Turning right…';
  if ($('#guide-count').textContent !== count) $('#guide-count').textContent = count;
}
$('#guide-pause').addEventListener('click', () => {
  if (!lesson) return;
  lesson.paused = !lesson.paused;
  if (queue[0]?.kind === 'turn') queue[0].v = 0; // ease back in when it continues
});
$('#guide-go').addEventListener('click', () => {
  if (lesson) lesson.paused = false;
  if (queue[0]?.kind === 'wait') queue.shift();
});
$('#guide-close').addEventListener('click', endLesson);

/** Stop the animation and mark the console command it was on, if any. */
function stopAnimation() {
  queue = [];
  endLesson();
  consoleTokens.querySelector('.active')?.classList.replace('active', 'stopped');
}
// One button: starts the dialing, and stops whatever is animating (including console runs).
const dialAllBtn = $('#dial-all');
const showSteps = $<HTMLInputElement>('#show-steps');
showSteps.addEventListener('change', () => {
  // Switched off partway through: drop the card and pauses, and keep dialing.
  if (showSteps.checked || !lesson) return;
  queue = queue.filter((a) => a.kind !== 'wait');
  endLesson();
});
dialAllBtn.addEventListener('click', () => {
  if (queue.length) {
    stopAnimation();
    return;
  }
  consoleRun = null;
  consoleTokens.replaceChildren();
  consoleMsg.textContent = '';
  if (showSteps.checked) startLesson();
  else {
    enqueueSteps(openingSequence(combo));
    enqueueRightToStop();
  }
});

// ---------------------------------------------------------------- dial console
const consoleInput = $<HTMLInputElement>('#console-input');
const consoleTokens = $('#console-tokens');
const consoleMsg = $('#console-msg');
const history: string[] = [];
let historyPos = 0;

$('#console-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = consoleInput.value.trim();
  if (!text) return;
  const { commands, errors } = parseCommands(text);
  if (errors.length) {
    consoleMsg.textContent = errors.join(' ') + ' Press ? for help.';
    return; // run nothing until every command parses
  }
  consoleMsg.textContent = '';
  consoleRun = null;
  endLesson();
  if (history[history.length - 1] !== text) history.push(text);
  historyPos = history.length;
  consoleInput.value = '';

  queue = [];
  const chips = commands.map((c) => Object.assign(document.createElement('span'), { textContent: c.text }));
  let activeIdx = -1;
  consoleTokens.replaceChildren(...chips);
  commands.forEach((c, i) => {
    queue.push({
      kind: 'call',
      fn: () => {
        activeIdx = i;
        chips.forEach((chip, j) => {
          chip.classList.toggle('active', j === i);
          chip.classList.toggle('done', j < i);
        });
      },
    });
    if (c.kind === 'step') enqueueSteps([c.step]);
    else enqueueRightToStop();
  });
  queue.push({
    kind: 'call',
    fn: () => chips.forEach((chip) => (chip.classList.remove('active'), chip.classList.add('done'))),
  });
  consoleRun = { chips, active: () => activeIdx };
});

$('#hold-lever').addEventListener('change', (e) => {
  setLeverHeld(lock, (e.target as HTMLInputElement).checked);
});

let consoleRun: { chips: HTMLElement[]; active: () => number } | null = null;
onInterrupted = () => {
  if (lesson) {
    finishLesson(
      'The lock opened early',
      'All three gates were already under the fence, so the bolt pulled back before the last number. Pick numbers that are further apart.',
    );
    return;
  }
  const reading = dialReading(lock).toFixed(1);
  let where = 'that turn';
  if (consoleRun && consoleRun.active() >= 0) {
    const i = consoleRun.active();
    where = consoleRun.chips[i].textContent ?? where;
    consoleRun.chips[i].classList.replace('active', 'stopped');
    consoleRun.chips.slice(i + 1).forEach((c) => c.classList.add('skipped'));
  }
  consoleMsg.textContent =
    `The lock opened during ${where}. The cam gate reached the nose while all three gates were under the fence, ` +
    `so the lever dropped and the bolt pulled back until the dial stopped at ${reading}. The commands after it were not run.` +
    (combo.every((n) => n === combo[0])
      ? ` With a repeated-number combination like ${combo.join('-')}, the gates already line up after the first number.`
      : '');
};

const helpBtn = $('#console-help-btn');
const helpBox = $('#console-help');
const toggleHelp = (show = helpBox.hidden) => {
  helpBox.hidden = !show;
  helpBtn.setAttribute('aria-expanded', String(show));
};
helpBtn.addEventListener('click', () => toggleHelp());
helpBox.querySelectorAll<HTMLButtonElement>('[data-example]').forEach((b) =>
  b.addEventListener('click', () => {
    consoleInput.value = b.dataset.example!;
    consoleInput.focus();
    $<HTMLFormElement>('#console-form').requestSubmit();
  }),
);

consoleInput.addEventListener('keydown', (e) => {
  if (e.key === '?') {
    // "?" isn't part of any command, so use it to open the help.
    e.preventDefault();
    toggleHelp();
    return;
  }
  if (e.key === 'ArrowUp' && history.length) {
    historyPos = Math.max(0, historyPos - 1);
    consoleInput.value = history[historyPos];
  } else if (e.key === 'ArrowDown' && history.length) {
    historyPos = Math.min(history.length, historyPos + 1);
    consoleInput.value = history[historyPos] ?? '';
  } else if (e.key === 'Escape') {
    stopAnimation();
  } else return;
  e.preventDefault();
});
// The slider is centred on the default speed: 1/9 of it at the left end, and at the right end
// fast enough to dial a whole combination in about a second.
const SLOWEST = 1 / 9;
const FASTEST = 20;
$('#speed').addEventListener('input', () => {
  const t = num('speed') / 10; // -1..1
  speed = DEFAULT_SPEED * (t < 0 ? SLOWEST ** -t : FASTEST ** t);
});

// ---------------------------------------------------------------- view panel
$('#explode').addEventListener('input', () => (view.explode = num('explode')));
$('#xray').addEventListener('change', (e) => (view.xray = (e.target as HTMLInputElement).checked));
$('#labels').addEventListener('change', (e) => (view.labels = (e.target as HTMLInputElement).checked));
const visHost = $('#visibility');
const visBoxes = {} as Record<VisibilityKey, HTMLInputElement>;
for (const [key, label] of Object.entries(VISIBILITY_LABELS) as [VisibilityKey, string][]) {
  const l = document.createElement('label');
  l.className = 'check';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.addEventListener('change', () => (view.visible[key] = cb.checked));
  visBoxes[key] = cb;
  l.append(cb, ` ${label}`);
  visHost.append(l);
}

/** Make the view settings controls show what `view` holds. */
function syncViewControls() {
  $<HTMLInputElement>('#explode').value = String(view.explode);
  $<HTMLInputElement>('#xray').checked = view.xray;
  $<HTMLInputElement>('#labels').checked = view.labels;
  for (const key of Object.keys(visBoxes) as VisibilityKey[]) visBoxes[key].checked = view.visible[key];
}
syncViewControls();

// ---------------------------------------------------------------- status
function renderStatus() {
  renderLesson();
  const animating = queue.length > 0;
  if (dialAllBtn.classList.contains('stop') !== animating) {
    dialAllBtn.classList.toggle('stop', animating);
    dialAllBtn.textContent = animating ? 'Stop' : 'Dial it for me';
  }

  $('#reading').textContent = dialReading(lock).toFixed(1).padStart(4, '0');
  $('#direction').textContent =
    lock.direction === 1 ? 'turning LEFT (CCW)' : lock.direction === -1 ? 'turning RIGHT (CW)' : '—';
  $('#turns').textContent = `turns since reversal: ${(lock.travelSinceReversal / 100).toFixed(2)}`;

  const open = isOpen(lock);
  const engaged = lock.engageAt !== null;
  const banner = $('#lock-banner');
  banner.textContent = lock.leverHeld ? 'LEVER HELD UP' : open ? 'OPEN' : engaged ? 'RETRACTING' : 'LOCKED';
  $('#viewport').classList.toggle('is-open', open);
  banner.className = `banner ${lock.leverHeld ? 'held' : open ? 'open' : engaged ? 'engaged' : ''}`;
}

// ---------------------------------------------------------------- loop
applyCombination(combo);
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (queue.length && !lesson?.paused) runQueue(dt);
  dial.setReading(lock.dial);
  scene.update(lock, view);
  scene.render();
  front.update(lock);
  strip.update(lock);
  renderStatus();
  // Highlights show motion from this frame only.
  for (const w of lock.wheels) w.moving = w.flyMoving = false;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for poking at the mechanism from the console.
Object.assign(window, { lock, LEVER });
