import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { BOLT_TRAVEL_IN, GEOM, LEVER, MECH, RAD_PER_NUMBER } from '../sim/lockModel';
import { LockState, noseDrop } from '../sim/simulation';
import {
  MATERIALS,
  WHEEL_TINTS,
  boltGeometry,
  camGeometry,
  dialTexture,
  flyGeometry,
  flyStopGeometry,
  leverGeometries,
  leverPivotY,
  pinGeometry,
  polar,
  washerGeometry,
  waveWasherGeometry,
  wheelHubGeometry,
  wheelRingGeometry,
} from './parts';
import { PART_INFO, PartId, VisibilityKey } from './partInfo';

/** Z positions (inches). The dial side is +z, toward the viewer. */
const Z = {
  cam: 0,
  wheel: { 3: 0.16, 2: 0.31, 1: 0.46 } as Record<1 | 2 | 3, number>,
  tension: 0.545,
  caseFront: 0.6,
  dial: 1.78,
};

/** Extra z per unit of "explode" for each part. */
const EXPLODE = {
  cam: -0.45,
  wheel: { 3: 0.0, 2: 0.45, 1: 0.9 } as Record<1 | 2 | 3, number>,
  tension: 1.2,
  caseFront: 1.45,
  dial: 1.9,
  leverY: 0.55,
};

const FOV = 35;
/** Below this width/height ratio the field of view widens, so narrow windows don't crop the lock. */
const FULL_ASPECT = 2;

/** Above and to the right on the dial side, looking at the wheelpack. */
const DEFAULT_CAMERA = {
  position: new THREE.Vector3(2.0, 2.2, 3.85),
  target: new THREE.Vector3(-0.35, 0.24, 0.4),
};

interface WheelParts {
  group: THREE.Group;
  ring: THREE.Mesh;
  hub: THREE.Mesh;
  fly: THREE.Mesh;
  pin: THREE.Mesh;
  stops: THREE.Mesh[];
  gateKey: string;
}

export interface ViewOptions {
  explode: number;
  xray: boolean;
  labels: boolean;
  visible: Record<VisibilityKey, boolean>;
}

