/**
 * Photoreal Cinema LookDev V3 — Architectural Parlor Set, Custom Candlelit PMREM,
 * Film Chiaroscuro Lighting Rig & Animated Atmosphere (`architecture_set.js`).
 *
 * Coordinate Convention (locked to app.js & christmas_cinema.js):
 *   outerRoot.rotation.y = -PI/2, mjRoot.rotation.x = -PI/2
 *   => MuJoCo (mx, my, mz) -> Three.js World (my, mz, mx)
 *   - `arch.group` lives in NATIVE MuJoCo (mx, my, mz) (+Z up, -Y open camera wall, +Y back wall).
 *     Attach `arch.group` directly to `cinemaMj`.
 *   - `arch.worldLightsGroup` lives in Three.js World space (Y-up). Attach to `scene`.
 *   - `arch.parlorEnvTex` is PMREM-baked in Three.js World space matching back wall (+X),
 *     fireplace (+X, -Z), open camera (-X), stage (+Z), tree (-Z), ceiling (+Y).
 */

// Deterministic PRNG for reproducible stone relief, spruce fronds, snow & embers
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mjToWorld(THREE, mx, my, mz) {
  return new THREE.Vector3(my, mz, mx);
}

// ---------------------------------------------------------------------------
// Geometry Helpers (MuJoCo +Z Up Native)
// ---------------------------------------------------------------------------

function makeVerticalCylinder(THREE, rTop, rBot, height, segs = 16, openEnded = false) {
  const g = new THREE.CylinderGeometry(rTop, rBot, height, segs, 1, openEnded);
  g.rotateX(Math.PI / 2);
  return g;
}

function makeVerticalLathe(THREE, pts2d, segs = 20) {
  const vecs = pts2d.map(([r, z]) => new THREE.Vector2(r, z));
  const g = new THREE.LatheGeometry(vecs, segs);
  g.rotateX(Math.PI / 2);
  return g;
}

/**
 * Sinusoidally pleated velvet curtain cloth geometry in MuJoCo +Z up:
 * Local X = horizontal width across pleats, Y = depth toward room (-Y is inward), Z = height [0..H].
 * Cinched cleanly at `tieZ` (tieback waist) with natural drape folds & pooling hem!
 */
function makePleatedCurtainGeometry(THREE, width, height, sideSign, tieZNorm = 0.36) {
  const segX = 34;
  const segZ = 28;
  const positions = [];
  const uvs = [];
  const indices = [];

  const nPleats = 5.5;
  for (let iz = 0; iz <= segZ; iz++) {
    const v = iz / segZ; // 0 = bottom hem, 1 = curtain rod top
    const z = v * height;

    // Smooth Gaussian cinch at tie-back waist (pulls inner edge outward & narrows width slightly)
    const dTie = (v - tieZNorm) / 0.17;
    const cinch = Math.exp(-dTie * dTie);
    const hemFlare = Math.max(0, 1.0 - v * 5.0);

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX; // 0 = inner window edge, 1 = outer wall edge

      // Horizontal X: cinch pulls the inner half (low u) outward toward wall (+sideSign)
      const pullOut = cinch * (1.0 - u) * 0.42 * width;
      const wLocal = width * (1.0 - 0.24 * cinch + 0.06 * hemFlare);
      const x = sideSign * (u * wLocal + pullOut);

      // Deep sinusoidal vertical folds (tighter at rod & tieback, fuller near hem)
      const pleatFreq = u * nPleats * Math.PI * 2;
      const pleatAmp = (0.044 + 0.014 * (1.0 - v) + 0.012 * hemFlare) * (1.0 - 0.32 * cinch);
      const secondaryWave = Math.sin(u * nPleats * Math.PI * 4 + 0.6) * 0.008;
      // Subtle forward billow above & below tieback
      const billow = -0.022 * Math.sin(v * Math.PI) + 0.018 * cinch - 0.016 * hemFlare;
      const y = billow - Math.cos(pleatFreq) * pleatAmp + secondaryWave;

      positions.push(x, y, z);
      uvs.push(u * 2.0, v * 3.0);
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const c = a + (segX + 1);
      const d = c + 1;
      if (sideSign > 0) {
        indices.push(a, b, d, a, d, c);
      } else {
        indices.push(a, d, b, a, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved J-boot knitted Christmas stocking mesh in MuJoCo +Z up (front faces -Y).
 */
function makeStockingBootGeometry(THREE) {
  const shape = new THREE.Shape();
  // Drawn in 2D (x = horizontal, y = vertical z), centered at top cuff (0, 0)
  shape.moveTo(-0.046, 0.0);
  shape.lineTo(0.046, 0.0);
  shape.lineTo(0.048, -0.145);
  // Curved toe jutting right (+X)
  shape.quadraticCurveTo(0.098, -0.172, 0.106, -0.215);
  shape.quadraticCurveTo(0.110, -0.258, 0.056, -0.264);
  shape.lineTo(-0.026, -0.254);
  // Rounded heel
  shape.quadraticCurveTo(-0.062, -0.242, -0.054, -0.190);
  shape.lineTo(-0.046, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 4,
    curveSegments: 14,
  });
  // Extrude is in XY with depth along +Z -> rotate +PI/2 around X so shape is in XZ, depth along -Y
  geo.translate(0, 0, -0.018);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/**
 * Crossed-card alpha-tested spruce frond spray geometry (2 intersecting cards at 52 deg
 * so needle clusters look full & volumetric from EVERY camera angle!).
 */
function makeCrossedFrondGeometry(THREE, w = 0.16, h = 0.18) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const angles = [-0.44, 0.44];
  let vOff = 0;
  for (const ang of angles) {
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const hw = w * 0.5;
    // Card extends from z=0 (stem) to z=h (tip), centered on X, rotated around Z
    const verts = [
      [-hw * ca, -hw * sa, 0, 0, 0],
      [hw * ca, hw * sa, 0, 1, 0],
      [hw * ca, hw * sa, h, 1, 1],
      [-hw * ca, -hw * sa, h, 0, 1],
    ];
    const nx = -sa;
    const ny = ca;
    for (const [x, y, z, u, v] of verts) {
      positions.push(x, y, z);
      normals.push(nx, ny, 0.15);
      uvs.push(u, v);
    }
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// ---------------------------------------------------------------------------
// Local Procedural Canvas Fallbacks (only created if needed for AO strips / flames / standalone dry-run)
// ---------------------------------------------------------------------------

function makeLinearAOStripTexture(THREE) {
  if (typeof document === "undefined") return null;
  const w = 32, h = 128;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  // v=1 (top of canvas = wall edge) is dark AO, fading smoothly to transparent at v=0 (into room)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, "rgba(4,2,2,0.72)");
  g.addColorStop(0.18, "rgba(6,3,3,0.44)");
  g.addColorStop(0.52, "rgba(8,5,4,0.14)");
  g.addColorStop(1.0, "rgba(8,5,4,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeNordicLoungeRugTextures(THREE) {
  if (typeof document === "undefined") return { map: null, bumpMap: null };
  const s = 1024;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const ctx = c.getContext("2d");
  const rng = mulberry32(301225);

  // Cool Nordic oatmeal-linen woven wool field
  ctx.fillStyle = "#d9d6cf";
  ctx.fillRect(0, 0, s, s);

  // Subtle horizontal flat-weave yarn heather striations
  for (let y = 0; y < s; y += 3) {
    const d = Math.round((rng() - 0.5) * 14);
    ctx.fillStyle = `rgb(${217 + d},${214 + d},${207 + d})`;
    ctx.fillRect(0, y, s, 2);
  }

  // Crisp Scandinavian neutral dove-grey & spruce-sage framing border
  const drawFrame = (inset, color, lw) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
  };
  drawFrame(24, "#9b9994", 20);
  drawFrame(48, "#ecebe6", 6);
  drawFrame(62, "#5b7166", 12); // muted Nordic spruce-sage holiday accent
  drawFrame(80, "#8f323b", 5);  // delicate muted holiday berry pinstripe
  drawFrame(94, "#bebcb7", 8);

  // Tasteful large-scale Scandinavian diamond trellis across central field
  ctx.save();
  ctx.beginPath();
  ctx.rect(108, 108, s - 216, s - 216);
  ctx.clip();
  ctx.strokeStyle = "rgba(130, 128, 124, 0.30)";
  ctx.lineWidth = 4;
  const step = 112;
  for (let i = -s; i < s * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + s, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, s);
    ctx.lineTo(i + s, 0);
    ctx.stroke();
  }
  // Tiny subtle diamond tufts at trellis intersections
  for (let y = 168; y < s - 140; y += step) {
    for (let x = 168; x < s - 140; x += step) {
      ctx.fillStyle = ((x + y) / step) % 2 === 0 ? "rgba(91,113,102,0.42)" : "rgba(143,50,59,0.28)";
      ctx.beginPath();
      ctx.moveTo(x, y - 9);
      ctx.lineTo(x + 9, y);
      ctx.lineTo(x, y + 9);
      ctx.lineTo(x - 9, y);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // Tactile woven textile cross-hatch grain
  for (let x = 0; x < s; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.045)" : "rgba(35,40,48,0.045)";
    ctx.fillRect(x, 0, 1, s);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;

  // Flat-weave wool bump map
  const bc = document.createElement("canvas");
  bc.width = 256; bc.height = 256;
  const bctx = bc.getContext("2d");
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 4) {
      const v = ((x / 4 + y / 2) % 2 === 0) ? 164 : 102;
      bctx.fillStyle = `rgb(${v},${v},${v})`;
      bctx.fillRect(x, y, 3, 1);
    }
  }
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(10, 10);
  return { map, bumpMap };
}

function makeFlameTongueTexture(THREE, innerRgba, midRgba, outerRgba) {
  if (typeof document === "undefined") return null;
  const s = 128;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, s, s);

  // Teardrop flame silhouette gradient (bright hot base tapering to delicate wisp tip)
  const g = ctx.createRadialGradient(s * 0.5, s * 0.66, 3, s * 0.5, s * 0.52, s * 0.46);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.38, midRgba);
  g.addColorStop(0.75, outerRgba);
  g.addColorStop(1.0, "rgba(0,0,0,0)");
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.06);
  ctx.bezierCurveTo(s * 0.72, s * 0.34, s * 0.84, s * 0.62, s * 0.72, s * 0.86);
  ctx.quadraticCurveTo(s * 0.5, s * 0.98, s * 0.28, s * 0.86);
  ctx.bezierCurveTo(s * 0.16, s * 0.62, s * 0.28, s * 0.34, s * 0.5, s * 0.06);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialGlowFallback(THREE, inner = "rgba(255,248,224,1)", mid = "rgba(255,192,90,0.48)") {
  if (typeof document === "undefined") return null;
  const s = 128;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSoftConeAlphaFallback(THREE) {
  if (typeof document === "undefined") return null;
  const w = 64, h = 256;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, "rgb(0,0,0)");
  g.addColorStop(0.10, "rgb(190,190,190)");
  g.addColorStop(0.45, "rgb(82,82,82)");
  g.addColorStop(0.82, "rgb(16,16,16)");
  g.addColorStop(1.0, "rgb(0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeSpruceFrondFallback(THREE) {
  if (typeof document === "undefined") return null;
  const s = 256;
  const c = document.createElement("canvas");
  c.width = s; c.height = s;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, s, s);
  const rng = mulberry32(314159);
  // Central woody stem
  ctx.strokeStyle = "#3a2414";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.96);
  ctx.lineTo(s * 0.5, s * 0.14);
  ctx.stroke();

  // Dense layered pine needles radiating upward-outward
  for (let i = 0; i < 150; i++) {
    const t = i / 149;
    const sy = s * (0.92 - t * 0.78);
    const side = i % 2 === 0 ? 1 : -1;
    const len = (24 + (1 - Math.abs(t - 0.35)) * 66) * (0.7 + rng() * 0.5);
    const ang = -Math.PI / 2 + side * (0.32 + (1 - t) * 0.65 + (rng() - 0.5) * 0.25);
    const ex = s * 0.5 + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    const g = ctx.createLinearGradient(s * 0.5, sy, ex, ey);
    g.addColorStop(0, "#0f2c1b");
    g.addColorStop(0.6, "#1f5634");
    g.addColorStop(1, rng() > 0.78 ? "#7ea892" : "#34724a");
    ctx.strokeStyle = g;
    ctx.lineWidth = 2.6 + rng() * 1.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(s * 0.5, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Defensive PBR Texture / Material Resolvers (seamless with textures_pbr.js)
// ---------------------------------------------------------------------------

function extractTexSet(pbr, key) {
  const entry = pbr?.maps?.[key];
  if (!entry) return { map: null, bumpMap: null, roughnessMap: null };
  if (entry.isTexture) return { map: entry, bumpMap: null, roughnessMap: null };
  return {
    map: entry.map || null,
    bumpMap: entry.bumpMap || null,
    roughnessMap: entry.roughnessMap || null,
  };
}

function extractSingleTex(pbr, key) {
  const entry = pbr?.maps?.[key];
  if (!entry) return null;
  if (entry.isTexture) return entry;
  return entry.map || null;
}

// ---------------------------------------------------------------------------
// Custom Dark Candlelit Parlor PMREM Environment (replaces bright white lab!)
// ---------------------------------------------------------------------------

function buildParlorPMREM(THREE, renderer) {
  // Gracefully skip GPU PMREM baking in pure Node syntax/dry-run mocks without WebGL context
  if (!renderer || typeof THREE.PMREMGenerator !== "function" || typeof renderer.getContext !== "function") {
    return { texture: null, renderTarget: null };
  }
  let ctx = null;
  try {
    ctx = renderer.getContext();
  } catch (_) {
    return { texture: null, renderTarget: null };
  }
  if (!ctx) return { texture: null, renderTarget: null };

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xf5f5f7);

  const envGeos = [];
  const envMats = [];
  const addPanel = (w, h, d, x, y, z, r, g, b, rotY = 0) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const col = new THREE.Color().setRGB(r, g, b);
    const mat = new THREE.MeshBasicMaterial({ color: col });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rotY) m.rotation.y = rotY;
    envScene.add(m);
    envGeos.push(geo);
    envMats.push(mat);
  };

  // Three.js World orientation:
  //   +X = back (+Y MuJoCo), -X = open camera (-Y MuJoCo)
  //   +Y = ceiling (+Z MuJoCo), -Y = floor
  //   +Z = concert stage (+X MJ), -Z = Entertainment Wing (-X MJ)

  // 1. Clean Neutral Apple-Studio Daylight PMREM (#f5f5f7 — ZERO blue cast, ZERO yellow cast!)
  //    Matches the crisp neutral specular studio lighting of all other 21 demos!
  const roomGeo = new THREE.BoxGeometry(14, 8, 22);
  const roomMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f7, side: THREE.BackSide });
  const roomBox = new THREE.Mesh(roomGeo, roomMat);
  roomBox.position.set(0, 2.2, -1.45);
  envScene.add(roomBox);
  envGeos.push(roomGeo);
  envMats.push(roomMat);

  // Neutral studio floor bounce & pure soft-white surround bounce walls
  addPanel(13.5, 0.1, 21.5, 0, -1.7, -1.45, 0.76, 0.76, 0.77);
  addPanel(0.1, 3.2, 20.0, 6.8, 2.6, -1.45, 0.94, 0.94, 0.95);
  addPanel(12.0, 2.8, 0.1, 0.0, 2.4, -12.0, 0.93, 0.93, 0.94);
  addPanel(12.0, 2.8, 0.1, 0.0, 2.4, 9.2, 0.93, 0.93, 0.94);

  // 2. Tiny localized fireplace warmth glint strictly at hearth spot (zero tint on robots!)
  addPanel(0.20, 0.65, 0.90, 6.4, 0.55, -0.35, 1.18, 1.06, 0.94);

  // 3. Pure Neutral White Studio Overhead Softboxes (#ffffff) spanning ALL 3 wings
  addPanel(4.8, 0.15, 5.4, -0.4, 5.8, -5.2, 2.15, 2.15, 2.15);
  addPanel(5.2, 0.15, 5.6, -0.4, 5.8, -0.6, 2.20, 2.20, 2.20);
  addPanel(4.0, 0.15, 4.8, -0.4, 5.6, 3.4, 2.15, 2.15, 2.15);

  // 4. Pure Neutral White Back & Camera-Side Studio Fill Softboxes (ZERO blue window panels!)
  addPanel(0.22, 2.6, 15.0, 6.4, 2.4, -1.45, 1.85, 1.85, 1.85);
  addPanel(0.20, 2.4, 15.0, -5.8, 2.0, -1.45, 1.72, 1.72, 1.72);

  const pmrem = new THREE.PMREMGenerator(renderer);
  if (typeof pmrem.compileEquirectangularShader === "function") {
    pmrem.compileEquirectangularShader();
  }
  const renderTarget = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  for (const g of envGeos) g.dispose();
  for (const m of envMats) m.dispose();

  return { texture: renderTarget.texture, renderTarget };
}

