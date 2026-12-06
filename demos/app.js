import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";
import { ROBOT_META, DEMO_DISPATCH } from "./dialogue.js";
import { createChristmasCinema } from "./christmas_cinema.js";
import { createPianoAudioEngine } from "./piano_audio.js";

function hexAlpha(hex, alpha) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return `rgba(0, 113, 227, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function cleanUiText(s) {
  if (typeof s !== "string") return s;
  return s
    .replace(/Sparse2Body/g, "SparseToBody")
    .replace(/sparse2body-planner/gi, "SparseToBody Planner")
    .replace(/sparse2body/gi, "SparseToBody")
    .replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2")
    .replace(/\b(G1|RP1|A3U|H2)\s*[·•]\s*/g, "$1 ")
    .replace(/([\u4e00-\u9fff])\s*(?:——+|[—–])\s*/g, "$1，")
    .replace(/\s*(?:——+|[—–])\s*([\u4e00-\u9fff])/g, "，$1")
    .replace(/\s*[·•]\s*/g, ", ")
    .replace(/\s*(?:——+|[—–])\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .replace(/:\s*,/g, ":")
    .replace(/，\s*，/g, "，")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function highlightDslLine(rawCode) {
  const esc = escapeHtml(rawCode);
  const rx = /("(?:[^"\\]|\\.)*")|\b(await|True|False)\b|\b(g1_work|rp1_work|a3u_work|h2_work|g1_party|rp1_party|a3u_party|h2_party|g1_entertain|rp1_entertain|a3u_entertain|h2_entertain|g1|rp1|a3u|h2|team)\b|\b(walk_6d|pose_6d|kneel_6d|se3_spline|arc_pull_6d|navigate_se2|hand_synergy|sync_barrier|stand_settle|parallel_team|parallel|exec_phase|motion_clip)\b|\b([a-z_][a-z0-9_]*)(=)|([+-]?\d+(?:\.\d+)?)/g;
  return esc.replace(rx, (m, str, kw, rob, fn, argName, argEq, num) => {
    if (str) return `<span class="tok-str">${str}</span>`;
    if (kw) return `<span class="tok-kw">${kw}</span>`;
    if (rob) return `<span class="tok-r-${rob}">${rob}</span>`;
    if (fn) return `<span class="tok-fn">${fn}</span>`;
    if (argName) return `<span class="tok-arg">${argName}</span>${argEq}`;
    if (num) return `<span class="tok-num">${num}</span>`;
    return m;
  });
}

const PAUSE_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor">' +
  '<rect x="3" y="2" width="3.5" height="12" rx="1.1"/><rect x="9.5" y="2" width="3.5" height="12" rx="1.1"/></svg>';
const PLAY_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor">' +
  '<path d="M4.2 2.3 13 8l-8.8 5.7Z"/></svg>';

function makeContactShadowTexture() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(0,0,0,1.0)");
  g.addColorStop(0.45, "rgba(0,0,0,0.40)");
  g.addColorStop(1, "rgba(0,0,0,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Create a crisp 6D coordinate-frame triad (sphere + RGB XYZ cylinders) in MuJoCo local frame
function make6DTriad(dotHex, axisLen = 0.11, radius = 0.017, opacity = 1.0) {
  const g = new THREE.Group();
  const isT = opacity < 0.99;
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 14, 10),
    new THREE.MeshStandardMaterial({
      color: dotHex, roughness: 0.28, metalness: 0.0,
      emissive: dotHex, emissiveIntensity: 0.28,
      transparent: isT, opacity, depthWrite: !isT,
    })
  );
  g.add(dot);

  const rAxis = Math.max(0.0022, axisLen * 0.036);
  const makeAxis = (color, dirVec, rotEuler) => {
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(rAxis, rAxis, axisLen, 8),
      new THREE.MeshBasicMaterial({ color, transparent: isT, opacity, depthWrite: !isT })
    );
    cyl.position.copy(dirVec).multiplyScalar(axisLen * 0.5);
    cyl.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]);
    return cyl;
  };
  // Local +X red (fingers), +Y green (palm/left), +Z blue (thumb/up)
  g.add(makeAxis(0xef4444, new THREE.Vector3(1, 0, 0), [0, 0, -Math.PI / 2]));
  g.add(makeAxis(0x22c55e, new THREE.Vector3(0, 1, 0), [0, 0, 0]));
  g.add(makeAxis(0x3b82f6, new THREE.Vector3(0, 0, 1), [Math.PI / 2, 0, 0]));
  return g;
}

// Build 3D planned 6D Cubic Bézier trajectory tubes + sampled 6D orientation markers + lookahead beads
function buildPlannedTrajGroup(refKp, T) {
  const group = new THREE.Group();
  const lookahead = []; // [{ kpIdx, beads: [Mesh, ...] }]
  const activeKps = [0, 2, 3, 4, 5]; // pelvis, lwrist, rwrist, lankle, rankle

  for (const k of activeKps) {
    const rawPts = [];
    const rawFrames = [];
    let totalLen = 0.0;
    let prev = null;
    for (let t = 0; t < T; t++) {
      const o = t * 42 + k * 7;
      const p = new THREE.Vector3(refKp[o], refKp[o + 1], refKp[o + 2]);
      if (!prev || p.distanceTo(prev) > 0.0025) {
        if (prev) totalLen += p.distanceTo(prev);
        rawPts.push(p);
        rawFrames.push(t);
        prev = p;
      }
    }
    // Skip stationary keypoints (e.g. planted feet in Part 2A) so scene stays super clean!
    if (rawPts.length < 3 || totalLen < 0.038) continue;

    const isPelvis = (k === 0);
    const curve = new THREE.CatmullRomCurve3(rawPts, false, "centripetal", 0.5);
    const segs = Math.min(220, Math.max(40, rawPts.length * 2));
    const radius = isPelvis ? 0.0034 : 0.0048;
    const tubeGeo = new THREE.TubeGeometry(curve, segs, radius, 10, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: KP_COLORS[k],
      emissive: KP_COLORS[k],
      emissiveIntensity: 0.30,
      roughness: 0.32,
      metalness: 0.0,
      transparent: true,
      opacity: isPelvis ? 0.30 : 0.54,
      depthWrite: false,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    tubeMesh.renderOrder = 2;
    group.add(tubeMesh);

    // Sample crisp miniature 6D orientation frames along wrist/foot curves
    if (!isPelvis) {
      let lastMarkerPos = null;
      const stride = Math.max(6, Math.floor(T / 14));
      for (let t = 0; t < T; t += stride) {
        const o = t * 42 + k * 7;
        const p = new THREE.Vector3(refKp[o], refKp[o + 1], refKp[o + 2]);
        if (lastMarkerPos && p.distanceTo(lastMarkerPos) < 0.055) continue;
        lastMarkerPos = p;
        const m = make6DTriad(KP_COLORS[k], 0.044, 0.0075, 0.70);
        m.position.copy(p);
        m.quaternion.set(refKp[o + 4], refKp[o + 5], refKp[o + 6], refKp[o + 3]);
        m.renderOrder = 3;
        group.add(m);
      }

      // Dynamic bright lookahead horizon beads leading ahead of current frame (SparseToBody imagination!)
      const nBeads = 9;
      const beads = [];
      for (let b = 0; b < nBeads; b++) {
        const frac = b / (nBeads - 1);
        const rB = 0.0115 * (1.0 - 0.55 * frac);
        const bm = new THREE.Mesh(
          new THREE.SphereGeometry(rB, 12, 10),
          new THREE.MeshBasicMaterial({
            color: KP_COLORS[k],
            transparent: true,
            opacity: 0.92 * (1.0 - 0.72 * frac),
            depthWrite: false,
          })
        );
        bm.renderOrder = 5;
        group.add(bm);
        beads.push(bm);
      }
      lookahead.push({ kpIdx: k, beads });
    }
  }
  return { group, lookahead };
}

const KP_COLORS = [
  0x64748b, // 0 pelvis (slate)
  0x94a3b8, // 1 torso (light slate)
  0x0071e3, // 2 lwrist (blue)
  0xf97316, // 3 rwrist (orange)
  0x16a34a, // 4 lankle (green)
  0x9333ea, // 5 rankle (violet)
];

function lerpQuatWxyz(a, aOff, b, bOff, t, out) {
  let aw = a[aOff], ax = a[aOff + 1], ay = a[aOff + 2], az = a[aOff + 3];
  let bw = b[bOff], bx = b[bOff + 1], by = b[bOff + 2], bz = b[bOff + 3];
  let dot = aw * bw + ax * bx + ay * by + az * bz;
  if (dot < 0) { bw = -bw; bx = -bx; by = -by; bz = -bz; }
  const q1 = new THREE.Quaternion(ax, ay, az, aw);
  const q2 = new THREE.Quaternion(bx, by, bz, bw);
  return out.copy(q1).slerp(q2, t);
}

async function main() {
  const boot = document.getElementById("boot");
  const bootMsg = document.getElementById("bootMsg");
  const bootFill = document.getElementById("bootFill");

  // 1. SparseToBody Apple-Studio Three.js renderer
  const qsInit = new URLSearchParams(window.location.search);
  const maxDpr = qsInit.has("maxDpr") ? Math.max(1, Math.min(6, Number(qsInit.get("maxDpr")) || 2)) : 2;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
  scene.environmentIntensity = 0.8;
  pmrem.dispose();

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.castShadow = true;
  const shadowRes = maxDpr >= 3 ? 4096 : 2048;
  keyLight.shadow.mapSize.set(shadowRes, shadowRes);
  Object.assign(keyLight.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 0.5, far: 24 });
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 10;
  keyLight.shadow.blurSamples = 16;
  keyLight.position.set(1.5, 7.0, 2.5);

  const fillLight = new THREE.DirectionalLight(0xffffff, 0.45);
  fillLight.position.set(-4.0, 2.0, 1.5);
  const rimLight = new THREE.DirectionalLight(0xffffff, 1.0);
  rimLight.position.set(-1.0, 4.0, -5.0);
  scene.add(keyLight, keyLight.target, fillLight, fillLight.target, rimLight, rimLight.target);

  // Exact neutral white 3-point lighting offsets tracking controls.target
  const lightOffsets = [
    [keyLight, new THREE.Vector3(1.5, 7.0, 2.5)],
    [fillLight, new THREE.Vector3(-4.0, 2.0, 1.5)],
    [rimLight, new THREE.Vector3(-1.0, 4.0, -5.0)],
  ];

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.ShadowMaterial({ opacity: 0.14 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const gridMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: {
      center: { value: new THREE.Vector2(0, 0) },
      viewport: { value: new THREE.Vector2(1, 1) },
      fadeInner: { value: 3.2 }, fadeOuter: { value: 9.0 },
    },
    vertexShader: `varying vec2 vXZ; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vXZ=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `
      uniform vec2 center; uniform vec2 viewport; uniform float fadeInner; uniform float fadeOuter;
      varying vec2 vXZ;
      void main(){
        vec2 g = abs(fract(vXZ - 0.5) - 0.5) / fwidth(vXZ);
        float line = 1.0 - clamp(min(g.x, g.y) - 0.3, 0.0, 1.0);
        float fade = 1.0 - smoothstep(fadeInner, fadeOuter, distance(vXZ, center));
        vec2 inset = min(gl_FragCoord.xy, viewport - gl_FragCoord.xy);
        float edge = smoothstep(0.0, 0.14 * viewport.y, min(inset.x, inset.y));
        gl_FragColor = vec4(0.43, 0.43, 0.45, line * fade * fade * edge * 0.22);
      }
    `,
  });
  renderer.getDrawingBufferSize(gridMat.uniforms.viewport.value);
  const gridFloor = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), gridMat);
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.y = 0.0005;
  scene.add(gridFloor);

  const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.05, 160);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 0.35;
  controls.maxDistance = 28.0;
  window.__SPARSETOBODY_CAM__ = { camera, controls };

  // MuJoCo Z-up -> Three.js Y-up exact mapping
  const outerRoot = new THREE.Group();
  outerRoot.rotation.y = -Math.PI / 2;
  const mjRoot = new THREE.Group();
  mjRoot.rotation.x = -Math.PI / 2;
  outerRoot.add(mjRoot);
  scene.add(outerRoot);

  const contentGroup = new THREE.Group();
  mjRoot.add(contentGroup);
  const contactShadowTex = makeContactShadowTexture();
  const shadowGroup = new THREE.Group();
  scene.add(shadowGroup);

  // State
  let currentMeta = null;
  let loadedRobots = [];
  let loadedProps = [];
  const propMeshesByName = new Map();
  let cinemaActive = false;
  let activeCinemaPreset = "wide";
  let playing = true;
  let speed = 1.0;
  let playFrame = 0;
  let showTriads = true;
  let showTraj = true;
  let camMode = "front"; // "front" | "34" | "rear_34" | "rear" | "side"
  let showLabels = true;
  let showChat = true;
  let urlAgentOverride = null;
  let chatLang = "en";
  let chatCollapsed = false;
  let agentFilter = "all";
  let activeScript = [];
  let lastChatRenderSig = "";
  let lastExecBlockIdx = -1;
  const headBubbleMap = new Map();
  let focusTag = "all";
  let camGoalPos = null;
  let camGoalTarget = null;
  let sceneBounds = { minX: -2.0, maxX: 2.0, minZ: -0.6, maxZ: 0.8, cx: 0.0, cz: 0.1, spanX: 4.0, spanZ: 1.4 };
  let currentSharedWorld = false;

  const CATEGORY_DEFS = [
    { id: "core",       label: "Keypoint Control",             lines: ["Keypoint", "Control"] },
    { id: "whole_body", label: "Whole-Body Loco-Manipulation", lines: ["Whole-Body", "Loco-Manipulation"] },
    { id: "dexterous",  label: "Dexterous Manipulation",       lines: ["Dexterous", "Manipulation"] },
    { id: "dual",       label: "Dual Humanoids Interaction",   lines: ["Dual Humanoids", "Interaction"] },
    { id: "team",       label: "Humanoids Team Coordination",  lines: ["Humanoids Team", "Coordination"] },
    { id: "finale",     label: "Long-Horizon Orchestration",   lines: ["Long-Horizon", "Orchestration"] },
  ];

  const DEMO_CATALOG = {
    part1_motion_suite:      { category: "core",       short_label: "6D Motion Suite",   display_title: "Keypoint Control: 30.4s 6D Motion Suite" },
    part2b_pedal_trash:      { category: "whole_body", short_label: "Pedal Trash",       display_title: "Whole-Body Loco-Manipulation: Can Grasp, 6D Turn & Foot-Pedal Bin" },
    part2c_foot_door_kick:   { category: "whole_body", short_label: "Door Kick & Step",  display_title: "Whole-Body Loco-Manipulation: Hands-Full Foot Door Kick & Threshold" },
    part2d_door_pull:        { category: "whole_body", short_label: "Door Pull & Walk",  display_title: "Whole-Body Loco-Manipulation: Arc Door Pull & Walk-Through" },
    part2e_tray_carry_walk:  { category: "whole_body", short_label: "Tray Balance Walk", display_title: "Whole-Body Loco-Manipulation: Tray & Can 3m Balance Walk" },
    part2f_low_to_high_shelf:{ category: "whole_body", short_label: "Kneel-to-Shelf",    display_title: "Whole-Body Loco-Manipulation: Single-Knee Kneel to High Shelf" },
    part2g_garment_rack:     { category: "whole_body", short_label: "Garment Rack Walk", display_title: "Whole-Body Loco-Manipulation: Garment Rack 3m Carry & Place" },
    part2h_step_platform:    { category: "whole_body", short_label: "Stair Podium",      display_title: "Whole-Body Loco-Manipulation: 2-Step Podium Box Climb (0.24 m)" },
    part2r_heavy_crate_push: { category: "whole_body", short_label: "Heavy Crate Push",  display_title: "Whole-Body Loco-Manipulation: Non-Prehensile Heavy Crate Push" },
    part2s_piano_play:       { category: "dexterous",  short_label: "Piano Recital",     display_title: "Dexterous Manipulation: Seated Piano Recital (All I Want for Christmas Is You)" },
    part2t_golf_putting:     { category: "dexterous",  short_label: "Golf Putting",      display_title: "Dexterous Manipulation: 10-Finger Golf Putting" },
    part2u_jenga_tower:      { category: "dexterous",  short_label: "Jenga Tower",       display_title: "Dexterous Manipulation: Single-Finger Jenga Extraction & Stack" },
    part2v_rubiks_cube:      { category: "dexterous",  short_label: "Rubik's Cube",      display_title: "Dexterous Manipulation: Mid-Air 1-Hand Rubik's Cube Fingertip Solve" },
    part2i_dual_handshake:   { category: "dual",       short_label: "Social Greeting",   display_title: "Dual Humanoids Interaction: G1 × A3U Social Greeting Combo" },
    part2m_dual_handover:    { category: "dual",       short_label: "Mid-Air Handover",  display_title: "Dual Humanoids Interaction: RP1 → H2 Mid-Air Box Handover" },
    part2o_stool_assist:     { category: "dual",       short_label: "Step-Stool Assist", display_title: "Dual Humanoids Interaction: A3U → G1 Step-Stool Assist" },
    part2p_table_slide:      { category: "dual",       short_label: "Table-Slide Pass",  display_title: "Dual Humanoids Interaction: RP1 → A3U Table-Slide Pass" },
    part2j_4robot_table:     { category: "team",       short_label: "Giant Table Carry", display_title: "Humanoids Team Coordination: Checkerboard Giant Table Co-Transport" },
    part2k_coop_door_table:  { category: "team",       short_label: "Door-Table Loop",   display_title: "Humanoids Team Coordination: 5-Act Door, Table & Tray Round-Trip" },
    part2l_4robot_beam_scurve:{ category: "team",      short_label: "Beam S-Curve",      display_title: "Humanoids Team Coordination: 3.4m Beam S-Curve Pillar Slalom" },
    part2q_podium_relay_pivot:{ category: "team",      short_label: "Podium Relay 90°",  display_title: "Humanoids Team Coordination: Podium Relay & 90° Carousel Pivot" },
    part3_christmas_party:   { category: "finale",     short_label: "Christmas Party",   display_title: "Long-Horizon Orchestration: 12-Humanoid Christmas House Party" },
  };

  function resolveDemoInfo(demoId, manifestItem = null, fallbackTitle = "") {
    const cat = DEMO_CATALOG[demoId];
    const cleanFallback = cleanUiText((fallbackTitle || demoId || "").replace(/^Part\s+\w+\s*[·\-:]\s*/i, "").trim());
    const category = (manifestItem && manifestItem.category) || (cat && cat.category) ||
      (demoId?.includes("dual") ? "dual" : (demoId?.includes("4robot") || demoId?.includes("coop") ? "team" : "whole_body"));
    const catLabel = (CATEGORY_DEFS.find((c) => c.id === category) || { label: "Whole-Body Loco-Manipulation" }).label;
    return {
      category,
      short_label: cleanUiText((manifestItem && manifestItem.short_label) || (cat && cat.short_label) || cleanFallback.slice(0, 20)),
      display_title: cleanUiText((manifestItem && manifestItem.display_title) || (cat && cat.display_title) || `${catLabel}: ${cleanFallback}`),
    };
  }

  const ROBOT_LABELS = {
    g1:        { short: "G1",    title: "Unitree G1 + Inspire (1)" },
    rp1:       { short: "RP1",   title: "RoboParty RP1 + DH116S (2)" },
    a3u:       { short: "A3U",   title: "AgiBot A3U + OmniHand (3)" },
    h2:        { short: "H2",    title: "Unitree H2 + Dex5 (4)" },
    g1_work:   { short: "G1 T",  title: "Unitree G1: Tree & Step-Stool Host" },
    a3u_work:  { short: "A3U W", title: "AgiBot A3U: Gravity Wreath Host" },
    h2_work:   { short: "H2 G",  title: "Unitree H2: Gift Box Host" },
    rp1_work:  { short: "RP1 T", title: "RoboParty RP1: Holiday Tray Host" },
    g1_party:      { short: "G1 S",  title: "Unitree G1: Live Stage Singer" },
    rp1_party:     { short: "RP1 D", title: "RoboParty RP1: Stage Dancer" },
    a3u_party:     { short: "A3U D", title: "AgiBot A3U: Stage Lead Dancer" },
    h2_party:      { short: "H2 D",  title: "Unitree H2: Stage Backup Dancer" },
    g1_entertain:  { short: "G1 P",  title: "Unitree G1: Concert Pianist" },
    rp1_entertain: { short: "RP1 J", title: "RoboParty RP1: Coop Jenga Poker" },
    a3u_entertain: { short: "A3U J", title: "AgiBot A3U: Coop Jenga Stacker" },
    h2_entertain:  { short: "H2 C",  title: "Unitree H2: Mid-Air Rubik's Cube" },
  };

  const SHARED_WORLD_DEMOS = new Set([
    "part2i_dual_handshake",
    "part2j_4robot_table",
    "part2k_coop_door_table",
    "part2l_4robot_beam_scurve",
    "part2m_dual_handover",
    "part2n_dual_highfive",
    "part2o_stool_assist",
    "part2p_table_slide",
    "part2q_podium_relay_pivot",
    "part3_christmas_party",
  ]);

  const DEFAULT_CAM_BY_DEMO = {
    part2c_foot_door_kick: "rear_34",
    part2i_dual_handshake: "side",
    part2j_4robot_table: "34",
    part2k_coop_door_table: "left_34",
    part2l_4robot_beam_scurve: "left_34",
    part2m_dual_handover: "left_34",
    part2n_dual_highfive: "side",
    part2o_stool_assist: "left_34",
    part2p_table_slide: "side",
    part2q_podium_relay_pivot: "34",
    part2r_heavy_crate_push: "rear_34",
  };

  function hasCustomViewerCamera(meta) {
    const vc = meta && meta.viewer_camera;
    return Boolean(vc && typeof vc === "object" && Array.isArray(vc.pos) && Array.isArray(vc.target));
  }

  function resolveDefaultCam(meta) {
    if (hasCustomViewerCamera(meta)) return "custom";
    const vc = meta && meta.viewer_camera;
    const raw = (typeof vc === "string" ? vc : null) || DEFAULT_CAM_BY_DEMO[meta?.demo_id] || "front";
    if (raw === "rear34") return "rear_34";
    if (raw === "front_34") return "34";
    return raw;
  }

  const floorLabelsDiv = document.getElementById("floorLabels");
  const headBubblesDiv = document.getElementById("headBubbles");
  const cinemaCamSeg = document.getElementById("cinemaCamSeg");
  const chatDrawer = document.getElementById("chatDrawer");
  const chatTitleEl = document.getElementById("chatTitle");
  const chatRosterEl = document.getElementById("chatRoster");
  const chatBodyEl = document.getElementById("chatBody");
  const chatBtn = document.getElementById("chatBtn");
  const chatMinBtn = document.getElementById("chatMinBtn");
  const langZhBtn = document.getElementById("langZhBtn");
  const langEnBtn = document.getElementById("langEnBtn");

  // Support portaling #chatDrawer into parent page right-margin host (?ext_panel=1) with zero flash or timeout
  const extDemoPanel = new URLSearchParams(window.location.search).get("ext_panel") === "1";
  if (extDemoPanel && chatDrawer) {
    chatDrawer.style.display = "none";
  }
  window.__s2bMountExternalDemoPanel = (hostEl) => {
    if (!hostEl || !chatDrawer) return false;
    chatDrawer.style.display = "";
    hostEl.innerHTML = "";
    hostEl.appendChild(chatDrawer);
    return true;
  };
  const notifyParentDemoReady = () => {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.dispatchEvent(new CustomEvent("s2b-demo-ready"));
        window.parent.postMessage({ type: "s2b_demo_ready" }, "*");
      }
    } catch (_) {}
  };
  notifyParentDemoReady();
  const scrubber = document.getElementById("scrubber");
  const frameLabel = document.getElementById("frameLabel");
  const playBtn = document.getElementById("playBtn");
  const angleBtn = document.getElementById("angleBtn");
  const rearBtn = document.getElementById("rearBtn");
  const audioBtn = document.getElementById("audioBtn");
  const pianoAudio = createPianoAudioEngine(THREE);
  playBtn.innerHTML = PAUSE_SVG;

  function syncCamButtons() {
    angleBtn.classList.toggle("on", camMode === "34" || camMode === "left_34");
    if (rearBtn) rearBtn.classList.toggle("on", camMode === "rear_34" || camMode === "rear");
  }

  function setCameraGoal(pos, target, snap = false) {
    if (snap) {
      camera.position.copy(pos);
      controls.target.copy(target);
      camGoalPos = null;
      camGoalTarget = null;
      controls.update();
    } else {
      camGoalPos = pos.clone();
      camGoalTarget = target.clone();
    }
  }

  const christmasCinema = createChristmasCinema({
    THREE, scene, renderer, camera, controls,
    keyLight, fillLight, rimLight, gridFloor, shadowFloor, shadowGroup,
    setCameraGoal,
  });

  function selectCinemaCam(presetId, snap = false) {
    if (!cinemaActive) return;
    const chosen = christmasCinema.setCameraPreset(presetId || "wide", snap);
    if (chosen) {
      activeCinemaPreset = chosen.id;
      camMode = "cinema";
      focusTag = "all";
      syncCamButtons();
      document.querySelectorAll("#robotSeg .segBtn").forEach((b) => {
        b.classList.toggle("on", b.dataset.focus === "all");
      });
      if (cinemaCamSeg) {
        cinemaCamSeg.querySelectorAll(".segBtn").forEach((b) => {
          b.classList.toggle("on", b.dataset.cinemaCam === chosen.id);
        });
      }
      // In Wide Cinema view, frame all 3 wings cleanly left of the 336px Agent Dispatch drawer!
      if (chosen.id === "wide") {
        const basePos = (camGoalPos ? camGoalPos.clone() : camera.position.clone());
        const baseTgt = (camGoalTarget ? camGoalTarget.clone() : controls.target.clone());
        if (showChat && activeScript.length > 0 && !chatCollapsed) {
          setCameraGoal(
            new THREE.Vector3(basePos.x - 2.35, basePos.y + 0.44, basePos.z + 1.55),
            new THREE.Vector3(baseTgt.x, baseTgt.y - 0.05, baseTgt.z + 1.55),
            snap
          );
        } else {
          setCameraGoal(
            new THREE.Vector3(basePos.x - 0.35, basePos.y + 0.10, basePos.z),
            new THREE.Vector3(baseTgt.x, baseTgt.y - 0.05, baseTgt.z),
            snap
          );
        }
      }
    }
  }

  function rebuildCinemaCamButtons() {
    if (!cinemaCamSeg) return;
    cinemaCamSeg.innerHTML = "";
    for (const p of christmasCinema.getCameraPresets()) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "segBtn" + (p.id === activeCinemaPreset ? " on" : "");
      btn.dataset.cinemaCam = p.id;
      btn.textContent = p.label;
      btn.title = `Cinema Camera: ${p.label}`;
      btn.addEventListener("click", () => selectCinemaCam(p.id, false));
      cinemaCamSeg.appendChild(btn);
    }
  }

  function applyAll4Camera(mode, snap = false) {
    camMode = mode;
    syncCamButtons();
    const { cx, cz, minZ, maxZ, spanX, spanZ } = sceneBounds;
    const isCompact = !currentSharedWorld && spanX <= 4.1 && spanZ <= 1.65;
    const setOverviewGoal = (pos, tgt) => {
      if (camera.aspect < 1.45) {
        const off = pos.clone().sub(tgt);
        const horizLen = Math.hypot(off.x, off.z);
        const halfTanH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * Math.max(0.55, camera.aspect);
        const needHoriz = (spanX * 0.5 + 0.58) / halfTanH;
        const aspectRatioScale = 1.56 / Math.max(0.58, camera.aspect);
        const s = Math.max(aspectRatioScale, needHoriz / Math.max(0.5, horizLen));
        const adjusted = new THREE.Vector3(
          tgt.x + off.x * s,
          tgt.y + off.y * (1 + (s - 1) * 0.42),
          tgt.z + off.z * s
        );
        setCameraGoal(adjusted, tgt, snap);
      } else {
        setCameraGoal(pos, tgt, snap);
      }
    };

    if ((mode === "custom" || mode === "panoramic") && hasCustomViewerCamera(currentMeta)) {
      const vc = currentMeta.viewer_camera;
      // MuJoCo (mx, my, mz) -> Three.js (my, mz, mx)
      const px = vc.pos[1], py = vc.pos[2], pz = vc.pos[0];
      const tx = vc.target[1], ty = vc.target[2], tz = vc.target[0];
      const drawerVisible = mode === "custom" && showChat && activeScript.length > 0 && !chatCollapsed && !extDemoPanel;
      if (drawerVisible) {
        // Frame all 8 humanoids (including left kitchen stand & foreground RP1) cleanly left of the 336px Agent Dispatch drawer
        setOverviewGoal(
          new THREE.Vector3(px - 1.95, py + 0.58, pz + 0.42),
          new THREE.Vector3(tx, ty - 0.04, tz + 0.42)
        );
      } else {
        setOverviewGoal(
          new THREE.Vector3(px - 0.65, py + 0.25, pz - 0.10),
          new THREE.Vector3(tx, ty - 0.05, tz - 0.10)
        );
      }
      return;
    }

    if (mode === "34") {
      const drawerOpen = showChat && activeScript.length > 0 && !chatCollapsed && !extDemoPanel;
      if (isCompact) {
        setOverviewGoal(
          new THREE.Vector3(drawerOpen ? 4.0 : 3.4, 1.85, drawerOpen ? 3.7 : 3.2),
          new THREE.Vector3(drawerOpen ? 0.55 : 0.0, 0.90, 0.10)
        );
      } else {
        const rad = Math.max(spanX * (drawerOpen ? 0.98 : 0.86), spanZ * 1.10, 4.4);
        const shiftX = drawerOpen ? spanX * 0.16 : spanX * 0.04;
        setOverviewGoal(
          new THREE.Vector3(cx + shiftX + rad * 0.72, 2.05 + Math.max(0, rad - 4.4) * 0.28, cz + rad * 1.08),
          new THREE.Vector3(cx + shiftX, 0.92, cz)
        );
      }
      return;
    }

    if (mode === "left_34") {
      // Front-left elevated 3/4 (-X, +Y, +Z): puts +X open doors & putting lanes cleanly visible!
      const drawerOpen = showChat && activeScript.length > 0 && !chatCollapsed && !extDemoPanel;
      const rad = Math.max(spanX * (drawerOpen ? 0.98 : 0.88), spanZ * 0.96, 4.6);
      const shiftX = drawerOpen ? spanX * 0.14 : 0.0;
      setOverviewGoal(
        new THREE.Vector3(cx + shiftX - rad * 0.85, 2.35 + Math.max(0, rad - 4.4) * 0.28, cz + rad * 0.85),
        new THREE.Vector3(cx + shiftX, 0.95, cz)
      );
      return;
    }

    if (mode === "rear_34") {
      // Behind robots (-Z) & slightly right (-X, shorter G1 side) looking forward (+Z) through doorways & thresholds!
      const drawerOpen = showChat && activeScript.length > 0 && !chatCollapsed && !extDemoPanel;
      const rad = Math.max(spanX * (drawerOpen ? 0.96 : 0.86), spanZ * 1.10, 4.4);
      const shiftX = drawerOpen ? -spanX * 0.14 : -spanX * 0.04;
      setOverviewGoal(
        new THREE.Vector3(cx + shiftX - rad * 0.68, 2.15 + Math.max(0, rad - 4.4) * 0.28, minZ - rad * 1.05 - 0.35),
        new THREE.Vector3(cx + shiftX, 0.95, cz + Math.min(0.45, spanZ * 0.20))
      );
      return;
    }

    if (mode === "rear") {
      const dist = Math.max(5.15, spanX * 0.92 + spanZ * 0.30);
      setOverviewGoal(
        new THREE.Vector3(cx, 1.85 + Math.max(0, dist - 5.15) * 0.14, minZ - dist * 0.78 - 0.6),
        new THREE.Vector3(cx, 0.92, cz + Math.min(0.40, spanZ * 0.18))
      );
      return;
    }

    if (mode === "clasp" || mode === "clasp_top" || mode === "clasp_back") {
      // Tight macro close-up centered directly on live right-hand clasp midpoint (shared-world dual-robot demos)
      const f0 = Math.max(0, Math.min((currentMeta?.num_frames || 1) - 1, Math.floor(playFrame)));
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (const r of loadedRobots) {
        const kp = r.actKp || r.refKp;
        if (!kp) continue;
        const ko = f0 * 42 + 3 * 7; // k=3 is rwrist
        const mx = kp[ko], my = kp[ko + 1], mz = kp[ko + 2];
        sx += my + (r.deltaY || 0);
        sy += mz;
        sz += mx;
        cnt += 1;
      }
      const tgt = cnt > 0 ? new THREE.Vector3(sx / cnt, sy / cnt + 0.04, sz / cnt) : new THREE.Vector3(cx, 0.92, cz);
      if (mode === "clasp_top") {
        setCameraGoal(new THREE.Vector3(tgt.x + 0.42, tgt.y + 0.46, tgt.z + 0.28), tgt, snap);
      } else if (mode === "clasp_back") {
        setCameraGoal(new THREE.Vector3(tgt.x - 0.58, tgt.y + 0.16, tgt.z - 0.24), tgt, snap);
      } else {
        setCameraGoal(new THREE.Vector3(tgt.x + 0.58, tgt.y + 0.14, tgt.z + 0.22), tgt, snap);
      }
      return;
    }

    if (mode === "side") {
      if (spanX <= 1.6 && loadedRobots.length <= 2) {
        // Tight studio profile framing for shared-world dual-robot interaction (e.g. Part 2I, Part 2P)
        const dist = Math.max(3.85, spanZ * 1.62);
        setOverviewGoal(
          new THREE.Vector3(cx + dist, 1.28, cz + 0.15),
          new THREE.Vector3(cx, 0.90, cz)
        );
      } else {
        const dist = Math.max(4.6, spanZ * 1.45 + spanX * 0.48);
        setOverviewGoal(
          new THREE.Vector3(sceneBounds.maxX + dist * 0.72, 1.38 + Math.max(0, spanZ - 1.8) * 0.12, cz),
          new THREE.Vector3(cx, 0.86, cz)
        );
      }
      return;
    }

    // Default "front": centered in +Z looking back at robots (auto-pulls back cleanly on narrow mobile screens)
    const drawerOpenFront = !currentSharedWorld && showChat && activeScript.length > 0 && !chatCollapsed && !extDemoPanel;
    if (isCompact && !drawerOpenFront) {
      const zDist = currentMeta?.demo_id === "part1_motion_suite" ? 6.05 : 5.15;
      setOverviewGoal(new THREE.Vector3(0.0, 1.55, zDist), new THREE.Vector3(0.0, 0.85, 0.0));
    } else if (drawerOpenFront) {
      const dist = Math.max(8.2, spanX * 1.40 + spanZ * 0.30);
      const shiftX = Math.max(0.54, spanX * 0.14);
      setOverviewGoal(
        new THREE.Vector3(cx + shiftX, 1.66 + Math.max(0, dist - 5.8) * 0.10, maxZ + dist * 0.80),
        new THREE.Vector3(cx + shiftX, 0.88, cz)
      );
    } else {
      const dist = Math.max(5.15, spanX * 0.95 + spanZ * 0.28);
      setOverviewGoal(
        new THREE.Vector3(cx, 1.55 + Math.max(0, dist - 5.15) * 0.14, maxZ + dist * 0.78),
        new THREE.Vector3(cx, 0.88, cz)
      );
    }
  }

  function focusCamera(tag, handsCloseup = false, snap = false) {
    focusTag = tag;
    document.querySelectorAll("#robotSeg .segBtn").forEach((b) => {
      b.classList.toggle("on", b.dataset.focus === tag);
    });
    if (tag === "all") {
      applyAll4Camera(camMode, snap);
      return;
    }
    const r = loadedRobots.find((x) => x.tag === tag);
    if (!r) return;
    // Track robot's live position at current frame (Three X = MuJoCo Y + deltaY, Three Z = MuJoCo X)
    const tx = r.curThreeX ?? r.displayOffsetXY[1];
    const tz = r.curThreeZ ?? r.displayOffsetXY[0];
    if (handsCloseup) {
      const hy = r.pelvis_z + 0.14;
      if (hasCustomViewerCamera(currentMeta)) {
        setCameraGoal(new THREE.Vector3(tx - 1.15, hy + 0.22, tz + 0.30), new THREE.Vector3(tx, hy, tz), snap);
      } else {
        setCameraGoal(new THREE.Vector3(tx + 0.36, hy + 0.16, tz + 1.05), new THREE.Vector3(tx, hy, tz + 0.25), snap);
      }
    } else if (hasCustomViewerCamera(currentMeta)) {
      const cy = r.pelvis_z * 0.92;
      setCameraGoal(new THREE.Vector3(tx - 2.35, cy + 0.65, tz + 0.40), new THREE.Vector3(tx, cy, tz), snap);
    } else if (camMode === "rear_34" || camMode === "rear") {
      const cy = r.pelvis_z * 0.95;
      const sx = camMode === "rear_34" ? -0.95 : 0.0;
      setCameraGoal(new THREE.Vector3(tx + sx, cy + 0.72, tz - 2.35), new THREE.Vector3(tx, cy, tz + 0.55), snap);
    } else {
      const cy = r.pelvis_z * 0.88;
      setCameraGoal(new THREE.Vector3(tx + 0.45, cy + 0.45, tz + 2.35), new THREE.Vector3(tx, cy, tz + 0.05), snap);
    }
  }

  const activeReveals = [];
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  function queueFloorReveal(obj, delayMs = 0, durMs = 360, shadowMesh = null, targetShadowOp = 0.20) {
    if (!obj) return;
    obj.scale.z = 0.001;
    if (shadowMesh?.material) shadowMesh.material.opacity = 0.0;
    activeReveals.push({
      obj,
      shadowMesh,
      targetShadowOp,
      startMs: performance.now() + delayMs,
      durMs,
    });
  }

  function stepReveals(nowMs) {
    for (let i = activeReveals.length - 1; i >= 0; i--) {
      const rv = activeReveals[i];
      if (nowMs < rv.startMs) continue;
      const u = Math.min(1, (nowMs - rv.startMs) / rv.durMs);
      // Smooth cubic ease-out pop-up from floor (zero overshoot clipping)
      const ease = 1 - Math.pow(1 - u, 3);
      rv.obj.scale.z = Math.max(0.001, ease);
      if (rv.shadowMesh?.material) {
        rv.shadowMesh.material.opacity = rv.targetShadowOp * ease;
      }
      if (u >= 1) {
        rv.obj.scale.z = 1.0;
        if (rv.shadowMesh?.material) rv.shadowMesh.material.opacity = rv.targetShadowOp;
        activeReveals.splice(i, 1);
      }
    }
  }

  function clearCurrentScene(preserveChristmasStage = false) {
    activeReveals.length = 0;
    if (!preserveChristmasStage) {
      christmasCinema.unmount();
      cinemaActive = false;
    }
    pianoAudio.unbind();
    while (contentGroup.children.length) contentGroup.remove(contentGroup.children[0]);
    while (shadowGroup.children.length) shadowGroup.remove(shadowGroup.children[0]);
    floorLabelsDiv.innerHTML = "";
    headBubblesDiv.innerHTML = "";
    headBubbleMap.clear();
    loadedRobots = [];
    loadedProps = [];
    propMeshesByName.clear();
  }

  function buildMeshGeom(binBuf, mInfo) {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array(binBuf, mInfo.vert_offset, mInfo.num_verts * 3);
    const norms = new Int8Array(binBuf, mInfo.norm_offset, mInfo.num_verts * 3);
    const faces =
      mInfo.index_type === "u16"
        ? new Uint16Array(binBuf, mInfo.face_offset, mInfo.num_faces * 3)
        : new Uint32Array(binBuf, mInfo.face_offset, mInfo.num_faces * 3);
    g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(norms, 3, true));
    g.setIndex(new THREE.BufferAttribute(faces, 1));
    return g;
  }

  async function loadDemo(jsonUrl) {
    boot.style.display = "flex";
    boot.classList.remove("hidden");
    bootFill.style.width = "15%";
    bootMsg.textContent = "Fetching demo manifest…";

    const meta = await fetch(jsonUrl, { cache: "no-cache" }).then((r) => r.json());
    bootFill.style.width = "35%";
    bootMsg.textContent = `Loading ${meta.title}…`;

    async function fetchDemoBin(binFile, binHash, preferLocal) {
      const qsNow = new URLSearchParams(window.location.search);
      const cfg = window.SPARSETOBODY_CONFIG || {};
      const cdnBase = (qsNow.get("dataBase") || cfg.demoDataBase || "").replace(/\/$/, "");
      const isLocal = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) && qsNow.get("useCdn") !== "1";
      const candidates = [];
      if (isLocal) {
        candidates.push({ url: `./data/${binFile}?v=${binHash}`, gunzip: false });
        candidates.push({ url: `./data/${binFile}.gz?v=${binHash}`, gunzip: true });
      } else if (preferLocal) {
        candidates.push({ url: `./data/${binFile}.gz?v=${binHash}`, gunzip: true });
        candidates.push({ url: `./data/${binFile}?v=${binHash}`, gunzip: false });
      }
      if (cdnBase) {
        candidates.push({ url: `${cdnBase}/${binFile}.gz?v=${binHash}`, gunzip: true });
      }
      if (!isLocal && !preferLocal) {
        candidates.push({ url: `./data/${binFile}.gz?v=${binHash}`, gunzip: true });
        candidates.push({ url: `./data/${binFile}?v=${binHash}`, gunzip: false });
      }
      let lastErr = null;
      const reportPct = (pct) => {
        const clamped = Math.max(15, Math.min(96, Math.round(pct)));
        bootFill.style.width = `${clamped}%`;
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: "s2b_hero_progress", pct: clamped }, "*");
          }
        } catch (_) {}
      };
      for (const c of candidates) {
        try {
          const res = await fetch(c.url);
          if (!res.ok) { lastErr = new Error(`${c.url} -> HTTP ${res.status}`); continue; }
          const hdrBytes = Number(res.headers.get("content-length") || 0);
          const totalBytes = hdrBytes > 0 ? hdrBytes : (Number(meta.approx_gz_bytes) || 0);
          const alreadyDecoded = (res.headers.get("content-encoding") || "").toLowerCase().includes("gzip");
          let stream = res.body;
          if (stream && totalBytes > 0 && typeof TransformStream === "function") {
            let loaded = 0;
            let lastP = 35;
            const prog = new TransformStream({
              transform(chunk, controller) {
                loaded += chunk.byteLength || chunk.length || 0;
                const p = 35 + Math.min(53, Math.round((loaded / totalBytes) * 53));
                if (p >= lastP + 1) { lastP = p; reportPct(p); }
                controller.enqueue(chunk);
              },
            });
            stream = stream.pipeThrough(prog);
          }
          if (c.gunzip && !alreadyDecoded && typeof DecompressionStream === "function" && stream) {
            const ds = new DecompressionStream("gzip");
            return await new Response(stream.pipeThrough(ds)).arrayBuffer();
          }
          return stream ? await new Response(stream).arrayBuffer() : await res.arrayBuffer();
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error(`Unable to load ${binFile}`);
    }
    const binBuf = await fetchDemoBin(meta.bin_file, meta.bin_hash, Boolean(meta.prefer_local_bin));
    bootFill.style.width = "88%";
    bootMsg.textContent = "Assembling 3D props & humanoids…";
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "s2b_hero_progress", pct: 90, phase: "props" }, "*");
      }
    } catch (_) {}

    const isChristmas = meta.theme === "christmas_cinema" || meta.demo_id === "part3_christmas_party";
    const keepStage = isChristmas && christmasCinema.isStageMounted();
    const qsLoad = new URLSearchParams(window.location.search);
    const progressiveReveal = keepStage && !qsLoad.has("frame");

    clearCurrentScene(keepStage);
    currentMeta = progressiveReveal ? null : meta;
    const dInfo = resolveDemoInfo(meta.demo_id, null, meta.title);
    const demoPill = document.getElementById("demoPill");
    if (demoPill) {
      demoPill.textContent = cleanUiText(dInfo.display_title);
      demoPill.title = cleanUiText(meta.subtitle || dInfo.display_title);
    }

    const matCache = new Map();
    const getMat = (rgb, isHand) => {
      const key = `${rgb.join(",")}|${isHand}`;
      if (matCache.has(key)) return matCache.get(key);
      const [r, g, b] = rgb;
      const isDark = r < 0.4 && g < 0.4 && b < 0.4;
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
        metalness: 0.0,
        roughness: isHand || isDark ? 0.42 : 0.50,
        side: THREE.FrontSide,
      });
      matCache.set(key, mat);
      return mat;
    };

    const T = meta.num_frames;
    scrubber.max = String(Math.max(1, T - 1));

    // Adaptive All-4 gallery lateral slot spacing (prevents 1.15m+ doors / 0.95m racks from ever overlapping!)
    const nRobots = meta.robots.length;
    const robotTags = meta.robots.map((rm) => rm.tag);
    const propsByRobot = new Map(robotTags.map((t) => [t, []]));
    const unownedProps = [];
    let hasDoorProp = false;
    let hasRackProp = false;
    for (const pr of meta.props || []) {
      const pname = pr.name || "";
      const pkey = pr.pose_key || "";
      if (pname.includes("door")) hasDoorProp = true;
      if (pname.includes("rack")) hasRackProp = true;
      let owner = null;
      for (const t of robotTags) {
        if (pkey.startsWith(`${t}__`) || pname.startsWith(`${t}_`)) {
          owner = t;
          break;
        }
      }
      if (owner) propsByRobot.get(owner).push(pr);
      else unownedProps.push(pr);
    }

    // Measure each robot bay's local lateral span (MuJoCo Y relative to rm.offset_xy[1])
    let maxBaySpanY = 0.55;
    for (const rm of meta.robots) {
      const baseY = rm.offset_xy[1];
      let loY = -0.28, hiY = 0.28;
      const pelArr = new Float32Array(binBuf, rm.pelvis_offset, T * 3);
      const stride = Math.max(1, Math.floor(T / 16));
      for (let t = 0; t < T; t += stride) {
        const dy = pelArr[t * 3 + 1] - baseY;
        if (dy - 0.28 < loY) loY = dy - 0.28;
        if (dy + 0.28 > hiY) hiY = dy + 0.28;
      }
      for (const pr of propsByRobot.get(rm.tag) || []) {
        const rad = pr.radius != null ? pr.radius : Math.max(pr.size?.[0] ?? 0, pr.size?.[1] ?? 0);
        if (pr.pose_offset != null) {
          const pa = new Float32Array(binBuf, pr.pose_offset, T * 7);
          for (let t = 0; t < T; t += stride) {
            const dy = pa[t * 7 + 1] - baseY;
            if (dy - rad < loY) loY = dy - rad;
            if (dy + rad > hiY) hiY = dy + rad;
          }
        } else if (pr.pos) {
          const dy = pr.pos[1] - baseY;
          if (dy - rad < loY) loY = dy - rad;
          if (dy + rad > hiY) hiY = dy + rad;
        }
      }
      maxBaySpanY = Math.max(maxBaySpanY, hiY - loY);
    }

    let nativeSpacing = 1.10;
    if (nRobots >= 2) {
      nativeSpacing = Math.abs(meta.robots[1].offset_xy[1] - meta.robots[0].offset_xy[1]);
    }
    const isSharedWorld =
      Boolean(meta.shared_world) ||
      meta.gallery_spacing_m === 0 ||
      SHARED_WORLD_DEMOS.has(meta.demo_id) ||
      (nRobots >= 2 && nativeSpacing < 0.05);
    currentSharedWorld = isSharedWorld;
    let targetSpacing = nativeSpacing;
    if (isSharedWorld) {
      targetSpacing = 0.0;
    } else if (meta.gallery_spacing_m != null) {
      targetSpacing = Number(meta.gallery_spacing_m);
    } else if (nRobots > 1) {
      if (hasDoorProp) {
        targetSpacing = Math.max(2.45, Math.min(2.85, maxBaySpanY + 0.70));
      } else if (hasRackProp) {
        targetSpacing = Math.max(2.15, Math.min(2.60, maxBaySpanY + 0.65));
      } else if (maxBaySpanY > 0.90) {
        targetSpacing = Math.max(nativeSpacing, Math.min(2.60, maxBaySpanY + 0.55));
      }
    }

    const slotGroups = new Map();
    const slotDeltaY = new Map();
    meta.robots.forEach((rm, idx) => {
      const displayY = (!isSharedWorld && nRobots > 1) ? (idx - (nRobots - 1) / 2) * targetSpacing : rm.offset_xy[1];
      const dY = displayY - rm.offset_xy[1];
      const grp = new THREE.Group();
      grp.position.set(0, dY, 0); // MuJoCo +Y shift -> Three.js +X gallery shift!
      contentGroup.add(grp);
      slotGroups.set(rm.tag, grp);
      slotDeltaY.set(rm.tag, dY);
    });

    // Track full 3D Three.js XZ extent across ALL frames (for shadows, grid, and auto-framed cameras!)
    let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
    const expandXZ = (tx, tz, pad = 0.35) => {
      if (tx - pad < bMinX) bMinX = tx - pad;
      if (tx + pad > bMaxX) bMaxX = tx + pad;
      if (tz - pad < bMinZ) bMinZ = tz - pad;
      if (tz + pad > bMaxZ) bMaxZ = tz + pad;
    };

    // Load optional Part 2/3 dynamic & static props FIRST so the furnished room pops in before humanoids!
    const addPropMesh = (pr, parentGrp, dY) => {
      let geom;
      if (pr.mesh) {
        geom = buildMeshGeom(binBuf, pr.mesh);
      } else if (pr.kind === "sphere") {
        geom = new THREE.SphereGeometry(pr.radius || 0.025, 22, 16);
      } else if (pr.kind === "cylinder") {
        geom = new THREE.CylinderGeometry(pr.radius, pr.radius, pr.height, 28);
        geom.rotateX(Math.PI / 2); // MuJoCo cylinder axis = Z
      } else {
        const s = pr.size || [0.2, 0.2, 0.2]; // MuJoCo half-extents -> full size
        geom = new THREE.BoxGeometry(s[0] * 2, s[1] * 2, s[2] * 2);
      }
      const rgb = pr.rgb || [0.76, 0.62, 0.44];
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace),
        metalness: pr.metalness ?? 0.05,
        roughness: pr.roughness ?? 0.55,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (pr.name) {
        mesh.name = pr.name;
        propMeshesByName.set(pr.name, mesh);
      }
      parentGrp.add(mesh);
      const poseArr = pr.pose_offset != null ? new Float32Array(binBuf, pr.pose_offset, T * 7) : null;
      const rad = pr.radius != null ? pr.radius : Math.max(pr.size?.[0] ?? 0, pr.size?.[1] ?? 0);
      if (poseArr) {
        mesh.position.set(poseArr[0], poseArr[1], poseArr[2]);
        mesh.quaternion.set(poseArr[4], poseArr[5], poseArr[6], poseArr[3]);
        const pStride = Math.max(1, Math.floor(T / 8));
        for (let t = 0; t < T; t += pStride) {
          expandXZ(poseArr[t * 7 + 1] + dY, poseArr[t * 7], rad);
        }
        expandXZ(poseArr[(T - 1) * 7 + 1] + dY, poseArr[(T - 1) * 7], rad);
      } else if (pr.pos) {
        mesh.position.set(pr.pos[0], pr.pos[1], pr.pos[2]);
        if (pr.quat) mesh.quaternion.set(pr.quat[1], pr.quat[2], pr.quat[3], pr.quat[0]);
        expandXZ(pr.pos[1] + dY, pr.pos[0], rad);
      }
      loadedProps.push({ mesh, poseArr, name: pr.name || "", robot: pr.robot || null });
    };

    let propsGroupForReveal = null;
    if (progressiveReveal) {
      propsGroupForReveal = new THREE.Group();
      contentGroup.add(propsGroupForReveal);
      for (const rm of meta.robots) {
        const dY = slotDeltaY.get(rm.tag);
        for (const pr of propsByRobot.get(rm.tag) || []) addPropMesh(pr, propsGroupForReveal, dY);
      }
      for (const pr of unownedProps) addPropMesh(pr, propsGroupForReveal, 0.0);
      const heroGrp = christmasCinema.attachHeroProps(meta, propMeshesByName);
      christmasCinema.update(0, 0.016, propMeshesByName);
      queueFloorReveal(propsGroupForReveal, 0, 360);
      if (heroGrp) queueFloorReveal(heroGrp, 20, 380);
      await nextFrame();
      await nextFrame();
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "s2b_hero_progress", pct: 95, phase: "robots" }, "*");
        }
      } catch (_) {}
    }

    let robotBuildIdx = 0;
    for (const rm of meta.robots) {
      const slotGrp = slotGroups.get(rm.tag);
      const dY = slotDeltaY.get(rm.tag);
      const geomMap = new Map();
      for (const [mid, mInfo] of Object.entries(rm.meshes)) {
        geomMap.set(mid, buildMeshGeom(binBuf, mInfo));
      }

      const meshes = [];
      const isRp1 = rm.robot_tag === "rp1" || rm.tag === "rp1" || rm.tag.startsWith("rp1_");
      const hasRp1Head = isRp1 && rm.geoms.some((g) => (g.name || "").includes("rp1_head"));
      const trajArr = new Float32Array(binBuf, rm.traj_offset, T * rm.geoms.length * 7);
      // Detect true 3D head mesh & exact local crown vertex at frame 0 (tracks real head through bow/crouch/turn!)
      let headGeomIdx = -1;
      let bestCrownZ = -Infinity;
      const headCrownLocal = new THREE.Vector3(0, 0, 0);
      const q0Tmp = new THREE.Quaternion();
      const p0Tmp = new THREE.Vector3();
      const vTmp = new THREE.Vector3();

      for (let gi = 0; gi < rm.geoms.length; gi++) {
        const gd = rm.geoms[gi];
        let gObj = geomMap.get(gd.mid);
        let meshMat = getMat(gd.rgb, gd.is_hand);
        if (
          isRp1 && !hasRp1Head &&
          (gd.body === "waist_yaw_link" || (gd.body || "").endsWith("_waist_yaw_link"))
        ) {
          const pos = gObj.getAttribute("position");
          const idx = gObj.getIndex();
          if (pos && idx) {
            const arr = idx.array;
            const torsoIdx = [];
            const headIdx = [];
            for (let ii = 0; ii < arr.length; ii += 3) {
              const a = arr[ii], b = arr[ii + 1], c = arr[ii + 2];
              const za = pos.getZ(a), zb = pos.getZ(b), zc = pos.getZ(c);
              const minZ = Math.min(za, zb, zc);
              const maxZ = Math.max(za, zb, zc);
              const maxAbsY = Math.max(Math.abs(pos.getY(a)), Math.abs(pos.getY(b)), Math.abs(pos.getY(c)));
              if (minZ >= 0.134 && (maxZ > 0.143 || maxAbsY > 0.032)) {
                headIdx.push(a, b, c);
              } else {
                torsoIdx.push(a, b, c);
              }
            }
            if (headIdx.length > 0 && torsoIdx.length > 0) {
              const splitG = gObj.clone();
              const IndexCtor = arr instanceof Uint32Array ? Uint32Array : Uint16Array;
              const merged = new IndexCtor(torsoIdx.length + headIdx.length);
              merged.set(torsoIdx, 0);
              merged.set(headIdx, torsoIdx.length);
              splitG.setIndex(new THREE.BufferAttribute(merged, 1));
              splitG.clearGroups();
              splitG.addGroup(0, torsoIdx.length, 0);
              splitG.addGroup(torsoIdx.length, headIdx.length, 1);
              gObj = splitG;
              meshMat = [getMat(gd.rgb, false), getMat([0.16, 0.17, 0.19], false)];
            }
          }
        }
        const mesh = new THREE.Mesh(gObj, meshMat);
        mesh.castShadow = true;
        mesh.receiveShadow = false;
        const o0 = gi * 7;
        mesh.position.set(trajArr[o0], trajArr[o0 + 1], trajArr[o0 + 2]);
        mesh.quaternion.set(trajArr[o0 + 4], trajArr[o0 + 5], trajArr[o0 + 6], trajArr[o0 + 3]);
        slotGrp.add(mesh);
        meshes.push(mesh);

        if (!gd.is_hand) {
          const o = gi * 7;
          p0Tmp.set(trajArr[o], trajArr[o + 1], trajArr[o + 2]);
          q0Tmp.set(trajArr[o + 4], trajArr[o + 5], trajArr[o + 6], trajArr[o + 3]);
          const posAttr = gObj.getAttribute("position");
          if (posAttr && posAttr.count > 0) {
            let maxWz = -Infinity;
            for (let vi = 0; vi < posAttr.count; vi++) {
              vTmp.fromBufferAttribute(posAttr, vi).applyQuaternion(q0Tmp).add(p0Tmp);
              if (vTmp.z > maxWz) maxWz = vTmp.z;
            }
            if (maxWz > bestCrownZ) {
              bestCrownZ = maxWz;
              headGeomIdx = gi;
              // Average local vertices within 2.5cm of crown top for exact skull-center anchor
              let sx = 0, sy = 0, sz = 0, cnt = 0;
              for (let vi = 0; vi < posAttr.count; vi++) {
                vTmp.fromBufferAttribute(posAttr, vi).applyQuaternion(q0Tmp).add(p0Tmp);
                if (vTmp.z >= maxWz - 0.025) {
                  sx += posAttr.getX(vi);
                  sy += posAttr.getY(vi);
                  sz += posAttr.getZ(vi);
                  cnt++;
                }
              }
              if (cnt > 0) headCrownLocal.set(sx / cnt, sy / cnt, sz / cnt);
            }
          }
        }
      }

      // 6D sparse-keypoint RGB triads (pelvis, torso, lwrist, rwrist, lankle, rankle)
      const triads = [];
      const triadGroup = new THREE.Group();
      for (let k = 0; k < 6; k++) {
        const len = k >= 2 ? 0.115 : 0.09;
        const rad = k >= 2 ? 0.017 : 0.014;
        const tr = make6DTriad(KP_COLORS[k], len, rad);
        // Hide torso triad slightly smaller so chest stays clean
        if (k === 1) tr.visible = false;
        triadGroup.add(tr);
        triads.push(tr);
      }
      triadGroup.visible = showTriads;
      slotGrp.add(triadGroup);

      // Planned 6D Cubic Bézier Trajectory Ribbons + 6D Orientation Markers + Lookahead Horizon
      const refKpArr = rm.ref_kp_offset != null ? new Float32Array(binBuf, rm.ref_kp_offset, T * 6 * 7) : null;
      const actKpArr = rm.act_kp_offset != null ? new Float32Array(binBuf, rm.act_kp_offset, T * 6 * 7) : refKpArr;
      const { group: trajGroup, lookahead: trajLookahead } = refKpArr
        ? buildPlannedTrajGroup(refKpArr, T)
        : { group: new THREE.Group(), lookahead: [] };
      trajGroup.visible = showTraj;
      slotGrp.add(trajGroup);

      const pelArr = new Float32Array(binBuf, rm.pelvis_offset, T * 3);
      const bStride = Math.max(1, Math.floor(T / 24));
      for (let t = 0; t < T; t += bStride) {
        expandXZ(pelArr[t * 3 + 1] + dY, pelArr[t * 3], 0.35);
      }
      expandXZ(pelArr[(T - 1) * 3 + 1] + dY, pelArr[(T - 1) * 3], 0.35);

      // Soft radial foot contact shadow on Three.js floor
      const shPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.95),
        new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.20, depthWrite: false })
      );
      shPlane.rotation.x = -Math.PI / 2;
      shPlane.position.set(pelArr[1] + dY, 0.0012, pelArr[0]);
      shadowGroup.add(shPlane);

      // Floor caption (compact pill in shared-world 3+ robot collaborations to prevent overlap)
      const lbl = document.createElement("div");
      lbl.className = "floorLbl" + (isSharedWorld && nRobots >= 3 ? " compact" : "");
      lbl.innerHTML = `<div class="rName">${escapeHtml(cleanUiText(rm.short_name))}</div><div class="rSub">${escapeHtml(cleanUiText(rm.hand_name))}, ${rm.body_dof}+${rm.finger_dof} DoF</div>`;
      lbl.addEventListener("click", () => focusCamera(rm.tag, false));
      floorLabelsDiv.appendChild(lbl);

      loadedRobots.push({
        tag: rm.tag,
        pelvis_z: rm.pelvis_z,
        offset_xy: rm.offset_xy,
        deltaY: dY,
        displayOffsetXY: [rm.offset_xy[0], rm.offset_xy[1] + dY],
        curThreeX: rm.offset_xy[1] + dY,
        curThreeY: rm.pelvis_z,
        curThreeZ: rm.offset_xy[0],
        metrics: rm.metrics || {},
        meshes,
        headMesh: headGeomIdx >= 0 ? meshes[headGeomIdx] : null,
        headCrownLocal,
        triadGroup,
        triads,
        trajGroup,
        trajLookahead,
        shPlane,
        lbl,
        traj: trajArr,
        refKp: refKpArr,
        actKp: actKpArr,
        pelvis: pelArr,
        nGeoms: rm.geoms.length,
      });

      if (progressiveReveal) {
        queueFloorReveal(slotGrp, robotBuildIdx * 48, 340, shPlane, 0.20);
        robotBuildIdx++;
        if (robotBuildIdx % 2 === 0) await nextFrame();
      }
    }

    if (!progressiveReveal) {
      for (const rm of meta.robots) {
        const grp = slotGroups.get(rm.tag);
        const dY = slotDeltaY.get(rm.tag);
        for (const pr of propsByRobot.get(rm.tag) || []) addPropMesh(pr, grp, dY);
      }
      for (const pr of unownedProps) addPropMesh(pr, contentGroup, 0.0);
    }
    const demoHasPiano = pianoAudio.bind(loadedProps, meta.robots, meta);
    if (audioBtn) audioBtn.classList.toggle("on", demoHasPiano && pianoAudio.isEnabled());

    // Finalize dynamic sceneBounds, studio grid fade, & shadow frustum for wide galleries & 3.5m+ long walks!
    if (!Number.isFinite(bMinX)) { bMinX = -2.0; bMaxX = 2.0; bMinZ = -0.6; bMaxZ = 0.8; }
    const cx = 0.5 * (bMinX + bMaxX);
    const cz = 0.5 * (bMinZ + bMaxZ);
    const spanX = Math.max(1.5, bMaxX - bMinX);
    const spanZ = Math.max(1.0, bMaxZ - bMinZ);
    sceneBounds = { minX: bMinX, maxX: bMaxX, minZ: bMinZ, maxZ: bMaxZ, cx, cz, spanX, spanZ };

    const maxSpan = Math.max(spanX, spanZ);
    const shHalf = Math.max(4.5, maxSpan * 0.62 + 1.8);
    Object.assign(keyLight.shadow.camera, { left: -shHalf, right: shHalf, top: shHalf, bottom: -shHalf, near: 0.5, far: 36 });
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.position.set(cx + 2.0, Math.max(7.5, shHalf * 1.15), cz + 3.0);
    keyLight.target.position.set(cx, 0.5, cz);
    keyLight.target.updateMatrixWorld();

    gridMat.uniforms.center.value.set(cx, cz);
    gridMat.uniforms.fadeInner.value = Math.max(3.2, maxSpan * 0.62);
    gridMat.uniforms.fadeOuter.value = Math.max(8.5, maxSpan * 1.25 + 2.8);
    controls.maxDistance = Math.max(20.0, maxSpan * 2.8);

    rebuildRobotFilter(meta, isSharedWorld);
    setupDemoDialogue(meta);
    notifyParentDemoReady();
    // Keep 8-robot panoramic grand finale uncluttered on initial load (user/URL can toggle Plan Traj & 6D Axes anytime)
    const defaultOverlayOn = nRobots < 6;
    setTraj(defaultOverlayOn, false);
    setTriads(defaultOverlayOn);
    playFrame = 0;

    if (isChristmas) {
      cinemaActive = true;
      activeCinemaPreset = "wide";
      if (!progressiveReveal) {
        christmasCinema.mount(meta, propMeshesByName);
      }
      christmasCinema.update(0, 0.016, propMeshesByName);
      rebuildCinemaCamButtons();
      if (!keepStage && qsLoad.get("embed") !== "1" && !qsLoad.has("mjCam")) {
        selectCinemaCam("wide", true);
      }
    } else {
      currentMeta = meta;
      camMode = resolveDefaultCam(meta);
      focusCamera("all", false, true);
    }

    if (progressiveReveal) {
      // Let all 12 staggered robots finish rising smoothly onto the parquet deck before launching playback!
      while (activeReveals.length > 0) {
        await nextFrame();
      }
    }

    currentMeta = meta;
    applyFrame(0);
    bootFill.style.width = "100%";
    boot.classList.add("hidden");
    boot.style.display = "none";
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "s2b_hero_ready" }, "*");
      }
    } catch (_) {}
  }

  function getRobotMeta(tag) {
    return ROBOT_META[tag] || {
      name: (tag || "BOT").toUpperCase(),
      full: (tag || "Robot").toUpperCase(),
      color: "#0071e3",
      soft: "rgba(0, 113, 227, 0.10)",
      headDz: 0.72,
    };
  }

  function syncChatChrome() {
    const hasScript = activeScript.length > 0;
    if (chatBtn) {
      chatBtn.style.display = hasScript ? "" : "none";
      chatBtn.classList.toggle("on", showChat && hasScript);
    }
    const drawerVisible = hasScript && showChat;
    chatDrawer.classList.toggle("hidden", !drawerVisible);
    chatDrawer.classList.toggle("collapsed", chatCollapsed);
    chatTitleEl.textContent = chatLang === "zh" ? "Agent 调度代码" : "Agent Dispatch";
    langZhBtn.classList.toggle("on", chatLang === "zh");
    langEnBtn.classList.toggle("on", chatLang === "en");
    chatMinBtn.textContent = chatCollapsed ? "+" : "−";
    chatMinBtn.title = chatCollapsed
      ? (chatLang === "zh" ? "展开调度面板" : "Expand dispatch panel")
      : (chatLang === "zh" ? "收起调度面板" : "Collapse dispatch panel");
    const allTab = chatRosterEl.querySelector('[data-filter="all"]');
    if (allTab) allTab.textContent = chatLang === "zh" ? "全部" : "All";
  }

  function synthesizeDispatchBlocks(meta) {
    const labels = meta.phase_labels || [];
    const fps = meta.fps || 25;
    const robots = (meta.robots || []).map((r) => r.tag);
    if (labels.length === 0 || robots.length === 0) return [];
    const runs = [];
    for (let f = 0; f < labels.length; f++) {
      const lbl = labels[f] || meta.title;
      if (!runs.length || runs[runs.length - 1].lbl !== lbl) {
        runs.push({ lbl, f0: f, f1: f });
      } else {
        runs[runs.length - 1].f1 = f;
      }
    }
    return runs.map((run, idx) => {
      const tStart = run.f0 / fps;
      const tEnd = (run.f1 + 1) / fps;
      const dur = (tEnd - tStart).toFixed(2);
      const low = run.lbl.toLowerCase();
      const safeLbl = run.lbl.replace(/"/g, "'").slice(0, 44);
      let skill = "pose_6d";
      let code = `await team.pose_6d(phase="${safeLbl}", dt=${dur})`;
      if (/clamp|wrap|grasp|grip|release|open-palm|pinch|finger/.test(low)) {
        skill = "hand_synergy";
        const mode = /release/.test(low) ? "open" : (/wrap|pinch/.test(low) ? "power_wrap" : "clamp");
        code = `await team.hand_synergy(mode="${mode}", dt=${dur})`;
      } else if (/walk|stride|turn|pivot|carry/.test(low)) {
        skill = "walk_6d";
        code = `await team.walk_6d(phase="${safeLbl}", dt=${dur})`;
      } else if (/kneel|crouch|squat/.test(low)) {
        skill = "kneel_6d";
        code = `await team.kneel_6d(phase="${safeLbl}", dt=${dur})`;
      } else if (/kick|pedal/.test(low)) {
        skill = /pedal/.test(low) ? "foot_pedal" : "foot_kick";
        code = `await team.${skill}(zmp_preview=True, dt=${dur})`;
      } else if (/step|climb|threshold|podium/.test(low)) {
        skill = "step_climb";
        code = `await team.step_climb(ankle_comp=True, dt=${dur})`;
      } else if (/door|pull/.test(low)) {
        skill = "door_arc";
        code = `await team.door_arc(phase="${safeLbl}", dt=${dur})`;
      } else if (/push|crate/.test(low)) {
        skill = "brace_push";
        code = `await team.brace_push(phase="${safeLbl}", dt=${dur})`;
      } else if (/stand|settle|ready|upright/.test(low)) {
        skill = "stand_settle";
        code = `await team.stand_settle(dt=${dur})`;
      }
      const cmds = {};
      for (const tag of robots) {
        cmds[tag] = { skill, zh: run.lbl, en: run.lbl };
      }
      return {
        tStart,
        tEnd,
        robots,
        comment_zh: `Phase ${idx + 1}: ${run.lbl}`,
        comment_en: `Phase ${idx + 1}: ${run.lbl}`,
        lines: [{ robot: "all", code }],
        cmds,
      };
    });
  }

  function renderAgentFilterTabs(robots) {
    chatRosterEl.innerHTML = "";
    const isMulti = robots.length > 4;
    chatRosterEl.classList.toggle("multi", isMulti);
    const allTab = document.createElement("button");
    allTab.type = "button";
    allTab.className = "filterTab" + (agentFilter === "all" ? " on" : "");
    allTab.dataset.filter = "all";
    allTab.textContent = chatLang === "zh" ? "全部" : "All";
    allTab.addEventListener("click", () => {
      agentFilter = "all";
      renderAgentFilterTabs(robots);
      lastChatRenderSig = "";
      lastExecBlockIdx = -1;
      if (currentMeta) updateDialogue(playFrame / currentMeta.fps);
    });
    chatRosterEl.appendChild(allTab);

    for (const rm of robots) {
      const info = getRobotMeta(rm.tag);
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "filterTab" + (agentFilter === rm.tag ? " on" : "");
      tab.dataset.filter = rm.tag;
      tab.style.setProperty("--tab-color", info.color);
      tab.style.setProperty("--tab-border", hexAlpha(info.color, 0.30));
      tab.title = info.full;
      tab.innerHTML = `<span class="fDot"></span><span>${isMulti ? (info.short || info.name) : info.name}</span>`;
      tab.addEventListener("click", () => {
        agentFilter = rm.tag;
        renderAgentFilterTabs(robots);
        lastChatRenderSig = "";
        lastExecBlockIdx = -1;
        if (currentMeta) updateDialogue(playFrame / currentMeta.fps);
      });
      chatRosterEl.appendChild(tab);
    }

    const dsl = document.createElement("span");
    dsl.className = "dslBadge";
    dsl.textContent = robots.length >= 4 ? "DSL" : "Skill DSL";
    dsl.title = "SparseToBody Skill Dispatch DSL";
    chatRosterEl.appendChild(dsl);
  }

  function setupDemoDialogue(meta) {
    const nativeBlocks = DEMO_DISPATCH[meta.demo_id] || null;
    activeScript = nativeBlocks || synthesizeDispatchBlocks(meta);
    if (urlAgentOverride !== null) {
      showChat = urlAgentOverride;
    } else {
      showChat = activeScript.length > 0;
    }
    headBubblesDiv.innerHTML = "";
    headBubbleMap.clear();
    lastChatRenderSig = "";
    lastExecBlockIdx = -1;

    const robots = meta.robots || [];
    if (agentFilter !== "all" && !robots.some((r) => r.tag === agentFilter)) {
      agentFilter = "all";
    }
    renderAgentFilterTabs(robots);

    // Pre-create one floating received-command bubble per robot
    const isCompactBubbles = robots.length >= 6;
    for (const rm of robots) {
      const info = getRobotMeta(rm.tag);
      const el = document.createElement("div");
      el.className = "headBubble hidden" + (isCompactBubbles ? " compact" : "");
      el.style.setProperty("--r-color", info.color);
      el.style.setProperty("--r-soft", info.soft);
      el.style.setProperty("--r-border", hexAlpha(info.color, 0.34));
      el.innerHTML =
        `<div class="hbMeta"><span class="hbDot"></span><span class="hbName">${isCompactBubbles ? (info.short || info.name) : info.name}</span><span class="hbBadge"></span><span class="hbSkill"></span></div>` +
        `<div class="hbText"></div>` +
        `<div class="cmdTail"></div>`;
      headBubblesDiv.appendChild(el);
      headBubbleMap.set(rm.tag, {
        el,
        compact: isCompactBubbles,
        badgeEl: el.querySelector(".hbBadge"),
        skillEl: el.querySelector(".hbSkill"),
        textEl: el.querySelector(".hbText"),
        activeEntry: null,
      });
    }
    syncChatChrome();
  }

  function updateDialogue(tSec) {
    if (activeScript.length === 0) return;
    const eps = 1e-3;
    let execIdx = -1;
    for (let i = 0; i < activeScript.length; i++) {
      const b = activeScript[i];
      if (tSec + eps >= b.tStart && tSec <= b.tEnd + eps) {
        execIdx = i;
        break;
      }
    }
    if (execIdx === -1) {
      execIdx = tSec < activeScript[0].tStart ? 0 : activeScript.length - 1;
    }

    const sig = `${chatLang}|${agentFilter}|${execIdx}`;
    if (sig === lastChatRenderSig) return;
    lastChatRenderSig = sig;
    const execBlock = activeScript[execIdx];

    // 1. Update Layer B (Right-Side Light-Xcode Agent Dispatch Code Panel)
    chatBodyEl.innerHTML = "";
    let activeDomEl = null;
    for (let i = 0; i < activeScript.length; i++) {
      const b = activeScript[i];
      if (agentFilter !== "all" && !(b.robots || []).includes(agentFilter)) continue;

      const state = i < execIdx ? "done" : (i === execIdx ? "exec" : "wait");
      const card = document.createElement("div");
      card.className = `codeBlock ${state}`;
      const timeStr = `${b.tStart.toFixed(1)}s`;
      const statusHtml =
        state === "exec" ? '<span class="codeStatus exec">EXEC</span>' :
        state === "done" ? '<span class="codeStatus done">✓ DONE</span>' :
                           '<span class="codeStatus wait">WAIT</span>';

      const targetRobots = (b.robots || []).filter((r) => agentFilter === "all" || r === agentFilter);
      const compactPills = (b.robots || []).length > 4 && agentFilter === "all";
      const pillsHtml = compactPills
        ? `<span class="codeRobotPill" style="--r-color:#0071e3;--r-soft:rgba(0,113,227,0.10)"><span class="rDot"></span>${targetRobots.length} Robots</span>`
        : targetRobots.map((tag) => {
            const info = getRobotMeta(tag);
            return `<span class="codeRobotPill" style="--r-color:${info.color};--r-soft:${info.soft}"><span class="rDot"></span>${info.name}</span>`;
          }).join("");

      const commentText = cleanUiText(chatLang === "zh" ? (b.comment_zh || b.comment_en) : (b.comment_en || b.comment_zh));
      const linesHtml = (b.lines || []).map((ln) => {
        const matchesFilter = agentFilter === "all" || ln.robot === "all" || ln.robot === agentFilter ||
          ln.code.includes(`${agentFilter}.`);
        return `<span class="codeLine${matchesFilter ? "" : " mutedLine"}">${highlightDslLine(ln.code)}</span>`;
      }).join("");

      card.innerHTML =
        `<div class="codeBlockHead">` +
          `<span class="codeTime">${timeStr}</span>` +
          `<span class="codeRobots">${pillsHtml}</span>` +
          statusHtml +
        `</div>` +
        `<div class="codeComment"># ${escapeHtml(commentText)}</div>` +
        `<pre class="codePre">${linesHtml}</pre>`;

      card.title = chatLang === "zh" ? `点击跳转到 ${timeStr}` : `Jump to ${timeStr}`;
      card.addEventListener("click", () => {
        if (!currentMeta) return;
        playFrame = Math.min(currentMeta.num_frames - 1, Math.max(0, b.tStart * currentMeta.fps + 1));
        applyFrame(playFrame);
      });
      chatBodyEl.appendChild(card);
      if (state === "exec") activeDomEl = card;
    }

    if (activeDomEl && execIdx !== lastExecBlockIdx) {
      const targetScroll = Math.max(0, activeDomEl.offsetTop - Math.round(chatBodyEl.clientHeight * 0.25));
      chatBodyEl.scrollTop = targetScroll;
    }
    lastExecBlockIdx = execIdx;

    // 2. Update Layer A (Floating 3D-Projected Per-Robot Received Command Bubbles — zero blink-out gaps!)
    const cmdBadgeText = chatLang === "zh" ? "指令" : "CMD";
    const fallbackCmd = {
      skill: "stand_settle",
      zh: "保持平衡待命，等待下一条协同指令",
      en: "Hold balanced stance; await next dispatch",
    };
    for (const [tag, rec] of headBubbleMap.entries()) {
      const cmd = execBlock?.cmds?.[tag] || fallbackCmd;
      rec.activeEntry = cmd;
      const isDimmed = agentFilter !== "all" && agentFilter !== tag;
      rec.el.className = "headBubble" + (rec.compact ? " compact" : "") + (isDimmed ? " dimmed" : "");
      rec.badgeEl.textContent = cmdBadgeText;
      rec.skillEl.textContent = cmd.skill || "";
      rec.textEl.textContent = cleanUiText(cmd[chatLang] || cmd.en || cmd.zh);
    }
  }

  function updateHeadBubblePositions() {
    if (
      !showChat ||
      activeScript.length === 0 ||
      camMode.startsWith("clasp") ||
      document.body.classList.contains("hide-hud")
    ) {
      headBubblesDiv.style.display = "none";
      return;
    }
    headBubblesDiv.style.display = "block";
    // Ensure Three.js world matrices reflect the exact current frame pose before projecting true head crown!
    outerRoot.updateMatrixWorld(true);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const drawerOpen = !chatDrawer.classList.contains("hidden") && !chatCollapsed;
    const rightReserve = drawerOpen ? (chatDrawer.offsetWidth + 32) : 18;
    const placed = [];

    for (const r of loadedRobots) {
      const rec = headBubbleMap.get(r.tag);
      if (!rec || !rec.activeEntry) continue;
      if (r.headMesh) {
        // Real-time 3D world position of the robot's actual moving/tilted head crown!
        tmpV.copy(r.headCrownLocal);
        r.headMesh.localToWorld(tmpV);
        tmpV.y += 0.085;
      } else {
        const info = getRobotMeta(r.tag);
        tmpV.set(r.curThreeX, (r.curThreeY ?? r.pelvis_z) + info.headDz + 0.16, r.curThreeZ);
      }
      tmpV.project(camera);
      if (tmpV.z > 1) {
        rec.el.style.visibility = "hidden";
        continue;
      }
      rec.el.style.visibility = "visible";
      const bw = rec.el.offsetWidth || 210;
      const bh = rec.el.offsetHeight || 58;
      const rawX = (tmpV.x * 0.5 + 0.5) * w;
      const rawY = (-tmpV.y * 0.5 + 0.5) * h;
      const minX = 16 + bw * 0.5;
      const maxX = Math.max(minX + 6, w - rightReserve - bw * 0.5);
      const clampedX = Math.max(minX, Math.min(maxX, rawX));
      // Center corridor between #topLeft row-2 and #topRight only has #topLeft row-1 (~52px high)
      const inCenterCorridor = (clampedX - bw * 0.5 > 470) && (clampedX + bw * 0.5 < w - 415);
      const topSafe = inCenterCorridor ? 58 : 92;
      const minY = topSafe + bh + 14;
      const maxY = h - 108;

      placed.push({
        rec,
        bw,
        bh,
        minX,
        maxX,
        minY,
        maxY,
        rawX,
        sx: clampedX,
        sy: Math.max(minY, Math.min(maxY, rawY)),
      });
    }

    // Gentle anti-overlap pass ONLY when two active bubbles actually collide in screen space
    placed.sort((a, b) => a.rawX - b.rawX);
    const padGap = loadedRobots.length >= 6 ? 6 : 10;
    const iters = loadedRobots.length >= 6 ? 6 : 4;
    for (let iter = 0; iter < iters; iter++) {
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          const a = placed[i];
          const b = placed[j];
          const acy = a.sy - a.bh * 0.5 - 14;
          const bcy = b.sy - b.bh * 0.5 - 14;
          const dx = b.sx - a.sx;
          const dy = bcy - acy;
          const needX = (a.bw + b.bw) * 0.5 + padGap;
          const needY = (a.bh + b.bh) * 0.5 + padGap;
          if (Math.abs(dx) < needX && Math.abs(dy) < needY) {
            const pushX = (needX - Math.abs(dx)) * 0.51;
            a.sx = Math.max(a.minX, Math.min(a.maxX, a.sx - pushX));
            b.sx = Math.max(b.minX, Math.min(b.maxX, b.sx + pushX));
            if (Math.abs(b.sx - a.sx) < needX) {
              const liftY = needY - Math.abs(dy);
              if (a.sy <= b.sy) {
                a.sy = Math.max(a.minY, a.sy - liftY);
              } else {
                b.sy = Math.max(b.minY, b.sy - liftY);
              }
            }
          }
        }
      }
    }

    for (const it of placed) {
      it.rec.el.style.left = `${it.sx.toFixed(1)}px`;
      it.rec.el.style.top = `${it.sy.toFixed(1)}px`;
    }
  }

  const robotSeg = document.getElementById("robotSeg");
  function rebuildRobotFilter(meta, isSharedWorld) {
    robotSeg.innerHTML = "";
    const n = (meta.robots || []).length;
    const allBtn = document.createElement("button");
    allBtn.className = "segBtn on";
    allBtn.dataset.focus = "all";
    allBtn.textContent = isSharedWorld ? (n >= 3 ? "Team" : "All") : `All ${n}`;
    allBtn.title = isSharedWorld ? `Full ${n}-robot shared-world overview (0)` : `All ${n} embodiments (0)`;
    robotSeg.appendChild(allBtn);

    for (const rm of meta.robots || []) {
      const info = ROBOT_LABELS[rm.tag] || { short: rm.tag.toUpperCase(), title: rm.short_name || rm.tag };
      const b = document.createElement("button");
      b.className = "segBtn";
      b.dataset.focus = rm.tag;
      b.textContent = info.short;
      b.title = info.title;
      robotSeg.appendChild(b);
    }

    robotSeg.querySelectorAll(".segBtn").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.focus === "all" && cinemaActive) {
          selectCinemaCam(activeCinemaPreset || "wide", false);
          return;
        }
        if (b.dataset.focus === "all" && camMode !== "rear_34" && camMode !== "rear") {
          camMode = resolveDefaultCam(currentMeta);
          syncCamButtons();
        }
        focusCamera(b.dataset.focus, false);
      });
    });
  }

  const tmpQ = new THREE.Quaternion();
  const tmpV = new THREE.Vector3();

  function applyFrame(frameFloat) {
    if (!currentMeta) return;
    const T = currentMeta.num_frames;
    const f0 = Math.floor(frameFloat) % T;
    const f1 = (f0 + 1) % T;
    const alpha = frameFloat - Math.floor(frameFloat);

    for (const r of loadedRobots) {
      const nG = r.nGeoms;
      const base0 = f0 * nG * 7;
      const base1 = f1 * nG * 7;
      for (let i = 0; i < nG; i++) {
        const o0 = base0 + i * 7;
        const o1 = base1 + i * 7;
        const m = r.meshes[i];
        m.position.set(
          r.traj[o0] + (r.traj[o1] - r.traj[o0]) * alpha,
          r.traj[o0 + 1] + (r.traj[o1 + 1] - r.traj[o0 + 1]) * alpha,
          r.traj[o0 + 2] + (r.traj[o1 + 2] - r.traj[o0 + 2]) * alpha
        );
        lerpQuatWxyz(r.traj, o0 + 3, r.traj, o1 + 3, alpha, m.quaternion);
      }

      // Update 6D reference keypoint triads (show exact 6D target position + XYZ orientation!)
      if (r.refKp) {
        const r0 = f0 * 42;
        const r1 = f1 * 42;
        for (let k = 0; k < 6; k++) {
          const ko0 = r0 + k * 7;
          const ko1 = r1 + k * 7;
          const tr = r.triads[k];
          tr.position.set(
            r.refKp[ko0] + (r.refKp[ko1] - r.refKp[ko0]) * alpha,
            r.refKp[ko0 + 1] + (r.refKp[ko1 + 1] - r.refKp[ko0 + 1]) * alpha,
            r.refKp[ko0 + 2] + (r.refKp[ko1 + 2] - r.refKp[ko0 + 2]) * alpha
          );
          lerpQuatWxyz(r.refKp, ko0 + 3, r.refKp, ko1 + 3, alpha, tr.quaternion);
        }

        // Update dynamic lookahead horizon beads on planned 6D curves
        if (showTraj && r.trajLookahead) {
          for (const lh of r.trajLookahead) {
            const k = lh.kpIdx;
            for (let b = 0; b < lh.beads.length; b++) {
              const tf = Math.min(T - 1, f0 + (b + 1) * 2);
              const ko = tf * 42 + k * 7;
              lh.beads[b].position.set(r.refKp[ko], r.refKp[ko + 1], r.refKp[ko + 2]);
            }
          }
        }
      }

      // Floor soft shadow tracks pelvis XY (MuJoCo X->Three Z, MuJoCo Y+deltaY->Three X, MuJoCo Z->Three Y)
      const p0 = f0 * 3, p1 = f1 * 3;
      const mx = r.pelvis[p0] + (r.pelvis[p1] - r.pelvis[p0]) * alpha;
      const my = r.pelvis[p0 + 1] + (r.pelvis[p1 + 1] - r.pelvis[p0 + 1]) * alpha;
      const mz = r.pelvis[p0 + 2] + (r.pelvis[p1 + 2] - r.pelvis[p0 + 2]) * alpha;
      r.curThreeX = my + (r.deltaY || 0);
      r.curThreeY = mz;
      r.curThreeZ = mx;
      r.shPlane.position.set(r.curThreeX, 0.0012, r.curThreeZ);
    }

    for (const p of loadedProps) {
      if (!p.poseArr) continue;
      const o0 = f0 * 7, o1 = f1 * 7;
      p.mesh.position.set(
        p.poseArr[o0] + (p.poseArr[o1] - p.poseArr[o0]) * alpha,
        p.poseArr[o0 + 1] + (p.poseArr[o1 + 1] - p.poseArr[o0 + 1]) * alpha,
        p.poseArr[o0 + 2] + (p.poseArr[o1 + 2] - p.poseArr[o0 + 2]) * alpha
      );
      lerpQuatWxyz(p.poseArr, o0 + 3, p.poseArr, o1 + 3, alpha, p.mesh.quaternion);
    }

    scrubber.value = String(frameFloat);
    const tSec = frameFloat / currentMeta.fps;
    frameLabel.textContent = `${tSec.toFixed(1)}s`;
    updateDialogue(tSec);
    if (pianoAudio.hasPiano()) {
      pianoAudio.update(frameFloat, playing, focusTag);
    }
    if (cinemaActive) {
      christmasCinema.update(tSec, 0.016, propMeshesByName);
    }
  }

  function updateFloorLabels() {
    if (!showLabels || camMode.startsWith("clasp")) {
      floorLabelsDiv.style.display = "none";
      return;
    }
    floorLabelsDiv.style.display = "block";
    const w = window.innerWidth, h = window.innerHeight;
    const isSideProfile = loadedRobots.length <= 2 &&
      Math.abs(camera.position.x - sceneBounds.cx) > Math.abs(camera.position.z - sceneBounds.cz) * 1.2;
    let teamX = 0, teamZ = 0;
    if (currentSharedWorld && loadedRobots.length >= 3) {
      for (const r of loadedRobots) { teamX += r.shPlane.position.x; teamZ += r.shPlane.position.z; }
      teamX /= loadedRobots.length;
      teamZ /= loadedRobots.length;
    }
    const placed = [];
    for (const r of loadedRobots) {
      if (isSideProfile) {
        const xOff = camera.position.x >= r.shPlane.position.x ? 0.32 : -0.32;
        tmpV.set(r.shPlane.position.x + xOff, 0.02, r.shPlane.position.z);
      } else if (currentSharedWorld && loadedRobots.length >= 3) {
        const dx = r.shPlane.position.x - teamX;
        const dz = r.shPlane.position.z - teamZ;
        const dlen = Math.hypot(dx, dz) || 1.0;
        tmpV.set(r.shPlane.position.x + (dx / dlen) * 0.36, 0.02, r.shPlane.position.z + (dz / dlen) * 0.36);
      } else {
        const zOff = camera.position.z >= r.shPlane.position.z ? 0.42 : -0.45;
        tmpV.set(r.shPlane.position.x, 0.02, r.shPlane.position.z + zOff);
      }
      tmpV.project(camera);
      if (tmpV.z > 1) {
        r.lbl.style.display = "none";
      } else {
        let sx = (tmpV.x * 0.5 + 0.5) * w;
        let sy = Math.min(h - 118, (-tmpV.y * 0.5 + 0.5) * h);
        if (currentSharedWorld && loadedRobots.length >= 3) {
          for (const prev of placed) {
            if (Math.abs(sx - prev.x) < 108 && Math.abs(sy - prev.y) < 28) {
              sy = Math.min(h - 118, prev.y + (sy >= prev.y ? 28 : -28));
            }
          }
          placed.push({ x: sx, y: sy });
        }
        r.lbl.style.display = "block";
        r.lbl.style.left = `${sx}px`;
        r.lbl.style.top = `${sy}px`;
      }
    }
  }

  // UI Bindings
  const trajBtn = document.getElementById("trajBtn");
  const triadBtn = document.getElementById("triadBtn");
  const setTraj = (val, refreshFrame = true) => {
    showTraj = val;
    trajBtn.classList.toggle("on", showTraj);
    loadedRobots.forEach((r) => { if (r.trajGroup) r.trajGroup.visible = showTraj; });
    if (refreshFrame && currentMeta) applyFrame(playFrame);
  };
  const setTriads = (val) => {
    showTriads = val;
    triadBtn.classList.toggle("on", showTriads);
    loadedRobots.forEach((r) => { if (r.triadGroup) r.triadGroup.visible = showTriads; });
  };
  trajBtn.addEventListener("click", () => setTraj(!showTraj));

  angleBtn.addEventListener("click", () => {
    if (hasCustomViewerCamera(currentMeta)) {
      camMode = camMode === "custom" ? "34" : "custom";
    } else {
      camMode = camMode === "34" ? "front" : "34";
    }
    syncCamButtons();
    focusCamera("all", false);
  });
  if (rearBtn) {
    rearBtn.addEventListener("click", () => {
      camMode = (camMode === "rear_34" || camMode === "rear") ? resolveDefaultCam(currentMeta) : "rear_34";
      syncCamButtons();
      focusCamera(focusTag, false);
    });
  }

  triadBtn.addEventListener("click", () => setTriads(!showTriads));
  document.getElementById("handsBtn").addEventListener("click", () => {
    if (loadedRobots.length === 2 && sceneBounds.spanX <= 1.4) {
      applyAll4Camera("clasp", false);
      return;
    }
    focusCamera(focusTag === "all" ? "a3u" : focusTag, true);
  });
  document.getElementById("gridBtn").addEventListener("click", (e) => {
    gridFloor.visible = !gridFloor.visible;
    e.currentTarget.classList.toggle("on", gridFloor.visible);
  });
  document.getElementById("paperBtn").addEventListener("click", (e) => {
    const on = document.body.classList.toggle("pure-white");
    e.currentTarget.classList.toggle("on", on);
    gridFloor.visible = !on;
    document.getElementById("gridBtn").classList.toggle("on", !on);
  });
  document.getElementById("labelsBtn").addEventListener("click", (e) => {
    showLabels = !showLabels;
    e.currentTarget.classList.toggle("on", showLabels);
  });
  document.getElementById("hudBtn").addEventListener("click", (e) => {
    const off = document.body.classList.toggle("hide-hud");
    e.currentTarget.classList.toggle("on", !off);
  });
  if (chatBtn) {
    chatBtn.addEventListener("click", () => {
      if (activeScript.length === 0) return;
      showChat = !showChat;
      syncChatChrome();
      if (showChat && currentMeta) {
        lastChatRenderSig = "";
        updateDialogue(playFrame / currentMeta.fps);
      }
    });
  }
  chatMinBtn.addEventListener("click", () => {
    chatCollapsed = !chatCollapsed;
    syncChatChrome();
  });
  const setChatLang = (lang) => {
    chatLang = lang === "en" ? "en" : "zh";
    syncChatChrome();
    lastChatRenderSig = "";
    if (currentMeta) updateDialogue(playFrame / currentMeta.fps);
  };
  langZhBtn.addEventListener("click", () => setChatLang("zh"));
  langEnBtn.addEventListener("click", () => setChatLang("en"));

  if (audioBtn) {
    audioBtn.addEventListener("click", () => {
      if (!pianoAudio.hasPiano()) return;
      const on = pianoAudio.setEnabled(!pianoAudio.isEnabled());
      audioBtn.classList.toggle("on", on);
    });
  }
  const autoUnlockPiano = () => {
    if (pianoAudio.hasPiano() && pianoAudio.isEnabled()) pianoAudio.unlock();
  };
  window.addEventListener("pointerdown", autoUnlockPiano, { passive: true });
  window.addEventListener("keydown", autoUnlockPiano, { passive: true });
  playBtn.addEventListener("click", () => {
    playing = !playing;
    playBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
    if (playing && pianoAudio.hasPiano() && pianoAudio.isEnabled()) pianoAudio.unlock();
    if (!playing && pianoAudio.hasPiano()) pianoAudio.update(playFrame, false, focusTag);
  });
  document.getElementById("resetBtn").addEventListener("click", () => {
    playFrame = 0; applyFrame(0);
  });
  scrubber.addEventListener("input", () => {
    playing = false;
    playBtn.innerHTML = PLAY_SVG;
    playFrame = Number(scrubber.value);
    applyFrame(playFrame);
  });
  const speeds = [0.5, 1.0, 1.5, 2.0];
  let spIdx = 1;
  document.getElementById("speedBtn").addEventListener("click", (e) => {
    spIdx = (spIdx + 1) % speeds.length;
    speed = speeds[spIdx];
    e.currentTarget.textContent = `${speed.toFixed(1)}×`;
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") { e.preventDefault(); playBtn.click(); }
    else if (e.key === "0") focusCamera("all");
    else if (e.key === "1") focusCamera("g1");
    else if (e.key === "2") focusCamera("rp1");
    else if (e.key === "3") focusCamera("a3u");
    else if (e.key === "4") focusCamera("h2");
    else if (e.key === "t" || e.key === "T") document.getElementById("triadBtn").click();
    else if (e.key === "k" || e.key === "K") trajBtn.click();
    else if (e.key === "c" || e.key === "C") angleBtn.click();
    else if (e.key === "b" || e.key === "B") { if (rearBtn) rearBtn.click(); }
    else if (e.key === "h" || e.key === "H") document.getElementById("handsBtn").click();
    else if (e.key === "g" || e.key === "G") document.getElementById("gridBtn").click();
    else if (e.key === "w" || e.key === "W") document.getElementById("paperBtn").click();
    else if (e.key === "l" || e.key === "L") document.getElementById("labelsBtn").click();
    else if (e.key === "u" || e.key === "U") document.getElementById("hudBtn").click();
    else if (e.key === "s" || e.key === "S") { if (audioBtn && pianoAudio.hasPiano()) audioBtn.click(); }
    else if (e.key === "m" || e.key === "M") { if (chatBtn && activeScript.length > 0) chatBtn.click(); }
    else if (e.key === "r" || e.key === "R") document.getElementById("resetBtn").click();
  });

  controls.addEventListener("start", () => { camGoalPos = null; camGoalTarget = null; });

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.getDrawingBufferSize(gridMat.uniforms.viewport.value);
  });

  // Load demo manifest & wire 2-Tier Categorized Navigation Pane
  const manifest = await fetch("./data/demos.json", { cache: "no-cache" }).then((r) => r.json());
  const catSeg = document.getElementById("catSeg");
  const demoSeg = document.getElementById("demoSeg");

  const enrichedDemos = manifest.demos.map((d) => ({
    ...d,
    ...resolveDemoInfo(d.id, d, d.title),
  }));
  const demosByCat = new Map(CATEGORY_DEFS.map((c) => [c.id, []]));
  for (const d of enrichedDemos) {
    if (!demosByCat.has(d.category)) demosByCat.set(d.category, []);
    demosByCat.get(d.category).push(d);
  }

  const urlDemo = new URLSearchParams(window.location.search).get("demo");
  let activeDemo = enrichedDemos[0];
  if (urlDemo) {
    const found = enrichedDemos.find((d) => d.id === urlDemo);
    if (found) activeDemo = found;
  }
  let activeCatId = activeDemo.category;
  const lastDemoByCat = new Map();
  for (const [cid, list] of demosByCat.entries()) {
    if (list.length > 0) lastDemoByCat.set(cid, list[0]);
  }
  lastDemoByCat.set(activeCatId, activeDemo);

  const renderTaskPills = (catId) => {
    demoSeg.innerHTML = "";
    const list = demosByCat.get(catId) || [];
    for (const d of list) {
      const btn = document.createElement("button");
      btn.className = "segBtn" + (d.id === activeDemo.id ? " on" : "");
      btn.textContent = d.short_label;
      btn.title = d.display_title;
      btn.addEventListener("click", () => {
        if (d.id === activeDemo.id) return;
        activeDemo = d;
        lastDemoByCat.set(catId, d);
        demoSeg.querySelectorAll(".segBtn").forEach((x) => x.classList.remove("on"));
        btn.classList.add("on");
        loadDemo(d.json);
      });
      demoSeg.appendChild(btn);
    }
  };

  const renderCategoryTabs = () => {
    catSeg.innerHTML = "";
    for (const c of CATEGORY_DEFS) {
      const list = demosByCat.get(c.id) || [];
      if (list.length === 0) continue;
      const btn = document.createElement("button");
      btn.className = "segBtn" + (c.id === activeCatId ? " on" : "");
      btn.dataset.cat = c.id;
      const labelHtml = c.lines
        ? `<span class="catLabel"><span>${c.lines[0]}</span><span>${c.lines[1]}</span></span>`
        : `<span class="catLabel"><span>${c.label}</span></span>`;
      btn.innerHTML = `${labelHtml}<span class="catCount">${list.length}</span>`;
      btn.addEventListener("click", () => {
        if (c.id === activeCatId) return;
        activeCatId = c.id;
        catSeg.querySelectorAll(".segBtn").forEach((x) => x.classList.toggle("on", x.dataset.cat === activeCatId));
        const targetDemo = lastDemoByCat.get(c.id) || list[0];
        activeDemo = targetDemo;
        renderTaskPills(activeCatId);
        loadDemo(targetDemo.json);
      });
      catSeg.appendChild(btn);
    }
  };

  renderCategoryTabs();
  renderTaskPills(activeCatId);

  // Start live render loop IMMEDIATELY so the empty 3D Christmas stage is alive & orbitable while assets stream!
  let lastTs = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (activeReveals.length > 0) {
      stepReveals(now);
    }
    if (playing && currentMeta) {
      playFrame = (playFrame + dt * currentMeta.fps * speed) % currentMeta.num_frames;
      applyFrame(playFrame);
    }
    if (cinemaActive) {
      christmasCinema.update(now * 0.001, dt, propMeshesByName);
    }
    if (camGoalPos && camGoalTarget) {
      camera.position.lerp(camGoalPos, 0.12);
      controls.target.lerp(camGoalTarget, 0.12);
      if (camera.position.distanceTo(camGoalPos) < 0.01) {
        camGoalPos = null; camGoalTarget = null;
      }
    }
    controls.update();
    if (!cinemaActive) {
      for (const [light, offset] of lightOffsets) {
        light.target.position.copy(controls.target);
        light.position.copy(controls.target).add(offset);
      }
    }
    updateFloorLabels();
    updateHeadBubblePositions();
    renderer.render(scene, camera);
  }

  // Allow URL query ?frame=N&cam=34|rear_34|rear|front|side&focus=g1&triads=1&paper=1&lang=zh|en&agent=0|1&agentRobot=g1 for deterministic screenshots
  const qs = new URLSearchParams(window.location.search);
  if (qs.get("lang") === "en" || qs.get("lang") === "zh") chatLang = qs.get("lang");
  if (qs.has("agent")) urlAgentOverride = qs.get("agent") !== "0";
  else if (qs.has("chat")) urlAgentOverride = qs.get("chat") !== "0";
  if (qs.get("agentRobot")) agentFilter = qs.get("agentRobot");
  if (qs.get("chatCollapsed") === "1") chatCollapsed = true;

  // Apply backdrop, grid, camera, and procedural empty Christmas stage BEFORE downloading the binary!
  if (qs.get("paper") === "1") document.getElementById("paperBtn").click();
  if (qs.get("grid") === "0") {
    gridFloor.visible = false;
    document.getElementById("gridBtn").classList.remove("on");
  }
  if (qs.get("audio") === "0") {
    pianoAudio.setEnabled(false);
    if (audioBtn) audioBtn.classList.remove("on");
  }
  if (qs.has("mjCam") && qs.get("embed") !== "1") {
    const nums = qs.get("mjCam").split(",").map(Number);
    if (nums.length === 6 && nums.every(Number.isFinite)) {
      setCameraGoal(new THREE.Vector3(nums[1], nums[2], nums[0]), new THREE.Vector3(nums[4], nums[5], nums[3]), true);
    }
  }
  if (activeDemo.id === "part3_christmas_party") {
    christmasCinema.mountStageOnly();
    cinemaActive = true;
    activeCinemaPreset = "wide";
    if (!qs.has("mjCam") && qs.get("embed") !== "1") {
      selectCinemaCam(qs.get("cinemaCam") || "wide", true);
    }
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "s2b_hero_stage_live" }, "*");
      }
    } catch (_) {}
  }
  requestAnimationFrame(animate);

  const initialJson =
    (qs.get("lite") === "1" && activeDemo.id === "part3_christmas_party")
      ? "./data/part3_christmas_party_hero.json"
      : activeDemo.json;
  await loadDemo(initialJson);
  if (qs.has("traj")) setTraj(qs.get("traj") !== "0");
  if (qs.has("triads")) setTriads(qs.get("triads") !== "0");
  if (qs.has("frame")) {
    playing = false;
    playBtn.innerHTML = PLAY_SVG;
    playFrame = Number(qs.get("frame"));
    applyFrame(playFrame);
  }
  const snapCam = qs.has("frame");
  if (qs.has("cam")) {
    const c = qs.get("cam");
    camMode = c === "rear34" ? "rear_34" : (c === "front_34" ? "34" : c);
    syncCamButtons();
  }
  if (qs.has("mjCam") && qs.get("embed") !== "1") {
    const nums = qs.get("mjCam").split(",").map(Number);
    if (nums.length === 6 && nums.every(Number.isFinite)) {
      setCameraGoal(new THREE.Vector3(nums[1], nums[2], nums[0]), new THREE.Vector3(nums[4], nums[5], nums[3]), true);
    }
  } else if (qs.has("focus")) {
    focusCamera(qs.get("focus"), qs.get("hands") === "1", snapCam);
  } else if (cinemaActive && !qs.has("cam") && qs.get("embed") !== "1" && !qs.has("mjCam")) {
    selectCinemaCam(qs.get("cinemaCam") || "wide", snapCam);
  } else if (!cinemaActive && qs.get("embed") !== "1") {
    applyAll4Camera(camMode, snapCam);
  }

  // Read-only state accessor for teaser.html live +/-1s command chat-bubble popups (no-op on main studio)
  window.__SPARSETOBODY_CAM__.getTeaserState = () => {
    const fps = currentMeta?.fps || 25;
    const tSec = currentMeta ? (playFrame / fps) : 0;
    outerRoot.updateMatrixWorld(true);
    camera.updateMatrixWorld();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const heads = {};
    for (const r of loadedRobots) {
      if (r.headMesh) {
        tmpV.copy(r.headCrownLocal);
        r.headMesh.localToWorld(tmpV);
        tmpV.y += 0.04;
      } else {
        const info = getRobotMeta(r.tag);
        tmpV.set(r.curThreeX, (r.curThreeY ?? r.pelvis_z) + info.headDz + 0.12, r.curThreeZ);
      }
      tmpV.project(camera);
      if (tmpV.z <= 1) {
        heads[r.tag] = {
          x: (tmpV.x * 0.5 + 0.5) * w,
          y: (-tmpV.y * 0.5 + 0.5) * h,
        };
      }
    }
    return {
      tSec,
      playFrame,
      activeScript,
      heads,
      getRobotMeta,
      highlightDslLine,
      hexAlpha,
    };
  };
}

main().catch((err) => {
  console.error(err);
  document.getElementById("bootMsg").textContent = "Error: " + err.message;
});
