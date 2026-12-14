// Glyph outlines (from tools/fonts.py) turned into three.js shapes for 3D lettering.
let glyphData = null;

export function loadGlyphs() {
  if (!glyphData) glyphData = fetch('/media/glyphs.json').then((r) => r.json());
  return glyphData;
}

/** Returns [{ ch, shapes, x, adv }] laid out left to right, and the total width, in units. */
export function layoutText(THREE, set, text, size, tracking = 0) {
  const s = size / set.upm;
  const out = [];
  let x = 0;
  for (const ch of text) {
    const g = set.glyphs[ch];
    if (!g) {
      x += set.upm * 0.28 * s + tracking * size;
      continue;
    }
    const path = new THREE.ShapePath();
    for (const c of g.cmds) {
      if (c[0] === 'M') path.moveTo(c[1] * s, c[2] * s);
      else if (c[0] === 'L') path.lineTo(c[1] * s, c[2] * s);
      else if (c[0] === 'Q') path.quadraticCurveTo(c[1] * s, c[2] * s, c[3] * s, c[4] * s);
      else if (c[0] === 'C') path.bezierCurveTo(c[1] * s, c[2] * s, c[3] * s, c[4] * s, c[5] * s, c[6] * s);
    }
    out.push({ ch, shapes: path.toShapes(), x, adv: g.adv * s });
    x += g.adv * s + tracking * size;
  }
  return { glyphs: out, width: Math.max(0, x - tracking * size) };
}
