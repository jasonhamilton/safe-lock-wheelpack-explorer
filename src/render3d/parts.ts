import * as THREE from 'three';
import { GEOM, MECH, RAD_PER_NUMBER, LEVER, notchDepth } from '../sim/lockModel';

/** Point at local number q, radius r (q measured CCW from 12 o'clock). */
export const polar = (q: number, r: number) =>
  new THREE.Vector2(-r * Math.sin(q * RAD_PER_NUMBER), r * Math.cos(q * RAD_PER_NUMBER));

function profileShape(radiusAt: (q: number) => number, samples = 720): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i <= samples; i++) {
    const q = (i / samples) * 100;
    const p = polar(q, radiusAt(q));
    if (i === 0) shape.moveTo(p.x, p.y);
    else shape.lineTo(p.x, p.y);
  }
  return shape;
}

function circlePath(cx: number, cy: number, r: number, clockwise = true): THREE.Path {
  const p = new THREE.Path();
  p.absarc(cx, cy, r, 0, Math.PI * 2, clockwise);
  return p;
}

function extrude(shape: THREE.Shape, depth: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 48,
  });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  return g;
}

/** Fine concentric lathe marks, so turned faces catch the light like machined metal. */
let turned: THREE.CanvasTexture | null = null;
function turnedTexture(): THREE.CanvasTexture {
  if (turned) return turned;
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, size, size);
  ctx.lineWidth = 2.5;
  for (let r = 2; r < size * 0.71; r += 2) {
    // Deterministic noise: the same marks on every load.
    const n = Math.abs(Math.sin(r * 12.9898) * 43758.5453) % 1;
    const v = Math.round(150 + 105 * n);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  turned = new THREE.CanvasTexture(c);
  // Extruded parts use their x/y in inches as UVs; map +-0.75in onto the texture.
  turned.repeat.set(1 / 1.5, 1 / 1.5);
  turned.offset.set(0.5, 0.5);
  turned.wrapS = turned.wrapT = THREE.RepeatWrapping;
  turned.anisotropy = 8;
  return turned;
}

export const MATERIALS = {
  brass: () =>
    new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.9, roughness: 0.42, roughnessMap: turnedTexture() }),
  brassDark: () =>
    new THREE.MeshStandardMaterial({ color: 0x8a7042, metalness: 0.85, roughness: 0.5, roughnessMap: turnedTexture() }),
  steel: () =>
    new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.9, roughness: 0.28 }),
  darkSteel: () =>
    new THREE.MeshStandardMaterial({ color: 0x5b636d, metalness: 0.85, roughness: 0.38 }),
  fly: () =>
    new THREE.MeshStandardMaterial({ color: 0xee5a43, metalness: 0.35, roughness: 0.4 }),
  pin: () =>
    new THREE.MeshStandardMaterial({ color: 0x4db2ea, metalness: 0.4, roughness: 0.35 }),
  lever: () =>
    new THREE.MeshStandardMaterial({ color: 0x8f9aa6, metalness: 0.85, roughness: 0.3 }),
  fence: () =>
    new THREE.MeshStandardMaterial({ color: 0x58dba6, metalness: 0.3, roughness: 0.35 }),
  case: () =>
    new THREE.MeshStandardMaterial({
      color: 0x7d8794,
      metalness: 0.6,
      roughness: 0.5,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
};

/** Wheel tints so the three wheels are easy to tell apart. Keep in step with --wheel-1..3 in ui/styles.css. */
export const WHEEL_TINTS: Record<1 | 2 | 3, number> = {
  1: 0xe6c86e,
  2: 0xd08f45,
  3: 0xa8693d,
};

/** Outer gated ring of a wheel. `gate` is the local offset. */
export function wheelRingGeometry(gate: number, tol: number): THREE.ExtrudeGeometry {
  const R = GEOM.wheelRadius + tol;
  const shape = profileShape(
    (q) => R - notchDepth(q - gate, MECH.gateHalfWidth, MECH.gateFlatHalf, MECH.gateDepth),
  );
  shape.holes.push(circlePath(0, 0, GEOM.wheelHubRadius + 0.2));
  return extrude(shape, GEOM.wheelThickness);
}

/** Inner hub of a wheel, with the bore and the change-key hole. */
export function wheelHubGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, GEOM.wheelHubRadius + 0.195, 0, Math.PI * 2, false);
  shape.holes.push(circlePath(0, 0, GEOM.wheelBoreRadius));
  const key = polar(50, GEOM.wheelHubRadius + 0.1);
  shape.holes.push(circlePath(key.x, key.y, 0.032));
  return extrude(shape, GEOM.wheelThickness * 0.92, 0.002);
}

/** Fly: a ring riding the hub with a lug that the driving pin catches. */
export function flyGeometry(): THREE.ExtrudeGeometry {
  const w = GEOM.flyLugWidth / 2;
  const rIn = GEOM.flyInnerRadius;
  const rOut = GEOM.flyOuterRadius;
  const ring = 0.065;
  const shape = new THREE.Shape();
  // Ring with a lug at 12 o'clock.
  const a0 = Math.asin(w / (rIn + ring));
  shape.moveTo(-w, rOut);
  shape.lineTo(w, rOut);
  shape.lineTo(w, (rIn + ring) * Math.cos(a0));
  shape.absarc(0, 0, rIn + ring, Math.PI / 2 - a0, Math.PI / 2 + a0 - Math.PI * 2, true);
  shape.lineTo(-w, rOut);
  shape.holes.push(circlePath(0, 0, rIn));
  return extrude(shape, 0.03, 0.003);
}

