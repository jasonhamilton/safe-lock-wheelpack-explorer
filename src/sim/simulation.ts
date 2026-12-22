import {
  CAM_GATE_CENTER_READING,
  DEFAULT_TOLERANCES,
  GEOM,
  LEVER,
  MECH,
  NUMBERS,
  mod100,
  notchDepth,
} from './lockModel';

export interface WheelState {
  /** 1 = first number (door side), 3 = last number (next to the cam). */
  label: 1 | 2 | 3;
  /** Unbounded wheel angle in numbers. */
  angle: number;
  /** Fly position within its travel, [-flyTravel, +flyTravel]. */
  fly: number;
  /** Wheel-local offset of the gate (set by the combination / change key). */
  gate: number;
  /** Radius tolerance in inches (real wheels differ by a few thousandths). */
  tol: number;
  /** True if the wheel itself turned during the last step. */
  moving: boolean;
  /** True if this wheel's fly was being pushed during the last step. */
  flyMoving: boolean;
}

export interface LockState {
  /** Unbounded dial / spindle / cam angle in numbers. */
  dial: number;
  /** Wheels in drive order from the cam: [wheel 3, wheel 2, wheel 1]. */
  wheels: [WheelState, WheelState, WheelState];
  /** Cam angle at which the nose was captured, or null when not engaged. */
  engageAt: number | null;
  /** Bolt retraction in numbers of cam travel, 0..boltTravelNumbers. */
  bolt: number;
  /** Direction of the most recent movement: +1 left, -1 right, 0 none. */
  direction: 1 | -1 | 0;
  /** Dial travel (numbers) since the last change of direction. */
  travelSinceReversal: number;
  /** True if the dial hit the bolt-retracted hard stop on the last step. */
  atStop: boolean;
  /** Hold the lever up so it can never engage (used when setting gates). */
  leverHeld?: boolean;
}

export function createLock(
  gates: [number, number, number] = [0, 0, 0],
  tolerances: [number, number, number] = DEFAULT_TOLERANCES,
): LockState {
  // Start with every pin halfway between contacts so the state is valid.
  const half = NUMBERS / 2;
  const wheels = [3, 2, 1].map((label, i) => ({
    label: label as 1 | 2 | 3,
    angle: -half * (i + 1),
    fly: 0,
    gate: gates[i],
    tol: tolerances[i],
    moving: false,
    flyMoving: false,
  })) as LockState['wheels'];
  return {
    dial: 0,
    wheels,
    engageAt: null,
    bolt: 0,
    direction: 0,
    travelSinceReversal: 0,
    atStop: false,
  };
}

export function cloneLock(s: LockState): LockState {
  return {
    ...s,
    wheels: s.wheels.map((w) => ({ ...w })) as LockState['wheels'],
  };
}

/** Prop the lever up (or let it go). Propping it releases the bolt if it was caught. */
export function setLeverHeld(s: LockState, held: boolean) {
  s.leverHeld = held;
  if (held) {
    s.engageAt = null;
    s.bolt = 0;
  }
}

/**
 * Where a wheel sits, as a dial number. The pins and flys are centred, so a
 * wheel dragged to N lands within a few tenths of N. Left and right
 * pickups land on opposite sides of N.
 */
export const wheelReading = (w: WheelState) => mod100(w.angle);

/** The wheel position (dial number) that puts this wheel's gate under the fence. */
export const wheelGateReading = (w: WheelState) => mod100(MECH.fenceWorld - w.gate);

/** Wheel by its label (1, 2, 3). */
export function wheel(s: LockState, label: 1 | 2 | 3): WheelState {
  return s.wheels[3 - label];
}

export const dialReading = (s: LockState) => mod100(s.dial);

/** World position (numbers) of a wheel's gate. */
export const gateWorld = (w: WheelState) => w.angle + w.gate;
export const flyWorld = (w: WheelState) => w.angle + MECH.flyOffset + w.fly;
export const pinWorld = (angle: number) => angle + MECH.pinOffset;
export const camGateWorld = (s: LockState) => s.dial + MECH.camGateOffset;

/** Wheel surface radius right under the fence (inches). */
export function wheelSurfaceUnderFence(w: WheelState): number {
  const depth = notchDepth(
    gateWorld(w) - MECH.fenceWorld,
    MECH.gateHalfWidth,
    MECH.gateFlatHalf,
    MECH.gateDepth,
  );
  return GEOM.wheelRadius + w.tol - depth;
}

