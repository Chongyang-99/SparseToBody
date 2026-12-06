/**
 * Stationary Holiday Pet Plushies (`pet_plushies.js`)
 * for SparseToBody Part 3 (`part3_christmas_party` — 12-Humanoid Christmas House Party V5).
 *
 * 1. Green Cat Plush (twin-peak cat-ear hood silhouette)
 *      at MuJoCo [-3.82, -1.48, 0.0], angled +12 deg toward center-front, seated height ~0.50 m
 * 2. Yellow Kangaroo Plush (tall upright ears,
 *      white muzzle & stitched front pouch with a mini wrapped Christmas gift peeking out!)
 *      at MuJoCo [-3.22, -1.48, 0.0], angled -12 deg toward center-front, seated height ~0.52 m
 *
 * Coordinate Convention (matching christmas_cinema.js & app.js `cinemaMj`):
 *   - Exported `group` is in NATIVE MuJoCo coordinates `(mx, my, mz)` (+Z UP, floor `z = 0`).
 *   - Each plushie's internal rig uses standard Three.js Y-up (`+Y` up, `+Z` forward toward camera)
 *     inside `rigWrap` with `rigWrap.rotation.x = +Math.PI / 2`:
 *       local +X -> MuJoCo +X (screen right)
 *       local +Y -> MuJoCo +Z (UP)
 *       local +Z -> MuJoCo -Y (toward camera!)
 *
 * 100% Stationary: posed once at creation; `update()` is an intentional pure no-op.
 * Zero external asset URLs: 100% procedural CanvasTextures + sculpted Three.js plush geometry.
 */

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

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

// ---------------------------------------------------------------------------
// 1. Procedural Micro-Plush Fleece, Quilted Cushion & Knit Scarf Textures
// ---------------------------------------------------------------------------

function makeMicroPlushTextures(THREE, baseHex, lightHex, darkHex, seed) {
  const s = 512;
  const colC = makeCanvas(s, s);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(s, s);
  const bctx = bumpC.getContext("2d");
  const rng = mulberry32(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, s, s);

  // Soft velboa/minky fleece cloud mottling
  for (let i = 0; i < 650; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 6 + rng() * 16;
    ctx.fillStyle = rng() > 0.48 ? lightHex : darkHex;
    ctx.globalAlpha = 0.05 + rng() * 0.06;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine plush micro-pile fibers (short omnidirectional cozy fuzz, zero flat plastic look!)
  for (let i = 0; i < 4200; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const ang = rng() * Math.PI * 2;
    const len = 4 + rng() * 8;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;

    ctx.strokeStyle = rng() > 0.45 ? lightHex : darkHex;
    ctx.globalAlpha = 0.08 + rng() * 0.12;
    ctx.lineWidth = 0.8 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const bv = Math.floor(86 + rng() * 98);
    bctx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bctx.globalAlpha = 0.45;
    bctx.lineWidth = 1.0 + rng() * 0.8;
    bctx.beginPath();
    bctx.moveTo(x, y);
    bctx.lineTo(x2, y2);
    bctx.stroke();
  }
  ctx.globalAlpha = 1;
  bctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  return { map, bumpMap };
}

function makeQuiltedCushionTextures(THREE) {
  const s = 512;
  const colC = makeCanvas(s, s);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(s, s);
  const bctx = bumpC.getContext("2d");
  const rng = mulberry32(421225);

  ctx.fillStyle = "#f4efe5";
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = "#969696";
  bctx.fillRect(0, 0, s, s);

  // Fine woven linen grain
  for (let y = 0; y < s; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? "rgba(180,168,150,0.08)" : "rgba(255,255,255,0.08)";
    ctx.fillRect(0, y, s, 1);
  }
  for (let x = 0; x < s; x += 3) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(175,162,145,0.06)" : "rgba(255,255,255,0.06)";
    ctx.fillRect(x, 0, 1, s);
  }

  // Soft diamond quilting stitch lines & recessed tuft dimples
  const step = 64;
  ctx.strokeStyle = "rgba(155, 142, 126, 0.34)";
  ctx.lineWidth = 2.0;
  ctx.setLineDash([6, 4]);
  bctx.strokeStyle = "#3a3a3a";
  bctx.lineWidth = 6.0;
  for (let i = -s; i < s * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + s, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, s);
    ctx.lineTo(i + s, 0);
    ctx.stroke();

    bctx.beginPath();
    bctx.moveTo(i, 0);
    bctx.lineTo(i + s, s);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(i, s);
    bctx.lineTo(i + s, 0);
    bctx.stroke();
  }
  ctx.setLineDash([]);

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function makeKnitScarfTextures(THREE) {
  const s = 256;
  const colC = makeCanvas(s, s);
  const ctx = colC.getContext("2d");
  const bumpC = makeCanvas(s, s);
  const bctx = bumpC.getContext("2d");

  ctx.fillStyle = "#a61724";
  ctx.fillRect(0, 0, s, s);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, s, s);

  // Subtle festive ivory & forest-pine Nordic holiday stripe bands
  ctx.fillStyle = "#f2ebe0";
  ctx.fillRect(0, 24, s, 14);
  ctx.fillRect(0, 218, s, 14);
  ctx.fillStyle = "#1f5938";
  ctx.fillRect(0, 44, s, 10);
  ctx.fillRect(0, 202, s, 10);

  // Knit rib stitches
  for (let x = 0; x < s; x += 8) {
    ctx.fillStyle = "rgba(0,0,0,0.08)";
    ctx.fillRect(x, 0, 2, s);
    bctx.fillStyle = "#b8b8b8";
    bctx.fillRect(x + 2, 0, 4, s);
    bctx.fillStyle = "#4c4c4c";
    bctx.fillRect(x, 0, 2, s);
  }
  for (let y = 0; y < s; y += 6) {
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(0, y, s, 2);
  }

  const map = new THREE.CanvasTexture(colC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 1);
  return { map, bumpMap };
}

