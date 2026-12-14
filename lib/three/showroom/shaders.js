// Shaders for the showroom: bikes as a flat photo with depth (pseudocode 9), their mirror,
// their shadow, the floor that asks the wall for its colour, the slatted wall, the numeral.

const COMMON = /* glsl */ `
vec3 toLin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 rolloff(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  if (m > 0.82) { float k = 0.82 + 0.18 * (1.0 - exp(-(m - 0.82) / 0.18)); c *= k / m; }
  return c;
}
`;

const REPAINT = /* glsl */ `
uniform sampler2D uMask;
uniform float uHasMask;
uniform float uFinishAmt;
uniform vec3 uOrangeCol;
uniform vec3 uPanelCol;
uniform vec3 uTrimCol;
float hueOf(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float d = mx - mn;
  if (d < 1e-4) return 0.0;
  float h;
  if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return h / 6.0;
}
// pseudocode 14, worked in the photo's own colour space
vec3 repaint(vec3 s, vec2 uv) {
  float mx = max(s.r, max(s.g, s.b)), mn = min(s.r, min(s.g, s.b));
  float sat = (mx - mn) / max(mx, 1e-4);
  float h = hueOf(s);
  float isO = step(s.g, s.r) * step(s.b, s.r)
    * smoothstep(0.004, 0.025, h) * (1.0 - smoothstep(0.115, 0.15, h))
    * smoothstep(0.42, 0.62, sat) * smoothstep(0.1, 0.22, mx);
  float shade = pow(mx, 1.25);
  vec3 painted = uOrangeCol * shade + vec3(max(0.0, mn - 0.3) * 0.8);
  vec3 c = mix(s, painted, isO * uFinishAmt);
  if (uHasMask > 0.5) {
    vec3 m = texture2D(uMask, uv).rgb;
    c = mix(c, uPanelCol * m.g, m.r * uFinishAmt);
    c = mix(c, uTrimCol * m.g, m.b * uFinishAmt);
  }
  return c;
}
`;

export const bikeVert = /* glsl */ `
uniform sampler2D uPhoto;
uniform sampler2D uMap;
uniform vec3 uRestCam;
uniform float uRelief;
uniform float uMirror;
varying vec2 vUv;
varying vec3 vWorld;
varying float vH;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float a = texture2D(uPhoto, uv).a;
  float d = texture2D(uMap, uv).b;
  vec3 ray = normalize(uRestCam - wp.xyz);
  wp.xyz += ray * (d - 0.45) * uRelief * a;
  vH = wp.y;
  if (uMirror > 0.5) wp.y = -wp.y;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const bikeFrag = /* glsl */ `
