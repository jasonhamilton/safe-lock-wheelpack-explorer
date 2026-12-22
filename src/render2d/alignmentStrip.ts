import { MECH, wrapDiff } from '../sim/lockModel';
import { LockState, camGateWorld, gateWorld } from '../sim/simulation';
import { el, setAttrs } from './svg';

/**
 * Each wheel "unrolled" into a bar centred on the fence. A gate drifts along
 * its bar as the wheel turns. When all three gates sit on the centre line,
 * the fence can drop. The small gauge on the right shows where each fly sits
 * between its stops.
 */
const SPAN = 50; // numbers shown either side of the fence

/** Horizontal layout, in viewBox units. */
interface Layout {
  width: number;
  height: number;
  rowH: number;
  barY: number;
  barH: number;
  /** Text baseline that centres on the bar. */
  textY: number;
  left: number;
  barW: number;
  /** Right edge and baseline of the offset figure. */
  offX: number;
  offY: number;
  gaugeX: number;
  gaugeW: number;
  gaugeY: number;
  names: string[];
  fenceHead: string;
  flyHead: boolean;
}
const WIDE: Layout = {
  width: 576, height: 162, rowH: 34, barY: 4, barH: 16, textY: 16, left: 64, barW: 400, offX: 502, offY: 16, gaugeX: 514, gaugeW: 54, gaugeY: 12,
  names: ['Wheel 1', 'Wheel 2', 'Wheel 3', 'Cam'], fenceHead: 'fence / nose', flyHead: true,
};
/** For half-width panels: short names, and the fly gauge tucked under the offset figure. */
const COMPACT: Layout = {
  width: 184, height: 100, rowH: 22, barY: 3, barH: 12, textY: 13, left: 27, barW: 116, offX: 180, offY: 9, gaugeX: 152, gaugeW: 26, gaugeY: 15,
  names: ['W1', 'W2', 'W3', 'Cam'], fenceHead: 'fence', flyHead: false,
};

interface Row {
  bar: SVGRectElement;
  gate: SVGRectElement;
  offText: SVGTextElement;
  flyDot?: SVGCircleElement;
}

export class AlignmentStrip {
  readonly svg: SVGSVGElement;
  private rows: Row[] = [];
  private layout = WIDE;

  constructor(host: HTMLElement) {
    this.svg = el('svg', { class: 'strip' });
    host.appendChild(this.svg);
    this.build();
  }

  setCompact(compact: boolean) {
    const next = compact ? COMPACT : WIDE;
    if (next === this.layout) return;
    this.layout = next;
    this.build();
  }

  /** Screen x for a world offset from the fence (CCW = left on screen at 12 o'clock). */
  private xFor(off: number) {
    const { left, barW } = this.layout;
    return left + barW / 2 - (off / SPAN) * (barW / 2);
  }

  private build() {
    const L = this.layout;
    this.svg.replaceChildren();
    this.rows = [];
    setAttrs(this.svg, { viewBox: `0 0 ${L.width} ${L.height}` });

    L.names.forEach((name, i) => {
      const y = 18 + i * L.rowH;
      const g = el('g', { transform: `translate(0,${y})`, class: i < 3 ? `wheel-${i + 1}` : 'cam-row' }, this.svg);
      const label = el('text', { x: L === WIDE ? 6 : 0, y: L.textY, class: 'strip-label' }, g);
      label.textContent = name;
      const bar = el('rect', { x: L.left, y: L.barY, width: L.barW, height: L.barH, rx: 3, class: 'strip-bar' }, g);
      const gate = el('rect', { y: L.barY, height: L.barH, rx: 2, class: i < 3 ? 'strip-gate' : 'strip-gate cam' }, g);
      const offText = el('text', { x: L.offX, y: i < 3 ? L.offY : L.textY, class: 'strip-off' }, g);
      const row: Row = { bar, gate, offText };
      if (i < 3) {
        const half = L === WIDE ? 7 : 3;
        const gauge = el('g', {}, g);
        el('title', {}, gauge).textContent = 'Where the fly sits between its stops';
        const [x0, x1, gy] = [L.gaugeX, L.gaugeX + L.gaugeW, L.gaugeY];
        el('line', { x1: x0, x2: x1, y1: gy, y2: gy, class: 'gauge-line' }, gauge);
        for (const x of [x0, x1]) el('line', { x1: x, x2: x, y1: gy - half, y2: gy + half, class: 'gauge-stop' }, gauge);
        row.flyDot = el('circle', { cy: gy, r: L === WIDE ? 5 : 3, class: 'gauge-fly' }, gauge);
      }
      this.rows.push(row);
    });

    const mid = this.xFor(0);
    el('line', { x1: mid, x2: mid, y1: 14, y2: 18 + (L.names.length - 1) * L.rowH + L.barY + L.barH + 4, class: 'fence-line' }, this.svg);
    const head = (x: number, cls: string, text: string) => {
      el('text', { x, y: 11, class: cls }, this.svg).textContent = text;
    };
    head(mid, 'strip-head fence-head', L.fenceHead);
    if (L.flyHead) head(L.gaugeX + L.gaugeW / 2, 'strip-head', 'fly');
    head(L.left + 2, 'strip-dir', '← CCW');
    head(L.left + L.barW - 2, 'strip-dir end', 'CW →');
  }

  update(s: LockState) {
    const wheelsByRow = [s.wheels[2], s.wheels[1], s.wheels[0]]; // W1, W2, W3
    wheelsByRow.forEach((w, i) => {
      const row = this.rows[i];
      const off = wrapDiff(gateWorld(w) - MECH.fenceWorld);
      this.placeGate(row, off, MECH.gateHalfWidth);
      row.gate.classList.toggle('aligned', Math.abs(off) <= 1.5);
      row.bar.classList.toggle('moving', w.moving);
      row.offText.textContent = `${off >= 0 ? '+' : ''}${off.toFixed(1)}`;
      const f = (w.fly + MECH.flyTravel) / (2 * MECH.flyTravel);
      setAttrs(row.flyDot!, { cx: this.layout.gaugeX + this.layout.gaugeW * (1 - f) });
      row.flyDot!.classList.toggle('active', w.flyMoving);
    });
    const cam = this.rows[3];
    const off = wrapDiff(camGateWorld(s) - MECH.noseWorld);
    this.placeGate(cam, off, MECH.camGateHalfWidth);
    cam.offText.textContent = `${off >= 0 ? '+' : ''}${off.toFixed(1)}`;
  }

  private placeGate(row: Row, off: number, half: number) {
    row.gate.style.display = Math.abs(off) < SPAN + half ? '' : 'none';
    const x0 = Math.max(this.layout.left, this.xFor(off + half));
    const x1 = Math.min(this.layout.left + this.layout.barW, this.xFor(off - half));
    setAttrs(row.gate, { x: x0, width: Math.max(0, x1 - x0) });
  }
}
