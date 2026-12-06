import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { RoomEnvironment } from "./vendor/RoomEnvironment.js";
import { TransformControls } from "./vendor/TransformControls.js";

const PAUSE_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">' +
  '<rect x="3" y="2" width="3.6" height="12" rx="1.2"/>' +
  '<rect x="9.4" y="2" width="3.6" height="12" rx="1.2"/>' +
  "</svg>";

const PLAY_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">' +
  '<path d="M4.2 2.3 13 8l-8.8 5.7Z"/>' +
  "</svg>";

const WS_URL = (() => {
  const q = new URLSearchParams(window.location.search);
  if (q.get("ws")) return q.get("ws");
  const host = window.location.hostname || "127.0.0.1";
  const isLocal = /^(localhost|127\.0\.0\.1)$/.test(host);
  const cfgWs = (window.SPARSETOBODY_CONFIG || {}).liveWsUrl;
  if (!isLocal && cfgWs) return cfgWs;
  return `ws://${host}:8097`;
})();

// Exact proper rotation Q_M2T = Ry(-pi/2) * Rx(-pi/2):
// MuJoCo Z-up (+X forward, +Y left, +Z up) <-> Three.js Y-up (+Z toward camera, +X right, +Y up)
const Q_M2T = new THREE.Quaternion()
  .setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2)
  .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
const Q_T2M = Q_M2T.clone().invert();
const _qTmp = new THREE.Quaternion();

function mjToThree(mx, my, mz, out = new THREE.Vector3()) {
  return out.set(my, mz, mx);
}

function threeToMj(v) {
  return [v.z, v.x, v.y];
}

// Exact 6D frame orientation conversion: MuJoCo wxyz <-> Three.js world Quaternion
function mjQuatToThree(qw, qx, qy, qz, out = new THREE.Quaternion()) {
  _qTmp.set(qx, qy, qz, qw).normalize();
  return out.copy(Q_M2T).multiply(_qTmp);
}

function threeQuatToMjWxyz(qThree) {
  const qm = _qTmp.copy(Q_T2M).multiply(qThree).normalize();
  return [qm.w, qm.x, qm.y, qm.z];
}

// Create a minimalist 6D pose beacon (sleek colored dot + optional cone-less hairline RGB orientation ticks)
function make6DBeacon(dotHex, radius = 0.018, axisLen = 0.068, isOcta = false, withAxes = true) {
  const group = new THREE.Group();
  const geo = isOcta ? new THREE.OctahedronGeometry(radius, 1) : new THREE.SphereGeometry(radius, 18, 14);
  const dot = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      color: dotHex,
      roughness: 0.26,
      metalness: 0.0,
      emissive: dotHex,
      emissiveIntensity: isOcta ? 0.32 : 0.20,
      transparent: true,
      opacity: isOcta ? 0.96 : 0.90,
      depthTest: false,
    })
  );
  dot.renderOrder = 22;
  group.add(dot);

  let axesGroup = null;
  if (withAxes) {
    axesGroup = new THREE.Group();
    const makeTick = (color, dirVec, rotEuler) => {
      const cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0023, 0.0023, axisLen, 8),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.78 })
      );
      cyl.position.copy(dirVec).multiplyScalar(axisLen * 0.5);
      cyl.rotation.set(rotEuler[0], rotEuler[1], rotEuler[2]);
      cyl.renderOrder = 21;
      return cyl;
    };
    // Local MuJoCo +X Red (forward/fingers), +Y Green (left/palm), +Z Blue (up/thumb) — clean cone-less hairlines
    axesGroup.add(makeTick(0xef4444, new THREE.Vector3(1, 0, 0), [0, 0, -Math.PI / 2]));
    axesGroup.add(makeTick(0x22c55e, new THREE.Vector3(0, 1, 0), [0, 0, 0]));
    axesGroup.add(makeTick(0x3b82f6, new THREE.Vector3(0, 0, 1), [Math.PI / 2, 0, 0]));
    group.add(axesGroup);
  }
  group.userData.axesGroup = axesGroup;
  group.userData.hitMesh = dot;
  return group;
}

// Crisp X/Y/Z axis-tip badge sprite for the dark-glass Blender HUD orb
function makeAxisLetterSprite(letter, colorCss) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.font = "700 40px Inter, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = colorCss;
  ctx.fillText(letter, 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
  );
  sp.scale.set(0.24, 0.24, 1);
  sp.renderOrder = 30;
  return sp;
}

// Prune & upgrade Three.js TransformControls into a high-contrast dark-glass Blender 6-DoF Move+Rotate gizmo:
// - Translate: thick smooth single-ended +X/+Y/+Z arrows in Apple Pro Vivid RGB + sleek pickers
// - Rotate: thick smooth 3 nested RGB arcs only (no giant yellow E ring or XYZE trackball sphere!)
function customizeUnifiedGizmos(tcMove, tcRot) {
  const PRO_RGB = { X: 0xff453a, Y: 0x32d74b, Z: 0x38a3ff };
  const makeVividMat = (hex, opacity = 0.98) => {
    const m = new THREE.MeshBasicMaterial({
      color: hex, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    });
    m._color = m.color.clone();
    m._opacity = opacity;
    return m;
  };

  // Rebuild translate X/Y/Z visual meshes with crisp thicker smooth shafts + arrowheads (single-ended!)
  const gTrans = tcMove._gizmo.gizmo.translate;
  for (const ch of [...gTrans.children]) {
    if (["X", "Y", "Z"].includes(ch.name)) {
      gTrans.remove(ch);
    } else if (["XY", "YZ", "XZ"].includes(ch.name)) {
      const hex = ch.name === "YZ" ? PRO_RGB.X : ch.name === "XZ" ? PRO_RGB.Y : PRO_RGB.Z;
      ch.material = makeVividMat(hex, 0.34);
    } else if (ch.name === "XYZ") {
      ch.material = makeVividMat(0xffffff, 0.28);
    }
  }
  const bakeMesh = (geo, mat, pos, rot, name) => {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.updateMatrix();
    const g = geo.clone();
    g.applyMatrix4(m.matrix);
    m.geometry = g;
    m.position.set(0, 0, 0);
    m.rotation.set(0, 0, 0);
    m.name = name;
    m.renderOrder = Infinity;
    return m;
  };
  for (const [name, tipPos, shaftPos, rot] of [
    ["X", [0.50, 0, 0], [0.25, 0, 0], [0, 0, -Math.PI / 2]],
    ["Y", [0, 0.50, 0], [0, 0.25, 0], [0, 0, 0]],
    ["Z", [0, 0, 0.50], [0, 0, 0.25], [Math.PI / 2, 0, 0]],
  ]) {
    const shaftGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.50, 12);
    const coneGeo = new THREE.CylinderGeometry(0, 0.050, 0.135, 16);
    coneGeo.translate(0, 0.0675, 0);
    gTrans.add(bakeMesh(shaftGeo, makeVividMat(PRO_RGB[name], 0.98), shaftPos, rot, name));
    gTrans.add(bakeMesh(coneGeo, makeVividMat(PRO_RGB[name], 0.98), tipPos, rot, name));
  }

  // Sleek positive-only pickers for +X/+Y/+Z arrows so they never swallow adjacent rotation arcs
  const pTrans = tcMove._gizmo.picker.translate;
  for (const ch of [...pTrans.children]) {
    if (["X", "Y", "Z"].includes(ch.name)) pTrans.remove(ch);
  }
  const invMat = new THREE.MeshBasicMaterial({ visible: false });
  for (const [name, pos, rot] of [
    ["X", [0.32, 0, 0], [0, 0, -Math.PI / 2]],
    ["Y", [0, 0.32, 0], [0, 0, 0]],
    ["Z", [0, 0, 0.32], [Math.PI / 2, 0, 0]],
  ]) {
    pTrans.add(bakeMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.64, 8), invMat, pos, rot, name));
  }

  // Rebuild Rotate gizmo: strip E & XYZE, upgrade X/Y/Z arcs to thicker smooth vivid RGB tubes!
  const gRot = tcRot._gizmo.gizmo.rotate;
  for (const ch of [...gRot.children]) gRot.remove(ch);
  const makeArcGeo = () => {
    const g = new THREE.TorusGeometry(0.5, 0.018, 12, 64, Math.PI);
    g.rotateY(Math.PI / 2);
    g.rotateX(Math.PI / 2);
    return g;
  };
  for (const [name, rot] of [
    ["X", [0, 0, 0]],
    ["Y", [0, 0, -Math.PI / 2]],
    ["Z", [0, Math.PI / 2, 0]],
  ]) {
    gRot.add(bakeMesh(makeArcGeo(), makeVividMat(PRO_RGB[name], 0.96), null, rot, name));
  }
  for (const ch of [...tcRot._gizmo.picker.rotate.children]) {
    if (ch.name === "E" || ch.name === "XYZE") tcRot._gizmo.picker.rotate.remove(ch);
  }
}

