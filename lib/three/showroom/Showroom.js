// The bikes section: one three.js scene that is both the line-up and the configurator.
// (prompts 10–13, pseudocode 9–13, 24, 25)
import * as THREE from 'three';
import { AdaptiveDpr, nextFrame, yieldToPage } from '../adaptive';
import { layoutText, loadGlyphs } from '../glyphs';
import { cloneLook, glideLook, LOOK_VALUES } from '../looks';
import {
  beamFrag, bikeFrag, bikeVert, dustFrag, dustVert, floorFrag, glowFrag, mirrorFrag, numeralFrag,
  numeralVert, shadowFrag, shadowVert, uvVert, wallFrag, wallVert,
} from './shaders';

const SPEED = 13;      // units per second when they ride in
const BRAKING = 1.1;   // seconds of braking
const GAP = 0.2;       // the next bike stops at least this much later
const WALL_Z = -5.2;
const RELIEF = 0.32;

const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 4);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const k = (rate, dt) => 1 - Math.exp(-rate * dt);
const srgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** distance still to go, t seconds before standing still (pseudocode 10) */
const distanceLeft = (t) => (t <= BRAKING ? (SPEED * t * t) / (2 * BRAKING) : SPEED * (t - BRAKING / 2));
const timeFor = (d) => (d <= (SPEED * BRAKING) / 2 ? Math.sqrt((2 * BRAKING * d) / SPEED) : d / SPEED + BRAKING / 2);

const LAYOUT = {
  wide: {
    // left to right; the first bike to arrive takes the right-most slot
    slots: [[-4.7, 0.55], [-2.35, -0.95], [0, 0.55], [2.35, -0.95], [4.7, 0.55]],
    fov: 28,
    pos: [0, 2.35, 15.5],
    look: [0, 1.22, 0],
    halfWidth: 6.4,
    config: { pos: [0.7, 1.55, 10.6], look: [0, 1.25, 0.2], at: [0, 0, 0.6] },
  },
  upright: {
    slots: [[-1.45, 2.3], [1.45, 1.15], [-1.45, 0.0], [1.45, -1.15], [-1.45, -2.3]],
    fov: 34,
    pos: [0, 6.4, 13.5],
    look: [0, 0.55, -0.3],
    halfWidth: 3.0,
    config: { pos: [0.25, 1.9, 11.5], look: [0, 1.25, 0.2], at: [0, 0, 0.6] },
  },
};

export class Showroom {
  constructor({ canvas, bikes, finishes, touch, onNames, onParked, onReady }) {
    this.canvas = canvas;
    this.data = bikes;
    this.finishes = finishes;
    this.touch = touch;
    this.onNames = onNames;
    this.onParked = onParked;
    this.onReady = onReady;
    this.time = 0;
    this.active = false;
    this.focus = 0;
    this.focusFrom = 0;
    this.focusTo = 0;
    this.focusT = 1;
    this.focusDur = 1.2;
    this.chosen = null;
    this.hover = null;
    this.hoverAny = 0;
    this.dragX = 0;
    this.dragGoal = 0;
    this.pointer = new THREE.Vector2();
    this.swayX = 0;
    this.swayY = 0;
    this.lookName = 'lineup';
    this.look = cloneLook(LOOK_VALUES.lineup);
    this.arrivalStart = null;
    this.allParked = false;
    this.layoutName = null;
    this.viewOffset = { x: 0, y: 0 };
    this.panelShare = 0;
    this.disposed = false;
    this.lastNamesKey = '';
  }

