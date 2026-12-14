// The gallery corridor (pseudocode 16) and the walk through it (pseudocode 17).
// Everything is placed by "metres along the line" and "left or right".
export const S_MIN = -8;
export const S_MAX = 72;
export const STEP = 0.1;
export const WALL = 4;
export const LEDGE_Y = 2.95;
export const CEIL_Y = 3.75;
export const EYE = 1.62;

export const ROOM_DOORS = [
  { id: 'dirt', s: 0 },
  { id: 'track', s: 18 },
  { id: 'street', s: 36 },
  { id: 'trust', s: 54 },
];

export const heading = (s) => -0.85 * Math.sin((2 * Math.PI * Math.min(s, 60)) / 48);

/** Table of positions every 10 cm along the centre line. */
export function buildLine() {
  const n = Math.round((S_MAX - S_MIN) / STEP) + 1;
  const x = new Float32Array(n);
  const z = new Float32Array(n);
  const h = new Float32Array(n);
  let px = 0;
  let pz = 0;
  // integrate from s = 0 both ways so that s = 0 sits at the origin
  const i0 = Math.round(-S_MIN / STEP);
  x[i0] = 0;
  z[i0] = 0;
  h[i0] = heading(0);
  for (let i = i0 + 1; i < n; i++) {
    const s = S_MIN + (i - 0.5) * STEP;
    const hh = heading(s);
    px += Math.sin(hh) * STEP;
    pz -= Math.cos(hh) * STEP;
    x[i] = px;
    z[i] = pz;
    h[i] = heading(S_MIN + i * STEP);
  }
  px = 0;
  pz = 0;
  for (let i = i0 - 1; i >= 0; i--) {
    const s = S_MIN + (i + 0.5) * STEP;
    const hh = heading(s);
    px -= Math.sin(hh) * STEP;
    pz += Math.cos(hh) * STEP;
    x[i] = px;
    z[i] = pz;
    h[i] = heading(S_MIN + i * STEP);
  }
  const line = { n, x, z, h };
  line.at = (s, side = 0) => {
    const f = Math.min(n - 1.001, Math.max(0, (s - S_MIN) / STEP));
    const i = Math.floor(f);
    const t = f - i;
    const cx = x[i] + (x[i + 1] - x[i]) * t;
    const cz = z[i] + (z[i + 1] - z[i]) * t;
    const hh = h[i] + (h[i + 1] - h[i]) * t;
    return { x: cx + Math.cos(hh) * side, z: cz + Math.sin(hh) * side, h: hh };
  };
  // wall length along each side, for murals and lettering (outside of a bend is longer)
  line.wallLen = {};
  for (const side of [-WALL, WALL]) {
    const L = new Float32Array(n);
    let acc = 0;
    let prev = line.at(S_MIN, side);
    for (let i = 1; i < n; i++) {
      const p = line.at(S_MIN + i * STEP, side);
      acc += Math.hypot(p.x - prev.x, p.z - prev.z);
      L[i] = acc;
      prev = p;
    }
    line.wallLen[side] = L;
  }
  line.lenAt = (s, side) => {
    const L = line.wallLen[side];
    const f = Math.min(n - 1.001, Math.max(0, (s - S_MIN) / STEP));
    const i = Math.floor(f);
    return L[i] + (L[i + 1] - L[i]) * (f - i);
  };
  line.sAtLen = (len, side) => {
    const L = line.wallLen[side];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (L[mid] < len) lo = mid;
      else hi = mid;
    }
    const t = (len - L[lo]) / Math.max(1e-6, L[hi] - L[lo]);
    return S_MIN + (lo + t) * STEP;
  };
  return line;
}

/** Facing the corridor from a wall: rotation about y for an object on side sign σ. */
export const inwardYaw = (h, sign) => -sign * (Math.PI / 2) - h;

const bell = (d, r) => Math.exp(-(d * d) / (r * r));

function gaussian(arr, sigma) {
  const r = Math.ceil(sigma * 3);
  const k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let acc = 0;
    let w = 0;
    for (let j = -r; j <= r; j++) {
      // reflect at the ends so both ends stay in place
      let m = i + j;
      if (m < 0) m = -m;
      if (m >= arr.length) m = 2 * arr.length - 2 - m;
      acc += arr[m] * k[j + r];
      w += k[j + r];
    }
    out[i] = acc / w;
  }
  out[0] = arr[0];
  out[arr.length - 1] = arr[arr.length - 1];
  return out;
}

/**
 * Work out the whole walk once: for every 10 cm, where the eye stands (side) and where it
 * looks (turn, nod). Things worth a glance pull the look; the eye steps away from the wall
 * it looks at. Then blur strongly. While walking, only look the values up.
 */
export function planWalk(line, things, { start, end, upright = false }) {
  const n = Math.round((end - start) / STEP) + 1;
  const turn = new Float32Array(n);
  const nod = new Float32Array(n);
  const side = new Float32Array(n);
  const ahead = upright ? 4.6 : 3.0;
  const pull = upright ? 1.0 : 0.62;
  const minImp = upright ? 1.0 : 0;
  const list = things.filter((t) => t.importance >= minImp);
  for (let i = 0; i < n; i++) {
    const s = start + i * STEP;
    const me = line.at(s);
    const fade = 1 - Math.min(1, Math.max(0, (s - (end - 9)) / 7));
    let wsum = 0;
    let tx = 0;
    let tz = 0;
    let tnod = 0;
    let tside = 0;
    for (const t of list) {
      const w = bell(t.s - s - ahead, upright ? 3.2 : 2.6) * t.importance * fade;
      if (w < 1e-4) continue;
      const p = line.at(t.s, t.side);
      wsum += w;
      tx += p.x * w;
      tz += p.z * w;
      tnod += (t.nod || 0) * w;
      tside += -Math.sign(t.side) * w;
    }
    if (wsum > 1e-4) {
      tx /= wsum;
      tz /= wsum;
      const dx = tx - me.x;
      const dz = tz - me.z;
      const want = Math.atan2(dx, -dz);
      let d = want - me.h;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const amt = Math.min(1, wsum) * pull;
      turn[i] = d * amt;
      nod[i] = (tnod / wsum) * Math.min(1, wsum);
      side[i] = Math.max(-1.1, Math.min(1.1, (tside / Math.max(1, wsum)) * 0.9));
    }
  }
  const sig = 1.6 / STEP;
  return { start, end, n, turn: gaussian(turn, sig), nod: gaussian(nod, sig), side: gaussian(side, sig) };
}

export function lookup(arr, start, s) {
  const f = Math.min(arr.length - 1.001, Math.max(0, (s - start) / STEP));
  const i = Math.floor(f);
  return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
}