const PRESETS = {
  neutral: {
    pelvis_dx: 0, pelvis_dy: 0, pelvis_dz: 0, pelvis_roll: 0, pelvis_pitch: 0, pelvis_yaw: 0,
    torso_pitch: 0, torso_roll: 0, torso_yaw: 0,
    lwrist_dx: 0, lwrist_dy: 0, lwrist_dz: 0, lwrist_roll: 0, lwrist_pitch: 0, lwrist_yaw: 0,
    rwrist_dx: 0, rwrist_dy: 0, rwrist_dz: 0, rwrist_roll: 0, rwrist_pitch: 0, rwrist_yaw: 0,
    lankle_dx: 0, lankle_dy: 0, lankle_dz: 0, lankle_roll: 0, lankle_pitch: 0, lankle_yaw: 0,
    rankle_dx: 0, rankle_dy: 0, rankle_dz: 0, rankle_roll: 0, rankle_pitch: 0, rankle_yaw: 0,
    lhand_closure: 0, rhand_closure: 0, hand_mode: "power",
  },
  bow: {
    pelvis_dx: 0, pelvis_dy: 0, pelvis_dz: -0.06, pelvis_roll: 0, pelvis_pitch: 0, pelvis_yaw: 0,
    torso_pitch: 0.56, torso_roll: 0, torso_yaw: 0,
    lwrist_dx: 0.14, lwrist_dy: -0.02, lwrist_dz: 0.08, lwrist_roll: 0, lwrist_pitch: 0, lwrist_yaw: 0,
    rwrist_dx: 0.14, rwrist_dy: 0.02, rwrist_dz: 0.08, rwrist_roll: 0, rwrist_pitch: 0, rwrist_yaw: 0,
    lankle_dx: 0, lankle_dy: 0, lankle_dz: 0, lankle_roll: 0, lankle_pitch: 0, lankle_yaw: 0,
    rankle_dx: 0, rankle_dy: 0, rankle_dz: 0, rankle_roll: 0, rankle_pitch: 0, rankle_yaw: 0,
    lhand_closure: 0.25, rhand_closure: 0.25, hand_mode: "power",
  },
  twist6d: {
    pelvis_dx: 0, pelvis_dy: 0, pelvis_dz: -0.04, pelvis_roll: 0, pelvis_pitch: 0, pelvis_yaw: 0.14,
    torso_pitch: 0.06, torso_roll: 0, torso_yaw: 0.16,
    lwrist_dx: 0.34, lwrist_dy: -0.03, lwrist_dz: 0.40, lwrist_roll: -0.95, lwrist_pitch: -0.35, lwrist_yaw: 0.30,
    rwrist_dx: 0.34, rwrist_dy: 0.03, rwrist_dz: 0.36, rwrist_roll: 0.95, rwrist_pitch: 0.30, rwrist_yaw: -0.30,
    lankle_dx: 0, lankle_dy: 0, lankle_dz: 0, lankle_roll: 0, lankle_pitch: 0, lankle_yaw: 0,
    rankle_dx: 0, rankle_dy: 0, rankle_dz: 0, rankle_roll: 0, rankle_pitch: 0, rankle_yaw: 0,
    lhand_closure: 0.55, rhand_closure: 0.55, hand_mode: "pinch",
  },
  squat: {
    pelvis_dx: 0, pelvis_dy: 0, pelvis_dz: -0.22, pelvis_roll: 0, pelvis_pitch: 0, pelvis_yaw: 0,
    torso_pitch: 0.14, torso_roll: 0, torso_yaw: 0,
    lwrist_dx: 0.30, lwrist_dy: -0.02, lwrist_dz: 0.18, lwrist_roll: 0, lwrist_pitch: 0, lwrist_yaw: 0,
    rwrist_dx: 0.30, rwrist_dy: 0.02, rwrist_dz: 0.18, rwrist_roll: 0, rwrist_pitch: 0, rwrist_yaw: 0,
    lankle_dx: 0, lankle_dy: 0, lankle_dz: 0, lankle_roll: 0, lankle_pitch: 0, lankle_yaw: 0,
    rankle_dx: 0, rankle_dy: 0, rankle_dz: 0, rankle_roll: 0, rankle_pitch: 0, rankle_yaw: 0,
    lhand_closure: 0.72, rhand_closure: 0.72, hand_mode: "power",
  },
  pedal: {
    pelvis_dx: 0, pelvis_dy: 0, pelvis_dz: -0.02, pelvis_roll: 0, pelvis_pitch: 0, pelvis_yaw: 0,
    torso_pitch: 0.04, torso_roll: 0, torso_yaw: 0,
    lwrist_dx: 0.24, lwrist_dy: 0.04, lwrist_dz: 0.26, lwrist_roll: 0, lwrist_pitch: 0, lwrist_yaw: 0,
    rwrist_dx: 0.24, rwrist_dy: -0.04, rwrist_dz: 0.26, rwrist_roll: 0, rwrist_pitch: 0, rwrist_yaw: 0,
    lankle_dx: 0, lankle_dy: 0, lankle_dz: 0, lankle_roll: 0, lankle_pitch: 0, lankle_yaw: 0,
    rankle_dx: 0.08, rankle_dy: 0.0, rankle_dz: 0.12, rankle_roll: 0, rankle_pitch: 0, rankle_yaw: 0,
    lhand_closure: 0.35, rhand_closure: 0.35, hand_mode: "power",
  },
};

function makeContactShadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0, 0, 0, 1.0)");
  grad.addColorStop(0.45, "rgba(0, 0, 0, 0.42)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

async function fetchBinaryWithProgress(url, onProgress, cacheMode = "default") {
  const res = await fetch(url, { cache: cacheMode });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body || !total || res.headers.get("content-encoding")) {
    const buf = await res.arrayBuffer();
    onProgress(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(Math.min(1, loaded / total));
  }
  const out = new Uint8Array(loaded);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out.buffer;
}

async function main() {
  const boot = document.getElementById("boot");
  const bootMsg = document.getElementById("bootMsg");
  const bootFill = document.getElementById("bootFill");

  // 1. Exact SuperMimic WebGLRenderer setup
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.autoClear = false;
  document.body.prepend(renderer.domElement);

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment()).texture;
  scene.environmentIntensity = 0.8;
  pmrem.dispose();

  // Exact SuperMimic 3-point neutral white directional lighting
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, {
    left: -3.8, right: 3.8, top: 3.8, bottom: -3.8, near: 0.5, far: 24,
  });
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.radius = 10;
  keyLight.shadow.blurSamples = 16;

  const fillLight = new THREE.DirectionalLight(0xffffff, 0.45);
  const rimLight = new THREE.DirectionalLight(0xffffff, 1.0);
  scene.add(keyLight, keyLight.target, fillLight, fillLight.target, rimLight, rimLight.target);

  const lightOffsets = [
    [keyLight, new THREE.Vector3(1.5, 7.0, 2.5)],
    [fillLight, new THREE.Vector3(-4.0, 2.0, 1.5)],
    [rimLight, new THREE.Vector3(-1.0, 4.0, -5.0)],
  ];

  // Seamless Cyclorama floor + radial-fading hairline grid
  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.ShadowMaterial({ opacity: 0.14 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const gridMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      center: { value: new THREE.Vector2(0, 0) },
      viewport: { value: new THREE.Vector2(1, 1) },
      fadeInner: { value: 2.4 },
      fadeOuter: { value: 6.8 },
    },
    vertexShader: `
      varying vec2 vXZ;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vXZ = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      uniform vec2 center;
      uniform vec2 viewport;
      uniform float fadeInner;
      uniform float fadeOuter;
      varying vec2 vXZ;
      void main() {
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

  const gridFloor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), gridMat);
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.y = 0.0005;
  scene.add(gridFloor);

  // Camera + OrbitControls
  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.05, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 0.35;
  controls.maxDistance = 14.0;

  // Blender-style Floating 6D Manipulation Gizmo Scene (rendered in top-right HUD left of right Panel)
  const HUD_CAM_DIST = 3.6;
  const HUD_MOVE_SCALE = 0.42; // 1 HUD unit -> 0.42 m in robot world space
  const hudScene = new THREE.Scene();
  const hudCam = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
  const hudProxy = new THREE.Group();
  const hudCoreMat = new THREE.MeshBasicMaterial({ color: 0x0071e3, transparent: true, opacity: 0.96, depthTest: false });
  const hudCoreDot = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), hudCoreMat);
  hudCoreDot.renderOrder = 10;
  hudProxy.add(hudCoreDot);
  // Crisp X / Y / Z tip letters attached to hudProxy so axes read unmistakably like Blender
  const lblX = makeAxisLetterSprite("X", "#ff6961");
  lblX.position.set(0.92, 0, 0);
  const lblY = makeAxisLetterSprite("Y", "#4ce868");
  lblY.position.set(0, 0.92, 0);
  const lblZ = makeAxisLetterSprite("Z", "#5cb8ff");
  lblZ.position.set(0, 0, 0.92);
  hudProxy.add(lblX, lblY, lblZ);
  hudScene.add(hudProxy);

  const tcMove = new TransformControls(hudCam, null);
  tcMove.setMode("translate");
  tcMove.setSpace("local");
  tcMove.setSize(2.35);

  const tcRot = new TransformControls(hudCam, null);
  tcRot.setMode("rotate");
  tcRot.setSpace("local");
  tcRot.setSize(1.75);

  customizeUnifiedGizmos(tcMove, tcRot);
  const moveGizmoHelper = tcMove.getHelper();
  const rotGizmoHelper = tcRot.getHelper();
  hudScene.add(moveGizmoHelper, rotGizmoHelper);

  // Subtle highlight halo ring around the currently selected beacon dot on the robot (zero obstruction!)
  const activeHaloMat = new THREE.MeshBasicMaterial({
    color: 0x0071e3, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false,
  });
  const activeHalo = new THREE.Mesh(new THREE.RingGeometry(0.025, 0.032, 32), activeHaloMat);
  activeHalo.renderOrder = 24;
  activeHalo.visible = false;
  scene.add(activeHalo);

  const KP_META = {
    lwrist: { label: "L-Hand", color: 0x0071e3, dotClass: "dotBlue" },
    rwrist: { label: "R-Hand", color: 0xe85d04, dotClass: "dotAmber" },
    torso:  { label: "Torso",  color: 0x06b6d4, dotClass: "dotCyan" },
    lankle: { label: "L-Foot", color: 0x10b981, dotClass: "dotGreen" },
    rankle: { label: "R-Foot", color: 0x8b5cf6, dotClass: "dotViolet" },
    pelvis: { label: "Pelvis", color: 0xec4899, dotClass: "dotSlate" },
  };
  const gizmoHudEl = document.getElementById("gizmoHud");
  const gizmoHudBgEl = document.getElementById("gizmoHudBg");
  const gizmoHudDotEl = document.getElementById("gizmoHudDot");
  const gizmoHudTextEl = document.getElementById("gizmoHudText");

  // World root converting MuJoCo Z-up -> Three.js Y-up
  const outerRoot = new THREE.Group();
  outerRoot.rotation.y = -Math.PI / 2;
  const mjRoot = new THREE.Group();
  mjRoot.rotation.x = -Math.PI / 2;
  outerRoot.add(mjRoot);
  scene.add(outerRoot);

  // 2. Load 100% lossless 4-embodiment binary geometry (gzipped + immutable-cached + precomputed normals!)
  bootMsg.textContent = "Loading 4-embodiment studio assets…";
  const sceneMeta = await fetch("./data/scene.json", { cache: "no-cache" }).then((r) => r.json());
  async function fetchStudioSceneBin(binHash, preferLocal) {
    const q = new URLSearchParams(window.location.search);
    const cfg = window.SPARSETOBODY_CONFIG || {};
    const cdnBase = (q.get("studioDataBase") || cfg.studioDataBase || "").replace(/\/$/, "");
    const isLocal = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) && q.get("useCdn") !== "1";
    const qsSuffix = binHash ? `?v=${binHash}` : "";
    const candidates = [];
    if (isLocal) {
      candidates.push({ url: `./data/scene.bin${qsSuffix}`, gunzip: false });
      candidates.push({ url: `./data/scene.bin.gz${qsSuffix}`, gunzip: true });
    } else if (preferLocal) {
      candidates.push({ url: `./data/scene.bin.gz${qsSuffix}`, gunzip: true });
      candidates.push({ url: `./data/scene.bin${qsSuffix}`, gunzip: false });
    }
    if (cdnBase) {
      candidates.push({ url: `${cdnBase}/scene.bin.gz${qsSuffix}`, gunzip: true });
    }
    if (!isLocal && !preferLocal) {
      candidates.push({ url: `./data/scene.bin.gz${qsSuffix}`, gunzip: true });
      candidates.push({ url: `./data/scene.bin${qsSuffix}`, gunzip: false });
    }
    let lastErr = null;
    for (const c of candidates) {
      try {
        if (!c.gunzip) {
          return await fetchBinaryWithProgress(c.url, (p) => { bootFill.style.width = `${15 + Math.round(p * 75)}%`; }, "default");
        }
        const res = await fetch(c.url);
        if (!res.ok) { lastErr = new Error(`${c.url} -> HTTP ${res.status}`); continue; }
        const totalBytes = Number(res.headers.get("content-length") || 0);
        let stream = res.body;
        if (stream && totalBytes > 0 && typeof TransformStream === "function") {
          let loaded = 0;
          stream = stream.pipeThrough(new TransformStream({
            transform(chunk, controller) {
              loaded += chunk.byteLength || chunk.length || 0;
              bootFill.style.width = `${18 + Math.min(70, Math.round((loaded / totalBytes) * 70))}%`;
              controller.enqueue(chunk);
            },
          }));
        } else {
          bootFill.style.width = "65%";
        }
        const alreadyDecoded = (res.headers.get("content-encoding") || "").toLowerCase().includes("gzip");
        if (!alreadyDecoded && typeof DecompressionStream === "function" && stream) {
          const ds = new DecompressionStream("gzip");
          const out = await new Response(stream.pipeThrough(ds)).arrayBuffer();
          bootFill.style.width = "90%";
          return out;
        }
        const out = stream ? await new Response(stream).arrayBuffer() : await res.arrayBuffer();
        bootFill.style.width = "90%";
        return out;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("Unable to load studio scene.bin");
  }
  const binBuf = await fetchStudioSceneBin(sceneMeta.bin_hash, Boolean(sceneMeta.prefer_local_bin));
  bootMsg.textContent = "Uploading PBR geometries…";
  bootFill.style.width = "94%";

  const matCache = new Map();
  function getMaterial(rgb) {
    const key = rgb.join(",");
    if (!matCache.has(key)) {
      const [r, g, b] = rgb;
      const isDark = r < 0.4 && g < 0.4 && b < 0.4;
      matCache.set(
        key,
        new THREE.MeshStandardMaterial({
          color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
          roughness: isDark ? 0.42 : 0.50,
          metalness: 0.0,
        })
      );
    }
    return matCache.get(key);
  }

  const shadowDiscTex = makeContactShadowTexture();
  const floorLabelsEl = document.getElementById("floorLabels");
  const telemetryListEl = document.getElementById("telemetryList");

  const T = sceneMeta.num_frames;
  const baseFps = sceneMeta.fps || 18;
  const robots = [];
  const robotByTag = new Map();

  // Target beacon group + clickable meshes for 3D raycasting
  const beaconGroup = new THREE.Group();
  scene.add(beaconGroup);
  const clickableBeacons = [];

  function makeTether(colorHex) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.55, depthTest: false })
    );
    line.renderOrder = 19;
    line.frustumCulled = false;
    beaconGroup.add(line);
    return line;
  }

  for (const rSpec of sceneMeta.robots) {
    const group = new THREE.Group();
    mjRoot.add(group);

    const geoMap = new Map();
    for (const [mid, m] of Object.entries(rSpec.meshes)) {
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array(binBuf, m.vert_offset, m.num_verts * 3);
      geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
      const idxArr =
        m.index_type === "u16"
          ? new Uint16Array(binBuf, m.face_offset, m.num_faces * 3)
          : new Uint32Array(binBuf, m.face_offset, m.num_faces * 3);
      geo.setIndex(new THREE.BufferAttribute(idxArr, 1));
      if (typeof m.norm_offset === "number") {
        const norms = new Int8Array(binBuf, m.norm_offset, m.num_verts * 3);
        geo.setAttribute("normal", new THREE.BufferAttribute(norms, 3, true));
      } else {
        geo.computeVertexNormals();
      }
      geoMap.set(mid, geo);
    }

    const meshes = [];
    for (const g of rSpec.geoms) {
      const mesh = new THREE.Mesh(geoMap.get(g.mid), getMaterial(g.rgb));
      // Match SuperMimic exact shadow setup: castShadow=true, receiveShadow=false on robot meshes
      // (eliminates 100% of VSM thin-wall self-shadow acne on intricate CAD shells like RP1!)
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      group.add(mesh);
      meshes.push(mesh);
    }

    const contactBlob = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: shadowDiscTex, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false,
      })
    );
    contactBlob.rotation.x = -Math.PI / 2;
    contactBlob.position.y = 0.0012;
    scene.add(contactBlob);

    // Minimalist 6D Beacons for ALL 6 Sparse5 keypoints (Hands/Feet + Cyan Chest Torso + Pink Waist Pelvis)
    const bL = make6DBeacon(0x0071e3, 0.018, 0.068, false, true);
    const bR = make6DBeacon(0xe85d04, 0.018, 0.068, false, true);
    const bT = make6DBeacon(0x06b6d4, 0.023, 0.062, true, true);
    const bLF = make6DBeacon(0x10b981, 0.018, 0.060, false, true);
    const bRF = make6DBeacon(0x8b5cf6, 0.018, 0.060, false, true);
    const bP = make6DBeacon(0xec4899, 0.024, 0.0, true, false);
    for (const [bm, kp] of [
      [bL, "lwrist"], [bR, "rwrist"], [bT, "torso"], [bLF, "lankle"], [bRF, "rankle"], [bP, "pelvis"],
    ]) {
      bm.userData.robot = rSpec.tag;
      bm.userData.kp = kp;
      const hit = bm.userData.hitMesh;
      hit.userData = { robot: rSpec.tag, kp, beacon: bm };
      beaconGroup.add(bm);
      clickableBeacons.push(hit);
    }
    const tetherL = makeTether(0x0071e3);
    const tetherR = makeTether(0xe85d04);
    const tetherLF = makeTether(0x10b981);
    const tetherRF = makeTether(0x8b5cf6);

    // Floor-anchored clickable Apple-style spec caption (Body DoF & Hand DoF clearly separated)
    const handTitle = rSpec.hand_name.endsWith("Hand") ? rSpec.hand_name : `${rSpec.hand_name} Hand`;
    const tagEl = document.createElement("button");
    tagEl.type = "button";
    tagEl.className = "floorTag";
    tagEl.title = `${rSpec.short_name} — Body ${rSpec.body_dof} DoF · ${handTitle} ${rSpec.finger_dof} DoF`;
    tagEl.innerHTML =
      `<span class="floorTagTop">` +
        `<span class="floorTagName">${rSpec.short_name}</span>` +
        `<span class="floorTagHeight">${rSpec.height_m.toFixed(2)}m</span>` +
      `</span>` +
      `<span class="floorTagSpecs">` +
        `<span class="specItem">Body <b>${rSpec.body_dof}</b></span>` +
        `<span class="specDot">·</span>` +
        `<span class="specItem">${rSpec.hand_name} <b>${rSpec.finger_dof}</b> DoF</span>` +
      `</span>`;
    tagEl.onclick = () => selectFocus(rSpec.tag, false);
    floorLabelsEl.appendChild(tagEl);

    const Nv = rSpec.geoms.length;
    const traj = new Float32Array(binBuf, rSpec.traj_offset, T * Nv * 7);
    const gsites = new Float32Array(binBuf, rSpec.gsite_offset, T * 2 * 3);
    const pelvis = new Float32Array(binBuf, rSpec.pelvis_offset, T * 3);

    const rObj = {
      spec: rSpec,
      group,
      meshes,
      Nv,
      traj,
      gsites,
      pelvis,
      contactBlob,
      tagEl,
      beacons: { lwrist: bL, rwrist: bR, torso: bT, lankle: bLF, rankle: bRF, pelvis: bP },
      tethers: { lwrist: tetherL, rwrist: tetherR, lankle: tetherLF, rankle: tetherRF },
      // Live WebSocket interpolation buffers
      livePrev: null,
      liveCurr: null,
      liveLastGsites: null,
      liveTele: null,
      teleEls: null,
    };
    robots.push(rObj);
    robotByTag.set(rSpec.tag, rObj);
  }

  // Telemetry rows in left-to-right display order (G1, RP1, A3U, H2)
  for (const rtag of ["g1", "rp1", "a3u", "h2"]) {
    const r = robotByTag.get(rtag);
    const row = document.createElement("button");
    row.type = "button";
    row.className = "teleRow";
    row.innerHTML =
      `<span class="teleName"><span class="teleDot"></span>${rtag.toUpperCase()}</span>` +
      `<span class="teleMuted">z --</span>` +
      `<span style="color:#0071e3">L --</span>` +
      `<span style="color:#e85d04">R --</span>`;
    row.onclick = () => selectFocus(rtag, false);
    telemetryListEl.appendChild(row);
    r.teleEls = {
      dot: row.querySelector(".teleDot"),
      z: row.children[1],
      errL: row.children[2],
      errR: row.children[3],
    };
  }

  // 3. Global UI & Simulation State
  const connPill = document.getElementById("connPill");
  const connText = document.getElementById("connText");
  const inspector = document.getElementById("inspector");
  const panelBtn = document.getElementById("panelBtn");
  const gizmoBtn = document.getElementById("gizmoBtn");
  const triadBtn = document.getElementById("triadBtn");
  const handsBtn = document.getElementById("handsBtn");
  const dockHandsBtn = document.getElementById("dockHandsBtn");
  const gridBtn = document.getElementById("gridBtn");
  const paperBtn = document.getElementById("paperBtn");
  const labelsBtn = document.getElementById("labelsBtn");
  const playBtn = document.getElementById("playBtn");
  const resetBtn = document.getElementById("resetBtn");
  const resetAllBtn = document.getElementById("resetAllBtn");
  const copyJsonBtn = document.getElementById("copyJsonBtn");
  const pushBtn = document.getElementById("pushBtn");
  const scrubber = document.getElementById("scrubber");
  const phaseLabelEl = document.getElementById("phaseLabel");
  const frameReadoutEl = document.getElementById("frameReadout");
  const speedBtn = document.getElementById("speedBtn");
  const replayDockPart = document.getElementById("replayDockPart");
  const liveDockPart = document.getElementById("liveDockPart");
  const liveSubEl = document.getElementById("liveSub");
  const hzReadoutEl = document.getElementById("hzReadout");
  const chkScaleHeight = document.getElementById("chkScaleHeight");
  const chkAutoBalance = document.getElementById("chkAutoBalance");
  const chkMirrorHands = document.getElementById("chkMirrorHands");
  const chkWorldLock = document.getElementById("chkWorldLock");

  const modeButtons = Array.from(document.querySelectorAll("#modeSeg .segBtn"));
  const segButtons = Array.from(document.querySelectorAll("#robotSeg .segBtn"));
  const syncButtons = Array.from(document.querySelectorAll("#syncSeg .miniBtn"));
  const tmodeButtons = Array.from(document.querySelectorAll("[data-tmode]"));
  const kpButtons = Array.from(document.querySelectorAll("[data-kp]"));
  const hmodeButtons = Array.from(document.querySelectorAll("#handModeSeg .miniBtn"));
  const presetButtons = Array.from(document.querySelectorAll("[data-preset]"));
  const sliderInputs = Array.from(document.querySelectorAll("input[data-key]"));
  const sliderMap = new Map(sliderInputs.map((el) => [el.dataset.key, el]));

  scrubber.max = String(T - 1);

  let driverMode = "live"; // "live" | "replay"
  let wsConnected = false;
  let ws = null;
  let syncAll = true;
  let activeFocus = "all";
  let handsMode = false;
  let showGrid = true;
  let paperWhite = false;
  let showLabels = true;
  let showPanel = true;
  let showGizmos = true;
  let showTriads = true;
  let gizmoMode = "6d"; // "6d" (unified move+rotate) | "translate" | "rotate"
  let activeGizmoKp = "lwrist"; // "lwrist" | "rwrist" | "lankle" | "rankle" | "pelvis" | "none"
  let activeGizmoRobot = "a3u"; // leader robot holding TransformControls when activeFocus==="all"
  let isDraggingGizmo = false;
  let playing = true;
  let currentFrame = 0;
  const speeds = [0.5, 1.0, 1.5, 2.0];
  let speedIdx = 1;
  let liveLastArrivedMs = performance.now();
  let cmdState = { ...PRESETS.neutral, scale_by_height: true, world_lock_hands: false, auto_balance_shift: true };

  document.body.classList.toggle("panel-open", showPanel);

  function formatSliderVal(key, v) {
    if (key.includes("closure")) return `${Math.round(v * 100)}%`;
    if (key.includes("roll") || key.includes("pitch") || key.includes("yaw")) {
      return `${Math.round((v * 180) / Math.PI)}°`;
    }
    return `${v >= 0 ? "+" : ""}${v.toFixed(2)}m`;
  }

  function syncSlidersFromCmd(cmd) {
    Object.assign(cmdState, cmd);
    for (const [key, inp] of sliderMap.entries()) {
      if (key in cmdState) {
        inp.value = String(cmdState[key]);
        const b = inspector.querySelector(`b[data-val="${key}"]`);
        if (b) b.textContent = formatSliderVal(key, Number(cmdState[key]));
      }
    }
    if ("hand_mode" in cmdState) {
      for (const b of hmodeButtons) b.classList.toggle("on", b.dataset.hmode === cmdState.hand_mode);
    }
    if ("scale_by_height" in cmdState) chkScaleHeight.checked = Boolean(cmdState.scale_by_height);
    if ("world_lock_hands" in cmdState) chkWorldLock.checked = Boolean(cmdState.world_lock_hands);
    if ("auto_balance_shift" in cmdState) chkAutoBalance.checked = Boolean(cmdState.auto_balance_shift);
  }
  syncSlidersFromCmd(cmdState);

  function sendWs(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  let activeBeaconRef = null;

  function refreshGizmoAttachment() {
    const visible = driverMode === "live" && showGizmos && wsConnected;
    beaconGroup.visible = visible;

    const rTag = activeFocus === "all" ? activeGizmoRobot : activeFocus;
    const rObj = robotByTag.get(rTag);
    const activeBeacon = visible && gizmoMode !== "off" && activeGizmoKp !== "none" && rObj ? rObj.beacons[activeGizmoKp] : null;
    activeBeaconRef = activeBeacon;

    for (const r of robots) {
      const rVis = visible && (syncAll || activeFocus === "all" || activeFocus === r.spec.tag);
      for (const bm of Object.values(r.beacons)) {
        bm.visible = rVis;
        const isActive = bm === activeBeacon;
        if (bm.userData.axesGroup) bm.userData.axesGroup.visible = showTriads;
        if (bm.userData.hitMesh) bm.userData.hitMesh.scale.setScalar(isActive ? 1.15 : 1.0);
      }
      r.tethers.lwrist.visible = rVis;
      r.tethers.rwrist.visible = rVis;
      r.tethers.lankle.visible = rVis;
      r.tethers.rankle.visible = rVis;
    }

    if (!activeBeacon) {
      tcMove.detach();
      tcRot.detach();
      tcMove.axis = null;
      tcRot.axis = null;
      moveGizmoHelper.visible = false;
      rotGizmoHelper.visible = false;
      activeHalo.visible = false;
      gizmoHudEl.classList.add("hidden");
      gizmoHudBgEl.classList.add("hidden");
      return;
    }

    const meta = KP_META[activeGizmoKp] || KP_META.lwrist;
    hudCoreMat.color.setHex(meta.color);
    activeHaloMat.color.setHex(meta.color);
    activeHalo.visible = true;
    gizmoHudDotEl.className = meta.dotClass;
    gizmoHudTextEl.textContent = meta.label;
    gizmoHudEl.classList.remove("hidden");
    gizmoHudBgEl.classList.remove("hidden");

    if (!isDraggingGizmo) {
      hudProxy.position.set(0, 0, 0);
      hudProxy.quaternion.copy(activeBeacon.quaternion);
    }

    const wantMove = gizmoMode === "6d" || gizmoMode === "translate";
    const wantRot = gizmoMode === "6d" || gizmoMode === "rotate";
    if (wantMove) {
      tcMove.attach(hudProxy);
      moveGizmoHelper.visible = true;
    } else {
      tcMove.detach();
      tcMove.axis = null;
      moveGizmoHelper.visible = false;
    }
    if (wantRot) {
      tcRot.attach(hudProxy);
      rotGizmoHelper.visible = true;
    } else {
      tcRot.detach();
      tcRot.axis = null;
      rotGizmoHelper.visible = false;
    }
  }

  // 4. WebSocket Client (Auto-reconnects seamlessly to ws://127.0.0.1:8097)
  function connectLiveWs() {
    try {
      ws = new WebSocket(WS_URL);
      ws.binaryType = "arraybuffer";
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      wsConnected = true;
      connPill.classList.add("online");
      connPill.classList.remove("offline");
      connText.textContent = "LIVE WBC";
      sendWs({ type: "set_mode", sync_all: syncAll, active_robot: activeFocus, paused: !playing });
      refreshGizmoAttachment();
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        const msg = JSON.parse(ev.data);
        if (msg.type === "hello") {
          const first = msg.robots[msg.order[0]];
          if (first && first.cmd) syncSlidersFromCmd(first.cmd);
          refreshGizmoAttachment();
        } else if (msg.type === "cmd_sync" && msg.cmd) {
          syncSlidersFromCmd(msg.cmd);
        }
        return;
      }

      // Binary frame: [uint32 header_len][UTF-8 header JSON][0..3 pad][concatenated float32 (N_vis, 7)]
      const buf = ev.data;
      const view = new DataView(buf);
      const hLen = view.getUint32(0, true);
      const headerStr = new TextDecoder().decode(new Uint8Array(buf, 4, hLen));
      const hdr = JSON.parse(headerStr);
      let byteOff = 4 + hLen + ((4 - (hLen % 4)) % 4);

      hzReadoutEl.textContent = `${hdr.sim_hz.toFixed(0)} Hz`;
      connText.textContent = `LIVE ${hdr.sim_hz.toFixed(0)} Hz`;
      liveLastArrivedMs = performance.now();

      for (const rtag of hdr.order) {
        const r = robotByTag.get(rtag);
        const tele = hdr.robots[rtag];
        if (!r || !tele) continue;
        const count = r.Nv * 7;
        const nextPose = new Float32Array(buf, byteOff, count);
        byteOff += count * 4;

        if (!r.liveCurr || r.liveCurr.length !== count) {
          r.livePrev = new Float32Array(nextPose);
          r.liveCurr = new Float32Array(nextPose);
        } else {
          r.livePrev.set(r.liveCurr);
          r.liveCurr.set(nextPose);
        }
        r.liveLastGsites = tele.gsites;
        r.liveTele = tele;

        // Update telemetry table row (pelvis Z, hands cm + deg, feet cm + deg)
        if (r.teleEls) {
          r.teleEls.dot.classList.toggle("fell", Boolean(tele.fell));
          r.teleEls.z.textContent = `${tele.pelvis_z_m.toFixed(2)}m`;
          const hErr = 0.5 * (tele.err_l_cm + tele.err_r_cm);
          const fErr = 0.5 * ((tele.err_lf_cm ?? 0) + (tele.err_rf_cm ?? 0));
          const hDeg = Math.round(tele.rot_h_deg ?? 0);
          const fDeg = Math.round(tele.rot_f_deg ?? 0);
          r.teleEls.errL.textContent = `H ${hErr.toFixed(1)}c·${hDeg}°`;
          r.teleEls.errR.textContent = `F ${fErr.toFixed(1)}c·${fDeg}°`;
        }

        // Update 3D 6D-pose beacons (position + exact target quaternion RGB triads) & actual-to-target tethers
        const draggedBeacon = isDraggingGizmo ? activeBeaconRef : null;
        for (const [kpKey, posKey, quatKey] of [
          ["lwrist", "lwrist_target", "lwrist_target_quat"],
          ["rwrist", "rwrist_target", "rwrist_target_quat"],
          ["torso", "torso_target", "torso_target_quat"],
          ["lankle", "lankle_target", "lankle_target_quat"],
          ["rankle", "rankle_target", "rankle_target_quat"],
          ["pelvis", "pelvis_target", "pelvis_target_quat"],
        ]) {
          const bm = r.beacons[kpKey];
          if (!bm || bm === draggedBeacon) continue;
          if (tele[posKey]) mjToThree(...tele[posKey], bm.position);
          if (tele[quatKey]) mjQuatToThree(...tele[quatKey], bm.quaternion);
        }

        for (const [kpKey, actKey] of [
          ["lwrist", "lwrist_actual"],
          ["rwrist", "rwrist_actual"],
          ["lankle", "lankle_actual"],
          ["rankle", "rankle_actual"],
        ]) {
          if (!tele[actKey]) continue;
          const pAct = mjToThree(...tele[actKey]);
          const attr = r.tethers[kpKey].geometry.attributes.position;
          const bPos = r.beacons[kpKey].position;
          attr.setXYZ(0, pAct.x, pAct.y, pAct.z);
          attr.setXYZ(1, bPos.x, bPos.y, bPos.z);
          attr.needsUpdate = true;
        }
      }
    };

    ws.onclose = () => {
      wsConnected = false;
      connPill.classList.remove("online");
      connPill.classList.add("offline");
      connText.textContent = "Offline (Replay)";
      refreshGizmoAttachment();
      scheduleReconnect();
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  let reconnectTimer = null;
  function scheduleReconnect() {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectLiveWs();
    }, 2000);
  }

  // 5. Blender-Style Top-Right 6D HUD Router (Move arrows + Rotate rings synced to camera -> Sparse5 Streaming)
  const raycaster = new THREE.Raycaster();
  const pointerDownXY = new THREE.Vector2();
  const dragStartBeaconPos = new THREE.Vector3();
  let activeDragCtrl = null;
  let lastDragSendMs = 0;

  function getHudNdc(e) {
    const rect = gizmoHudEl.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((e.clientY - rect.top) / rect.height) * 2 + 1,
      button: e.button,
    };
  }

  function pickHudGizmo(pt) {
    if (!activeBeaconRef || driverMode !== "live" || !showGizmos || !wsConnected) return { ctrl: null, axis: null };
    const wantMove = (gizmoMode === "6d" || gizmoMode === "translate") && Boolean(tcMove.object);
    const wantRot = (gizmoMode === "6d" || gizmoMode === "rotate") && Boolean(tcRot.object);
    if (!wantMove && !wantRot) return { ctrl: null, axis: null };

    raycaster.setFromCamera(pt, hudCam);
    let mHit = null;
    let rHit = null;
    if (wantMove) {
      const hits = raycaster.intersectObject(tcMove._gizmo.picker.translate, true);
      mHit = hits.find((h) => h.object.visible) || null;
    }
    if (wantRot) {
      const hits = raycaster.intersectObject(tcRot._gizmo.picker.rotate, true);
      rHit = hits.find((h) => h.object.visible) || null;
    }
    if (mHit && rHit) {
      return mHit.distance <= rHit.distance
        ? { ctrl: tcMove, axis: mHit.object.name }
        : { ctrl: tcRot, axis: rHit.object.name };
    }
    if (mHit) return { ctrl: tcMove, axis: mHit.object.name };
    if (rHit) return { ctrl: tcRot, axis: rHit.object.name };
    return { ctrl: null, axis: null };
  }

  function pushHudTransform(mode, force = false) {
    if (!activeBeaconRef) return;
    if (mode === "translate") {
      activeBeaconRef.position.copy(dragStartBeaconPos).addScaledVector(hudProxy.position, HUD_MOVE_SCALE);
    } else {
      activeBeaconRef.quaternion.copy(hudProxy.quaternion);
    }
    const now = performance.now();
    if (!force && now - lastDragSendMs < 30) return;
    lastDragSendMs = now;
    const { robot, kp } = activeBeaconRef.userData || {};
    if (!robot || !kp) return;
    const payload = { type: "set_world_target", robot, kp, pos: threeToMj(activeBeaconRef.position) };
    if (mode === "rotate") {
      payload.quat = threeQuatToMjWxyz(activeBeaconRef.quaternion);
    }
    sendWs(payload);
  }

  for (const tc of [tcMove, tcRot]) {
    const mode = tc.getMode();
    tc.addEventListener("dragging-changed", (ev) => {
      isDraggingGizmo = tcMove.dragging || tcRot.dragging;
      gizmoHudEl.classList.toggle("dragging", isDraggingGizmo);
      gizmoHudBgEl.classList.toggle("dragging", isDraggingGizmo);
      if (!ev.value) {
        pushHudTransform(mode, true);
        if (mode === "translate") hudProxy.position.set(0, 0, 0);
      }
    });
    tc.addEventListener("objectChange", () => {
      if (tc.dragging) pushHudTransform(mode, false);
    });
  }

  // Hover & drag inside Blender-style top-right 6D HUD (isolated from main canvas OrbitControls!)
  gizmoHudEl.addEventListener("pointerenter", () => {
    gizmoHudBgEl.classList.add("hovered");
  });
  gizmoHudEl.addEventListener("pointerleave", () => {
    if (!activeDragCtrl) {
      gizmoHudBgEl.classList.remove("hovered");
      tcMove.axis = null;
      tcRot.axis = null;
      gizmoHudEl.style.cursor = "default";
    }
  });
  gizmoHudEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !activeBeaconRef) return;
    const pt = getHudNdc(e);
    const { ctrl, axis } = pickHudGizmo(pt);
    if (ctrl) {
      activeDragCtrl = ctrl;
      if (ctrl === tcMove) {
        dragStartBeaconPos.copy(activeBeaconRef.position);
        hudProxy.position.set(0, 0, 0);
      }
      tcMove.axis = ctrl === tcMove ? axis : null;
      tcRot.axis = ctrl === tcRot ? axis : null;
      gizmoHudEl.setPointerCapture(e.pointerId);
      gizmoHudEl.style.cursor = "grabbing";
      ctrl.pointerDown(pt);
    }
  });
  gizmoHudEl.addEventListener("pointermove", (e) => {
    const pt = getHudNdc(e);
    if (activeDragCtrl) {
      activeDragCtrl.pointerMove(pt);
      return;
    }
    if (e.pointerType === "mouse" || e.pointerType === "pen") {
      const { ctrl, axis } = pickHudGizmo(pt);
      tcMove.axis = ctrl === tcMove ? axis : null;
      tcRot.axis = ctrl === tcRot ? axis : null;
      gizmoHudEl.style.cursor = ctrl ? "pointer" : "default";
    }
  });
  gizmoHudEl.addEventListener("pointerup", (e) => {
    if (!activeDragCtrl) return;
    const ctrl = activeDragCtrl;
    activeDragCtrl = null;
    try { gizmoHudEl.releasePointerCapture(e.pointerId); } catch {}
    ctrl.pointerUp(getHudNdc(e));
    gizmoHudEl.style.cursor = "default";
  });

  // Click any colored keypoint dot in the main 3D scene to bind it to the top-right Blender 6D HUD
  renderer.domElement.addEventListener("pointerdown", (e) => {
    pointerDownXY.set(e.clientX, e.clientY);
  });
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (driverMode !== "live" || !showGizmos || isDraggingGizmo) return;
    if (Math.hypot(e.clientX - pointerDownXY.x, e.clientY - pointerDownXY.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(
      clickableBeacons.filter((hit) => hit.parent && hit.parent.visible),
      false
    );
    if (hits.length > 0) {
      const { robot, kp } = hits[0].object.userData;
      activeGizmoRobot = robot;
      activeGizmoKp = kp;
      for (const b of kpButtons) b.classList.toggle("on", b.dataset.kp === kp);
      refreshGizmoAttachment();
    }
  });

  // 6. Frame Evaluation (Live 60/120 FPS SLERP OR Offline Replay SLERP)
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const vTmp = new THREE.Vector3();

  function updateContactBlob(r, mx, my, mz) {
    mjToThree(mx, my, mz, vTmp);
    r.contactBlob.position.x = vTmp.x;
    r.contactBlob.position.z = vTmp.z;
    const hNorm = THREE.MathUtils.clamp((vTmp.y - 0.1) / 1.1, 0, 1);
    const scaleBase = r.spec.height_m > 1.6 ? 0.92 : 0.72;
    r.contactBlob.scale.setScalar(scaleBase + 0.35 * hNorm);
    r.contactBlob.material.opacity = 0.18 * (1 - 0.45 * hNorm);
  }

  function applyLivePoses(nowMs) {
    const alpha = THREE.MathUtils.clamp((nowMs - liveLastArrivedMs) / 40.0, 0.0, 1.0);
    for (const r of robots) {
      if (!r.liveCurr || !r.livePrev) continue;
      const p0 = r.livePrev;
      const p1 = r.liveCurr;
      for (let i = 0; i < r.Nv; i++) {
        const k = i * 7;
        const m = r.meshes[i];
        m.position.set(
          p0[k] + (p1[k] - p0[k]) * alpha,
          p0[k + 1] + (p1[k + 1] - p0[k + 1]) * alpha,
          p0[k + 2] + (p1[k + 2] - p0[k + 2]) * alpha
        );
        qA.set(p0[k + 4], p0[k + 5], p0[k + 6], p0[k + 3]);
        qB.set(p1[k + 4], p1[k + 5], p1[k + 6], p1[k + 3]);
        m.quaternion.slerpQuaternions(qA, qB, alpha);
      }
      if (r.liveTele) {
        updateContactBlob(r, ...r.liveTele.pelvis);
      }
    }
  }

  function applyReplayFrame(frameFloat) {
    const fWrapped = ((frameFloat % T) + T) % T;
    const f0 = Math.floor(fWrapped);
    const f1 = (f0 + 1) % T;
    const alpha = fWrapped - f0;

    for (const r of robots) {
      const stride = r.Nv * 7;
      const base0 = f0 * stride;
      const base1 = f1 * stride;
      const tr = r.traj;
      for (let i = 0; i < r.Nv; i++) {
        const i0 = base0 + i * 7;
        const i1 = base1 + i * 7;
        const m = r.meshes[i];
        m.position.set(
          tr[i0] + (tr[i1] - tr[i0]) * alpha,
          tr[i0 + 1] + (tr[i1 + 1] - tr[i0 + 1]) * alpha,
          tr[i0 + 2] + (tr[i1 + 2] - tr[i0 + 2]) * alpha
        );
        qA.set(tr[i0 + 4], tr[i0 + 5], tr[i0 + 6], tr[i0 + 3]);
        qB.set(tr[i1 + 4], tr[i1 + 5], tr[i1 + 6], tr[i1 + 3]);
        m.quaternion.slerpQuaternions(qA, qB, alpha);
      }
      const p0 = f0 * 3;
      const p1 = f1 * 3;
      updateContactBlob(
        r,
        r.pelvis[p0] + (r.pelvis[p1] - r.pelvis[p0]) * alpha,
        r.pelvis[p0 + 1] + (r.pelvis[p1 + 1] - r.pelvis[p0 + 1]) * alpha,
        r.pelvis[p0 + 2] + (r.pelvis[p1 + 2] - r.pelvis[p0 + 2]) * alpha
      );
    }

    const idx = Math.floor(fWrapped);
    phaseLabelEl.textContent = sceneMeta.phase_labels[idx] || "";
    frameReadoutEl.textContent = `${String(idx).padStart(2, "0")} / ${T - 1}`;
    scrubber.style.setProperty("--pct", `${((fWrapped / Math.max(1, T - 1)) * 100).toFixed(2)}%`);
  }

  // 7. Camera Presets & Smooth Fly-To
  let camTransition = null;

  let externalPanel = false;

  function computeViewPreset(focusTag, isHands) {
    const xShift = (showPanel && !externalPanel) ? 0.32 : 0.0;
    if (focusTag === "all" && !isHands) {
      const aspect = Math.max(0.55, window.innerWidth / Math.max(1, window.innerHeight));
      const baseZ = (showPanel && !externalPanel) ? 5.65 : 5.25;
      const zDist = aspect < 1.38 ? baseZ * (1.44 / aspect) : baseZ;
      return {
        pos: new THREE.Vector3(xShift, 1.66 + Math.max(0, zDist - baseZ) * 0.14, zDist),
        target: new THREE.Vector3(xShift, 0.95, 0.0),
        shadowExtent: 3.8,
        fadeInner: 2.5,
        fadeOuter: Math.max(7.0, zDist * 1.45),
      };
    }
    const targetTag = focusTag === "all" ? activeGizmoRobot : focusTag;
    const r = robotByTag.get(targetTag);

    if (isHands) {
      let mid;
      if (driverMode === "live" && r.liveLastGsites) {
        const [gl, gr] = r.liveLastGsites;
        mid = mjToThree(0.5 * (gl[0] + gr[0]), 0.5 * (gl[1] + gr[1]), 0.5 * (gl[2] + gr[2]));
      } else {
        const fIdx = Math.floor(((currentFrame % T) + T) % T);
        const gi = fIdx * 6;
        mid = mjToThree(
          0.5 * (r.gsites[gi] + r.gsites[gi + 3]),
          0.5 * (r.gsites[gi + 1] + r.gsites[gi + 4]),
          0.5 * (r.gsites[gi + 2] + r.gsites[gi + 5])
        );
      }
      return {
        pos: new THREE.Vector3(mid.x + 0.18, mid.y + 0.14, mid.z + 0.80),
        target: mid,
        shadowExtent: 1.8,
        fadeInner: 0.9,
        fadeOuter: 3.8,
      };
    }

    const [ox, oy] = r.spec.offset_xy;
    const center = mjToThree(ox, oy, r.spec.pelvis_z * 0.98);
    const dist = r.spec.height_m > 1.6 ? 2.75 : 2.25;
    return {
      pos: new THREE.Vector3(center.x + dist * 0.34, center.y + 0.42, center.z + dist * 0.94),
      target: center,
      shadowExtent: 2.4,
      fadeInner: 1.0,
      fadeOuter: 4.6,
    };
  }

  function startCameraFly(preset, immediate = false) {
    const ext = preset.shadowExtent;
    Object.assign(keyLight.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext });
    keyLight.shadow.camera.updateProjectionMatrix();
    gridMat.uniforms.fadeInner.value = preset.fadeInner;
    gridMat.uniforms.fadeOuter.value = preset.fadeOuter;

    if (immediate) {
      camera.position.copy(preset.pos);
      controls.target.copy(preset.target);
      controls.update();
      camTransition = null;
      return;
    }
    camTransition = {
      startPos: camera.position.clone(),
      startTarget: controls.target.clone(),
      endPos: preset.pos.clone(),
      endTarget: preset.target.clone(),
      t: 0,
      dur: 0.52,
    };
  }

  controls.addEventListener("start", () => { camTransition = null; });

  // 8. Wire UI Controls
  function setDriverMode(mode) {
    driverMode = mode;
    for (const b of modeButtons) b.classList.toggle("on", b.dataset.mode === mode);
    const isLive = mode === "live";
    liveDockPart.classList.toggle("hidden", !isLive);
    replayDockPart.classList.toggle("hidden", isLive);
    speedBtn.classList.toggle("hidden", isLive);
    dockHandsBtn.classList.toggle("hidden", !isLive);
    if (externalPanel) {
      inspector.classList.toggle("collapsed", !showPanel);
      document.body.classList.remove("panel-open");
    } else {
      const panelVisible = isLive && showPanel;
      inspector.classList.toggle("collapsed", !panelVisible);
      document.body.classList.toggle("panel-open", panelVisible);
    }
    refreshGizmoAttachment();
  }

  function ensureLiveForControl() {
    if (externalPanel && driverMode !== "live") {
      setDriverMode("live");
    }
  }

  for (const b of modeButtons) b.onclick = () => setDriverMode(b.dataset.mode);

  function setPlaying(val) {
    playing = val;
    playBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
    if (driverMode === "live") {
      sendWs({ type: "set_mode", paused: !playing });
    }
  }
  setPlaying(true);

  function selectFocus(tag, isHands = handsMode) {
    activeFocus = tag;
    if (tag !== "all") activeGizmoRobot = tag;
    if (tag === "all" && isHands) isHands = false;
    handsMode = isHands;
    for (const btn of segButtons) btn.classList.toggle("on", btn.dataset.focus === activeFocus);
    handsBtn.classList.toggle("on", handsMode);
    sendWs({ type: "set_mode", active_robot: activeFocus });
    refreshGizmoAttachment();
    startCameraFly(computeViewPreset(activeFocus, handsMode), false);
  }

  for (const btn of segButtons) btn.onclick = () => selectFocus(btn.dataset.focus, false);

  for (const btn of syncButtons) {
    btn.onclick = () => {
      syncAll = btn.dataset.sync === "true";
      for (const b of syncButtons) b.classList.toggle("on", b === btn);
      sendWs({ type: "set_mode", sync_all: syncAll, active_robot: activeFocus });
      refreshGizmoAttachment();
    };
  }

  function setTransformMode(mode) {
    gizmoMode = mode;
    for (const b of tmodeButtons) b.classList.toggle("on", b.dataset.tmode === mode);
    refreshGizmoAttachment();
  }

  for (const btn of tmodeButtons) {
    btn.onclick = () => setTransformMode(btn.dataset.tmode);
  }

  for (const btn of kpButtons) {
    btn.onclick = () => {
      ensureLiveForControl();
      activeGizmoKp = btn.dataset.kp;
      if (gizmoMode === "off") setTransformMode("6d");
      for (const b of kpButtons) b.classList.toggle("on", b === btn);
      refreshGizmoAttachment();
    };
  }

  for (const btn of hmodeButtons) {
    btn.onclick = () => {
      ensureLiveForControl();
      cmdState.hand_mode = btn.dataset.hmode;
      for (const b of hmodeButtons) b.classList.toggle("on", b === btn);
      sendWs({ type: "set_targets", robot: syncAll ? "all" : activeFocus, values: { hand_mode: cmdState.hand_mode } });
    };
  }

  for (const btn of presetButtons) {
    btn.onclick = () => {
      ensureLiveForControl();
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      syncSlidersFromCmd(p);
      sendWs({ type: "set_targets", robot: syncAll ? "all" : activeFocus, values: p });
    };
  }

  pushBtn.onclick = () => {
    ensureLiveForControl();
    const dir = Math.random() > 0.5 ? 1 : -1;
    sendWs({ type: "push", robot: syncAll ? "all" : activeFocus, fx: 0.0, fy: dir * 0.34 });
  };

  chkScaleHeight.onchange = () => {
    cmdState.scale_by_height = chkScaleHeight.checked;
    sendWs({ type: "set_targets", robot: "all", values: { scale_by_height: cmdState.scale_by_height } });
  };

  chkAutoBalance.onchange = () => {
    cmdState.auto_balance_shift = chkAutoBalance.checked;
    sendWs({ type: "set_targets", robot: "all", values: { auto_balance_shift: cmdState.auto_balance_shift } });
  };

  chkWorldLock.onchange = () => {
    cmdState.world_lock_hands = chkWorldLock.checked;
    sendWs({ type: "set_targets", robot: "all", values: { world_lock_hands: cmdState.world_lock_hands } });
  };

  // Collapsible orientation sub-sections
  function bindToggle(btnId, groupId) {
    const btn = document.getElementById(btnId);
    const grp = document.getElementById(groupId);
    btn.onclick = () => {
      const isCol = grp.classList.toggle("collapsed");
      btn.textContent = btn.textContent.replace(/[▾▴]/, isCol ? "▾" : "▴");
    };
  }
  bindToggle("toggleLRot", "lRotGroup");
  bindToggle("toggleRRot", "rRotGroup");
  bindToggle("toggleLFRot", "lfRotGroup");
  bindToggle("toggleRFRot", "rfRotGroup");
  bindToggle("togglePelvisRot", "pelvisRotGroup");

  // Wire every slider with mirror option + double-click reset-to-zero
  function onSliderChanged(key, val) {
    ensureLiveForControl();
    const updates = { [key]: val };
    cmdState[key] = val;
    const b = inspector.querySelector(`b[data-val="${key}"]`);
    if (b) b.textContent = formatSliderVal(key, val);

    if (chkMirrorHands.checked) {
      const mirrorPair = {
        lwrist_dx: ["rwrist_dx", 1], rwrist_dx: ["lwrist_dx", 1],
        lwrist_dy: ["rwrist_dy", -1], rwrist_dy: ["lwrist_dy", -1],
        lwrist_dz: ["rwrist_dz", 1], rwrist_dz: ["lwrist_dz", 1],
        lwrist_roll: ["rwrist_roll", -1], rwrist_roll: ["lwrist_roll", -1],
        lwrist_pitch: ["rwrist_pitch", 1], rwrist_pitch: ["lwrist_pitch", 1],
        lwrist_yaw: ["rwrist_yaw", -1], rwrist_yaw: ["lwrist_yaw", -1],
        lankle_dx: ["rankle_dx", 1], rankle_dx: ["lankle_dx", 1],
        lankle_dy: ["rankle_dy", -1], rankle_dy: ["lankle_dy", -1],
        lankle_dz: ["rankle_dz", 1], rankle_dz: ["lankle_dz", 1],
        lankle_roll: ["rankle_roll", -1], rankle_roll: ["lankle_roll", -1],
        lankle_pitch: ["rankle_pitch", 1], rankle_pitch: ["lankle_pitch", 1],
        lankle_yaw: ["rankle_yaw", -1], rankle_yaw: ["lankle_yaw", -1],
        lhand_closure: ["rhand_closure", 1], rhand_closure: ["lhand_closure", 1],
      }[key];
      if (mirrorPair) {
        const [mKey, sgn] = mirrorPair;
        const mVal = val * sgn;
        updates[mKey] = mVal;
        cmdState[mKey] = mVal;
        const mInp = sliderMap.get(mKey);
        if (mInp) mInp.value = String(mVal);
        const mb = inspector.querySelector(`b[data-val="${mKey}"]`);
        if (mb) mb.textContent = formatSliderVal(mKey, mVal);
      }
    }
    sendWs({ type: "set_targets", robot: syncAll ? "all" : activeFocus, values: updates });
  }

  for (const inp of sliderInputs) {
    const key = inp.dataset.key;
    inp.oninput = () => onSliderChanged(key, parseFloat(inp.value));
    inp.ondblclick = () => {
      inp.value = "0";
      onSliderChanged(key, 0);
    };
  }

  panelBtn.onclick = () => {
    if (externalPanel) {
      showPanel = !showPanel;
      panelBtn.classList.toggle("on", showPanel);
      inspector.classList.toggle("collapsed", !showPanel);
      try {
        window.parent?.dispatchEvent(new CustomEvent("s2b-ext-panel-toggle", { detail: { visible: showPanel } }));
      } catch (_) {}
      return;
    }
    if (driverMode !== "live") {
      showPanel = true;
      panelBtn.classList.add("on");
      setDriverMode("live");
      return;
    }
    showPanel = !showPanel;
    panelBtn.classList.toggle("on", showPanel);
    inspector.classList.toggle("collapsed", !showPanel);
    document.body.classList.toggle("panel-open", showPanel);
  };

  gizmoBtn.onclick = () => {
    showGizmos = !showGizmos;
    gizmoBtn.classList.toggle("on", showGizmos);
    refreshGizmoAttachment();
  };

  triadBtn.onclick = () => {
    showTriads = !showTriads;
    triadBtn.classList.toggle("on", showTriads);
    refreshGizmoAttachment();
  };

  const toggleHands = () => {
    const nextHands = !handsMode;
    const nextTag = activeFocus === "all" && nextHands ? activeGizmoRobot : activeFocus;
    selectFocus(nextTag, nextHands);
  };
  handsBtn.onclick = toggleHands;
  dockHandsBtn.onclick = toggleHands;

  gridBtn.onclick = () => {
    showGrid = !showGrid;
    gridFloor.visible = showGrid && !paperWhite;
    gridBtn.classList.toggle("on", showGrid);
  };

  paperBtn.onclick = () => {
    paperWhite = !paperWhite;
    document.body.classList.toggle("paper-white", paperWhite);
    gridFloor.visible = showGrid && !paperWhite;
    paperBtn.classList.toggle("on", paperWhite);
  };

  labelsBtn.onclick = () => {
    showLabels = !showLabels;
    floorLabelsEl.classList.toggle("hidden", !showLabels);
    labelsBtn.classList.toggle("on", showLabels);
  };

  playBtn.onclick = () => setPlaying(!playing);

  function doReset(resetCam) {
    if (driverMode === "live") {
      syncSlidersFromCmd(PRESETS.neutral);
      sendWs({ type: "reset", robot: syncAll ? "all" : activeFocus, clear_cmd: true });
    } else {
      currentFrame = 0;
      scrubber.value = "0";
      applyReplayFrame(0);
    }
    if (resetCam) selectFocus("all", false);
  }
  resetBtn.onclick = () => doReset(true);
  resetAllBtn.onclick = () => doReset(false);

  copyJsonBtn.onclick = async () => {
    const txt = JSON.stringify(cmdState, null, 2);
    try {
      await navigator.clipboard.writeText(txt);
      copyJsonBtn.textContent = "Copied!";
      setTimeout(() => { copyJsonBtn.textContent = "Copy Targets"; }, 1200);
    } catch {
      console.log("Sparse5 Targets:", txt);
    }
  };

  scrubber.oninput = () => {
    currentFrame = parseFloat(scrubber.value);
    setPlaying(false);
    applyReplayFrame(currentFrame);
  };

  speedBtn.onclick = () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    speedBtn.textContent = `${speeds[speedIdx].toFixed(1)}×`;
  };

  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT") return;
    if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === "r" || e.key === "R") doReset(false);
    else if (e.key === "g" || e.key === "G") gridBtn.onclick();
    else if (e.key === "w" || e.key === "W") paperBtn.onclick();
    else if (e.key === "l" || e.key === "L") labelsBtn.onclick();
    else if (e.key === "h" || e.key === "H") toggleHands();
    else if (e.key === "i" || e.key === "I") panelBtn.onclick();
    else if (e.key === "m" || e.key === "M") gizmoBtn.onclick();
    else if (e.key === "a" || e.key === "A") triadBtn.onclick();
    else if (e.key === "q" || e.key === "Q") setTransformMode("6d");
    else if (e.key === "t" || e.key === "T") setTransformMode("translate");
    else if (e.key === "e" || e.key === "E") setTransformMode("rotate");
    else if (e.key === "0") selectFocus("all", false);
    else if (e.key === "1") selectFocus("g1", false);
    else if (e.key === "2") selectFocus("rp1", false);
    else if (e.key === "3") selectFocus("a3u", false);
    else if (e.key === "4") selectFocus("h2", false);
  });

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.getDrawingBufferSize(gridMat.uniforms.viewport.value);
  }
  window.addEventListener("resize", onResize);

  // Initialize scene, default Live WBC mode, and connect live WebSocket!
  applyReplayFrame(0);
  const urlParams = new URLSearchParams(window.location.search);
  const initFocus = urlParams.get("focus") || "all";
  if (urlParams.get("ext_panel") === "1") {
    externalPanel = true;
    showPanel = true;
    panelBtn.classList.add("on");
    document.body.classList.remove("panel-open");
    // Hide inside iframe immediately until parent adopts #inspector into the right-margin host
    inspector.style.display = "none";
  } else if (urlParams.get("panel") === "0") {
    showPanel = false;
    panelBtn.classList.remove("on");
  }
  window.__s2bMountExternalPanel = (hostEl) => {
    if (!hostEl || !inspector) return false;
    externalPanel = true;
    showPanel = true;
    panelBtn.classList.add("on");
    inspector.style.display = "";
    inspector.classList.remove("collapsed");
    hostEl.innerHTML = "";
    hostEl.appendChild(inspector);
    return true;
  };
  const initTmode = urlParams.get("tmode");
  if (initTmode === "6d" || initTmode === "translate" || initTmode === "rotate") {
    setTransformMode(initTmode);
  }
  setDriverMode(urlParams.get("mode") === "replay" ? "replay" : "live");
  const initFrame = urlParams.get("frame");
  if (initFrame !== null && !Number.isNaN(Number(initFrame))) {
    currentFrame = THREE.MathUtils.clamp(Number(initFrame), 0, T - 1);
    scrubber.value = String(currentFrame);
    setPlaying(false);
    applyReplayFrame(currentFrame);
  }
  if (urlParams.get("paper") === "1") {
    paperWhite = true;
    document.body.classList.add("paper-white");
    gridFloor.visible = false;
    paperBtn.classList.add("on");
  }
  if (urlParams.get("labels") === "0") {
    showLabels = false;
    floorLabelsEl.classList.add("hidden");
    labelsBtn.classList.remove("on");
  }
  if (urlParams.get("chrome") === "0") {
    document.querySelectorAll(".panel, #gizmoHud, #gizmoHudBg, #dock").forEach((el) => {
      el.style.display = "none";
    });
  }
  let cinemaMode = urlParams.get("cinema") === "1";
  const showReplayAxes = urlParams.get("replay_axes") === "1" || cinemaMode;

  // Build crisp 3D 6D End-Effector Coordinate Triads (Red +X, Green +Y, Blue +Z) in MuJoCo frame (mjRoot)
  // for Replay / Cinema capture, with zero-frame canonical SO(3) alignment across all 4 heterogeneous robots.
  const REPLAY_EE_IDX = {
    h2:  { lwrist: 61, rwrist: 12, lankle: 108, rankle: 114, torso: 3,  pelvis: 0 },
    a3u: { lwrist: 23, rwrist: 49, lankle: 75,  rankle: 82,  torso: 4,  pelvis: 0 },
    rp1: { lwrist: 22, rwrist: 46, lankle: 6,   rankle: 12,  torso: 14, pelvis: 0 },
    g1:  { lwrist: 27, rwrist: 47, lankle: 8,   rankle: 14,  torso: 17, pelvis: 0 },
  };

  function makeCinemaTriad(axisLen, dotHex, baseOpacity = 0.96, isOcta = false, xRay = false) {
    const grp = new THREE.Group();
    const shaftR = axisLen * 0.042;
    const coneR = axisLen * 0.108;
    const coneH = axisLen * 0.25;
    const shaftH = axisLen - coneH;
    const mats = [];

    const dotMat = new THREE.MeshBasicMaterial({
      color: dotHex,
      transparent: true,
      opacity: baseOpacity,
      toneMapped: false,
      depthTest: !xRay,
      depthWrite: !xRay,
    });
    mats.push(dotMat);
    const dotGeo = isOcta
      ? new THREE.OctahedronGeometry(axisLen * 0.155, 0)
      : new THREE.SphereGeometry(axisLen * 0.11, 18, 14);
    const dot = new THREE.Mesh(dotGeo, dotMat);
    if (xRay) dot.renderOrder = 26;
    grp.add(dot);

    const axesSpec = [
      [0xff3b30, new THREE.Vector3(1, 0, 0), [0, 0, -Math.PI / 2]], // +X Red (forward)
      [0x16c653, new THREE.Vector3(0, 1, 0), [0, 0, 0]],            // +Y Green (left)
      [0x0071e3, new THREE.Vector3(0, 0, 1), [Math.PI / 2, 0, 0]],  // +Z Blue (up)
    ];
    for (const [hex, dir, rot] of axesSpec) {
      const mat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: baseOpacity,
        toneMapped: false,
        depthTest: !xRay,
        depthWrite: !xRay,
      });
      mats.push(mat);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, shaftH, 12), mat);
      shaft.position.copy(dir).multiplyScalar(shaftH * 0.5);
      shaft.rotation.set(rot[0], rot[1], rot[2]);
      if (xRay) shaft.renderOrder = 25;
      grp.add(shaft);

      const cone = new THREE.Mesh(new THREE.ConeGeometry(coneR, coneH, 16), mat);
      cone.position.copy(dir).multiplyScalar(shaftH + coneH * 0.5);
      cone.rotation.set(rot[0], rot[1], rot[2]);
      if (xRay) cone.renderOrder = 25;
      grp.add(cone);
    }
    grp.userData.mats = mats;
    return grp;
  }

  const replayAxesGroup = new THREE.Group();
  replayAxesGroup.visible = showReplayAxes;
  mjRoot.add(replayAxesGroup);

  const replayAxesEntries = [];
  if (showReplayAxes) {
    // Capture exact frame-0 inverse quaternions so all 4 robots start in unified canonical (+X fwd, +Y left, +Z up) frame
    applyReplayFrame(0);
    for (const r of robots) {
      const idxMap = REPLAY_EE_IDX[r.spec.tag];
      if (!idxMap) continue;
      const isTall = r.spec.height_m > 1.55;
      const handLen = isTall ? 0.132 : 0.116;
      const footLen = isTall ? 0.142 : 0.124;
      const waistLen = isTall ? 0.122 : 0.106;
      // All 6 DeploySparse5 control keypoints: Hands (2) + Feet (2) + Upper-Waist Torso (Cyan) + Lower-Waist Pelvis (Pink)
      const specs = [
        ["lwrist", idxMap.lwrist, handLen,  0x0071e3, "hand",   0, false, false],
        ["rwrist", idxMap.rwrist, handLen,  0xf97316, "hand",   1, false, false],
        ["lankle", idxMap.lankle, footLen,  0x10b981, "foot",  -1, false, false],
        ["rankle", idxMap.rankle, footLen,  0x8b5cf6, "foot",  -1, false, false],
        ["torso",  idxMap.torso,  waistLen, 0x06b6d4, "torso", -1, true,  true],
        ["pelvis", idxMap.pelvis, waistLen, 0xec4899, "pelvis",-1, true,  true],
      ];
      for (const [kp, gi, len, hex, kind, gsiteIdx, isOcta, xRay] of specs) {
        const mesh = r.meshes[gi];
        if (!mesh) continue;
        const q0Inv = mesh.quaternion.clone().invert();
        const triad = makeCinemaTriad(len, hex, xRay ? 0.88 : 0.96, isOcta, xRay);
        replayAxesGroup.add(triad);
        replayAxesEntries.push({ r, kp, gi, kind, gsiteIdx, q0Inv, triad });
      }
    }
  }

  const _vGsite = new THREE.Vector3();
  const _vPelvis = new THREE.Vector3();
  const _vOff = new THREE.Vector3();
  function updateReplayAxes(frameFloat, opts = {}) {
    if (!replayAxesEntries.length) return;
    const fWrapped = ((frameFloat % T) + T) % T;
    const f0 = Math.floor(fWrapped);
    const f1 = (f0 + 1) % T;
    const alpha = fWrapped - f0;

    const handScale = opts.handScale ?? 1.0;
    const footScale = opts.footScale ?? 1.0;
    const waistScale = opts.waistScale ?? (opts.torsoScale && opts.torsoScale > 0 ? opts.torsoScale : 0.96);
    const handOpacity = opts.handOpacity ?? 0.96;
    const footOpacity = opts.footOpacity ?? 0.96;
    const waistOpacity = opts.waistOpacity ?? 0.88;

    for (const e of replayAxesEntries) {
      const m = e.r.meshes[e.gi];
      e.triad.quaternion.copy(m.quaternion).multiply(e.q0Inv);
      if (e.kind === "hand" && e.gsiteIdx >= 0) {
        const g0 = f0 * 6 + e.gsiteIdx * 3;
        const g1 = f1 * 6 + e.gsiteIdx * 3;
        const gs = e.r.gsites;
        _vGsite.set(
          gs[g0] + (gs[g1] - gs[g0]) * alpha,
          gs[g0 + 1] + (gs[g1 + 1] - gs[g0 + 1]) * alpha,
          gs[g0 + 2] + (gs[g1 + 2] - gs[g0 + 2]) * alpha
        );
        // Sit right on the palm/wrist junction so all 3 RGB arrows clear the fingers cleanly
        e.triad.position.lerpVectors(m.position, _vGsite, 0.72);
        e.triad.visible = handScale > 0.01 && handOpacity > 0.01;
        e.triad.scale.setScalar(Math.max(0.001, handScale));
        for (const mat of e.triad.userData.mats) mat.opacity = handOpacity;
      } else if (e.kind === "foot") {
        // Sit cleanly at the instep/forefoot center so +X (Red), +Y (Green), +Z (Blue) ALL protrude unmistakably
        _vOff.set(0.060, 0.0, 0.036).applyQuaternion(e.triad.quaternion);
        e.triad.position.copy(m.position).add(_vOff);
        e.triad.visible = footScale > 0.01 && footOpacity > 0.01;
        e.triad.scale.setScalar(Math.max(0.001, footScale));
        for (const mat of e.triad.userData.mats) mat.opacity = footOpacity;
      } else if (e.kind === "pelvis") {
        const p0 = f0 * 3;
        const p1 = f1 * 3;
        const pe = e.r.pelvis;
        e.triad.position.set(
          pe[p0] + (pe[p1] - pe[p0]) * alpha,
          pe[p0 + 1] + (pe[p1 + 1] - pe[p0 + 1]) * alpha,
          pe[p0 + 2] + (pe[p1 + 2] - pe[p0 + 2]) * alpha
        );
        e.triad.visible = waistScale > 0.01 && waistOpacity > 0.01;
        e.triad.scale.setScalar(Math.max(0.001, waistScale));
        for (const mat of e.triad.userData.mats) mat.opacity = waistOpacity;
      } else {
        // Upper-waist / Torso anchor along the torso spine (matches live_wbc_server.py exact 0.24*s_vis formula!)
        const p0 = f0 * 3;
        const p1 = f1 * 3;
        const pe = e.r.pelvis;
        _vPelvis.set(
          pe[p0] + (pe[p1] - pe[p0]) * alpha,
          pe[p0 + 1] + (pe[p1 + 1] - pe[p0 + 1]) * alpha,
          pe[p0 + 2] + (pe[p1 + 2] - pe[p0 + 2]) * alpha
        );
        const spineDz = e.r.spec.height_m > 1.55 ? 0.27 : 0.20;
        _vOff.set(0.0, 0.0, spineDz).applyQuaternion(e.triad.quaternion);
        e.triad.position.copy(_vPelvis).add(_vOff);
        e.triad.visible = waistScale > 0.01 && waistOpacity > 0.01;
        e.triad.scale.setScalar(Math.max(0.001, waistScale));
        for (const mat of e.triad.userData.mats) mat.opacity = waistOpacity;
      }
    }
  }
  if (showReplayAxes) updateReplayAxes(currentFrame);

  // Subtle floor awakening ripple rings under each robot for the Neural Boot startup sequence
  const bootRings = [];
  if (showReplayAxes) {
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 64);
    for (const r of robots) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x0071e3, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(r.spec.offset_xy[1], 0.004, r.spec.offset_xy[0]);
      mesh.visible = false;
      scene.add(mesh);
      bootRings.push({ mesh, mat, r });
    }
  }

  window.__s2bSeek = (f) => {
    setPlaying(false);
    currentFrame = THREE.MathUtils.clamp(Number(f), 0, T - 1);
    applyReplayFrame(currentFrame);
    if (showReplayAxes) updateReplayAxes(currentFrame);
    renderer.render(scene, camera);
  };

  window.__s2bCinemaFrame = (cfg) => {
    cinemaMode = true;
    setPlaying(false);
    camTransition = null;
    controls.enabled = false;
    const f = ((Number(cfg.frame) % T) + T) % T;
    currentFrame = f;
    applyReplayFrame(f);
    replayAxesGroup.visible = cfg.showAxes !== false;
    if (replayAxesGroup.visible) updateReplayAxes(f, cfg);

    // Drive subtle floor awakening pulse rings during Neural Boot startup
    const bp = Number(cfg.bootPulse || 0);
    for (const br of bootRings) {
      if (bp > 0.005 && bp < 0.995) {
        br.mesh.visible = true;
        const rad = 0.14 + bp * 0.44;
        br.mesh.scale.set(rad, rad, 1);
        br.mat.opacity = Math.sin(bp * Math.PI) * 0.42 * (1 - 0.35 * bp);
      } else {
        br.mesh.visible = false;
      }
    }

    if (typeof cfg.fov === "number") {
      camera.fov = cfg.fov;
      camera.updateProjectionMatrix();
    }
    camera.up.set(0, 1, 0);
    camera.position.set(cfg.camPos[0], cfg.camPos[1], cfg.camPos[2]);
    controls.target.set(cfg.camTarget[0], cfg.camTarget[1], cfg.camTarget[2]);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();

    // Steady studio lighting anchored to the 4-robot stage to avoid any shadow-map swimming during one-take flythrough
    const lc = cfg.lightCenter || [0.0, 0.0, -0.35];
    for (const [light, offset] of lightOffsets) {
      light.target.position.set(lc[0], lc[1], lc[2]);
      light.position.set(lc[0] + offset.x, lc[1] + offset.y, lc[2] + offset.z);
      light.target.updateMatrixWorld();
      light.updateMatrixWorld();
    }
    const ext = cfg.shadowExtent ?? 4.0;
    Object.assign(keyLight.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext });
    keyLight.shadow.camera.updateProjectionMatrix();

    const cw = window.innerWidth;
    const ch = window.innerHeight;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, cw, ch);
    renderer.clear();
    renderer.render(scene, camera);
  };

  activeFocus = initFocus;
  if (initFocus !== "all") activeGizmoRobot = initFocus;
  for (const btn of segButtons) btn.classList.toggle("on", btn.dataset.focus === activeFocus);
  startCameraFly(computeViewPreset(activeFocus, false), true);
  bootFill.style.width = "100%";
  boot.style.display = "none";
  if (externalPanel) {
    document.body.classList.add("ext-panel");
    try {
      const extHost = window.parent?.document?.getElementById("studioPanelHost");
      if (extHost) window.__s2bMountExternalPanel(extHost);
      window.parent?.dispatchEvent(new CustomEvent("s2b-studio-ready"));
    } catch (_) {}
  }
  if (!cinemaMode) connectLiveWs();

  // 9. 60/120 FPS Render Loop
  const projV = new THREE.Vector3();
  let lastNow = performance.now();

  renderer.setAnimationLoop((now) => {
    if (cinemaMode) return;
    const dt = Math.min((now - lastNow) / 1000, 0.1);
    lastNow = now;

    if (driverMode === "live" && wsConnected) {
      applyLivePoses(now);
    } else {
      if (playing) {
        currentFrame = (currentFrame + dt * baseFps * speeds[speedIdx]) % T;
        scrubber.value = currentFrame.toFixed(1);
        applyReplayFrame(currentFrame);
      }
    }

    if (camTransition) {
      camTransition.t = Math.min(1, camTransition.t + dt / camTransition.dur);
      const ease = 1 - Math.pow(1 - camTransition.t, 3);
      camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
      controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
      if (camTransition.t >= 1) camTransition = null;
    }

    controls.update();

    for (const [light, offset] of lightOffsets) {
      light.target.position.copy(controls.target);
      light.position.copy(controls.target).add(offset);
    }
    gridMat.uniforms.center.value.set(controls.target.x, controls.target.z);

    if (showLabels) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (const r of robots) {
        const [ox, oy] = r.spec.offset_xy;
        mjToThree(ox + 0.36, oy, 0.0, projV);
        projV.project(camera);
        const visible = projV.z < 1 && !handsMode;
        r.tagEl.style.opacity = visible ? "1" : "0";
        r.tagEl.style.pointerEvents = visible ? "auto" : "none";
        if (visible) {
          const sx = (projV.x * 0.5 + 0.5) * w;
          const sy = (-projV.y * 0.5 + 0.5) * h;
          r.tagEl.style.left = `${sx.toFixed(1)}px`;
          r.tagEl.style.top = `${Math.min(h - 108, sy + 6).toFixed(1)}px`;
        }
      }
    }

    // Render main studio scene + Blender-style floating 6D Manipulation Gizmo scissor pass
    const cw = window.innerWidth;
    const ch = window.innerHeight;
    if (activeBeaconRef && activeHalo.visible) {
      activeHalo.position.copy(activeBeaconRef.position);
      activeHalo.quaternion.copy(camera.quaternion);
      if (!isDraggingGizmo) {
        hudProxy.position.set(0, 0, 0);
        hudProxy.quaternion.copy(activeBeaconRef.quaternion);
      }
    }

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, cw, ch);
    renderer.clear();
    renderer.render(scene, camera);

    if (activeBeaconRef && !gizmoHudEl.classList.contains("hidden")) {
      hudCam.quaternion.copy(camera.quaternion);
      hudCam.position.set(0, 0, HUD_CAM_DIST).applyQuaternion(camera.quaternion);
      const r = gizmoHudEl.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        renderer.clearDepth();
        renderer.setScissorTest(true);
        renderer.setScissor(r.left, ch - r.bottom, r.width, r.height);
        renderer.setViewport(r.left, ch - r.bottom, r.width, r.height);
        renderer.render(hudScene, hudCam);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, cw, ch);
      }
    }
  });
}

main().catch((err) => {
  console.error(err);
  const bootMsg = document.getElementById("bootMsg");
  if (bootMsg) bootMsg.textContent = `Error: ${err.message}`;
});
