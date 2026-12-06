/**
 * Photoreal Hero Props & 1:1 Physics-Locked PBR Skinning (`cinema/hero_props.js`)
 * for Sparse2Body Part 3 (`part3_christmas_party` — Christmas House Party V3).
 *
 * Coordinate Convention (locked with app.js & christmas_cinema.js):
 *   - Native MuJoCo Z-up `(mx, my, mz)` everywhere!
 *   - Parented prop skins attach directly as children of each MuJoCo-driven
 *     `propMesh` inside `contentGroup` (hiding raw mesh via `material.visible = false`,
 *     NEVER `mesh.visible = false`, so child skins remain visible & 1:1 pose-synced!).
 *   - Unparented skins (rigid-body `ornament_ring` wreath synced to `seg_0/2/4/6`,
 *     plus dynamic floor contact-AO shadows) live in `group` (which `christmas_cinema.js`
 *     mounts directly inside `cinemaMj`).
 *   - Strictly preserves EVERY physical MuJoCo contact surface & clearance:
 *     * `christmas_tree` ornament alcove (`z∈[1.04,1.48], bx<-0.10, |by|<0.27`)
 *     * `step_stool` top tread flush at `local z = +0.018` (`0.52×0.44×0.15 m`)
 *     * `gift_dais` top surface flush at `local z = +0.19` (`0.44×0.56×0.38 m`)
 *     * `banquet_table` runner & feast strictly in `local x∈[+0.09,+0.33]` (>=12 cm clear of tray!)
 *     * `coat_rack_peg_geom` exact 1:1 peg & `ornament_ring` exact `R = 0.100 m` (`inner_d = 0.156 m`)
 *     * `stage_rug` thin 4 mm matte woven wool (`roughness = 0.93`, zero plastic sheen)
 *
 * Exported Contract:
 *   export function buildCinemaHeroProps(THREE, pbr, meta, propMeshesByName)
 *   -> { group, anim, syncMovingProps(propMeshesByName), dispose() }
 */

// Deterministic PRNG for reproducible organic needle distribution, ornaments & details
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

// ---------------------------------------------------------------------------
// 1. Native MuJoCo (+Z Up) Sculpted Procedural Geometry Builders
// ---------------------------------------------------------------------------

function makeVerticalCylinder(THREE, rTop, rBot, h, segs = 20) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  g.rotateX(Math.PI / 2);
  return g;
}

function makeVerticalLathe(THREE, pts2d, segs = 24) {
  const vecs = pts2d.map(([r, z]) => new THREE.Vector2(Math.max(0, r), z));
  const g = new THREE.LatheGeometry(vecs, segs);
  g.rotateX(Math.PI / 2);
  return g;
}

/**
 * Sculpted 3D volumetric spruce needle frond cluster:
 * 3 intersecting arched needle planes along stem axis +Z (stem at z=0 -> UV v=0,
 * frosted tip at z=length -> UV v=1), giving rich 3D parallax & crisp alpha-tested
 * pine needle silhouette from EVERY viewing angle (zero flat paper cards, zero origami cones!).
 */
function makeCrossedFrondGeometry(THREE, width = 0.19, length = 0.28, droop = 0.042) {
  const positions = [];
  const uvs = [];
  const indices = [];

  // 3 planes around the stem axis (+Z):
  //   0: shallow V-bent main horizontal spray (left/right wings slightly upturned)
  //   1 & 2: angled diagonal fins (+56 deg, -56 deg) for lush 3D needle volume from side/top!
  const slices = [
    { roll: 0.0, scaleW: 1.0, scaleL: 1.0, vFold: 0.18 },
    { roll: 0.96, scaleW: 0.78, scaleL: 0.92, vFold: 0.06 },
    { roll: -0.96, scaleW: 0.78, scaleL: 0.92, vFold: 0.06 },
  ];
  const segs = 3; // 3 longitudinal segments for smooth organic bough arch

  let vBase = 0;
  for (const sl of slices) {
    const cr = Math.cos(sl.roll);
    const sr = Math.sin(sl.roll);
    const halfW = 0.5 * width * sl.scaleW;
    const L = length * sl.scaleL;

    // 3 columns across width (left edge, center spine, right edge) so main leaf has a natural V-trough
    for (let i = 0; i <= segs; i++) {
      const f = i / segs; // 0 = stem, 1 = tip
      const zStem = f * L;
      const archDrop = -droop * f * f; // gentle gravity droop along -Y local (or -X after orienting)
      for (let c = 0; c < 3; c++) {
        const u = c * 0.5; // 0, 0.5, 1.0
        const lx = (u - 0.5) * 2.0 * halfW;
        const wingLift = Math.abs(u - 0.5) * 2.0 * halfW * sl.vFold;
        const ly = archDrop + wingLift;

        // Roll around +Z stem axis
        const rx = lx * cr - ly * sr;
        const ry = lx * sr + ly * cr;
        positions.push(rx, ry, zStem);
        uvs.push(u, f);
      }
    }

    for (let i = 0; i < segs; i++) {
      const row0 = vBase + i * 3;
      const row1 = vBase + (i + 1) * 3;
      // Left quad
      indices.push(row0, row0 + 1, row1 + 1, row0, row1 + 1, row1);
      // Right quad
      indices.push(row0 + 1, row0 + 2, row1 + 2, row0 + 1, row1 + 2, row1 + 1);
    }
    vBase += (segs + 1) * 3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sinusoidally pleated velvet circular tree skirt (native MuJoCo +Z up)
 * with soft radial cloth drapery folds & gently scalloped outer hem.
 */
function makePleatedSkirtGeometry(THREE, rInner = 0.14, rOuter = 0.74, zInner = 0.018, zOuter = -0.025, nFolds = 15, segsA = 96, segsR = 10) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let ir = 0; ir <= segsR; ir++) {
    const fr = ir / segsR;
    for (let ia = 0; ia <= segsA; ia++) {
      const fa = ia / segsA;
      const ang = fa * Math.PI * 2;
      const foldWave = Math.sin(ang * nFolds) * 0.65 + Math.sin(ang * (nFolds * 2 - 1) + 1.1) * 0.35;
      const rScallop = rOuter + foldWave * 0.014 * fr * fr;
      const r = rInner + (rScallop - rInner) * fr;
      const zBase = zInner + (zOuter - zInner) * Math.pow(fr, 0.82);
      const zPleat = foldWave * 0.0095 * Math.sin(fr * Math.PI * 0.88);
      positions.push(Math.cos(ang) * r, Math.sin(ang) * r, zBase + zPleat);
      uvs.push(0.5 + Math.cos(ang) * 0.5 * fr, 0.5 + Math.sin(ang) * 0.5 * fr);
    }
  }
  const stride = segsA + 1;
  for (let ir = 0; ir < segsR; ir++) {
    for (let ia = 0; ia < segsA; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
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
 * Softly pleated linen table-runner vertical overhang drape (native MuJoCo +Z up,
 * hangs downward from z=0 to z=-dropH along X width, bulging along +signY).
 */
function makePleatedRunnerDropGeometry(THREE, width = 0.24, dropH = 0.23, signY = 1, nFolds = 6, segsX = 30, segsZ = 10) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= segsZ; iz++) {
    const fz = iz / segsZ; // 0 = table edge, 1 = hem
    const z = -fz * dropH;
    // Slight curved turn-over near top edge + organic hanging pleats thickening toward hem
    const foldAmp = 0.0065 * Math.pow(fz, 0.85);
    const flare = 0.006 * fz * fz;
    for (let ix = 0; ix <= segsX; ix++) {
      const fx = ix / segsX;
      const x = (fx - 0.5) * (width + 0.012 * fz);
      const wave = Math.sin(fx * Math.PI * nFolds) * 0.72 + Math.cos(fx * Math.PI * (nFolds * 2 - 1)) * 0.28;
      const y = signY * (flare + wave * foldAmp);
      positions.push(x, y, z);
      uvs.push(fx, 1.0 - fz * 0.45);
    }
  }
  const stride = segsX + 1;
  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (signY > 0) indices.push(a, b, c, b, d, c);
      else indices.push(a, c, b, b, c, d);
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
 * Multi-tiered organic conifer pinecone geometry (5 overlapping scaled tiers via LatheGeometry).
 */
function makePineconeGeometry(THREE, rMax = 0.022, h = 0.056) {
  const pts = [
    [0.0, 0.0],
    [rMax * 0.55, h * 0.06],
    [rMax * 0.88, h * 0.18],
    [rMax * 0.66, h * 0.25],
    [rMax * 1.00, h * 0.38],
    [rMax * 0.72, h * 0.46],
    [rMax * 0.92, h * 0.58],
    [rMax * 0.60, h * 0.66],
    [rMax * 0.72, h * 0.78],
    [rMax * 0.36, h * 0.87],
    [rMax * 0.26, h * 0.95],
    [0.0, h],
  ];
  return makeVerticalLathe(THREE, pts, 10);
}

/**
 * Layered faceted 3D Bethlehem Star geometry (outer 5-point + offset inner starburst rays).
 */
function makeBethlehemStarGeometry(THREE, outerR = 0.14, innerR = 0.048, depth = 0.026) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const rad = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.44,
    bevelSize: depth * 0.34,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI / 2); // stand upright facing -Y camera
  return geo;
}

/**
 * Multi-loop sculpted pleated satin/velvet ribbon bow with cinched knot & curved tails.
 */
function makeSculptedRibbonBow(THREE, mat, scale = 1.0, trackGeo = null, withTails = false) {
  const grp = new THREE.Group();
  const reg = (g) => (trackGeo ? trackGeo(g) : g);

  const knotGeo = reg(new THREE.SphereGeometry(0.0155 * scale, 14, 12));
  const knot = new THREE.Mesh(knotGeo, mat);
  knot.scale.set(1.25, 0.92, 0.82);
  knot.castShadow = true;
  grp.add(knot);

  // 4 lush primary outer loops
  const outerLoopGeo = reg(new THREE.TorusGeometry(0.025 * scale, 0.0076 * scale, 12, 24));
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const loop = new THREE.Mesh(outerLoopGeo, mat);
    loop.scale.set(1.42, 0.72, 0.62);
    loop.position.set(Math.cos(ang) * 0.024 * scale, Math.sin(ang) * 0.024 * scale, 0.009 * scale);
    loop.rotation.set(0.30 * Math.sin(ang), -0.30 * Math.cos(ang), ang);
    loop.castShadow = true;
    grp.add(loop);
  }

  // 2 secondary raised inner pleated loops for authentic hand-tied fullness
  const innerLoopGeo = reg(new THREE.TorusGeometry(0.017 * scale, 0.0056 * scale, 10, 20));
  for (let i = 0; i < 2; i++) {
    const ang = i * Math.PI + 0.12;
    const loop = new THREE.Mesh(innerLoopGeo, mat);
    loop.scale.set(1.30, 0.78, 0.68);
    loop.position.set(Math.cos(ang) * 0.015 * scale, Math.sin(ang) * 0.015 * scale, 0.017 * scale);
    loop.rotation.set(0.45 * Math.sin(ang), -0.45 * Math.cos(ang), ang);
    loop.castShadow = true;
    grp.add(loop);
  }

  if (withTails) {
    // Two gently curved draped satin tails
    for (const sgn of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, sgn * 0.008 * scale, 0.0),
        new THREE.Vector3(0.004 * scale, sgn * 0.026 * scale, -0.028 * scale),
        new THREE.Vector3(0.008 * scale, sgn * 0.036 * scale, -0.068 * scale),
      ]);
      const tailGeo = reg(new THREE.TubeGeometry(curve, 10, 0.0065 * scale, 6, false));
      const tail = new THREE.Mesh(tailGeo, mat);
      tail.scale.set(0.42, 1.45, 1.0);
      tail.castShadow = true;
      grp.add(tail);
    }
  }
  return grp;
}

// ---------------------------------------------------------------------------
// 2. Specialized Hero Prop Procedural Textures (Tin Foil Label & Mic Grille)
// ---------------------------------------------------------------------------

