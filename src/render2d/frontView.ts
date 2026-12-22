import { LEVER, MECH, RAD_PER_NUMBER, notchDepth } from '../sim/lockModel';
import {
  LockState,
  camGateWorld,
  fenceDrop,
  flyWorld,
  gateWorld,
  noseDrop,
  pinWorld,
} from '../sim/simulation';
import { el, setAttrs } from './svg';

/**
 * Front "X-ray": the wheels drawn as nested rings so each one's gate, fly and
 * driving pin stay visible at once. The cam is the centre disc. World angles
 * are true; radii are schematic and depths are exaggerated.
 */
const RINGS = {
  cam: { r: 56 },
  3: { rIn: 68, rOut: 92 },
  2: { rIn: 104, rOut: 128 },
  1: { rIn: 140, rOut: 164 },
} as const;
const DEPTH_SCALE = 260; // px per inch of gate depth

const pt = (p: number, r: number) => {
  const a = p * RAD_PER_NUMBER;
  return [-r * Math.sin(a), -r * Math.cos(a)] as const;
};

function ringPath(rOuter: (p: number) => number, rIn: number, samples = 240): string {
  let d = '';
  for (let i = 0; i <= samples; i++) {
    const p = (i / samples) * 100;
    const [x, y] = pt(p, rOuter(p));
    d += `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`;
  }
  d += 'Z';
  // inner circle, reversed so it renders as a hole with evenodd
  d += `M${rIn},0A${rIn},${rIn} 0 1,0 ${-rIn},0A${rIn},${rIn} 0 1,0 ${rIn},0Z`;
  return d;
}

export class FrontView {
  readonly svg: SVGSVGElement;
  private ring: Record<1 | 2 | 3, SVGPathElement>;
  private flys: Record<1 | 2 | 3, SVGRectElement>;
  private pins: SVGCircleElement[] = [];
  private cam: SVGPathElement;
  private nose: SVGPathElement;
  private fence: SVGRectElement;

  constructor(host: HTMLElement) {
    this.svg = el('svg', { viewBox: '-172 -214 344 386', class: 'front-view' });
    host.appendChild(this.svg);
    el('line', { x1: 0, y1: -205, x2: 0, y2: 175, class: 'fence-line' }, this.svg);

    this.ring = {} as never;
    this.flys = {} as never;
    for (const label of [1, 2, 3] as const) {
      this.ring[label] = el('path', { 'fill-rule': 'evenodd', class: `ring wheel-${label}` }, this.svg);
    }
    this.cam = el('path', { 'fill-rule': 'evenodd', class: 'cam' }, this.svg);
    for (const label of [1, 2, 3] as const) {
      this.flys[label] = el('rect', { width: 9, height: 12, x: -4.5, y: 0, rx: 2, class: 'fly' }, this.svg);
    }
    for (let i = 0; i < 4; i++) this.pins.push(el('circle', { r: 4.5, class: 'pin' }, this.svg));
    this.fence = el('rect', { x: -6, width: 12, height: 30, rx: 2, class: 'fence' }, this.svg);
    this.nose = el('path', { class: 'nose' }, this.svg);

    for (const label of [1, 2, 3] as const) {
      const [lx, ly] = pt(62, (RINGS[label].rIn + RINGS[label].rOut) / 2);
      const t = el('text', { x: lx, y: ly + 4, class: 'ring-label' }, this.svg);
      t.textContent = `W${label}`;
    }
    const t = el('text', { x: 0, y: 30, class: 'ring-label' }, this.svg);
    t.textContent = 'CAM';
    const ft = el('text', { x: 10, y: -200, class: 'small-label' }, this.svg);
    ft.textContent = 'fence';
  }

  update(s: LockState) {
    for (const w of s.wheels) {
      const R = RINGS[w.label];
      const g = gateWorld(w);
      const tol = w.tol * DEPTH_SCALE;
      this.ring[w.label].setAttribute(
        'd',
        ringPath(
          (p) =>
            R.rOut +
            tol -
            notchDepth(p - g, MECH.gateHalfWidth, MECH.gateFlatHalf, MECH.gateDepth) * DEPTH_SCALE,
          R.rIn,
        ),
      );
      this.ring[w.label].classList.toggle('moving', w.moving);

      // Fly on the inner edge of its ring.
      const fp = flyWorld(w);
      const [fx, fy] = pt(fp, R.rIn);
      setAttrs(this.flys[w.label], {
        transform: `translate(${fx},${fy}) rotate(${-fp * 3.6})`,
        y: 0,
      });
      this.flys[w.label].classList.toggle('active', w.flyMoving);
    }

    // Driving pins sit on the outer edge of the driver's ring.
    const drivers: [number, number][] = [
      [pinWorld(s.dial), RINGS.cam.r],
      [pinWorld(s.wheels[0].angle), RINGS[3].rOut - 6],
      [pinWorld(s.wheels[1].angle), RINGS[2].rOut - 6],
      [pinWorld(s.wheels[2].angle), RINGS[1].rOut - 6],
    ];
    drivers.forEach(([p, r], i) => {
      const [x, y] = pt(p, r - 4);
      setAttrs(this.pins[i], { cx: x, cy: y });
    });

    const cg = camGateWorld(s);
    this.cam.setAttribute(
      'd',
      ringPath(
        (p) =>
          RINGS.cam.r -
          notchDepth(p - cg, MECH.camGateHalfWidth, MECH.camGateFlatHalf, MECH.camGateDepth) * DEPTH_SCALE * 0.6,
        6,
      ),
    );

    const fd = fenceDrop(s) * DEPTH_SCALE;
    const fenceTop = -(RINGS[1].rOut + 0.006 * DEPTH_SCALE + MECH.fenceClearance * DEPTH_SCALE) - 30;
    setAttrs(this.fence, { y: fenceTop + fd });
    this.fence.classList.toggle('dropped', fenceDrop(s) > LEVER.ratio * MECH.camGateDepth - 1e-6);

    // Nose: a wedge on the cam rim at its fixed world angle.
    const nd = noseDrop(s) * DEPTH_SCALE * 0.6;
    const np = MECH.noseWorld - (s.engageAt === null ? 0 : s.bolt); // the nose rides with the cam gate while pulling
    const [tx, ty] = pt(np, RINGS.cam.r - nd);
    const [lx, ly] = pt(np + 3, RINGS.cam.r + 9 - nd);
    const [rx, ry] = pt(np - 3, RINGS.cam.r + 9 - nd);
    this.nose.setAttribute('d', `M${tx},${ty}L${lx},${ly}L${rx},${ry}Z`);
  }
}
