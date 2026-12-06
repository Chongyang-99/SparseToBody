/**
 * Stationary English Cream Golden Retriever Plush Toy (`不动的浅色英系金毛毛绒玩偶`)
 * Standalone Three.js Module for Christmas House Party Cinema V3.
 *
 * Coordinate Convention (matching christmas_cinema.js & app.js `cinemaMj`):
 *   - Exported `group` is in NATIVE MuJoCo coordinates `(mx, my, mz)` (+Z UP, floor `z = 0`,
 *     `+X` toward concert stage, `-Y` toward camera, `+Y` toward fireplace/back wall).
 *   - Internal plush rig sits inside `rigWrap` (`rigWrap.rotation.x = +Math.PI / 2`), mapping:
 *       local +X = forward, local +Y = up, local +Z = right.
 *
 * Strictly stationary: posed once at creation time centered on its oval mat at (1.12, -0.38),
 * facing warmly toward the room/camera (yaw = -110 deg); `update()` is a pure 100% static no-op.
 */

const PLUSH_X = 1.12;
const PLUSH_Y = -0.38;
const PLUSH_YAW = (-110 * Math.PI) / 180;
const PLUSH_SCALE = 0.58; // ~0.46 m seated large huggable Christmas plush toy!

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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

function catmullRom1D(v0, v1, v2, v3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * v1 +
      (-v0 + v2) * t +
      (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 +
      (-v0 + 3 * v1 - 3 * v2 + v3) * t3)
  );
}