function makeContactAODisc(THREE, rx, ry, opacity = 0.34) {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(24, 30, 38, 0.85)");
  grad.addColorStop(0.55, "rgba(24, 30, 38, 0.42)");
  grad.addColorStop(0.86, "rgba(24, 30, 38, 0.10)");
  grad.addColorStop(1.0, "rgba(24, 30, 38, 0.0)");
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
// 2. Sculpted Organic Ear, Body & Scarf Geometry Helpers (Local Y-Up, +Z Front)
// ---------------------------------------------------------------------------

/**
 * Smooth sculpted rounded plush cat ear (twin-peak cat-ear hood)
 * Built via ExtrudeGeometry with lush multi-segment bevel so silhouette reads bold & soft from all angles.
 */
function makeCatEarGeometry(THREE, width = 0.112, height = 0.128, depth = 0.034) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.bezierCurveTo(-hw * 1.05, height * 0.45, -hw * 0.44, height * 0.96, 0, height);
  shape.bezierCurveTo(hw * 0.44, height * 0.96, hw * 1.05, height * 0.45, hw, 0);
  shape.quadraticCurveTo(0, -0.016, -hw, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.62,
    bevelSize: 0.018,
    bevelSegments: 5,
    curveSegments: 22,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted tall pointed upright kangaroo ear (outer yellow shell & recessed white inner ear)
 */
function makeKangarooEarGeometry(THREE, width = 0.074, height = 0.168, depth = 0.022) {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw * 0.72, 0);
  shape.bezierCurveTo(-hw * 1.18, height * 0.36, -hw * 0.88, height * 0.82, 0, height);
  shape.bezierCurveTo(hw * 0.88, height * 0.82, hw * 1.18, height * 0.36, hw * 0.72, 0);
  shape.quadraticCurveTo(0, -0.012, -hw * 0.72, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.58,
    bevelSize: 0.013,
    bevelSegments: 4,
    curveSegments: 22,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth pear-bell plush seated body using LatheGeometry (y = 0 bottom -> y = top).
 */
function makePlushBodyLathe(THREE, profilePts, segs = 32) {
  const vecs = profilePts.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y));
  const geo = new THREE.LatheGeometry(vecs, segs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Soft quilted plush cushion sitting on the Nordic lounge rug at MuJoCo z = 0..0.028.
 */
function buildQuiltedCushion(THREE, matCushion, matPiping, trackGeo, trackMat, trackTex) {
  const cg = new THREE.Group();

  const ao = makeContactAODisc(THREE, 0.24, 0.24, 0.32);
  trackGeo(ao.mesh.geometry);
  trackMat(ao.mesh.material);
  trackTex(ao.tex);
  ao.mesh.position.set(0, 0, 0.0024);
  cg.add(ao.mesh);

  // Soft pillowy quilted round cushion (in native MuJoCo Z-up!)
  const cushGeo = trackGeo(new THREE.CylinderGeometry(0.195, 0.210, 0.026, 36));
  cushGeo.rotateX(Math.PI / 2);
  const cush = new THREE.Mesh(cushGeo, matCushion);
  cush.position.set(0, 0, 0.014);
  cush.castShadow = true;
  cush.receiveShadow = true;
  cg.add(cush);

  // Soft rounded top pillow dome
  const domeGeo = trackGeo(new THREE.SphereGeometry(0.198, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.45));
  domeGeo.rotateX(Math.PI / 2);
  domeGeo.scale(1.0, 1.0, 0.14);
  const dome = new THREE.Mesh(domeGeo, matCushion);
  dome.position.set(0, 0, 0.022);
  dome.receiveShadow = true;
  cg.add(dome);

  // Festive crimson satin piping cord ringing the cushion seam
  const pipeGeo = trackGeo(new THREE.TorusGeometry(0.198, 0.0046, 10, 42));
  const pipe = new THREE.Mesh(pipeGeo, matPiping);
  pipe.position.set(0, 0, 0.024);
  cg.add(pipe);

  return cg;
}

/**
 * Cozy knit Christmas scarf wrapped around a plushie's neck (local Y-up, +Z front),
 * with the draped scarf tail curving cleanly OVER the plump white chest!
 */
function buildFestiveScarf(THREE, neckY, radiusX, radiusZ, matScarf, matFringe, trackGeo, tailSide = -1) {
  const sg = new THREE.Group();
  sg.position.set(0, neckY, 0);

  // Cozy chunky knit wrap ring
  const ringGeo = trackGeo(new THREE.TorusGeometry(radiusX, 0.022, 14, 34));
  ringGeo.rotateX(Math.PI / 2);
  ringGeo.scale(1.0, 0.88, radiusZ / radiusX);
  const ring = new THREE.Mesh(ringGeo, matScarf);
  ring.castShadow = true;
  ring.receiveShadow = true;
  sg.add(ring);

  // Plush knit knot tucked neatly at front-side outside the collar
  const knotX = tailSide * 0.044;
  const knotZ = radiusZ + 0.022;
  const knotGeo = trackGeo(new THREE.SphereGeometry(0.024, 14, 10));
  knotGeo.scale(1.18, 0.88, 0.86);
  const knot = new THREE.Mesh(knotGeo, matScarf);
  knot.position.set(knotX, -0.006, knotZ);
  knot.castShadow = true;
  sg.add(knot);

  // Two cozy knit scarf tails draping cleanly OVER the convex white belly (zero clipping!)
  const buildTail = (dxEnd, dyEnd, zMid, zEnd, w, thick) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(knotX, -0.010, knotZ + 0.004),
      new THREE.Vector3(knotX + dxEnd * 0.45, dyEnd * 0.45, zMid),
      new THREE.Vector3(knotX + dxEnd, dyEnd, zEnd),
    ]);
    const pts = curve.getPoints(10);
    const tailGeo = trackGeo(new THREE.TubeGeometry(curve, 14, w * 0.5, 10, false));
    // Flatten only locally around each vertex normal-Z via clean Ribbon box segments? Keep smooth oval tube!
    const tail = new THREE.Mesh(tailGeo, matScarf);
    tail.castShadow = true;
    sg.add(tail);
    // Ivory fringe tassels dangling from the tail tip
    const endPt = pts[pts.length - 1];
    const frGeo = trackGeo(new THREE.CylinderGeometry(0.0026, 0.0020, 0.018, 6));
    for (let i = -1; i <= 1; i++) {
      const fr = new THREE.Mesh(frGeo, matFringe);
      fr.position.set(endPt.x + i * 0.0075, endPt.y - 0.014, endPt.z + 0.002);
      sg.add(fr);
    }
    return thick;
  };
  buildTail(tailSide * 0.020, -0.088, radiusZ + 0.056, radiusZ + 0.058, 0.024, 0.010);
  buildTail(tailSide * 0.046, -0.064, radiusZ + 0.048, radiusZ + 0.046, 0.020, 0.009);

  return sg;
}

