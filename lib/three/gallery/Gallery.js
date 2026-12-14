// The riders gallery: a bright, painted corridor walked by scrolling (prompts 14–16).
import * as THREE from 'three';
import { AdaptiveDpr, nextFrame, yieldToPage } from '../adaptive';
import { layoutText, loadGlyphs } from '../glyphs';
import { buildLine, CEIL_Y, EYE, inwardYaw, lookup, planWalk, ROOM_DOORS, S_MAX, S_MIN, WALL } from './layout';
import { loadPaintFonts, paintCaption, paintMural, paintPlate, paintPoster, paintShadow } from './paint';

export const WALK_START = -6;
export const WALK_END = 66;
const ROOMS = [['dirt', S_MIN, 18], ['track', 18, 36], ['street', 36, 54], ['trust', 54, S_MAX]];
const PLACE = {
  posters: [
    { room: 'dirt', name: 'Dirt', line: 'Enduro and motocross', s: 2, side: -1 },
    { room: 'track', name: 'Track', line: 'Race-bred, flat out', s: 21, side: -1 },
    { room: 'street', name: 'Street', line: 'Stunts, corners, commutes', s: 38.6, side: 1 },
  ],
  photos: [
    { id: 'superman', s: 8.6, side: -1 }, { id: 'pine-run', s: 14.4, side: -1 }, { id: 'full-tuck', s: 24.2, side: 1 },
    { id: 'flat-out', s: 27.2, side: -1 }, { id: 'stoppie', s: 42.2, side: -1 }, { id: 'wheelie', s: 45.8, side: 1 },
  ],
  bikes: [
    { id: '1290-super-adventure-s', s: -1.4, side: 1 }, { id: '350-exc-f', s: 17.4, side: 1 }, { id: '1390-super-duke-r', s: 31.2, side: 1 },
    { id: 'rc-390', s: 33.8, side: -1 }, { id: '390-enduro-r', s: 50.2, side: -1 },
  ],
};
const PHOTO_SIZE = { superman: [2.3, 1.61], 'flat-out': [2.3, 1.61], wheelie: [2.3, 1.61], 'pine-run': [1.32, 1.65], 'full-tuck': [1.32, 1.65], stoppie: [1.32, 1.65] };
const k = (rate, dt) => 1 - Math.exp(-rate * dt);

const floorVert = /* glsl */ `
attribute float aLat;
attribute float aS;
varying float vLat;
varying float vS;
void main() {
  vLat = aLat;
  vS = aS;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const floorFrag = /* glsl */ `
