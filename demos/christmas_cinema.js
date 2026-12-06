/**
 * Photoreal Cinema LookDev V5 — Master Director (`christmas_cinema.js`)
 * for SparseToBody Part 3 (`part3_christmas_party` — 12-Humanoid 3-Wing Nordic Christmas Party).
 *
 * Orchestrates 4 strictly modular 100% procedural LookDev engines (zero external URLs):
 *   1. `./cinema/textures_pbr.js`     — Paired high-res Cool Nordic PBR maps/materials + alpha spruce fronds + AO/glow helpers
 *   2. `./cinema/architecture_set.js` — Open-Air 3-Wing Symmetric Nordic Pavilion Terrace (x ∈ [-6.10, +4.25], y ∈ [-2.48, +2.28]),
 *                                       0.92 m architectural balustrade fence with frosted terrace lanterns & spruce swags,
 *                                       standalone low-profile 3D relief stone hearth (z <= 1.48 m), symmetric 2.60x3.20 m Left Rug,
 *                                       mini frosted corner spruce, Neutral Apple-Studio PMREM & expanded 12-robot shadows
 *   3. `./cinema/hero_props.js`       — 1:1 MuJoCo physics-locked PBR prop skinning (490-frond spruce tree,
 *                                       84-frond gravity wreath, banquet feast, turned furniture, matte Persian rug,
 *                                       non-destructive floor Contact-AO under Entertainment Wing props)
 *   4. `./cinema/golden_retriever.js` — Stationary English Cream Golden Retriever plush toy on oval tartan mat
 *
 * Coordinate Convention (locked to demo_viewer/app.js):
 *   outerRoot.rotation.y = -PI/2, mjRoot.rotation.x = -PI/2
 *   => MuJoCo (mx, my, mz) -> Three.js World (my, mz, mx)
 *   - `arch.group`, `hero.group`, and `pup.group` mount directly inside `cinemaMj` (native MuJoCo Z-up).
 *   - `arch.worldLightsGroup` mounts directly inside `scene` (Three.js Y-up).
 *
 * Activates ONLY on `part3_christmas_party` (100% compatible with `piano_audio.js`) and cleanly restores
 * Apple-Studio white room on `unmount()`.
 */

import { createCinemaPBR } from "./cinema/textures_pbr.js";
import { buildCinemaArchitecture } from "./cinema/architecture_set.js";
import { buildCinemaHeroProps } from "./cinema/hero_props.js";
import { createGoldenRetriever } from "./cinema/golden_retriever.js";
import { createPetPlushies } from "./cinema/pet_plushies.js";

const CINEMA_CAMERA_PRESETS = [
  {
    id: "wide",
    label: "Wide Cinema",
    mjPos: [-0.92, -10.15, 3.45],
    mjTarget: [-0.92, -0.05, 0.88],
  },
  {
    id: "entertain",
    label: "Entertainment Wing",
    mjPos: [-4.25, -4.55, 2.15],
    mjTarget: [-4.40, -0.05, 0.92],
  },
  {
    id: "piano",
    label: "Piano Recital",
    mjPos: [-3.90, -0.58, 1.48],
    mjTarget: [-5.43, 0.92, 0.86],
  },
  {
    id: "jenga",
    label: "Coop Jenga",
    mjPos: [-3.70, -1.35, 1.42],
    mjTarget: [-3.70, 0.45, 0.98],
  },
  {
    id: "rubiks",
    label: "Rubik's Cube",
    mjPos: [-3.62, -2.60, 1.46],
    mjTarget: [-4.62, -1.30, 1.08],
  },
  {
    id: "cat_kangaroo",
    label: "Cat & Kangaroo",
    mjPos: [-3.52, -3.08, 0.58],
    mjTarget: [-3.52, -1.48, 0.25],
  },
  {
    id: "tree",
    label: "Tree & Stool",
    mjPos: [-0.25, -2.25, 1.62],
    mjTarget: [-1.70, 1.05, 0.92],
  },
  {
    id: "hearth",
    label: "Hearth & Wreath",
    mjPos: [0.15, -1.85, 1.56],
    mjTarget: [0.25, 1.58, 1.12],
  },
  {
    id: "banquet",
    label: "Banquet Feast",
    mjPos: [-1.15, -3.55, 1.54],
    mjTarget: [0.38, -1.75, 0.88],
  },
  {
    id: "stage",
    label: "Concert Stage",
    mjPos: [2.42, -3.75, 1.68],
    mjTarget: [2.62, 0.15, 0.98],
  },
  {
    id: "golden_retriever",
    label: "Golden Retriever",
    mjPos: [1.24, -1.70, 0.62],
    mjTarget: [1.10, -0.40, 0.24],
  },
];

