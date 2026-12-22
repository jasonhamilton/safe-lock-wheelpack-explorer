export type PartId =
  | 'dial'
  | 'dialRing'
  | 'spindle'
  | 'cam'
  | 'drivePin'
  | 'wheel'
  | 'wheelHub'
  | 'fly'
  | 'flyStop'
  | 'wheelPin'
  | 'spacer'
  | 'tensionWasher'
  | 'wheelPost'
  | 'lever'
  | 'fence'
  | 'bolt'
  | 'case';

export type VisibilityKey = 'dial' | 'case' | 'wheel' | 'fly' | 'cam' | 'lever';

export const VISIBILITY_LABELS: Record<VisibilityKey, string> = {
  dial: 'Dial & ring',
  case: 'Lock case',
  wheel: 'Wheels, washers & post',
  fly: 'Flys & fly stops',
  cam: 'Drive cam',
  lever: 'Lever, fence & bolt',
};

export const PART_INFO: Record<PartId, { name: string; text: string }> = {
  dial: {
    name: 'Dial',
    text: 'The numbered knob on the outside of the door. 100 graduations. Turning LEFT (counter-clockwise) raises the number at the index; turning RIGHT lowers it. The dial is fixed to the spindle, so it always turns the drive cam one-for-one.',
  },
  dialRing: {
    name: 'Dial ring & opening index',
    text: 'The fixed ring around the dial. Dial numbers are read against the opening index mark at 12 o\'clock.',
  },
  spindle: {
    name: 'Spindle',
    text: 'Runs from the dial through the door and the hollow wheel post to the drive cam, which is keyed and screwed onto its end.',
  },
  cam: {
    name: 'Drive cam',
    text: 'The only part fixed to the spindle. It turns with the dial, starts the wheel pickups with its drive pin, and has a gate cut in its rim. When the fence drops into the wheel gates, the lever nose falls into this gate. Turning right then pulls the lever and bolt back.',
  },
  drivePin: {
    name: 'Drive pin',
    text: 'Sticks out of the cam toward wheel 3. On every turn it meets the fly of wheel 3. Pushing the fly to its stop starts wheel 3 turning.',
  },
  wheel: {
    name: 'Wheel (gated ring)',
    text: 'Each wheel holds one number. Its rim has a gate (notch). When every gate lines up under the fence, the lock can open. Wheel 1 sits next to the door and is set by the first number. Wheel 3 sits next to the cam and is set by the last number. The rim is a ring that a change key can unlock from the hub to move the gate (a new combination).',
  },
  wheelHub: {
    name: 'Wheel hub (change-key hub)',
    text: 'The inner part of the wheel, carrying the fly and the drive pin. On a real 6730 the change key goes in the hole to free the gated ring, so the gate can be set to a new position.',
  },
  fly: {
    name: 'Fly',
    text: 'A lug that swings freely through a small arc on the wheel hub, between two stops. The driving pin first pushes the fly across its travel. Only when the fly reaches a stop does the wheel start to turn. That swing makes up for the width of the pin and the lug, so each pickup takes exactly one full turn. Without it, a wheel would land on a different number turning left than turning right.',
  },
  flyStop: {
    name: 'Fly stops',
    text: 'Two tabs on the wheel that limit how far the fly can swing. When the fly is pushed against a stop, the wheel turns.',
  },
  wheelPin: {
    name: 'Wheel drive pin',
    text: 'Once a wheel is turning, this pin on its front face catches the fly of the next wheel, one step nearer the door. This is why you turn 4 times for the first number: the cam picks up wheel 3, then wheel 3 picks up wheel 2, then wheel 2 picks up wheel 1.',
  },
  spacer: {
    name: 'Spacer washer',
    text: 'Fixed washers on the wheel post that sit between the wheels. They keep one wheel from dragging the next by friction.',
  },
  tensionWasher: {
    name: 'Spring tension washer',
    text: 'A wavy spring washer that presses the wheelpack together. The friction holds each wheel exactly where it was left until a pin picks it up.',
  },
  wheelPost: {
    name: 'Wheel post',
    text: 'The hollow post the wheels turn on. The spindle runs through its middle.',
  },
  lever: {
    name: 'Lever',
    text: 'Pivots on the bolt. Its nose rests on the cam rim, and its fence rests over the wheels. It can only drop when all three gates are under the fence. Then the nose falls into the cam gate and the cam can drag the lever, and the bolt, back.',
  },
  fence: {
    name: 'Fence',
    text: 'The bar on the lever that lies across the rims of all three wheels. It holds the lever up until all three gates line up beneath it.',
  },
  bolt: {
    name: 'Bolt',
    text: 'Locks the door\'s boltwork. It retracts only when the lever nose is caught in the cam gate and the dial is turned right to its stop.',
  },
  case: {
    name: 'Lock case',
    text: 'The housing. Shown translucent here.',
  },
};