function makeHolidayTinLabelTextures(THREE) {
  const w = 512;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");

  // Deep brushed oxblood-burgundy metallic lacquer ground
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, "#4e0b14");
  bg.addColorStop(0.22, "#7f1422");
  bg.addColorStop(0.55, "#8e1928");
  bg.addColorStop(0.84, "#67101c");
  bg.addColorStop(1.0, "#420911");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal brushed-metal micro sheen
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? "rgba(255,220,170,0.035)" : "rgba(0,0,0,0.05)";
    ctx.fillRect(0, y, w, 1);
  }

  // Champagne-gold Art-Deco filigree border bands top & bottom
  ctx.fillStyle = "#d9af52";
  ctx.fillRect(0, 14, w, 9);
  ctx.fillRect(0, h - 23, w, 9);
  ctx.fillStyle = "#f4dc96";
  ctx.fillRect(0, 27, w, 3);
  ctx.fillRect(0, h - 30, w, 3);

  // Repeating tiny gold diamond motif along the bands
  ctx.fillStyle = "#f8e7b2";
  for (let x = 12; x < w; x += 24) {
    for (const cy of [40, h - 40]) {
      ctx.beginPath();
      ctx.moveTo(x, cy - 5);
      ctx.lineTo(x + 5, cy);
      ctx.lineTo(x, cy + 5);
      ctx.lineTo(x - 5, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Twin oval vintage holiday crests (front & back so it always reads crisply!)
  for (const cx of [w * 0.25, w * 0.75]) {
    const cy = h * 0.5;
    ctx.save();
    // Cream parchment oval cartouche with double gold rim
    ctx.fillStyle = "#efe3c7";
    ctx.beginPath();
    ctx.ellipse(cx, cy, 92, 62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d4a442";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = "#7b1220";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 84, 54, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Miniature evergreen pine sprig + scarlet holly berries at top of oval
    ctx.fillStyle = "#1a4a2e";
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.ellipse(cx + k * 9, cy - 31 + Math.abs(k) * 2, 7, 3, k * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#b81422";
    for (const bx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.arc(cx + bx, cy - 30 + (bx === 0 ? -3 : 1), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Heritage serif holiday lettering
    ctx.fillStyle = "#4d0c15";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 24px Georgia, serif";
    ctx.fillText("NOËL", cx, cy - 4);
    ctx.fillStyle = "#224632";
    ctx.font = "bold 13px Georgia, serif";
    ctx.fillText("SPICED CIDER", cx, cy + 19);
    ctx.fillStyle = "#9b7222";
    ctx.font = "italic 11px Georgia, serif";
    ctx.fillText("Reserve · Est. 1894", cx, cy + 36);
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;

  // Matching metallic foil roughness map (shiny gold borders/emblems, satin lacquer body)
  const rc = document.createElement("canvas");
  rc.width = 256;
  rc.height = 128;
  const rctx = rc.getContext("2d");
  rctx.fillStyle = "#525252"; // ~0.32 satin lacquer
  rctx.fillRect(0, 0, 256, 128);
  rctx.fillStyle = "#242424"; // ~0.14 bright metallic foil rims
  rctx.fillRect(0, 6, 256, 10);
  rctx.fillRect(0, 112, 256, 10);
  rctx.fillStyle = "#909090"; // ~0.56 matte parchment crest
  for (const cx of [64, 192]) {
    rctx.beginPath();
    rctx.ellipse(cx, 64, 42, 28, 0, 0, Math.PI * 2);
    rctx.fill();
  }
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, roughnessMap };
}

function makeMicMeshBumpTexture(THREE) {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#202020";
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "#e6e6e6";
  ctx.lineWidth = 3.2;
  const step = 12;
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
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(5, 3);
  return bump;
}

function makeFallbackSpruceFrondTexture(THREE) {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, s, s);

  // Woody central twig stem (bottom y=250 -> top y=26)
  ctx.strokeStyle = "#3c2614";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(s * 0.5, s * 0.98);
  ctx.lineTo(s * 0.5, s * 0.14);
  ctx.stroke();

  const rng = mulberry32(80801);
  // Rich branching spruce needles fanning upward from stem
  for (let i = 0; i < 190; i++) {
    const f = 0.08 + rng() * 0.86; // 0=base, 1=tip
    const sy = s * (0.95 - f * 0.84);
    const side = i % 2 === 0 ? 1 : -1;
    const spread = (1.0 - f * 0.55) * (46 + rng() * 42);
    const angle = side * (0.48 + rng() * 0.42);
    const ex = s * 0.5 + Math.sin(angle) * spread;
    const ey = sy - Math.cos(angle) * spread * 0.72;

    const shade = f < 0.35 ? "#12321e" : (f < 0.72 ? "#1e4f2f" : (rng() > 0.76 ? "#557d62" : "#2c663e"));
    ctx.strokeStyle = shade;
    ctx.lineWidth = 2.6 + rng() * 2.4;
    ctx.beginPath();
    ctx.moveTo(s * 0.5 + side * 2, sy);
    ctx.quadraticCurveTo(s * 0.5 + side * spread * 0.45, sy - spread * 0.25, ex, ey);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFallbackAOShadowTexture(THREE) {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, "rgba(6, 4, 2, 0.88)");
  g.addColorStop(0.45, "rgba(8, 5, 3, 0.52)");
  g.addColorStop(0.78, "rgba(10, 6, 4, 0.16)");
  g.addColorStop(1.0, "rgba(10, 6, 4, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

function makeFallbackGlowTexture(THREE) {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, "rgba(255,250,232,1.0)");
  g.addColorStop(0.24, "rgba(255,212,124,0.58)");
  g.addColorStop(0.58, "rgba(255,156,56,0.16)");
  g.addColorStop(1.0, "rgba(255,120,25,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 3. PBR Contract Adapter Helpers (Seamless Interop with cinema/textures_pbr.js)
// ---------------------------------------------------------------------------

function resolveMapSet(pbr, key) {
  const m = pbr?.maps?.[key];
  if (!m) return { map: null, bumpMap: null, roughnessMap: null };
  if (m.isTexture) return { map: m, bumpMap: null, roughnessMap: null };
  return {
    map: m.map || null,
    bumpMap: m.bumpMap || null,
    roughnessMap: m.roughnessMap || null,
  };
}

function normalizePropMap(propMeshesByName, meta) {
  const map = new Map();
  if (!propMeshesByName) return map;
  if (propMeshesByName instanceof Map) {
    for (const [k, v] of propMeshesByName.entries()) map.set(k, v);
  } else if (Array.isArray(propMeshesByName)) {
    for (const item of propMeshesByName) {
      if (!item) continue;
      const name = item.name || item.pr?.name;
      const mesh = item.mesh || item;
      if (name && mesh) map.set(name, mesh);
    }
  } else if (typeof propMeshesByName === "object") {
    for (const [k, v] of Object.entries(propMeshesByName)) map.set(k, v);
  }
  if (meta && Array.isArray(meta.prop_meta)) {
    for (const pm of meta.prop_meta) {
      const m = map.get(pm.name) || map.get(pm.geom_key);
      if (m) {
        if (pm.name) map.set(pm.name, m);
        if (pm.prop_name && pm.part) map.set(`${pm.prop_name}:${pm.part}`, m);
      }
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// 4. Main Export: buildCinemaHeroProps(THREE, pbr, meta, propMeshesByName)
// ---------------------------------------------------------------------------

export function buildCinemaHeroProps(THREE, pbr, meta, propMeshesByName) {
  const group = new THREE.Group();
  group.name = "cinema_hero_props";

  const attachedSkins = [];    // [{ parent, child }]
  const hiddenOriginals = [];  // [{ mesh, matVis, cast, recv }]
  const tweakedMaterials = []; // [{ mat, color, metalness, roughness }]
  const localGeos = new Set();
  const localMats = new Set();
  const localTexs = new Set();

  const trackGeo = (g) => { localGeos.add(g); return g; };
  const trackMat = (m) => { localMats.add(m); return m; };
  const trackTex = (t) => { localTexs.add(t); return t; };

  function hideRawMesh(mesh) {
    if (!mesh) return;
    const mat = mesh.material;
    hiddenOriginals.push({
      mesh,
      matVis: mat ? mat.visible : true,
      cast: mesh.castShadow,
      recv: mesh.receiveShadow,
    });
    if (mat) mat.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }

  function attachSkinToMesh(mesh, skinGroup) {
    if (!mesh || !skinGroup) return;
    mesh.add(skinGroup);
    attachedSkins.push({ parent: mesh, child: skinGroup });
  }

  function tweakMaterial(mesh, hexColor, metalness, roughness) {
    if (!mesh || !mesh.material) return;
    const mat = mesh.material;
    tweakedMaterials.push({
      mat,
      color: mat.color ? mat.color.clone() : null,
      metalness: mat.metalness,
      roughness: mat.roughness,
    });
    if (mat.color) mat.color.setHex(hexColor);
    if ("metalness" in mat) mat.metalness = metalness;
    if ("roughness" in mat) mat.roughness = roughness;
  }

  // Resolve shared textures & helper factories from @door-kick's `pbr` (with safe local fallbacks)
  const spruceTex = resolveMapSet(pbr, "spruceFrond").map || trackTex(makeFallbackSpruceFrondTexture(THREE));
  const glowTex = resolveMapSet(pbr, "glowHalo").map || trackTex(makeFallbackGlowTexture(THREE));
  const aoTex = resolveMapSet(pbr, "aoDisc").map || trackTex(makeFallbackAOShadowTexture(THREE));

  const createAO = (rx, ry, opacity = 0.45) => {
    if (typeof pbr?.makeAOShadowDisc === "function") {
      const m = pbr.makeAOShadowDisc(rx, ry, opacity);
      if (m) return m; // geometry & material owned & disposed by pbr.dispose()!
    }
    const geo = trackGeo(new THREE.PlaneGeometry(rx * 2, ry * 2));
    const mat = trackMat(new THREE.MeshBasicMaterial({
      map: aoTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }));
    const disc = new THREE.Mesh(geo, mat);
    disc.renderOrder = 1;
    return disc;
  };

  const createGlow = (hexColor, size, opacity = 0.72) => {
    if (typeof pbr?.makeGlowSprite === "function") {
      const sp = pbr.makeGlowSprite(hexColor, size, opacity);
      if (sp) return sp; // material owned & disposed by pbr.dispose()!
    }
    const spMat = trackMat(new THREE.SpriteMaterial({
      map: glowTex,
      color: hexColor,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const sp = new THREE.Sprite(spMat);
    sp.scale.set(size, size, 1);
    return sp;
  };

  const buildStdFromPBR = (key, fallbackOpts) => {
    const sets = resolveMapSet(pbr, key);
    const params = { ...fallbackOpts };
    if (sets.map) {
      params.map = sets.map;
      delete params.color; // avoid darkening sRGB albedo maps unintentionally
    }
    if (sets.bumpMap) {
      params.bumpMap = sets.bumpMap;
      if (params.bumpScale == null) params.bumpScale = 0.012;
    }
    if (sets.roughnessMap) {
      params.roughnessMap = sets.roughnessMap;
      // Three.js multiplies roughness * roughnessMap; pbr roughnessMaps encode exact calibrated roughness!
      params.roughness = 1.0;
    }
    return trackMat(new THREE.MeshStandardMaterial(params));
  };

  // Curated Photoreal Hero Material Palette (calibrated for custom dark parlor PMREM + ACESFilmic!)
  const tinLabel = makeHolidayTinLabelTextures(THREE);
  trackTex(tinLabel.map);
  trackTex(tinLabel.roughnessMap);
  const micBump = trackTex(makeMicMeshBumpTexture(THREE));

  const mats = {
    walnut: buildStdFromPBR("walnut", { color: 0x3b2214, roughness: 0.38, metalness: 0.04, bumpScale: 0.010 }),
    oak: buildStdFromPBR("oak", { color: 0x916138, roughness: 0.38, metalness: 0.04, bumpScale: 0.009 }),
    bark: trackMat(new THREE.MeshStandardMaterial({
      color: 0x6b513e,
      map: resolveMapSet(pbr, "walnut").map || null,
      bumpMap: resolveMapSet(pbr, "walnut").bumpMap || null,
      bumpScale: 0.026,
      roughness: 0.94,
      metalness: 0.0,
    })),
    velvetCrimson: buildStdFromPBR("velvetCrimson", { color: 0x6b121c, roughness: 0.88, metalness: 0.02, bumpScale: 0.008, side: THREE.DoubleSide }),
    linenRunner: buildStdFromPBR("linenRunner", { color: 0x821822, roughness: 0.88, metalness: 0.02, bumpScale: 0.007, side: THREE.DoubleSide }),
    persianRug: buildStdFromPBR("persianRug", { color: 0x6a1c22, roughness: 0.93, metalness: 0.0, bumpScale: 0.009 }),
    giftWrapRed: buildStdFromPBR("giftWrapRed", { color: 0x7c1520, roughness: 0.64, metalness: 0.06, bumpScale: 0.007 }),
    giftWrapGold: buildStdFromPBR("giftWrapGold", { color: 0xc99c3c, roughness: 0.34, metalness: 0.52, bumpScale: 0.006 }),

    // Photoreal alpha-tested 3D spruce needle spray material (instance colors modulate per frond!)
    spruceFrond: trackMat(new THREE.MeshStandardMaterial({
      map: spruceTex,
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
    })),
    spruceCore: trackMat(new THREE.MeshStandardMaterial({
      color: 0x152417,
      bumpMap: resolveMapSet(pbr, "walnut").bumpMap || null,
      bumpScale: 0.024,
      roughness: 0.96,
      metalness: 0.0,
    })),
    pinecone: trackMat(new THREE.MeshStandardMaterial({ color: 0x4b2f1c, roughness: 0.88, metalness: 0.02 })),
    soil: trackMat(new THREE.MeshStandardMaterial({ color: 0x1b120b, roughness: 0.98, metalness: 0.0 })),

    // Authentic brushed metals catching warm fireplace & cool moonlight reflections from parlorEnvTex!
    brass: trackMat(new THREE.MeshStandardMaterial({ color: 0xd0a24a, roughness: 0.24, metalness: 0.88 })),
    antiqueBrass: trackMat(new THREE.MeshStandardMaterial({ color: 0xaa7f36, roughness: 0.34, metalness: 0.84 })),
    goldFoil: trackMat(new THREE.MeshStandardMaterial({ color: 0xe4bc5e, roughness: 0.20, metalness: 0.88 })),
    starGold: trackMat(new THREE.MeshStandardMaterial({
      color: 0xf4cf6a,
      emissive: 0xffb336,
      emissiveIntensity: 0.55,
      roughness: 0.16,
      metalness: 0.90,
    })),
    silver: trackMat(new THREE.MeshStandardMaterial({ color: 0xd6dbe2, roughness: 0.20, metalness: 0.90 })),
    chrome: trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e6ee, roughness: 0.14, metalness: 0.94 })),
    micMesh: trackMat(new THREE.MeshStandardMaterial({
      color: 0xdce1ea,
      bumpMap: micBump,
      bumpScale: 0.014,
      roughness: 0.24,
      metalness: 0.90,
    })),
    castIron: trackMat(new THREE.MeshStandardMaterial({ color: 0x1e2026, roughness: 0.42, metalness: 0.72 })),

    // Physical blown-glass Christmas ornaments & holly berries (MeshPhysicalMaterial clearcoat!)
    baubleRuby: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x941122, roughness: 0.08, metalness: 0.55, clearcoat: 1.0, clearcoatRoughness: 0.05,
    })),
    baubleChampagne: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xdab66a, roughness: 0.09, metalness: 0.62, clearcoat: 1.0, clearcoatRoughness: 0.06,
    })),
    baubleSilver: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xcfd6df, roughness: 0.08, metalness: 0.68, clearcoat: 1.0, clearcoatRoughness: 0.05,
    })),
    baubleEmerald: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x125e3b, roughness: 0.09, metalness: 0.52, clearcoat: 1.0, clearcoatRoughness: 0.06,
    })),
    hollyBerry: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xa8101c, roughness: 0.12, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.08,
    })),

    // Fine banquet ceramics, crystal goblet, beeswax candles & satin ribbons
    porcelain: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xf4efe6, roughness: 0.12, metalness: 0.02, clearcoat: 0.85, clearcoatRoughness: 0.08,
    })),
    crystalGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xf6faff,
      roughness: 0.04,
      metalness: 0.05,
      transparent: true,
      opacity: 0.36,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.52,
      reflectivity: 0.95,
      depthWrite: false,
    })),
    mulledWine: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x560914, roughness: 0.08, metalness: 0.05, clearcoat: 0.95, clearcoatRoughness: 0.05,
    })),
    beeswax: trackMat(new THREE.MeshStandardMaterial({
      color: 0xf4e7cc,
      roughness: 0.44,
      metalness: 0.0,
      emissive: 0xffb250,
      emissiveIntensity: 0.16,
    })),
    satinCrimson: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x9b1220, roughness: 0.34, metalness: 0.08, sheen: 0.65, sheenRoughness: 0.42, sheenColor: new THREE.Color(0xdc5a64),
    })),
    satinGold: trackMat(new THREE.MeshPhysicalMaterial({
      color: 0xdcb354, roughness: 0.28, metalness: 0.46, sheen: 0.55, sheenRoughness: 0.36, sheenColor: new THREE.Color(0xfff0c0),
    })),
    emeraldWrap: trackMat(new THREE.MeshStandardMaterial({
      color: 0x16442c, roughness: 0.62, metalness: 0.06,
      bumpMap: resolveMapSet(pbr, "giftWrapRed").bumpMap || null,
      bumpScale: 0.007,
    })),
    creamWool: trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dac2, roughness: 0.94, metalness: 0.0 })),
    parchmentTag: trackMat(new THREE.MeshStandardMaterial({ color: 0xf3e8d2, roughness: 0.84, metalness: 0.0 })),
    tinFoilBody: trackMat(new THREE.MeshPhysicalMaterial({
      map: tinLabel.map,
      roughnessMap: tinLabel.roughnessMap,
      roughness: 0.62,
      metalness: 0.42,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    })),
    ledBulbWarm: trackMat(new THREE.MeshBasicMaterial({ color: 0xfff0c4 })),
    wickChar: trackMat(new THREE.MeshBasicMaterial({ color: 0x161210 })),
    ledGreen: trackMat(new THREE.MeshBasicMaterial({ color: 0x42ff8a })),
  };

  // Animation collections updated smoothly in `anim.update(tSec, dtSec)`
  const twinkleLights = []; // { sprite, baseScale, baseOp, phase, speed }
  const candleFlames = [];  // { outer, inner, halo, phase }
  let wreathFollower = null;
  let stoolTracker = null;  // { mesh, aoDisc }

  const propMap = normalizePropMap(propMeshesByName, meta);

  // Shared helpers for placing fairy lights & detailed Georgian brass candlesticks
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const tmpDir = new THREE.Vector3();
  const zAxis = new THREE.Vector3(0, 0, 1);

  function addGeorgianCandlestick(parent, x, y, baseZ, totalH) {
    const cg = new THREE.Group();
    cg.position.set(x, y, baseZ);

    // Subtle table contact-AO right under brass base
    const baseAO = createAO(0.056, 0.056, 0.34);
    baseAO.position.set(0, 0, 0.0012);
    cg.add(baseAO);

    // Detailed turned Georgian brass candlestick with flared foot, baluster stem & bobeche drip pan
    const holderH = 0.145;
    const holder = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.048, 0.000], [0.047, 0.008], [0.036, 0.018], [0.022, 0.028],
        [0.011, 0.044], [0.018, 0.068], [0.012, 0.092], [0.009, 0.112],
        [0.028, 0.128], [0.030, 0.134], [0.016, 0.136], [0.017, holderH], [0.013, holderH],
      ], 22)),
      mats.brass
    );
    holder.castShadow = true;
    holder.receiveShadow = true;
    cg.add(holder);

    // Hand-dipped beeswax taper candle with gentle taper + melted cup + organic wax drips!
    const waxH = Math.max(0.075, totalH - holderH);
    const wax = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.0118, 0.0], [0.0115, waxH * 0.55], [0.0104, waxH * 0.94], [0.0088, waxH], [0.004, waxH - 0.004],
      ], 16)),
      mats.beeswax
    );
    wax.position.set(0, 0, holderH - 0.004);
    wax.castShadow = true;
    cg.add(wax);

    // Sculpted organic melted beeswax drips clinging down the upper taper
    const dripSpecs = [
      [0.0, 0.034, 0.0026],
      [2.1, 0.022, 0.0022],
      [4.3, 0.044, 0.0024],
    ];
    for (const [ang, len, rad] of dripSpecs) {
      const drip = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, rad * 0.7, rad, len, 8)), mats.beeswax);
      drip.position.set(Math.cos(ang) * 0.0108, Math.sin(ang) * 0.0108, holderH + waxH - len * 0.5 - 0.006);
      cg.add(drip);
      const bead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(rad * 1.18, 8, 6)), mats.beeswax);
      bead.position.set(Math.cos(ang) * 0.0112, Math.sin(ang) * 0.0112, holderH + waxH - len - 0.006);
      cg.add(bead);
    }

    // Charred wick + layered translucent teardrop flame + soft additive amber halo
    const wickZ = holderH + waxH - 0.001;
    const wick = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0011, 0.0013, 0.008, 6)), mats.wickChar);
    wick.position.set(0, 0, wickZ + 0.003);
    cg.add(wick);

    const flameZ = wickZ + 0.018;
    const outerFlameGeo = trackGeo(makeVerticalLathe(THREE, [
      [0.0, -0.012], [0.0055, -0.006], [0.0072, 0.001], [0.0042, 0.011], [0.0012, 0.020], [0.0, 0.024],
    ], 12));
    const outerFlame = new THREE.Mesh(
      outerFlameGeo,
      trackMat(new THREE.MeshBasicMaterial({
        color: 0xffbc4c,
        transparent: true,
        opacity: 0.92,
      }))
    );
    outerFlame.position.set(0, 0, flameZ);
    cg.add(outerFlame);

    const innerFlame = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0042, 8, 8)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xfffbe2 }))
    );
    innerFlame.scale.set(0.85, 0.85, 1.9);
    innerFlame.position.set(0, 0, flameZ - 0.002);
    cg.add(innerFlame);

    const halo = createGlow(0xffc052, 0.16, 0.76);
    halo.position.set(0, 0, flameZ + 0.005);
    cg.add(halo);

    candleFlames.push({ outer: outerFlame, inner: innerFlame, halo, phase: x * 9.1 + y * 6.7 });
    parent.add(cg);
  }

  // =========================================================================
  // 4A. PHOTOREAL SPRUCE CHRISTMAS TREE (`christmas_tree_base` & shelf)
  // =========================================================================
  const treeBase = propMap.get("christmas_tree_base");
  if (treeBase) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("christmas_tree_")) hideRawMesh(m);
    }
    const tg = new THREE.Group();
    tg.name = "cinema_photoreal_christmas_tree";

    // Soft contact-AO disc grounding the tree skirt on herringbone parquet (floor at local z = -0.029)
    const treeAO = createAO(0.86, 0.86, 0.54);
    treeAO.position.set(0, 0, -0.0282);
    tg.add(treeAO);

    // Sinusoidally pleated plush crimson velvet tree skirt + braided antique gold border cord
    const skirtGeo = trackGeo(makePleatedSkirtGeometry(THREE, 0.14, 0.73, 0.015, -0.025, 16, 96, 10));
    const skirt = new THREE.Mesh(skirtGeo, mats.velvetCrimson);
    skirt.receiveShadow = true;
    tg.add(skirt);
    const skirtCord = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.73, 0.010, 8, 56)), mats.antiqueBrass);
    skirtCord.position.set(0, 0, -0.021);
    tg.add(skirtCord);

    // Fluted antique-brass Victorian planter pot + dark forest-soil cap
    const pot = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.145, -0.024], [0.160, 0.02], [0.185, 0.12], [0.172, 0.19], [0.194, 0.215], [0.184, 0.228], [0.165, 0.218],
      ], 26)),
      mats.antiqueBrass
    );
    pot.castShadow = true;
    pot.receiveShadow = true;
    tg.add(pot);
    const soilCap = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.166, 0.166, 0.018, 20)), mats.soil);
    soilCap.position.set(0, 0, 0.205);
    tg.add(soilCap);

    // Organic tapered bark trunk + 28 tapered interior woody bough limbs
    const trunk = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.024, 0.068, 1.72, 16)), mats.bark);
    trunk.position.set(0, 0, 1.02);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tg.add(trunk);

    const rng = mulberry32(20261225);
    const limbGeo = trackGeo(makeVerticalCylinder(THREE, 0.005, 0.015, 1.0, 7));
    limbGeo.translate(0, 0, 0.5); // base at origin -> tip at +1.0 along +Z
    const limbTransforms = [];

    // 460+ Alpha-tested 3D Crossed-V Spruce Fronds across 11 organic overlapping whorls!
    // STRICTLY preserves clear alcove around ornament_box shelf: z∈[1.04,1.48], bx<-0.10, |by|<0.27!
    const whorls = [
      { z: 0.27, rMax: 0.62, nMain: 18, layers: 4, len: 0.30, wid: 0.22 },
      { z: 0.43, rMax: 0.58, nMain: 17, layers: 4, len: 0.29, wid: 0.21 },
      { z: 0.59, rMax: 0.53, nMain: 16, layers: 4, len: 0.27, wid: 0.20 },
      { z: 0.75, rMax: 0.48, nMain: 15, layers: 4, len: 0.26, wid: 0.19 },
      { z: 0.91, rMax: 0.42, nMain: 15, layers: 3, len: 0.24, wid: 0.18 },
      { z: 1.07, rMax: 0.36, nMain: 14, layers: 3, len: 0.23, wid: 0.17 },
      { z: 1.23, rMax: 0.30, nMain: 13, layers: 3, len: 0.21, wid: 0.16 },
      { z: 1.39, rMax: 0.25, nMain: 12, layers: 3, len: 0.19, wid: 0.15 },
      { z: 1.54, rMax: 0.19, nMain: 11, layers: 3, len: 0.17, wid: 0.13 },
      { z: 1.68, rMax: 0.13, nMain: 9,  layers: 2, len: 0.15, wid: 0.12 },
      { z: 1.80, rMax: 0.08, nMain: 8,  layers: 2, len: 0.13, wid: 0.10 },
    ];

    const frondRecords = []; // { pos, dir, roll, scaleX, scaleY, scaleZ, colorHex }
    const baubleCoords = []; // { x, y, z, r, matIdx }
    const pineconeCoords = []; // { pos, dir, scale }

    const inAlcove = (x, y, z) => (z >= 1.02 && z <= 1.49 && x < -0.09 && Math.abs(y) < 0.28);

    // Recessed slim dark pine-bark shadow core (~0.60x slimmed so zero bare cone peeks through alcove!)
    const innerCore = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.145, 0.26], [0.130, 0.62], [0.092, 1.02], [0.054, 1.46], [0.020, 1.82],
      ], 14)),
      mats.spruceCore
    );
    innerCore.castShadow = true;
    tg.add(innerCore);

    let baubleCounter = 0;
    for (let wi = 0; wi < whorls.length; wi++) {
      const w = whorls[wi];
      const baseAngle = wi * 0.53;

      for (let bi = 0; bi < w.nMain; bi++) {
        const ang = baseAngle + (bi / w.nMain) * Math.PI * 2 + (rng() - 0.5) * 0.20;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const rTip = w.rMax * (0.90 + rng() * 0.20);
        const tipX = ca * rTip;
        const tipY = sa * rTip;
        const tipZ = w.z - 0.06 + (rng() - 0.5) * 0.04;

        if (inAlcove(tipX, tipY, w.z) || inAlcove(tipX * 0.65, tipY * 0.65, w.z)) {
          continue;
        }

        // Add subtle interior woody branch on lower/mid whorls
        if (wi <= 6 && bi % 3 === 0) {
          limbTransforms.push({
            pos: new THREE.Vector3(ca * 0.03, sa * 0.03, w.z + 0.04),
            dir: new THREE.Vector3(ca, sa, -0.22).normalize(),
            len: rTip * 0.72,
          });
        }

        // Layer 0 (deep inner filler frond), Layer 1 (mid lush bough), Layer 2 (outer frosted spray)
        for (let li = 0; li < w.layers; li++) {
          const frac = w.layers === 1 ? 0.55 : (0.16 + (li / (w.layers - 1)) * 0.56);
          const fx = ca * (rTip * frac) + (rng() - 0.5) * 0.03;
          const fy = sa * (rTip * frac) + (rng() - 0.5) * 0.03;
          const fz = w.z + 0.04 - frac * 0.10 + (rng() - 0.5) * 0.045;
          if (inAlcove(fx, fy, fz)) continue;

          // Natural outward droop + subtle lateral fan splay
          const splay = (li === 1 ? 0.24 : (li === 2 ? -0.18 : 0.0)) + (rng() - 0.5) * 0.28;
          const dirAng = ang + splay;
          const droopSlope = -0.32 - frac * 0.24 + (rng() - 0.5) * 0.16;
          const dir = new THREE.Vector3(Math.cos(dirAng), Math.sin(dirAng), droopSlope).normalize();

          const sc = (0.86 + rng() * 0.34) * (w.len / 0.24);
          // Subtle natural foliage tonal modulation (preserves spruceFrond's rich forest greens & frosted tips!)
          const tint = li === 0
            ? (rng() > 0.5 ? 0xc2d0c6 : 0xb4c4b9)
            : (li === 1
              ? (rng() > 0.45 ? 0xeaf4ec : 0xdceae0)
              : (rng() > 0.60 ? 0xffffff : 0xf2faf4));

          frondRecords.push({
            pos: new THREE.Vector3(fx, fy, fz),
            dir,
            roll: (rng() - 0.5) * 0.55,
            sx: sc * (w.wid / 0.18),
            sy: sc,
            sz: sc,
            tint,
          });
        }

        // Hang blown-glass bauble from outer bough tips (~50 baubles evenly across whorls 0..9!)
        if (wi < 9 && (bi + wi) % 2 === 0 && baubleCoords.length < 52) {
          const br = 0.028 + rng() * 0.011;
          const bx = ca * (rTip * 0.96);
          const by = sa * (rTip * 0.96);
          const bz = w.z - 0.105 + (rng() - 0.5) * 0.025;
          if (!inAlcove(bx, by, bz) && bz > 0.16) {
            baubleCoords.push({ x: bx, y: by, z: bz, r: br, matIdx: baubleCounter % 4 });
            baubleCounter++;
          }
        }

        // Tuck natural dried conifer pinecones into mid-lower whorls
        if (wi >= 1 && wi <= 6 && (bi + wi * 2) % 7 === 1 && pineconeCoords.length < 14) {
          const px = ca * (rTip * 0.80);
          const py = sa * (rTip * 0.80);
          const pz = w.z - 0.075;
          if (!inAlcove(px, py, pz)) {
            pineconeCoords.push({
              pos: new THREE.Vector3(px, py, pz),
              dir: new THREE.Vector3(ca * 0.35, sa * 0.35, -0.94).normalize(),
              scale: 0.92 + rng() * 0.28,
            });
          }
        }
      }
    }

    // Lush crown leader spire fronds hugging the Bethlehem star base (z = 1.80..1.94)
    for (let ci = 0; ci < 18; ci++) {
      const ang = (ci / 18) * Math.PI * 2 + rng() * 0.2;
      const upPitch = 0.55 + (ci % 3) * 0.35;
      frondRecords.push({
        pos: new THREE.Vector3(Math.cos(ang) * 0.025, Math.sin(ang) * 0.025, 1.78 + (ci % 3) * 0.045),
        dir: new THREE.Vector3(Math.cos(ang), Math.sin(ang), upPitch).normalize(),
        roll: (rng() - 0.5) * 0.4,
        sx: 0.48,
        sy: 0.48,
        sz: 0.56,
        tint: ci % 3 === 0 ? 0xffffff : 0xe8f3ea,
      });
    }

    // 24 Short lush backing & upper-canopy spruce fronds framing behind & above the ornament shelf alcove
    // (strictly clear of ornament_box landing envelope x∈[-0.49,-0.27], y∈[-0.14,+0.14], z∈[1.18,1.42]!)
    for (let ai = 0; ai < 10; ai++) {
      const fz = 1.16 + (ai / 9) * 0.28;
      const side = (ai % 2 === 0 ? 1 : -1) * (0.04 + (ai % 3) * 0.055);
      const dir = new THREE.Vector3(-0.78, side * 2.2 + (rng() - 0.5) * 0.25, -0.22).normalize();
      frondRecords.push({
        pos: new THREE.Vector3(-0.045, side * 0.65, fz),
        dir,
        roll: (rng() - 0.5) * 0.5,
        sx: 0.52,
        sy: 0.50,
        sz: 0.44, // tip stays >= x=-0.16, >=11 cm behind ornament_box!
        tint: ai % 2 === 0 ? 0xc8d8cc : 0xb8cabd,
      });
    }
    for (let ui = 0; ui < 14; ui++) {
      const u = ui / 13;
      const fz = 1.47 + u * 0.36;
      const fanY = ((ui % 5) - 2) * 0.075 * (1.0 - u * 0.45);
      const ang = Math.PI + fanY * 2.4 + (rng() - 0.5) * 0.18;
      const dir = new THREE.Vector3(Math.cos(ang), Math.sin(ang), -0.18 + u * 0.35).normalize();
      const sc = 0.68 - u * 0.22;
      frondRecords.push({
        pos: new THREE.Vector3(-0.04 - (1 - u) * 0.04, fanY * 0.55, fz),
        dir,
        roll: (rng() - 0.5) * 0.45,
        sx: sc * 1.05,
        sy: sc,
        sz: sc,
        tint: ui % 3 === 0 ? 0xffffff : 0xe4f0e7,
      });
    }

    // InstancedMesh: woody interior limbs
    if (limbTransforms.length > 0) {
      const limbIM = new THREE.InstancedMesh(limbGeo, mats.bark, limbTransforms.length);
      for (let i = 0; i < limbTransforms.length; i++) {
        const lt = limbTransforms[i];
        dummy.position.copy(lt.pos);
        dummy.quaternion.setFromUnitVectors(zAxis, lt.dir);
        dummy.scale.set(1, 1, lt.len);
        dummy.updateMatrix();
        limbIM.setMatrixAt(i, dummy.matrix);
      }
      limbIM.instanceMatrix.needsUpdate = true;
      tg.add(limbIM);
    }

    // InstancedMesh: 480+ alpha-tested 3D spruce needle sprays (1 draw call!)
    const treeFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.18, 0.25, 0.038));
    const treeFrondIM = new THREE.InstancedMesh(treeFrondGeo, mats.spruceFrond, frondRecords.length);
    treeFrondIM.castShadow = true;
    treeFrondIM.receiveShadow = true;
    const rollQuat = new THREE.Quaternion();
    for (let i = 0; i < frondRecords.length; i++) {
      const fr = frondRecords[i];
      dummy.position.copy(fr.pos);
      dummy.quaternion.setFromUnitVectors(zAxis, fr.dir);
      rollQuat.setFromAxisAngle(zAxis, fr.roll);
      dummy.quaternion.multiply(rollQuat);
      dummy.scale.set(fr.sx, fr.sy, fr.sz);
      dummy.updateMatrix();
      treeFrondIM.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(fr.tint);
      treeFrondIM.setColorAt(i, tmpColor);
    }
    treeFrondIM.instanceMatrix.needsUpdate = true;
    if (treeFrondIM.instanceColor) treeFrondIM.instanceColor.needsUpdate = true;
    tg.add(treeFrondIM);

    // InstancedMeshes: 48+ blown-glass clearcoat baubles (grouped by material = 4 draw calls) + brass caps!
    const baubleMats = [mats.baubleRuby, mats.baubleChampagne, mats.baubleSilver, mats.baubleEmerald];
    const baubleGeo = trackGeo(new THREE.SphereGeometry(1.0, 16, 14));
    const capGeo = trackGeo(makeVerticalLathe(THREE, [
      [0.34, 0.0], [0.38, 0.14], [0.28, 0.34], [0.14, 0.42], [0.06, 0.62],
    ], 10));

    for (let mi = 0; mi < baubleMats.length; mi++) {
      const subset = baubleCoords.filter((b) => b.matIdx === mi);
      if (subset.length === 0) continue;
      const im = new THREE.InstancedMesh(baubleGeo, baubleMats[mi], subset.length);
      im.castShadow = true;
      for (let i = 0; i < subset.length; i++) {
        const b = subset[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.quaternion.identity();
        dummy.scale.setScalar(b.r);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      tg.add(im);
    }

    if (baubleCoords.length > 0) {
      const capIM = new THREE.InstancedMesh(capGeo, mats.brass, baubleCoords.length);
      for (let i = 0; i < baubleCoords.length; i++) {
        const b = baubleCoords[i];
        dummy.position.set(b.x, b.y, b.z + b.r * 0.90);
        dummy.quaternion.identity();
        dummy.scale.setScalar(b.r);
        dummy.updateMatrix();
        capIM.setMatrixAt(i, dummy.matrix);
      }
      capIM.instanceMatrix.needsUpdate = true;
      tg.add(capIM);
    }

    // InstancedMesh: natural dried conifer pinecones
    if (pineconeCoords.length > 0) {
      const pcGeo = trackGeo(makePineconeGeometry(THREE, 0.020, 0.052));
      const pcIM = new THREE.InstancedMesh(pcGeo, mats.pinecone, pineconeCoords.length);
      pcIM.castShadow = true;
      for (let i = 0; i < pineconeCoords.length; i++) {
        const pc = pineconeCoords[i];
        dummy.position.copy(pc.pos);
        dummy.quaternion.setFromUnitVectors(zAxis, pc.dir);
        dummy.scale.setScalar(pc.scale);
        dummy.updateMatrix();
        pcIM.setMatrixAt(i, dummy.matrix);
      }
      pcIM.instanceMatrix.needsUpdate = true;
      tg.add(pcIM);
    }

    // Metallic antique-gold beaded garland (180 gleaming spherical beads draped in spiral catenary swags!)
    const beadCoords = [];
    const nBeads = 190;
    const gTurns = 5.6;
    for (let i = 0; i < nBeads; i++) {
      const u = i / (nBeads - 1);
      const ang = u * gTurns * Math.PI * 2;
      const sag = Math.sin(ang * 4.5) * 0.028 * (1.0 - u * 0.55);
      const gz = 0.28 + u * 1.50 - Math.abs(sag);
      const gr = 0.63 * (1.0 - u * 0.87) + 0.032;
      const gx = Math.cos(ang) * gr;
      const gy = Math.sin(ang) * gr;
      if (inAlcove(gx, gy, gz)) continue;
      beadCoords.push([gx, gy, gz]);
    }
    if (beadCoords.length > 0) {
      const beadGeo = trackGeo(new THREE.SphereGeometry(0.0072, 8, 6));
      const beadIM = new THREE.InstancedMesh(beadGeo, mats.goldFoil, beadCoords.length);
      for (let i = 0; i < beadCoords.length; i++) {
        const [bx, by, bz] = beadCoords[i];
        dummy.position.set(bx, by, bz);
        dummy.quaternion.identity();
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        beadIM.setMatrixAt(i, dummy.matrix);
      }
      beadIM.instanceMatrix.needsUpdate = true;
      tg.add(beadIM);
    }

    // 62 Warm Tungsten Fairy LED Bulbs (1 InstancedMesh) + Soft Additive Radial Glow Halo Sprites
    const ledCoords = [];
    const nFairy = 66;
    for (let i = 0; i < nFairy; i++) {
      const u = i / (nFairy - 1);
      const ang = u * 6.4 * Math.PI * 2 + 0.7;
      const lz = 0.26 + u * 1.54;
      const lr = 0.62 * (1.0 - u * 0.88) + 0.038 + (rng() - 0.5) * 0.03;
      const lx = Math.cos(ang) * lr;
      const ly = Math.sin(ang) * lr;
      if (inAlcove(lx, ly, lz)) continue;
      ledCoords.push([lx, ly, lz, i % 4 === 0 ? 0xffc468 : 0xffe5a0, rng()]);
    }
    if (ledCoords.length > 0) {
      const bulbGeo = trackGeo(new THREE.SphereGeometry(0.010, 7, 6));
      const bulbIM = new THREE.InstancedMesh(bulbGeo, mats.ledBulbWarm, ledCoords.length);
      for (let i = 0; i < ledCoords.length; i++) {
        const [lx, ly, lz, hex, ph] = ledCoords[i];
        dummy.position.set(lx, ly, lz);
        dummy.quaternion.identity();
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        bulbIM.setMatrixAt(i, dummy.matrix);

        const haloSize = 0.095 + (i % 3) * 0.016;
        const sp = createGlow(hex, haloSize, 0.66);
        sp.position.set(lx, ly, lz);
        tg.add(sp);
        twinkleLights.push({
          sprite: sp,
          baseScale: haloSize,
          baseOp: 0.66,
          phase: ph * Math.PI * 2,
          speed: 1.8 + (ph % 1) * 2.8,
        });
      }
      bulbIM.instanceMatrix.needsUpdate = true;
      tg.add(bulbIM);
    }

    // Multi-Faceted Sculpted Metallic Bethlehem Star Topper + Soft Golden Halo
    const starGrp = new THREE.Group();
    starGrp.position.set(0, 0, 1.985);
    starGrp.rotation.z = Math.PI / 2; // faces camera (-X local = -Y world!)
    const mainStar = new THREE.Mesh(trackGeo(makeBethlehemStarGeometry(THREE, 0.145, 0.052, 0.024)), mats.starGold);
    mainStar.castShadow = true;
    starGrp.add(mainStar);
    const innerBurst = new THREE.Mesh(trackGeo(makeBethlehemStarGeometry(THREE, 0.096, 0.032, 0.014)), mats.goldFoil);
    innerBurst.rotation.y = Math.PI / 5;
    starGrp.add(innerBurst);
    const centerGem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), mats.ledBulbWarm);
    starGrp.add(centerGem);
    tg.add(starGrp);

    const starHalo = createGlow(0xffd770, 0.44, 0.74);
    starHalo.position.set(0, 0, 1.985);
    tg.add(starHalo);
    twinkleLights.push({ sprite: starHalo, baseScale: 0.44, baseOp: 0.74, phase: 0.3, speed: 1.6 });

    // 6 Linen- & Foil-Wrapped Decorative Gifts neatly tucked behind/beside trunk (clear of step_stool & gift_dais!)
    const decorGifts = [
      [ 0.36,  0.26, [0.16, 0.16, 0.14],  0.28, mats.giftWrapRed,  mats.satinGold],
      [ 0.14,  0.46, [0.15, 0.19, 0.13], -0.42, mats.emeraldWrap,  mats.satinGold],
      [-0.08,  0.48, [0.12, 0.12, 0.11],  0.58, mats.giftWrapGold, mats.satinCrimson],
      [ 0.38, -0.26, [0.14, 0.16, 0.12], -0.25, mats.emeraldWrap,  mats.satinCrimson],
      [ 0.24,  0.04, [0.13, 0.15, 0.10],  0.14, mats.giftWrapGold, mats.satinCrimson],
      [ 0.24, -0.42, [0.12, 0.14, 0.11],  0.46, mats.giftWrapRed,  mats.satinGold],
    ];
    for (const [gx, gy, sz, rot, bMat, rMat] of decorGifts) {
      const dg = new THREE.Group();
      dg.position.set(gx, gy, -0.025 + sz[2] * 0.5);
      dg.rotation.z = rot;
      const gAO = createAO(sz[0] * 0.78, sz[1] * 0.78, 0.36);
      gAO.position.set(0, 0, -sz[2] * 0.5 + 0.001);
      dg.add(gAO);
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sz[0], sz[1], sz[2])), bMat);
      box.castShadow = true;
      box.receiveShadow = true;
      dg.add(box);
      const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sz[0] + 0.008, sz[1] + 0.008, sz[2] * 0.24)), bMat);
      lid.position.set(0, 0, sz[2] * 0.39);
      lid.castShadow = true;
      dg.add(lid);
      const rx = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(sz[0] + 0.011, 0.022, sz[2] + 0.006)), rMat);
      const ry = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, sz[1] + 0.011, sz[2] + 0.006)), rMat);
      dg.add(rx, ry);
      const bow = makeSculptedRibbonBow(THREE, rMat, 0.74, trackGeo, false);
      bow.position.set(0, 0, sz[2] * 0.52);
      dg.add(bow);
      tg.add(dg);
    }

    attachSkinToMesh(treeBase, tg);

    // Sculpted Walnut & Brass Tree Shelf (`christmas_tree_shelf_geom`, exact top surface preserved!)
    const shelfMesh = propMap.get("christmas_tree_shelf_geom");
    if (shelfMesh) {
      const sg = new THREE.Group();
      const pad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.30, 0.35, 0.024)), mats.walnut);
      pad.castShadow = true;
      pad.receiveShadow = true;
      sg.add(pad);
      const brassTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.312, 0.362, 0.011)), mats.antiqueBrass);
      brassTrim.position.set(0, 0, -0.002);
      sg.add(brassTrim);

      // Natural alpha-tested spruce twigs tucked UNDER the front shelf rim (zero intrusion onto top landing surface!)
      const twigGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.085, 0.115, 0.018));
      const nTwigs = 9;
      const twigIM = new THREE.InstancedMesh(twigGeo, mats.spruceFrond, nTwigs);
      for (let i = 0; i < nTwigs; i++) {
        const ty = -0.15 + (i / (nTwigs - 1)) * 0.30;
        dummy.position.set(-0.135, ty, -0.010);
        tmpDir.set(-0.92, (ty * 1.4), -0.34).normalize();
        dummy.quaternion.setFromUnitVectors(zAxis, tmpDir);
        dummy.scale.setScalar(0.95);
        dummy.updateMatrix();
        twigIM.setMatrixAt(i, dummy.matrix);
        tmpColor.setHex(i % 2 === 0 ? 0xf2faf4 : 0xdceae0);
        twigIM.setColorAt(i, tmpColor);
      }
      twigIM.instanceMatrix.needsUpdate = true;
      if (twigIM.instanceColor) twigIM.instanceColor.needsUpdate = true;
      sg.add(twigIM);

      attachSkinToMesh(shelfMesh, sg);
    }
  }

  // =========================================================================
  // 4B. PHOTOREAL GRAVITY-HUNG WREATH (`ornament_ring`, 1:1 Rigid-Body Tracked)
  // =========================================================================
  const seg0 = propMap.get("ornament_ring_seg_0");
  const seg2 = propMap.get("ornament_ring_seg_2");
  const seg4 = propMap.get("ornament_ring_seg_4");
  const seg6 = propMap.get("ornament_ring_seg_6");
  if (seg0 && seg2 && seg4 && seg6) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("ornament_ring_seg_")) hideRawMesh(m);
      if (k.startsWith("ornament_ring_cradle_")) {
        tweakMaterial(m, 0xc89a44, 0.84, 0.26);
      }
    }
    const wg = new THREE.Group();
    wg.name = "cinema_photoreal_wreath";
    const R = 0.100; // exact ring center radius matching inner_d = 0.156 + tube_r = 0.022!

    // Recessed grapevine / deep-pine structural core (kept slim so hole stays 100% open over brass peg!)
    const coreTorus = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(R, 0.017, 10, 32)), mats.spruceCore);
    coreTorus.rotation.y = Math.PI / 2;
    coreTorus.castShadow = true;
    coreTorus.receiveShadow = true;
    wg.add(coreTorus);

    // 84 Dense InstancedMesh `spruceFrond` Needle Sprigs wrapping organically around the YZ ring!
    const wRng = mulberry32(42429);
    const nSprigs = 84;
    const wreathFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.048, 0.068, 0.010));
    const wreathFrondIM = new THREE.InstancedMesh(wreathFrondGeo, mats.spruceFrond, nSprigs);
    wreathFrondIM.castShadow = true;
    wreathFrondIM.receiveShadow = true;
    const wRollQ = new THREE.Quaternion();
    const tang = new THREE.Vector3();
    const rad = new THREE.Vector3();

    for (let i = 0; i < nSprigs; i++) {
      const a = (i / nSprigs) * Math.PI * 2 + (wRng() - 0.5) * 0.08;
      const layer = i % 3; // 0: front-outer, 1: back-outer, 2: lush outer crown
      const rOff = layer === 2 ? 0.008 : 0.002;
      const xOff = layer === 0 ? -0.011 : (layer === 1 ? 0.011 : (wRng() - 0.5) * 0.010);
      const cy = Math.cos(a) * (R + rOff);
      const cz = Math.sin(a) * (R + rOff);
      tang.set(0, -Math.sin(a), Math.cos(a));
      rad.set(0, Math.cos(a), Math.sin(a));

      tmpDir.copy(tang)
        .addScaledVector(rad, 0.34 + (wRng() - 0.5) * 0.25)
        .add(new THREE.Vector3(xOff * 18.0 + (wRng() - 0.5) * 0.35, 0, 0))
        .normalize();

      dummy.position.set(xOff, cy, cz);
      dummy.quaternion.setFromUnitVectors(zAxis, tmpDir);
      wRollQ.setFromAxisAngle(zAxis, (wRng() - 0.5) * 1.4);
      dummy.quaternion.multiply(wRollQ);
      const sc = 0.85 + wRng() * 0.36;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      wreathFrondIM.setMatrixAt(i, dummy.matrix);

      tmpColor.setHex(i % 5 === 0 ? 0xffffff : (i % 2 === 0 ? 0xebf5ed : 0xd6e5da));
      wreathFrondIM.setColorAt(i, tmpColor);
    }
    wreathFrondIM.instanceMatrix.needsUpdate = true;
    if (wreathFrondIM.instanceColor) wreathFrondIM.instanceColor.needsUpdate = true;
    wg.add(wreathFrondIM);

    // 24 Glossy Venetian-Red Holly Berries (8 organic trios around ring, clearcoat!)
    const berryPts = [];
    for (let g = 0; g < 8; g++) {
      const a = (g / 8) * Math.PI * 2 + 0.22;
      if (Math.abs(a - Math.PI * 0.5) < 0.28) continue; // keep 12 o'clock clean for velvet bow!
      for (let b = 0; b < 3; b++) {
        const ba = a + (b - 1) * 0.085;
        const sideX = (g % 2 === 0 ? -1 : 1) * (0.017 + (b % 2) * 0.004);
        berryPts.push([sideX, Math.cos(ba) * (R + 0.010), Math.sin(ba) * (R + 0.010)]);
      }
    }
    if (berryPts.length > 0) {
      const berryGeo = trackGeo(new THREE.SphereGeometry(0.0076, 10, 8));
      const berryIM = new THREE.InstancedMesh(berryGeo, mats.hollyBerry, berryPts.length);
      for (let i = 0; i < berryPts.length; i++) {
        const [bx, by, bz] = berryPts[i];
        dummy.position.set(bx, by, bz);
        dummy.quaternion.identity();
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        berryIM.setMatrixAt(i, dummy.matrix);
      }
      berryIM.instanceMatrix.needsUpdate = true;
      wg.add(berryIM);
    }

    // 6 Miniature Matte Brown Pinecones + 4 Antique-Brass Micro Bells
    const wConeGeo = trackGeo(makePineconeGeometry(THREE, 0.011, 0.028));
    const wConeIM = new THREE.InstancedMesh(wConeGeo, mats.pinecone, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.65;
      const sx = i % 2 === 0 ? -0.018 : 0.018;
      dummy.position.set(sx, Math.cos(a) * (R + 0.006), Math.sin(a) * (R + 0.006));
      tmpDir.set(sx * 20, Math.cos(a), Math.sin(a)).normalize();
      dummy.quaternion.setFromUnitVectors(zAxis, tmpDir);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      wConeIM.setMatrixAt(i, dummy.matrix);
    }
    wConeIM.instanceMatrix.needsUpdate = true;
    wg.add(wConeIM);

    const bellGeo = trackGeo(new THREE.SphereGeometry(0.0095, 10, 8));
    const bellIM = new THREE.InstancedMesh(bellGeo, mats.goldFoil, 4);
    for (let i = 0; i < 4; i++) {
      const a = i * (Math.PI / 2) + 0.95;
      dummy.position.set(-0.020, Math.cos(a) * (R + 0.004), Math.sin(a) * (R + 0.004));
      dummy.quaternion.identity();
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      bellIM.setMatrixAt(i, dummy.matrix);
    }
    bellIM.instanceMatrix.needsUpdate = true;
    wg.add(bellIM);

    // Sculpted Pleated Satin Crimson Velvet Bow + Curved Tails on BOTH faces at 12 o'clock!
    for (const sideX of [-1, 1]) {
      const wBow = makeSculptedRibbonBow(THREE, mats.satinCrimson, 1.04, trackGeo, true);
      wBow.position.set(sideX * 0.024, 0, R + 0.006);
      wBow.rotation.set(0, sideX * (Math.PI / 2), 0);
      wg.add(wBow);
    }

    // Place wreath inside `group` (native MuJoCo coords identical to contentGroup!)
    group.add(wg);
    wreathFollower = { group: wg, segs: [seg0, seg2, seg4, seg6] };
  }

  // =========================================================================
  // 4C. PHOTOREAL BANQUET FEAST (`banquet_table`, `serving_tray`, `holiday_can`)
  // =========================================================================
  const tableTop = propMap.get("banquet_table_top");
  if (tableTop) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("banquet_table_")) hideRawMesh(m);
    }
    const bg = new THREE.Group();
    bg.name = "cinema_photoreal_banquet_table";

    // Soft ambient floor AO under table + crisp leg contact-AO pads (floor at local z = -0.841)
    const tableCenterAO = createAO(0.46, 0.58, 0.34);
    tableCenterAO.position.set(0, 0, -0.8398);
    bg.add(tableCenterAO);

    // Beveled honey-oak solid tabletop (exact 0.76 x 1.00 x 0.038, top dead flush at local z = +0.019!)
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 1.00, 0.030)), mats.oak);
    slab.position.set(0, 0, 0.004);
    slab.castShadow = true;
    slab.receiveShadow = true;
    bg.add(slab);
    // Chamfered walnut lower edge lip & cove trim
    const bevelUnder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.742, 0.982, 0.012)), mats.walnut);
    bevelUnder.position.set(0, 0, -0.015);
    bevelUnder.castShadow = true;
    bg.add(bevelUnder);
    const subTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.715, 0.955, 0.020)), mats.walnut);
    subTrim.position.set(0, 0, -0.029);
    bg.add(subTrim);

    // 4 LatheGeometry turned baluster walnut dining legs + brass sabots + floor contact-AO discs
    const legGeo = trackGeo(makeVerticalLathe(THREE, [
      [0.016, 0.00], [0.020, 0.06], [0.017, 0.32], [0.021, 0.44],
      [0.030, 0.56], [0.021, 0.65], [0.029, 0.76], [0.031, 0.822],
    ], 18));
    for (const lx of [-0.27, 0.27]) {
      for (const ly of [-0.39, 0.39]) {
        const legAO = createAO(0.068, 0.068, 0.48);
        legAO.position.set(lx, ly, -0.8395);
        bg.add(legAO);

        const leg = new THREE.Mesh(legGeo, mats.walnut);
        leg.position.set(lx, ly, -0.841);
        leg.castShadow = true;
        leg.receiveShadow = true;
        bg.add(leg);

        const sabot = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.020, 0.017, 0.058, 14)), mats.brass);
        sabot.position.set(lx, ly, -0.841 + 0.029);
        bg.add(sabot);
      }
    }
    // Molded aprons with antique-brass inlay strip
    for (const ly of [-0.39, 0.39]) {
      const ap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.024, 0.074)), mats.walnut);
      ap.position.set(0, ly, -0.066);
      bg.add(ap);
      const bead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.50, 0.027, 0.008)), mats.antiqueBrass);
      bead.position.set(0, ly, -0.095);
      bg.add(bead);
    }
    for (const lx of [-0.27, 0.27]) {
      const ap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.78, 0.074)), mats.walnut);
      ap.position.set(lx, 0, -0.066);
      bg.add(ap);
      const bead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.027, 0.74, 0.008)), mats.antiqueBrass);
      bead.position.set(lx, 0, -0.095);
      bg.add(bead);
    }

    // Pleated Woven Holiday Jacquard Table Runner STRICTLY in local x ∈ [+0.09, +0.33]
    // (>= 12 cm CLEAR of RP1's serving_tray landing zone on the -X half of the table!)
    const runnerTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 1.006, 0.003)), mats.linenRunner);
    runnerTop.position.set(0.21, 0.0, 0.0205);
    runnerTop.receiveShadow = true;
    bg.add(runnerTop);
    for (const sy of [-1, 1]) {
      const dropGeo = trackGeo(makePleatedRunnerDropGeometry(THREE, 0.24, 0.23, sy, 6, 30, 10));
      const drop = new THREE.Mesh(dropGeo, mats.linenRunner);
      drop.position.set(0.21, sy * 0.502, 0.019);
      drop.castShadow = true;
      drop.receiveShadow = true;
      bg.add(drop);
      // Weighted gold bullion hem fringe & corner tassels
      const hem = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.248, 0.008, 0.014)), mats.antiqueBrass);
      hem.position.set(0.21, sy * 0.508, -0.214);
      bg.add(hem);
      for (const tx of [0.10, 0.21, 0.32]) {
        const tas = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.005, 0.008, 0.028, 8)), mats.goldFoil);
        tas.position.set(tx, sy * 0.510, -0.232);
        bg.add(tas);
      }
    }

    // Twin Georgian Brass Taper Candlesticks with Wax Drips & Flickering Teardrop Flames (+X lane!)
    addGeorgianCandlestick(bg, 0.22, 0.33, 0.022, 0.25);
    addGeorgianCandlestick(bg, 0.22, -0.35, 0.022, 0.21);

    // Fine Gold-Rimmed Porcelain Charger + Dinner Plate + Folded Velvet Napkin + Silver Cutlery (local x=+0.21, y=-0.03)
    const plateAO = createAO(0.132, 0.132, 0.28);
    plateAO.position.set(0.21, -0.03, 0.0222);
    bg.add(plateAO);
    const charger = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.0, 0.0], [0.080, 0.0], [0.122, 0.014], [0.126, 0.016], [0.078, 0.004], [0.0, 0.004],
      ], 28)),
      mats.porcelain
    );
    charger.position.set(0.21, -0.03, 0.022);
    charger.castShadow = true;
    charger.receiveShadow = true;
    bg.add(charger);
    const rimOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.122, 0.0028, 6, 32)), mats.goldFoil);
    rimOuter.position.set(0.21, -0.03, 0.037);
    bg.add(rimOuter);
    const rimInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.080, 0.0018, 6, 28)), mats.goldFoil);
    rimInner.position.set(0.21, -0.03, 0.027);
    bg.add(rimInner);

    // Folded crimson velvet napkin + engraved brass napkin ring
    const napkin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.084, 0.056, 0.014)), mats.velvetCrimson);
    napkin.position.set(0.21, -0.03, 0.033);
    napkin.rotation.z = 0.14;
    napkin.castShadow = true;
    bg.add(napkin);
    const napRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.014, 0.0038, 8, 16)), mats.brass);
    napRing.rotation.x = Math.PI / 2;
    napRing.position.set(0.21, -0.03, 0.038);
    bg.add(napRing);

    // Antique sterling silver knife & fork neatly aligned beside plate (+X side)
    const knife = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.145, 0.003)), mats.silver);
    knife.position.set(0.21, -0.185, 0.0235);
    bg.add(knife);
    const fork = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.135, 0.003)), mats.silver);
    fork.position.set(0.21, 0.125, 0.0235);
    bg.add(fork);

    // Faceted Crystal Stemmed Wine Goblet with Deep Ruby Mulled-Wine Fill (local x=+0.26, y=+0.17)
    const gob = new THREE.Group();
    gob.position.set(0.265, 0.17, 0.022);
    const gobAO = createAO(0.036, 0.036, 0.28);
    gobAO.position.set(0, 0, 0.0008);
    gob.add(gobAO);
    const gobletMesh = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.028, 0.000], [0.026, 0.005], [0.006, 0.012], [0.0045, 0.058],
        [0.010, 0.068], [0.028, 0.090], [0.032, 0.125], [0.029, 0.150],
        [0.027, 0.150], [0.029, 0.124], [0.025, 0.092], [0.008, 0.072],
      ], 14)), // 14-sided subtle crystal facets!
      mats.crystalGlass
    );
    gobletMesh.castShadow = false;
    gob.add(gobletMesh);
    const wineFill = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.007, 0.074], [0.024, 0.092], [0.027, 0.114], [0.0, 0.114],
      ], 14)),
      mats.mulledWine
    );
    gob.add(wineFill);
    const gobGoldRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0285, 0.0014, 6, 20)), mats.goldFoil);
    gobGoldRim.position.set(0, 0, 0.150);
    gob.add(gobGoldRim);
    bg.add(gob);

    // Organic alpha-tested spruce sprig + scarlet holly berries centerpiece garnish beside rear candlestick
    const gFrondGeo = trackGeo(makeCrossedFrondGeometry(THREE, 0.065, 0.11, 0.012));
    const gFrondIM = new THREE.InstancedMesh(gFrondGeo, mats.spruceFrond, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      dummy.position.set(0.22 + Math.cos(a) * 0.02, 0.33 + Math.sin(a) * 0.02, 0.032);
      tmpDir.set(Math.cos(a), Math.sin(a), 0.12).normalize();
      dummy.quaternion.setFromUnitVectors(zAxis, tmpDir);
      dummy.scale.setScalar(0.95);
      dummy.updateMatrix();
      gFrondIM.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(i % 2 === 0 ? 0x89ae90 : 0x6f9678);
      gFrondIM.setColorAt(i, tmpColor);
    }
    gFrondIM.instanceMatrix.needsUpdate = true;
    if (gFrondIM.instanceColor) gFrondIM.instanceColor.needsUpdate = true;
    bg.add(gFrondIM);
    for (let b = 0; b < 5; b++) {
      const ba = b * 1.25;
      const br = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.007, 8, 6)), mats.hollyBerry);
      br.position.set(0.22 + Math.cos(ba) * 0.052, 0.33 + Math.sin(ba) * 0.056, 0.032);
      bg.add(br);
    }

    attachSkinToMesh(tableTop, bg);
  }

  // Ornate Engraved Brushed-Silver Scalloped Serving Tray (`serving_tray_base`, 0.28 x 0.44 x 0.014)
  const trayBase = propMap.get("serving_tray_base");
  if (trayBase) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("serving_tray_")) hideRawMesh(m);
    }
    const trg = new THREE.Group();
    trg.name = "cinema_photoreal_serving_tray";

    const platter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.278, 0.436, 0.012)), mats.silver);
    platter.castShadow = true;
    platter.receiveShadow = true;
    trg.add(platter);

    // Deep burgundy-crimson felt/velvet inlay mat framed by beaded antique-gold fillet
    const inlay = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.218, 0.358, 0.0026)), mats.velvetCrimson);
    inlay.position.set(0, 0, 0.0064);
    inlay.receiveShadow = true;
    trg.add(inlay);
    const fillet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.232, 0.372, 0.0018)), mats.goldFoil);
    fillet.position.set(0, 0, 0.0056);
    trg.add(fillet);

    // Molded sterling gallery rims + beaded silver scallops around all 4 edges (exact rim_height = 0.026)
    for (const sx of [-0.136, 0.136]) {
      const rim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.442, 0.025)), mats.silver);
      rim.position.set(sx, 0, 0.010);
      rim.castShadow = true;
      trg.add(rim);
      const lip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.446, 0.005)), mats.brass);
      lip.position.set(sx, 0, 0.023);
      trg.add(lip);
    }
    for (const sy of [-0.215, 0.215]) {
      const rim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.284, 0.011, 0.025)), mats.silver);
      rim.position.set(0, sy, 0.010);
      rim.castShadow = true;
      trg.add(rim);
      const lip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.288, 0.015, 0.005)), mats.brass);
      lip.position.set(0, sy, 0.023);
      trg.add(lip);

      // Curved brushed-brass carrying handles + rosette mounts
      const handle = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.044, 0.0052, 8, 20, Math.PI)), mats.brass);
      handle.position.set(0, sy + Math.sign(sy) * 0.004, 0.019);
      handle.rotation.x = Math.PI / 2;
      handle.rotation.z = sy > 0 ? 0 : Math.PI;
      trg.add(handle);
      for (const hx of [-0.044, 0.044]) {
        const ros = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.008, 8, 6)), mats.antiqueBrass);
        ros.position.set(hx, sy + Math.sign(sy) * 0.005, 0.018);
        trg.add(ros);
      }
    }

    attachSkinToMesh(trayBase, trg);
  }

  // Metallic-Foil Printed Holiday Spiced-Cider Tin (`holiday_can`, r = 0.038, h = 0.088, bottom z = -0.044)
  const canMesh = propMap.get("holiday_can");
  if (canMesh) {
    hideRawMesh(canMesh);
    const cg = new THREE.Group();
    cg.name = "cinema_holiday_cider_tin";

    // Foil-printed cylindrical tin body
    const body = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0382, 0.0382, 0.078, 28)), mats.tinFoilBody);
    body.castShadow = true;
    body.receiveShadow = true;
    cg.add(body);

    // Rolled crimped brushed-gold bottom & top chime seams + recessed brushed-gold pull-tab lid
    const botRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0372, 0.0032, 8, 28)), mats.brass);
    botRim.position.set(0, 0, -0.041);
    cg.add(botRim);
    const topRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0372, 0.0032, 8, 28)), mats.brass);
    topRim.position.set(0, 0, 0.041);
    cg.add(topRim);
    const topDeck = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0355, 0.0355, 0.003, 24)), mats.goldFoil);
    topDeck.position.set(0, 0, 0.039);
    cg.add(topDeck);
    const botDeck = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0355, 0.0355, 0.003, 24)), mats.antiqueBrass);
    botDeck.position.set(0, 0, -0.042);
    cg.add(botDeck);
    // Miniature metallic pull-tab ring on lid
    const tabRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0085, 0.0016, 6, 14)), mats.silver);
    tabRing.position.set(0.007, 0.0, 0.0415);
    cg.add(tabRing);

    attachSkinToMesh(canMesh, cg);
  }

  // =========================================================================
  // 4D. TURNED ANTIQUE-WALNUT PEDESTALS & TUFTED VELVET GIFT DAIS
  // =========================================================================
  const skinPedestal = (propName, hx, hy, hz, topVelvet = true) => {
    const m = propMap.get(propName);
    if (!m) return;
    hideRawMesh(m);
    const pg = new THREE.Group();
    pg.name = `cinema_pedestal_${propName}`;

    // Soft contact-AO disc on parquet floor (local z = -hz)
    const baseR = Math.max(hx, hy) * 1.18;
    const pedAO = createAO(baseR * 1.38, baseR * 1.38, 0.48);
    pedAO.position.set(0, 0, -hz + 0.0012);
    pg.add(pedAO);

    // Stepped beveled oak/walnut top cap (exact top surface at local z = +hz)
    const topSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hx * 2.12, hy * 2.12, 0.026)), mats.walnut);
    topSlab.position.set(0, 0, hz - 0.013);
    topSlab.castShadow = true;
    topSlab.receiveShadow = true;
    pg.add(topSlab);

    const ogee = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hx * 1.94, hy * 1.94, 0.016)), mats.walnut);
    ogee.position.set(0, 0, hz - 0.032);
    pg.add(ogee);

    const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hx * 2.18, hy * 2.18, 0.009)), mats.brass);
    collar.position.set(0, 0, hz - 0.024);
    pg.add(collar);

    if (topVelvet) {
      const cushion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hx * 1.78, hy * 1.78, 0.004)), mats.velvetCrimson);
      cushion.position.set(0, 0, hz + 0.0012);
      cushion.receiveShadow = true;
      pg.add(cushion);
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hx * 1.84, hy * 1.84, 0.0025)), mats.antiqueBrass);
      trim.position.set(0, 0, hz + 0.0004);
      pg.add(trim);
    }

    // LatheGeometry turned antique-walnut baluster column + molded plinth
    const colR = Math.min(hx, hy) * 0.44;
    const col = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [baseR * 0.96, -hz], [baseR * 0.96, -hz + 0.020], [baseR * 0.78, -hz + 0.036],
        [baseR * 0.56, -hz + 0.056], [colR * 1.25, -hz + 0.085], [colR * 0.84, -hz * 0.15],
        [colR * 1.32, 0.04], [colR * 0.88, hz - 0.12], [colR * 1.16, hz - 0.06], [colR * 0.94, hz - 0.036],
      ], 22)),
      mats.walnut
    );
    col.castShadow = true;
    col.receiveShadow = true;
    pg.add(col);

    // Twin brushed-brass astragal rings
    const midRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(colR * 1.26, 0.0065, 8, 22)), mats.brass);
    midRing.position.set(0, 0, 0.04);
    pg.add(midRing);
    const footRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(baseR * 0.86, 0.006, 8, 24)), mats.antiqueBrass);
    footRing.position.set(0, 0, -hz + 0.024);
    pg.add(footRing);

    attachSkinToMesh(m, pg);
  };

  skinPedestal("ornament_stand", 0.10, 0.10, 0.28, true);
  skinPedestal("gift_stand", 0.11, 0.11, 0.26, true);
  skinPedestal("wreath_stand", 0.08, 0.08, 0.44, false);
  skinPedestal("kitchen_stand", 0.065, 0.075, 0.43, true);

  // Tufted Crimson Velvet & Carved Walnut Gift Dais (`gift_dais`, exact 0.44 x 0.56 x 0.38, top z = +0.19)
  const giftDais = propMap.get("gift_dais");
  if (giftDais) {
    hideRawMesh(giftDais);
    const dg = new THREE.Group();
    dg.name = "cinema_photoreal_gift_dais";

    const daisAO = createAO(0.32, 0.38, 0.50);
    daisAO.position.set(0, 0, -0.1888);
    dg.add(daisAO);

    // Molded dark-walnut cabinet base with recessed antique-brass panel trim
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.436, 0.556, 0.28)), mats.walnut);
    base.position.set(0, 0, -0.026);
    base.castShadow = true;
    base.receiveShadow = true;
    dg.add(base);
    const panelBrass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.444, 0.564, 0.012)), mats.antiqueBrass);
    panelBrass.position.set(0, 0, -0.145);
    dg.add(panelBrass);

    // Plush tufted crimson velvet top cushion (exact top z = +0.190)
    const cushion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.448, 0.568, 0.078)), mats.velvetCrimson);
    cushion.position.set(0, 0, 0.151);
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    dg.add(cushion);
    const piping = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.456, 0.576, 0.011)), mats.brass);
    piping.position.set(0, 0, 0.114);
    dg.add(piping);

    // 6 Recessed gold tuft buttons across the plush velvet cushion
    const btnGeo = trackGeo(new THREE.SphereGeometry(0.0085, 10, 8));
    for (const bx of [-0.11, 0.11]) {
      for (const by of [-0.17, 0.0, 0.17]) {
        const btn = new THREE.Mesh(btnGeo, mats.goldFoil);
        btn.scale.set(1.0, 1.0, 0.45);
        btn.position.set(bx, by, 0.190);
        dg.add(btn);
      }
    }
    // 4 Turned brass bun feet
    for (const sx of [-0.185, 0.185]) {
      for (const sy of [-0.245, 0.245]) {
        const ft = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.024, 12, 10)), mats.brass);
        ft.scale.set(1.0, 1.0, 0.82);
        ft.position.set(sx, sy, -0.170);
        dg.add(ft);
      }
    }
    attachSkinToMesh(giftDais, dg);
  }

  // =========================================================================
  // 4E. CARVED VICTORIAN WALNUT & BRASS COAT STAND (`coat_rack_base` + peg)
  // =========================================================================
  const rackBase = propMap.get("coat_rack_base");
  if (rackBase) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("coat_rack_")) hideRawMesh(m);
    }
    const rg = new THREE.Group();
    rg.name = "cinema_photoreal_coat_rack";

    const rackAO = createAO(0.30, 0.30, 0.52);
    rackAO.position.set(0, 0, -0.0128);
    rg.add(rackAO);

    // Stepped turned-walnut plinth + 3 splayed curved cabriole legs with brass paw ferrules
    const plinth = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.195, -0.014], [0.195, 0.008], [0.155, 0.026], [0.105, 0.058], [0.056, 0.115], [0.034, 0.17],
      ], 26)),
      mats.walnut
    );
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    rg.add(plinth);
    const baseRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.185, 0.010, 8, 28)), mats.antiqueBrass);
    baseRing.position.set(0, 0, 0.004);
    rg.add(baseRing);

    for (let li = 0; li < 3; li++) {
      const ang = li * ((Math.PI * 2) / 3) + Math.PI / 6;
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 0.04, Math.sin(ang) * 0.04, 0.14),
        new THREE.Vector3(Math.cos(ang) * 0.13, Math.sin(ang) * 0.13, 0.085),
        new THREE.Vector3(Math.cos(ang) * 0.215, Math.sin(ang) * 0.215, 0.002),
      ]);
      const legMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(legCurve, 12, 0.016, 10, false)), mats.walnut);
      legMesh.castShadow = true;
      rg.add(legMesh);
      const paw = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.019, 10, 8)), mats.brass);
      paw.position.set(Math.cos(ang) * 0.218, Math.sin(ang) * 0.218, 0.002);
      rg.add(paw);
    }

    // Turned fluted walnut central column (height = 1.62 m) + brass collar rings + turned acorn finial
    const col = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.034, 0.16], [0.028, 0.44], [0.038, 0.50], [0.027, 0.57],
        [0.024, 1.15], [0.035, 1.22], [0.024, 1.29], [0.021, 1.54], [0.031, 1.58], [0.014, 1.61],
      ], 22)),
      mats.walnut
    );
    col.castShadow = true;
    col.receiveShadow = true;
    rg.add(col);

    for (const cz of [0.50, 1.22, 1.56]) {
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.034, 0.0075, 8, 22)), mats.brass);
      ring.position.set(0, 0, cz);
      rg.add(ring);
    }
    const finial = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.012, 0.0], [0.039, 0.026], [0.043, 0.056], [0.026, 0.088], [0.002, 0.118],
      ], 20)),
      mats.brass
    );
    finial.position.set(0, 0, 1.60);
    finial.castShadow = true;
    rg.add(finial);

    // 3 Curved ornamental upper brass coat hooks (strictly opposite/clear of the real -X hanging peg!)
    for (const ang of [0, Math.PI * 0.52, -Math.PI * 0.52]) {
      const hk = new THREE.Group();
      hk.position.set(0, 0, 1.44);
      hk.rotation.z = ang;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.02, 0, 0.0),
        new THREE.Vector3(0.075, 0, 0.015),
        new THREE.Vector3(0.125, 0, 0.074),
      ]);
      const arm = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 10, 0.0085, 8, false)), mats.brass);
      hk.add(arm);
      const knob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0165, 10, 8)), mats.goldFoil);
      knob.position.set(0.128, 0, 0.078);
      hk.add(knob);
      rg.add(hk);
    }
    attachSkinToMesh(rackBase, rg);

    // Exact 1:1 turned brushed-brass hanging peg on `coat_rack_peg_geom`!
    const pegMesh = propMap.get("coat_rack_peg_geom");
    if (pegMesh) {
      const pg = new THREE.Group();
      const shaft = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0135, 0.0165, 0.215, 18)), mats.brass);
      shaft.castShadow = true;
      pg.add(shaft);
      const esc = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.026, 0.030, 0.018, 18)), mats.antiqueBrass);
      esc.position.set(0, 0, -0.098);
      pg.add(esc);
      const tipBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.021, 16, 12)), mats.goldFoil);
      tipBall.position.set(0, 0, 0.108);
      pg.add(tipBall);
      attachSkinToMesh(pegMesh, pg);
    }
  }

  // =========================================================================
  // 4F. CRAFTED MORTISE-AND-TENON OAK STEP-STOOL (`step_stool_top`, 0.52×0.44×0.15)
  // =========================================================================
  const stoolTop = propMap.get("step_stool_top");
  if (stoolTop) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("step_stool_")) hideRawMesh(m);
    }
    const sg = new THREE.Group();
    sg.name = "cinema_photoreal_step_stool";

    // Solid chamfered honey-oak top tread (exact top surface at local z = +0.018 so G1 soles sit dead flush!)
    const topSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.44, 0.032)), mats.oak);
    topSlab.position.set(0, 0, 0.002);
    topSlab.castShadow = true;
    topSlab.receiveShadow = true;
    sg.add(topSlab);
    const bevelUnder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.506, 0.426, 0.008)), mats.walnut);
    bevelUnder.position.set(0, 0, -0.016);
    sg.add(bevelUnder);

    // Flush inlaid brushed-brass anti-slip tread grooves along both ±X edges (top <= +0.0183!)
    for (const sx of [-0.244, 0.244]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.020, 0.442, 0.008)), mats.brass);
      strip.position.set(sx, 0, 0.0143);
      sg.add(strip);
    }

    // Mortise-and-tenon dark-walnut cheek panels + brass mortise dowels + lower carved stretcher (floor local z = -0.132)
    for (const sy of [-0.184, 0.184]) {
      const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.496, 0.044, 0.114)), mats.walnut);
      rail.position.set(0, sy, -0.075);
      rail.castShadow = true;
      rail.receiveShadow = true;
      sg.add(rail);
      // Exposed mortise-and-tenon brass pins
      for (const sx of [-0.195, 0.0, 0.195]) {
        const pin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0075, 8, 6)), mats.antiqueBrass);
        pin.position.set(sx, sy + Math.sign(sy) * 0.023, -0.042);
        sg.add(pin);
      }
    }
    const stretcher = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.22, 0.020)), mats.walnut);
    stretcher.position.set(0, 0, -0.118);
    stretcher.castShadow = true;
    sg.add(stretcher);

    attachSkinToMesh(stoolTop, sg);

    // Dynamic floor contact-AO disc in `group` that tracks stool XY+yaw & fades cleanly as G1 lifts it!
    const stoolAO = createAO(0.32, 0.28, 0.46);
    stoolAO.position.set(stoolTop.position.x, stoolTop.position.y, 0.0012);
    group.add(stoolAO);
    stoolTracker = {
      mesh: stoolTop,
      aoDisc: stoolAO,
      baseScaleX: stoolAO.scale.x,
      baseScaleY: stoolAO.scale.y,
    };
  }

  // =========================================================================
  // 4G. EMBOSSED LINEN & SATIN-RIBBON HERO GIFTS (`ornament_box`, `gift_box`)
  // =========================================================================
  const ornBox = propMap.get("ornament_box_geom");
  if (ornBox) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("ornament_box_")) hideRawMesh(m);
    }
    const og = new THREE.Group();
    og.name = "cinema_photoreal_ornament_box";
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.216, 0.216, 0.216)), mats.giftWrapGold);
    body.castShadow = true;
    body.receiveShadow = true;
    og.add(body);
    // Crisp beveled overhanging gift lid + dark seam shadow
    const seam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.220, 0.220, 0.006)), mats.castIron);
    seam.position.set(0, 0, 0.063);
    og.add(seam);
    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.226, 0.226, 0.046)), mats.giftWrapGold);
    lid.position.set(0, 0, 0.088);
    lid.castShadow = true;
    lid.receiveShadow = true;
    og.add(lid);
    // Lush crimson satin cross-ribbons + multi-loop bow + gilded star charm
    const rx = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.230, 0.036, 0.224)), mats.satinCrimson);
    const ry = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.230, 0.224)), mats.satinCrimson);
    og.add(rx, ry);
    const bow = makeSculptedRibbonBow(THREE, mats.satinCrimson, 1.15, trackGeo, false);
    bow.position.set(0, 0, 0.115);
    og.add(bow);
    const charm = new THREE.Mesh(trackGeo(makeBethlehemStarGeometry(THREE, 0.032, 0.012, 0.007)), mats.starGold);
    charm.position.set(0, -0.026, 0.132);
    og.add(charm);

    attachSkinToMesh(ornBox, og);
  }

  const giftBox = propMap.get("gift_box_geom");
  if (giftBox) {
    for (const [k, m] of propMap.entries()) {
      if (k.startsWith("gift_box_")) hideRawMesh(m);
    }
    const gg = new THREE.Group();
    gg.name = "cinema_photoreal_gift_box";
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.276, 0.276, 0.276)), mats.giftWrapRed);
    body.castShadow = true;
    body.receiveShadow = true;
    gg.add(body);
    const seam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.281, 0.281, 0.007)), mats.castIron);
    seam.position.set(0, 0, 0.084);
    gg.add(seam);
    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.288, 0.288, 0.056)), mats.giftWrapRed);
    lid.position.set(0, 0, 0.114);
    lid.castShadow = true;
    lid.receiveShadow = true;
    gg.add(lid);
    // Gleaming champagne-gold satin ribbons + sculpted 6-loop rosette bow + calligraphy tag
    const rx = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.292, 0.044, 0.284)), mats.satinGold);
    const ry = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.292, 0.284)), mats.satinGold);
    gg.add(rx, ry);
    const bow = makeSculptedRibbonBow(THREE, mats.satinGold, 1.42, trackGeo, false);
    bow.position.set(0, 0, 0.145);
    gg.add(bow);
    const tag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.034, 0.003)), mats.parchmentTag);
    tag.position.set(0.072, -0.056, 0.145);
    tag.rotation.z = -0.34;
    gg.add(tag);

    attachSkinToMesh(giftBox, gg);
  }

  // =========================================================================
  // 4H. MATTE VINTAGE WOVEN WOOL PERSIAN STAGE RUG (`stage_rug`, 2.60×3.20 m symmetric with Left Rug!)
  //     World center [+2.76, -0.10] (local offset +0.14 X, -0.08 Y from [+2.62, -0.02]) -> x∈[+1.46,+4.06], y∈[-1.70,+1.50]!
  // =========================================================================
  const rugInner = propMap.get("stage_rug_inner");
  const rugTrim = propMap.get("stage_rug_trim");
  if (rugInner) {
    hideRawMesh(rugInner);
    if (rugTrim) hideRawMesh(rugTrim);
    const rg = new THREE.Group();
    rg.name = "cinema_photoreal_stage_rug";
    rg.position.set(0.14, -0.08, 0.0);

    // Subtle soft perimeter drop-shadow grounding the woven carpet onto parquet floor
    const rugEdgeAO = createAO(1.38, 1.69, 0.24);
    rugEdgeAO.position.set(0, 0, -0.0012);
    rg.add(rugEdgeAO);

    // Thin 4 mm woven vintage wool rug (`2.60 × 3.20 m`, `roughness: 0.93`, zero glossy plastic sheen!)
    const rugMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.60, 3.20, 0.004)), mats.persianRug);
    rugMesh.position.set(0, 0, 0.0005);
    rugMesh.receiveShadow = true;
    rg.add(rugMesh);

    // 72 Braided natural-ecru wool fringe tassels along both y = ±1.60 short ends (1 InstancedMesh!)
    const nPerEnd = 36;
    const tasselGeo = trackGeo(new THREE.BoxGeometry(0.011, 0.074, 0.0028));
    const tasselIM = new THREE.InstancedMesh(tasselGeo, mats.creamWool, nPerEnd * 2);
    tasselIM.receiveShadow = true;
    const tRng = mulberry32(9090);
    let tidx = 0;
    for (const sy of [-1, 1]) {
      for (let i = 0; i < nPerEnd; i++) {
        const tx = -1.26 + (i / (nPerEnd - 1)) * 2.52;
        dummy.position.set(tx, sy * (1.635 + (tRng() - 0.5) * 0.008), 0.001);
        dummy.rotation.set(0, 0, (tRng() - 0.5) * 0.14);
        dummy.scale.set(1.0, 0.90 + tRng() * 0.22, 1.0);
        dummy.updateMatrix();
        tasselIM.setMatrixAt(tidx++, dummy.matrix);
      }
    }
    tasselIM.instanceMatrix.needsUpdate = true;
    rg.add(tasselIM);

    attachSkinToMesh(rugInner, rg);
  }

  // =========================================================================
  // 4I. CLASSIC STUDIO CONDENSER MICROPHONE & WEIGHTED IRON/BRASS MIC STAND
  // =========================================================================
  const micBase = propMap.get("mic_stand_base");
  const micShaft = propMap.get("mic_stand_shaft");
  if (micBase) {
    hideRawMesh(micBase);
    const mb = new THREE.Group();
    mb.name = "cinema_mic_stand_base";
    const micAO = createAO(0.185, 0.185, 0.50);
    micAO.position.set(0, 0, -0.0108);
    mb.add(micAO);

    const foot = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.146, -0.012], [0.146, 0.002], [0.128, 0.016], [0.062, 0.026], [0.024, 0.038],
      ], 28)),
      mats.castIron
    );
    foot.castShadow = true;
    foot.receiveShadow = true;
    mb.add(foot);
    const brassRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.132, 0.0055, 8, 28)), mats.brass);
    brassRing.position.set(0, 0, 0.008);
    mb.add(brassRing);
    attachSkinToMesh(micBase, mb);
  }
  if (micShaft) {
    hideRawMesh(micShaft);
    const ms = new THREE.Group();
    const lower = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.012, 0.014, 0.50, 16)), mats.castIron);
    lower.position.set(0, 0, -0.23);
    lower.castShadow = true;
    ms.add(lower);
    const clutch = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.016, -0.024], [0.021, -0.016], [0.021, 0.016], [0.016, 0.024],
      ], 18)),
      mats.brass
    );
    clutch.position.set(0, 0, 0.02);
    ms.add(clutch);
    const upper = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.009, 0.010, 0.46, 16)), mats.chrome);
    upper.position.set(0, 0, 0.25);
    upper.castShadow = true;
    ms.add(upper);
    attachSkinToMesh(micShaft, ms);
  }
  for (const fk of ["mic_stand_fork_back", "mic_stand_fork_l", "mic_stand_fork_r"]) {
    tweakMaterial(propMap.get(fk), 0xc89a44, 0.84, 0.26);
  }

  const micHandle = propMap.get("microphone_handle");
  if (micHandle) {
    hideRawMesh(micHandle);
    hideRawMesh(propMap.get("microphone_collar"));
    hideRawMesh(propMap.get("microphone_head"));
    const mg = new THREE.Group();
    mg.name = "cinema_photoreal_vintage_mic";

    const body = new THREE.Mesh(
      trackGeo(makeVerticalLathe(THREE, [
        [0.016, -0.082], [0.020, -0.068], [0.023, 0.010], [0.026, 0.072], [0.032, 0.088],
      ], 22)),
      mats.castIron
    );
    body.castShadow = true;
    mg.add(body);
    const gripBand = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0248, 0.0238, 0.015, 22)), mats.brass);
    gripBand.position.set(0, 0, 0.022);
    mg.add(gripBand);
    const collar = new THREE.Mesh(trackGeo(makeVerticalCylinder(THREE, 0.0335, 0.0315, 0.018, 24)), mats.goldFoil);
    collar.position.set(0, 0, 0.088);
    mg.add(collar);
    const led = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0042, 8, 6)), mats.ledGreen);
    led.position.set(0.024, 0, 0.042);
    mg.add(led);

    // Cross-hatched chrome mesh condenser windscreen capsule (exact head center local z = +0.126!)
    const capsule = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.037, 24, 18)), mats.micMesh);
    capsule.scale.set(1.0, 1.0, 1.15);
    capsule.position.set(0, 0, 0.126);
    capsule.castShadow = true;
    mg.add(capsule);
    const eqBand = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.0376, 0.0030, 8, 28)), mats.brass);
    eqBand.position.set(0, 0, 0.126);
    mg.add(eqBand);

    attachSkinToMesh(micHandle, mg);
  }

  // =========================================================================
  // 4J. ENTERTAINMENT WING GROUNDING (Non-Destructive Floor Contact-AO!)
  //     Preserves 100% of studio_piano (49 keys + piano_audio), piano_bench,
  //     jenga_tower (15 blocks), and rubiks_cube (66-DoF speedcube) raw geoms!
  // =========================================================================
  const findPropBySuffix = (suffixes) => {
    for (const [k, m] of propMap.entries()) {
      for (const sfx of suffixes) {
        if (k === sfx || k.endsWith("_" + sfx) || k.endsWith(sfx)) return m;
      }
    }
    return null;
  };
  const addFloorAOAt = (mesh, rx, ry, opacity = 0.42) => {
    if (!mesh) return;
    const ao = createAO(rx, ry, opacity);
    ao.position.set(mesh.position.x, mesh.position.y, 0.0024);
    group.add(ao);
  };

  // Studio Piano (upright Steinway footprint ~0.62 × 1.38 m along Y at yaw=180°)
  const pianoRef = findPropBySuffix(["studio_piano_keybed", "studio_piano_body", "studio_piano_back", "studio_piano_lower_panel"]);
  if (pianoRef) addFloorAOAt(pianoRef, 0.42, 0.78, 0.44);

  // Tufted Piano Bench (~0.36 × 0.72 m along Y at yaw=180°)
  const benchRef = findPropBySuffix(["piano_bench_seat"]);
  if (benchRef) addFloorAOAt(benchRef, 0.28, 0.44, 0.36);

  // Cooperative Jenga Table (~0.46 × 0.46 m)
  const jengaTblRef = findPropBySuffix(["jenga_tower_table_top"]);
  if (jengaTblRef) addFloorAOAt(jengaTblRef, 0.34, 0.34, 0.38);

  // Plain Flat Wooden Rubik's Pedestal (~0.24 × 0.24 m)
  const rubiksStandRef = findPropBySuffix(["rubiks_cube_stand_geom", "rubiks_cube_stand"]);
  if (rubiksStandRef) addFloorAOAt(rubiksStandRef, 0.22, 0.22, 0.38);

  // =========================================================================
  // 5. Per-Frame 1:1 Moving Prop Sync & Subtle Living Animation
  // =========================================================================
  const tmpP0 = new THREE.Vector3();
  const tmpP2 = new THREE.Vector3();
  const tmpP4 = new THREE.Vector3();
  const tmpP6 = new THREE.Vector3();
  const tmpU = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const tmpU2 = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const tmpM = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler(0, 0, 0, "ZYX");
  const COS_M225 = Math.cos(-Math.PI / 8);
  const SIN_M225 = Math.sin(-Math.PI / 8);

  function syncMovingProps(_latestPropMeshesByName) {
    // 1. Exact 1:1 rigid-body lockstep for `ornament_ring` wreath (bow fixed at 12 o'clock!)
    if (wreathFollower) {
      const [s0, s2, s4, s6] = wreathFollower.segs;
      tmpP0.copy(s0.position);
      tmpP2.copy(s2.position);
      tmpP4.copy(s4.position);
      tmpP6.copy(s6.position);
      wreathFollower.group.position.copy(tmpP0).add(tmpP4).multiplyScalar(0.5);
      tmpU.copy(tmpP0).sub(tmpP4);
      tmpV.copy(tmpP2).sub(tmpP6);
      if (tmpU.lengthSq() > 1e-6 && tmpV.lengthSq() > 1e-6) {
        tmpU.normalize();
        tmpV.normalize();
        tmpN.crossVectors(tmpU, tmpV).normalize();
        tmpV.crossVectors(tmpN, tmpU).normalize();
        tmpU2.copy(tmpU).multiplyScalar(COS_M225).addScaledVector(tmpV, SIN_M225);
        tmpV2.copy(tmpU).multiplyScalar(-SIN_M225).addScaledVector(tmpV, COS_M225);
        tmpM.makeBasis(tmpN, tmpU2, tmpV2);
        wreathFollower.group.quaternion.setFromRotationMatrix(tmpM);
      }
    }

    // 2. Dynamic floor contact-AO under movable `step_stool` (smoothly fades with lift height!)
    if (stoolTracker) {
      const { mesh, aoDisc, baseScaleX, baseScaleY } = stoolTracker;
      aoDisc.position.set(mesh.position.x, mesh.position.y, 0.0012);
      tmpEuler.setFromQuaternion(mesh.quaternion, "ZYX");
      aoDisc.rotation.set(0, 0, tmpEuler.z);
      // Resting step_stool_top center is at z ≈ 0.132 m; fade AO smoothly over +0.35 m lift
      const lift = Math.max(0.0, mesh.position.z - 0.138);
      const fade = Math.max(0.0, 1.0 - lift / 0.35);
      aoDisc.visible = fade > 0.02;
      if (aoDisc.material) aoDisc.material.opacity = 0.46 * fade;
      const spread = 1.0 + lift * 0.45;
      aoDisc.scale.set(baseScaleX * spread, baseScaleY * spread, 1.0);
    }
  }

  function updateAnim(tSec = 0, _dtSec = 0.016) {
    // Twinkling tree fairy LEDs & Bethlehem star halo
    for (let i = 0; i < twinkleLights.length; i++) {
      const tl = twinkleLights[i];
      const pulse = 0.76 + 0.24 * Math.sin(tSec * tl.speed + tl.phase);
      tl.sprite.scale.set(tl.baseScale * pulse, tl.baseScale * pulse, 1);
      if (tl.sprite.material) {
        tl.sprite.material.opacity = tl.baseOp * (0.68 + 0.32 * pulse);
      }
    }
    // Warm flickering beeswax taper candle flames on banquet table
    for (let i = 0; i < candleFlames.length; i++) {
      const cf = candleFlames[i];
      const f = 0.90 + 0.14 * Math.sin(tSec * 10.8 + cf.phase) + 0.06 * Math.cos(tSec * 18.4 + cf.phase);
      const sway = Math.sin(tSec * 7.2 + cf.phase) * 0.08;
      cf.outer.scale.set(0.95 + (1 - f) * 0.25, 0.95 + (1 - f) * 0.25, f);
      cf.outer.rotation.y = sway;
      cf.inner.scale.set(0.85, 0.85, 1.85 * f);
      cf.halo.scale.set(0.16 * f, 0.16 * f, 1);
      if (cf.halo.material) cf.halo.material.opacity = 0.72 * (0.85 + 0.15 * f);
    }
  }

  // Initial 1:1 pose sync right upon build!
  syncMovingProps(propMeshesByName);

  function dispose() {
    // Detach all 1:1 prop skins cleanly from MuJoCo meshes
    for (const { parent, child } of attachedSkins) {
      if (parent && child) parent.remove(child);
    }
    attachedSkins.length = 0;

    // Restore original raw MuJoCo mesh visibility & shadows
    for (const h of hiddenOriginals) {
      if (h.mesh) {
        if (h.mesh.material) h.mesh.material.visible = h.matVis;
        h.mesh.castShadow = h.cast;
        h.mesh.receiveShadow = h.recv;
      }
    }
    hiddenOriginals.length = 0;

    // Restore tweaked raw materials (wreath cradle & mic fork)
    for (const tw of tweakedMaterials) {
      if (tw.mat) {
        if (tw.color && tw.mat.color) tw.mat.color.copy(tw.color);
        if ("metalness" in tw.mat && tw.metalness != null) tw.mat.metalness = tw.metalness;
        if ("roughness" in tw.mat && tw.roughness != null) tw.mat.roughness = tw.roughness;
      }
    }
    tweakedMaterials.length = 0;

    // Dispose ONLY local GPU resources (never double-disposing shared `pbr` textures!)
    for (const g of localGeos) g.dispose();
    for (const m of localMats) m.dispose();
    for (const t of localTexs) t.dispose();
    localGeos.clear();
    localMats.clear();
    localTexs.clear();

    twinkleLights.length = 0;
    candleFlames.length = 0;
    wreathFollower = null;
    stoolTracker = null;
  }

  return {
    group,
    anim: {
      update: updateAnim,
      twinkleLights,
      candleFlames,
      wreathFollower,
    },
    syncMovingProps,
    dispose,
  };
}