/** The small stops on a wheel that limit the fly's swing. */
export function flyStopGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(0.04, 0.05, 0.03);
}

export function pinGeometry(length = 0.09): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(GEOM.pinDiameter / 2, GEOM.pinDiameter / 2, length, 20);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, length / 2);
  return g;
}

export function camGeometry(): THREE.ExtrudeGeometry {
  const shape = profileShape((q) =>
    GEOM.camRadius -
    notchDepth(q - MECH.camGateOffset, MECH.camGateHalfWidth, MECH.camGateFlatHalf, MECH.camGateDepth),
  );
  shape.holes.push(circlePath(0, 0, GEOM.spindleRadius));
  // Lightening holes, as on the real cam.
  for (const q of [25, 50, 75]) {
    const c = polar(q, 0.42);
    shape.holes.push(circlePath(c.x, c.y, 0.1));
  }
  return extrude(shape, GEOM.camThickness);
}

export function washerGeometry(rIn: number, rOut: number, t: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  shape.holes.push(circlePath(0, 0, rIn));
  return extrude(shape, t, 0.002);
}

/** Wavy spring (tension) washer. */
export function waveWasherGeometry(rIn: number, rOut: number, amp: number): THREE.BufferGeometry {
  const seg = 160;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    const z = amp * Math.sin(3 * t);
    pos.push(rIn * Math.cos(t), rIn * Math.sin(t), z, rOut * Math.cos(t), rOut * Math.sin(t), z);
    if (i < seg) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Lever geometry in pivot-local coordinates (the pivot is the origin).
 * Returns the lever plate (with nose) and the fence bar.
 */
export function leverGeometries() {
  const pivotY = leverPivotY();
  const toLocal = (x: number, y: number) => new THREE.Vector2(x - GEOM.leverPivotX, y - pivotY);
  const fenceBottom = fenceRestBottom();
  const barBottom = fenceBottom + 0.018;
  const barTop = barBottom + 0.16;
  const noseTipY = Math.sqrt(GEOM.camRadius ** 2 - LEVER.noseX ** 2);
  const nx = LEVER.noseX;

  const s = new THREE.Shape();
  const pts = [
    toLocal(GEOM.leverPivotX - 0.12, barBottom),
    toLocal(nx - 0.07, barBottom),
    toLocal(nx - 0.03, noseTipY),
    toLocal(nx + 0.03, noseTipY),
    toLocal(nx + 0.08, barBottom),
    toLocal(nx + 0.16, barBottom),
    toLocal(nx + 0.16, barTop),
    toLocal(GEOM.leverPivotX - 0.12, barTop),
  ];
  s.setFromPoints(pts);
  s.holes.push(circlePath(0, 0, 0.035));
  const plate = extrude(s, GEOM.leverThickness, 0.003);

  // Fence: a bar reaching forward over all three wheels.
  const fenceLen = 0.6;
  const fence = new THREE.BoxGeometry(0.06, barBottom - fenceBottom + 0.01, fenceLen);
  const fc = toLocal(LEVER.fenceX, (barBottom + fenceBottom) / 2 + 0.005);
  fence.translate(fc.x, fc.y, fenceLen / 2 + 0.02);
  return { plate, fence };
}

export const fenceRestBottom = () => GEOM.wheelRadius + 0.006 + MECH.fenceClearance;
export const leverPivotY = () => fenceRestBottom() + 0.018 + 0.08;

export function boltGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(GEOM.boltLength, GEOM.boltHeight, GEOM.boltThickness);
  return g;
}

/** Dial face texture: numbers increase clockwise; 100 graduations. */
export function dialTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size / 2;
  const grd = ctx.createRadialGradient(mid, mid, 50, mid, mid, mid);
  grd.addColorStop(0, '#2a2d33');
  grd.addColorStop(1, '#16181c');
  ctx.fillStyle = grd;
  ctx.beginPath();
  ctx.arc(mid, mid, mid, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e8e8e8';
  ctx.fillStyle = '#f2f2f2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 54px system-ui, sans-serif';
  for (let n = 0; n < 100; n++) {
    const a = (n / 100) * Math.PI * 2; // clockwise from top
    const long = n % 10 === 0 ? 70 : n % 5 === 0 ? 48 : 30;
    const r1 = mid - 12;
    const r0 = r1 - long;
    ctx.lineWidth = n % 5 === 0 ? 6 : 3;
    ctx.beginPath();
    ctx.moveTo(mid + r0 * Math.sin(a), mid - r0 * Math.cos(a));
    ctx.lineTo(mid + r1 * Math.sin(a), mid - r1 * Math.cos(a));
    ctx.stroke();
    if (n % 10 === 0) {
      const rt = mid - 130;
      ctx.save();
      ctx.translate(mid + rt * Math.sin(a), mid - rt * Math.cos(a));
      ctx.rotate(a);
      ctx.fillText(String(n), 0, 0);
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