// ---------------------------------------------------------------------------
// 3. Main Export: createPetPlushies(THREE, pbr = null)
// ---------------------------------------------------------------------------

export function createPetPlushies(THREE, _pbr = null) {
  const group = new THREE.Group();
  group.name = "holiday_pet_plushies_root";

  const texturesToDispose = [];
  const geometriesToDispose = [];
  const materialsToDispose = [];

  const trackGeo = (g) => { geometriesToDispose.push(g); return g; };
  const trackMat = (m) => { materialsToDispose.push(m); return m; };
  const trackTex = (t) => { if (t) texturesToDispose.push(t); return t; };

  // --- Shared Procedural Micro-Plush & Holiday Fabric Textures ---
  const greenTex = makeMicroPlushTextures(THREE, "#29E154", "#66f286", "#16b63c", 202601);
  const yellowTex = makeMicroPlushTextures(THREE, "#FFC300", "#ffe066", "#d99d00", 202602);
  const whiteTex = makeMicroPlushTextures(THREE, "#FFFFFF", "#ffffff", "#eceff3", 202603);
  const cushTex = makeQuiltedCushionTextures(THREE);
  const scarfTex = makeKnitScarfTextures(THREE);
  [greenTex, yellowTex, whiteTex, cushTex, scarfTex].forEach((t) => {
    trackTex(t.map);
    trackTex(t.bumpMap);
  });

  // --- Tactile Jellycat-Grade Plush Materials ---
  const matCatGreen = trackMat(new THREE.MeshPhysicalMaterial({
    map: greenTex.map,
    bumpMap: greenTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.90,
    metalness: 0.0,
    sheen: 0.82,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color("#a8ffbc"),
  }));

  const matKangarooYellow = trackMat(new THREE.MeshPhysicalMaterial({
    map: yellowTex.map,
    bumpMap: yellowTex.bumpMap,
    bumpScale: 0.008,
    roughness: 0.90,
    metalness: 0.0,
    sheen: 0.82,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color("#fff0a8"),
  }));

  const matPlushWhite = trackMat(new THREE.MeshPhysicalMaterial({
    map: whiteTex.map,
    bumpMap: whiteTex.bumpMap,
    bumpScale: 0.006,
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.78,
    sheenRoughness: 0.70,
    sheenColor: new THREE.Color("#ffffff"),
  }));

  const matMintEar = trackMat(new THREE.MeshPhysicalMaterial({
    color: "#c8f8d4",
    bumpMap: whiteTex.bumpMap,
    bumpScale: 0.006,
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.65,
  }));

  // Glossy Dark Mirage #111925 safety-eye & facial detail material
  const matDarkEye = trackMat(new THREE.MeshPhysicalMaterial({
    color: "#111925",
    roughness: 0.12,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  }));

  const matDarkStitch = trackMat(new THREE.MeshStandardMaterial({
    color: "#111925",
    roughness: 0.68,
    metalness: 0.0,
  }));

  const matSclera = trackMat(new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  }));

  const matCatchlight = trackMat(new THREE.MeshBasicMaterial({ color: "#ffffff" }));

  const matBlush = trackMat(new THREE.MeshStandardMaterial({
    color: "#ff9ca8",
    roughness: 0.92,
    metalness: 0.0,
  }));

  const matPawPink = trackMat(new THREE.MeshStandardMaterial({
    color: "#f4b4be",
    roughness: 0.90,
    metalness: 0.0,
  }));

  const matCushion = trackMat(new THREE.MeshStandardMaterial({
    map: cushTex.map,
    bumpMap: cushTex.bumpMap,
    bumpScale: 0.010,
    roughness: 0.92,
    metalness: 0.0,
  }));

  const matScarf = trackMat(new THREE.MeshPhysicalMaterial({
    map: scarfTex.map,
    bumpMap: scarfTex.bumpMap,
    bumpScale: 0.014,
    roughness: 0.94,
    metalness: 0.0,
    sheen: 0.45,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color("#f0b8be"),
  }));

  const matPiping = trackMat(new THREE.MeshStandardMaterial({
    color: "#9e1925",
    roughness: 0.46,
    metalness: 0.08,
  }));

  const matFringe = trackMat(new THREE.MeshStandardMaterial({
    color: "#f4efe4",
    roughness: 0.95,
    metalness: 0.0,
  }));

  const matGiftRed = trackMat(new THREE.MeshStandardMaterial({
    color: "#b41826",
    roughness: 0.44,
    metalness: 0.10,
  }));

  const matGoldRibbon = trackMat(new THREE.MeshStandardMaterial({
    color: "#eac154",
    roughness: 0.24,
    metalness: 0.78,
  }));

  const matPouchStitch = trackMat(new THREE.MeshStandardMaterial({
    color: "#d4b886",
    roughness: 0.82,
    metalness: 0.0,
  }));

  // =========================================================================
  // PET 1: GREEN CAT PLUSH at [-3.82, -1.48, 0.0], yaw = +12 deg
  //   Green #29E154 twin-peak cat-ear hood +
  //   Pure White #FFFFFF rounded face cutout + tall inward-tilted pill eyes #111925!
  // =========================================================================
  const lcRoot = new THREE.Group();
  lcRoot.name = "cat_plush";
  lcRoot.position.set(-3.82, -1.48, 0.0);
  lcRoot.rotation.z = (12 * Math.PI) / 180; // angled +12 deg toward center-front!
  group.add(lcRoot);

  lcRoot.add(buildQuiltedCushion(THREE, matCushion, matPiping, trackGeo, trackMat, trackTex));

  // Inner Y-up (+Z toward camera) plush container sitting cleanly atop the 2.8 cm quilted cushion (~0.50 m tall!)
  const lcRig = new THREE.Group();
  lcRig.position.set(0, 0, 0.026);
  lcRig.rotation.x = Math.PI / 2;
  lcRig.scale.setScalar(0.90);
  lcRoot.add(lcRig);

  // 1A. Chubby Pear-Shaped Sitting Green Plush Torso (y = 0..0.225)
  const lcBodyGeo = trackGeo(makePlushBodyLathe(THREE, [
    [0.01, 0.0], [0.105, 0.008], [0.138, 0.042], [0.146, 0.092],
    [0.136, 0.148], [0.116, 0.195], [0.088, 0.224], [0.01, 0.232],
  ], 34));
  lcBodyGeo.scale(1.04, 1.0, 0.94);
  const lcBody = new THREE.Mesh(lcBodyGeo, matCatGreen);
  lcBody.castShadow = true;
  lcBody.receiveShadow = true;
  lcRig.add(lcBody);

  // Pure white #FFFFFF plush oval belly patch
  const lcBellyGeo = trackGeo(new THREE.SphereGeometry(0.102, 24, 18));
  lcBellyGeo.scale(0.96, 0.92, 0.42);
  const lcBelly = new THREE.Mesh(lcBellyGeo, matPlushWhite);
  lcBelly.position.set(0, 0.102, 0.100);
  lcBelly.receiveShadow = true;
  lcRig.add(lcBelly);

  // 1B. Twin-Peak Cat-Ear Hood & Broad Cute Head (y = 0.21..0.48 -> total z ≈ 0.508 m!)
  const lcHeadGrp = new THREE.Group();
  lcHeadGrp.position.set(0, 0.302, 0.006);
  lcHeadGrp.rotation.z = -0.05; // gentle friendly plushie tilt toward Kangaroo!
  lcRig.add(lcHeadGrp);

  const lcHeadGeo = trackGeo(new THREE.SphereGeometry(0.142, 34, 26));
  lcHeadGeo.scale(1.08, 0.90, 0.94);
  const lcHead = new THREE.Mesh(lcHeadGeo, matCatGreen);
  lcHead.castShadow = true;
  lcHead.receiveShadow = true;
  lcHeadGrp.add(lcHead);

  // Bold twin pointed Malachite Green cat ears sweeping seamlessly off the rounded hood!
  const lcEarGeo = trackGeo(makeCatEarGeometry(THREE, 0.118, 0.132, 0.036));
  const lcInnerEarGeo = trackGeo(makeCatEarGeometry(THREE, 0.062, 0.072, 0.012));
  for (const sx of [-1, 1]) {
    const earGrp = new THREE.Group();
    earGrp.position.set(sx * 0.088, 0.058, -0.006);
    earGrp.rotation.set(0.05, -sx * 0.10, -sx * 0.26);
    const ear = new THREE.Mesh(lcEarGeo, matCatGreen);
    ear.castShadow = true;
    ear.receiveShadow = true;
    earGrp.add(ear);

    // Subtle soft mint-white inner ear recess
    const innerEar = new THREE.Mesh(lcInnerEarGeo, matMintEar);
    innerEar.position.set(0, 0.020, 0.025);
    earGrp.add(innerEar);
    lcHeadGrp.add(earGrp);
  }

  // Pure White #FFFFFF Rounded Oval Inner Face Cutout
  const lcFaceGeo = trackGeo(new THREE.SphereGeometry(0.115, 32, 24));
  lcFaceGeo.scale(1.06, 0.78, 0.44);
  const lcFace = new THREE.Mesh(lcFaceGeo, matPlushWhite);
  lcFace.position.set(0, -0.012, 0.094);
  lcFace.receiveShadow = true;
  lcHeadGrp.add(lcFace);

  // Tall Slightly Inward-Tilted Vertical Pill Eyes (#111925)
  const lcEyeGeo = trackGeo(new THREE.CapsuleGeometry(0.0155, 0.030, 10, 18));
  lcEyeGeo.scale(1.0, 1.0, 0.56);
  const lcCatchGeo = trackGeo(new THREE.SphereGeometry(0.0040, 10, 8));
  const lcCatchSmGeo = trackGeo(new THREE.SphereGeometry(0.0020, 8, 6));
  for (const sx of [-1, 1]) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(sx * 0.044, 0.002, 0.140);
    // Subtle inward tilt at top + conforms softly to curved white face
    eyeGrp.rotation.set(-0.04, sx * 0.16, sx * 0.11);
    const eye = new THREE.Mesh(lcEyeGeo, matDarkEye);
    eyeGrp.add(eye);
    const c1 = new THREE.Mesh(lcCatchGeo, matCatchlight);
    c1.position.set(-0.0045, 0.013, 0.0092);
    eyeGrp.add(c1);
    const c2 = new THREE.Mesh(lcCatchSmGeo, matCatchlight);
    c2.position.set(0.0045, -0.010, 0.0086);
    eyeGrp.add(c2);
    lcHeadGrp.add(eyeGrp);
  }

  // Cute tiny stitched cat nose, delicate 'w' smile & rosy cheek blushes
  const lcNoseGeo = trackGeo(new THREE.ConeGeometry(0.0095, 0.010, 3));
  lcNoseGeo.rotateZ(Math.PI); // inverted triangle cat nose
  lcNoseGeo.scale(1.25, 0.85, 0.65);
  const lcNose = new THREE.Mesh(lcNoseGeo, matDarkStitch);
  lcNose.position.set(0, -0.025, 0.145);
  lcHeadGrp.add(lcNose);

  const lcSmileArcGeo = trackGeo(new THREE.TorusGeometry(0.0125, 0.0026, 8, 16, Math.PI * 0.92));
  for (const sx of [-1, 1]) {
    const arc = new THREE.Mesh(lcSmileArcGeo, matDarkStitch);
    arc.position.set(sx * 0.012, -0.036, 0.142);
    arc.rotation.z = Math.PI * 1.04;
    lcHeadGrp.add(arc);

    // Soft rosy coral cheek blush ovals seated cleanly on the front surface of the white face!
    const blushGeo = trackGeo(new THREE.SphereGeometry(0.0155, 14, 10));
    blushGeo.scale(1.30, 0.72, 0.30);
    const blush = new THREE.Mesh(blushGeo, matBlush);
    blush.position.set(sx * 0.068, -0.032, 0.136);
    blush.rotation.y = sx * 0.34;
    lcHeadGrp.add(blush);
  }

  // 1C. Cozy Crimson Knit Scarf + Chubby Plush Green Front Paws, Hind Paws & Curled Cat Tail
  lcRig.add(buildFestiveScarf(THREE, 0.212, 0.098, 0.092, matScarf, matFringe, trackGeo, -1));

  // Chubby green plush front arms resting gently over tummy
  const lcArmGeo = trackGeo(new THREE.CapsuleGeometry(0.033, 0.068, 10, 16));
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(lcArmGeo, matCatGreen);
    arm.position.set(sx * 0.112, 0.132, 0.072);
    arm.rotation.set(0.72, sx * 0.22, sx * 0.48);
    arm.castShadow = true;
    arm.receiveShadow = true;
    lcRig.add(arm);
  }

  // Cute stubby seated green hind paws with soft pink toe beans!
  const lcFootGeo = trackGeo(new THREE.SphereGeometry(0.044, 16, 12));
  lcFootGeo.scale(0.95, 0.78, 1.28);
  const lcPadGeo = trackGeo(new THREE.SphereGeometry(0.022, 12, 10));
  lcPadGeo.scale(1.0, 0.85, 0.28);
  const lcBeanGeo = trackGeo(new THREE.SphereGeometry(0.0085, 8, 6));
  lcBeanGeo.scale(1.0, 1.0, 0.40);
  for (const sx of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(sx * 0.088, 0.034, 0.106);
    fg.rotation.y = sx * 0.28;
    const foot = new THREE.Mesh(lcFootGeo, matCatGreen);
    foot.castShadow = true;
    foot.receiveShadow = true;
    fg.add(foot);
    const pad = new THREE.Mesh(lcPadGeo, matPawPink);
    pad.position.set(0, -0.004, 0.052);
    fg.add(pad);
    for (const bx of [-0.015, 0, 0.015]) {
      const bean = new THREE.Mesh(lcBeanGeo, matPawPink);
      bean.position.set(bx, 0.014 + (bx === 0 ? 0.004 : 0), 0.052);
      fg.add(bean);
    }
    lcRig.add(fg);
  }

  // Curled plush green cat tail wrapping softly around left-rear hip on the cushion
  const lcTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.048, -0.118),
    new THREE.Vector3(-0.095, 0.038, -0.132),
    new THREE.Vector3(-0.165, 0.032, -0.055),
    new THREE.Vector3(-0.158, 0.042, 0.032),
  ]);
  const lcTailGeo = trackGeo(new THREE.TubeGeometry(lcTailCurve, 24, 0.025, 14, false));
  const lcTail = new THREE.Mesh(lcTailGeo, matCatGreen);
  lcTail.castShadow = true;
  lcRig.add(lcTail);
  const lcTailTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.025, 12, 10)), matCatGreen);
  lcTailTip.position.set(-0.158, 0.042, 0.032);
  lcRig.add(lcTailTip);

  // =========================================================================
  // PET 2: YELLOW KANGAROO PLUSH at [-3.22, -1.48, 0.0], yaw = -12 deg
  //   Yellow #FFC300 + tall upright pointed kangaroo ears
  //   (white inner ear) + white lower muzzle & stitched pouch with mini Christmas gift!
  // =========================================================================
  const mkRoot = new THREE.Group();
  mkRoot.name = "kangaroo_plush";
  mkRoot.position.set(-3.22, -1.48, 0.0);
  mkRoot.rotation.z = (-12 * Math.PI) / 180; // angled -12 deg toward center-front!
  group.add(mkRoot);

  mkRoot.add(buildQuiltedCushion(THREE, matCushion, matPiping, trackGeo, trackMat, trackTex));

  const mkRig = new THREE.Group();
  mkRig.position.set(0, 0, 0.026);
  mkRig.rotation.x = Math.PI / 2;
  mkRig.scale.setScalar(0.88);
  mkRoot.add(mkRig);

  // 2A. Plump Seated Yellow Kangaroo Body (y = 0..0.228)
  const mkBodyGeo = trackGeo(makePlushBodyLathe(THREE, [
    [0.01, 0.0], [0.104, 0.008], [0.136, 0.045], [0.142, 0.092],
    [0.130, 0.148], [0.108, 0.196], [0.084, 0.224], [0.01, 0.232],
  ], 34));
  mkBodyGeo.scale(1.02, 1.0, 0.96);
  const mkBody = new THREE.Mesh(mkBodyGeo, matKangarooYellow);
  mkBody.castShadow = true;
  mkBody.receiveShadow = true;
  mkRig.add(mkBody);

  // Pure White #FFFFFF oval tummy behind the stitched kangaroo pouch
  const mkBellyGeo = trackGeo(new THREE.SphereGeometry(0.100, 24, 18));
  mkBellyGeo.scale(0.95, 0.94, 0.42);
  const mkBelly = new THREE.Mesh(mkBellyGeo, matPlushWhite);
  mkBelly.position.set(0, 0.105, 0.098);
  mkBelly.receiveShadow = true;
  mkRig.add(mkBelly);

  // Sculpted Stitched White Plush Front Kangaroo Pouch Pocket!
  const pouchGrp = new THREE.Group();
  pouchGrp.position.set(0, 0.070, 0.124);
  const pouchGeo = trackGeo(new THREE.SphereGeometry(0.084, 24, 16, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55));
  pouchGeo.scale(1.06, 0.96, 0.58);
  const pouchMesh = new THREE.Mesh(pouchGeo, matPlushWhite);
  pouchMesh.castShadow = true;
  pouchMesh.receiveShadow = true;
  pouchGrp.add(pouchMesh);

  // Subtle rounded white fabric pouch rim piping along top lip
  const pouchLipGeo = trackGeo(new THREE.TorusGeometry(0.080, 0.0055, 10, 26, Math.PI));
  pouchLipGeo.rotateX(Math.PI / 2);
  pouchLipGeo.scale(1.06, 1.0, 0.58);
  const pouchLip = new THREE.Mesh(pouchLipGeo, matPlushWhite);
  pouchLip.position.set(0, 0.006, 0.002);
  pouchGrp.add(pouchLip);

  // Neat decorative dashed stitch beads along the front rim of the kangaroo pouch!
  const stGeo = trackGeo(new THREE.BoxGeometry(0.010, 0.0038, 0.004));
  for (let i = -5; i <= 5; i++) {
    const u = i / 5;
    const ang = u * 1.15;
    const st = new THREE.Mesh(stGeo, matPouchStitch);
    st.position.set(Math.sin(ang) * 0.082, 0.002 - Math.abs(u) * 0.008, Math.cos(ang) * 0.048 + 0.004);
    st.rotation.y = ang;
    pouchGrp.add(st);
  }

  // Adorable Mini Wrapped Christmas Gift Box Peeking Out of the Kangaroo's Pouch!
  const miniGift = new THREE.Group();
  miniGift.position.set(0.003, 0.026, 0.010);
  miniGift.rotation.set(0.12, 0.20, -0.10);
  const mgBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.056, 0.050)), matGiftRed);
  mgBox.castShadow = true;
  miniGift.add(mgBox);
  const mgRibX = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.059, 0.059, 0.011)), matGoldRibbon);
  const mgRibZ = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.011, 0.059, 0.053)), matGoldRibbon);
  miniGift.add(mgRibX, mgRibZ);
  // Miniature golden satin bow on top of the peeking gift
  const mgKnot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.007, 8, 6)), matGoldRibbon);
  mgKnot.position.set(0, 0.031, 0);
  miniGift.add(mgKnot);
  for (const sx of [-1, 1]) {
    const mgLoop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.011, 0.0036, 8, 14)), matGoldRibbon);
    mgLoop.position.set(sx * 0.010, 0.036, 0);
    mgLoop.rotation.z = sx * 0.35;
    miniGift.add(mgLoop);
  }
  pouchGrp.add(miniGift);
  mkRig.add(pouchGrp);

  // 2B. Rounded Yellow Kangaroo Head + Tall Pointed Upright Ears
  const mkHeadGrp = new THREE.Group();
  mkHeadGrp.position.set(0, 0.296, 0.008);
  mkHeadGrp.rotation.z = 0.05; // gentle friendly tilt toward Cat!
  mkRig.add(mkHeadGrp);

  const mkHeadGeo = trackGeo(new THREE.SphereGeometry(0.130, 34, 26));
  mkHeadGeo.scale(1.04, 0.92, 0.96);
  const mkHead = new THREE.Mesh(mkHeadGeo, matKangarooYellow);
  mkHead.castShadow = true;
  mkHead.receiveShadow = true;
  mkHeadGrp.add(mkHead);

  // Tall Pointed Upright Kangaroo Ears (yellow outer + crisp pure-white inner ear!)
  const mkEarGeo = trackGeo(makeKangarooEarGeometry(THREE, 0.076, 0.168, 0.022));
  const mkEarInnerGeo = trackGeo(makeKangarooEarGeometry(THREE, 0.042, 0.114, 0.010));
  for (const sx of [-1, 1]) {
    const earGrp = new THREE.Group();
    earGrp.position.set(sx * 0.064, 0.072, -0.004);
    // Iconic outward flare at top (~14 deg) + slight friendly forward cup
    earGrp.rotation.set(0.08, -sx * 0.12, -sx * 0.24);
    const earOuter = new THREE.Mesh(mkEarGeo, matKangarooYellow);
    earOuter.castShadow = true;
    earOuter.receiveShadow = true;
    earGrp.add(earOuter);

    const earInner = new THREE.Mesh(mkEarInnerGeo, matPlushWhite);
    earInner.position.set(0, 0.022, 0.016);
    earGrp.add(earInner);
    mkHeadGrp.add(earGrp);
  }

  // Signature Pure White #FFFFFF Lower Muzzle Oval (classic two-tone kangaroo face)
  const mkMuzzleGeo = trackGeo(new THREE.SphereGeometry(0.092, 28, 22));
  mkMuzzleGeo.scale(1.06, 0.64, 0.52);
  const mkMuzzle = new THREE.Mesh(mkMuzzleGeo, matPlushWhite);
  mkMuzzle.position.set(0, -0.036, 0.096);
  mkMuzzle.receiveShadow = true;
  mkHeadGrp.add(mkMuzzle);

  // Cheerful Kangaroo Eyes: Bright Circular White Sclera + Large Glossy #111925 Pupils!
  const mkScleraGeo = trackGeo(new THREE.SphereGeometry(0.0255, 22, 16));
  mkScleraGeo.scale(1.0, 1.04, 0.44);
  const mkPupilGeo = trackGeo(new THREE.SphereGeometry(0.0175, 20, 16));
  mkPupilGeo.scale(1.0, 1.04, 0.48);
  const mkCatch1Geo = trackGeo(new THREE.SphereGeometry(0.0052, 10, 8));
  const mkCatch2Geo = trackGeo(new THREE.SphereGeometry(0.0024, 8, 6));
  for (const sx of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(sx * 0.044, 0.018, 0.114);
    eg.rotation.y = sx * 0.22;
    const sclera = new THREE.Mesh(mkScleraGeo, matSclera);
    eg.add(sclera);
    const pupil = new THREE.Mesh(mkPupilGeo, matDarkEye);
    pupil.position.set(-sx * 0.002, 0.000, 0.0052);
    eg.add(pupil);
    const c1 = new THREE.Mesh(mkCatch1Geo, matCatchlight);
    c1.position.set(-sx * 0.006, 0.0065, 0.0132);
    eg.add(c1);
    const c2 = new THREE.Mesh(mkCatch2Geo, matCatchlight);
    c2.position.set(sx * 0.005, -0.0058, 0.0124);
    eg.add(c2);
    mkHeadGrp.add(eg);
  }

  // Minimal Cute Dark Rounded Button-Triangle Nose (#111925) + Friendly Half-Circle Smile + Rosy Cheeks!
  const mkNoseShape = new THREE.Shape();
  mkNoseShape.moveTo(-0.012, 0.006);
  mkNoseShape.quadraticCurveTo(0, 0.010, 0.012, 0.006);
  mkNoseShape.quadraticCurveTo(0.014, -0.001, 0, -0.009);
  mkNoseShape.quadraticCurveTo(-0.014, -0.001, -0.012, 0.006);
  const mkNoseGeo = trackGeo(new THREE.ExtrudeGeometry(mkNoseShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 3,
    curveSegments: 14,
  }));
  mkNoseGeo.translate(0, 0, -0.003);
  const mkNose = new THREE.Mesh(mkNoseGeo, matDarkEye);
  mkNose.position.set(0, -0.017, 0.146);
  mkHeadGrp.add(mkNose);

  // Vertical philtrum stitch + warm half-circle embroidered smile
  const mkPhil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0022, 0.0022, 0.016, 8)), matDarkStitch);
  mkPhil.position.set(0, -0.032, 0.143);
  mkHeadGrp.add(mkPhil);

  const mkSmile = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.022, 0.0030, 8, 22, Math.PI * 0.86)),
    matDarkStitch
  );
  mkSmile.position.set(0, -0.034, 0.141);
  mkSmile.rotation.z = Math.PI * 1.07;
  mkHeadGrp.add(mkSmile);

  for (const sx of [-1, 1]) {
    const blushGeo = trackGeo(new THREE.SphereGeometry(0.016, 14, 10));
    blushGeo.scale(1.28, 0.72, 0.28);
    const blush = new THREE.Mesh(blushGeo, matBlush);
    blush.position.set(sx * 0.072, -0.026, 0.120);
    blush.rotation.y = sx * 0.36;
    mkHeadGrp.add(blush);
  }

  // 2C. Cozy Red Holiday Scarf + Short Yellow Kangaroo Arms, Big Seated Hind Feet & Sturdy Tail!
  mkRig.add(buildFestiveScarf(THREE, 0.212, 0.094, 0.090, matScarf, matFringe, trackGeo, +1));

  // Short rounded yellow plush kangaroo arms tucked adorably beside the pouch
  const mkArmGeo = trackGeo(new THREE.CapsuleGeometry(0.029, 0.056, 10, 16));
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(mkArmGeo, matKangarooYellow);
    arm.position.set(sx * 0.106, 0.140, 0.074);
    arm.rotation.set(0.84, sx * 0.28, sx * 0.42);
    arm.castShadow = true;
    arm.receiveShadow = true;
    mkRig.add(arm);
  }

  // Signature Big Plush Seated Kangaroo Hind Feet resting forward on the cream cushion!
  const mkFootGeo = trackGeo(new THREE.SphereGeometry(0.046, 18, 14));
  mkFootGeo.scale(0.88, 0.66, 1.65);
  const mkSoleGeo = trackGeo(new THREE.SphereGeometry(0.034, 14, 10));
  mkSoleGeo.scale(0.82, 0.58, 0.24);
  for (const sx of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.set(sx * 0.084, 0.028, 0.118);
    fg.rotation.y = sx * 0.22;
    const foot = new THREE.Mesh(mkFootGeo, matKangarooYellow);
    foot.castShadow = true;
    foot.receiveShadow = true;
    fg.add(foot);
    const sole = new THREE.Mesh(mkSoleGeo, matPlushWhite);
    sole.position.set(0, -0.002, 0.070);
    fg.add(sole);
    mkRig.add(fg);
  }

  // Sturdy tapered yellow plush kangaroo tail curving gracefully out behind right hip
  const mkTailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.050, -0.112),
    new THREE.Vector3(0.082, 0.038, -0.145),
    new THREE.Vector3(0.162, 0.030, -0.095),
    new THREE.Vector3(0.178, 0.034, -0.022),
  ]);
  const mkTailGeo = trackGeo(new THREE.TubeGeometry(mkTailCurve, 24, 0.032, 14, false));
  const mkTail = new THREE.Mesh(mkTailGeo, matKangarooYellow);
  mkTail.castShadow = true;
  mkRig.add(mkTail);
  const mkTailTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.031, 12, 10)), matKangarooYellow);
  mkTailTip.position.set(0.178, 0.034, -0.022);
  mkRig.add(mkTailTip);

  // 100% stationary plush toys: intentional empty no-op on every frame!
  function update() {}

  function dispose() {
    for (const g of geometriesToDispose) g.dispose();
    for (const m of materialsToDispose) m.dispose();
    for (const t of texturesToDispose) t.dispose();
    geometriesToDispose.length = 0;
    materialsToDispose.length = 0;
    texturesToDispose.length = 0;
  }

  return { group, update, dispose };
}