const CINEMA_ORBIT_ALIASES = {
  orbit_left: {
    id: "orbit_left",
    label: "Left Fence Orbit",
    mjPos: [-9.05, -2.15, 2.28],
    mjTarget: [-2.10, 0.20, 0.88],
  },
  orbit_rear: {
    id: "orbit_rear",
    label: "Rear Terrace Orbit",
    mjPos: [-0.92, 6.05, 2.38],
    mjTarget: [-0.92, -0.15, 0.88],
  },
};

function mjToWorld(THREE, mx, my, mz) {
  return new THREE.Vector3(my, mz, mx);
}

function normalizePropMap(propMeshesByName, demoData) {
  const map = new Map();
  if (!propMeshesByName) return map;
  if (propMeshesByName instanceof Map) {
    for (const [k, v] of propMeshesByName.entries()) {
      if (v) map.set(k, v);
    }
  } else if (Array.isArray(propMeshesByName)) {
    for (const item of propMeshesByName) {
      if (!item) continue;
      const name = item.name || item.pr?.name;
      const mesh = item.mesh || item;
      if (name && mesh) map.set(name, mesh);
    }
  } else if (typeof propMeshesByName === "object") {
    for (const [k, v] of Object.entries(propMeshesByName)) {
      if (v) map.set(k, v);
    }
  }
  if (demoData && Array.isArray(demoData.prop_meta)) {
    for (const pm of demoData.prop_meta) {
      const m = map.get(pm.name) || map.get(pm.geom_key);
      if (m) {
        if (pm.name) map.set(pm.name, m);
        if (pm.prop_name && pm.part) map.set(`${pm.prop_name}:${pm.part}`, m);
      }
    }
  }
  return map;
}