const maxTol = (s: LockState) => Math.max(...s.wheels.map((w) => w.tol));

/** How far the fence is allowed to drop (inches) below its rim-riding height. */
export function fenceTravel(s: LockState): number {
  const top = GEOM.wheelRadius + maxTol(s) + MECH.fenceClearance;
  const rest = Math.max(...s.wheels.map(wheelSurfaceUnderFence));
  return top - rest;
}

/** Nose drop the cam alone would allow (inches). */
export function camDrop(s: LockState): number {
  return notchDepth(
    camGateWorld(s) - MECH.noseWorld,
    MECH.camGateHalfWidth,
    MECH.camGateFlatHalf,
    MECH.camGateDepth,
  );
}

/** Lever nose drop (inches), limited by the cam and by the fence on the wheels. */
export function noseDrop(s: LockState): number {
  if (s.engageAt !== null) return MECH.camGateDepth;
  if (s.leverHeld) return 0; // lever propped up: the fence stays clear of the wheels
  return Math.min(camDrop(s), fenceTravel(s) / LEVER.ratio);
}

/** Actual fence drop (inches). */
export const fenceDrop = (s: LockState) => noseDrop(s) * LEVER.ratio;

export const isNoseFullyDown = (s: LockState) =>
  noseDrop(s) >= MECH.camGateDepth - 1e-9;

export const isOpen = (s: LockState) =>
  s.bolt >= MECH.boltTravelNumbers - 1e-6;

/**
 * Turn the dial by `delta` numbers (+ left, - right). Returns the amount
 * actually turned (the bolt-retracted stop can cut it short).
 */
export function step(s: LockState, delta: number): number {
  for (const w of s.wheels) {
    w.moving = false;
    w.flyMoving = false;
  }
  s.atStop = false;
  let remaining = delta;
  let applied = 0;
  while (Math.abs(remaining) > 1e-12) {
    const want = Math.max(-MECH.subStep, Math.min(MECH.subStep, remaining));
    const got = subStep(s, want);
    applied += got;
    remaining -= want;
    if (Math.abs(got - want) > 1e-12) {
      s.atStop = true;
      break;
    }
  }
  if (Math.abs(applied) > 1e-12) {
    const dir = applied > 0 ? 1 : -1;
    if (dir !== s.direction) {
      s.direction = dir;
      s.travelSinceReversal = 0;
    }
    s.travelSinceReversal += Math.abs(applied);
  }
  return applied;
}

function subStep(s: LockState, d: number): number {
  if (s.engageAt !== null) {
    const b = s.engageAt - (s.dial + d);
    const max = MECH.boltTravelNumbers;
    if (b > max) {
      d = s.engageAt - max - s.dial; // hard stop: bolt fully retracted
    } else if (b <= 0) {
      s.engageAt = null; // bolt back out, nose free to ride up the ramp
    }
  } else if (d < 0 && !s.leverHeld && isNoseFullyDown(s)) {
    // Turning right with the nose fully in the cam gate: the gate captures it.
    s.engageAt = s.dial;
  }
  driveChain(s, d);
  s.bolt =
    s.engageAt === null
      ? 0
      : Math.max(0, Math.min(MECH.boltTravelNumbers, s.engageAt - s.dial));
  return d;
}

/**
 * Pass motion from the cam down the wheelpack. Each driver's pin pushes the
 * next wheel's fly; the fly swings through its travel and then, at its stop,
 * drags its wheel along.
 */
function driveChain(s: LockState, d: number) {
  s.dial += d;
  let driverPin = pinWorld(s.dial);
  const c = MECH.contactHalf;
  const T = MECH.flyTravel;
  for (const w of s.wheels) {
    const r = driverPin - flyWorld(w);
    let push = 0;
    if (r > NUMBERS - c) push = r - (NUMBERS - c);
    else if (r < c) push = r - c;
    if (push === 0) break;
    w.fly += push;
    w.flyMoving = true;
    let wheelMove = 0;
    if (w.fly > T) {
      wheelMove = w.fly - T;
      w.fly = T;
    } else if (w.fly < -T) {
      wheelMove = w.fly + T;
      w.fly = -T;
    }
    if (wheelMove === 0) break;
    w.angle += wheelMove;
    w.moving = true;
    driverPin = pinWorld(w.angle);
  }
}

export { CAM_GATE_CENTER_READING };
