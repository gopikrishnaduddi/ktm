// Painted textures for the gallery: murals, race-poster room cards, caption plates, name plates.
// The light is already in the colours.
const ORANGE = '#ff6a00';
const INK = '#141416';
const WHITE = '#f4f2ee';
const NARROW = '"Saira Canvas Narrow", "Arial Narrow", sans-serif';
const BODY = '"Saira Canvas", Arial, sans-serif';

export async function loadPaintFonts() {
  if (!document.fonts) return;
  await Promise.all([document.fonts.load(`64px ${NARROW}`), document.fonts.load(`32px ${BODY}`)]);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function rand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One room's mural for one wall. len = wall length in metres. v runs from the floor (0) to 2.85 m. */
export function paintMural(room, len, { promises = [], seed = 1, maxW = 2048 } = {}) {
  const pxm = Math.min(120, maxW / len);
  const W = Math.round(len * pxm);
  const H = 512;
  const [c, g] = canvas(W, H);
  const y = (m) => H - (m / 2.85) * H; // metres above the floor -> pixels
  const r = rand(seed);
  g.fillStyle = WHITE;
  g.fillRect(0, 0, W, H);
  // soft painted light: brighter up near the ledge
  const lg = g.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, 'rgba(255,255,255,0.6)');
  lg.addColorStop(1, 'rgba(0,0,0,0.06)');
  g.fillStyle = lg;
  g.fillRect(0, 0, W, H);

  if (room === 'dirt') {
    // contour lines in the sky
    g.strokeStyle = 'rgba(255,106,0,0.35)';
    g.lineWidth = 2;
    for (let k = 0; k < 7; k++) {
      g.beginPath();
      const base = y(1.9 + k * 0.11);
      const ph = r() * 10;
      for (let x = 0; x <= W; x += 12) {
        const yy = base + Math.sin(x / (pxm * 3.1) + ph) * 14 + Math.sin(x / (pxm * 1.3) + ph * 2) * 6;
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    // layers of orange mountains
    const layers = [['#ffd3ad', 1.75, 0.55], ['#ffa25a', 1.45, 0.5], ['#ff7a1a', 1.05, 0.42], [ORANGE, 0.62, 0.3]];
    layers.forEach(([col, top, amp], li) => {
      g.beginPath();
      g.moveTo(0, H);
      const ph = r() * 20;
      for (let x = 0; x <= W; x += 8) {
        const m = x / pxm;
        const ridge = Math.abs(Math.sin(m * 0.42 + ph)) * 0.6 + Math.abs(Math.sin(m * 1.13 + ph * 1.7)) * 0.3 + Math.sin(m * 3.7 + ph) * 0.06;
        g.lineTo(x, y(top - amp + ridge * amp));
      }
      g.lineTo(W, H);
      g.closePath();
      g.fillStyle = col;
      g.fill();
      // strata lines
      g.strokeStyle = `rgba(160,50,0,${0.12 + li * 0.04})`;
      g.lineWidth = 2;
      for (let k = 1; k < 3; k++) {
        g.beginPath();
        for (let x = 0; x <= W; x += 10) {
          const m = x / pxm;
          const yy = y(top - amp * (1 + k * 0.45)) + Math.sin(m * 0.8 + ph + k) * 8;
          if (x === 0) g.moveTo(x, yy);
          else g.lineTo(x, yy);
        }
        g.stroke();
      }
    });
  } else if (room === 'track') {
    // sweeping racing stripes in orange and ink
    const stripes = [[ORANGE, 0.5, 0.0], [INK, 0.16, 0.42], [ORANGE, 0.1, 0.66], ['#ffb27a', 0.06, 0.84]];
    stripes.forEach(([col, thick, off]) => {
      g.beginPath();
      const pts = [];
      for (let x = 0; x <= W + 8; x += 8) {
        const m = x / pxm;
        pts.push([x, y(1.15 + off * 0.9 + Math.sin(m * 0.32 + off * 2) * 0.35)]);
      }
      pts.forEach(([x, yy], i) => (i ? g.lineTo(x, yy) : g.moveTo(x, yy)));
      for (let i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0], pts[i][1] + thick * (H / 2.85));
      g.closePath();
      g.fillStyle = col;
      g.fill();
    });
    // a strip of kerb along the bottom
    for (let x = 0; x < W; x += pxm * 0.6) {
      g.fillStyle = (Math.round(x / (pxm * 0.6)) % 2) ? ORANGE : WHITE;
      g.fillRect(x, y(0.22), pxm * 0.6, y(0) - y(0.22));
    }
  } else if (room === 'street') {
    // a city skyline at sunset with lit windows
    const sky = g.createLinearGradient(0, y(2.4), 0, y(0.5));
    sky.addColorStop(0, '#ffe2c2');
    sky.addColorStop(1, '#ff9a52');
    g.fillStyle = sky;
    g.fillRect(0, y(2.4), W, y(0.5) - y(2.4));
    for (let k = 0; k < Math.max(1, Math.floor(len / 9)); k++) {
      const sx = (k + 0.5) * (W / Math.max(1, Math.floor(len / 9)));
      g.fillStyle = 'rgba(255,240,210,0.9)';
      g.beginPath();
      g.arc(sx, y(1.25), pxm * 0.42, 0, Math.PI * 2);
      g.fill();
    }
    let x = 0;
    while (x < W) {
      const bw = pxm * (0.6 + r() * 1.1);
      const bh = 0.55 + r() * 1.35;
      g.fillStyle = r() < 0.5 ? '#e05a10' : '#c94a0a';
      g.fillRect(x, y(bh + 0.35), bw, y(0.35) - y(bh + 0.35));
      g.fillStyle = 'rgba(255,214,140,0.9)';
      for (let wy = bh + 0.25; wy > 0.5; wy -= 0.22) {
        for (let wx = x + pxm * 0.1; wx < x + bw - pxm * 0.12; wx += pxm * 0.2) {
          if (r() < 0.45) g.fillRect(wx, y(wy), pxm * 0.08, pxm * 0.1);
        }
      }
      x += bw + pxm * (0.04 + r() * 0.12);
    }
    g.fillStyle = INK;
    g.fillRect(0, y(0.35), W, y(0) - y(0.35));
  } else if (room === 'trust') {
    g.fillStyle = ORANGE;
    g.fillRect(0, 0, W, H);
    const lg2 = g.createLinearGradient(0, 0, 0, H);
    lg2.addColorStop(0, 'rgba(255,255,255,0.12)');
    lg2.addColorStop(1, 'rgba(0,0,0,0.1)');
    g.fillStyle = lg2;
    g.fillRect(0, 0, W, H);
    // promises painted straight onto the walls
    promises.forEach((p, i) => {
      const cx = ((i + 0.5) / promises.length) * W;
      g.save();
      g.translate(cx, y(1.55));
      g.transform(1, 0, -0.12, 1, 0, 0);
      g.fillStyle = WHITE;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const words = p.text.split(' ');
      const half = Math.ceil(words.length / 2);
      const lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')].filter(Boolean);
      let size = 120;
      g.font = `${size}px ${NARROW}`;
      const maxW = (W / promises.length) * 0.78;
      lines.forEach((l) => {
        while (g.measureText(l.toUpperCase()).width > maxW && size > 40) {
          size -= 4;
          g.font = `${size}px ${NARROW}`;
        }
      });
      lines.forEach((l, li) => g.fillText(l.toUpperCase(), 0, (li - (lines.length - 1) / 2) * size * 0.95));
      g.fillStyle = INK;
      g.fillRect(-maxW / 2, size * lines.length * 0.62, 90, 10);
      g.restore();
    });
  }
  return c;
}

/** A room card like a race poster: two leaning stripes and the room name as large as it fits. */
export function paintPoster(name, line) {
  const [c, g] = canvas(512, 720);
  g.fillStyle = INK;
  g.fillRect(0, 0, 512, 720);
  g.fillStyle = ORANGE;
  g.beginPath();
  g.moveTo(0, 150); g.lineTo(512, 70); g.lineTo(512, 250); g.lineTo(0, 330);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(0, 362); g.lineTo(512, 282); g.lineTo(512, 312); g.lineTo(0, 392);
  g.closePath();
  g.fill();
  g.fillStyle = WHITE;
  g.textBaseline = 'alphabetic';
  let size = 260;
  g.font = `${size}px ${NARROW}`;
  while (g.measureText(name.toUpperCase()).width > 440 && size > 60) {
    size -= 6;
    g.font = `${size}px ${NARROW}`;
  }
  g.save();
  g.translate(36, 610);
  g.transform(1, 0, -0.06, 1, 0, 0);
  g.fillText(name.toUpperCase(), 0, 0);
  g.restore();
  g.font = `30px ${BODY}`;
  g.fillStyle = 'rgba(244,242,238,0.85)';
  g.save();
  g.translate(40, 665);
  g.rotate(-0.05);
  g.fillText(line, 0, 0);
  g.restore();
  return c;
}

/** Leaning caption plate: title and one line. */
export function paintCaption(title, caption) {
  const [c, g] = canvas(1024, 200);
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(24, 0); g.lineTo(1024, 0); g.lineTo(1000, 200); g.lineTo(0, 200);
  g.closePath();
  g.fill();
  g.fillStyle = WHITE;
  g.font = `76px ${NARROW}`;
  g.fillText(title.toUpperCase(), 44, 92);
  g.font = `40px ${BODY}`;
  g.fillStyle = 'rgba(244,242,238,0.78)';
  let text = caption;
  while (g.measureText(text).width > 920 && text.length > 10) text = `${text.slice(0, -2)}`;
  g.fillText(text === caption ? caption : `${text}…`, 44, 160);
  return c;
}

/** Name plate with a Configure tab. */
export function paintPlate(name) {
  const [c, g] = canvas(1024, 160);
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(30, 0); g.lineTo(700, 0); g.lineTo(670, 160); g.lineTo(0, 160);
  g.closePath();
  g.fill();
  g.fillStyle = ORANGE;
  g.beginPath();
  g.moveTo(706, 0); g.lineTo(1024, 0); g.lineTo(994, 160); g.lineTo(676, 160);
  g.closePath();
  g.fill();
  g.fillStyle = WHITE;
  let size = 92;
  g.font = `${size}px ${NARROW}`;
  while (g.measureText(name.toUpperCase()).width > 600 && size > 40) {
    size -= 4;
    g.font = `${size}px ${NARROW}`;
  }
  g.fillText(name.toUpperCase(), 56, 112);
  g.fillStyle = INK;
  g.font = `58px ${BODY}`;
  g.fillText('Configure', 740, 102);
  return c;
}

export function paintShadow() {
  const [c, g] = canvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(0,0,0,0.42)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.16)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return c;
}
