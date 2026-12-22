/**
 * Representative geometry for an S&G 6730-style Group 2 three-wheel lock.
 *
 * These numbers are plausible approximations chosen so the mechanism behaves
 * like the real lock (pickup timing, fly backlash, gate tolerance, contact
 * points). They are NOT taken from factory drawings.
 *
 * Conventions
 * -----------
 * - Angles are measured in "dial numbers": 100 per revolution.
 * - Every rotating part has an unbounded `angle`. Turning the dial LEFT
 *   (counter-clockwise viewed from the front) increases the angle.
 * - A feature at local offset `q` on a part whose angle is `a` sits at world
 *   position `a + q` (numbers, counter-clockwise from 12 o'clock, viewed from
 *   the front). World angle in radians = position * 2π / 100.
 * - Linear dimensions are inches.
 */

export const NUMBERS = 100;
export const RAD_PER_NUMBER = (2 * Math.PI) / NUMBERS;

/** Converts an angular width in inches at radius r to dial numbers. */
const inchesToNumbers = (width: number, radius: number) =>
  (width / (2 * Math.PI * radius)) * NUMBERS;

export const GEOM = {
  wheelRadius: 0.725,
  wheelThickness: 0.08,
  wheelHubRadius: 0.3,
  wheelBoreRadius: 0.13,
  spacerThickness: 0.035,
  /** Radius at which drive pins and fly lugs meet. */
  pinRadius: 0.36,
  pinDiameter: 0.07,
  flyLugWidth: 0.055,
  flyInnerRadius: 0.15,
  flyOuterRadius: 0.44,
  camRadius: 0.7,
  camThickness: 0.1,
  spindleRadius: 0.07,
  postRadius: 0.13,
  /** Lever: pivot (on the bolt) sits left of the wheelpack. */
  leverPivotX: -1.3,
  leverThickness: 0.06,
  boltLength: 1.0,
  boltHeight: 0.42,
  boltThickness: 0.35,
} as const;

/**
 * Fly error: pickup slack beyond one full revolution, per wheel (numbers).
 * 0 = perfect flys, so every wheel lands on the same number turning left or
 * right. Above 0, each wheel trails its driver by half of this, and it adds up
 * from wheel 3 to wheel 1 (0.6 puts wheel 1 out by 1.8 between directions).
 */
const PICKUP_MARGIN = 0;

/** Combined half-width of driving pin + fly lug, in numbers. */
const CONTACT_HALF =
  (inchesToNumbers(GEOM.pinDiameter, GEOM.pinRadius) +
    inchesToNumbers(GEOM.flyLugWidth, GEOM.pinRadius)) /
  2;

export const MECH = {
  /** Pin/fly contact half-sum; a pin and fly can never be closer than this. */
  contactHalf: CONTACT_HALF,
  /**
   * How far a fly can swing either side of centre on its wheel.
   * Pickup slack per wheel = 100 - 2*contactHalf + 2*flyTravel. The swing
   * cancels the width of the pin and lug, so this is exactly one revolution
   * (plus PICKUP_MARGIN).
   */
  flyTravel: CONTACT_HALF + PICKUP_MARGIN / 2,
  /** Local offset of the driving pin on the cam and on every wheel. */
  pinOffset: 0,
  /** Local offset of the fly centre on every wheel. */
  flyOffset: 0,

  /** Wheel gate (trapezoid notch) in numbers / inches. */
  gateHalfWidth: 2.5,
  gateFlatHalf: 0.6,
  gateDepth: 0.07,

  /** Drive cam gate (where the lever nose drops in). */
  camGateHalfWidth: 6,
  camGateFlatHalf: 1.5,
  camGateDepth: 0.06,

  /** World position of the fence (top of the wheels). */
  fenceWorld: 0,
  /** World position of the lever nose on the cam rim (slightly right of top). */
  noseWorld: -4.5,
  /** Cam-local offset of the cam gate. Chosen so the gate is under the nose at dial 0. */
  camGateOffset: -4.5,

  /** Gap between the fence and the highest wheel when the nose is on the cam rim. */
  fenceClearance: 0.015,

  /** How many numbers of cam travel pull the bolt fully back. */
  boltTravelNumbers: 12,

  /** Sub-step size used by the simulation (numbers). */
  subStep: 0.2,
} as const;

/** Lever nose distance from the pivot vs fence distance from the pivot. */
export const LEVER = (() => {
  const noseX = GEOM.camRadius * Math.sin(-MECH.noseWorld * RAD_PER_NUMBER);
  const fenceX = GEOM.wheelRadius * Math.sin(-MECH.fenceWorld * RAD_PER_NUMBER);
  const noseArm = noseX - GEOM.leverPivotX;
  const fenceArm = fenceX - GEOM.leverPivotX;
  return {
    noseX,
    fenceX,
    noseArm,
    fenceArm,
    /** fence drop = nose drop * ratio */
    ratio: fenceArm / noseArm,
  };
})();

/** Cam reading at which the cam gate is centred under the nose. */
export const CAM_GATE_CENTER_READING = MECH.noseWorld - MECH.camGateOffset;

/** Linear bolt travel (inches) corresponding to MECH.boltTravelNumbers. */
export const BOLT_TRAVEL_IN =
  MECH.boltTravelNumbers * RAD_PER_NUMBER * GEOM.camRadius;

/** Default wheel radius tolerances (inches) for wheels [3, 2, 1]. */
export const DEFAULT_TOLERANCES: [number, number, number] = [0.0, 0.003, 0.006];

/** Wrap a value into [0, 100). */
export const mod100 = (x: number) => ((x % NUMBERS) + NUMBERS) % NUMBERS;

/** Wrap a difference into [-50, 50). */
export const wrapDiff = (x: number) => mod100(x + NUMBERS / 2) - NUMBERS / 2;

/** Trapezoid notch depth at offset `o` from its centre. */
export function notchDepth(
  o: number,
  halfWidth: number,
  flatHalf: number,
  depth: number,
): number {
  const a = Math.abs(wrapDiff(o));
  if (a >= halfWidth) return 0;
  if (a <= flatHalf) return depth;
  return (depth * (halfWidth - a)) / (halfWidth - flatHalf);
}