export class LockScene {
  readonly renderer: THREE.WebGLRenderer;
  private labelRenderer: CSS2DRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private wheels = {} as Record<1 | 2 | 3, WheelParts>;
  private cam!: THREE.Group;
  private dial!: THREE.Group;
  private spindle!: THREE.Mesh;
  private post!: THREE.Mesh;
  private spacers: THREE.Mesh[] = [];
  private tension!: THREE.Mesh;
  private leverPivot!: THREE.Group;
  private lever!: THREE.Group;
  private bolt!: THREE.Mesh;
  private caseGroup!: THREE.Group;
  private callouts: { objects: THREE.Object3D[]; part: VisibilityKey }[] = [];
  /** Callout holders for the turning parts. They follow each part's depth but don't spin with it. */
  private calloutAnchors = {} as Record<'cam' | 1 | 2 | 3, THREE.Group>;
  private pickables: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private hovered: THREE.Mesh | null = null;
  private selected: THREE.Object3D | null = null;
  onSelect: (id: PartId | null) => void = () => {};

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'label-layer';
    host.appendChild(this.labelRenderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // No scene background: the panel's CSS gradient shows through.

    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 100);
    this.camera.position.copy(DEFAULT_CAMERA.position);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAMERA.target);
    this.controls.enableDamping = true;

    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    key.position.set(1.5, 5, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 4;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.01;
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
    const rim = new THREE.DirectionalLight(0xa9d8ff, 1.2);
    rim.position.set(-4, 1.5, -3);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xe6efe9, 0x1a2320, 0.4));

    this.build();
    this.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.userData.partId !== 'case') o.castShadow = o.receiveShadow = true;
    });
    this.bindPointer();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  private tag(obj: THREE.Object3D, id: PartId) {
    obj.traverse((o) => {
      o.userData.partId = id;
      if ((o as THREE.Mesh).isMesh) this.pickables.push(o);
    });
  }

  /** A label set clear of its part, joined to it by a leader line. */
  private addCallout(
    parent: THREE.Object3D,
    part: VisibilityKey,
    text: string,
    from: [number, number, number],
    to: [number, number, number],
    wheel?: 1 | 2 | 3,
  ) {
    const el = document.createElement('div');
    el.className = wheel ? `part-label wheel-${wheel}` : 'part-label';
    el.textContent = text;
    const label = new CSS2DObject(el);
    label.position.set(...to);
    // Attach the end of the line to the label's near edge.
    if (to[0] > from[0]) label.center.set(0, 0.5);
    else if (to[0] < from[0]) label.center.set(1, 0.5);
    else label.center.set(0.5, 1);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...from), new THREE.Vector3(...to)]),
      new THREE.LineBasicMaterial({ color: 0xf1ebdc, transparent: true, opacity: 0.6 }),
    );
    parent.add(line, label);
    this.callouts.push({ objects: [line, label], part });
  }

  private calloutAnchor(id: 'cam' | 1 | 2 | 3) {
    const g = new THREE.Group();
    this.calloutAnchors[id] = g;
    this.scene.add(g);
    return g;
  }

  private build() {
    // Cam + drive pin
    this.cam = new THREE.Group();
    const camMesh = new THREE.Mesh(camGeometry(), MATERIALS.steel());
    const camPin = new THREE.Mesh(pinGeometry(0.075), MATERIALS.pin());
    const pp = polar(MECH.pinOffset, GEOM.pinRadius);
    camPin.position.set(pp.x, pp.y, GEOM.camThickness / 2);
    this.cam.add(camMesh, camPin);
    this.tag(camMesh, 'cam');
    this.tag(camPin, 'drivePin');
    this.addCallout(this.calloutAnchor('cam'), 'cam', 'Drive cam', [0.69, 0.14, 0], [1.2, 0.34, 0]);
    this.scene.add(this.cam);

    // Wheels
    for (const label of [3, 2, 1] as const) {
      const group = new THREE.Group();
      const ringMat = MATERIALS.brass();
      ringMat.color.setHex(WHEEL_TINTS[label]);
      const ring = new THREE.Mesh(wheelRingGeometry(0, 0), ringMat);
      const hub = new THREE.Mesh(wheelHubGeometry(), MATERIALS.brassDark());
      const fly = new THREE.Mesh(flyGeometry(), MATERIALS.fly());
      fly.position.z = -GEOM.wheelThickness / 2 - 0.02;
      const pin = new THREE.Mesh(pinGeometry(0.065), MATERIALS.pin());
      const p = polar(MECH.pinOffset, GEOM.pinRadius);
      pin.position.set(p.x, p.y, GEOM.wheelThickness / 2);
      const stops: THREE.Mesh[] = [];
      const lugHalf = ((GEOM.flyLugWidth / 2 + 0.02) / (2 * Math.PI * 0.3)) * 100;
      for (const sgn of [-1, 1]) {
        const stop = new THREE.Mesh(flyStopGeometry(), MATERIALS.darkSteel());
        const q = MECH.flyOffset + sgn * (MECH.flyTravel + lugHalf);
        const sp = polar(q, 0.3);
        stop.position.set(sp.x, sp.y, -GEOM.wheelThickness / 2 - 0.015);
        stop.rotation.z = q * RAD_PER_NUMBER;
        stops.push(stop);
        group.add(stop);
      }
      group.add(ring, hub, fly, pin);
      this.tag(ring, 'wheel');
      this.tag(hub, 'wheelHub');
      this.tag(fly, 'fly');
      this.tag(pin, 'wheelPin');
      stops.forEach((s) => this.tag(s, 'flyStop'));
      // Fan the callouts down the right side: wheel 3 (back) highest, wheel 1 (front) lowest.
      const a = { 3: -0.05, 2: -0.3, 1: -0.6 }[label];
      const r = GEOM.wheelRadius;
      this.addCallout(
        this.calloutAnchor(label),
        'wheel',
        `Wheel ${label}`,
        [r * Math.cos(a), r * Math.sin(a), 0],
        [1.2, { 3: 0.08, 2: -0.2, 1: -0.5 }[label], 0],
        label,
      );
      this.wheels[label] = { group, ring, hub, fly, pin, stops, gateKey: '' };
      this.scene.add(group);
    }

    // Spacer washers (fixed to the post) between wheels
    for (const z of [0.235, 0.385]) {
      const w = new THREE.Mesh(washerGeometry(GEOM.postRadius, 0.15, 0.012), MATERIALS.darkSteel());
      w.position.z = z;
      this.spacers.push(w);
      this.tag(w, 'spacer');
      this.scene.add(w);
    }
    this.tension = new THREE.Mesh(
      waveWasherGeometry(GEOM.postRadius + 0.01, 0.34, 0.012),
      Object.assign(MATERIALS.darkSteel(), { side: THREE.DoubleSide }),
    );
    this.tag(this.tension, 'tensionWasher');
    this.scene.add(this.tension);

    // Spindle + wheel post
    this.spindle = new THREE.Mesh(
      new THREE.CylinderGeometry(GEOM.spindleRadius * 0.9, GEOM.spindleRadius * 0.9, 1, 24),
      MATERIALS.steel(),
    );
    this.spindle.rotation.x = Math.PI / 2;
    this.tag(this.spindle, 'spindle');
    this.scene.add(this.spindle);
    this.post = new THREE.Mesh(
      new THREE.CylinderGeometry(GEOM.postRadius - 0.003, GEOM.postRadius - 0.003, 0.5, 32, 1, true),
      Object.assign(MATERIALS.darkSteel(), { side: THREE.DoubleSide }),
    );
    this.post.rotation.x = Math.PI / 2;
    this.tag(this.post, 'wheelPost');
    this.scene.add(this.post);

    // Lever (pivots on the bolt), fence and nose
    const { plate, fence } = leverGeometries();
    this.leverPivot = new THREE.Group();
    this.lever = new THREE.Group();
    const plateMesh = new THREE.Mesh(plate, MATERIALS.lever());
    const fenceMesh = new THREE.Mesh(fence, MATERIALS.fence());
    this.lever.add(plateMesh, fenceMesh);
    this.tag(plateMesh, 'lever');
    this.tag(fenceMesh, 'fence');
    const fx = LEVER.fenceX - GEOM.leverPivotX;
    this.addCallout(this.lever, 'lever', 'Lever', [0.7, 0.08, 0], [0.7, 0.36, 0]);
    this.addCallout(this.lever, 'lever', 'Fence', [fx, -0.06, 0.6], [fx - 0.6, -0.06, 0.8]);
    this.leverPivot.add(this.lever);
    this.scene.add(this.leverPivot);

    // Bolt
    this.bolt = new THREE.Mesh(boltGeometry(), MATERIALS.steel());
    this.tag(this.bolt, 'bolt');
    this.addCallout(this.bolt, 'lever', 'Bolt', [-0.2, 0.21, 0], [-0.2, 0.4, 0]);
    this.scene.add(this.bolt);

    // Lock case (translucent)
    this.caseGroup = new THREE.Group();
    const caseMat = MATERIALS.case();
    const box = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, 0.74), caseMat);
    box.position.set(-0.45, 0.07, 0.23);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(box.geometry),
      new THREE.LineBasicMaterial({ color: 0x8894a3, transparent: true, opacity: 0.5 }),
    );
    edges.position.copy(box.position);
    this.caseGroup.add(box, edges);
    this.tag(box, 'case');
    this.scene.add(this.caseGroup);

    // Dial
    this.dial = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.22, 100), MATERIALS.darkSteel());
    body.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(1.25, 100),
      new THREE.MeshStandardMaterial({ map: dialTexture(), metalness: 0.3, roughness: 0.55 }),
    );
    face.position.z = 0.111;
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.35, 48), MATERIALS.darkSteel());
    knob.rotation.x = Math.PI / 2;
    knob.position.z = 0.27;
    this.dial.add(body, face, knob);
    this.tag(body, 'dial');
    this.tag(face, 'dial');
    this.tag(knob, 'dial');
    this.scene.add(this.dial);

    // Fixed dial ring with opening index
    const ringGeo = new THREE.TorusGeometry(1.38, 0.06, 12, 100);
    const dialRing = new THREE.Mesh(ringGeo, MATERIALS.steel());
    const idx = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 3), MATERIALS.fence());
    idx.rotation.z = Math.PI;
    idx.position.set(0, 1.42, 0.05);
    const ringGroup = new THREE.Group();
    ringGroup.add(dialRing, idx);
    this.tag(ringGroup, 'dialRing');
    this.dialRing = ringGroup;
    this.scene.add(ringGroup);
  }

  private dialRing!: THREE.Group;

  /** Rebuild wheel rings when gates or tolerances change. */
  private syncGeometry(s: LockState) {
    for (const w of s.wheels) {
      const parts = this.wheels[w.label];
      const key = `${w.gate.toFixed(4)}:${w.tol}`;
      if (key === parts.gateKey) continue;
      parts.ring.getObjectByName('__outline')?.removeFromParent();
      parts.ring.geometry.dispose();
      parts.ring.geometry = wheelRingGeometry(w.gate, w.tol);
      parts.gateKey = key;
    }
  }

  update(s: LockState, opt: ViewOptions) {
    this.syncGeometry(s);
    const e = opt.explode;
    const k = RAD_PER_NUMBER;

    this.cam.rotation.z = s.dial * k;
    this.cam.position.z = Z.cam + EXPLODE.cam * e;
    this.calloutAnchors.cam.position.z = this.cam.position.z;

    for (const w of s.wheels) {
      const p = this.wheels[w.label];
      p.group.rotation.z = w.angle * k;
      p.group.position.z = Z.wheel[w.label] + EXPLODE.wheel[w.label] * e;
      p.fly.rotation.z = (MECH.flyOffset + w.fly) * k;
      const ringMat = p.ring.material as THREE.MeshStandardMaterial;
      ringMat.emissive.setHex(w.moving ? 0x553300 : 0x000000);
      const flyMat = p.fly.material as THREE.MeshStandardMaterial;
      flyMat.emissive.setHex(w.flyMoving ? 0x662200 : 0x000000);
      setOpacity(p.ring, opt.xray ? 0.45 : 1);
      setOpacity(p.hub, opt.xray ? 0.45 : 1);
      p.ring.castShadow = p.hub.castShadow = !opt.xray;
      this.calloutAnchors[w.label].position.z = p.group.position.z;
    }
    this.spacers[0].position.z = 0.235 + 0.22 * e;
    this.spacers[1].position.z = 0.385 + 0.67 * e;
    this.tension.position.z = Z.tension + EXPLODE.tension * e;

    const front = Z.dial + EXPLODE.dial * e;
    const back = Z.cam + EXPLODE.cam * e - 0.06;
    this.spindle.scale.y = front - back;
    this.spindle.position.z = (front + back) / 2;
    this.spindle.rotation.y = 0;
    this.post.position.z = 0.35 + 0.45 * e;
    this.post.scale.y = 1 + 2 * e;

    // Lever: rotate about its pivot by the nose drop, slide with the bolt.
    const boltIn = (s.bolt / MECH.boltTravelNumbers) * BOLT_TRAVEL_IN;
    const drop = noseDrop(s);
    this.leverPivot.position.set(GEOM.leverPivotX + boltIn, leverPivotY() + EXPLODE.leverY * e, Z.cam);
    this.lever.rotation.z = -drop / LEVER.noseArm;
    this.bolt.position.set(
      GEOM.leverPivotX - GEOM.boltLength / 2 + 0.12 + boltIn,
      leverPivotY() + EXPLODE.leverY * e,
      Z.cam + 0.1,
    );

    this.dial.rotation.z = s.dial * k;
    this.dial.position.z = front;
    this.dialRing.position.z = front;
    this.caseGroup.position.z = 0;

    // Visibility
    const v = opt.visible;
    this.cam.visible = v.cam;
    for (const p of Object.values(this.wheels)) {
      p.ring.visible = v.wheel;
      p.hub.visible = v.wheel;
      p.fly.visible = v.fly;
      p.pin.visible = v.wheel;
      p.stops.forEach((st) => (st.visible = v.fly));
    }
    this.spacers.forEach((sp) => (sp.visible = v.wheel));
    this.tension.visible = v.wheel;
    this.lever.visible = v.lever;
    this.bolt.visible = v.lever;
    this.caseGroup.visible = v.case;
    this.dial.visible = v.dial;
    this.dialRing.visible = v.dial;
    this.spindle.visible = v.dial || v.cam;
    this.post.visible = v.wheel;
    setOpacity(this.caseGroup.children[0] as THREE.Mesh, opt.xray ? 0.06 : 0.22);

    for (const c of this.callouts) for (const o of c.objects) o.visible = opt.labels && v[c.part];
  }

  render() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    const widen = Math.max(1, FULL_ASPECT / this.camera.aspect);
    this.camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * widen));
    this.camera.updateProjectionMatrix();
  }

  private pick(ev: PointerEvent): THREE.Mesh | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((ev.clientX - r.left) / r.width) * 2 - 1,
      -((ev.clientY - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster
      .intersectObjects(this.pickables, false)
      .filter((h) => isShown(h.object) && h.object.userData.partId !== 'case');
    return (hits[0]?.object as THREE.Mesh) ?? null;
  }

  private bindPointer() {
    const el = this.renderer.domElement;
    let down = { x: 0, y: 0 };
    el.addEventListener('pointermove', (ev) => {
      const hit = this.pick(ev);
      if (hit !== this.hovered) {
        if (this.hovered && this.hovered !== this.selected) setHighlight(this.hovered, false);
        this.hovered = hit;
        if (hit) setHighlight(hit, true);
        el.style.cursor = hit ? 'pointer' : 'grab';
        el.title = hit ? PART_INFO[hit.userData.partId as PartId].name : '';
      }
    });
    el.addEventListener('pointerdown', (ev) => (down = { x: ev.clientX, y: ev.clientY }));
    el.addEventListener('pointerup', (ev) => {
      if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) return;
      const hit = this.pick(ev);
      if (this.selected && this.selected !== hit) setHighlight(this.selected as THREE.Mesh, false);
      this.selected = hit;
      if (hit) setHighlight(hit, true);
      this.onSelect(hit ? (hit.userData.partId as PartId) : null);
    });
  }
}

function isShown(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function setOpacity(mesh: THREE.Mesh, opacity: number) {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    // Three.js bakes "opaque" into the shader, so switching needs a recompile.
    if (m.transparent !== opacity < 1) m.needsUpdate = true;
    m.transparent = opacity < 1;
    m.opacity = opacity;
    m.depthWrite = opacity >= 1;
  }
}

function setHighlight(mesh: THREE.Mesh, on: boolean) {
  outline(mesh, on);
}

/** Simple highlight: a wireframe overlay child. */
function outline(mesh: THREE.Mesh, on: boolean) {
  let ol = mesh.getObjectByName('__outline') as THREE.LineSegments | undefined;
  if (on && !ol) {
    ol = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 30),
      new THREE.LineBasicMaterial({ color: 0x7ee0ff }),
    );
    ol.name = '__outline';
    ol.raycast = () => {};
    mesh.add(ol);
  }
  if (ol) ol.visible = on;
}
