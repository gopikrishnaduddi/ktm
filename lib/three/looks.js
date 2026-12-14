// Lighting looks (prompt 12, pseudocode 13). Not filters: complete set-ups that list the
// same values, and the scene glides from one list to the other value by value.
// Colours are linear RGB.

const C = (hex, k = 1) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => {
    const s = v / 255;
    return (s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)) * k;
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
};

export const LOOK_VALUES = {
  // the line-up before a bike is opened: dark hall, slats washed in orange
  lineup: {
    keyCol: C('#fff0e2', 1.05), keyDir: [-0.35, 0.8, 0.6], keySoft: 0.6,
    fill: C('#3a2a22', 0.55), bounce: C('#4a2412', 0.5),
    rimCol: C('#ff8a3a', 0.85), rimSide: 1,
    stripCol: C('#ffd9b8', 0.55),
    head: 0, beam: 0,
    wallLow: C('#2a0e03', 0.9), wallMid: C('#6e2606', 0.9), wallHigh: C('#0c0401'),
    spot: [0, 2.4, 7.5], spotCol: C('#d0560f', 0.55),
    slatSide: 0.35, rails: 0, railCol: C('#ffe2c4'),
    poolCol: C('#7a3c18', 0.7), pool: [0, 0.5, 9.0], wet: 0.6,
    shadowDir: [0.25, -0.55], shadowLen: 0.32, shadowLevel: 0.78,
    numSky: C('#ffffff', 0.9), numGround: C('#3a2a20', 0.4), numEdge: C('#ffd2a0', 0.6), numWash: C('#ffffff', 0.4), numGlow: 0,
    fog: C('#0d0705'), dust: 0.55,
  },
  studio: {
    keyCol: C('#ffffff', 1.2), keyDir: [0.0, 1.0, 0.45], keySoft: 0.75,
    fill: C('#b8b8bc', 0.42), bounce: C('#bdbdbd', 0.28),
    rimCol: C('#e8eef8', 0.35), rimSide: -1,
    stripCol: C('#ffffff', 0.75),
    head: 0, beam: 0,
    wallLow: C('#3a3a3d', 0.8), wallMid: C('#7c7c80', 0.8), wallHigh: C('#4a4a4e', 0.8),
    spot: [0, 6.0, 9.0], spotCol: C('#ffffff', 0.22),
    slatSide: 0, rails: 1.0, railCol: C('#ffffff', 1.4),
    poolCol: C('#ffffff', 0.55), pool: [0, 0.4, 7.0], wet: 0.55,
    shadowDir: [0.0, 0.32], shadowLen: 0.16, shadowLevel: 0.62,
    numSky: C('#ffffff', 1.0), numGround: C('#6a6a6a', 0.6), numEdge: C('#ffffff', 0.5), numWash: C('#ffffff', 0.55), numGlow: 0,
    fog: C('#2a2a2c'), dust: 0.35,
  },
  sunset: {
    keyCol: C('#ffab5c', 1.55), keyDir: [1.0, 0.32, 0.38], keySoft: 0.25,
    fill: C('#4a2c6e', 0.55), bounce: C('#6a3a1c', 0.35),
    rimCol: C('#ffc070', 1.1), rimSide: 1,
    stripCol: C('#ffd39a', 0.5),
    head: 0, beam: 0,
    wallLow: C('#2a1430'), wallMid: C('#a5502a'), wallHigh: C('#2c1840'),
    spot: [6.5, 2.4, 6.5], spotCol: C('#ffb460', 1.15),
    slatSide: 1, rails: 0, railCol: C('#ffe2c4'),
    poolCol: C('#ff9a40', 0.8), pool: [3.5, 0.8, 6.5], wet: 0.8,
    shadowDir: [-1.0, 0.28], shadowLen: 1.5, shadowLevel: 0.82,
    numSky: C('#8a62b8', 0.8), numGround: C('#3a1a10', 0.5), numEdge: C('#ffc070', 1.0), numWash: C('#ffa050', 1.1), numGlow: 0,
    fog: C('#1a0e1c'), dust: 0.75,
  },
  night: {
    keyCol: C('#7f9cff', 0.65), keyDir: [0.0, 1.0, 0.2], keySoft: 0.5,
    fill: C('#0e1430', 0.5), bounce: C('#0a1020', 0.3),
    rimCol: C('#6a8cff', 0.9), rimSide: -1,
    stripCol: C('#9fb8ff', 0.45),
    head: 1, beam: 1,
    wallLow: C('#03050c'), wallMid: C('#0c1430'), wallHigh: C('#04060e'),
    spot: [0, 3.0, 7.0], spotCol: C('#1a2a6a', 0.5),
    slatSide: 0, rails: 1.1, railCol: C('#4f7bff', 1.6),
    poolCol: C('#2a3c8a', 0.35), pool: [0, 0.5, 6.0], wet: 1.0,
    shadowDir: [0.0, 0.25], shadowLen: 0.2, shadowLevel: 0.5,
    numSky: C('#1a2450', 0.5), numGround: C('#05060c', 0.3), numEdge: C('#5a7cff', 0.8), numWash: C('#3a4c90', 0.3), numGlow: 1,
    fog: C('#03040a'), dust: 0.45,
  },
};

/** Deep copy so a look can be glided in place. */
export const cloneLook = (l) => JSON.parse(JSON.stringify(l));

/** current = current + (target - current) * k, value by value. Returns how much moved. */
export function glideLook(cur, target, k) {
  let moved = 0;
  for (const key in target) {
    const t = target[key];
    if (Array.isArray(t)) {
      const c = cur[key];
      for (let i = 0; i < t.length; i++) {
        const d = (t[i] - c[i]) * k;
        c[i] += d;
        moved += Math.abs(d);
      }
    } else {
      const d = (t - cur[key]) * k;
      cur[key] += d;
      moved += Math.abs(d);
    }
  }
  return moved;
}