export function createChristmasCinema({
  THREE,
  scene,
  renderer,
  camera,
  controls,
  keyLight = null,
  fillLight = null,
  rimLight = null,
  gridFloor = null,
  shadowFloor = null,
  shadowGroup = null,
  setCameraGoal = null,
}) {
  let mounted = false;
  let cinemaOuter = null;
  let cinemaMj = null;
  let savedState = null;
  let activeMeta = null;
  let activePropMap = null;
  let internalCamGoal = null;

  // Sub-modules owned by this mount lifecycle
  let pbr = null;
  let arch = null;
  let hero = null;
  let pup = null;
  let petPlushies = null;

  function findLightsAndFloorsOnScene() {
    const dirLights = [];
    let foundGrid = gridFloor;
    let foundShadow = shadowFloor;
    scene.traverse((obj) => {
      if (obj.isDirectionalLight) dirLights.push(obj);
      if (!foundGrid && obj.isMesh && obj.material && obj.material.isShaderMaterial) foundGrid = obj;
      if (!foundShadow && obj.isMesh && obj.material && obj.material.isShadowMaterial) foundShadow = obj;
    });
    return {
      kLight: keyLight || dirLights[0] || null,
      fLight: fillLight || dirLights[1] || null,
      rLight: rimLight || dirLights[2] || null,
      gFloor: foundGrid,
      sFloor: foundShadow,
    };
  }

  function resolveSimTimeSec(tSec, explicitSimTimeSec) {
    if (typeof explicitSimTimeSec === "number" && Number.isFinite(explicitSimTimeSec)) {
      return explicitSimTimeSec;
    }
    if (typeof document !== "undefined" && activeMeta && activeMeta.fps > 0) {
      const sc = document.getElementById("scrubber");
      if (sc && sc.value !== "" && Number.isFinite(Number(sc.value))) {
        return Number(sc.value) / activeMeta.fps;
      }
    }
    return tSec;
  }

  let stageOnly = false;

  function _initStageCore(demoData, propMeshesByName) {
    mounted = true;
    activeMeta = demoData || null;
    activePropMap = propMeshesByName ? normalizePropMap(propMeshesByName, demoData) : new Map();

    const found = findLightsAndFloorsOnScene();
    const clearCol = new THREE.Color();
    if (typeof renderer?.getClearColor === "function") {
      renderer.getClearColor(clearCol);
    }

    const kCam = found.kLight?.shadow?.camera || null;
    savedState = {
      background: scene.background,
      fog: scene.fog,
      environment: scene.environment,
      envIntensity: scene.environmentIntensity,
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure,
      clearColor: clearCol.clone(),
      clearAlpha: typeof renderer?.getClearAlpha === "function" ? renderer.getClearAlpha() : 1,
      hadCinemaClass:
        typeof document !== "undefined" && document.body
          ? document.body.classList.contains("cinema-mode")
          : false,
      gridVis: found.gFloor ? found.gFloor.visible : null,
      gridY: found.gFloor ? found.gFloor.position.y : null,
      shadowVis: found.sFloor ? found.sFloor.visible : null,
      shadowY: found.sFloor ? found.sFloor.position.y : null,
      shadowGroupVis: shadowGroup ? shadowGroup.visible : null,
      kLight: found.kLight
        ? {
            color: found.kLight.color.clone(),
            intensity: found.kLight.intensity,
            pos: found.kLight.position.clone(),
            tgt: found.kLight.target ? found.kLight.target.position.clone() : null,
            shadowBias: found.kLight.shadow ? found.kLight.shadow.bias : null,
            shadowRadius: found.kLight.shadow ? found.kLight.shadow.radius : null,
            shadowCam: kCam
              ? {
                  left: kCam.left,
                  right: kCam.right,
                  top: kCam.top,
                  bottom: kCam.bottom,
                  near: kCam.near,
                  far: kCam.far,
                }
              : null,
          }
        : null,
      fLight: found.fLight
        ? {
            color: found.fLight.color.clone(),
            intensity: found.fLight.intensity,
            pos: found.fLight.position.clone(),
            tgt: found.fLight.target ? found.fLight.target.position.clone() : null,
          }
        : null,
      rLight: found.rLight
        ? {
            color: found.rLight.color.clone(),
            intensity: found.rLight.intensity,
            pos: found.rLight.position.clone(),
            tgt: found.rLight.target ? found.rLight.target.position.clone() : null,
          }
        : null,
      found,
    };

    if (typeof document !== "undefined" && document.body) {
      document.body.classList.add("cinema-mode");
      if (document.head && !document.getElementById("cinema-neutral-studio-bg")) {
        const st = document.createElement("style");
        st.id = "cinema-neutral-studio-bg";
        st.textContent =
          "body.cinema-mode { background: radial-gradient(120% 90% at 50% 40%, var(--bg-top, #fbfbfd) 0%, var(--bg-mid, #f5f5f7) 60%, var(--bg-bot, #efeff2) 100%) !important; }" +
          "body.cinema-mode.pure-white { background: #ffffff !important; }";
        document.head.appendChild(st);
      }
    }

    cinemaOuter = new THREE.Group();
    cinemaOuter.name = "christmas_cinema_outer";
    cinemaOuter.rotation.y = -Math.PI / 2;
    cinemaMj = new THREE.Group();
    cinemaMj.name = "christmas_cinema_mj";
    cinemaMj.rotation.x = -Math.PI / 2;
    cinemaOuter.add(cinemaMj);
    scene.add(cinemaOuter);

    pbr = createCinemaPBR(THREE, renderer);
    arch = buildCinemaArchitecture(THREE, renderer, pbr, {
      kLight: found.kLight,
      fLight: found.fLight,
      rLight: found.rLight,
    });
    if (arch.group) cinemaMj.add(arch.group);
    if (arch.worldLightsGroup) scene.add(arch.worldLightsGroup);

    pup = createGoldenRetriever(THREE, pbr);
    if (pup.group) cinemaMj.add(pup.group);
    petPlushies = createPetPlushies(THREE, pbr);
    if (petPlushies.group) cinemaMj.add(petPlushies.group);

    scene.background = null;
    scene.fog = null;
    if (arch.parlorEnvTex) scene.environment = arch.parlorEnvTex;
    scene.environmentIntensity = 0.80;
    if (typeof renderer?.setClearColor === "function") {
      renderer.setClearColor(0x000000, 0);
    }
    renderer.toneMapping =
      THREE.NeutralToneMapping !== undefined ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    if (found.gFloor) {
      found.gFloor.position.y = -0.012;
      found.gFloor.visible = savedState.gridVis !== null ? savedState.gridVis : true;
    }
    if (found.sFloor) {
      found.sFloor.position.y = -0.011;
      found.sFloor.visible = true;
    }
    if (shadowGroup) shadowGroup.visible = true;
  }

  function mountStageOnly() {
    if (mounted) return;
    stageOnly = true;
    _initStageCore(null, null);
    if (typeof pup?.update === "function") pup.update(0, 0.016, 0);
  }

  function attachHeroProps(demoData, propMeshesByName) {
    if (!mounted) {
      mount(demoData, propMeshesByName);
      return hero?.group || null;
    }
    stageOnly = false;
    activeMeta = demoData || null;
    activePropMap = normalizePropMap(propMeshesByName, demoData);
    if (hero) {
      if (hero.group && hero.group.parent) hero.group.parent.remove(hero.group);
      try { hero.dispose?.(); } catch (_) {}
      hero = null;
    }
    hero = buildCinemaHeroProps(THREE, pbr, demoData, activePropMap);
    if (hero.group && cinemaMj) cinemaMj.add(hero.group);
    if (typeof hero?.syncMovingProps === "function") hero.syncMovingProps(activePropMap);
    const sim0 = resolveSimTimeSec(0, undefined);
    if (typeof pup?.update === "function") pup.update(0, 0.016, sim0);
    return hero?.group || null;
  }

  function mount(demoData, propMeshesByName) {
    if (mounted && stageOnly) {
      attachHeroProps(demoData, propMeshesByName);
      return;
    }
    if (mounted) unmount();
    stageOnly = false;
    _initStageCore(demoData, propMeshesByName);
    hero = buildCinemaHeroProps(THREE, pbr, demoData, activePropMap);
    if (hero.group) cinemaMj.add(hero.group);
    if (typeof hero?.syncMovingProps === "function") hero.syncMovingProps(activePropMap);
    const sim0 = resolveSimTimeSec(0, undefined);
    if (typeof pup?.update === "function") pup.update(0, 0.016, sim0);
  }

  function update(tSec = 0, dtSec = 0.016, propMeshesByName = null, simTimeSec = undefined) {
    if (!mounted) return;
    const dt = Math.min(0.05, Math.max(0.001, dtSec || 0.016));
    const propMap = propMeshesByName ? normalizePropMap(propMeshesByName, activeMeta) : activePropMap;
    const simT = resolveSimTimeSec(tSec, simTimeSec);

    // 1. 1:1 rigid-body prop lockstep (gravity-hung wreath & dynamic step-stool contact-AO)
    if (typeof hero?.syncMovingProps === "function") {
      hero.syncMovingProps(propMap);
    }

    // 2. Hero prop micro-animation (tree fairy halos & banquet beeswax candle flames)
    if (typeof hero?.anim?.update === "function") {
      hero.anim.update(tSec, dt);
    }

    // 3. Living-room architecture animation (hearth flames, flickering firelight, 65 ember sparks,
    //    twinkling garlands/curtain, 220 depth-layered snowflakes & 100 warm bokeh motes)
    if (typeof arch?.anim?.update === "function") {
      arch.anim.update(tSec, dt);
    }

    // 4. English Cream Golden Retriever (4-act choreography synced to simT + live breathing/blinking/tail wag!)
    if (typeof pup?.update === "function") {
      pup.update(tSec, dt, simT);
    }

    // 5. Fallback smooth camera easing if host didn't provide setCameraGoal
    if (internalCamGoal && camera && controls) {
      camera.position.lerp(internalCamGoal.pos, 0.12);
      controls.target.lerp(internalCamGoal.target, 0.12);
      if (camera.position.distanceTo(internalCamGoal.pos) < 0.015) {
        internalCamGoal = null;
      }
    }
  }

  function setCameraPreset(name, snap = false) {
    if (!name) return null;
    const norm = String(name).trim().toLowerCase();
    const preset =
      CINEMA_ORBIT_ALIASES[norm] ||
      CINEMA_CAMERA_PRESETS.find((p) => p.id === norm || p.label.toLowerCase() === norm) ||
      CINEMA_CAMERA_PRESETS.find((p) => p.label.toLowerCase().includes(norm)) ||
      CINEMA_CAMERA_PRESETS[0];

    const pos = mjToWorld(THREE, preset.mjPos[0], preset.mjPos[1], preset.mjPos[2]);
    const target = mjToWorld(THREE, preset.mjTarget[0], preset.mjTarget[1], preset.mjTarget[2]);

    if (typeof setCameraGoal === "function") {
      setCameraGoal(pos, target, snap);
      internalCamGoal = null;
    } else if (snap && camera && controls) {
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
      internalCamGoal = null;
    } else {
      internalCamGoal = { pos, target };
    }
    return preset;
  }

  function getCameraPresets() {
    return CINEMA_CAMERA_PRESETS.map(({ id, label }) => ({ id, label }));
  }

  function unmount() {
    if (!mounted) return;
    mounted = false;
    stageOnly = false;
    internalCamGoal = null;

    // Dispose in strict reverse dependency order so shared PBR maps are freed last (zero double-dispose!)
    if (petPlushies) {
      if (petPlushies.group && petPlushies.group.parent) petPlushies.group.parent.remove(petPlushies.group);
      try { petPlushies.dispose?.(); } catch (_) {}
      petPlushies = null;
    }
    if (pup) {
      if (pup.group && pup.group.parent) pup.group.parent.remove(pup.group);
      try { pup.dispose?.(); } catch (_) {}
      pup = null;
    }
    if (hero) {
      if (hero.group && hero.group.parent) hero.group.parent.remove(hero.group);
      try { hero.dispose?.(); } catch (_) {}
      hero = null;
    }
    if (arch) {
      if (arch.group && arch.group.parent) arch.group.parent.remove(arch.group);
      if (arch.worldLightsGroup && arch.worldLightsGroup.parent) {
        arch.worldLightsGroup.parent.remove(arch.worldLightsGroup);
      }
      try { arch.dispose?.(); } catch (_) {}
      arch = null;
    }
    if (pbr) {
      try { pbr.dispose?.(); } catch (_) {}
      pbr = null;
    }

    if (cinemaOuter) {
      scene.remove(cinemaOuter);
      cinemaOuter = null;
      cinemaMj = null;
    }
    activeMeta = null;
    activePropMap = null;

    // Restore exact original Apple-Studio white room, lighting, PMREM environment & shadow frustum
    if (savedState) {
      if (typeof document !== "undefined") {
        const st = document.getElementById("cinema-neutral-studio-bg");
        if (st && st.parentNode) st.parentNode.removeChild(st);
        if (document.body && !savedState.hadCinemaClass) {
          document.body.classList.remove("cinema-mode");
        }
      }
      scene.background = savedState.background;
      scene.fog = savedState.fog;
      scene.environment = savedState.environment;
      scene.environmentIntensity = savedState.envIntensity;
      renderer.toneMapping = savedState.toneMapping;
      renderer.toneMappingExposure = savedState.exposure;
      if (typeof renderer?.setClearColor === "function") {
        renderer.setClearColor(savedState.clearColor, savedState.clearAlpha);
      }

      const { found } = savedState;
      if (found.gFloor) {
        if (savedState.gridVis !== null) found.gFloor.visible = savedState.gridVis;
        if (savedState.gridY !== null) found.gFloor.position.y = savedState.gridY;
      }
      if (found.sFloor) {
        if (savedState.shadowVis !== null) found.sFloor.visible = savedState.shadowVis;
        if (savedState.shadowY !== null) found.sFloor.position.y = savedState.shadowY;
      }
      if (shadowGroup && savedState.shadowGroupVis !== null) shadowGroup.visible = savedState.shadowGroupVis;

      if (found.kLight && savedState.kLight) {
        found.kLight.color.copy(savedState.kLight.color);
        found.kLight.intensity = savedState.kLight.intensity;
        found.kLight.position.copy(savedState.kLight.pos);
        if (found.kLight.target && savedState.kLight.tgt) {
          found.kLight.target.position.copy(savedState.kLight.tgt);
          found.kLight.target.updateMatrixWorld();
        }
        if (found.kLight.shadow) {
          if (savedState.kLight.shadowBias !== null) found.kLight.shadow.bias = savedState.kLight.shadowBias;
          if (savedState.kLight.shadowRadius !== null) found.kLight.shadow.radius = savedState.kLight.shadowRadius;
          if (found.kLight.shadow.camera && savedState.kLight.shadowCam) {
            Object.assign(found.kLight.shadow.camera, savedState.kLight.shadowCam);
            found.kLight.shadow.camera.updateProjectionMatrix();
          }
        }
      }
      if (found.fLight && savedState.fLight) {
        found.fLight.color.copy(savedState.fLight.color);
        found.fLight.intensity = savedState.fLight.intensity;
        found.fLight.position.copy(savedState.fLight.pos);
        if (found.fLight.target && savedState.fLight.tgt) {
          found.fLight.target.position.copy(savedState.fLight.tgt);
          found.fLight.target.updateMatrixWorld();
        }
      }
      if (found.rLight && savedState.rLight) {
        found.rLight.color.copy(savedState.rLight.color);
        found.rLight.intensity = savedState.rLight.intensity;
        found.rLight.position.copy(savedState.rLight.pos);
        if (found.rLight.target && savedState.rLight.tgt) {
          found.rLight.target.position.copy(savedState.rLight.tgt);
          found.rLight.target.updateMatrixWorld();
        }
      }
      savedState = null;
    }
  }

  return {
    mount,
    mountStageOnly,
    attachHeroProps,
    isStageMounted: () => mounted && stageOnly,
    update,
    setCameraPreset,
    getCameraPresets,
    unmount,
  };
}