uniform sampler2D uPhoto;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uBlur;
uniform vec3 uKeyDir, uKeyCol, uFill, uBounce, uRimCol, uStripCol, uHeadCol;
uniform float uKeySoft, uRimSide, uStrip, uDim, uFade, uHeadOn, uAspect;
uniform vec2 uHead;
varying vec2 vUv;
varying vec3 vWorld;
${COMMON}
${REPAINT}
vec4 samplePhoto(vec2 uv) {
  if (uBlur < 0.0005) return texture2D(uPhoto, uv);
  vec4 acc = vec4(0.0);
  for (int i = -5; i <= 5; i++) {
    vec4 s = texture2D(uPhoto, uv + vec2(float(i) / 5.0 * uBlur, 0.0));
    acc += vec4(s.rgb * s.a, s.a);
  }
  acc /= 11.0;
  return vec4(acc.rgb / max(acc.a, 1e-4), acc.a);
}
void main() {
  vec4 ph = samplePhoto(vUv);
  if (ph.a < 0.03) discard;
  vec3 s = ph.rgb;
  if (uFinishAmt > 0.001) s = repaint(s, vUv);
  vec3 albedo = toLin(s);
  vec3 m = texture2D(uMap, vUv).rgb;
  vec2 nxy = m.rg * 2.0 - 1.0;
  vec3 n = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
  vec3 L = normalize(uKeyDir);
  float wrapd = max(0.0, (dot(n, L) + uKeySoft) / (1.0 + uKeySoft));
  vec3 light = uFill + uBounce * max(0.0, -n.y) + uKeyCol * wrapd;
  vec3 c = albedo * light;
  float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  float gloss = smoothstep(0.015, 0.2, lum);
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 Hh = normalize(L + V);
  c += uKeyCol * pow(max(0.0, dot(n, Hh)), 42.0) * 0.4 * gloss;
  // a narrow strip light that bends with the surface as it travels along the bike
  float u = vUv.x + n.x * 0.14 - n.y * 0.04;
  float band = exp(-pow((u - uStrip) / 0.028, 2.0)) * smoothstep(0.15, 0.85, n.z);
  c += uStripCol * band * gloss;
  // rim light where the photo ends just above or beside this pixel
  float aUp = texture2D(uPhoto, vUv + vec2(0.0, uTexel.y * 4.0)).a;
  float aSide = texture2D(uPhoto, vUv + vec2(uRimSide * uTexel.x * 4.0, 0.0)).a;
  float rim = clamp((1.0 - aUp) * 0.8 + (1.0 - aSide) * 0.6, 0.0, 1.0);
  c += uRimCol * rim * 0.9;
  vec2 hd = (vUv - uHead) * vec2(uAspect, 1.0);
  c += uHeadCol * exp(-dot(hd, hd) / 0.0011) * uHeadOn * 2.4;
  c *= mix(1.0, 0.45, uDim);
  gl_FragColor = vec4(rolloff(c), ph.a * uFade);
  #include <colorspace_fragment>
}
`;

export const mirrorFrag = /* glsl */ `
uniform sampler2D uPhoto;
uniform float uDim, uFade, uWet, uTime;
uniform vec3 uKeyCol, uFill;
varying vec2 vUv;
varying vec3 vWorld;
varying float vH;
${COMMON}
${REPAINT}
void main() {
  float h = max(0.0, vH);
  vec2 uv = vUv;
  uv.x += (sin(vUv.y * 150.0 + uTime * 1.2) * 0.6 + sin(vUv.y * 57.0 - uTime * 0.7) * 0.4) * 0.0045 * h;
  float r = 0.0015 + h * 0.009;
  vec4 acc = vec4(0.0);
  for (int i = -2; i <= 2; i++) {
    for (int j = -1; j <= 1; j++) {
      vec4 s = texture2D(uPhoto, uv + vec2(float(i) * r, float(j) * r * 0.7));
      acc += vec4(s.rgb * s.a, s.a);
    }
  }
  acc /= 15.0;
  if (acc.a < 0.01) discard;
  vec3 s = acc.rgb / acc.a;
  if (uFinishAmt > 0.001) s = repaint(s, uv);
  vec3 c = toLin(s) * (uFill + uKeyCol * 0.45);
  c *= mix(1.0, 0.45, uDim);
  float fade = exp(-h * 1.5) * uWet * 0.5;
  gl_FragColor = vec4(rolloff(c), acc.a * fade * uFade);
  #include <colorspace_fragment>
}
`;

export const shadowVert = /* glsl */ `
uniform vec2 uShadowDir;
uniform float uShadowLen;
varying vec2 vUv;
varying float vHh;
void main() {
  vUv = uv;
  float hh = max(0.0, position.y);
  vec4 wp = modelMatrix * vec4(position.x, 0.0, 0.0, 1.0);
  wp.xz += uShadowDir * hh * uShadowLen;
  wp.y = 0.004;
  vHh = hh;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const shadowFrag = /* glsl */ `
uniform sampler2D uPhoto;
uniform float uShadowLevel, uFade;
varying vec2 vUv;
varying float vHh;
void main() {
  float r = 0.002 + vHh * 0.012;
  float a = 0.0;
  for (int i = -2; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) a += texture2D(uPhoto, vUv + vec2(float(i), float(j)) * r).a;
  }
  a /= 25.0;
  a *= uShadowLevel * (1.0 - smoothstep(0.0, 2.4, vHh) * 0.75) * uFade;
  if (a < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}
`;

const WALL = /* glsl */ `
uniform vec3 uWallLow, uWallMid, uWallHigh, uSpotCol;
uniform vec3 uSpot;
uniform float uSlatSide;
vec3 wallColour(vec2 p) {
  float t = clamp(p.y / 7.0, 0.0, 1.0);
  vec3 c = t < 0.4 ? mix(uWallLow, uWallMid, t / 0.4) : mix(uWallMid, uWallHigh, (t - 0.4) / 0.6);
  vec2 d = (p - uSpot.xy) / uSpot.z;
  c += uSpotCol * exp(-dot(d, d));
  return c;
}
float slats(float x) {
  float f = fract(x / 0.62);
  float body = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.82, 0.95, f));
  float lit = 0.8 + 0.25 * sin(f * 3.14159);
  lit = mix(lit, 0.55 + 0.75 * f, max(0.0, uSlatSide));
  lit = mix(lit, 0.55 + 0.75 * (1.0 - f), max(0.0, -uSlatSide));
  return mix(0.12, 1.0, body) * lit;
}
`;

export const wallVert = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const wallFrag = /* glsl */ `
uniform vec3 uFog;
varying vec3 vWorld;
${COMMON}
${WALL}
void main() {
  vec3 c = wallColour(vWorld.xy) * slats(vWorld.x);
  c *= mix(0.55, 1.0, smoothstep(0.0, 1.6, vWorld.y));
  c *= 0.92 + 0.16 * noise(vWorld.xy * vec2(0.6, 4.0));
  float far = smoothstep(9.0, 22.0, abs(vWorld.x));
  c = mix(c, uFog, far);
  gl_FragColor = vec4(rolloff(c), 1.0);
  #include <colorspace_fragment>
}
`;

export const floorFrag = /* glsl */ `
uniform float uWallZ, uWet, uTime, uBeamOn;
uniform vec3 uPoolCol, uPool, uFog, uBeamCol, uRailCol;
uniform vec4 uBeam;
uniform float uRails;
varying vec3 vWorld;
${COMMON}
${WALL}
void main() {
  vec3 V = normalize(vWorld - cameraPosition);
  float n1 = noise(vWorld.xz * 1.3);
  float n2 = noise(vWorld.xz * 6.0);
  vec3 N = normalize(vec3((n1 - 0.5) * 0.012, 1.0, (n2 - 0.5) * 0.012));
  vec3 R = reflect(V, N);
  vec3 refl = vec3(0.0);
  if (R.z < -0.001) {
    float t = (uWallZ - vWorld.z) / R.z;
    vec3 hit = vWorld + R * t;
    // rough concrete: the slats blur into a soft wash
    float sl = mix(slats(hit.x), 0.62, 0.55);
    refl = wallColour(hit.xy) * sl * smoothstep(-0.3, 0.4, hit.y) * 0.5;
  }
  // light rails on the ceiling show in the wet floor
  float rx = abs(fract((vWorld.x + 2.0) / 4.0) - 0.5);
  refl += uRailCol * uRails * 0.25 * smoothstep(0.03, 0.0, rx) * smoothstep(-6.0, 2.0, vWorld.z);
  float cosv = max(0.0, -V.y);
  float fres = 0.06 + 0.94 * pow(1.0 - cosv, 4.0);
  float wear = 0.55 + 0.45 * noise(vWorld.xz * 0.45 + 3.0);
  vec3 albedo = vec3(0.045, 0.045, 0.048) * (0.75 + 0.5 * n2);
  vec2 pd = (vWorld.xz - uPool.xy) / uPool.z;
  vec3 c = albedo * (0.5 + uPoolCol * exp(-dot(pd, pd)) * 6.0);
  c += refl * fres * uWet * wear;
  // the headlight's patch of light on the floor ahead of the front wheel
  if (uBeamOn > 0.001) {
    vec2 o = vWorld.xz - uBeam.xy;
    float along = o.x * uBeam.z;
    float across = o.y;
    float pool2 = smoothstep(0.0, 0.6, along) * exp(-pow((along - 2.2) / 1.9, 2.0)) * exp(-pow(across / (0.5 + along * 0.25), 2.0));
    c += uBeamCol * pool2 * uBeamOn * 1.4 * (0.8 + 0.4 * n1);
  }
  float far = smoothstep(14.0, 36.0, length(vWorld - cameraPosition));
  c = mix(c, uFog, far);
  gl_FragColor = vec4(rolloff(c), 1.0);
  #include <colorspace_fragment>
}
`;

export const numeralVert = /* glsl */ `
uniform float uMirror;
varying vec3 vWorld;
varying vec3 vN;
varying float vY;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vY = wp.y;
  if (uMirror > 0.5) wp.y = -wp.y;
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  if (uMirror > 0.5) vN.y = -vN.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const numeralFrag = /* glsl */ `
uniform vec3 uColor, uSky, uGround, uEdge, uWash, uWashDir;
uniform float uMirror, uGlow, uFade, uWet;
varying vec3 vWorld;
varying vec3 vN;
varying float vY;
${COMMON}
void main() {
  // cut off cleanly at the floor; the reflection is cut off above it
  if (uMirror < 0.5 && vY < 0.0) discard;
  if (uMirror > 0.5 && vY < 0.0) discard;
  vec3 n = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  float up = n.y * 0.5 + 0.5;
  vec3 light = mix(uGround, uSky, up);
  light += uWash * max(0.0, dot(n, normalize(uWashDir)));
  float fr = pow(1.0 - max(0.0, dot(n, V)), 2.5);
  vec3 c = uColor * light + uEdge * fr * 0.6;
  // back-lit like a shop sign: faces turn dark, edges glow
  c = mix(c, uColor * 0.05 + uEdge * fr * 1.4, uGlow * 0.85);
  float a = uFade;
  if (uMirror > 0.5) {
    a *= exp(-vY * 0.5) * 0.32 * uWet;
    c *= 0.7;
  }
  gl_FragColor = vec4(rolloff(c), a);
  #include <colorspace_fragment>
}
`;

export const glowFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uAmount;
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * vec2(1.0, 1.6);
  float g = exp(-dot(d, d) * 5.0);
  gl_FragColor = vec4(uColor * g * uAmount, 1.0);
  #include <colorspace_fragment>
}
`;

export const uvVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const beamFrag = /* glsl */ `
uniform vec3 uColor;
uniform float uAmount, uTime;
varying vec2 vUv;
${COMMON}
void main() {
  float along = vUv.x;
  float across = abs(vUv.y - 0.5) * 2.0;
  float cone = (1.0 - smoothstep(along * 0.85 + 0.12, along * 0.85 + 0.2, across)) * (1.0 - smoothstep(0.55, 1.0, along)) * smoothstep(0.0, 0.05, along);
  float dust = 0.55 + 0.45 * noise(vec2(along * 18.0 - uTime * 0.6, vUv.y * 9.0 + uTime * 0.2));
  float a = cone * dust * uAmount * 0.2 * (1.0 - along * 0.6);
  gl_FragColor = vec4(uColor * a, 1.0);
  #include <colorspace_fragment>
}
`;

export const dustVert = /* glsl */ `
uniform float uTime, uSize;
attribute float aSeed;
varying float vSeed;
varying vec3 vWorld;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.13 + aSeed * 6.28) * 0.6;
  p.y += sin(uTime * 0.09 + aSeed * 12.1) * 0.35 + fract(uTime * 0.012 + aSeed) * 0.8;
  p.z += cos(uTime * 0.11 + aSeed * 3.1) * 0.5;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vSeed = aSeed;
  vec4 mv = viewMatrix * wp;
  gl_PointSize = uSize * (0.6 + aSeed) / -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const dustFrag = /* glsl */ `
uniform vec3 uColor, uBeamCol;
uniform float uAmount, uBeamOn;
uniform vec4 uBeam;
uniform vec3 uHeadPos;
varying float vSeed;
varying vec3 vWorld;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float g = smoothstep(0.5, 0.0, length(d));
  vec3 c = uColor * uAmount * 0.35;
  // in the headlight's beam the dust lights up
  vec3 o = vWorld - uHeadPos;
  float along = o.x * uBeam.z;
  float inBeam = smoothstep(0.0, 0.3, along) * (1.0 - smoothstep(3.0, 6.5, along)) * exp(-(o.y * o.y + o.z * o.z) / pow(0.3 + along * 0.32, 2.0));
  c += uBeamCol * inBeam * uBeamOn * 2.5;
  gl_FragColor = vec4(c * g, 1.0);
  #include <colorspace_fragment>
}
`;