uniform sampler2D uRefl;
uniform vec2 uRes;
uniform float uTime;
varying float vLat;
varying float vS;
void main() {
  float a = abs(vLat);
  vec3 floorCol = vec3(0.88, 0.87, 0.85);
  vec3 road = vec3(0.16, 0.16, 0.18);
  float isRoad = 1.0 - smoothstep(1.6, 1.64, a);
  vec3 c = mix(floorCol, road, isRoad);
  float edge = smoothstep(1.4, 1.42, a) * (1.0 - smoothstep(1.5, 1.52, a));
  c = mix(c, vec3(0.93), edge);
  float dash = step(fract(vS / 2.4), 0.5) * (1.0 - smoothstep(0.06, 0.08, a));
  c = mix(c, vec3(0.93), dash);
  // the track room: kerbs along the road and a chequered line
  float track = step(18.0, vS) * step(vS, 36.0);
  float kerb = track * smoothstep(1.62, 1.64, a) * (1.0 - smoothstep(1.98, 2.0, a));
  vec3 kerbCol = mod(floor(vS / 0.6), 2.0) < 1.0 ? vec3(1.0, 0.4, 0.0) : vec3(0.95);
  c = mix(c, kerbCol, kerb);
  float chq = step(34.6, vS) * step(vS, 35.4) * isRoad;
  float cell = mod(floor(vS / 0.2) + floor((vLat + 4.0) / 0.2), 2.0);
  c = mix(c, mix(vec3(0.1), vec3(0.95), cell), chq);
  // the orange glow where the walls meet the floor
  c += vec3(1.0, 0.42, 0.08) * smoothstep(3.1, 4.0, a) * 0.42;
  vec2 suv = gl_FragCoord.xy / uRes;
  suv.x += sin(suv.y * 90.0 + uTime) * 0.0012;
  vec3 refl = texture2D(uRefl, suv).rgb;
  float gloss = mix(0.42, 0.24, isRoad);
  c = mix(c, refl, gloss);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

function sweep(line, s0, s1, ds, profile, { side = 0, uvU = null, colors = null } = {}) {
  // a cross-section profile [(lateral, y)] swept along the centre line
  const cols = Math.max(2, Math.round((s1 - s0) / ds) + 1);
  const rows = profile.length;
  const pos = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const col = colors ? new Float32Array(cols * rows * 3) : null;
  for (let i = 0; i < cols; i++) {
    const s = s0 + ((s1 - s0) * i) / (cols - 1);
    for (let j = 0; j < rows; j++) {
      const [lat, y] = profile[j];
      const p = line.at(s, lat + side);
      const o = (i * rows + j) * 3;
      pos[o] = p.x;
      pos[o + 1] = y;
      pos[o + 2] = p.z;
      uv[(i * rows + j) * 2] = uvU ? uvU(s) : i / (cols - 1);
      uv[(i * rows + j) * 2 + 1] = j / (rows - 1);
      if (col) {
        const c = colors[j];
        col[o] = c;
        col[o + 1] = c;
        col[o + 2] = c * 0.985;
      }
    }
  }
  const idx = [];
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      const a = i * rows + j;
      const b = (i + 1) * rows + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export class Gallery {
  constructor({ canvas, touch, bikes, photos, promises, onRoom, onEnd, onHover }) {
    this.canvas = canvas;
    this.touch = touch;
    this.bikeData = bikes;
    this.photoData = photos;
    this.promises = promises;
    this.onRoom = onRoom;
    this.onEnd = onEnd;
    this.onHover = onHover;
    this.progress = 0;
    this.walked = WALK_START;
    this.vel = 0;
    this.pointer = new THREE.Vector2();
    this.look = new THREE.Vector2();
    this.active = false;
    this.room = null;
    this.hovered = null;
    this.raycaster = new THREE.Raycaster();
    this.pickables = [];
    this.plinths = [];
  }

  async build() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.touch, alpha: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.setClearColor(0xf1efea);
    this.renderer = r;
    this.dpr = new AdaptiveDpr(r, this.touch);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf1efea);
    this.scene.fog = new THREE.Fog(0xf3f0ea, 24, 62);
    this.camera = new THREE.PerspectiveCamera(56, 1, 0.05, 160);
    this.camera.rotation.order = 'YXZ';
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.line = buildLine();
    await Promise.all([loadPaintFonts(), loadGlyphs().then((g) => { this.glyphs = g; })]);
    if (this.disposed) return;
    const steps = [
      () => this.buildShell(),
      () => this.buildMurals('dirt'),
      () => this.buildMurals('track'),
      () => this.buildMurals('street'),
      () => this.buildMurals('trust'),
      () => this.buildFloor(),
      () => this.buildLetters(),
      () => this.buildEndWall(),
      () => this.buildPosters(),
      () => this.buildPhotos(),
      () => this.buildPlinths(),
    ];
    for (const step of steps) {
      await step();
      if (this.disposed) return;
      await yieldToPage();
    }
    this.things = this.collectThings();
    this.resize();
    if (r.compileAsync) await r.compileAsync(this.scene, this.camera);
    await nextFrame();
    this.update(0.016);
    this.render();
    this.ready = true;
  }

  tex(canvas, repeat = false) {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  buildShell() {
    const L = this.line;
    const white = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
    // cove and ceiling, painted: brighter in the middle
    const prof = [[-4.0, 2.97], [-3.96, 3.25], [-3.82, 3.5], [-3.55, 3.68], [-3.2, 3.75], [0, 3.75], [3.2, 3.75], [3.55, 3.68], [3.82, 3.5], [3.96, 3.25], [4.0, 2.97]];
    const shade = [0.83, 0.87, 0.92, 0.95, 0.985, 1.0, 0.985, 0.95, 0.92, 0.87, 0.83];
    const ceil = new THREE.Mesh(sweep(L, S_MIN, S_MAX, 0.4, prof, { colors: shade }), white);
    this.root.add(ceil);
    // the ledge of light, both sides
    const ledgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.97, 0.9), side: THREE.DoubleSide, fog: false });
    for (const sg of [-1, 1]) {
      const p = [[sg * 4.0, 2.85], [sg * 3.86, 2.87], [sg * 3.86, 2.95], [sg * 4.0, 2.97]];
      this.root.add(new THREE.Mesh(sweep(L, S_MIN, S_MAX, 0.4, p), ledgeMat));
      const glow = [[sg * 4.0, 0.0], [sg * 3.93, 0.004], [sg * 4.0, 0.1]];
      this.root.add(new THREE.Mesh(sweep(L, S_MIN, S_MAX, 0.4, glow), new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })));
    }
    // a glowing line winding along the ceiling
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
    this.root.add(new THREE.Mesh(sweep(L, S_MIN, S_MAX, 0.3, [[-0.09, 3.735], [0.09, 3.735]]), lineMat));
    // start wall behind the visitor
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 3.8), new THREE.MeshBasicMaterial({ color: 0xeceae5 }));
    const p0 = L.at(S_MIN);
    back.position.set(p0.x, 1.9, p0.z);
    back.rotation.y = -p0.h;
    this.root.add(back);
  }

  buildMurals(room) {
    const L = this.line;
    const [, s0, s1] = ROOMS.find((r) => r[0] === room);
    for (const sg of [-1, 1]) {
      const side = sg * WALL;
      const l0 = L.lenAt(s0, side);
      const l1 = L.lenAt(s1, side);
      const len = l1 - l0;
      const promises = room === 'trust' ? this.promises.filter((_, i) => (sg < 0 ? i < 2 : i >= 2)).map((text) => ({ text })) : [];
      const c = paintMural(room, len, { promises, seed: (sg + 2) * 7 + room.length, maxW: this.touch ? 1024 : 2048 });
      const t = this.tex(c);
      // left walls read forwards along the line, right walls backwards (as seen from inside)
      const uvU = sg < 0 ? (s) => (L.lenAt(s, side) - l0) / len : (s) => (l1 - L.lenAt(s, side)) / len;
      const rows = [[0, 0], [0, 0.18], [0, 1.4], [0, 2.85]];
      const geo = sweep(L, s0, s1, 0.25, rows, { side, uvU, colors: [0.8, 0.94, 1.0, 1.0] });
      // v follows height
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, [0, 0.18, 1.4, 2.85][i % 4] / 2.85);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide }));
      this.root.add(m);
    }
  }

  buildFloor() {
    const L = this.line;
    const lat = [-4, -3.1, -2.0, -1.66, -1.6, -1.5, -1.42, -0.08, 0.08, 1.42, 1.5, 1.6, 1.66, 2.0, 3.1, 4];
    const geo = sweep(L, S_MIN, S_MAX, 0.2, lat.map((v) => [v, 0]));
    const n = geo.attributes.position.count;
    const aLat = new Float32Array(n);
    const aS = new Float32Array(n);
    const cols = n / lat.length;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < lat.length; j++) {
        aLat[i * lat.length + j] = lat[j];
        aS[i * lat.length + j] = S_MIN + ((S_MAX - S_MIN) * i) / (cols - 1);
      }
    }
    geo.setAttribute('aLat', new THREE.BufferAttribute(aLat, 1));
    geo.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
    this.reflTarget = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: true });
    this.floorMat = new THREE.ShaderMaterial({
      vertexShader: floorVert, fragmentShader: floorFrag, side: THREE.DoubleSide,
      uniforms: { uRefl: { value: this.reflTarget.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
    });
    this.floor = new THREE.Mesh(geo, this.floorMat);
    this.scene.add(this.floor);
  }

  letterMats(face, side) {
    return [new THREE.MeshLambertMaterial({ color: face }), new THREE.MeshLambertMaterial({ color: side })];
  }

  buildLetters() {
    const L = this.line;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb0a89c, 2.2));
    const dl = new THREE.DirectionalLight(0xffffff, 1.4);
    dl.position.set(-3, 6, 4);
    this.scene.add(dl);
    const mats = this.letterMats(0x1a1a1c, 0xff6a00);
    const set = this.glyphs.letters;
    const wallSide = WALL;
    const lat = WALL - 0.3;
    const lines = [['RIDDEN BY', 1.45, 1.92], ['PASSION', 1.72, 0.42]];
    const endLen = L.lenAt(16.4, wallSide);
    for (const [text, size, base] of lines) {
      const { glyphs } = layoutText(THREE, set, text, size, 0.02);
      for (const gl of glyphs) {
        const geo = new THREE.ExtrudeGeometry(gl.shapes, { depth: 0.32, bevelEnabled: false, curveSegments: 5 });
        geo.translate(-gl.adv / 2, 0, -0.32);
        const len = endLen - (gl.x + gl.adv / 2);
        const s = L.sAtLen(len, wallSide);
        const p = L.at(s, lat);
        const m = new THREE.Mesh(geo, mats);
        m.position.set(p.x, base, p.z);
        m.rotation.y = inwardYaw(p.h, 1);
        this.root.add(m);
      }
    }
  }

  buildEndWall() {
    const L = this.line;
    const p = L.at(S_MAX);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -p.h;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 3.8), new THREE.MeshBasicMaterial({ color: 0xff6a00, fog: false }));
    wall.position.y = 1.9;
    g.add(wall);
    const mats = [new THREE.MeshBasicMaterial({ color: 0xfbfaf7, fog: false }), new THREE.MeshLambertMaterial({ color: 0xe6e1d8 })];
    const set = this.glyphs.letters;
    for (const [text, size, base] of [['POWERED BY', 0.95, 2.05], ['TRUST', 1.75, 0.55]]) {
      const { glyphs, width } = layoutText(THREE, set, text, size, 0.02);
      for (const gl of glyphs) {
        const geo = new THREE.ExtrudeGeometry(gl.shapes, { depth: 0.18, bevelEnabled: false, curveSegments: 5 });
        const m = new THREE.Mesh(geo, mats);
        m.position.set(gl.x - width / 2, base, 0.02);
        g.add(m);
      }
    }
    this.root.add(g);
  }

  wallItem(s, sideSign, w, h, y = 1.55) {
    const p = this.line.at(s, sideSign * (WALL - 0.05));
    const g = new THREE.Group();
    g.position.set(p.x, y, p.z);
    g.rotation.y = inwardYaw(p.h, sideSign);
    // soft shadow on the wall
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.25, h * 1.25), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
    sh.position.set(0.08, -0.1, 0.005);
    g.add(sh);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, h + 0.1, 0.06), new THREE.MeshBasicMaterial({ color: 0x18181a }));
    frame.position.z = 0.04;
    g.add(frame);
    this.root.add(g);
    return g;
  }

  buildPosters() {
    this.shadowTex = this.tex(paintShadow());
    for (const p of PLACE.posters) {
      const g = this.wallItem(p.s, p.side, 1.2, 1.69, 1.62);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.69), new THREE.MeshBasicMaterial({ map: this.tex(paintPoster(p.name, p.line)) }));
      m.position.z = 0.075;
      g.add(m);
    }
  }

  async buildPhotos() {
    const loader = new THREE.TextureLoader();
    await Promise.all(PLACE.photos.map(async (p) => {
      const d = this.photoData.find((v) => v.id === p.id);
      const [w, h] = PHOTO_SIZE[p.id];
      const g = this.wallItem(p.s, p.side, w, h);
      const t = await loader.loadAsync(d.src);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
      m.position.z = 0.075;
      g.add(m);
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.244), new THREE.MeshBasicMaterial({ map: this.tex(paintCaption(d.title, d.caption)), transparent: true }));
      cap.position.set(-w / 2 + 0.5, -h / 2 - 0.02, 0.1);
      cap.rotation.z = 0.05;
      g.add(cap);
    }));
  }

  async buildPlinths() {
    const loader = new THREE.TextureLoader();
    const top = new THREE.MeshBasicMaterial({ color: 0xf6f4f0 });
    const sideM = new THREE.MeshBasicMaterial({ color: 0xdedad3 });
    const ring = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.5, 0.1) });
    await Promise.all(PLACE.bikes.map(async (pl) => {
      const b = this.bikeData.find((v) => v.id === pl.id);
      const p = this.line.at(pl.s, pl.side * 2.35);
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      const yaw0 = inwardYaw(p.h, pl.side);
      g.rotation.y = yaw0;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 0.34, 56), [sideM, top, top]);
      cyl.position.y = 0.17;
      g.add(cyl);
      const tor = new THREE.Mesh(new THREE.TorusGeometry(1.19, 0.025, 6, 72), ring);
      tor.rotation.x = Math.PI / 2;
      tor.position.y = 0.345;
      g.add(tor);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.1), new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.346;
      g.add(sh);
      // the bike: a flat photo standing on its tyre contacts, wheelbase 1.5 m
      const t = await loader.loadAsync(b.photo);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      const width = 1.5 / (b.front[0] - b.rear[0]);
      const height = (width * b.size[1]) / b.size[0];
      const geo = new THREE.PlaneGeometry(width, height);
      const uMid = (b.rear[0] + b.front[0]) / 2;
      geo.translate(-(uMid - 0.5) * width, -((1 - b.rear[1]) - 0.5) * height, 0);
      const turn = new THREE.Group();
      turn.position.y = 0.345;
      const bike = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide }));
      bike.userData.bike = b.id;
      turn.add(bike);
      g.add(turn);
      // name plate with a Configure tab, leaning
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.297), new THREE.MeshBasicMaterial({ map: this.tex(paintPlate(b.name)), transparent: true }));
      plate.position.set(0.15, 0.36, 1.32);
      plate.rotation.set(-0.5, 0, 0.06);
      plate.userData.bike = b.id;
      g.add(plate);
      this.root.add(g);
      this.pickables.push(bike, plate);
      this.plinths.push({ id: b.id, g, turn, plate, yaw0, s: pl.s, lift: 0, plateY: 0.36 });
    }));
  }

  collectThings() {
    const t = [{ s: 10.2, side: WALL, importance: 1.6, nod: 0.05 }];
    PLACE.posters.forEach((p) => t.push({ s: p.s, side: p.side * WALL, importance: 0.8, nod: 0.02 }));
    PLACE.photos.forEach((p) => t.push({ s: p.s, side: p.side * WALL, importance: 1.0, nod: 0.0 }));
    PLACE.bikes.forEach((p) => t.push({ s: p.s, side: p.side * 2.35, importance: 1.2, nod: -0.13 }));
    [57, 63].forEach((s, i) => t.push({ s, side: (i ? 1 : -1) * WALL, importance: 0.6, nod: 0.02 }));
    return t;
  }

  // ------------------------------------------------------------------ the walk
  resize() {
    if (!this.renderer) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const upright = w / h < 0.82;
    this.camera.fov = upright ? 74 : w / h < 1.2 ? 64 : 56;
    this.camera.updateProjectionMatrix();
    if (this.upright !== upright || !this.plan) {
      this.upright = upright;
      this.plan = planWalk(this.line, this.things || [], { start: WALK_START, end: WALK_END, upright });
    }
    const pr = this.renderer.getPixelRatio();
    const bw = Math.round(w * pr);
    const bh = Math.round(h * pr);
    this.reflTarget.setSize(Math.max(2, bw >> 1), Math.max(2, bh >> 1));
    this.floorMat.uniforms.uRes.value.set(bw, bh);
  }

  setProgress(p) { this.progress = p; }
  setPointer(x, y) { this.pointer.set(x, y); this.pointerMoved = true; }
  setActive(on) { this.active = on; if (!on) { this.lastFrameAt = 0; this.lastWalkAt = 0; } }

  /** progress at which you stand at a room's door */
  progressForRoom(id) {
    const d = ROOM_DOORS.find((r) => r.id === id);
    const s = Math.max(WALK_START, d.s - (id === 'dirt' ? 6 : 1.2));
    return ((s - WALK_START) / (WALK_END - WALK_START)) * 0.9;
  }

  update(dt) {
    const L = this.line;
    const target = WALK_START + (WALK_END - WALK_START) * Math.min(1, Math.max(0, this.progress / 0.9));
    // a critically damped spring with a top speed: a rough wheel still gives a steady stroll.
    // It runs on the clock (in small steps), so a slow device still walks at the right pace.
    const now = performance.now() / 1000;
    const real = Math.min(0.25, this.lastWalkAt ? now - this.lastWalkAt : dt);
    this.lastWalkAt = now;
    const n = Math.max(1, Math.ceil(real / (1 / 60)));
    const h = real / n;
    const kS = 7.5;
    for (let i = 0; i < n; i++) {
      const acc = kS * (target - this.walked) - 2 * Math.sqrt(kS) * this.vel;
      this.vel += acc * h;
      const far = Math.abs(target - this.walked) > 12;
      const maxV = far ? 40 : 15;
      this.vel = Math.max(-maxV, Math.min(maxV, this.vel));
      this.walked += this.vel * h;
    }
    if (Math.abs(target - this.walked) < 0.002 && Math.abs(this.vel) < 0.01) {
      this.walked = target;
      this.vel = 0;
    }
    const s = this.walked;
    const plan = this.plan;
    const turn = lookup(plan.turn, plan.start, s);
    const nod = lookup(plan.nod, plan.start, s);
    const side = lookup(plan.side, plan.start, s);
    const p = L.at(s, side);
    this.look.x += (this.pointer.x - this.look.x) * k(3, dt);
    this.look.y += (this.pointer.y - this.look.y) * k(3, dt);
    const cam = this.camera;
    cam.position.set(p.x, EYE, p.z);
    const dh = (L.at(s + 1).h - L.at(s - 1).h) / 2;
    cam.rotation.set(nod + this.look.y * 0.05, -(p.h + turn) - this.look.x * 0.08, -dh * 0.9);
    cam.updateMatrixWorld();
    this.floorMat.uniforms.uTime.value += dt;

    // bikes turn slowly to face you as you pass, at most about 60 degrees
    for (const pl of this.plinths) {
      const wp = pl.g.position;
      const want = Math.atan2(cam.position.x - wp.x, cam.position.z - wp.z);
      let d = want - pl.yaw0;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      d = Math.max(-1.05, Math.min(1.05, d));
      pl.turn.rotation.y += (d - pl.turn.rotation.y) * k(1.6, dt);
      const lift = this.hovered === pl.id ? 1 : 0;
      pl.lift += (lift - pl.lift) * k(10, dt);
      pl.plate.position.y = pl.plateY + pl.lift * 0.06;
      pl.turn.position.y = 0.345 + pl.lift * 0.04;
    }

    // which room: the last one whose door is less than 2.5 m ahead
    let room = ROOM_DOORS[0].id;
    for (const r of ROOM_DOORS) if (r.s < s + 2.5) room = r.id;
    if (room !== this.room) {
      this.room = room;
      this.onRoom?.(room);
    }
    this.onEnd?.(this.progress);
  }

  pick(x, y) {
    if (!this.ready) return null;
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
    const id = hit && hit.distance < 14 ? hit.object.userData.bike : null;
    if (id !== this.hovered) {
      this.hovered = id;
      this.onHover?.(id);
    }
    return id;
  }

  render() {
    const r = this.renderer;
    // the mirror: draw the room once upside down at half size
    this.floor.visible = false;
    this.root.scale.y = -1;
    this.root.updateMatrixWorld();
    r.setRenderTarget(this.reflTarget);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    this.root.scale.y = 1;
    this.root.updateMatrixWorld();
    this.floor.visible = true;
    r.render(this.scene, this.camera);
  }

  frame(dt) {
    if (!this.ready || !this.active) return;
    const t0 = performance.now();
    this.update(dt);
    this.render();
    if (this.lastFrameAt && this.dpr.frame(t0 - this.lastFrameAt)) this.resize();
    this.lastFrameAt = t0;
  }

  dispose() {
    this.disposed = true;
    this.scene?.traverse((o) => {
      o.geometry?.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach((m) => { m.map?.dispose(); m.dispose(); });
    });
    this.reflTarget?.dispose();
    this.renderer?.dispose();
  }
}