// ---------------------------------------------------------------------------
// Main Export: buildCinemaArchitecture(THREE, renderer, pbr, studioLights)
// ---------------------------------------------------------------------------

export function buildCinemaArchitecture(THREE, renderer, pbr = {}, studioLights = null) {
  const disposables = { geos: new Set(), mats: new Set(), texs: new Set() };
  const trackGeo = (g) => { if (g) disposables.geos.add(g); return g; };
  const trackMat = (m) => { if (m) disposables.mats.add(m); return m; };
  const trackTex = (t) => { if (t) disposables.texs.add(t); return t; };

  // Root architectural group in NATIVE MuJoCo Z-up (mx, my, mz)
  const group = new THREE.Group();
  group.name = "cinema_architecture_mj";

  // Dedicated world-space light container (Y-up Three.js scene coords)
  const worldLightsGroup = new THREE.Group();
  worldLightsGroup.name = "cinema_architecture_lights";

  // Bake custom dark candlelit parlor PMREM environment
  const pmremRes = buildParlorPMREM(THREE, renderer);
  const parlorEnvTex = pmremRes.texture;

  // Animation state collections
  const flameLayers = [];
  const twinkleLights = [];
  const candleFlames = [];
  let emberSparks = null;
  let snowSystem = null;
  let bokehMotes = null;
  let hearthLight = null;
  let treeGlowLight = null;
  let emberBedMat = null;

  // Resolve PBR texture sets from @door-kick's `pbr` module (with clean standalone fallbacks)
  const pqSet = extractTexSet(pbr, "parquet");
  const plSet = extractTexSet(pbr, "plaster");
  const wnSet = extractTexSet(pbr, "wainscot");
  const stSet = extractTexSet(pbr, "stone");
  const wlSet = extractTexSet(pbr, "walnut");
  const vlSet = extractTexSet(pbr, "velvetCrimson");
  const kwSet = extractTexSet(pbr, "knitWool");
  const twSet = extractTexSet(pbr, "ampTweed");
  const grSet = extractTexSet(pbr, "ampGrille");

  const winterSkyTex = extractSingleTex(pbr, "winterSky");
  const artLSet = extractTexSet(pbr, "oilPaintingLeft");
  const artRSet = extractTexSet(pbr, "oilPaintingRight");
  const mirSet = extractTexSet(pbr, "mirrorGlass");

  const spruceFrondTex = extractSingleTex(pbr, "spruceFrond") || trackTex(makeSpruceFrondFallback(THREE));
  const glowHaloTex = extractSingleTex(pbr, "glowHalo") || trackTex(makeRadialGlowFallback(THREE));
  const snowHaloTex = trackTex(makeRadialGlowFallback(THREE, "rgba(255,255,255,0.96)", "rgba(244,244,246,0.52)"));
  const coneAlphaTex = extractSingleTex(pbr, "coneAlpha") || trackTex(makeSoftConeAlphaFallback(THREE));
  const aoStripTex = trackTex(makeLinearAOStripTexture(THREE));

  // Helper: use pbr.makeGlowSprite if provided, else build Sprite cleanly
  const createGlowSprite = (hexColor, size, opacity = 0.72) => {
    if (typeof pbr?.makeGlowSprite === "function") {
      const sp = pbr.makeGlowSprite(hexColor, size, opacity);
      if (sp) return sp;
    }
    const sm = trackMat(new THREE.SpriteMaterial({
      map: glowHaloTex,
      color: hexColor,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const sp = new THREE.Sprite(sm);
    sp.scale.set(size, size, 1);
    return sp;
  };

  // Helper: use pbr.makeAOShadowDisc if provided, else build soft contact AO plane
  const createAOPlane = (rx, ry, opacity = 0.45) => {
    if (typeof pbr?.makeAOShadowDisc === "function") {
      const m = pbr.makeAOShadowDisc(rx, ry, opacity);
      if (m) return m;
    }
    const aoTex = extractSingleTex(pbr, "aoDisc") || aoStripTex;
    const mat = trackMat(new THREE.MeshBasicMaterial({
      color: 0x050304,
      map: aoTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }));
    return new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(rx * 2, ry * 2)), mat);
  };

  // Helper to configure repeat on cloned/shared floor/wall maps without mutating caller's other usages
  const makeMat = (opts) => trackMat(new THREE.MeshStandardMaterial(opts));
  const makePhysMat = (opts) => trackMat(new THREE.MeshPhysicalMaterial(opts));

  // Cool-Toned Modern Scandinavian / Nordic Architectural Material Palette + Festive Christmas Accents
  const mats = {
    parquet: makeMat({
      color: pqSet.map ? 0xffffff : 0xc6c2ba,
      map: pqSet.map,
      bumpMap: pqSet.bumpMap,
      bumpScale: 0.012,
      roughnessMap: pqSet.roughnessMap,
      roughness: pqSet.roughnessMap ? 1.0 : 0.46,
      metalness: 0.02,
    }),
    plaster: makeMat({
      color: plSet.map ? 0xffffff : 0xedf1f6, // crisp cool alabaster architectural plaster
      map: plSet.map,
      bumpMap: plSet.bumpMap,
      bumpScale: 0.010,
      roughnessMap: plSet.roughnessMap,
      roughness: plSet.roughnessMap ? 1.0 : 0.88,
      metalness: 0.0,
    }),
    wainscot: makeMat({
      color: 0xe0e1e3, // clean neutral architectural dove-grey fence curb & upper frieze bar (zero blue!)
      bumpMap: wnSet.bumpMap,
      bumpScale: 0.008,
      roughnessMap: wnSet.roughnessMap,
      roughness: wnSet.roughnessMap ? 0.95 : 0.54,
      metalness: 0.02,
    }),
    wainscotTrim: makeMat({
      color: 0xebecee, // crisp neutral light bevel highlight
      bumpMap: wnSet.bumpMap,
      bumpScale: 0.006,
      roughness: 0.46,
      metalness: 0.02,
    }),
    wainscotRecess: makeMat({
      color: 0xcbcbce, // subtle neutral dove-grey recessed newel post panel inlay (zero blue!)
      bumpMap: wnSet.bumpMap,
      bumpScale: 0.008,
      roughness: 0.62,
      metalness: 0.02,
    }),
    darkWalnut: makeMat({
      color: 0xf4f4f3, // crisp neutral architectural warm-white fence rails, balusters, posts, mantel & deck trim!
      bumpMap: plSet.bumpMap,
      bumpScale: 0.005,
      roughness: 0.38,
      metalness: 0.02,
    }),
    nordicBeam: makeMat({
      color: wlSet.map ? 0xd8dce2 : 0xb8bec6, // pale bleached Nordic oak beams
      map: wlSet.map,
      bumpMap: wlSet.bumpMap,
      bumpScale: 0.009,
      roughness: 0.52,
      metalness: 0.02,
    }),
    stoneCore: makeMat({
      color: 0xe0e1e2, // clean neutral architectural limestone mortar!
      bumpMap: plSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.96,
      metalness: 0.0,
    }),
    stoneBlock: makeMat({
      color: 0xffffff, // tinted per-instance by neutral pale architectural limestone palette!
      bumpMap: plSet.bumpMap || stSet.bumpMap,
      bumpScale: 0.018,
      roughnessMap: plSet.roughnessMap,
      roughness: plSet.roughnessMap ? 1.0 : 0.88,
      metalness: 0.02,
    }),
    hearthSlate: makeMat({
      color: 0x9a9c9f, // clean neutral honed architectural dove-slate hearth cap & post plinths!
      bumpMap: plSet.bumpMap || stSet.bumpMap,
      bumpScale: 0.012,
      roughness: 0.56,
      metalness: 0.05,
    }),
    castIron: makeMat({
      color: 0x262b33,
      roughness: 0.46,
      metalness: 0.68,
    }),
    sootIron: makeMat({
      color: 0x1a1d22,
      roughness: 0.86,
      metalness: 0.34,
    }),
    brushedNickel: makePhysMat({
      color: 0xd4dae2, // clean brushed-nickel / satin silver curtain rods, sconces & mirror rim!
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.20,
      clearcoatRoughness: 0.18,
    }),
    brass: makePhysMat({
      color: 0xd8be7a, // refined champagne-brass for festive accents
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.22,
      clearcoatRoughness: 0.20,
    }),
    agedBrass: makePhysMat({
      color: 0xbac2cc, // satin pewter-silver hardware harmonizing with cool Nordic home
      roughness: 0.30,
      metalness: 0.84,
      clearcoat: 0.15,
    }),
    goldCord: makeMat({
      color: 0xd4dae2, // silver-linen braided curtain tieback cord
      roughness: 0.44,
      metalness: 0.48,
    }),
    nordicCurtain: makePhysMat({
      color: 0x9aa8b9, // airy Scandinavian dove-gray / slate-blue pleated linen drapes!
      bumpMap: vlSet.bumpMap || plSet.bumpMap,
      bumpScale: 0.010,
      roughness: 0.90,
      metalness: 0.0,
      sheen: 0.35,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xdce5f0),
      side: THREE.DoubleSide,
    }),
    crimsonVelvet: makePhysMat({
      color: vlSet.map ? 0xffffff : 0x7c1622,
      map: vlSet.map,
      bumpMap: vlSet.bumpMap,
      bumpScale: 0.014,
      roughnessMap: vlSet.roughnessMap,
      roughness: vlSet.roughnessMap ? 1.0 : 0.88,
      metalness: 0.02,
      sheen: 0.55,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xc24050),
      side: THREE.DoubleSide,
    }),
    crimsonRibbon: makePhysMat({
      color: 0x9e1222,
      roughness: 0.30,
      metalness: 0.14,
      clearcoat: 0.35,
      clearcoatRoughness: 0.35,
    }),
    creamFur: makeMat({
      color: 0xeee5d2,
      bumpMap: kwSet.bumpMap,
      bumpScale: 0.018,
      roughness: 0.95,
      metalness: 0.0,
    }),
    creamWax: makePhysMat({
      color: 0xf4e8ce,
      roughness: 0.44,
      metalness: 0.0,
      emissive: 0xffb250,
      emissiveIntensity: 0.18,
      clearcoat: 0.18,
    }),
    lampShade: makeMat({
      color: 0xf7f9fc,
      roughness: 0.72,
      emissive: 0xeef3fa,
      emissiveIntensity: 0.38,
      side: THREE.DoubleSide,
    }),
    warmBulb: trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8ea })),
    rubyBerry: makePhysMat({
      color: 0xa80f1e,
      roughness: 0.12,
      metalness: 0.10,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    }),
    goldBauble: makePhysMat({
      color: 0xecc054,
      roughness: 0.12,
      metalness: 0.75,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    }),
    pinecone: makeMat({
      color: 0x4c301c,
      roughness: 0.90,
      metalness: 0.0,
    }),
    spruceFrond: makeMat({
      color: 0xffffff,
      map: spruceFrondTex,
      alphaTest: 0.42,
      roughness: 0.74,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    spruceStem: makeMat({
      color: 0x122b1a,
      roughness: 0.88,
      metalness: 0.0,
    }),
    snow: makePhysMat({
      color: 0xdfe9f5,
      roughness: 0.72,
      metalness: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.55,
    }),
    windowGlass: makePhysMat({
      color: 0xb2d4ff,
      roughness: 0.08,
      metalness: 0.06,
      reflectivity: 0.90,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    winterSky: trackMat(new THREE.MeshBasicMaterial({
      color: winterSkyTex ? 0xffffff : 0x0e1a30,
      map: winterSkyTex,
      side: THREE.DoubleSide,
    })),
    artLeft: makeMat({
      color: artLSet.map ? 0xffffff : 0x5c6878,
      map: artLSet.map,
      bumpMap: artLSet.bumpMap || plSet.bumpMap,
      bumpScale: 0.008,
      roughnessMap: artLSet.roughnessMap,
      roughness: artLSet.roughnessMap ? 1.0 : 0.56,
      metalness: 0.03,
    }),
    artRight: makeMat({
      color: artRSet.map ? 0xffffff : 0x5c6878,
      map: artRSet.map,
      bumpMap: artRSet.bumpMap || plSet.bumpMap,
      bumpScale: 0.008,
      roughnessMap: artRSet.roughnessMap,
      roughness: artRSet.roughnessMap ? 1.0 : 0.56,
      metalness: 0.03,
    }),
    mirrorGlass: makePhysMat({
      color: mirSet.map ? 0xffffff : 0xcbd5e2,
      map: mirSet.map,
      bumpMap: mirSet.bumpMap,
      bumpScale: 0.002,
      roughnessMap: mirSet.roughnessMap,
      emissiveMap: mirSet.map,
      emissive: 0xeaf1fa,
      emissiveIntensity: 0.14,
      roughness: mirSet.roughnessMap ? 1.0 : 0.08,
      metalness: 0.48,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.96,
      side: THREE.DoubleSide,
    }),
    ampTweed: makeMat({
      color: twSet.map ? 0xffffff : 0x9b7444,
      map: twSet.map,
      bumpMap: twSet.bumpMap,
      bumpScale: 0.016,
      roughness: 0.82,
      metalness: 0.04,
    }),
    ampGrille: makeMat({
      color: grSet.map ? 0xffffff : 0x4b3f32,
      map: grSet.map,
      bumpMap: grSet.bumpMap,
      bumpScale: 0.018,
      roughness: 0.90,
      metalness: 0.05,
    }),
    aoStrip: trackMat(new THREE.MeshBasicMaterial({
      color: 0x424246, // soft natural neutral studio contact shadow!
      map: aoStripTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })),
  };

  // Helper: add a tiny twinkling fairy bulb + soft radial halo
  const bulbGeo = trackGeo(new THREE.SphereGeometry(1, 7, 6));
  const addTwinkleBulb = (parent, x, y, z, colorHex, rBulb, haloSize, phaseSeed) => {
    const bm = trackMat(new THREE.MeshBasicMaterial({ color: colorHex }));
    const bulb = new THREE.Mesh(bulbGeo, bm);
    bulb.scale.setScalar(rBulb);
    bulb.position.set(x, y, z);
    parent.add(bulb);

    const sp = createGlowSprite(colorHex, haloSize, 0.66);
    sp.position.set(x, y, z);
    parent.add(sp);

    twinkleLights.push({
      mesh: bulb,
      sprite: sp,
      baseScale: haloSize,
      baseOp: 0.66,
      phase: phaseSeed * Math.PI * 2,
      speed: 1.9 + (phaseSeed % 1) * 2.8,
    });
  };

  // Helper: turned-brass candlestick with translucent wax taper, wax drip ring & animated flame
  const addBrassCandlestick = (parent, x, y, baseZ, height) => {
    const cg = new THREE.Group();
    cg.position.set(x, y, baseZ);

    const holder = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.046, 0.0], [0.045, 0.010], [0.030, 0.018], [0.018, 0.028],
        [0.011, 0.046], [0.019, 0.072], [0.010, 0.098], [0.014, 0.114],
        [0.028, 0.126], [0.022, 0.138], [0.016, 0.142],
      ], 20)),
      mats.brass
    );
    holder.castShadow = true;
    holder.receiveShadow = true;
    cg.add(holder);

    const waxH = Math.max(0.06, height - 0.135);
    const wax = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0105, 0.012, waxH, 14)), mats.creamWax);
    wax.position.set(0, 0, 0.136 + waxH * 0.5);
    cg.add(wax);

    // Subtle melted wax drip bead at lip
    const drip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0048, 8, 6)), mats.creamWax);
    drip.scale.set(0.85, 0.85, 2.2);
    drip.position.set(0.010, -0.004, 0.136 + waxH - 0.014);
    cg.add(drip);

    // Charred wick
    const wick = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0012, 0.0014, 0.010, 6)), mats.castIron);
    wick.position.set(0, 0, 0.136 + waxH + 0.005);
    cg.add(wick);

    const flameZ = 0.136 + waxH + 0.020;
    const flame = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0085, 10, 8)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xfff3c0 }))
    );
    flame.scale.set(0.62, 0.62, 2.25);
    flame.position.set(0, 0, flameZ);
    cg.add(flame);

    const halo = createGlowSprite(0xffbe58, 0.15, 0.78);
    halo.position.set(0, 0, flameZ + 0.006);
    cg.add(halo);
    candleFlames.push({ mesh: flame, sprite: halo, baseHalo: 0.15, phase: x * 7.3 + y * 5.1 });

    parent.add(cg);
  };

  // Helper: sculpted satin ribbon bow (for mirror wreath & mantle garland)
  const makeRibbonBow = (scale = 1.0) => {
    const bg = new THREE.Group();
    const knot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.022 * scale, 12, 10)), mats.crimsonRibbon);
    knot.scale.set(1.15, 0.72, 1.0);
    bg.add(knot);
    for (const sx of [-1, 1]) {
      const loop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.048 * scale, 0.015 * scale, 10, 20)), mats.crimsonRibbon);
      loop.scale.set(1.25, 0.55, 0.82);
      loop.position.set(sx * 0.048 * scale, 0, 0.010 * scale);
      loop.rotation.set(0.28, sx * 0.22, sx * 0.35);
      bg.add(loop);

      const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024 * scale, 0.006 * scale, 0.095 * scale)), mats.crimsonRibbon);
      tail.position.set(sx * 0.028 * scale, -0.004 * scale, -0.052 * scale);
      tail.rotation.y = -sx * 0.28;
      bg.add(tail);
    }
    return bg;
  };

  // =========================================================================
  // 1. OPEN-AIR 3-WING SYMMETRIC NORDIC PAVILION TERRACE (x ∈ [-6.10, +4.25], y ∈ [-2.48, +2.28])
  //    Tightly cropped 10.35 × 4.76 m holiday deck surrounded by a crisp 0.92 m balustrade fence!
  // =========================================================================
  const xL = -6.10, xR = 4.25;
  const yBack = 2.28, yFront = -2.48;
  const wX = xR - xL;
  const dY = yBack - yFront;
  const cx = 0.5 * (xL + xR);
  const cy = 0.5 * (yBack + yFront);

  // 1A. Light Nordic Bleached Ash-Oak Herringbone Parquet Floor across 10.35 × 4.76 m (square UVs in BOTH X & Y!)
  const fPad = 0.14;
  const fW = wX + fPad * 2;
  const fD = dY + fPad * 2;
  const floorGeo = trackGeo(new THREE.PlaneGeometry(fW, fD));
  const floorUV = floorGeo.attributes?.uv;
  if (floorUV) {
    const uScale = fW / 7.98;
    const vScale = fD / 6.51;
    for (let i = 0; i < floorUV.count; i++) {
      floorUV.setX(i, floorUV.getX(i) * uScale);
      floorUV.setY(i, floorUV.getY(i) * vScale);
    }
    floorUV.needsUpdate = true;
  }
  const floorMesh = new THREE.Mesh(floorGeo, mats.parquet);
  floorMesh.position.set(cx, cy, -0.002);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Crisp finished neutral-white architectural deck border molding wrapping ALL FOUR terrace edges (grounded flush on Apple-Studio floor at z=-0.012!)
  const trimFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fW + 0.072, 0.036, 0.016)), mats.darkWalnut);
  trimFront.position.set(cx, yFront - fPad - 0.018, -0.008);
  trimFront.receiveShadow = true;
  group.add(trimFront);

  const trimBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(fW + 0.072, 0.036, 0.016)), mats.darkWalnut);
  trimBack.position.set(cx, yBack + fPad + 0.018, -0.008);
  trimBack.receiveShadow = true;
  group.add(trimBack);

  const trimLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, fD + 0.072, 0.016)), mats.darkWalnut);
  trimLeft.position.set(xL - fPad - 0.018, cy, -0.008);
  trimLeft.receiveShadow = true;
  group.add(trimLeft);

  const trimRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, fD + 0.072, 0.016)), mats.darkWalnut);
  trimRight.position.set(xR + fPad + 0.018, cy, -0.008);
  trimRight.receiveShadow = true;
  group.add(trimRight);

  // (Surrounding outer ground intentionally uses native Apple-Studio neutral white studio + subtle gridFloor — ZERO blue floor skirt!)

  // 1B. Subtle Neutral Floor-Curb Contact-AO Strips along Left (-X), Back (+Y), and Right (+X) Balustrade Perimeter
  const fenceAOMat = trackMat(new THREE.MeshBasicMaterial({
    color: 0x424246,
    map: aoStripTex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }));
  const aoW = 0.24;
  const backAO = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wX + 0.1, aoW)), fenceAOMat);
  backAO.position.set(cx, yBack - aoW * 0.5, 0.0008);
  group.add(backAO);

  const rightAO = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(dY + 0.1, aoW)), fenceAOMat);
  rightAO.rotation.z = -Math.PI / 2;
  rightAO.position.set(xR - aoW * 0.5, cy, 0.0008);
  group.add(rightAO);

  const leftAO = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(dY + 0.1, aoW)), fenceAOMat);
  leftAO.rotation.z = Math.PI / 2;
  leftAO.position.set(xL + aoW * 0.5, cy, 0.0008);
  group.add(leftAO);

  // =========================================================================
  // 2. OPEN-AIR COOL-NORDIC ARCHITECTURAL BALUSTRADE FENCE (height 0.92 m, posts 1.04 m)
  //    Surrounds Left (-X), Back (+Y, cleanly flanking the standalone hearth), and Right (+X);
  //    Front (-Y) stays 100% open and unobstructed with crisp Nordic terrace lanterns & festive spruce swags!
  // =========================================================================
  const fenceGroup = new THREE.Group();
  fenceGroup.name = "cinema_nordic_balustrade_fence";
  group.add(fenceGroup);

  const lanternGlassMat = makePhysMat({
    color: 0xfffcf4,
    emissive: 0xfff0cc,
    emissiveIntensity: 0.62,
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
  });

  const fDummy = new THREE.Object3D();
  const fUp = new THREE.Vector3(0, 0, 1);
  const fDir = new THREE.Vector3();
  const balusterSpecs = [];
  const swagSpecs = [];
  const bowSpecs = [];

  // Shared geometries for sculpted newel posts, frosted terrace lanterns & intermediate finials
  const postPlinthGeo = trackGeo(new THREE.BoxGeometry(0.152, 0.152, 0.034));
  const postBaseGeo = trackGeo(new THREE.BoxGeometry(0.136, 0.136, 0.092));
  const postShaftGeo = trackGeo(new THREE.BoxGeometry(0.108, 0.108, 0.840));
  const postInlayXGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.054, 0.540));
  const postInlayYGeo = trackGeo(new THREE.BoxGeometry(0.054, 0.008, 0.540));
  const postNeckGeo = trackGeo(new THREE.BoxGeometry(0.132, 0.132, 0.026));
  const postCapGeo = trackGeo(new THREE.BoxGeometry(0.150, 0.150, 0.032));
  const postCrownGeo = trackGeo(new THREE.BoxGeometry(0.118, 0.118, 0.018));

  const lantBaseGeo = trackGeo(new THREE.BoxGeometry(0.098, 0.098, 0.016));
  const lantGlassGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.068, 0.116));
  const lantMullGeo = trackGeo(new THREE.BoxGeometry(0.009, 0.009, 0.124));
  const lantRoof1Geo = trackGeo(new THREE.BoxGeometry(0.112, 0.112, 0.016));
  const lantRoof2Geo = trackGeo(new THREE.BoxGeometry(0.078, 0.078, 0.024));
  const lantRoof3Geo = trackGeo(new THREE.BoxGeometry(0.036, 0.036, 0.018));
  const lantTipGeo = trackGeo(new THREE.SphereGeometry(0.013, 10, 8));

  const finBaseGeo = trackGeo(makeVerticalCylinder(THREE, 0.024, 0.030, 0.016, 14));
  const finNeckGeo = trackGeo(makeVerticalCylinder(THREE, 0.012, 0.016, 0.020, 12));
  const finBallGeo = trackGeo(new THREE.SphereGeometry(0.028, 14, 12));
  const finPearlGeo = trackGeo(new THREE.SphereGeometry(0.009, 10, 8));

  const addNewelPost = (px, py, isLantern = false) => {
    const pg = new THREE.Group();
    pg.position.set(px, py, 0);

    const plinth = new THREE.Mesh(postPlinthGeo, mats.hearthSlate);
    plinth.position.set(0, 0, 0.017);
    plinth.receiveShadow = true;
    pg.add(plinth);

    const base = new THREE.Mesh(postBaseGeo, mats.darkWalnut);
    base.position.set(0, 0, 0.080);
    base.castShadow = true;
    base.receiveShadow = true;
    pg.add(base);

    const shaft = new THREE.Mesh(postShaftGeo, mats.darkWalnut);
    shaft.position.set(0, 0, 0.546);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pg.add(shaft);

    // Subtle mist-slate recessed panel inlays on all 4 vertical faces (crisp 360-deg detail!)
    for (const s of [-1, 1]) {
      const ix = new THREE.Mesh(postInlayXGeo, mats.wainscotRecess);
      ix.position.set(s * 0.053, 0, 0.520);
      pg.add(ix);
      const iy = new THREE.Mesh(postInlayYGeo, mats.wainscotRecess);
      iy.position.set(0, s * 0.053, 0.520);
      pg.add(iy);
    }

    const neck = new THREE.Mesh(postNeckGeo, mats.darkWalnut);
    neck.position.set(0, 0, 0.979);
    neck.castShadow = true;
    pg.add(neck);

    const cap = new THREE.Mesh(postCapGeo, mats.darkWalnut);
    cap.position.set(0, 0, 1.008);
    cap.castShadow = true;
    cap.receiveShadow = true;
    pg.add(cap);

    const crown = new THREE.Mesh(postCrownGeo, mats.darkWalnut);
    crown.position.set(0, 0, 1.033);
    crown.castShadow = true;
    pg.add(crown);

    if (isLantern) {
      // Frosted-glass brushed-nickel Nordic terrace post lantern (soft twilight ivory glow, zero yellow robot wash!)
      const lBase = new THREE.Mesh(lantBaseGeo, mats.brushedNickel);
      lBase.position.set(0, 0, 1.050);
      pg.add(lBase);

      const lGlass = new THREE.Mesh(lantGlassGeo, lanternGlassMat);
      lGlass.position.set(0, 0, 1.116);
      pg.add(lGlass);

      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const mull = new THREE.Mesh(lantMullGeo, mats.brushedNickel);
          mull.position.set(sx * 0.041, sy * 0.041, 1.116);
          pg.add(mull);
        }
      }

      const r1 = new THREE.Mesh(lantRoof1Geo, mats.brushedNickel);
      r1.position.set(0, 0, 1.182);
      r1.castShadow = true;
      pg.add(r1);
      const r2 = new THREE.Mesh(lantRoof2Geo, mats.brushedNickel);
      r2.position.set(0, 0, 1.202);
      pg.add(r2);
      const r3 = new THREE.Mesh(lantRoof3Geo, mats.brushedNickel);
      r3.position.set(0, 0, 1.223);
      pg.add(r3);
      const tip = new THREE.Mesh(lantTipGeo, mats.brass);
      tip.position.set(0, 0, 1.242);
      pg.add(tip);

      const halo = createGlowSprite(0xfff0c8, 0.24, 0.42);
      halo.position.set(0, 0, 1.118);
      pg.add(halo);
      twinkleLights.push({
        mesh: lGlass,
        sprite: halo,
        baseScale: 0.24,
        baseOp: 0.42,
        phase: (px * 1.3 + py * 2.1) % (Math.PI * 2),
        speed: 1.4,
      });
    } else {
      // Sleek turned brushed-nickel ball finial with champagne-brass top pearl
      const fb = new THREE.Mesh(finBaseGeo, mats.brushedNickel);
      fb.position.set(0, 0, 1.050);
      pg.add(fb);
      const fn = new THREE.Mesh(finNeckGeo, mats.brushedNickel);
      fn.position.set(0, 0, 1.066);
      pg.add(fn);
      const fBall = new THREE.Mesh(finBallGeo, mats.brushedNickel);
      fBall.position.set(0, 0, 1.096);
      fBall.castShadow = true;
      pg.add(fBall);
      const fPearl = new THREE.Mesh(finPearlGeo, mats.brass);
      fPearl.position.set(0, 0, 1.128);
      pg.add(fPearl);
    }

    fenceGroup.add(pg);
  };

  // Builder for one balustrade bay between (x0,y0) and (x1,y1)
  const addFenceBay = (x0, y0, x1, y1, hasSwag = false, inNX = 0, inNY = -1, fullSpan = false) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.05) return;
    const ang = Math.atan2(dy, dx);
    const span = fullSpan ? len : Math.max(0.08, len - 0.104);

    const bg = new THREE.Group();
    bg.position.set(0.5 * (x0 + x1), 0.5 * (y0 + y1), 0);
    bg.rotation.z = ang;

    // 1. Mist-slate bottom curb rail + crisp white beveled curb cap
    const curb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.02, 0.092, 0.084)), mats.wainscot);
    curb.position.set(0, 0, 0.042);
    curb.castShadow = true;
    curb.receiveShadow = true;
    bg.add(curb);

    const curbCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.02, 0.106, 0.020)), mats.darkWalnut);
    curbCap.position.set(0, 0, 0.094);
    curbCap.receiveShadow = true;
    bg.add(curbCap);

    // 2. Lower white horizontal rail (z = 0.155)
    const lowRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.02, 0.054, 0.038)), mats.darkWalnut);
    lowRail.position.set(0, 0, 0.155);
    lowRail.castShadow = true;
    lowRail.receiveShadow = true;
    bg.add(lowRail);

    // 3. Subtle cool mist-slate Nordic upper frieze divider bar (z = 0.755)
    const friezeBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.02, 0.036, 0.022)), mats.wainscot);
    friezeBar.position.set(0, 0, 0.755);
    friezeBar.castShadow = true;
    bg.add(friezeBar);

    // 4. Upper white sub-rail (z = 0.840)
    const upRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.02, 0.054, 0.036)), mats.darkWalnut);
    upRail.position.set(0, 0, 0.840);
    upRail.castShadow = true;
    upRail.receiveShadow = true;
    bg.add(upRail);

    // 5. Profiled beveled alabaster-white top handrail (top at z = 0.924 m!)
    const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.03, 0.092, 0.040)), mats.darkWalnut);
    topRail.position.set(0, 0, 0.888);
    topRail.castShadow = true;
    topRail.receiveShadow = true;
    bg.add(topRail);

    const topCrest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(span + 0.03, 0.066, 0.016)), mats.darkWalnut);
    topCrest.position.set(0, 0, 0.916);
    topCrest.receiveShadow = true;
    bg.add(topCrest);

    fenceGroup.add(bg);

    // Collect vertical square balusters spaced cleanly every ~0.145 m along this bay
    const usable = Math.max(0.06, span - 0.06);
    const nBal = Math.max(1, Math.floor(usable / 0.145));
    const ux = dx / len;
    const uy = dy / len;
    for (let i = 0; i < nBal; i++) {
      const f = (i + 0.5) / nBal - 0.5;
      const dist = f * usable;
      balusterSpecs.push({
        x: 0.5 * (x0 + x1) + ux * dist,
        y: 0.5 * (y0 + y1) + uy * dist,
        ang,
      });
    }

    if (hasSwag) {
      swagSpecs.push({ x0, y0, x1, y1, inNX, inNY });
    }
  };

  // Perimeter layout: Left (-7.25), Back-Left (joining hearth at -1.48), Back-Right (+0.78..+4.35), Right (+4.35)
  const fpJoinL = -1.48;
  const fpJoinR = 0.78;

  // Left Run (x = xL = -7.25, y ∈ [-3.85, +2.38], 3 equal bays)
  const leftYs = [yFront, yFront + dY / 3, yFront + (2 * dY) / 3, yBack];
  for (let i = 0; i < leftYs.length - 1; i++) {
    addFenceBay(xL, leftYs[i], xL, leftYs[i + 1], i === 1, 1, 0);
  }
  addNewelPost(xL, leftYs[0], true);  // Front-Left Corner Lantern
  addNewelPost(xL, leftYs[1], false);
  addNewelPost(xL, leftYs[2], false);
  addNewelPost(xL, leftYs[3], true);  // Back-Left Corner Lantern
  bowSpecs.push({ x: xL + 0.088, y: leftYs[1], z: 0.87, rotZ: Math.PI / 2 });
  bowSpecs.push({ x: xL + 0.088, y: leftYs[2], z: 0.87, rotZ: Math.PI / 2 });

  // Back-Left Run (y = yBack = +2.38, x ∈ [-7.25, -1.48], 3 equal bays + clean stub join into hearth stone)
  const blSpan = fpJoinL - xL;
  const blXs = [xL, xL + blSpan / 3, xL + (2 * blSpan) / 3, fpJoinL];
  for (let i = 0; i < blXs.length - 1; i++) {
    addFenceBay(blXs[i], yBack, blXs[i + 1], yBack, true, 0, -1);
  }
  addNewelPost(blXs[1], yBack, false);
  addNewelPost(blXs[2], yBack, false);
  addNewelPost(blXs[3], yBack, true); // Hearth-Left Lantern Post (stands clear beside mantel garland!)
  // Seamless white balustrade stub bridging hearth-left post (-1.48) cleanly into limestone side wall (-1.14)
  addFenceBay(fpJoinL + 0.04, yBack, -1.14, yBack, false, 0, -1, true);
  for (const bx of [blXs[1], blXs[2], blXs[3]]) {
    bowSpecs.push({ x: bx, y: yBack - 0.088, z: 0.87, rotZ: 0 });
  }

  // Back-Right Run (y = yBack = +2.38, x ∈ [+0.78, +4.35], 2 equal bays + clean stub join into hearth stone)
  const brSpan = xR - fpJoinR;
  const brXs = [fpJoinR, fpJoinR + brSpan * 0.5, xR];
  for (let i = 0; i < brXs.length - 1; i++) {
    addFenceBay(brXs[i], yBack, brXs[i + 1], yBack, true, 0, -1);
  }
  addNewelPost(brXs[0], yBack, true); // Hearth-Right Lantern Post (stands clear beside mantel garland!)
  addNewelPost(brXs[1], yBack, false);
  addNewelPost(brXs[2], yBack, true); // Back-Right Corner Lantern
  // Seamless white balustrade stub bridging limestone side wall (+0.44) cleanly into hearth-right post (+0.78)
  addFenceBay(0.44, yBack, fpJoinR - 0.04, yBack, false, 0, -1, true);
  for (const bx of [brXs[0], brXs[1]]) {
    bowSpecs.push({ x: bx, y: yBack - 0.088, z: 0.87, rotZ: 0 });
  }

  // Right Run (x = xR = +4.35, y ∈ [-3.85, +2.38], 3 equal bays)
  const rightYs = [yBack, yFront + (2 * dY) / 3, yFront + dY / 3, yFront];
  for (let i = 0; i < rightYs.length - 1; i++) {
    addFenceBay(xR, rightYs[i], xR, rightYs[i + 1], i === 1, -1, 0);
  }
  addNewelPost(xR, rightYs[1], false);
  addNewelPost(xR, rightYs[2], false);
  addNewelPost(xR, rightYs[3], true); // Front-Right Corner Lantern
  bowSpecs.push({ x: xR - 0.088, y: rightYs[1], z: 0.87, rotZ: -Math.PI / 2 });
  bowSpecs.push({ x: xR - 0.088, y: rightYs[2], z: 0.87, rotZ: -Math.PI / 2 });

  // ONE InstancedMesh for ALL vertical architectural balusters across the entire 3-sided fence!
  const balusterGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.028, 0.665));
  const balInst = new THREE.InstancedMesh(balusterGeo, mats.darkWalnut, balusterSpecs.length);
  balInst.castShadow = true;
  balInst.receiveShadow = true;
  for (let i = 0; i < balusterSpecs.length; i++) {
    const b = balusterSpecs[i];
    fDummy.position.set(b.x, b.y, 0.498);
    fDummy.rotation.set(0, 0, b.ang);
    fDummy.scale.set(1, 1, 1);
    fDummy.updateMatrix();
    balInst.setMatrixAt(i, fDummy.matrix);
  }
  balInst.instanceMatrix.needsUpdate = true;
  fenceGroup.add(balInst);

  // Festive Draped Spruce Garland Swags along the 5 Back bays + Center Left & Right bays (alpha-tested InstancedMesh!)
  const fGarlandRng = mulberry32(20261225);
  const fFrondsPerBay = 36;
  const fTotalFronds = swagSpecs.length * fFrondsPerBay;
  const fFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.125, 0.150));
  const fFrondInst = new THREE.InstancedMesh(fFrondGeo, mats.spruceFrond, fTotalFronds);
  fFrondInst.castShadow = true;
  fFrondInst.receiveShadow = true;
  const fSpruceTints = [
    new THREE.Color(0x9ab8a4),
    new THREE.Color(0xc2dac8),
    new THREE.Color(0x82a690),
    new THREE.Color(0xd5e6da),
    new THREE.Color(0x8eb09a),
  ];
  const fBerries = [];
  const fBaubles = [];
  let fIdx = 0;

  for (const sw of swagSpecs) {
    const off = 0.064;
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const sx = sw.x0 + (sw.x1 - sw.x0) * (0.04 + 0.92 * t) + sw.inNX * off;
      const sy = sw.y0 + (sw.y1 - sw.y0) * (0.04 + 0.92 * t) + sw.inNY * off;
      const sag = Math.sin(t * Math.PI) * 0.18;
      pts.push(new THREE.Vector3(sx, sy, 0.855 - sag));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const spine = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 22, 0.015, 7, false)), mats.spruceStem);
    fenceGroup.add(spine);

    for (let j = 0; j < fFrondsPerBay; j++) {
      const u = j / (fFrondsPerBay - 1);
      const pt = curve.getPoint(u);
      const tang = curve.getTangent(u);
      const rad = fGarlandRng() * Math.PI * 2;
      fDir.set(
        tang.x * 0.40 + sw.inNX * (0.55 + fGarlandRng() * 0.35) + Math.cos(rad) * 0.35,
        tang.y * 0.40 + sw.inNY * (0.55 + fGarlandRng() * 0.35) + Math.sin(rad) * 0.35,
        tang.z * 0.35 - 0.25 + (fGarlandRng() - 0.5) * 0.55
      ).normalize();
      fDummy.position.set(
        pt.x + (fGarlandRng() - 0.5) * 0.028,
        pt.y + (fGarlandRng() - 0.5) * 0.028,
        pt.z + (fGarlandRng() - 0.5) * 0.024
      );
      fDummy.quaternion.setFromUnitVectors(fUp, fDir);
      fDummy.rotateZ(fGarlandRng() * Math.PI * 2);
      const sc = 0.72 + fGarlandRng() * 0.42;
      fDummy.scale.set(sc, sc, sc);
      fDummy.updateMatrix();
      fFrondInst.setMatrixAt(fIdx, fDummy.matrix);
      fFrondInst.setColorAt(fIdx, fSpruceTints[Math.floor(fGarlandRng() * fSpruceTints.length)]);
      fIdx++;

      if (j % 5 === 2) {
        fBerries.push([pt.x + sw.inNX * 0.042, pt.y + sw.inNY * 0.042, pt.z - 0.008]);
      } else if (j % 9 === 4) {
        fBaubles.push([pt.x + sw.inNX * 0.045, pt.y + sw.inNY * 0.045, pt.z - 0.012]);
      }
    }

    // 7 delicate twinkling warm-white fairy bulbs woven gently along each garland swag
    for (let k = 0; k < 7; k++) {
      const pt = curve.getPoint((k + 0.5) / 7);
      addTwinkleBulb(
        fenceGroup,
        pt.x + sw.inNX * 0.045,
        pt.y + sw.inNY * 0.045,
        pt.z - 0.006,
        0xfff2cc,
        0.0085,
        0.088,
        fGarlandRng()
      );
    }
  }
  fFrondInst.instanceMatrix.needsUpdate = true;
  if (fFrondInst.instanceColor) fFrondInst.instanceColor.needsUpdate = true;
  fenceGroup.add(fFrondInst);

  if (fBerries.length > 0) {
    const fBerryGeo = trackGeo(new THREE.SphereGeometry(0.011, 8, 6));
    const fBerryInst = new THREE.InstancedMesh(fBerryGeo, mats.rubyBerry, fBerries.length);
    for (let i = 0; i < fBerries.length; i++) {
      fDummy.position.set(fBerries[i][0], fBerries[i][1], fBerries[i][2]);
      fDummy.rotation.set(0, 0, 0);
      fDummy.scale.setScalar(1);
      fDummy.updateMatrix();
      fBerryInst.setMatrixAt(i, fDummy.matrix);
    }
    fBerryInst.instanceMatrix.needsUpdate = true;
    fenceGroup.add(fBerryInst);
  }
  if (fBaubles.length > 0) {
    const fBaubleGeo = trackGeo(new THREE.SphereGeometry(0.017, 10, 8));
    const fBaubleInst = new THREE.InstancedMesh(fBaubleGeo, mats.goldBauble, fBaubles.length);
    for (let i = 0; i < fBaubles.length; i++) {
      fDummy.position.set(fBaubles[i][0], fBaubles[i][1], fBaubles[i][2]);
      fDummy.rotation.set(0, 0, 0);
      fDummy.scale.setScalar(1);
      fDummy.updateMatrix();
      fBaubleInst.setMatrixAt(i, fDummy.matrix);
    }
    fBaubleInst.instanceMatrix.needsUpdate = true;
    fenceGroup.add(fBaubleInst);
  }

  // Festive crimson satin ribbon bows tying the garland swags cleanly to the newel posts
  for (const bw of bowSpecs) {
    const bow = makeRibbonBow(0.72);
    bow.position.set(bw.x, bw.y, bw.z);
    bow.rotation.z = bw.rotZ;
    fenceGroup.add(bow);
  }

  // =========================================================================
  // 3. STANDALONE LOW-PROFILE LIMESTONE PAVILION HEARTH (x = -0.35, y = yBack - 0.02, z <= 1.48 m!)
  //    Finished cleanly on all 4 sides (front, left/right returns & rear masonry) for 360-deg orbit!
  // =========================================================================
  const fp = new THREE.Group();
  fp.name = "cinema_stone_fireplace";
  fp.position.set(-0.35, yBack - 0.02, 0.0);
  group.add(fp);

  // Limestone structural masonry core recessed behind 3D relief stone blocks (z <= 1.36 m, zero tall chimney!)
  const hearthCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.74, 0.62, 0.10)), mats.stoneCore);
  hearthCore.position.set(0, -0.18, 0.05);
  hearthCore.receiveShadow = true;
  fp.add(hearthCore);

  // Beveled honed Nordic blue-gray slate hearth cap slab
  const hearthCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.82, 0.68, 0.042)), mats.hearthSlate);
  hearthCap.position.set(0, -0.20, 0.116);
  hearthCap.castShadow = true;
  hearthCap.receiveShadow = true;
  fp.add(hearthCap);

  // Floor Contact-AO grounding the freestanding hearth slab onto the herringbone parquet!
  const hearthAO = createAOPlane(1.12, 0.50, 0.48);
  hearthAO.position.set(0, -0.22, 0.0012);
  fp.add(hearthAO);

  // Mortar backing for left/right piers, lintel, and solid rear stone wall (z = 0.12..1.35 m ONLY!)
  for (const sx of [-1, 1]) {
    const pierCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.44, 1.24)), mats.stoneCore);
    pierCore.position.set(sx * 0.62, -0.11, 0.74);
    pierCore.castShadow = true;
    pierCore.receiveShadow = true;
    fp.add(pierCore);
  }
  const lintelCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.44, 0.36)), mats.stoneCore);
  lintelCore.position.set(0, -0.11, 1.18);
  lintelCore.castShadow = true;
  lintelCore.receiveShadow = true;
  fp.add(lintelCore);

  // Finished rear stone core sealing back of firebox cleanly for 360-deg orbits!
  const rearCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.58, 0.14, 1.24)), mats.stoneCore);
  rearCore.position.set(0, 0.05, 0.74);
  rearCore.castShadow = true;
  rearCore.receiveShadow = true;
  fp.add(rearCore);

  // 3A. Staggered 3D Relief Neutral Pale Architectural Limestone Blocks on ALL 4 SIDES (z <= 1.34 m!)
  const stoneRng = mulberry32(19871225);
  const stoneSpecs = [];
  const cotswoldPalette = [
    new THREE.Color(0xe5e5e3),
    new THREE.Color(0xdad9d7),
    new THREE.Color(0xefefed),
    new THREE.Color(0xd2d3d5),
    new THREE.Color(0xe0e0de),
    new THREE.Color(0xf2f2f1),
    new THREE.Color(0xcfcfd1),
  ];

  // Helper to lay staggered running-bond stone courses on front (-Y) or back (+Y) face
  const addFrontCourses = (xMin, xMax, zMin, zMax, yFace, courseH = 0.135, faceDirY = -1) => {
    const rows = Math.max(1, Math.round((zMax - zMin) / courseH));
    const rh = (zMax - zMin) / rows;
    for (let r = 0; r < rows; r++) {
      const zc = zMin + (r + 0.5) * rh;
      let x = xMin + (r % 2 === 1 ? -0.06 : 0.0);
      while (x < xMax - 0.02) {
        const bw = Math.min(xMax - x, 0.18 + stoneRng() * 0.16);
        const x0 = Math.max(xMin, x);
        const x1 = Math.min(xMax, x + bw);
        const w = x1 - x0 - 0.008;
        if (w > 0.05) {
          const depth = 0.022 + stoneRng() * 0.018;
          stoneSpecs.push({
            pos: [0.5 * (x0 + x1), yFace + faceDirY * depth * 0.36, zc],
            scale: [w, depth, rh - 0.008],
            rot: [(stoneRng() - 0.5) * 0.018, (stoneRng() - 0.5) * 0.016, (stoneRng() - 0.5) * 0.016],
            color: cotswoldPalette[Math.floor(stoneRng() * cotswoldPalette.length)],
          });
        }
        x += bw;
      }
    }
  };

  const addSideCourses = (xFace, sideSign, yMin, yMax, zMin, zMax, courseH = 0.135) => {
    const rows = Math.max(1, Math.round((zMax - zMin) / courseH));
    const rh = (zMax - zMin) / rows;
    for (let r = 0; r < rows; r++) {
      const zc = zMin + (r + 0.5) * rh;
      let y = yMin + (r % 2 === 1 ? -0.04 : 0.0);
      while (y < yMax - 0.02) {
        const bd = Math.min(yMax - y, 0.15 + stoneRng() * 0.12);
        const y0 = Math.max(yMin, y);
        const y1 = Math.min(yMax, y + bd);
        const d = y1 - y0 - 0.008;
        if (d > 0.04) {
          const thick = 0.020 + stoneRng() * 0.016;
          stoneSpecs.push({
            pos: [xFace + sideSign * thick * 0.36, 0.5 * (y0 + y1), zc],
            scale: [thick, d, rh - 0.008],
            rot: [0, 0, (stoneRng() - 0.5) * 0.016],
            color: cotswoldPalette[Math.floor(stoneRng() * cotswoldPalette.length)],
          });
        }
        y += bd;
      }
    }
  };

  // Front piers & lintel (z = 0.14..1.34 m), Left/Right side quoins, AND full finished Rear stone face!
  addFrontCourses(-0.80, -0.44, 0.14, 1.33, -0.33, 0.13, -1);
  addFrontCourses(0.44, 0.80, 0.14, 1.33, -0.33, 0.13, -1);
  addFrontCourses(-0.45, 0.45, 0.99, 1.33, -0.33, 0.165, -1);
  addFrontCourses(-0.79, 0.79, 0.14, 1.33, 0.12, 0.145, +1);
  addSideCourses(-0.79, -1, -0.32, 0.12, 0.14, 1.33, 0.145);
  addSideCourses(0.79, 1, -0.32, 0.12, 0.14, 1.33, 0.145);

  const stoneBlockGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const stoneInst = new THREE.InstancedMesh(stoneBlockGeo, mats.stoneBlock, stoneSpecs.length);
  stoneInst.castShadow = true;
  stoneInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stoneSpecs.length; i++) {
    const s = stoneSpecs[i];
    dummy.position.set(s.pos[0], s.pos[1], s.pos[2]);
    dummy.rotation.set(s.rot[0], s.rot[1], s.rot[2]);
    dummy.scale.set(s.scale[0], s.scale[1], s.scale[2]);
    dummy.updateMatrix();
    stoneInst.setMatrixAt(i, dummy.matrix);
    stoneInst.setColorAt(i, s.color);
  }
  stoneInst.instanceMatrix.needsUpdate = true;
  if (stoneInst.instanceColor) stoneInst.instanceColor.needsUpdate = true;
  fp.add(stoneInst);

  // 3B. Stepped Architectural White Mantel Shelf & Flat Top Coping (seals hearth cleanly at z = 1.47 m <= 1.50 m!)
  const mantleLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.78, 0.50, 0.055)), mats.darkWalnut);
  mantleLower.position.set(0, -0.14, 1.355);
  mantleLower.castShadow = true;
  mantleLower.receiveShadow = true;
  fp.add(mantleLower);

  const mantleTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 0.58, 0.088)), mats.darkWalnut);
  mantleTop.position.set(0, -0.16, 1.425);
  mantleTop.castShadow = true;
  mantleTop.receiveShadow = true;
  fp.add(mantleTop);

  // Decorative stepped corbel brackets supporting front mantel overhang
  for (const cxCorb of [-0.72, -0.50, 0.50, 0.72]) {
    const cTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.16, 0.10)), mats.darkWalnut);
    cTop.position.set(cxCorb, -0.37, 1.29);
    fp.add(cTop);
    const cBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.12, 0.14)), mats.darkWalnut);
    cBot.position.set(cxCorb, -0.35, 1.18);
    fp.add(cBot);
  }

  // 3C. Recessed Blackened Cast-Iron Firebox, Ribbed Fireback, Wrought Grate & Charred Birch Logs
  const fireBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.90, 0.10, 0.86)), mats.sootIron);
  fireBack.position.set(0, 0.04, 0.55);
  fp.add(fireBack);
  // Subtle relief decorative cast-iron fireback arch & ribs
  const fbArchGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.018, 8, 20, Math.PI));
  fbArchGeo.rotateX(Math.PI / 2);
  const fbArch = new THREE.Mesh(fbArchGeo, mats.castIron);
  fbArch.position.set(0, -0.015, 0.52);
  fp.add(fbArch);
  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.36, 0.86)), mats.sootIron);
    sideWall.position.set(sx * 0.44, -0.14, 0.55);
    fp.add(sideWall);
  }
  const ironHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.94, 0.05, 0.075)), mats.castIron);
  ironHood.position.set(0, -0.36, 0.96);
  fp.add(ironHood);

  // Wrought-iron fireplace grate & twin brass-finial andirons
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.28, 0.016)), mats.castIron);
    bar.position.set(i * 0.095, -0.15, 0.175);
    fp.add(bar);
  }
  for (const sx of [-0.36, 0.36]) {
    const post = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.014, 0.018, 0.22, 10)), mats.castIron);
    post.position.set(sx, -0.28, 0.24);
    fp.add(post);
    const orb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 12, 10)), mats.agedBrass);
    orb.position.set(sx, -0.28, 0.365);
    fp.add(orb);
  }

  // Glowing ember coal bed + 28 sculpted glowing charcoal ember chunks (InstancedMesh!)
  emberBedMat = makeMat({
    color: 0x2b0a02,
    emissive: 0xff4604,
    emissiveIntensity: 2.6,
    roughness: 0.88,
  });
  const emberBed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.26, 0.045)), emberBedMat);
  emberBed.position.set(0, -0.14, 0.155);
  fp.add(emberBed);

  const coalGeo = trackGeo(new THREE.DodecahedronGeometry(0.026, 0));
  const coalInst = new THREE.InstancedMesh(coalGeo, emberBedMat, 28);
  const cRng = mulberry32(6661);
  for (let i = 0; i < 28; i++) {
    dummy.position.set((cRng() - 0.5) * 0.62, -0.14 + (cRng() - 0.5) * 0.20, 0.175 + cRng() * 0.025);
    dummy.rotation.set(cRng() * 3, cRng() * 3, cRng() * 3);
    dummy.scale.set(0.7 + cRng() * 0.9, 0.6 + cRng() * 0.8, 0.5 + cRng() * 0.6);
    dummy.updateMatrix();
    coalInst.setMatrixAt(i, dummy.matrix);
  }
  coalInst.instanceMatrix.needsUpdate = true;
  fp.add(coalInst);

  // Stacked charred oak/birch logs with glowing orange ember fissure stripes
  const logMat = makeMat({
    color: 0x2a180e,
    roughness: 0.94,
    emissive: 0x8a2404,
    emissiveIntensity: 0.55,
  });
  const crackMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff6a14 }));
  const logSpecs = [
    [-0.14, -0.12, 0.21, 0.050, 0.46, 0.16],
    [0.14, -0.14, 0.21, 0.048, 0.44, -0.20],
    [0.0, -0.10, 0.27, 0.046, 0.52, 0.05],
    [-0.05, -0.17, 0.30, 0.038, 0.42, -0.32],
    [0.08, -0.15, 0.29, 0.034, 0.38, 0.28],
  ];
  for (const [lx, ly, lz, lr, ll, rotZ] of logSpecs) {
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    lg.rotation.set(0, 0, Math.PI / 2 + rotZ);
    const log = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(lr, lr * 1.08, ll, 12)), logMat);
    lg.add(log);
    // Glowing ember fissure along bottom underside of each log
    const fissure = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(lr * 0.35, ll * 0.65, 0.008)), crackMat);
    fissure.position.set(0, 0, -lr * 0.86);
    lg.add(fissure);
    fp.add(lg);
  }

  // Layered animated crackling flame tongues (sculpted teardrop alpha textures!)
  const flameTexs = [
    trackTex(makeFlameTongueTexture(THREE, "rgba(255,254,230,0.98)", "rgba(255,190,62,0.82)", "rgba(255,72,8,0.18)")),
    trackTex(makeFlameTongueTexture(THREE, "rgba(255,242,186,0.95)", "rgba(255,134,26,0.75)", "rgba(224,38,4,0.14)")),
    trackTex(makeFlameTongueTexture(THREE, "rgba(255,220,126,0.90)", "rgba(248,88,12,0.68)", "rgba(184,22,2,0.10)")),
  ];
  const flameRng = mulberry32(45109);
  for (let i = 0; i < 11; i++) {
    const fx = (i - 5) * 0.054 + (flameRng() - 0.5) * 0.025;
    const fy = -0.14 + (flameRng() - 0.5) * 0.08;
    const fH = 0.28 + (1 - Math.abs(i - 5) / 5.5) * 0.28 + flameRng() * 0.08;
    const fW = 0.14 + flameRng() * 0.07;
    const fMat = trackMat(new THREE.SpriteMaterial({
      map: flameTexs[i % flameTexs.length] || glowHaloTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }));
    const sp = new THREE.Sprite(fMat);
    sp.position.set(fx, fy, 0.22 + fH * 0.42);
    sp.scale.set(fW, fH, 1);
    fp.add(sp);
    flameLayers.push({
      mesh: sp,
      baseX: fx,
      baseZ: 0.22 + fH * 0.42,
      baseScaleX: fW,
      baseScaleZ: fH,
      phase: flameRng() * Math.PI * 2,
      speed: 6.2 + flameRng() * 5.2,
    });
  }

  // 3D. 65 Rising Glowing Fireplace Ember Sparks (turbulent upward drift & respawn!)
  const emberCount = 65;
  const emberPos = new Float32Array(emberCount * 3);
  const emberVel = new Float32Array(emberCount * 3);
  const emberPhase = new Float32Array(emberCount);
  const eRng = mulberry32(9001);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (eRng() - 0.5) * 0.54;
    emberPos[i * 3 + 1] = -0.16 + (eRng() - 0.5) * 0.14;
    emberPos[i * 3 + 2] = 0.22 + eRng() * 0.68;
    emberVel[i * 3] = (eRng() - 0.5) * 0.10;
    emberVel[i * 3 + 1] = (eRng() - 0.5) * 0.04;
    emberVel[i * 3 + 2] = 0.28 + eRng() * 0.36;
    emberPhase[i] = eRng() * Math.PI * 2;
  }
  const emberGeo = trackGeo(new THREE.BufferGeometry());
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
  const emberMat = trackMat(new THREE.PointsMaterial({
    color: 0xffa638,
    map: glowHaloTex,
    size: 0.028,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const emberPts = new THREE.Points(emberGeo, emberMat);
  fp.add(emberPts);
  emberSparks = { points: emberPts, posArr: emberPos, velArr: emberVel, phases: emberPhase };

  // 3E. Photoreal Alpha-Tested Spruce-Frond Mantle Garland (148 InstancedMesh needle sprays — ZERO cones!)
  const garlandRng = mulberry32(8088);
  const garlandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.95, -0.46, 1.06),
    new THREE.Vector3(-0.92, -0.47, 1.44),
    new THREE.Vector3(-0.46, -0.47, 1.42),
    new THREE.Vector3(0.0, -0.48, 1.38),
    new THREE.Vector3(0.46, -0.47, 1.42),
    new THREE.Vector3(0.92, -0.47, 1.44),
    new THREE.Vector3(0.95, -0.46, 1.06),
  ]);
  // Dark pine stem spine beneath the fronds
  const gSpine = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(garlandCurve, 36, 0.022, 8, false)), mats.spruceStem);
  fp.add(gSpine);

  const frondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.16, 0.19));
  const frondCount = 148;
  const frondInst = new THREE.InstancedMesh(frondGeo, mats.spruceFrond, frondCount);
  frondInst.castShadow = true;
  frondInst.receiveShadow = true;

  const spruceTints = [
    new THREE.Color(0x9ab8a4),
    new THREE.Color(0xc0d8c4),
    new THREE.Color(0x7fa38c),
    new THREE.Color(0xd2e4d6),
    new THREE.Color(0x88ab94),
  ];
  const upVec = new THREE.Vector3(0, 0, 1);
  const dirVec = new THREE.Vector3();
  const berryPositions = [];
  const conePositions = [];

  for (let i = 0; i < frondCount; i++) {
    const u = i / (frondCount - 1);
    const pt = garlandCurve.getPoint(u);
    const tang = garlandCurve.getTangent(u);
    // Fan fronds outward, downward, and slightly forward toward viewer (-Y)
    const radialAng = garlandRng() * Math.PI * 2;
    dirVec.set(
      tang.x * 0.45 + Math.cos(radialAng) * 0.55,
      -0.65 - garlandRng() * 0.45,
      tang.z * 0.35 + Math.sin(radialAng) * 0.55
    ).normalize();

    dummy.position.set(
      pt.x + (garlandRng() - 0.5) * 0.04,
      pt.y + (garlandRng() - 0.5) * 0.04,
      pt.z + (garlandRng() - 0.5) * 0.03
    );
    dummy.quaternion.setFromUnitVectors(upVec, dirVec);
    dummy.rotateZ(garlandRng() * Math.PI * 2);
    const sc = 0.72 + garlandRng() * 0.52;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    frondInst.setMatrixAt(i, dummy.matrix);
    frondInst.setColorAt(i, spruceTints[Math.floor(garlandRng() * spruceTints.length)]);

    if (i % 6 === 2) {
      berryPositions.push([pt.x, pt.y - 0.055, pt.z - 0.01]);
    }
    if (i % 14 === 5) {
      conePositions.push([pt.x, pt.y - 0.05, pt.z - 0.02]);
    }
  }
  frondInst.instanceMatrix.needsUpdate = true;
  if (frondInst.instanceColor) frondInst.instanceColor.needsUpdate = true;
  fp.add(frondInst);

  // Glossy crimson holly berry clusters (3 berries per cluster via InstancedMesh!)
  const berryGeo = trackGeo(new THREE.SphereGeometry(0.011, 8, 6));
  const berryInst = new THREE.InstancedMesh(berryGeo, mats.rubyBerry, berryPositions.length * 3);
  let bIdx = 0;
  for (const [bx, by, bz] of berryPositions) {
    for (const [ox, oy, oz] of [[0, 0, 0], [0.013, -0.005, 0.008], [-0.011, -0.004, -0.009]]) {
      dummy.position.set(bx + ox, by + oy, bz + oz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.85 + garlandRng() * 0.3);
      dummy.updateMatrix();
      berryInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  berryInst.instanceMatrix.needsUpdate = true;
  fp.add(berryInst);

  // Matte brown sculpted pinecones tucked along mantle garland
  const pcGeo = trackGeo(makeVerticalLathe(THREE, [
    [0.002, 0.0], [0.016, 0.012], [0.020, 0.030], [0.014, 0.048], [0.004, 0.058],
  ], 9));
  for (const [cxp, cyp, czp] of conePositions) {
    const pc = new THREE.Mesh(pcGeo, mats.pinecone);
    pc.position.set(cxp, cyp, czp);
    pc.rotation.set(1.1 + (garlandRng() - 0.5) * 0.4, (garlandRng() - 0.5) * 0.5, 0);
    fp.add(pc);
  }

  // Warm fairy LED bulbs + soft glow halos along mantle garland
  for (let i = 0; i < 16; i++) {
    const u = 0.06 + (i / 15) * 0.88;
    const pt = garlandCurve.getPoint(u);
    addTwinkleBulb(fp, pt.x, pt.y - 0.058, pt.z + (i % 2 === 0 ? 0.01 : -0.015), 0xffe094, 0.013, 0.11, garlandRng());
  }

  // Velvet crimson corner bows anchoring left & right garland drops
  for (const sx of [-0.90, 0.90]) {
    const bow = makeRibbonBow(1.15);
    bow.position.set(sx, -0.52, 1.44);
    fp.add(bow);
  }

  // 3F. 4 Sculpted Cable-Knit Wool Christmas Stockings with Faux-Fur Cuffs
  const stockPalette = [0x8c1622, 0x18452c, 0xdcccb0, 0xb27e28];
  const bootGeo = trackGeo(makeStockingBootGeometry(THREE));
  for (let i = 0; i < 4; i++) {
    const sx = -0.54 + i * 0.36;
    const st = new THREE.Group();
    st.position.set(sx, -0.47, 1.34);
    st.rotation.y = (i % 2 === 0 ? 0.05 : -0.05);

    // Brass hanging loop
    const loop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.018, 0.003, 6, 12)), mats.brass);
    loop.rotation.x = Math.PI / 2;
    loop.position.set(-0.032, 0.005, 0.025);
    st.add(loop);

    // Cable-knit sculpted boot
    const sMat = makeMat({
      color: stockPalette[i],
      map: kwSet.map,
      bumpMap: kwSet.bumpMap,
      bumpScale: 0.018,
      roughness: 0.94,
      metalness: 0.0,
    });
    const boot = new THREE.Mesh(bootGeo, sMat);
    boot.castShadow = true;
    st.add(boot);

    // Rounded plush sherpa fur cuff
    const cuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.054, 0.056, 0.070, 14)), mats.creamFur);
    cuff.rotation.x = Math.PI / 2;
    cuff.scale.set(1.08, 0.68, 1.0);
    cuff.position.set(0.002, 0, -0.024);
    st.add(cuff);
    fp.add(st);
  }

  // 3G. Low-Profile Brushed-Nickel Tabletop Wreath Medallion & Candlesticks Resting Directly on Mantel (no floating tall mirror!)
  const standBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.12, 0.022)), mats.brushedNickel);
  standBase.position.set(0, -0.18, 1.48);
  fp.add(standBase);
  const standPost = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.010, 0.012, 0.14, 10)), mats.brushedNickel);
  standPost.position.set(0, -0.18, 1.54);
  fp.add(standPost);

  const mirZ = 1.72;
  const mirrorFrame = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.21, 0.022, 12, 36)), mats.brushedNickel);
  mirrorFrame.rotation.x = Math.PI / 2;
  mirrorFrame.position.set(0, -0.18, mirZ);
  fp.add(mirrorFrame);

  const mirrorGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.196, 32)), mats.mirrorGlass);
  mirrorGlass.rotation.x = Math.PI / 2;
  mirrorGlass.position.set(0, -0.178, mirZ);
  fp.add(mirrorGlass);

  const mirrorBack = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.200, 32)), mats.brushedNickel);
  mirrorBack.rotation.x = -Math.PI / 2;
  mirrorBack.position.set(0, -0.170, mirZ);
  fp.add(mirrorBack);

  // Compact Miniature Alpha-Tested Spruce Wreath Medallion framed cleanly inside the tabletop mantel mirror
  const mWreath = new THREE.Group();
  mWreath.position.set(0, -0.194, mirZ);
  const mwR = 0.118;
  const mwCore = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(mwR, 0.012, 8, 24)), mats.spruceStem);
  mwCore.rotation.x = Math.PI / 2;
  mWreath.add(mwCore);

  const mwFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.056, 0.068));
  const mwCount = 28;
  const mwFronds = new THREE.InstancedMesh(mwFrondGeo, mats.spruceFrond, mwCount);
  const mwRng = mulberry32(5050);
  for (let i = 0; i < mwCount; i++) {
    const a = (i / mwCount) * Math.PI * 2;
    const sx = Math.cos(a) * mwR;
    const sz = Math.sin(a) * mwR;
    dirVec.set(-Math.sin(a) * 0.8 + Math.cos(a) * 0.35, -0.35, Math.cos(a) * 0.8 + Math.sin(a) * 0.35).normalize();
    dummy.position.set(sx, -0.006, sz);
    dummy.quaternion.setFromUnitVectors(upVec, dirVec);
    dummy.rotateZ(mwRng() * Math.PI);
    dummy.scale.setScalar(0.80 + mwRng() * 0.30);
    dummy.updateMatrix();
    mwFronds.setMatrixAt(i, dummy.matrix);
    mwFronds.setColorAt(i, spruceTints[i % spruceTints.length]);
    if (i % 4 === 0) {
      const berry = new THREE.Mesh(berryGeo, mats.rubyBerry);
      berry.scale.setScalar(0.75);
      berry.position.set(sx * 1.05, -0.022, sz * 1.05);
      mWreath.add(berry);
    } else if (i % 7 === 2) {
      const ball = new THREE.Mesh(berryGeo, mats.goldBauble);
      ball.scale.setScalar(0.92);
      ball.position.set(sx * 1.02, -0.022, sz * 1.02);
      mWreath.add(ball);
    }
  }
  mwFronds.instanceMatrix.needsUpdate = true;
  if (mwFronds.instanceColor) mwFronds.instanceColor.needsUpdate = true;
  mWreath.add(mwFronds);

  const mwBow = makeRibbonBow(0.68);
  mwBow.position.set(0, -0.020, mwR + 0.006);
  mWreath.add(mwBow);
  fp.add(mWreath);

  // Turned-brass mantle candlesticks on mantel ends (z = 1.47 m)
  for (const sx of [-0.74, 0.74]) {
    addBrassCandlestick(fp, sx, -0.18, 1.47, 0.22);
  }

  // =========================================================================
  // 4. OPEN-AIR DECK ACCENTS: VINTAGE STAGE AMP, NORDIC LOUNGE RUG & CORNER SPRUCE
  //    (Wall curtains, wall oil paintings & wall sconces cleanly removed for open balustrade terrace!)
  // =========================================================================

  // 4A. Vintage Tweed & Basket-Weave Grille Tube Guitar Amp in Back-Right Stage Corner (x=3.84, y=1.76, clear of right fence!)
  const amp = new THREE.Group();
  amp.position.set(3.84, 1.76, 0.0);
  amp.rotation.z = -0.45;

  const ampAO = createAOPlane(0.38, 0.28, 0.55);
  ampAO.position.set(0, 0, 0.0012);
  amp.add(ampAO);

  // Rubber feet + tweed wooden cabinet
  for (const sx of [-0.21, 0.21]) {
    for (const sy of [-0.11, 0.11]) {
      const foot = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.016, 0.018, 0.022, 10)), mats.castIron);
      foot.position.set(sx, sy, 0.011);
      amp.add(foot);
    }
  }
  const ampCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.30, 0.56)), mats.ampTweed);
  ampCab.position.set(0, 0, 0.30);
  ampCab.castShadow = true;
  ampCab.receiveShadow = true;
  amp.add(ampCab);

  // Recessed woven basket-weave speaker grille cloth + subtle inner brass piping
  const ampGrille = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.018, 0.37)), mats.ampGrille);
  ampGrille.position.set(0, -0.146, 0.27);
  amp.add(ampGrille);
  const ampPipe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.47, 0.010, 0.39)), mats.agedBrass);
  ampPipe.position.set(0, -0.142, 0.27);
  amp.add(ampPipe);

  // Brushed brass control plate, chicken-head knobs, leather handle & glowing amber jewel pilot lamp!
  const ampPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.016, 0.072)), mats.brass);
  ampPanel.position.set(0, -0.148, 0.515);
  amp.add(ampPanel);
  for (let k = 0; k < 5; k++) {
    const knob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.014, 0.018, 10)), mats.castIron);
    knob.position.set(-0.15 + k * 0.062, -0.162, 0.515);
    amp.add(knob);
  }
  // Glowing amber tube pilot jewel light + soft halo
  const jewel = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.011, 10, 8)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0xff8c24 }))
  );
  jewel.position.set(0.175, -0.160, 0.515);
  amp.add(jewel);
  const jewelHalo = createGlowSprite(0xff8420, 0.14, 0.85);
  jewelHalo.position.set(0.175, -0.172, 0.515);
  amp.add(jewelHalo);

  // Leather strap handle on top
  const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.032, 0.022)), mats.darkWalnut);
  handle.position.set(0, 0, 0.592);
  amp.add(handle);
  group.add(amp);

  // 4F. Nordic Woven Lounge Rug under Entertainment Wing ([-4.40, -0.10], EXACT 2.60 × 3.20 m symmetric with Stage Rug!)
  const nordicRugTex = makeNordicLoungeRugTextures(THREE);
  if (nordicRugTex.map) trackTex(nordicRugTex.map);
  if (nordicRugTex.bumpMap) trackTex(nordicRugTex.bumpMap);
  const nordicRugMat = makeMat({
    color: nordicRugTex.map ? 0xffffff : 0xd6d3cc,
    map: nordicRugTex.map,
    bumpMap: nordicRugTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.94,
    metalness: 0.0,
  });
  const loungeRugGrp = new THREE.Group();
  loungeRugGrp.name = "cinema_entertainment_lounge_rug";
  loungeRugGrp.position.set(-4.40, -0.10, 0.0012);

  const lRugW = 2.60, lRugD = 3.20;
  const loungeRugMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(lRugW, lRugD, 0.0020)), nordicRugMat);
  loungeRugMesh.receiveShadow = true;
  loungeRugGrp.add(loungeRugMesh);

  // 72 Braided woven cream fringe tassels along both y = ±1.60 short ends (1:1 symmetric with Stage Rug!)
  const lTasselGeo = trackGeo(new THREE.BoxGeometry(0.011, 0.074, 0.0020));
  const nLTassels = 36;
  const lTasselInst = new THREE.InstancedMesh(lTasselGeo, mats.creamFur, nLTassels * 2);
  let ltIdx = 0;
  for (const sy of [-1, 1]) {
    for (let i = 0; i < nLTassels; i++) {
      const tx = -lRugW * 0.485 + (i / (nLTassels - 1)) * (lRugW * 0.97);
      dummy.position.set(tx, sy * (lRugD * 0.5 + 0.035), -0.0002);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lTasselInst.setMatrixAt(ltIdx++, dummy.matrix);
    }
  }
  lTasselInst.instanceMatrix.needsUpdate = true;
  loungeRugGrp.add(lTasselInst);
  group.add(loungeRugGrp);

  // 4G. Lush Mini Frosted Corner Spruce in Back-Left Corner ([-5.76, +1.84, 0.0], clear of piano & corner balustrade!)
  const miniTree = new THREE.Group();
  miniTree.name = "cinema_corner_frosted_spruce";
  miniTree.position.set(-5.76, 1.84, 0.0);

  const mtAO = createAOPlane(0.28, 0.28, 0.36);
  mtAO.position.set(0, 0, 0.0012);
  miniTree.add(mtAO);

  // Sculpted matte-white ceramic planter pot with brushed-nickel rim collar
  const potGeo = trackGeo(makeVerticalLathe(THREE, [
    [0.105, 0.0], [0.112, 0.02], [0.145, 0.21], [0.156, 0.25], [0.146, 0.265], [0.125, 0.255],
  ], 22));
  const potMesh = new THREE.Mesh(potGeo, mats.darkWalnut);
  potMesh.castShadow = true;
  potMesh.receiveShadow = true;
  miniTree.add(potMesh);
  const potRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.152, 0.008, 8, 24)), mats.brushedNickel);
  potRim.position.set(0, 0, 0.252);
  miniTree.add(potRim);

  // Slim dark-bark trunk hidden cleanly inside dense spruce needle foliage
  const mtTrunk = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.007, 0.018, 0.98, 10)), mats.spruceStem);
  mtTrunk.position.set(0, 0, 0.72);
  mtTrunk.castShadow = true;
  miniTree.add(mtTrunk);

  // 176 Dense Alpha-Tested InstancedMesh Frosted Spruce Fronds across 10 overlapping whorls (zero bare pole!)
  const mtFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.175, 0.205));
  const mtWhorls = [
    { z: 0.31, r: 0.15, n: 22, sc: 1.08 },
    { z: 0.41, r: 0.14, n: 22, sc: 1.02 },
    { z: 0.51, r: 0.13, n: 20, sc: 0.96 },
    { z: 0.61, r: 0.115, n: 20, sc: 0.90 },
    { z: 0.71, r: 0.10, n: 18, sc: 0.84 },
    { z: 0.81, r: 0.085, n: 18, sc: 0.76 },
    { z: 0.91, r: 0.070, n: 16, sc: 0.68 },
    { z: 1.01, r: 0.055, n: 15, sc: 0.58 },
    { z: 1.11, r: 0.038, n: 14, sc: 0.48 },
    { z: 1.21, r: 0.018, n: 11, sc: 0.38 },
  ];
  const mtTotal = mtWhorls.reduce((acc, w) => acc + w.n, 0);
  const mtInst = new THREE.InstancedMesh(mtFrondGeo, mats.spruceFrond, mtTotal);
  mtInst.castShadow = true;
  mtInst.receiveShadow = true;
  const mtRng2 = mulberry32(991225);
  const frostedTints = [
    new THREE.Color(0x98baa6),
    new THREE.Color(0xb8d4c4),
    new THREE.Color(0x7fa890),
    new THREE.Color(0xcce2d6),
    new THREE.Color(0x88b098),
  ];
  let mtIdx = 0;
  for (let wi = 0; wi < mtWhorls.length; wi++) {
    const w = mtWhorls[wi];
    for (let bi = 0; bi < w.n; bi++) {
      const a = wi * 0.63 + (bi / w.n) * Math.PI * 2 + (mtRng2() - 0.5) * 0.22;
      const rad = w.r * (0.18 + mtRng2() * 0.55);
      const tiltZ = -0.32 + (wi / 9) * 0.68 + (mtRng2() - 0.5) * 0.18;
      dirVec.set(Math.cos(a), Math.sin(a), tiltZ).normalize();
      dummy.position.set(Math.cos(a) * rad, Math.sin(a) * rad, w.z + (mtRng2() - 0.5) * 0.028);
      dummy.quaternion.setFromUnitVectors(upVec, dirVec);
      dummy.rotateZ(mtRng2() * Math.PI * 2);
      const sc = w.sc * (0.86 + mtRng2() * 0.26);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      mtInst.setMatrixAt(mtIdx, dummy.matrix);
      mtInst.setColorAt(mtIdx, frostedTints[Math.floor(mtRng2() * frostedTints.length)]);
      mtIdx++;
    }
  }
  mtInst.instanceMatrix.needsUpdate = true;
  if (mtInst.instanceColor) mtInst.instanceColor.needsUpdate = true;
  miniTree.add(mtInst);

  // Delicate mini clearcoat ornaments & 16 twinkling warm-white fairy bulbs on frosted corner spruce
  const mtBaubleMats = [mats.rubyBerry, mats.goldBauble, mats.brushedNickel];
  const mtBallGeo = trackGeo(new THREE.SphereGeometry(0.020, 10, 8));
  for (let i = 0; i < 16; i++) {
    const u = i / 15;
    const ang = u * 4.2 * Math.PI * 2 + 0.35;
    const sz = 0.34 + u * 0.84;
    const sr = 0.26 * (1 - u * 0.78) + 0.025;
    addTwinkleBulb(miniTree, Math.cos(ang) * sr, Math.sin(ang) * sr, sz, 0xfff2cc, 0.009, 0.075, mtRng2());
    if (i < 14) {
      const ba = ang + 0.85;
      const b = new THREE.Mesh(mtBallGeo, mtBaubleMats[i % mtBaubleMats.length]);
      b.position.set(Math.cos(ba) * sr * 0.96, Math.sin(ba) * sr * 0.96, sz - 0.015);
      miniTree.add(b);
    }
  }
  // Miniature brushed-brass star finial atop corner spruce (z = 1.35 m)
  const mtStar = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.044, 0)), mats.brass);
  mtStar.scale.set(1.0, 0.45, 1.35);
  mtStar.position.set(0, 0, 1.35);
  mtStar.rotation.z = -Math.PI / 4;
  miniTree.add(mtStar);
  const mtStarHalo = createGlowSprite(0xfff0c8, 0.16, 0.45);
  mtStarHalo.position.set(0, 0, 1.35);
  miniTree.add(mtStarHalo);
  group.add(miniTree);

  // =========================================================================
  // 5. 320 OPEN-AIR FALLING SNOWFLAKES (BACKGROUND SKY) & 120 COOL BOKEH MOTES
  // =========================================================================
  const snowCount = 320;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 3);
  const snowBoxes = [
    { cx: -3.70, hw: 2.60, yMin: yBack + 0.35, yMax: yBack + 2.20, zMin: 0.15, zMax: 3.55 },
    { cx: 1.55,  hw: 2.80, yMin: yBack + 0.35, yMax: yBack + 2.20, zMin: 0.15, zMax: 3.55 },
  ];
  const snRng = mulberry32(20251225);
  for (let i = 0; i < snowCount; i++) {
    const box = snowBoxes[i % snowBoxes.length];
    const depthFrac = snRng(); // 0 = near glass, 1 = deep sky
    snowPos[i * 3] = box.cx + (snRng() * 2 - 1) * box.hw;
    snowPos[i * 3 + 1] = box.yMin + depthFrac * (box.yMax - box.yMin);
    snowPos[i * 3 + 2] = box.zMin + snRng() * (box.zMax - box.zMin);
    snowVel[i * 3] = (snRng() - 0.5) * (0.12 + 0.06 * (1 - depthFrac));
    snowVel[i * 3 + 1] = (snRng() - 0.5) * 0.03;
    snowVel[i * 3 + 2] = -(0.18 + (1 - depthFrac * 0.45) * 0.24);
  }
  const snowGeo = trackGeo(new THREE.BufferGeometry());
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = trackMat(new THREE.PointsMaterial({
    color: 0xffffff,
    map: snowHaloTex,
    size: 0.048,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const snowPts = new THREE.Points(snowGeo, snowMat);
  group.add(snowPts);
  snowSystem = { points: snowPts, posArr: snowPos, velArr: snowVel, boxes: snowBoxes };

  // 140 Subtle Neutral Studio Bokeh Motes spanning all 3 wings (x ∈ [-6.80, +3.90])
  const moteCount = 140;
  const motePos = new Float32Array(moteCount * 3);
  const moteBase = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  const mtRng = mulberry32(77771);
  for (let i = 0; i < moteCount; i++) {
    const mx = xL + 0.45 + mtRng() * (wX - 0.90);
    const my = -2.35 + mtRng() * 4.45;
    const mz = 0.42 + mtRng() * 2.75;
    motePos[i * 3] = moteBase[i * 3] = mx;
    motePos[i * 3 + 1] = moteBase[i * 3 + 1] = my;
    motePos[i * 3 + 2] = moteBase[i * 3 + 2] = mz;
    motePhases[i] = mtRng() * Math.PI * 2;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(new THREE.PointsMaterial({
    color: 0xffffff,
    map: glowHaloTex,
    size: 0.040,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const motePts = new THREE.Points(moteGeo, moteMat);
  group.add(motePts);
  bokehMotes = { points: motePts, posArr: motePos, basePos: moteBase, phases: motePhases };

  // =========================================================================
  // 6. PURE NEUTRAL APPLE-STUDIO LIGHTING RIG (Zero Blue Wash, Zero Yellow Wash!)
  // =========================================================================

  // Clean neutral studio hemisphere bounce matching app.js across ALL 11.6 m / 12 robots
  const hemi = new THREE.HemisphereLight(0xffffff, 0xeaeaea, 0.50);
  worldLightsGroup.add(hemi);

  // Target configurations for studio directional lights (pure 0xffffff neutral studio centered on 10.35 × 4.76 m deck!)
  const studioOverrides = {
    key: {
      color: 0xffffff,
      intensity: 1.80,
      position: mjToWorld(THREE, -2.05, -5.60, 6.20),
      target: mjToWorld(THREE, -0.92, -0.05, 0.85),
    },
    fill: {
      color: 0xffffff,
      intensity: 0.48,
      position: mjToWorld(THREE, 4.10, -4.20, 2.65),
      target: mjToWorld(THREE, -0.92, -0.05, 0.85),
    },
    rim: {
      color: 0xffffff,
      intensity: 0.95,
      position: mjToWorld(THREE, -0.92, 5.20, 3.55),
      target: mjToWorld(THREE, -0.92, -0.15, 0.85),
    },
  };

  let keyLightRef = null;
  let fillLightRef = null;
  let moonRimRef = null;

  const shadowFrustum = { left: -6.8, right: 6.8, top: 5.5, bottom: -5.5, near: 0.5, far: 26 };

  if (studioLights && (studioLights.kLight || studioLights.rLight || studioLights.fLight)) {
    // Re-tune existing studio directional lights cleanly (avoids allocating duplicate 2048x2048 shadow maps!)
    if (studioLights.kLight) {
      const k = studioLights.kLight;
      k.color.setHex(studioOverrides.key.color);
      k.intensity = studioOverrides.key.intensity;
      k.position.copy(studioOverrides.key.position);
      if (k.target) {
        k.target.position.copy(studioOverrides.key.target);
        k.target.updateMatrixWorld();
      }
      if (k.shadow?.camera) {
        Object.assign(k.shadow.camera, shadowFrustum);
        k.shadow.camera.updateProjectionMatrix();
        k.shadow.bias = -0.0004;
        k.shadow.radius = 6;
      }
      keyLightRef = k;
    }
    if (studioLights.fLight) {
      const f = studioLights.fLight;
      f.color.setHex(studioOverrides.fill.color);
      f.intensity = studioOverrides.fill.intensity;
      f.position.copy(studioOverrides.fill.position);
      if (f.target) {
        f.target.position.copy(studioOverrides.fill.target);
        f.target.updateMatrixWorld();
      }
      fillLightRef = f;
    }
    if (studioLights.rLight) {
      const r = studioLights.rLight;
      r.color.setHex(studioOverrides.rim.color);
      r.intensity = studioOverrides.rim.intensity;
      r.position.copy(studioOverrides.rim.position);
      if (r.target) {
        r.target.position.copy(studioOverrides.rim.target);
        r.target.updateMatrixWorld();
      }
      moonRimRef = r;
    }
  } else {
    // Self-contained directional key + cool moonlight rim + subtle fill in worldLightsGroup
    const k = new THREE.DirectionalLight(studioOverrides.key.color, studioOverrides.key.intensity);
    k.castShadow = true;
    k.shadow.mapSize.set(2048, 2048);
    Object.assign(k.shadow.camera, shadowFrustum);
    k.shadow.camera.updateProjectionMatrix();
    k.shadow.bias = -0.0004;
    k.shadow.radius = 6;
    k.shadow.blurSamples = 12;
    k.position.copy(studioOverrides.key.position);
    k.target.position.copy(studioOverrides.key.target);
    worldLightsGroup.add(k, k.target);
    keyLightRef = k;

    const r = new THREE.DirectionalLight(studioOverrides.rim.color, studioOverrides.rim.intensity);
    r.position.copy(studioOverrides.rim.position);
    r.target.position.copy(studioOverrides.rim.target);
    worldLightsGroup.add(r, r.target);
    moonRimRef = r;

    const f = new THREE.DirectionalLight(studioOverrides.fill.color, studioOverrides.fill.intensity);
    f.position.copy(studioOverrides.fill.position);
    f.target.position.copy(studioOverrides.fill.target);
    worldLightsGroup.add(f, f.target);
    fillLightRef = f;
  }

  // 1. Subtle Tightly-Localized Fireplace Accent (only warms the stone firebox interior — NEVER tints robots!)
  hearthLight = new THREE.PointLight(0xffc890, 0.50, 1.9, 2.0);
  hearthLight.position.copy(mjToWorld(THREE, -0.35, 2.02, 0.52));
  worldLightsGroup.add(hearthLight);

  // 2. Subtle Neutral Tree Accent (tight 1.9m radius)
  treeGlowLight = new THREE.PointLight(0xfffaf2, 0.26, 1.9, 2.0);
  treeGlowLight.position.copy(mjToWorld(THREE, -1.72, 1.15, 1.65));
  worldLightsGroup.add(treeGlowLight);

  // 3. Subtle Pure Neutral-White Banquet Accent
  const banquetCandle = new THREE.PointLight(0xffffff, 0.30, 3.2, 2.0);
  banquetCandle.position.copy(mjToWorld(THREE, 0.45, -1.78, 1.22));
  worldLightsGroup.add(banquetCandle);

  // 4. Pure Neutral-White Concert Stage Accent (Right Wing) & Entertainment Wing Accent (Left Wing)
  const stageKey = new THREE.PointLight(0xffffff, 0.48, 5.8, 1.8);
  stageKey.position.copy(mjToWorld(THREE, 2.58, -0.25, 2.75));
  worldLightsGroup.add(stageKey);

  const entertainKey = new THREE.PointLight(0xffffff, 0.48, 6.4, 1.8);
  entertainKey.position.copy(mjToWorld(THREE, -4.40, -0.10, 2.75));
  worldLightsGroup.add(entertainKey);

  // 5. Pure Neutral-White Open-Air Back Studio Fill Accents (ZERO blue tint!)
  const moon0 = new THREE.PointLight(0xffffff, 0.30, 4.0, 2.0);
  moon0.position.copy(mjToWorld(THREE, -4.40, 1.92, 1.85));
  const moonL = new THREE.PointLight(0xffffff, 0.28, 3.8, 2.0);
  moonL.position.copy(mjToWorld(THREE, -2.22, 2.02, 1.85));
  const moonR = new THREE.PointLight(0xffffff, 0.32, 3.8, 2.0);
  moonR.position.copy(mjToWorld(THREE, 2.55, 2.02, 1.85));
  worldLightsGroup.add(moon0, moonL, moonR);

  const lights = {
    hemi,
    key: keyLightRef,
    fill: fillLightRef,
    moonRim: moonRimRef,
    hearth: hearthLight,
    treeGlow: treeGlowLight,
    banquetCandle,
    stageKey,
    entertainKey,
    moon0,
    moonL,
    moonR,
    studioOverrides,
  };

  // =========================================================================
  // 7. PER-FRAME ATMOSPHERE & FIRELIGHT ANIMATION UPDATE
  // =========================================================================
  function update(tSec = 0, dtSec = 0.016) {
    const dt = Math.min(0.05, Math.max(0.001, dtSec || 0.016));

    // 1. Subtle localized fireplace flicker (±0.10 around 0.55 — firebox glow only, never yellows robots!)
    const wave =
      0.50 * Math.sin(tSec * 9.3) +
      0.32 * Math.sin(tSec * 16.9 + 1.4) +
      0.18 * Math.cos(tSec * 24.7 + 0.6);
    if (hearthLight) {
      hearthLight.intensity = 0.55 + 0.10 * wave;
    }
    if (emberBedMat) {
      emberBedMat.emissiveIntensity = 2.45 + 0.35 * wave;
    }

    // 2. Crackling flame tongues sway & vertical lick
    for (const fl of flameLayers) {
      const w1 = Math.sin(tSec * fl.speed + fl.phase);
      const w2 = Math.cos(tSec * fl.speed * 1.61 + fl.phase * 1.8);
      fl.mesh.scale.set(
        fl.baseScaleX * (0.90 + 0.14 * w2),
        fl.baseScaleZ * (0.85 + 0.24 * w1),
        1
      );
      fl.mesh.position.x = fl.baseX + 0.013 * w2;
      fl.mesh.position.z = fl.baseZ + 0.020 * w1;
    }

    // 3. 65 Rising glowing fireplace ember sparks
    if (emberSparks) {
      const { points, posArr, velArr, phases } = emberSparks;
      const n = phases.length;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const ph = phases[i];
        posArr[i3] += (velArr[i3] + Math.sin(tSec * 4.2 + ph) * 0.08) * dt;
        posArr[i3 + 1] += (velArr[i3 + 1] + Math.cos(tSec * 3.1 + ph) * 0.03) * dt;
        posArr[i3 + 2] += velArr[i3 + 2] * dt;
        if (posArr[i3 + 2] > 0.94 || Math.abs(posArr[i3]) > 0.40) {
          posArr[i3] = ((i * 37) % 100 / 100 - 0.5) * 0.52;
          posArr[i3 + 1] = -0.15 + ((i * 53) % 100 / 100 - 0.5) * 0.12;
          posArr[i3 + 2] = 0.20 + ((i * 19) % 100 / 100) * 0.10;
        }
      }
      points.geometry.attributes.position.needsUpdate = true;
    }

    // 4. Twinkling fairy lights across mantle garland, overhead strands, stage curtain & sconces
    for (const tl of twinkleLights) {
      const pulse = 0.72 + 0.28 * Math.sin(tSec * tl.speed + tl.phase);
      tl.sprite.scale.set(tl.baseScale * pulse, tl.baseScale * pulse, 1);
      if (tl.sprite.material) {
        tl.sprite.material.opacity = tl.baseOp * (0.64 + 0.36 * pulse);
      }
    }
    if (treeGlowLight) {
      treeGlowLight.intensity = 0.30 + 0.04 * Math.sin(tSec * 2.3);
    }

    // 5. Mantle taper candle flame flicker
    for (const cf of candleFlames) {
      const f = 0.88 + 0.15 * Math.sin(tSec * 11.2 + cf.phase) + 0.07 * Math.cos(tSec * 18.8 + cf.phase);
      cf.mesh.scale.set(0.62, 0.62, 2.25 * f);
      cf.sprite.scale.set(cf.baseHalo * f, cf.baseHalo * f, 1);
    }

    // 6. 220 Depth-layered falling snowflakes drifting outside both arched windows
    if (snowSystem) {
      const { points, posArr, velArr, boxes } = snowSystem;
      const n = posArr.length / 3;
      for (let i = 0; i < n; i++) {
        const b = boxes[i % boxes.length];
        const i3 = i * 3;
        posArr[i3] += (velArr[i3] + Math.sin(tSec * 1.25 + i * 0.7) * 0.048) * dt;
        posArr[i3 + 1] += velArr[i3 + 1] * dt;
        posArr[i3 + 2] += velArr[i3 + 2] * dt;
        if (posArr[i3 + 2] < b.zMin) {
          posArr[i3 + 2] = b.zMax;
          posArr[i3] = b.cx + (((i * 73) % 100) / 50 - 1) * b.hw;
        }
        if (posArr[i3] < b.cx - b.hw) posArr[i3] = b.cx + b.hw;
        if (posArr[i3] > b.cx + b.hw) posArr[i3] = b.cx - b.hw;
      }
      points.geometry.attributes.position.needsUpdate = true;
    }

    // 7. 100 Floating golden bokeh dust motes
    if (bokehMotes) {
      const { points, posArr, basePos, phases } = bokehMotes;
      const n = phases.length;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const ph = phases[i];
        posArr[i3] = basePos[i3] + Math.sin(tSec * 0.36 + ph) * 0.14;
        posArr[i3 + 1] = basePos[i3 + 1] + Math.cos(tSec * 0.29 + ph * 1.3) * 0.12;
        posArr[i3 + 2] = basePos[i3 + 2] + Math.sin(tSec * 0.48 + ph * 0.7) * 0.09;
      }
      points.geometry.attributes.position.needsUpdate = true;
    }
  }

  // =========================================================================
  // 8. CLEAN GPU DISPOSAL (ZERO LEAKS WHEN SWITCHING DEMOS!)
  // =========================================================================
  function dispose() {
    if (group.parent) group.parent.remove(group);
    if (worldLightsGroup.parent) worldLightsGroup.parent.remove(worldLightsGroup);

    for (const g of disposables.geos) g.dispose();
    for (const m of disposables.mats) m.dispose();
    for (const t of disposables.texs) t.dispose();
    disposables.geos.clear();
    disposables.mats.clear();
    disposables.texs.clear();

    if (pmremRes.renderTarget) {
      pmremRes.renderTarget.dispose();
      pmremRes.renderTarget = null;
    }

    flameLayers.length = 0;
    twinkleLights.length = 0;
    candleFlames.length = 0;
    emberSparks = null;
    snowSystem = null;
    bokehMotes = null;
    hearthLight = null;
    treeGlowLight = null;
    emberBedMat = null;
  }

  return {
    group,
    worldLightsGroup,
    parlorEnvTex,
    lights,
    anim: {
      update,
      flameLayers,
      twinkleLights,
      candleFlames,
      emberSparks,
      snowSystem,
      bokehMotes,
    },
    dispose,
  };
}
