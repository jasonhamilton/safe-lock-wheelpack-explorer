import { el } from '../render2d/svg';

/**
 * Draggable 2D dial. Numbers increase clockwise around the face, so turning
 * the dial LEFT (counter-clockwise) raises the number under the index.
 */
export class DialWidget {
  readonly svg: SVGSVGElement;
  private face: SVGGElement;
  private marker: SVGGElement;
  private dragging = false;
  private lastAngle = 0;

  constructor(host: HTMLElement, private onTurn: (delta: number) => void) {
    this.svg = el('svg', { viewBox: '-120 -128 240 248', class: 'dial-widget', tabindex: 0 });
    host.appendChild(this.svg);
    this.addGradient('dial-ring-fill', 'linearGradient', { x1: 0, y1: 0, x2: 0.6, y2: 1 }, ['#aab5b3', '#4c5856', '#7d8a87']);
    this.addGradient('dial-disc-fill', 'radialGradient', { cx: 0.4, cy: 0.3, r: 0.8 }, ['#2b3231', '#0b0f0e']);
    this.addGradient('dial-knob-fill', 'linearGradient', { x1: 0, y1: 0, x2: 0.7, y2: 1 }, ['#4d5856', '#1a201f']);
    el('circle', { r: 112, class: 'dial-ring', fill: 'url(#dial-ring-fill)' }, this.svg);
    // The disc and knob shading stay put while the face turns, like light on a real dial.
    el('circle', { r: 101, class: 'dial-disc', fill: 'url(#dial-disc-fill)' }, this.svg);
    this.face = el('g', { class: 'dial-face' }, this.svg);
    for (let n = 0; n < 100; n++) {
      const a = (n / 100) * Math.PI * 2;
      const len = n % 10 === 0 ? 14 : n % 5 === 0 ? 10 : 6;
      const r1 = 97;
      const r0 = r1 - len;
      el(
        'line',
        {
          x1: r0 * Math.sin(a),
          y1: -r0 * Math.cos(a),
          x2: r1 * Math.sin(a),
          y2: -r1 * Math.cos(a),
          class: n % 5 === 0 ? 'tick major' : 'tick',
        },
        this.face,
      );
      if (n % 10 === 0) {
        const rt = 72;
        const t = el(
          'text',
          {
            x: rt * Math.sin(a),
            y: -rt * Math.cos(a) + 5,
            class: 'dial-num',
            transform: `rotate(${n * 3.6} ${rt * Math.sin(a)} ${-rt * Math.cos(a)})`,
          },
          this.face,
        );
        t.textContent = String(n);
      }
    }
    el('path', { d: knurledPath(43, 1.6, 40), class: 'dial-knob', fill: 'url(#dial-knob-fill)' }, this.face);
    el('circle', { r: 33, class: 'dial-cap', fill: 'url(#dial-knob-fill)' }, this.svg);
    this.marker = el('g', {}, this.svg);
    el('rect', { x: -1.5, y: -30, width: 3, height: 13, rx: 1.5, class: 'dial-grip' }, this.marker);
    // Opening index (fixed) at 12 o'clock and the change index 1/8 turn left of it.
    el('path', { d: 'M0,-104 L-6,-118 L6,-118 Z', class: 'dial-index' }, this.svg);
    const ci = (-45 * Math.PI) / 180;
    el(
      'path',
      {
        d: 'M0,-106 L-4,-116 L4,-116 Z',
        class: 'dial-index change',
        transform: `rotate(${(ci * 180) / Math.PI})`,
      },
      this.svg,
    );

    this.svg.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastAngle = this.pointerAngle(e);
      this.svg.setPointerCapture(e.pointerId);
      this.svg.focus();
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const a = this.pointerAngle(e);
      let d = a - this.lastAngle;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      this.lastAngle = a;
      // Clockwise drag (d > 0) is a RIGHT turn: the number goes down.
      if (d) this.onTurn(-d / 3.6);
    });
    const end = () => (this.dragging = false);
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
    this.svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        this.onTurn(e.deltaY > 0 ? -step : step);
      },
      { passive: false },
    );
    this.svg.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.onTurn(step);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.onTurn(-step);
      else return;
      e.preventDefault();
    });
  }

  /** Pointer angle in degrees, clockwise from 12 o'clock. */
  private pointerAngle(e: PointerEvent) {
    const r = this.svg.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + (r.height * 128) / 248;
    return (Math.atan2(e.clientX - cx, -(e.clientY - cy)) * 180) / Math.PI;
  }

  private addGradient(
    id: string,
    kind: 'linearGradient' | 'radialGradient',
    attrs: Record<string, number>,
    colors: string[],
  ) {
    const g = el(kind, { id, ...attrs }, this.svg);
    colors.forEach((c, i) => el('stop', { offset: i / (colors.length - 1), 'stop-color': c }, g));
  }

  setReading(dial: number) {
    const turn = `rotate(${-dial * 3.6})`;
    this.face.setAttribute('transform', turn);
    this.marker.setAttribute('transform', turn);
  }
}

/** Outline of a knob with `n` rounded grip ridges. */
function knurledPath(r: number, depth: number, n: number): string {
  let d = '';
  const steps = n * 8;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const rr = r + depth * Math.cos(a * n);
    d += `${i ? 'L' : 'M'}${(rr * Math.sin(a)).toFixed(2)},${(-rr * Math.cos(a)).toFixed(2)}`;
  }
  return d + 'Z';
}