function evalCatmullRom2D(pts, u) {
  const n = pts.length;
  if (n === 1) return { x: pts[0][0], y: pts[0][1], dx: 1, dy: 0 };
  const segs = n - 1;
  const scaled = clamp(u, 0, 1) * segs;
  const i = Math.min(segs - 1, Math.floor(scaled));
  const t = scaled - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(n - 1, i + 1)];
  const p3 = pts[Math.min(n - 1, i + 2)];
  const t2 = t * t;
  const x = catmullRom1D(p0[0], p1[0], p2[0], p3[0], t);
  const y = catmullRom1D(p0[1], p1[1], p2[1], p3[1], t);
  const dx =
    0.5 *
    ((-p0[0] + p2[0]) +
      2 * (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t +
      3 * (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t2);
  const dy =
    0.5 *
    ((-p0[1] + p2[1]) +
      2 * (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t +
      3 * (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t2);
  return { x, y, dx, dy };
}

// ---------------------------------------------------------------------------
// 1. Stationary Plush State Evaluator (Constant Seated Pose — Zero Motion!)
// ---------------------------------------------------------------------------

export function evaluateRetrieverState(_simTimeSec = 0) {
  return {
    t: 0,
    x: PLUSH_X,
    y: PLUSH_Y,
    yaw: PLUSH_YAW,
    sitWeight: 1.0,
    bowWeight: 0.0,
    trotWeight: 0.0,
    gaitPhase: 0.0,
    turnStepWeight: 0.0,
    waveWeight: 0.0,
    bounceWeight: 0.0,
    tailExcitement: 0.0,
    headTargetYaw: 0.07,
    headTargetPitch: 0.05,
    headTargetTilt: 0.14, // gentle endearing ~8 deg plushie head tilt
    pantAmount: 0.0,
  };
}

// ---------------------------------------------------------------------------
// 2. Procedural High-Res English Cream Fur, Tartan Bandana & Boucle Mat PBR
// ---------------------------------------------------------------------------

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function makeEnglishCreamFurTextures(THREE, variant = "body") {
  const size = 512;
  const colC = makeCanvas(size, size);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(size, size);
  const bctx = bumpC.getContext("2d");
  const roughC = makeCanvas(size, size);
  const rctx = roughC.getContext("2d");

  const palettes = {
    body: {
      base: "#efe6d4",
      strands: ["#f8f3e8", "#f1e8d6", "#e6d8bd", "#fcf9f2", "#dcc9a6", "#f4ede0"],
      seed: 112233,
    },
    cream: {
      base: "#f6f0e4",
      strands: ["#fdfaf4", "#f7f1e5", "#efe6d5", "#ffffff", "#e9dec9"],
      seed: 445566,
    },
    honey: {
      base: "#e2cea8",
      strands: ["#eedcc0", "#d9c095", "#e8d5b3", "#f4ead5", "#cfb385"],
      seed: 778899,
    },
  };
  const pal = palettes[variant] || palettes.body;
  const rng = mulberry32(pal.seed);

  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  if (variant === "body") {
    bgGrad.addColorStop(0.0, "#e5d4b6"); // subtle warm champagne dorsal stripe
    bgGrad.addColorStop(0.32, "#f1e7d5");
    bgGrad.addColorStop(0.74, "#f7f2e7"); // bright milky cream flanks & belly
    bgGrad.addColorStop(1.0, "#ece0cb");
  } else {
    bgGrad.addColorStop(0.0, pal.base);
    bgGrad.addColorStop(1.0, pal.base);
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = "#7a7a7a";
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = "#dcdcdc";
  rctx.fillRect(0, 0, size, size);

  // Pass 1: Soft wavy Golden Retriever fur lock clumps
  for (let i = 0; i < 520; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 28 + rng() * 48;
    const wid = 7 + rng() * 12;
    const ang = (rng() - 0.5) * 0.22;
    const shade = pal.strands[Math.floor(rng() * pal.strands.length)];

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = shade;
    ctx.globalAlpha = 0.30 + rng() * 0.25;
    ctx.beginPath();
    ctx.ellipse(0, 0, len * 0.5, wid * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Pass 2: 4,800 fine silky directional fur strokes (seamless horizontal wrap, <100ms init!)
  for (let i = 0; i < 4800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 14 + rng() * 28;
    const curve = (rng() - 0.5) * 7.0;
    const lw = 0.75 + rng() * 1.45;
    const col = pal.strands[Math.floor(rng() * pal.strands.length)];

    for (const ox of [0, x + len > size ? -size : x - len < 0 ? size : 9999]) {
      if (ox === 9999) continue;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.34 + rng() * 0.44;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.quadraticCurveTo(x + ox + len * 0.5, y + curve * 0.5, x + ox + len, y + curve);
      ctx.stroke();

      const bv = Math.floor(72 + rng() * 148);
      bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
      bctx.globalAlpha = 0.48;
      bctx.lineWidth = lw;
      bctx.beginPath();
      ctx.moveTo(x + ox, y);
      bctx.quadraticCurveTo(x + ox + len * 0.5, y + curve * 0.5, x + ox + len, y + curve);
      bctx.stroke();

      const rv = Math.floor(204 + rng() * 38);
      rctx.strokeStyle = `rgb(${rv},${rv},${rv})`;
      rctx.globalAlpha = 0.35;
      rctx.lineWidth = lw + 0.5;
      rctx.beginPath();
      rctx.moveTo(x + ox, y);
      rctx.lineTo(x + ox + len, y + curve);
      rctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;
  rctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap, roughnessMap };
}

function makeTartanBandanaTextures(THREE) {
  const size = 256;
  const colC = makeCanvas(size, size);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(size, size);
  const bctx = bumpC.getContext("2d");

  ctx.fillStyle = "#851822";
  ctx.fillRect(0, 0, size, size);

  const bands = [
    { pos: 0, w: 46, col: "rgba(18, 56, 38, 0.72)" },
    { pos: 112, w: 30, col: "rgba(18, 22, 34, 0.52)" },
    { pos: 184, w: 44, col: "rgba(18, 56, 38, 0.68)" },
    { pos: 22, w: 5, col: "rgba(226, 188, 98, 0.88)" },
    { pos: 126, w: 4, col: "rgba(246, 238, 222, 0.78)" },
    { pos: 204, w: 5, col: "rgba(226, 188, 98, 0.88)" },
  ];
  for (const b of bands) {
    ctx.fillStyle = b.col;
    ctx.fillRect(b.pos, 0, b.w, size);
    ctx.fillRect(0, b.pos, size, b.w);
  }

  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
    ctx.fillRect(0, y, size, 1);
    bctx.fillStyle = y % 6 === 0 ? "#a0a0a0" : "#626262";
    bctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.05)";
    ctx.fillRect(x, 0, 1, size);
    bctx.fillStyle = x % 6 === 0 ? "#9a9a9a" : "#686868";
    bctx.fillRect(x, 0, 1, size);
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  return { map, bumpMap };
}

function makeBoucleMatTextures(THREE) {
  const size = 512;
  const colC = makeCanvas(size, size);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(size, size);
  const bctx = bumpC.getContext("2d");
  const rng = mulberry32(551225);

  ctx.fillStyle = "#dfd5c3";
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#7c7c7c";
  bctx.fillRect(0, 0, size, size);

  const tones = ["#ebe3d4", "#d6cab5", "#f3ede2", "#cbbca4", "#e4dac8"];
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 10) {
      const ox = (y / 8) % 2 === 0 ? 0 : 5;
      ctx.fillStyle = tones[Math.floor(rng() * tones.length)];
      ctx.beginPath();
      ctx.ellipse(x + ox, y, 5.2, 3.6, (rng() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();

      const bv = Math.floor(110 + rng() * 95);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.beginPath();
      bctx.ellipse(x + ox, y, 4.5, 3.0, 0, 0, Math.PI * 2);
      bctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  return { map, bumpMap };
}

function makeContactAODisc(THREE, rx, ry, opacity = 0.44) {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(18, 11, 6, 0.92)");
  grad.addColorStop(0.50, "rgba(18, 11, 6, 0.55)");
  grad.addColorStop(0.84, "rgba(18, 11, 6, 0.14)");
  grad.addColorStop(1.0, "rgba(18, 11, 6, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  const geo = new THREE.PlaneGeometry(rx * 2, ry * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return { mesh, tex };
}

// ---------------------------------------------------------------------------
// 3. Butter-Smooth Catmull-Rom Subdivided Organic Sculpted Geometry Helpers
// ---------------------------------------------------------------------------

/**
 * Upsample control cross-section stations via Catmull-Rom spline so lofted bodies,
 * necks, heads, ears, and plumes have zero flat polygon creases (true SubD smoothness!).
 */
function sampleSmoothStations(ctrl, totalSteps) {
  const n = ctrl.length;
  const out = [];
  for (let k = 0; k <= totalSteps; k++) {
    const u = k / totalSteps;
    const scaled = u * (n - 1);
    const i = Math.min(n - 2, Math.floor(scaled));
    const f = scaled - i;
    const s0 = ctrl[Math.max(0, i - 1)];
    const s1 = ctrl[i];
    const s2 = ctrl[Math.min(n - 1, i + 1)];
    const s3 = ctrl[Math.min(n - 1, i + 2)];
    const interp = (key, def = 0) =>
      catmullRom1D(
        s0[key] ?? def,
        s1[key] ?? def,
        s2[key] ?? def,
        s3[key] ?? def,
        f
      );
    out.push({
      x: interp("x"),
      cy: interp("cy"),
      cz: interp("cz"),
      ry: Math.max(0.002, interp("ry")),
      rz: Math.max(0.002, interp("rz")),
      topFlat: clamp(interp("topFlat"), 0, 0.35),
      chestKeel: clamp(interp("chestKeel"), 0, 0.35),
      cheekFull: clamp(interp("cheekFull"), 0, 0.35),
      featherDrop: Math.max(0, interp("featherDrop")),
    });
  }
  return out;
}

/**
 * Smooth organic loft along local +X (outward CCW normals verified!).
 */
function buildSmoothLoftX(THREE, ctrlStations, steps = 40, radialSegs = 32, uvScaleU = 2.0) {
  const stations = sampleSmoothStations(ctrlStations, steps);
  const nS = stations.length;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < nS; i++) {
    const st = stations[i];
    const u = i / Math.max(1, nS - 1);
    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2; // 0 = +Y top, PI/2 = +Z right, PI = -Y bottom
      const ct = Math.cos(theta);
      const stSin = Math.sin(theta);

      let yOff = ct * st.ry;
      let zOff = stSin * st.rz;
      if (st.topFlat > 0 && ct > 0) {
        yOff *= 1 - st.topFlat * ct * ct;
      }
      if (st.chestKeel > 0 && ct < 0) {
        zOff *= 1 - st.chestKeel * (-ct);
      }
      if (st.cheekFull > 0 && ct < 0.25 && ct > -0.75) {
        // Soft English Cream cheek/jowl fullness integrated seamlessly into skull/muzzle!
        const w = Math.sin(((ct + 0.75) / 1.0) * Math.PI);
        zOff *= 1 + st.cheekFull * w;
      }
      if (st.featherDrop > 0 && ct < 0) {
        // Tapered, silky thin fur-curtain drape along lower margin (chest ruff & slender feathered tail plume!)
        const bottomFactor = Math.pow(-ct, 1.55);
        yOff -= st.featherDrop * bottomFactor;
        zOff *= 1 - 0.66 * bottomFactor;
      }

      positions.push(st.x, st.cy + yOff, st.cz + zOff);
      uvs.push(u * uvScaleU, v * 1.4);
    }
  }

  // Verified OUTWARD CCW winding for +X loft:
  // ring i -> i+1 goes +X; j -> j+1 goes +Y -> +Z (clockwise looking from +X, so outward = (a, c, b) & (a, d, c))
  for (let i = 0; i < nS - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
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
 * Smooth organic tapered limb hanging along local -Y from y=0 down to y=-length.
 * Verified OUTWARD CCW normals + built-in rounded top/bottom caps + optional rear fur feathering!
 */
function buildOrganicLimbY(
  THREE,
  length,
  rTopX,
  rTopZ,
  rBotX,
  rBotZ,
  { bulge = 0.0, rearFeather = 0.0, segsY = 18, radialSegs = 22 } = {}
) {
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segsY; i++) {
    const s = i / segsY; // 0 = top, 1 = bottom
    // Full smooth hemispherical end-caps extending cleanly across pivot so joints blend with zero crease!
    let y = -s * length;
    let capScale = 1.0;
    if (i === 0) {
      y = rTopX * 0.68;
      capScale = 0.08;
    } else if (i === 1) {
      y = rTopX * 0.48;
      capScale = 0.72;
    } else if (i === 2) {
      y = rTopX * 0.18;
      capScale = 0.96;
    } else if (i === segsY) {
      y = -length - rBotX * 0.58;
      capScale = 0.08;
    } else if (i === segsY - 1) {
      y = -length - rBotX * 0.38;
      capScale = 0.72;
    } else if (i === segsY - 2) {
      y = -length - rBotX * 0.12;
      capScale = 0.96;
    }

    const b = Math.sin(s * Math.PI) * bulge;
    const rx = (lerp(rTopX, rBotX, s) + b) * capScale;
    const rz = (lerp(rTopZ, rBotZ, s) + b * 0.78) * capScale;
    // Soft continuous fur feathering ridge streaming smoothly along back (-X) of Golden legs
    const fEnv = Math.sin(clamp((s - 0.10) / 0.80, 0, 1) * Math.PI);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const th = v * Math.PI * 2; // 0 = +X front, PI/2 = +Z right, PI = -X back
      const cth = Math.cos(th);
      const sth = Math.sin(th);
      let px = cth * rx;
      let pz = sth * rz;
      if (rearFeather > 0 && cth < 0) {
        const backW = Math.pow(-cth, 2.0) * fEnv * capScale;
        px -= rearFeather * backW;
        pz *= 1 - 0.14 * backW;
      }
      positions.push(px, y, pz);
      uvs.push(s * 1.4, v);
    }
  }

  // Verified OUTWARD CCW winding for -Y loft:
  // ring i -> i+1 goes -Y; j -> j+1 goes +X -> +Z -> -X -> -Z
  // Cross( (0,-1,0), (-sin,0,cos) ) = (-cos, 0, -sin) = INWARD -> so outward is (a, c, b) & (a, d, c)!
  for (let i = 0; i < segsY; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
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
 * Smooth Catmull-Rom sculpted Golden Retriever floppy ear lobe (hangs along -Y, cups softly against cheek!).
 * Verified OUTWARD CCW normals!
 */
function buildSmoothFloppyEar(THREE, side) {
  const ctrl = [
    { y: 0.012, cx: -0.004, cz: side * 0.000, rx: 0.014, rz: 0.008 },
    { y: -0.006, cx: 0.004, cz: side * 0.012, rx: 0.044, rz: 0.015 },
    { y: -0.045, cx: 0.014, cz: side * 0.017, rx: 0.056, rz: 0.015 },
    { y: -0.095, cx: 0.018, cz: side * 0.013, rx: 0.050, rz: 0.013 },
    { y: -0.138, cx: 0.014, cz: side * 0.006, rx: 0.032, rz: 0.010 },
    { y: -0.160, cx: 0.008, cz: side * 0.001, rx: 0.008, rz: 0.005 },
  ];
  const steps = 20;
  const n = ctrl.length;
  const radialSegs = 20;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let k = 0; k <= steps; k++) {
    const u = k / steps;
    const scaled = u * (n - 1);
    const i = Math.min(n - 2, Math.floor(scaled));
    const f = scaled - i;
    const s0 = ctrl[Math.max(0, i - 1)];
    const s1 = ctrl[i];
    const s2 = ctrl[Math.min(n - 1, i + 1)];
    const s3 = ctrl[Math.min(n - 1, i + 2)];
    const y = catmullRom1D(s0.y, s1.y, s2.y, s3.y, f);
    const cx = catmullRom1D(s0.cx, s1.cx, s2.cx, s3.cx, f);
    const cz = catmullRom1D(s0.cz, s1.cz, s2.cz, s3.cz, f);
    const rx = Math.max(0.002, catmullRom1D(s0.rx, s1.rx, s2.rx, s3.rx, f));
    const rz = Math.max(0.002, catmullRom1D(s0.rz, s1.rz, s2.rz, s3.rz, f));

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const th = v * Math.PI * 2;
      positions.push(cx + Math.cos(th) * rx, y, cz + Math.sin(th) * rz);
      uvs.push(u * 1.1, v);
    }
  }

  // Verified OUTWARD CCW winding for -Y loft
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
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
 * Analytical 2-link planar leg IK in sagittal (X-Y) plane.
 * bendSign = -1 -> joint points BACK (-X, dog front elbow!)
 * bendSign = +1 -> joint points FORWARD (+X, dog hind stifle!)
 */
function solvePlanarLegIK(dx, dy, L1, L2, bendSign) {
  const maxR = (L1 + L2) * 0.992;
  const minR = Math.abs(L1 - L2) + 0.016;
  let dist = Math.hypot(dx, dy);
  let tx = dx;
  let ty = dy;
  if (dist > maxR && dist > 1e-6) {
    const s = maxR / dist;
    tx *= s;
    ty *= s;
    dist = maxR;
  } else if (dist < minR && dist > 1e-6) {
    const s = minR / dist;
    tx *= s;
    ty *= s;
    dist = minR;
  }
  const baseAngle = Math.atan2(tx, -ty);
  const cosAlpha = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  const cosBeta = clamp((L1 * L1 + L2 * L2 - dist * dist) / (2 * L1 * L2), -1, 1);
  const beta = Math.acos(cosBeta);

  const a1 = baseAngle + bendSign * alpha;
  const a2 = -bendSign * (Math.PI - beta);
  return { a1, a2 };
}

// ---------------------------------------------------------------------------
// 4. Main Export: createGoldenRetriever(THREE, pbr)
// ---------------------------------------------------------------------------

export function createGoldenRetriever(THREE, pbr = null) {
  const group = new THREE.Group();
  group.name = "english_cream_golden_retriever_root";

  const texturesToDispose = [];
  const geometriesToDispose = [];
  const materialsToDispose = [];

  const trackGeo = (g) => {
    geometriesToDispose.push(g);
    return g;
  };
  const trackMat = (m) => {
    materialsToDispose.push(m);
    return m;
  };
  const trackTex = (t) => {
    if (t) texturesToDispose.push(t);
    return t;
  };

  // --- Procedural PBR Fur, Bandana & Mat Textures ---
  const furBody = makeEnglishCreamFurTextures(THREE, "body");
  const furCream = makeEnglishCreamFurTextures(THREE, "cream");
  const furHoney = makeEnglishCreamFurTextures(THREE, "honey");
  [furBody, furCream, furHoney].forEach((f) => {
    trackTex(f.map);
    trackTex(f.bumpMap);
    trackTex(f.roughnessMap);
  });

  const tartan = makeTartanBandanaTextures(THREE);
  trackTex(tartan.map);
  trackTex(tartan.bumpMap);
  const boucle = makeBoucleMatTextures(THREE);
  trackTex(boucle.map);
  trackTex(boucle.bumpMap);

  // --- Soft Fuzzy Plush Fleece English Cream Materials (Jellycat/Steiff plush sheen!) ---
  const matCoatBody = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: furBody.map,
      bumpMap: furBody.bumpMap,
      bumpScale: 0.013,
      roughnessMap: furBody.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      sheen: 0.86,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color("#fff9ee"),
    })
  );

  const matCoatCream = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: furCream.map,
      bumpMap: furCream.bumpMap,
      bumpScale: 0.012,
      roughnessMap: furCream.roughnessMap,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.90,
      sheenRoughness: 0.70,
      sheenColor: new THREE.Color("#fffdf7"),
    })
  );

  const matCoatHoney = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: furHoney.map,
      bumpMap: furHoney.bumpMap,
      bumpScale: 0.013,
      roughnessMap: furHoney.roughnessMap,
      roughness: 0.93,
      metalness: 0.0,
      sheen: 0.80,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color("#fff5e0"),
    })
  );

  // Soft stitched charcoal-velvet / embroidered plushie nose (matte-satin fabric, zero wet-leather glare)
  const matNose = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: "#1e1a19",
      roughness: 0.64,
      metalness: 0.0,
      sheen: 0.36,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color("#48403d"),
    })
  );

  // Embroidered black cotton-thread smile & nose-seam stitch
  const matLip = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#1f1917",
      roughness: 0.76,
      metalness: 0.0,
    })
  );

  // Classic glossy dark-bead plush safety-button eyes!
  const matEye = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: "#0e0907",
      roughness: 0.04,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
    })
  );

  const matCatchlight = trackMat(
    new THREE.MeshBasicMaterial({
      color: "#ffffff",
    })
  );

  const matPawPad = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#2d241f",
      roughness: 0.85,
      metalness: 0.0,
    })
  );

  const matBandana = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: tartan.map,
      bumpMap: tartan.bumpMap,
      bumpScale: 0.005,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.38,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color("#ffccd0"),
      side: THREE.DoubleSide,
    })
  );

  const matBrassBell = trackMat(
    new THREE.MeshStandardMaterial({
      color: "#e5be5c",
      roughness: 0.20,
      metalness: 0.90,
    })
  );

  const matBoucle = trackMat(
    new THREE.MeshStandardMaterial({
      map: boucle.map,
      bumpMap: boucle.bumpMap,
      bumpScale: 0.008,
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  // -------------------------------------------------------------------------
  // A. Cozy Woven Cream-and-Tartan Oval Pet Mat at MuJoCo (1.12, -0.38, 0)
  // -------------------------------------------------------------------------
  const petMatGroup = new THREE.Group();
  petMatGroup.name = "golden_pet_mat";
  petMatGroup.position.set(1.12, -0.38, 0.0);
  petMatGroup.rotation.z = (-25 * Math.PI) / 180;
  group.add(petMatGroup);

  const matAO = makeContactAODisc(THREE, 0.42, 0.32, 0.36);
  trackGeo(matAO.mesh.geometry);
  trackMat(matAO.mesh.material);
  trackTex(matAO.tex);
  matAO.mesh.position.set(0, 0, 0.0018);
  petMatGroup.add(matAO.mesh);

  const cushionGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.335, 0.012, 40));
  cushionGeo.rotateX(Math.PI / 2);
  cushionGeo.scale(1.10, 0.80, 1.0);
  const cushionMesh = new THREE.Mesh(cushionGeo, matBoucle);
  cushionMesh.position.set(0, 0, 0.006);
  cushionMesh.receiveShadow = true;
  cushionMesh.castShadow = true;
  petMatGroup.add(cushionMesh);

  const bolsterGeo = trackGeo(new THREE.TorusGeometry(0.322, 0.015, 16, 48));
  bolsterGeo.scale(1.10, 0.80, 0.82);
  const bolsterMesh = new THREE.Mesh(bolsterGeo, matBandana);
  bolsterMesh.position.set(0, 0, 0.013);
  bolsterMesh.receiveShadow = true;
  bolsterMesh.castShadow = true;
  petMatGroup.add(bolsterMesh);

  // -------------------------------------------------------------------------
  // B. Stationary Seated Plush Toy Container Centered on Oval Mat (0.80x scale!)
  // -------------------------------------------------------------------------
  const dogMover = new THREE.Group();
  dogMover.name = "golden_retriever_plush";
  group.add(dogMover);

  const dogAO = makeContactAODisc(THREE, 0.21, 0.16, 0.36);
  trackGeo(dogAO.mesh.geometry);
  trackMat(dogAO.mesh.material);
  trackTex(dogAO.tex);
  dogAO.mesh.position.set(-0.015, 0.0, 0.0130);
  dogMover.add(dogAO.mesh);

  // Inner plush rig wrapper: rests cleanly atop the 1.2cm mat cushion at cozy 0.80x plushie scale (~0.44m seated)
  const rigWrap = new THREE.Group();
  rigWrap.position.set(0, 0, 0.0115);
  rigWrap.rotation.x = Math.PI / 2;
  rigWrap.scale.setScalar(PLUSH_SCALE);
  dogMover.add(rigWrap);

  const bodyRoot = new THREE.Group();
  bodyRoot.position.set(0, 0.46, 0);
  rigWrap.add(bodyRoot);

  // --- Sculpted Smooth-Subdivided Organic Golden Retriever Torso ---
  // Single seamless continuous Catmull-Rom body (broad muscular croup -> athletic waist -> deep plush chest) — ZERO bulging pad seams!
  const torsoCtrl = [
    { x: -0.338, cy: 0.012, ry: 0.014, rz: 0.014 },
    { x: -0.312, cy: 0.012, ry: 0.072, rz: 0.068 },
    { x: -0.252, cy: 0.006, ry: 0.114, rz: 0.108, topFlat: 0.06 }, // broad muscular Golden croup
    { x: -0.172, cy: 0.008, ry: 0.106, rz: 0.100, topFlat: 0.05 }, // smooth loin transition
    { x: -0.072, cy: 0.008, ry: 0.102, rz: 0.098, topFlat: 0.04, featherDrop: 0.010 }, // athletic waist
    { x: 0.048, cy: -0.006, ry: 0.122, rz: 0.114, topFlat: 0.06, chestKeel: 0.07, featherDrop: 0.022 }, // deep ribcage
    { x: 0.172, cy: -0.012, ry: 0.130, rz: 0.118, topFlat: 0.05, chestKeel: 0.08, featherDrop: 0.030 }, // broad plush chest & shoulders
    { x: 0.266, cy: 0.002, ry: 0.112, rz: 0.102, chestKeel: 0.06, featherDrop: 0.026 }, // full English Cream chest ruff
    { x: 0.314, cy: 0.014, ry: 0.058, rz: 0.054 },
    { x: 0.328, cy: 0.020, ry: 0.012, rz: 0.012 },
  ];
  const torsoGeo = trackGeo(buildSmoothLoftX(THREE, torsoCtrl, 48, 36, 2.2));
  const torsoMesh = new THREE.Mesh(torsoGeo, matCoatBody);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyRoot.add(torsoMesh);

  // Soft sculpted milky-cream chest ruff / mane blended seamlessly into broad chest & throat
  const ruffCtrl = [
    { x: 0.112, cy: -0.056, ry: 0.032, rz: 0.064 },
    { x: 0.195, cy: -0.044, ry: 0.094, rz: 0.102, featherDrop: 0.024 },
    { x: 0.270, cy: -0.014, ry: 0.096, rz: 0.100, featherDrop: 0.030 },
    { x: 0.318, cy: 0.018, ry: 0.062, rz: 0.070, featherDrop: 0.014 },
    { x: 0.336, cy: 0.034, ry: 0.014, rz: 0.018 },
  ];
  const ruffGeo = trackGeo(buildSmoothLoftX(THREE, ruffCtrl, 26, 26, 1.4));
  const ruffMesh = new THREE.Mesh(ruffGeo, matCoatCream);
  ruffMesh.castShadow = false;
  ruffMesh.receiveShadow = true;
  bodyRoot.add(ruffMesh);

  // -------------------------------------------------------------------------
  // C. Plush Neck, Snug Crimson-Tartan Christmas Bandana & English Cream Head
  // -------------------------------------------------------------------------
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0.228, 0.050, 0);
  bodyRoot.add(neckPivot);

  const neckCtrl = [
    { x: -0.045, cy: -0.024, ry: 0.096, rz: 0.088 },
    { x: 0.025, cy: 0.030, ry: 0.088, rz: 0.080, featherDrop: 0.018 },
    { x: 0.092, cy: 0.088, ry: 0.076, rz: 0.072, featherDrop: 0.010 },
    { x: 0.140, cy: 0.132, ry: 0.068, rz: 0.065 },
  ];
  const neckGeo = trackGeo(buildSmoothLoftX(THREE, neckCtrl, 24, 26, 1.3));
  const neckMesh = new THREE.Mesh(neckGeo, matCoatCream);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  neckPivot.add(neckMesh);

  // Snug softly-draped Scottish Crimson-Tartan Christmas Bandana hugging the lower neck fur!
  const bandanaGroup = new THREE.Group();
  bandanaGroup.position.set(0.052, 0.046, 0);
  bandanaGroup.rotation.z = -0.68;
  neckPivot.add(bandanaGroup);

  const bandGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.090, 0.042, 30, 1, true));
  bandGeo.scale(1.04, 1.0, 0.96);
  const bandMesh = new THREE.Mesh(bandGeo, matBandana);
  bandMesh.castShadow = true;
  bandanaGroup.add(bandMesh);

  // Soft pleated triangular tartan V-bib resting naturally against the cream chest ruff
  const bibGeo = trackGeo(new THREE.BufferGeometry());
  {
    const bibVerts = [
      0.076, 0.014, -0.072,
      0.088, 0.012, 0.000,
      0.076, 0.014, 0.072,
      0.104, -0.056, -0.046,
      0.118, -0.060, 0.000,
      0.104, -0.056, 0.046,
      0.115, -0.128, 0.000,
    ];
    const bibUVs = [
      0.0, 1.0,
      0.5, 1.0,
      1.0, 1.0,
      0.2, 0.5,
      0.5, 0.5,
      0.8, 0.5,
      0.5, 0.0,
    ];
    const bibIdx = [
      0, 3, 1,  1, 3, 4,
      1, 4, 2,  2, 4, 5,
      3, 6, 4,  4, 6, 5,
    ];
    bibGeo.setAttribute("position", new THREE.Float32BufferAttribute(bibVerts, 3));
    bibGeo.setAttribute("uv", new THREE.Float32BufferAttribute(bibUVs, 2));
    bibGeo.setIndex(bibIdx);
    bibGeo.computeVertexNormals();
  }
  const bibMesh = new THREE.Mesh(bibGeo, matBandana);
  bibMesh.castShadow = true;
  bandanaGroup.add(bibMesh);

  // Gleaming spun-brass jingle bell at the front of the tartan bandana
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.094, -0.014, 0);
  bandanaGroup.add(bellPivot);
  const bellGeo = trackGeo(new THREE.SphereGeometry(0.0145, 18, 14));
  const bellMesh = new THREE.Mesh(bellGeo, matBrassBell);
  bellMesh.position.set(0, -0.014, 0);
  bellMesh.castShadow = true;
  bellPivot.add(bellMesh);

  // --- Sculpted Organic English Cream Golden Retriever Head (Broad, Gentle, Friendly!) ---
  const headPivot = new THREE.Group();
  headPivot.position.set(0.130, 0.136, 0);
  neckPivot.add(headPivot);

  // Single continuous Catmull-Rom sculpted cranium -> soft brow stop -> broad blocky-soft Golden muzzle
  const headCtrl = [
    { x: -0.098, cy: 0.016, ry: 0.016, rz: 0.018 },
    { x: -0.072, cy: 0.020, ry: 0.072, rz: 0.078, topFlat: 0.05 }, // rounded occiput
    { x: -0.010, cy: 0.024, ry: 0.084, rz: 0.088, topFlat: 0.06, cheekFull: 0.14 }, // signature broad English Cream skull!
    { x: 0.038, cy: 0.018, ry: 0.074, rz: 0.076, topFlat: 0.04, cheekFull: 0.12 },  // soft gentle Golden stop & plush cheeks
    { x: 0.074, cy: -0.002, ry: 0.050, rz: 0.050, topFlat: 0.08, cheekFull: 0.10 }, // broad muzzle bridge
    { x: 0.124, cy: -0.008, ry: 0.044, rz: 0.044, topFlat: 0.09, cheekFull: 0.12 }, // soft rectangular-rounded flews
    { x: 0.158, cy: -0.010, ry: 0.034, rz: 0.034 },                                 // soft muzzle tip
    { x: 0.172, cy: -0.010, ry: 0.012, rz: 0.013 },
  ];
  const headGeo = trackGeo(buildSmoothLoftX(THREE, headCtrl, 36, 32, 1.5));
  const headMesh = new THREE.Mesh(headGeo, matCoatCream);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);

  // Sweet embroidered plush 'w' smile + center philtrum stitch under stitched black velvet nose!
  for (const sgn of [-1, 1]) {
    const lipGeo = trackGeo(new THREE.TorusGeometry(0.023, 0.0036, 10, 18, Math.PI * 0.82));
    const lip = new THREE.Mesh(lipGeo, matLip);
    lip.position.set(0.122, -0.029, sgn * 0.020);
    lip.rotation.set(sgn * 0.16, sgn * 0.44, Math.PI * 1.12);
    headPivot.add(lip);
  }
  const philtrumGeo = trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.024, 8));
  const philtrum = new THREE.Mesh(philtrumGeo, matLip);
  philtrum.position.set(0.160, -0.022, 0);
  philtrum.rotation.z = 0.22;
  headPivot.add(philtrum);

  // Soft plush embroidered black velvet nose (rounded stuffed-toy button nose!)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0.166, -0.002, 0);
  headPivot.add(noseGroup);

  const noseGeo = trackGeo(new THREE.SphereGeometry(0.0235, 20, 16));
  noseGeo.scale(0.84, 0.78, 1.22);
  const noseMesh = new THREE.Mesh(noseGeo, matNose);
  noseMesh.castShadow = true;
  noseGroup.add(noseMesh);

  // Closed plush chin (no moving tongue — pure cozy stuffed-animal smile!)
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0.068, -0.032, 0);
  headPivot.add(jawPivot);

  const chinGeo = trackGeo(new THREE.SphereGeometry(0.034, 18, 14));
  chinGeo.scale(1.56, 0.56, 0.96);
  const chinMesh = new THREE.Mesh(chinGeo, matCoatCream);
  chinMesh.position.set(0.044, -0.004, 0);
  jawPivot.add(chinMesh);

  // Glossy Dark-Bead Plush Safety-Button Eyes + Crisp Specular Catchlights (static, zero moving eyelids!)
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.0185, 22, 18));
  const catchGeo = trackGeo(new THREE.SphereGeometry(0.0034, 10, 10));
  const catchSmallGeo = trackGeo(new THREE.SphereGeometry(0.0016, 8, 8));

  for (const sgn of [-1, 1]) {
    const eyeSocket = new THREE.Group();
    eyeSocket.position.set(0.058, 0.027, sgn * 0.044);
    eyeSocket.rotation.y = -sgn * 0.36; // warm friendly forward-3/4 plush gaze
    headPivot.add(eyeSocket);

    const eyeBall = new THREE.Mesh(eyeGeo, matEye);
    eyeBall.scale.set(0.84, 1.0, 1.0); // glossy acrylic safety-eye dome
    eyeSocket.add(eyeBall);

    const catchDot = new THREE.Mesh(catchGeo, matCatchlight);
    catchDot.position.set(0.0138, 0.0062, sgn * 0.0048);
    eyeSocket.add(catchDot);

    const catchDot2 = new THREE.Mesh(catchSmallGeo, matCatchlight);
    catchDot2.position.set(0.0145, -0.0052, -sgn * 0.0042);
    eyeSocket.add(catchDot2);
  }

  // Soft Velvet-Sheen Hinged Floppy English Cream Ears (warm honey-cream tint, smooth SubD lobe!)
  const earPivots = [];
  for (const sgn of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(-0.022, 0.054, sgn * 0.074);
    headPivot.add(ep);

    const earGeo = trackGeo(buildSmoothFloppyEar(THREE, sgn));
    const earMesh = new THREE.Mesh(earGeo, matCoatHoney);
    earMesh.castShadow = true;
    earMesh.receiveShadow = true;
    ep.add(earMesh);

    earPivots.push({ pivot: ep, side: sgn });
  }

  // -------------------------------------------------------------------------
  // D. Authentic Canine 4-Leg Rig (2-Link Front Elbow + 3-Segment Hind Hock!)
  // -------------------------------------------------------------------------
  const FRONT_L1 = 0.180;
  const FRONT_L2 = 0.222;
  // Authentic canine hind leg: Thigh (femur) -> Crus (tibia angled back to hock) -> Metatarsus (straight vertical shin to paw!)
  const HIND_THIGH_L = 0.185;
  const HIND_CRUS_L = 0.175;
  const HIND_META_L = 0.095;
  const PAW_H = 0.036;

  function buildSculptedPaw() {
    const pg = new THREE.Group();
    const mainGeo = trackGeo(new THREE.SphereGeometry(0.031, 16, 12));
    mainGeo.scale(1.36, 0.60, 0.98);
    const main = new THREE.Mesh(mainGeo, matCoatCream);
    main.position.set(0.018, -PAW_H * 0.44, 0);
    main.castShadow = true;
    main.receiveShadow = true;
    pg.add(main);

    const toeGeo = trackGeo(new THREE.SphereGeometry(0.0115, 12, 10));
    toeGeo.scale(1.35, 0.72, 0.86);
    const toeZs = [-0.017, -0.006, 0.006, 0.017];
    const toeXs = [0.041, 0.048, 0.048, 0.041];
    for (let i = 0; i < 4; i++) {
      const toe = new THREE.Mesh(toeGeo, matCoatCream);
      toe.position.set(toeXs[i], -PAW_H * 0.60, toeZs[i]);
      pg.add(toe);
    }

    const padGeo = trackGeo(new THREE.CylinderGeometry(0.020, 0.022, 0.005, 14));
    const pad = new THREE.Mesh(padGeo, matPawPad);
    pad.position.set(0.016, -PAW_H + 0.003, 0);
    pg.add(pad);

    return pg;
  }

  function buildFrontLeg(side) {
    const cfg = { isFront: true, side, px: 0.194, py: -0.036, pz: side * 0.068, L1: FRONT_L1, L2: FRONT_L2 };
    const hip = new THREE.Group();
    hip.position.set(cfg.px, cfg.py, cfg.pz);
    bodyRoot.add(hip);

    const upperGeo = trackGeo(
      buildOrganicLimbY(THREE, FRONT_L1, 0.048, 0.036, 0.034, 0.031, { bulge: 0.004, rearFeather: 0.016 })
    );
    const upperMesh = new THREE.Mesh(upperGeo, matCoatBody);
    upperMesh.castShadow = true;
    upperMesh.receiveShadow = true;
    hip.add(upperMesh);

    const knee = new THREE.Group();
    knee.position.set(0, -FRONT_L1, 0);
    hip.add(knee);

    const lowerGeo = trackGeo(
      buildOrganicLimbY(THREE, FRONT_L2, 0.034, 0.030, 0.025, 0.023, { bulge: 0.002, rearFeather: 0.015 })
    );
    const lowerMesh = new THREE.Mesh(lowerGeo, matCoatBody);
    lowerMesh.castShadow = true;
    lowerMesh.receiveShadow = true;
    knee.add(lowerMesh);

    const ankle = new THREE.Group();
    ankle.position.set(0, -FRONT_L2, 0);
    knee.add(ankle);

    const paw = buildSculptedPaw();
    ankle.add(paw);

    return { cfg, hip, knee, ankle };
  }

  function buildHindLeg(side) {
    const cfg = { isFront: false, side, px: -0.222, py: -0.022, pz: side * 0.066 };
    const hip = new THREE.Group();
    hip.position.set(cfg.px, cfg.py, cfg.pz);
    bodyRoot.add(hip);

    // Muscular sculpted Golden Retriever upper thigh seamlessly blended with flank coat!
    const thighGeo = trackGeo(
      buildOrganicLimbY(THREE, HIND_THIGH_L, 0.064, 0.038, 0.040, 0.032, { bulge: 0.008, rearFeather: 0.022 })
    );
    const thighMesh = new THREE.Mesh(thighGeo, matCoatBody);
    thighMesh.castShadow = true;
    thighMesh.receiveShadow = true;
    hip.add(thighMesh);

    const stifle = new THREE.Group();
    stifle.position.set(0, -HIND_THIGH_L, 0);
    hip.add(stifle);

    // Lower thigh / crus angling cleanly back to the canine hock (matching coat material -> zero seam line!)
    const crusGeo = trackGeo(
      buildOrganicLimbY(THREE, HIND_CRUS_L, 0.039, 0.031, 0.026, 0.023, { bulge: 0.003, rearFeather: 0.012 })
    );
    const crusMesh = new THREE.Mesh(crusGeo, matCoatBody);
    crusMesh.castShadow = true;
    crusMesh.receiveShadow = true;
    stifle.add(crusMesh);

    const hock = new THREE.Group();
    hock.position.set(0, -HIND_CRUS_L, 0);
    stifle.add(hock);

    // Straight slender canine metatarsus from hock down to rear paw
    const metaGeo = trackGeo(
      buildOrganicLimbY(THREE, HIND_META_L, 0.025, 0.022, 0.023, 0.021, { bulge: 0.0, rearFeather: 0.004 })
    );
    const metaMesh = new THREE.Mesh(metaGeo, matCoatCream);
    metaMesh.castShadow = true;
    metaMesh.receiveShadow = true;
    hock.add(metaMesh);

    const ankle = new THREE.Group();
    ankle.position.set(0, -HIND_META_L, 0);
    hock.add(ankle);

    const paw = buildSculptedPaw();
    ankle.add(paw);

    return { cfg, hip, stifle, hock, ankle };
  }

  const legs = {
    LF: buildFrontLeg(-1),
    RF: buildFrontLeg(+1),
    LR: buildHindLeg(-1),
    RR: buildHindLeg(+1),
  };

  // -------------------------------------------------------------------------
  // E. 4-Segment Sculpted Golden Retriever Feathered Banner Tail (SubD Plume!)
  // -------------------------------------------------------------------------
  const tailSegs = [];
  const tailLens = [0.095, 0.092, 0.088, 0.082];
  // Slender graceful Golden Retriever tail tapering smoothly to a fine feathery tip!
  const tailRads = [0.026, 0.021, 0.016, 0.011, 0.003];
  const tailPlumeEdges = [0.004, 0.024, 0.034, 0.024, 0.002];
  let tailParent = bodyRoot;

  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    if (i === 0) {
      seg.position.set(-0.288, 0.030, 0);
    } else {
      seg.position.set(-tailLens[i - 1], 0, 0);
    }
    tailParent.add(seg);

    const L = tailLens[i];
    const r0 = tailRads[i];
    const r1 = tailRads[i + 1];
    const p0 = tailPlumeEdges[i];
    const p1 = tailPlumeEdges[i + 1];
    const pMid = 0.5 * (p0 + p1) + (i === 1 || i === 2 ? 0.004 : 0.0);
    const segCtrl = [
      { x: -L - 0.010, cy: 0, ry: r1 * 0.90, rz: r1 * 0.86, featherDrop: p1 * 0.65 },
      { x: -L * 0.68, cy: 0, ry: lerp(r0, r1, 0.68), rz: lerp(r0, r1, 0.68) * 0.90, featherDrop: lerp(pMid, p1, 0.40) },
      { x: -L * 0.32, cy: 0, ry: lerp(r0, r1, 0.32), rz: lerp(r0, r1, 0.32) * 0.92, featherDrop: lerp(p0, pMid, 0.60) },
      { x: 0.014, cy: 0, ry: r0 * 0.96, rz: r0 * 0.92, featherDrop: p0 * 0.65 },
    ];
    const segGeo = trackGeo(buildSmoothLoftX(THREE, segCtrl, 16, 20, 0.85));
    // Unified silky cream coat across all 4 segments -> zero color-band stepping!
    const segMesh = new THREE.Mesh(segGeo, matCoatCream);
    segMesh.castShadow = i < 3;
    segMesh.receiveShadow = true;
    seg.add(segMesh);

    tailSegs.push(seg);
    tailParent = seg;
  }

  // -------------------------------------------------------------------------
  // F. Permanent Cozy Seated Plushie Pose (Applied ONCE; `update()` is a No-Op!)
  // -------------------------------------------------------------------------
  function positionFrontLeg(leg, worldFootX, worldFootY, bodyY, bodyPitch) {
    const cp = Math.cos(bodyPitch);
    const sp = Math.sin(bodyPitch);
    const hipX = leg.cfg.px * cp - leg.cfg.py * sp;
    const hipY = bodyY + leg.cfg.px * sp + leg.cfg.py * cp;
    const ankX = worldFootX;
    const ankY = worldFootY + PAW_H;
    const { a1, a2 } = solvePlanarLegIK(ankX - hipX, ankY - hipY, FRONT_L1, FRONT_L2, -1);
    leg.hip.rotation.z = a1 - bodyPitch;
    leg.knee.rotation.z = a2;
    leg.ankle.rotation.z = -(a1 + a2);
  }

  function positionHindLeg(leg, worldFootX, worldFootY, bodyY, bodyPitch) {
    const cp = Math.cos(bodyPitch);
    const sp = Math.sin(bodyPitch);
    const hipX = leg.cfg.px * cp - leg.cfg.py * sp;
    const hipY = bodyY + leg.cfg.px * sp + leg.cfg.py * cp;

    const metaAngle = -Math.PI * 0.44; // tucked softly flat on the oval mat cushion
    const ankX = worldFootX;
    const ankY = worldFootY + PAW_H;
    const hockX = ankX - Math.sin(metaAngle) * HIND_META_L;
    const hockY = Math.max(PAW_H * 0.8, ankY + Math.cos(metaAngle) * HIND_META_L);

    const { a1, a2 } = solvePlanarLegIK(hockX - hipX, hockY - hipY, HIND_THIGH_L, HIND_CRUS_L, +1);
    leg.hip.rotation.z = a1 - bodyPitch;
    leg.stifle.rotation.z = a2;
    leg.hock.rotation.z = metaAngle - (a1 + a2);
    leg.ankle.rotation.z = -metaAngle;
  }

  function applyStaticPlushPose() {
    const st = evaluateRetrieverState(0);

    // 1. Centered neatly on oval mat at (1.12, -0.38) facing warmly toward room/camera (-110 deg)
    dogMover.position.set(st.x, st.y, 0.0);
    dogMover.rotation.z = st.yaw;

    // 2. Cozy upright seated plush torso resting cleanly on cushion
    const bodyY = 0.344;
    const bodyPitch = 0.57; // proud huggable seated plush posture
    bodyRoot.position.set(0, bodyY, 0);
    bodyRoot.rotation.set(0, 0, bodyPitch);

    // 3. Front paws resting gently together on the mat; hind paws tucked softly beside hips
    positionFrontLeg(legs.LF, 0.166, 0.0, bodyY, bodyPitch);
    positionFrontLeg(legs.RF, 0.166, 0.0, bodyY, bodyPitch);
    legs.LF.hip.rotation.x = 0.075;  // gently angled slightly together on mat
    legs.RF.hip.rotation.x = -0.075;
    positionHindLeg(legs.LR, -0.095, 0.0, bodyY, bodyPitch);
    positionHindLeg(legs.RR, -0.095, 0.0, bodyY, bodyPitch);

    // 4. Warm friendly plushie neck & endearing ~8 deg head tilt (zero movement!)
    const neckPitchComp = -bodyPitch * 0.56;
    neckPivot.rotation.set(0, st.headTargetYaw * 0.35, neckPitchComp);

    const headPitchComp = -bodyPitch * 0.38 + st.headTargetPitch;
    headPivot.rotation.set(st.headTargetTilt, st.headTargetYaw * 0.65, headPitchComp);

    bellPivot.rotation.set(0, 0, -neckPitchComp * 0.52);

    // 5. Softly resting floppy plush ears
    for (const e of earPivots) {
      e.pivot.rotation.x = e.side * 0.06 + e.side * st.headTargetTilt * 0.35;
      e.pivot.rotation.z = -headPitchComp * 0.42;
    }

    // 6. Fluffy curved plush tail tucked softly around the right hip on the mat!
    const tailYaws = [0.56, 0.54, 0.48, 0.36];
    const tailLifts = [0.22, -0.06, -0.10, -0.14];
    for (let i = 0; i < tailSegs.length; i++) {
      tailSegs[i].rotation.set(0, tailYaws[i], tailLifts[i]);
    }
  }

  applyStaticPlushPose();

  // 100% stationary plush toy: intentional no-op on every frame!
  function update() {}

  function dispose() {
    for (const g of geometriesToDispose) g.dispose();
    for (const m of materialsToDispose) m.dispose();
    for (const t of texturesToDispose) t.dispose();
  }

  return { group, update, dispose, evaluateRetrieverState };
}