  // ------------------------------------------------------------------ building, one piece per frame
  async build() {
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.touch, alpha: false, powerPreference: 'high-performance', stencil: false });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    this.renderer = r;
    this.dpr = new AdaptiveDpr(r, this.touch);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 120);
    this.shared = this.makeShared();
    await yieldToPage();

    const loader = new THREE.TextureLoader();
    const load = (url, color) => loader.loadAsync(url).then((t) => {
      t.colorSpace = color ? THREE.NoColorSpace : THREE.NoColorSpace;
      t.anisotropy = 4;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      return t;
    });
    const textures = await Promise.all(this.data.map(async (b) => ({
      photo: await load(b.photo, true),
      map: await load(b.map, false),
      mask: b.mask ? await load(b.mask, false) : null,
    })));
    if (this.disposed) return;
    this.glyphs = await loadGlyphs();

    this.buildRoom();
    await yieldToPage();
    this.bikes = [];
    for (let i = 0; i < this.data.length; i++) {
      this.bikes.push(this.buildBike(this.data[i], textures[i], i));
      await yieldToPage();
    }
    this.buildNumeralRig();
    await yieldToPage();
    this.buildDust();
    this.buildBeam();
    this.resize();
    // hand the textures to the graphics chip, one per frame
    for (const t of textures) {
      for (const tex of [t.photo, t.map, t.mask]) {
        if (!tex) continue;
        r.initTexture(tex);
        await nextFrame();
      }
    }
    // compile every shader, then draw one hidden frame of every view so the first click is smooth
    this.placeAllParked();
    if (r.compileAsync) await r.compileAsync(this.scene, this.camera);
    await nextFrame();
    this.warm();
    this.resetArrival();
    this.ready = true;
    this.onReady?.();
  }

  makeShared() {
    const v3 = (a) => ({ value: new THREE.Vector3(...(a || [0, 0, 0])) });
    return {
      uKeyDir: v3(), uKeyCol: v3(), uFill: v3(), uBounce: v3(), uRimCol: v3(), uStripCol: v3(),
      uKeySoft: { value: 0.5 }, uRimSide: { value: 1 }, uStrip: { value: 0 }, uRestCam: v3(),
      uRelief: { value: RELIEF }, uTime: { value: 0 }, uWet: { value: 0.7 },
      uShadowDir: { value: new THREE.Vector2(0, 1) }, uShadowLen: { value: 0.3 }, uShadowLevel: { value: 0.7 },
      uHeadCol: v3([1.0, 0.96, 0.9]),
      // wall + floor
      uWallLow: v3(), uWallMid: v3(), uWallHigh: v3(), uSpotCol: v3(), uSpot: v3(), uSlatSide: { value: 0 },
      uWallZ: { value: WALL_Z }, uPoolCol: v3(), uPool: v3(), uFog: v3(), uRails: { value: 0 }, uRailCol: v3(),
      uBeam: { value: new THREE.Vector4(0, 0, 1, 6) }, uBeamOn: { value: 0 }, uBeamCol: v3([1.0, 0.93, 0.8]),
    };
  }

  buildRoom() {
    const s = this.shared;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 70),
      new THREE.ShaderMaterial({
        vertexShader: wallVert, fragmentShader: floorFrag,
        uniforms: {
          uWallLow: s.uWallLow, uWallMid: s.uWallMid, uWallHigh: s.uWallHigh, uSpotCol: s.uSpotCol, uSpot: s.uSpot,
          uSlatSide: s.uSlatSide, uWallZ: s.uWallZ, uWet: s.uWet, uTime: s.uTime, uPoolCol: s.uPoolCol, uPool: s.uPool,
          uFog: s.uFog, uBeam: s.uBeam, uBeamOn: s.uBeamOn, uBeamCol: s.uBeamCol, uRails: s.uRails, uRailCol: s.uRailCol,
        },
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 20;
    this.scene.add(floor);
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 22),
      new THREE.ShaderMaterial({
        vertexShader: wallVert, fragmentShader: wallFrag,
        uniforms: { uWallLow: s.uWallLow, uWallMid: s.uWallMid, uWallHigh: s.uWallHigh, uSpotCol: s.uSpotCol, uSpot: s.uSpot, uSlatSide: s.uSlatSide, uFog: s.uFog },
      }),
    );
    wall.position.set(0, 11, WALL_Z);
    this.scene.add(wall);
    // four light rails on the ceiling
    this.railMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.rails = new THREE.Group();
    for (const x of [-6.5, -2.2, 2.2, 6.5]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 18), this.railMat);
      m.position.set(x, 4.6, 1.5);
      m.rotation.y = x * 0.035;
      this.rails.add(m);
    }
    this.scene.add(this.rails);
    // painted parking slots
    this.slotMat = new THREE.MeshBasicMaterial({ color: 0xf4f1ea, transparent: true, opacity: 0.7, depthWrite: false });
    this.slots = [];
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      const w = 3.2;
      const d = 1.9;
      const t = 0.045;
      const parts = [[w, t, 0, -d / 2], [t, d, -w / 2, 0], [t, d, w / 2, 0]];
      for (const [pw, pd, px, pz] of parts) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), this.slotMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(px, 0.006, pz);
        m.renderOrder = 1;
        g.add(m);
      }
      g.rotation.y = -0.32;
      this.scene.add(g);
      this.slots.push(g);
    }
  }

  buildBike(b, tex, index) {
    const s = this.shared;
    const width = 2 / (b.front[0] - b.rear[0]);
    const height = (width * b.size[1]) / b.size[0];
    const geo = new THREE.PlaneGeometry(width, height, 156, 120);
    const uMid = (b.rear[0] + b.front[0]) / 2;
    const vGround = 1 - b.rear[1];
    geo.translate(-(uMid - 0.5) * width, -(vGround - 0.5) * height, 0);
    const own = {
      uPhoto: { value: tex.photo }, uMap: { value: tex.map }, uMask: { value: tex.mask },
      uHasMask: { value: tex.mask ? 1 : 0 }, uFinishAmt: { value: 0 },
      uOrangeCol: { value: srgb('#ff6a00') }, uPanelCol: { value: srgb('#ff6a00') }, uTrimCol: { value: srgb('#141518') },
      uTexel: { value: new THREE.Vector2(1 / b.size[0], 1 / b.size[1]) },
      uBlur: { value: 0 }, uDim: { value: 0 }, uFade: { value: 1 }, uHeadOn: { value: 0 },
      uHead: { value: new THREE.Vector2(b.headlight[0], 1 - b.headlight[1]) },
      uAspect: { value: b.size[0] / b.size[1] },
      uMirror: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      vertexShader: bikeVert, fragmentShader: bikeFrag, transparent: true,
      uniforms: { ...own, uKeyDir: s.uKeyDir, uKeyCol: s.uKeyCol, uFill: s.uFill, uBounce: s.uBounce, uRimCol: s.uRimCol, uStripCol: s.uStripCol, uKeySoft: s.uKeySoft, uRimSide: s.uRimSide, uStrip: s.uStrip, uRestCam: s.uRestCam, uRelief: s.uRelief, uHeadCol: s.uHeadCol },
    });
    const mirrorMat = new THREE.ShaderMaterial({
      vertexShader: bikeVert, fragmentShader: mirrorFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { ...own, uMirror: { value: 1 }, uKeyCol: s.uKeyCol, uFill: s.uFill, uRestCam: s.uRestCam, uRelief: s.uRelief, uWet: s.uWet, uTime: s.uTime },
    });
    const shadowMat = new THREE.ShaderMaterial({
      vertexShader: shadowVert, fragmentShader: shadowFrag, transparent: true, depthWrite: false,
      uniforms: { uPhoto: own.uPhoto, uFade: own.uFade, uShadowDir: s.uShadowDir, uShadowLen: s.uShadowLen, uShadowLevel: s.uShadowLevel },
    });
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.position.x = -1;          // the rear tyre contact
    const inner = new THREE.Group();
    inner.position.x = 1;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    const mirror = new THREE.Mesh(geo, mirrorMat);
    mirror.renderOrder = 2;
    mirror.frustumCulled = false;
    const shadow = new THREE.Mesh(geo, shadowMat);
    shadow.renderOrder = 1;
    shadow.frustumCulled = false;
    inner.add(mesh, mirror);
    pivot.add(inner);
    root.add(pivot, shadow);
    // headlight glow
    const hx = (b.headlight[0] - uMid) * width;
    const hy = (1 - b.headlight[1] - vGround) * height;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTexture(), color: 0xfff1dc, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    glow.position.set(hx + 0.05, hy, 0.25);
    glow.scale.set(0.9, 0.9, 1);
    glow.renderOrder = 7;
    inner.add(glow);
    this.scene.add(root);
    return {
      d: b, index, root, pivot, mesh, mirror, shadow, glow, mat, mirrorMat, own, width, height, uMid, vGround,
      head: new THREE.Vector3(hx, hy, 0), slot: 4 - index, parked: false, stopTime: 0, hov: 0, x: 0, z: 0,
      finish: { amt: 0, target: b.photoFinish, orange: srgb('#ff6a00'), panel: srgb('#ff6a00'), trim: srgb('#141518') },
    };
  }

  glowTexture() {
    if (this._glow) return this._glow;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.18, 'rgba(255,240,215,0.65)');
    gr.addColorStop(0.5, 'rgba(255,200,150,0.12)');
    gr.addColorStop(1, 'rgba(255,200,150,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    this._glow = new THREE.CanvasTexture(c);
    return this._glow;
  }

  buildNumeralRig() {
    this.numeral = new THREE.Group();
    this.numeral.position.set(0, 0, -2.2);
    this.scene.add(this.numeral);
    this.numeralCache = new Map();
    const s = this.shared;
    const u = {
      uColor: { value: new THREE.Vector3(1, 0.4, 0.05) }, uSky: { value: new THREE.Vector3() }, uGround: { value: new THREE.Vector3() },
      uEdge: { value: new THREE.Vector3() }, uWash: { value: new THREE.Vector3() }, uWashDir: s.uKeyDir,
      uGlow: { value: 0 }, uFade: { value: 1 }, uWet: s.uWet,
    };
    this.numU = u;
    this.numMat = new THREE.ShaderMaterial({ vertexShader: numeralVert, fragmentShader: numeralFrag, uniforms: { ...u, uMirror: { value: 0 } } });
    this.numMirrorMat = new THREE.ShaderMaterial({ vertexShader: numeralVert, fragmentShader: numeralFrag, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...u, uMirror: { value: 1 } } });
    this.glowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 11),
      new THREE.ShaderMaterial({ vertexShader: uvVert, fragmentShader: glowFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Vector3(1.0, 0.55, 0.18) }, uAmount: { value: 0 } } }),
    );
    this.glowPlane.position.set(0, 2.6, -3.4);
    this.glowPlane.renderOrder = 0;
    this.scene.add(this.glowPlane);
  }

  numeralMesh(text) {
    if (this.numeralCache.has(text)) return this.numeralCache.get(text);
    const set = this.glyphs.numerals;
    const size = 6.2;
    const { glyphs, width } = layoutText(THREE, set, text, size, 0.02);
    const geos = [];
    for (const g of glyphs) {
      const geo = new THREE.ExtrudeGeometry(g.shapes, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 7 });
      geo.translate(g.x - width / 2, 0, -0.9);
      geos.push(geo);
    }
    const merged = mergeGeometries(geos);
    const mesh = new THREE.Mesh(merged, this.numMat);
    const mirror = new THREE.Mesh(merged, this.numMirrorMat);
    mesh.renderOrder = 3;
    mirror.renderOrder = 2;
    mirror.frustumCulled = false;
    merged.computeBoundingBox();
    const h = merged.boundingBox.max.y;
    const g = new THREE.Group();
    g.add(mesh, mirror);
    g.userData.h = h;
    g.visible = false;
    this.numeral.add(g);
    this.numeralCache.set(text, g);
    return g;
  }

  buildDust() {
    const n = 260;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 18;
      pos[i * 3 + 1] = Math.random() * 6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 9 + 0.5;
      seed[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const s = this.shared;
    this.dustMat = new THREE.ShaderMaterial({
      vertexShader: dustVert, fragmentShader: dustFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: s.uTime, uSize: { value: 60 }, uColor: { value: new THREE.Vector3(1, 0.8, 0.6) }, uAmount: { value: 0.5 }, uBeamOn: s.uBeamOn, uBeam: s.uBeam, uBeamCol: s.uBeamCol, uHeadPos: { value: new THREE.Vector3(0, -10, 0) } },
    });
    this.dust = new THREE.Points(geo, this.dustMat);
    this.dust.renderOrder = 5;
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  buildBeam() {
    const geo = new THREE.PlaneGeometry(7, 2.4);
    geo.translate(3.5, 0, 0);
    this.beam = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      vertexShader: uvVert, fragmentShader: beamFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Vector3(1.0, 0.94, 0.82) }, uAmount: { value: 0 }, uTime: this.shared.uTime },
    }));
    this.beam.renderOrder = 6;
    this.beam.visible = false;
    this.scene.add(this.beam);
  }

  // ------------------------------------------------------------------ layout and camera
  resize() {
    if (!this.renderer) return;
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const name = w / h < 0.82 ? 'upright' : 'wide';
    if (name !== this.layoutName) {
      this.layoutName = name;
      this.L = LAYOUT[name];
      this.slotPos = this.L.slots.map(([x, z]) => new THREE.Vector3(x, 0, z));
      this.slots.forEach((g, i) => {
        g.position.copy(this.slotPos[i]);
        g.rotation.y = name === 'upright' ? -0.18 : -0.32;
      });
      if (this.allParked) this.placeAllParked();
    }
    this.fit();
    this.dirtyNames = true;
  }

  /** Step back until every bike and its name fits between the heading and the bottom edge. */
  fit() {
    const L = this.L;
    const cam = this.camera;
    cam.clearViewOffset();
    cam.fov = L.fov;
    const aspect = this.size.w / this.size.h;
    const look = new THREE.Vector3(...L.look);
    const dir = new THREE.Vector3(...L.pos).sub(look);
    let dist = dir.length();
    dir.normalize();
    const top = this.headingShare ?? 0.24;
    const bottom = this.namesShare ?? 0.06;
    // near enough to fill the width
    const tanH = Math.tan(THREE.MathUtils.degToRad(L.fov / 2)) * aspect;
    dist = Math.max(this.layoutName === 'upright' ? 8 : 11.5, (L.halfWidth * 1.04) / tanH);
    const probe = [];
    this.slotPos.forEach((p) => {
      probe.push(new THREE.Vector3(p.x - 1.5, 2.1, p.z), new THREE.Vector3(p.x + 1.5, 2.1, p.z), new THREE.Vector3(p.x, -0.35, p.z + 0.3));
    });
    for (let i = 0; i < 40; i++) {
      cam.position.copy(look).addScaledVector(dir, dist);
      cam.lookAt(look);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      let minY = 1;
      let maxY = -1;
      let minX = 1;
      let maxX = -1;
      for (const p of probe) {
        const v = p.clone().project(cam);
        minY = Math.min(minY, v.y);
        maxY = Math.max(maxY, v.y);
        minX = Math.min(minX, v.x);
        maxX = Math.max(maxX, v.x);
      }
      const fitsY = maxY <= 1 - top * 2 && minY >= -1 + bottom * 2 + 0.1;
      const fitsX = minX >= -0.98 && maxX <= 0.98;
      if (fitsY && fitsX) {
        // wide screens: the line-up stands on the bottom edge; upright: in the middle of the free space
        const lowest = -1 + bottom * 2 + 0.1;
        if (this.layoutName === 'wide') this.lineupShift = (lowest - minY) * 0.5;
        else this.lineupShift = (((1 - top * 2) + lowest) / 2 - (maxY + minY) / 2) * 0.5;
        break;
      }
      dist *= 1.03;
    }
    this.lineupPos = cam.position.clone();
    this.lineupLook = look;
    this.lineupShift = this.lineupShift || 0;
  }

  setFrame({ headingShare, namesShare, panelShare }) {
    if (headingShare != null) this.headingShare = headingShare;
    if (namesShare != null) this.namesShare = namesShare;
    if (panelShare != null) this.panelShare = panelShare;
    if (this.renderer) this.fit();
  }

  // ------------------------------------------------------------------ arrival
  resetArrival() {
    this.arrivalStart = null;
    this.allParked = false;
    this.bikes?.forEach((b) => { b.parked = false; });
    this.onParked?.(false);
  }

  /** Plan the ride-in: each bike from just outside the left edge to its slot. */
  arrive() {
    if (!this.bikes || this.arrivalStart != null || this.allParked) return;
    let prevStop = -Infinity;
    this.bikes.forEach((b) => {
      const slot = this.slotPos[b.slot];
      const left = this.leftEdgeAt(slot.z) - 1.8;
      const d = slot.x - left;
      b.travel = d;
      b.stopTime = Math.max(timeFor(d), prevStop + GAP);
      prevStop = b.stopTime;
    });
    this.arrivalStart = performance.now() / 1000;
  }

  leftEdgeAt(z) {
    const cam = this.camera;
    const v = new THREE.Vector3(-1, -0.2, 0.5).unproject(cam);
    const dir = v.sub(cam.position).normalize();
    // walk the ray to the plane of this z
    const t = (z - cam.position.z) / dir.z;
    return cam.position.x + dir.x * t;
  }

  placeAllParked() {
    this.bikes?.forEach((b) => { b.parked = true; });
    this.allParked = true;
    this.arrivalStart = null;
    this.onParked?.(true);
  }

  // ------------------------------------------------------------------ interaction
  setHover(id) { this.hover = id; }
  setPointer(x, y) { this.pointer.set(x, y); }
  drag(dx) { this.dragGoal = Math.max(-2.6, Math.min(2.6, this.dragGoal + dx)); }

  open(id, instant) {
    const b = this.bikes?.find((v) => v.d.id === id);
    if (!b) return;
    if (!this.allParked) this.placeAllParked();
    this.chosen = b;
    this.dragGoal = 0;
    this.setLook('studio');
    this.setFinish(b.d.photoFinish);
    this.numeral.children.forEach((c) => { c.visible = false; });
    this.currentNumeral = this.numeralMesh(b.d.numeral);
    this.currentNumeral.visible = true;
    this.tweenFocus(1, instant ? 0 : 1.2);
  }

  close() {
    if (!this.chosen) return;
    this.tweenFocus(0, 1.0);
    this.dragGoal = 0;
    this.setLook('lineup');
    // back in the line-up every bike wears its own photo finish
    this.setFinish(this.chosen.d.photoFinish);
  }

  tweenFocus(to, dur) {
    this.focusFrom = this.focus;
    this.focusTo = to;
    this.focusDur = dur;
    this.focusT = dur === 0 ? 1 : 0;
    if (dur === 0) this.focus = to;
  }

  setLook(name) {
    this.lookName = name;
  }

  setFinish(id) {
    const b = this.chosen;
    if (!b) return;
    const f = this.finishes.find((v) => v.id === id) || this.finishes[0];
    b.finish.target = f.id;
    const isPhoto = f.id === b.d.photoFinish;
    b.finish.goal = {
      amt: isPhoto ? 0 : 1,
      orange: srgb(f.orange), panel: srgb(f.panel), trim: srgb(f.trim),
    };
    if (b.finish.amt < 0.02) {
      // from the photo's own finish: colours jump, the amount fades in
      b.finish.orange.copy(b.finish.goal.orange);
      b.finish.panel.copy(b.finish.goal.panel);
      b.finish.trim.copy(b.finish.goal.trim);
    }
    // the numeral stands out from the paint: orange behind a pale bike, pale behind an orange one
    const orangey = f.id === 'factory-orange' || (isPhoto && b.d.photoFinish === 'factory-orange');
    this.numGoal = orangey ? new THREE.Vector3(0.72, 0.71, 0.69) : new THREE.Vector3(1.0, 0.33, 0.02);
  }

  // ------------------------------------------------------------------ the frame
  warm() {
    // one hidden frame of every view: line-up, configurator, a repainted bike, night with its beam
    const b = this.bikes[1];
    this.chosen = b;
    this.currentNumeral = this.numeralMesh(b.d.numeral);
    this.currentNumeral.visible = true;
    b.own.uFinishAmt.value = 1;
    this.bikes[2].own.uFinishAmt.value = 1;
    this.focus = 1;
    this.look = cloneLook(LOOK_VALUES.night);
    this.applyLook();
    this.beam.visible = true;
    this.update(0.016, true);
    this.renderer.render(this.scene, this.camera);
    this.focus = 0;
    this.chosen = null;
    this.currentNumeral.visible = false;
    b.own.uFinishAmt.value = 0;
    this.bikes[2].own.uFinishAmt.value = 0;
    this.look = cloneLook(LOOK_VALUES.lineup);
    this.applyLook();
    this.update(0.016, true);
    this.renderer.render(this.scene, this.camera);
  }

  applyLook() {
    const l = this.look;
    const s = this.shared;
    s.uKeyDir.value.set(...l.keyDir);
    s.uKeyCol.value.set(...l.keyCol);
    s.uFill.value.set(...l.fill);
    s.uBounce.value.set(...l.bounce);
    s.uRimCol.value.set(...l.rimCol);
    s.uStripCol.value.set(...l.stripCol);
    s.uKeySoft.value = l.keySoft;
    s.uRimSide.value = l.rimSide;
    s.uWallLow.value.set(...l.wallLow);
    s.uWallMid.value.set(...l.wallMid);
    s.uWallHigh.value.set(...l.wallHigh);
    s.uSpotCol.value.set(...l.spotCol);
    s.uSpot.value.set(...l.spot);
    s.uSlatSide.value = l.slatSide;
    s.uPoolCol.value.set(...l.poolCol);
    s.uPool.value.set(...l.pool);
    s.uFog.value.set(...l.fog);
    s.uWet.value = l.wet;
    s.uRails.value = l.rails;
    s.uRailCol.value.set(...l.railCol);
    s.uShadowDir.value.set(...l.shadowDir);
    s.uShadowLen.value = l.shadowLen;
    s.uShadowLevel.value = l.shadowLevel;
    this.railMat.color.setRGB(l.railCol[0] * l.rails, l.railCol[1] * l.rails, l.railCol[2] * l.rails, THREE.LinearSRGBColorSpace);
    this.rails.visible = l.rails > 0.03;
    this.renderer.setClearColor(new THREE.Color().setRGB(...l.fog, THREE.LinearSRGBColorSpace));
    if (this.numU) {
      this.numU.uSky.value.set(...l.numSky);
      this.numU.uGround.value.set(...l.numGround);
      this.numU.uEdge.value.set(...l.numEdge);
      this.numU.uWash.value.set(...l.numWash);
      this.numU.uGlow.value = l.numGlow;
      this.glowPlane.material.uniforms.uAmount.value = l.numGlow * this.focus;
    }
    this.dustMat.uniforms.uAmount.value = l.dust;
    const lum = 0.25 + Math.max(l.keyCol[0], l.keyCol[1], l.keyCol[2]) * 0.55;
    this.slotMat.opacity = Math.min(0.75, lum) * (1 - this.focus);
  }

  update(dt, force = false) {
    this.time += dt;
    const t = this.time;
    const s = this.shared;
    s.uTime.value = t;
    s.uStrip.value = ((t * 0.085) % 1.7) - 0.35;

    // focus: line-up 0, configurator 1 (eased over 1.2 s in, 1 s out)
    const nowS = performance.now() / 1000;
    const realDt = Math.min(0.12, this.lastUpdate ? nowS - this.lastUpdate : dt);
    this.lastUpdate = nowS;
    if (this.focusT < 1) {
      this.focusT = Math.min(1, this.focusT + realDt / this.focusDur);
      this.focus = this.focusFrom + (this.focusTo - this.focusFrom) * easeOut(this.focusT);
      if (this.focusT >= 1 && this.focusTo === 0) {
        this.chosen = null;
        if (this.currentNumeral) this.currentNumeral.visible = false;
      }
    }
    const f = this.focus;

    // lighting glides to the chosen look
    const target = LOOK_VALUES[this.lookName];
    glideLook(this.look, target, k(5, dt));
    this.applyLook();

    // camera
    const L = this.L;
    this.dragX += (this.dragGoal - this.dragX) * k(8, dt);
    this.swayX += (this.pointer.x - this.swayX) * k(3, dt);
    this.swayY += (this.pointer.y - this.swayY) * k(3, dt);
    const cPos = new THREE.Vector3(...L.config.pos);
    const cLook = new THREE.Vector3(...L.config.look);
    const base = this.lineupPos.clone().lerp(cPos, f);
    const look = this.lineupLook.clone().lerp(cLook, f);
    s.uRestCam.value.copy(base);
    const cam = this.camera;
    cam.position.copy(base);
    cam.position.x += this.swayX * 0.18 * (1 - f * 0.5) + this.dragX * f;
    cam.position.y += this.swayY * 0.1;
    cam.lookAt(look);
    // keep the configurator bike clear of the panel; centre the line-up group in the free space
    const W = this.size.w;
    const H = this.size.h;
    let ox = 0;
    let oy = 0;
    if (this.layoutName === 'wide') ox = (W * this.panelShare * 0.5) * f;
    else oy = H * 0.24 * f;
    oy += H * this.lineupShift * (1 - f);
    if (Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5) cam.setViewOffset(W, H, ox, oy, W, H);
    else cam.clearViewOffset();
    cam.updateMatrixWorld();

    // bikes
    // the ride-in runs on the clock, not on frames, so a slow device still finishes on time
    const arrT = this.arrivalStart == null ? null : performance.now() / 1000 - this.arrivalStart;
    let parkedCount = 0;
    const hovering = this.hover && f < 0.5;
    this.hoverAny += ((hovering ? 1 : 0) - this.hoverAny) * k(8, dt);
    for (const b of this.bikes) {
      const slot = this.slotPos[b.slot];
      let x = slot.x;
      let z = slot.z;
      let pitch = 0;
      let blur = 0;
      let head = 0;
      let visible = true;
      if (!b.parked) {
        if (arrT == null) {
          visible = false;
        } else {
          const left = b.stopTime - arrT;
          if (left > 0) {
            const dl = distanceLeft(left);
            if (dl > b.travel + 0.5) visible = false;
            x = slot.x - dl;
            z = slot.z + 0.35 * smooth(0, 5, dl);
            const speed = left > BRAKING ? SPEED : (SPEED * left) / BRAKING;
            blur = (speed / SPEED) * 0.016;
            head = 1;
            pitch = left < BRAKING ? -0.026 * smooth(0, 0.22, BRAKING - left) : 0;
          } else {
            const since = -left;
            pitch = -0.026 * Math.exp(-5 * since) * Math.cos(10 * since);
            head = Math.max(0, 1 - since * 1.5);
            if (since > 1.4) b.parked = true;
          }
        }
      }
      if (b.parked) parkedCount++;
      // hover: rolls forward a little, headlight on; the others dim to half
      const isHover = hovering && this.hover === b.d.id;
      b.hov += ((isHover ? 1 : 0) - b.hov) * k(7, dt);
      x += 0.22 * b.hov;
      z += 0.3 * b.hov;
      head = Math.max(head, b.hov);
      let fade = 1;
      let dim = this.hoverAny * (1 - b.hov) * (isHover ? 0 : 1);
      if (this.chosen) {
        if (b === this.chosen) {
          const at = L.config.at;
          x += (at[0] - x) * f;
          z += (at[2] - z) * f;
          dim *= 1 - f;
          head = Math.max(head, this.look.head * f);
        } else {
          const side = slot.x - (this.slotPos[this.chosen.slot].x) >= 0 ? 1 : -1;
          x += side * 12 * f;
          fade = 1 - smooth(0.0, 0.6, f);
        }
      }
      b.root.position.set(x, 0, z);
      b.pivot.rotation.z = pitch;
      b.root.visible = visible && fade > 0.01;
      b.own.uBlur.value = blur;
      b.own.uDim.value = dim;
      b.own.uFade.value = fade;
      b.own.uHeadOn.value = head;
      b.glow.material.opacity = head * 0.9;
      b.x = x;
      b.z = z;
      // finish glides
      if (b.finish.goal) {
        const g = b.finish.goal;
        const kk = k(6, dt);
        b.finish.amt += (g.amt - b.finish.amt) * kk;
        b.finish.orange.lerp(g.orange, kk);
        b.finish.panel.lerp(g.panel, kk);
        b.finish.trim.lerp(g.trim, kk);
        if (b.finish.amt < 0.001 && g.amt === 0) b.finish.amt = 0;
        b.own.uFinishAmt.value = b.finish.amt;
        b.own.uOrangeCol.value.copy(b.finish.orange);
        b.own.uPanelCol.value.copy(b.finish.panel);
        b.own.uTrimCol.value.copy(b.finish.trim);
      }
    }
    if (!this.allParked && parkedCount === this.bikes.length) {
      this.allParked = true;
      this.onParked?.(true);
    }
    this.slots.forEach((g) => { g.visible = f < 0.98; });

    // numeral rises out of the floor behind the chosen bike, its reflection comes the other way
    if (this.currentNumeral) {
      const h = this.currentNumeral.userData.h;
      this.currentNumeral.position.y = -(1 - f) * (h + 0.2);
      if (this.numGoal) this.numU.uColor.value.lerp(this.numGoal, k(5, dt));
      this.numU.uFade.value = 1;
    }
    this.glowPlane.visible = f > 0.01 && this.look.numGlow > 0.01;

    // headlight beam at night: along the line the tyres draw, ahead of the front wheel
    const cb = this.chosen;
    const beamAmt = cb ? this.look.beam * f : 0;
    s.uBeamOn.value = beamAmt;
    this.beam.visible = beamAmt > 0.01;
    if (cb) {
      const hp = cb.head.clone();
      cb.mesh.localToWorld(hp);
      this.beam.position.copy(hp).add(new THREE.Vector3(0.05, 0, 0.1));
      this.beam.material.uniforms.uAmount.value = beamAmt;
      s.uBeam.value.set(cb.x + 1.1, cb.z, 1, 6);
      this.dustMat.uniforms.uHeadPos.value.copy(hp);
    }

    // names follow the bikes all the way back from the configurator, so they are never stale
    if (f < 0.999 || force) this.projectNames();
  }

  projectNames() {
    if (!this.onNames) return;
    const W = this.size.w;
    const H = this.size.h;
    const out = [];
    const v = new THREE.Vector3();
    for (const b of this.bikes) {
      // the middle of each bike: boxes of neighbours no longer overlap
      const hw = b.width * 0.3;
      const top = b.height * 0.78;
      let minX = 1e9;
      let maxX = -1e9;
      let minY = 1e9;
      let maxY = -1e9;
      for (const [px, py] of [[-hw, 0], [hw, 0], [-hw, top], [hw, top], [0, -0.05]]) {
        v.set(b.x + px, py, b.z).project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * W;
        const sy = (-v.y * 0.5 + 0.5) * H;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy);
        maxY = Math.max(maxY, sy);
      }
      out.push({ id: b.d.id, x: minX, y: minY, w: maxX - minX, h: maxY - minY, z: b.z, visible: b.root.visible });
    }
    const key = out.map((o) => `${o.x | 0},${o.y | 0},${o.w | 0},${o.visible}`).join('|');
    if (key !== this.lastNamesKey) {
      this.lastNamesKey = key;
      this.onNames(out);
    }
  }

  frame(dt) {
    if (!this.ready || !this.active) return;
    const t0 = performance.now();
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    if (this.lastFrameAt) {
      if (this.dpr.frame(t0 - this.lastFrameAt)) this.resize();
    }
    this.lastFrameAt = t0;
  }

  setActive(on) {
    this.active = on;
    if (!on) this.lastFrameAt = 0;
  }

  dispose() {
    this.disposed = true;
    if (!this.scene) return;
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => {
          Object.values(m.uniforms || {}).forEach((u) => u.value?.isTexture && u.value.dispose());
          m.map?.dispose();
          m.dispose();
        });
      }
    });
    this.renderer?.dispose();
  }
}

/** Merge geometries that share the same attributes (no import of the examples folder). */
function mergeGeometries(geos) {
  let count = 0;
  geos.forEach((g) => { count += g.index ? g.index.count : g.attributes.position.count; });
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of geos) {
    const gg = g.index ? g.toNonIndexed() : g;
    pos.set(gg.attributes.position.array, o * 3);
    if (!gg.attributes.normal) gg.computeVertexNormals();
    nor.set(gg.attributes.normal.array, o * 3);
    o += gg.attributes.position.count;
    gg.dispose();
    g.dispose();
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return m;
}
