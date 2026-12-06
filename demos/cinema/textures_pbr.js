/**
 * Photoreal Procedural PBR Texture & Material Forge for Part 3 Christmas House Party Cinema V3.
 *
 * 100% Procedural High-Res CanvasTextures (zero external URLs, deterministic PRNG).
 * - Proper SRGBColorSpace on all albedo maps, linear (NoColorSpace) on all bump & roughness maps.
 * - Paired { map, bumpMap, roughnessMap } sets crafted for warm parlor PMREM + ACESFilmicToneMapping.
 * - Native MuJoCo +Z-up helper conventions (`makeAOShadowDisc` lies flat in XY floor plane, +Z normal).
 *
 * Contract:
 *   export function createCinemaPBR(THREE, renderer = null)
 *     -> { maps, materials, texturesToDispose, makeAOShadowDisc, makeGlowSprite, dispose }
 */

// ---------------------------------------------------------------------------
// Deterministic PRNG & Seamless 2D Tileable fBM Noise
// ---------------------------------------------------------------------------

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

function hash2D(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileValueNoise(x, y, periodX, periodY, seed) {
  const gx = ((x % periodX) + periodX) % periodX;
  const gy = ((y % periodY) + periodY) % periodY;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const x1 = (x0 + 1) % periodX;
  const y1 = (y0 + 1) % periodY;
  const fx = gx - x0;
  const fy = gy - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function tileFbm(u, v, basePeriodX, basePeriodY, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileValueNoise(u * px, v * py, px, py, seed + o * 101);
    norm += amp;
    amp *= 0.5;
    px *= 2;
    py *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function fillRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Texture Wrapping Helper (Tracks EVERY Texture for Leak-Free Disposal)
// ---------------------------------------------------------------------------

function createTextureRegistrar(THREE, maxAniso, texturesToDispose) {
  function register(canvas, { srgb = false, repeatX = 1, repeatY = 1, clamp = false, aniso = maxAniso } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    if (srgb) {
      tex.colorSpace = THREE.SRGBColorSpace;
    } else if (THREE.NoColorSpace !== undefined) {
      tex.colorSpace = THREE.NoColorSpace;
    }
    if (clamp) {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    } else {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    texturesToDispose.push(tex);
    return tex;
  }
  return register;
}

// ---------------------------------------------------------------------------
// 1. Aged Herringbone Smoked Walnut & Oak Parquet (1024x1024)
// ---------------------------------------------------------------------------

function buildParquetSet(reg) {
  const S = 1024;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  // Clean cool gray-taupe beveled ash-oak groove base (ZERO dark brown/orange!)
  ctx.fillStyle = "#8a8680";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#222222";
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = "#dcdcdc"; // matte grooves (roughness ~0.86)
  rctx.fillRect(0, 0, S, S);

  const rng = mulberry32(20261225);
  const plankW = 64;
  const plankL = 256;
  // Light Nordic bleached ash-oak herringbone (#ccc8c0 to #b5b0a7, cool subtle gray-taupe!)
  const palette = [
    [204, 200, 192],
    [194, 190, 183],
    [209, 205, 198],
    [186, 181, 174],
    [199, 195, 188],
    [181, 176, 167],
    [206, 203, 196],
    [190, 186, 179],
  ];

  const drawPlank = (x, y, w, h, horizontal) => {
    const base = palette[Math.floor(rng() * palette.length)];
    const jitter = (rng() - 0.5) * 12;
    const r = Math.max(162, Math.min(220, Math.round(base[0] + jitter)));
    const g = Math.max(158, Math.min(216, Math.round(base[1] + jitter * 0.96)));
    const b = Math.max(152, Math.min(211, Math.round(base[2] + jitter * 0.94)));

    const bevel = 1.6;
    const px = x + bevel;
    const py = y + bevel;
    const pw = w - bevel * 2;
    const ph = h - bevel * 2;

    // Subtle longitudinal tone shift along each bleached ash-oak plank
    const grad = horizontal
      ? ctx.createLinearGradient(px, py, px + pw, py)
      : ctx.createLinearGradient(px, py, px, py + ph);
    const d0 = 0.95 + rng() * 0.04;
    const d1 = 0.99 + rng() * 0.04;
    const d2 = 0.94 + rng() * 0.04;
    grad.addColorStop(0, `rgb(${clampByte(r * d0)},${clampByte(g * d0)},${clampByte(b * d0)})`);
    grad.addColorStop(0.5, `rgb(${clampByte(r * d1)},${clampByte(g * d1)},${clampByte(b * d1)})`);
    grad.addColorStop(1, `rgb(${clampByte(r * d2)},${clampByte(g * d2)},${clampByte(b * d2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, pw, ph);

    // Subtle cool-gray micro-bevel seam inside each plank perimeter
    ctx.strokeStyle = "rgba(96,94,90,0.28)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(px + 0.7, py + 0.7, pw - 1.4, ph - 1.4);

    // Base height in bump & matte-satin Nordic oak soap-finish roughness (0.36 - 0.54 -> 92..138)
    const bBase = Math.round(188 + (rng() - 0.5) * 24);
    bctx.fillStyle = `rgb(${bBase},${bBase},${bBase})`;
    bctx.fillRect(px + 1.2, py + 1.2, pw - 2.4, ph - 2.4);
    bctx.strokeStyle = "rgba(96,96,96,0.70)";
    bctx.lineWidth = 2.0;
    bctx.strokeRect(px + 1.0, py + 1.0, pw - 2.0, ph - 2.0);

    const rBase = Math.round(94 + rng() * 42); // 0.37 - 0.53 matte-satin ash-oak
    rctx.fillStyle = `rgb(${rBase},${rBase},${rBase})`;
    rctx.fillRect(px, py, pw, ph);

    // Subtle cool gray-taupe natural ash grain fibers + matched pore bump & satin streaks
    const nFibers = 24;
    const waveAmp = 2.0 + rng() * 3.2;
    const wavePhase = rng() * Math.PI * 2;
    for (let i = 0; i < nFibers; i++) {
      const f = (i + 0.2 + rng() * 0.6) / nFibers;
      const isDark = rng() > 0.38;
      const alpha = isDark ? (0.06 + rng() * 0.11) : (0.05 + rng() * 0.08);
      ctx.strokeStyle = isDark
        ? `rgba(116,112,106,${alpha.toFixed(3)})`
        : `rgba(232,230,226,${alpha.toFixed(3)})`;
      ctx.lineWidth = 0.7 + rng() * 1.4;

      const bStroke = isDark ? "rgba(130,130,130,0.26)" : "rgba(220,220,220,0.22)";
      const rStroke = isDark ? "rgba(148,148,148,0.30)" : "rgba(86,86,86,0.22)";

      for (const [targetCtx, strokeCol, lw] of [
        [ctx, ctx.strokeStyle, ctx.lineWidth],
        [bctx, bStroke, 0.9],
        [rctx, rStroke, 1.3],
      ]) {
        targetCtx.strokeStyle = strokeCol;
        targetCtx.lineWidth = lw;
        targetCtx.beginPath();
        if (horizontal) {
          const ly = py + f * ph;
          targetCtx.moveTo(px, ly);
          targetCtx.bezierCurveTo(
            px + pw * 0.33, ly + Math.sin(wavePhase + f * 5) * waveAmp,
            px + pw * 0.66, ly - Math.cos(wavePhase + f * 4) * waveAmp,
            px + pw, ly
          );
        } else {
          const lx = px + f * pw;
          targetCtx.moveTo(lx, py);
          targetCtx.bezierCurveTo(
            lx + Math.sin(wavePhase + f * 5) * waveAmp, py + ph * 0.33,
            lx - Math.cos(wavePhase + f * 4) * waveAmp, py + ph * 0.66,
            lx, py + ph
          );
        }
        targetCtx.stroke();
      }
    }

    // Occasional very delicate pale ash-oak knot
    if (rng() < 0.12) {
      const kx = px + pw * (0.20 + rng() * 0.60);
      const ky = py + ph * (0.20 + rng() * 0.60);
      const kr = 2.0 + rng() * 3.4;
      ctx.fillStyle = "rgba(132,126,118,0.26)";
      ctx.beginPath();
      ctx.ellipse(kx, ky, horizontal ? kr * 1.8 : kr * 0.72, horizontal ? kr * 0.72 : kr * 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gentle matte-satin sheen variation across each plank
    const rGrad = horizontal
      ? rctx.createLinearGradient(px, py, px, py + ph)
      : rctx.createLinearGradient(px, py, px + pw, py);
    rGrad.addColorStop(0, "rgba(148,148,148,0.16)");
    rGrad.addColorStop(0.5, "rgba(88,88,88,0.14)");
    rGrad.addColorStop(1, "rgba(148,148,148,0.16)");
    rctx.fillStyle = rGrad;
    rctx.fillRect(px, py, pw, ph);
  };

  // Exact zero-overlap, zero-gap 4:1 herringbone tiling (period 8 cells = 512px -> seamless 2x2 in 1024px):
  //   Horizontal (4x1) at (gx - gy) mod 8 === 0 covers residues {0,1,2,3};
  //   Vertical   (1x4) at (gx - gy) mod 8 === 7 covers residues {7,6,5,4}.
  const step = plankW;
  const cols = S / step;
  for (let gy = -4; gy < cols + 4; gy++) {
    for (let gx = -4; gx < cols + 4; gx++) {
      const mod8 = (((gx - gy) % 8) + 8) % 8;
      if (mod8 === 0) {
        drawPlank(gx * step, gy * step, plankL, plankW, true);
      } else if (mod8 === 7) {
        drawPlank(gx * step, gy * step, plankW, plankL, false);
      }
    }
  }

  // Crisp cool Nordic lime-soap finish pass (ZERO yellow glaze!)
  ctx.fillStyle = "rgba(228,236,246,0.04)";
  ctx.fillRect(0, 0, S, S);

  return {
    map: reg(cCol, { srgb: true, repeatX: 4.5, repeatY: 3.6 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 4.5, repeatY: 3.6 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 4.5, repeatY: 3.6 }),
  };
}

// ---------------------------------------------------------------------------
// 2. Crisp Cool Off-White / Alabaster Architectural Wall Plaster (512x512)
// ---------------------------------------------------------------------------

function buildPlasterSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgCol = ctx.createImageData(S, S);
  const imgBmp = bctx.createImageData(S, S);
  const imgRgh = rctx.createImageData(S, S);
  const dc = imgCol.data;
  const db = imgBmp.data;
  const dr = imgRgh.data;

  // Crisp cool alabaster #eff2f6 (239, 242, 246) to #e4e9f0 (228, 233, 240) — ZERO yellow!
  for (let y = 0; y < S; y++) {
    const v = y / S;
    const vertShade = 0.97 + 0.03 * Math.sin(v * Math.PI);
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const cloud = tileFbm(u, v, 4, 4, 4, 7731);
      const trowel = tileFbm(u * 1.5 + 0.17, v * 0.75 + 0.41, 6, 4, 3, 7793);
      const grit = hash2D(x, y, 7817);

      const mix = (cloud * 0.62 + trowel * 0.38 - 0.5) * 14 + (grit - 0.5) * 4;
      const idx = (y * S + x) * 4;
      dc[idx] = clampByte((235 + mix) * vertShade);
      dc[idx + 1] = clampByte((239 + mix * 0.98) * vertShade);
      dc[idx + 2] = clampByte((244 + mix * 0.96) * vertShade);
      dc[idx + 3] = 255;

      const bv = clampByte(128 + (trowel - 0.5) * 62 + (grit - 0.5) * 26);
      db[idx] = db[idx + 1] = db[idx + 2] = bv;
      db[idx + 3] = 255;

      // Clean matte-satin architectural plaster roughness 0.76 - 0.90 (194 - 230)
      const rv = clampByte(212 + (0.5 - trowel) * 32 + (grit - 0.5) * 12);
      dr[idx] = dr[idx + 1] = dr[idx + 2] = rv;
      dr[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bctx.putImageData(imgBmp, 0, 0);
  rctx.putImageData(imgRgh, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 3.0, repeatY: 1.5 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 3.0, repeatY: 1.5 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 3.0, repeatY: 1.5 }),
  };
}

// ---------------------------------------------------------------------------
// 3. Modern Cool Nordic Mist-Slate / Pale Blue-Gray Wainscot Paneling (512x512)
// ---------------------------------------------------------------------------

function buildWainscotSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgCol = ctx.createImageData(S, S);
  const imgBmp = bctx.createImageData(S, S);
  const imgRgh = rctx.createImageData(S, S);
  const dc = imgCol.data;
  const db = imgBmp.data;
  const dr = imgRgh.data;

  // Cool Nordic mist-slate #c7d0da (199,208,218) to #b9c4d0 (185,196,208) satin eggshell
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const grain = tileFbm(u, v, 16, 4, 4, 3313);
      const brush = tileFbm(u, v, 32, 6, 3, 3361);
      const micro = hash2D(x, y, 3389);

      const d = (grain - 0.5) * 14 + (brush - 0.5) * 7 + (micro - 0.5) * 3;
      const idx = (y * S + x) * 4;
      dc[idx] = clampByte(192 + d * 0.95);
      dc[idx + 1] = clampByte(202 + d * 0.98);
      dc[idx + 2] = clampByte(213 + d * 1.00);
      dc[idx + 3] = 255;

      const bv = clampByte(128 + (grain - 0.5) * 48 + (brush - 0.5) * 36);
      db[idx] = db[idx + 1] = db[idx + 2] = bv;
      db[idx + 3] = 255;

      // Satin eggshell painted millwork 0.46 - 0.62 (117 - 158)
      const rv = clampByte(138 + (0.5 - brush) * 34 + (micro - 0.5) * 12);
      dr[idx] = dr[idx + 1] = dr[idx + 2] = rv;
      dr[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bctx.putImageData(imgBmp, 0, 0);
  rctx.putImageData(imgRgh, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 2.0, repeatY: 1.0 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 2.0, repeatY: 1.0 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 2.0, repeatY: 1.0 }),
  };
}

// ---------------------------------------------------------------------------
// 4. Cool Pale Nordic Architectural Limestone Fireplace Masonry (1024x1024)
// ---------------------------------------------------------------------------

function buildStoneSet(reg) {
  const S = 1024;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  // Clean pale architectural light-gray lime mortar #dce0e6
  ctx.fillStyle = "#dce0e6";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#282828";
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = "#f0f0f0";
  rctx.fillRect(0, 0, S, S);

  const rng = mulberry32(9911);
  const rows = 10;
  const rowH = S / rows;
  // Pale cool Nordic architectural limestone (#cfd4dc to #bcc3ce — ZERO yellow/tan bricks!)
  const tones = [
    [207, 212, 220],
    [195, 201, 210],
    [212, 217, 224],
    [188, 195, 206],
    [201, 207, 216],
    [215, 219, 226],
    [192, 198, 208],
  ];

  // Draw crisp Nordic honed-chiseled ashlar limestone blocks
  for (let r = 0; r < rows; r++) {
    let x = -(rng() * 72);
    const y = r * rowH;
    while (x < S + 60) {
      const bw = 110 + rng() * 118;
      const tone = tones[Math.floor(rng() * tones.length)];
      const j = (rng() - 0.5) * 14;
      const cr = clampByte(tone[0] + j);
      const cg = clampByte(tone[1] + j * 0.98);
      const cb = clampByte(tone[2] + j * 0.96);

      const gap = 4.2;
      const bx = x + gap;
      const by = y + gap;
      const w = bw - gap * 2;
      const h = rowH - gap * 2;

      const g = ctx.createLinearGradient(bx, by, bx + w * 0.4, by + h);
      g.addColorStop(0, `rgb(${clampByte(cr * 1.03)},${clampByte(cg * 1.03)},${clampByte(cb * 1.03)})`);
      g.addColorStop(0.55, `rgb(${cr},${cg},${cb})`);
      g.addColorStop(1, `rgb(${clampByte(cr * 0.94)},${clampByte(cg * 0.94)},${clampByte(cb * 0.95)})`);
      fillRoundedRect(ctx, bx, by, w, h, 5);
      ctx.fillStyle = g;
      ctx.fill();

      // Subtle cool mineral limestone veining & fine honed pore grain
      ctx.save();
      ctx.clip();
      for (let s = 0; s < 5; s++) {
        const sy = by + (s + rng()) * (h / 5);
        ctx.strokeStyle = rng() > 0.5 ? "rgba(244,248,255,0.12)" : "rgba(116,124,136,0.10)";
        ctx.lineWidth = 2 + rng() * 4.5;
        ctx.beginPath();
        ctx.moveTo(bx, sy);
        ctx.bezierCurveTo(bx + w * 0.35, sy + (rng() - 0.5) * 8, bx + w * 0.7, sy + (rng() - 0.5) * 8, bx + w, sy);
        ctx.stroke();
      }
      for (let k = 0; k < 52; k++) {
        ctx.fillStyle = rng() > 0.48 ? "rgba(246,249,255,0.10)" : "rgba(110,118,132,0.12)";
        ctx.fillRect(bx + rng() * w, by + rng() * h, 2 + rng() * 4.5, 2 + rng() * 3.5);
      }
      ctx.restore();

      // Clean cool architectural shadow edge (soft gray, never black!)
      fillRoundedRect(ctx, bx + 1, by + 1, w - 2, h - 2, 4);
      ctx.strokeStyle = "rgba(130,138,150,0.28)";
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Bump: protruding honed limestone block with subtle bevel
      const bv = Math.round(170 + rng() * 60);
      fillRoundedRect(bctx, bx + 2, by + 2, w - 4, h - 4, 5);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fill();
      bctx.strokeStyle = "rgba(105,105,105,0.72)";
      bctx.lineWidth = 3.5;
      bctx.stroke();

      // Roughness: matte architectural limestone 0.76 - 0.92 (194 - 235)
      const rv = Math.round(196 + rng() * 36);
      fillRoundedRect(rctx, bx, by, w, h, 5);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fill();

      x += bw;
    }
  }

  // Fine mineral limestone grit onto bump map
  const imgB = bctx.getImageData(0, 0, S, S);
  const bd = imgB.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const grit = (hash2D(x, y, 9973) - 0.5) * 24;
      const v = clampByte(bd[i] + grit);
      bd[i] = bd[i + 1] = bd[i + 2] = v;
    }
  }
  bctx.putImageData(imgB, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 1.5, repeatY: 2.2 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 1.5, repeatY: 2.2 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 1.5, repeatY: 2.2 }),
  };
}

// ---------------------------------------------------------------------------
// 5. Figured Dark Walnut & Warm Quarter-Sawn Honey Oak (512x512 each)
// ---------------------------------------------------------------------------

function buildFiguredWoodSet(reg, { seed, baseRGB, darkRGB, lightRGB, roughMin, roughMax, repeatX = 1, repeatY = 1 }) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgCol = ctx.createImageData(S, S);
  const imgBmp = bctx.createImageData(S, S);
  const imgRgh = rctx.createImageData(S, S);
  const dc = imgCol.data;
  const db = imgBmp.data;
  const dr = imgRgh.data;

  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // Elongated wood rings warped by organic fBM
      const warp = tileFbm(u, v, 3, 6, 4, seed) * 2.4;
      const ringCoord = v * 14.0 + warp * 2.2;
      const ring = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2);
      const sharpRing = Math.pow(ring, 0.65);
      const fineFiber = tileFbm(u, v, 8, 48, 3, seed + 53);
      const pore = hash2D(x >> 1, y, seed + 97);
      const poreDip = pore < 0.08 ? -0.22 : 0.0;

      const t = Math.max(0, Math.min(1, sharpRing * 0.65 + fineFiber * 0.35 + poreDip));
      const idx = (y * S + x) * 4;
      const r = t < 0.5 ? lerp(darkRGB[0], baseRGB[0], t * 2) : lerp(baseRGB[0], lightRGB[0], (t - 0.5) * 2);
      const g = t < 0.5 ? lerp(darkRGB[1], baseRGB[1], t * 2) : lerp(baseRGB[1], lightRGB[1], (t - 0.5) * 2);
      const b = t < 0.5 ? lerp(darkRGB[2], baseRGB[2], t * 2) : lerp(baseRGB[2], lightRGB[2], (t - 0.5) * 2);

      dc[idx] = clampByte(r);
      dc[idx + 1] = clampByte(g);
      dc[idx + 2] = clampByte(b);
      dc[idx + 3] = 255;

      const bv = clampByte(132 + (fineFiber - 0.5) * 72 + (sharpRing - 0.5) * 34 + poreDip * 190);
      db[idx] = db[idx + 1] = db[idx + 2] = bv;
      db[idx + 3] = 255;

      const rNorm = lerp(roughMax, roughMin, sharpRing * 0.6 + fineFiber * 0.4) - poreDip * 0.25;
      const rv = clampByte(rNorm * 255);
      dr[idx] = dr[idx + 1] = dr[idx + 2] = rv;
      dr[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bctx.putImageData(imgBmp, 0, 0);
  rctx.putImageData(imgRgh, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX, repeatY }),
    bumpMap: reg(cBmp, { srgb: false, repeatX, repeatY }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX, repeatY }),
  };
}

// ---------------------------------------------------------------------------
// 6. Plush Burgundy-Crimson Velvet (512x512)
// ---------------------------------------------------------------------------

function buildVelvetCrimsonSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgCol = ctx.createImageData(S, S);
  const imgBmp = bctx.createImageData(S, S);
  const imgRgh = rctx.createImageData(S, S);
  const dc = imgCol.data;
  const db = imgBmp.data;
  const dr = imgRgh.data;

  // Deep burgundy-crimson #6b121c (107, 18, 28) with lush velvet nap clouding
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const nap = tileFbm(u, v, 5, 5, 4, 5113);
      const pile = hash2D(x, y, 5147);
      const sheen = smoothstep(0.32, 0.72, nap);

      const idx = (y * S + x) * 4;
      dc[idx] = clampByte(lerp(76, 128, sheen) + (pile - 0.5) * 10);
      dc[idx + 1] = clampByte(lerp(11, 24, sheen) + (pile - 0.5) * 4);
      dc[idx + 2] = clampByte(lerp(18, 36, sheen) + (pile - 0.5) * 5);
      dc[idx + 3] = 255;

      const bv = clampByte(128 + (nap - 0.5) * 46 + (pile - 0.5) * 70);
      db[idx] = db[idx + 1] = db[idx + 2] = bv;
      db[idx + 3] = 255;

      // Plush fabric roughness 0.80 - 0.92 (204 - 235)
      const rv = clampByte(lerp(234, 204, sheen) + (pile - 0.5) * 10);
      dr[idx] = dr[idx + 1] = dr[idx + 2] = rv;
      dr[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgCol, 0, 0);
  bctx.putImageData(imgBmp, 0, 0);
  rctx.putImageData(imgRgh, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 2, repeatY: 2 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 2, repeatY: 2 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 2, repeatY: 2 }),
  };
}

// ---------------------------------------------------------------------------
// 7. Woven Cream & Burgundy Holiday Jacquard Linen Runner (512x512)
// ---------------------------------------------------------------------------

function buildLinenRunnerSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  // Fine slubbed warm heritage linen base (burgundy field with cream & antique-gold jacquard)
  ctx.fillStyle = "#6c1620";
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = "#e2e2e2"; // matte woven linen ~0.89
  rctx.fillRect(0, 0, S, S);

  // Cream woven selvedge bands + metallic gold jacquard embroidery stripes along borders
  const drawBorderBand = (x, w, col, bVal, rVal) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, 0, w, S);
    bctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bctx.fillRect(x, 0, w, S);
    rctx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rctx.fillRect(x, 0, w, S);
  };

  // Outer hem + warm ivory bands + embroidered antique gold braid
  drawBorderBand(0, 18, "#4c0d14", 150, 232);
  drawBorderBand(S - 18, 18, "#4c0d14", 150, 232);
  drawBorderBand(24, 24, "#dfd1b4", 164, 224);
  drawBorderBand(S - 48, 24, "#dfd1b4", 164, 224);
  drawBorderBand(54, 14, "#c69c4b", 184, 142); // gold thread slightly shinier
  drawBorderBand(S - 68, 14, "#c69c4b", 184, 142);
  drawBorderBand(74, 5, "#e6cb85", 174, 152);
  drawBorderBand(S - 79, 5, "#e6cb85", 174, 152);

  // Subtle woven damask holly-star medallion down center
  for (let y = 32; y < S; y += 64) {
    for (const [tc, col, lw] of [
      [ctx, "rgba(218,184,108,0.42)", 2.2],
      [bctx, "rgba(195,195,195,0.55)", 2.5],
      [rctx, "rgba(148,148,148,0.60)", 2.5],
    ]) {
      tc.strokeStyle = col;
      tc.lineWidth = lw;
      for (let a = 0; a < 4; a++) {
        const ang = (a * Math.PI) / 4;
        const r = a % 2 === 0 ? 22 : 14;
        tc.beginPath();
        tc.moveTo(S / 2 - Math.cos(ang) * r, y - Math.sin(ang) * r);
        tc.lineTo(S / 2 + Math.cos(ang) * r, y + Math.sin(ang) * r);
        tc.stroke();
      }
      // Flanking diamond lozenges
      tc.beginPath();
      tc.moveTo(S / 2, y - 28);
      tc.lineTo(S / 2 + 28, y);
      tc.lineTo(S / 2, y + 28);
      tc.lineTo(S / 2 - 28, y);
      tc.closePath();
      tc.stroke();
    }
  }

  // Fine linen warp/weft woven texture across color & bump
  const imgC = ctx.getImageData(0, 0, S, S);
  const imgB = bctx.getImageData(0, 0, S, S);
  const cd = imgC.data;
  const bd = imgB.data;
  for (let y = 0; y < S; y++) {
    const weft = (y & 3) === 0 ? -9 : (y & 3) === 2 ? 7 : 0;
    for (let x = 0; x < S; x++) {
      const warp = (x & 3) === 0 ? -8 : (x & 3) === 2 ? 6 : 0;
      const slub = (hash2D(x >> 2, y >> 2, 6011) - 0.5) * 10;
      const delta = weft + warp + slub;
      const i = (y * S + x) * 4;
      cd[i] = clampByte(cd[i] + delta * 0.55);
      cd[i + 1] = clampByte(cd[i + 1] + delta * 0.55);
      cd[i + 2] = clampByte(cd[i + 2] + delta * 0.55);
      const bv = clampByte(bd[i] + delta * 2.2);
      bd[i] = bd[i + 1] = bd[i + 2] = bv;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 1, repeatY: 1.5 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 1, repeatY: 1.5 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 1, repeatY: 1.5 }),
  };
}

// ---------------------------------------------------------------------------
// 8. Tactile Cable-Knit Wool Sweater Weave (512x512, neutral white/cream tintable)
// ---------------------------------------------------------------------------

function buildKnitWoolSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgC = ctx.createImageData(S, S);
  const imgB = bctx.createImageData(S, S);
  const imgR = rctx.createImageData(S, S);
  const dc = imgC.data;
  const db = imgB.data;
  const dr = imgR.data;

  // Neutral warm off-white wool so stockings tint cleanly via material.color
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // Alternating cable braid columns & purl rib channels
      const colFreq = u * 8; // 8 knit columns across tile
      const colFrac = colFreq - Math.floor(colFreq);
      const isCable = Math.floor(colFreq) % 2 === 0;

      let height;
      if (isCable) {
        // Twisting sinusoidal double-braid rope cable
        const s1 = 0.5 + 0.24 * Math.sin(v * Math.PI * 16);
        const s2 = 0.5 - 0.24 * Math.sin(v * Math.PI * 16);
        const d1 = Math.abs(colFrac - s1);
        const d2 = Math.abs(colFrac - s2);
        const strand1 = Math.max(0, 1 - d1 / 0.22);
        const strand2 = Math.max(0, 1 - d2 / 0.22);
        const twist = 0.5 + 0.5 * Math.cos(v * Math.PI * 16);
        const h1 = Math.sqrt(strand1) * (0.7 + 0.3 * twist);
        const h2 = Math.sqrt(strand2) * (0.7 + 0.3 * (1 - twist));
        // Individual yarn V-stitches along cable
        const vStitch = 0.5 + 0.5 * Math.sin((v * 96 + Math.abs(colFrac - 0.5) * 16) * Math.PI * 2);
        height = Math.max(h1, h2) * (0.82 + 0.18 * vStitch);
      } else {
        // Vertical V-stitch rib column
        const rib = Math.sin(colFrac * Math.PI);
        const vStitch = 0.5 + 0.5 * Math.sin((v * 72 + Math.abs(colFrac - 0.5) * 12) * Math.PI * 2);
        height = 0.28 + 0.44 * rib * (0.75 + 0.25 * vStitch);
      }

      const fuzz = (hash2D(x, y, 4201) - 0.5) * 0.14;
      const hClamped = Math.max(0, Math.min(1, height + fuzz));

      // Cavity AO shadowing between knit cables
      const shade = 0.68 + 0.32 * hClamped;
      const idx = (y * S + x) * 4;
      dc[idx] = clampByte(242 * shade);
      dc[idx + 1] = clampByte(236 * shade);
      dc[idx + 2] = clampByte(226 * shade);
      dc[idx + 3] = 255;

      const bv = clampByte(hClamped * 245);
      db[idx] = db[idx + 1] = db[idx + 2] = bv;
      db[idx + 3] = 255;

      // Ultra-matte wool 0.90 - 0.98 (230 - 250)
      const rv = clampByte(246 - hClamped * 14 + fuzz * 18);
      dr[idx] = dr[idx + 1] = dr[idx + 2] = rv;
      dr[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  rctx.putImageData(imgR, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 2.2, repeatY: 2.2 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 2.2, repeatY: 2.2 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 2.2, repeatY: 2.2 }),
  };
}

// ---------------------------------------------------------------------------
// 9. Vintage Muted Hand-Knotted Wool Persian Rug (1024x1024 — ZERO Neon Sheen!)
// ---------------------------------------------------------------------------

function buildPersianRugSet(reg) {
  const S = 1024;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");
  const rng = mulberry32(122403);

  // Authentic aged vegetable-dyed palette (muted heritage oxblood, midnight indigo, antique ochre, sage)
  const OXBLOOD = "#56181c";
  const DEEP_OX = "#3b1014";
  const INDIGO = "#182436";
  const SAGE = "#22382c";
  const OCHRE = "#a98448";
  const PARCHMENT = "#cab897";
  const TERRACOTTA = "#7c3226";

  ctx.fillStyle = OXBLOOD;
  ctx.fillRect(0, 0, S, S);

  const strokeBox = (inset, col, lw) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.strokeRect(inset, inset, S - inset * 2, S - inset * 2);
  };

  // Multi-band Heriz guard borders
  strokeBox(14, DEEP_OX, 24);
  strokeBox(30, OCHRE, 6);
  strokeBox(52, INDIGO, 38);
  strokeBox(74, PARCHMENT, 4);
  strokeBox(88, TERRACOTTA, 16);
  strokeBox(102, OCHRE, 5);
  strokeBox(118, SAGE, 22);
  strokeBox(134, PARCHMENT, 3.5);
  strokeBox(144, DEEP_OX, 6);

  const drawDiamond = (cx, cy, rx, ry, fill, stroke, lw = 2) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  };

  // Repeating rosette motifs inside midnight-indigo main border
  for (let i = 72; i <= S - 72; i += 40) {
    for (const [bx, by] of [[i, 52], [i, S - 52], [52, i], [S - 52, i]]) {
      drawDiamond(bx, by, 13, 13, TERRACOTTA, OCHRE, 1.8);
      drawDiamond(bx, by, 6, 6, PARCHMENT, null);
    }
  }
  // Delicate sawtooth floral ticks inside sage guard band
  for (let i = 136; i <= S - 136; i += 24) {
    for (const [bx, by] of [[i, 118], [i, S - 118], [118, i], [S - 118, i]]) {
      drawDiamond(bx, by, 5.5, 5.5, OCHRE, null);
    }
  }

  // Corner stepped spandrels (classic Persian Heriz architecture)
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.scale(sx, sy);
    ctx.fillStyle = INDIGO;
    ctx.beginPath();
    ctx.moveTo(S / 2 - 148, S / 2 - 148);
    ctx.lineTo(S / 2 - 335, S / 2 - 148);
    ctx.lineTo(S / 2 - 148, S / 2 - 335);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = OCHRE;
    ctx.lineWidth = 4;
    ctx.stroke();

    drawDiamond(S / 2 - 208, S / 2 - 208, 34, 34, SAGE, PARCHMENT, 2);
    drawDiamond(S / 2 - 208, S / 2 - 208, 16, 16, OCHRE, DEEP_OX, 1.5);
    ctx.restore();
  }

  // Central stepped Persian medallion + pendant finials
  ctx.save();
  ctx.translate(S / 2, S / 2);
  drawDiamond(0, -295, 38, 52, INDIGO, OCHRE, 2.5);
  drawDiamond(0, 295, 38, 52, INDIGO, OCHRE, 2.5);
  drawDiamond(0, -295, 16, 24, OCHRE, null);
  drawDiamond(0, 295, 16, 24, OCHRE, null);

  drawDiamond(0, 0, 246, 266, DEEP_OX, OCHRE, 4);
  drawDiamond(0, 0, 218, 236, INDIGO, PARCHMENT, 3);
  drawDiamond(0, 0, 172, 188, SAGE, OCHRE, 3);
  drawDiamond(0, 0, 122, 134, TERRACOTTA, PARCHMENT, 2.5);
  drawDiamond(0, 0, 74, 82, INDIGO, OCHRE, 2);

  // Subtle 8-pointed antique ochre star center
  ctx.fillStyle = OCHRE;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const rad = i % 2 === 0 ? 52 : 21;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  drawDiamond(0, 0, 16, 16, PARCHMENT, DEEP_OX, 1.5);
  ctx.restore();

  // Subtle repeating botanical lattice across oxblood field
  for (let y = 176; y < S - 176; y += 48) {
    for (let x = 176; x < S - 176; x += 48) {
      const distM = Math.abs(x - S / 2) / 258 + Math.abs(y - S / 2) / 278;
      if (distM < 1.06) continue;
      if (Math.abs(x - S / 2) < 55 && Math.abs(Math.abs(y - S / 2) - 295) < 62) continue;
      const cDx = Math.min(x - 148, S - 148 - x);
      const cDy = Math.min(y - 148, S - 148 - y);
      if (cDx + cDy < 195) continue;
      drawDiamond(x, y, 10, 10, "rgba(169,132,72,0.34)", "rgba(24,36,54,0.42)", 1.2);
      drawDiamond(x, y, 4, 4, "rgba(202,184,151,0.38)", null);
    }
  }

  // Hand-dyed wool abrash horizontal tonal variation + knotted pile grain + ultra-matte roughness
  const imgC = ctx.getImageData(0, 0, S, S);
  const imgB = bctx.createImageData(S, S);
  const imgR = rctx.createImageData(S, S);
  const cd = imgC.data;
  const bd = imgB.data;
  const rd = imgR.data;

  for (let y = 0; y < S; y++) {
    // Subtle hand-dyed abrash dye-lot bands along weft
    const abrash = 0.94 + 0.08 * tileValueNoise(0.5, (y / S) * 18, 2, 18, 8821);
    const knotRow = (y % 3 === 0) ? -14 : 6;
    for (let x = 0; x < S; x++) {
      const knotCol = (x % 3 === 0) ? -12 : 5;
      const tuft = (hash2D(x >> 1, y >> 1, 8849) - 0.5) * 24;
      // Very gentle aged wear fading near center
      const dx = (x / S - 0.5) * 2;
      const dy = (y / S - 0.5) * 2;
      const wear = Math.max(0, 1 - (dx * dx + dy * dy)) * 0.06;

      const i = (y * S + x) * 4;
      const knotMod = (knotRow + knotCol + tuft) * 0.38;
      cd[i] = clampByte(lerp(cd[i] * abrash + knotMod, 186, wear));
      cd[i + 1] = clampByte(lerp(cd[i + 1] * abrash + knotMod, 174, wear));
      cd[i + 2] = clampByte(lerp(cd[i + 2] * abrash + knotMod, 158, wear));

      const bv = clampByte(128 + knotRow * 2.2 + knotCol * 2.2 + tuft * 1.9);
      bd[i] = bd[i + 1] = bd[i + 2] = bv;
      bd[i + 3] = 255;

      // Ultra-matte hand-knotted wool 0.91 - 0.98 (232 - 250) -> ZERO plastic glare!
      const rv = clampByte(241 + (hash2D(x, y, 8861) - 0.5) * 16);
      rd[i] = rd[i + 1] = rd[i + 2] = rv;
      rd[i + 3] = 255;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  rctx.putImageData(imgR, 0, 0);

  // Use rng to keep lint happy / subtle dusty corner patina
  void rng;

  return {
    map: reg(cCol, { srgb: true, clamp: true }),
    bumpMap: reg(cBmp, { srgb: false, clamp: true }),
    roughnessMap: reg(cRgh, { srgb: false, clamp: true }),
  };
}

// ---------------------------------------------------------------------------
// 10. Embossed Linen & Metallic Gold-Foil Holiday Gift Wraps (512x512)
// ---------------------------------------------------------------------------

function buildGiftWrapSet(reg, { baseHex, motifHex, paperRough, foilRough, seed }) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");
  const rng = mulberry32(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);
  const prByte = clampByte(paperRough * 255);
  const frByte = clampByte(foilRough * 255);
  rctx.fillStyle = `rgb(${prByte},${prByte},${prByte})`;
  rctx.fillRect(0, 0, S, S);

  // Subtle embossed herringbone diagonal shimmer stripes
  for (const [tc, col, lw] of [
    [ctx, motifHex, 6],
    [bctx, "#a8a8a8", 6],
    [rctx, `rgb(${clampByte(lerp(paperRough, foilRough, 0.55) * 255)},${clampByte(lerp(paperRough, foilRough, 0.55) * 255)},${clampByte(lerp(paperRough, foilRough, 0.55) * 255)})`, 6],
  ]) {
    tc.save();
    tc.strokeStyle = col;
    tc.globalAlpha = tc === ctx ? 0.16 : 0.45;
    tc.lineWidth = lw;
    for (let i = -S; i < S * 2; i += 44) {
      tc.beginPath();
      tc.moveTo(i, 0);
      tc.lineTo(i + S, S);
      tc.stroke();
    }
    tc.restore();
  }

  // Embossed metallic-foil 8-point holiday stars (low roughness catch specular glint!)
  for (let y = 24; y < S; y += 64) {
    for (let x = 24; x < S; x += 64) {
      const ox = x + (((y / 64) | 0) % 2) * 32;
      const drawStar = (tc) => {
        tc.beginPath();
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8 - Math.PI / 2;
          const r = k % 2 === 0 ? 10 : 3.4;
          const px = ox + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (k === 0) tc.moveTo(px, py); else tc.lineTo(px, py);
        }
        tc.closePath();
        tc.fill();
      };
      ctx.save();
      ctx.globalAlpha = 0.52;
      ctx.fillStyle = motifHex;
      drawStar(ctx);
      ctx.restore();

      bctx.fillStyle = "#c8c8c8";
      drawStar(bctx);

      rctx.fillStyle = `rgb(${frByte},${frByte},${frByte})`;
      drawStar(rctx);
    }
  }

  // Fine tactile embossed cross-linen paper grain
  const imgC = ctx.getImageData(0, 0, S, S);
  const imgB = bctx.getImageData(0, 0, S, S);
  const cd = imgC.data;
  const bd = imgB.data;
  for (let y = 0; y < S; y++) {
    const hLine = (y & 3) === 0 ? -6 : 3;
    for (let x = 0; x < S; x++) {
      const vLine = (x & 3) === 0 ? -5 : 2;
      const fib = (hash2D(x, y, seed + 31) - 0.5) * 10;
      const i = (y * S + x) * 4;
      cd[i] = clampByte(cd[i] + (hLine + vLine + fib) * 0.45);
      cd[i + 1] = clampByte(cd[i + 1] + (hLine + vLine + fib) * 0.45);
      cd[i + 2] = clampByte(cd[i + 2] + (hLine + vLine + fib) * 0.45);
      const bv = clampByte(bd[i] + (hLine + vLine) * 2.2 + fib * 1.4);
      bd[i] = bd[i + 1] = bd[i + 2] = bv;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  void rng;

  return {
    map: reg(cCol, { srgb: true, repeatX: 1, repeatY: 1 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 1, repeatY: 1 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 1, repeatY: 1 }),
  };
}

// ---------------------------------------------------------------------------
// 11. Vintage Lacquered Tweed & Woven Basket-Weave Amp Grille (512x512)
// ---------------------------------------------------------------------------

function buildAmpTweedSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgC = ctx.createImageData(S, S);
  const imgB = bctx.createImageData(S, S);
  const imgR = rctx.createImageData(S, S);
  const dc = imgC.data;
  const db = imgB.data;
  const dr = imgR.data;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // Classic diagonal amber herringbone tweed twill
      const zig = ((x >> 4) & 1) === 0 ? (x + y) : (x - y);
      const twill = ((zig >> 1) & 3);
      const isWarmStrand = twill < 2;
      const isDarkAccent = ((x + y * 2) % 24) === 0;
      const noise = (hash2D(x, y, 7103) - 0.5) * 14;
      const patina = tileFbm(x / S, y / S, 4, 4, 3, 7127);

      let r = isWarmStrand ? 174 : 138;
      let g = isWarmStrand ? 132 : 96;
      let b = isWarmStrand ? 76 : 52;
      if (isDarkAccent) { r *= 0.65; g *= 0.62; b *= 0.58; }
      const patMod = 0.88 + patina * 0.22;

      const i = (y * S + x) * 4;
      dc[i] = clampByte(r * patMod + noise);
      dc[i + 1] = clampByte(g * patMod + noise * 0.85);
      dc[i + 2] = clampByte(b * patMod + noise * 0.65);
      dc[i + 3] = 255;

      const bv = clampByte((isWarmStrand ? 168 : 96) + noise * 1.4);
      db[i] = db[i + 1] = db[i + 2] = bv;
      db[i + 3] = 255;

      // Shellac-lacquered tweed 0.56 - 0.74 (142 - 189)
      const rv = clampByte(162 + (isWarmStrand ? -14 : 18) + (0.5 - patina) * 24);
      dr[i] = dr[i + 1] = dr[i + 2] = rv;
      dr[i + 3] = 255;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  rctx.putImageData(imgR, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 2, repeatY: 2 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 2, repeatY: 2 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 2, repeatY: 2 }),
  };
}

function buildAmpGrilleSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgC = ctx.createImageData(S, S);
  const imgB = bctx.createImageData(S, S);
  const imgR = rctx.createImageData(S, S);
  const dc = imgC.data;
  const db = imgB.data;
  const dr = imgR.data;

  // Classic vintage oxblood & wheat woven acoustic basket-weave grille
  const cell = 12;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const cx = (x % cell) / cell;
      const cy = (y % cell) / cell;
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      const overH = ((gx + gy) & 1) === 0;

      const hProfile = Math.sin(cy * Math.PI);
      const vProfile = Math.sin(cx * Math.PI);
      const strand = overH ? Math.max(hProfile, vProfile * 0.45) : Math.max(vProfile, hProfile * 0.45);
      const isHole = hProfile < 0.25 && vProfile < 0.25;
      const goldThread = (gx % 4 === 0 && !overH) || (gy % 4 === 0 && overH);

      let r, g, b;
      if (isHole) {
        r = 16; g = 13; b = 11;
      } else if (goldThread) {
        r = 166 * strand; g = 136 * strand; b = 88 * strand;
      } else {
        r = 96 * strand; g = 72 * strand; b = 52 * strand;
      }
      const n = (hash2D(x, y, 7309) - 0.5) * 10;
      const i = (y * S + x) * 4;
      dc[i] = clampByte(r + n);
      dc[i + 1] = clampByte(g + n * 0.85);
      dc[i + 2] = clampByte(b + n * 0.7);
      dc[i + 3] = 255;

      const bv = clampByte(isHole ? 16 : 60 + strand * 185);
      db[i] = db[i + 1] = db[i + 2] = bv;
      db[i + 3] = 255;

      const rv = clampByte(isHole ? 248 : 206 - strand * 22);
      dr[i] = dr[i + 1] = dr[i + 2] = rv;
      dr[i + 3] = 255;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  rctx.putImageData(imgR, 0, 0);

  return {
    map: reg(cCol, { srgb: true, repeatX: 2.5, repeatY: 2.5 }),
    bumpMap: reg(cBmp, { srgb: false, repeatX: 2.5, repeatY: 2.5 }),
    roughnessMap: reg(cRgh, { srgb: false, repeatX: 2.5, repeatY: 2.5 }),
  };
}

// ---------------------------------------------------------------------------
// 12. Crisp Bright Nordic Winter Snowy Afternoon Sky (512x512 — Bright & Airy!)
// ---------------------------------------------------------------------------

function buildWinterSkySet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");
  const rng = mulberry32(314159);

  // Crisp clear Nordic winter afternoon sky (#9dbbe0 -> #d8e7f6 — bright & airy!)
  const sky = ctx.createLinearGradient(0, 0, 0, S);
  sky.addColorStop(0.0, "#7ea4d2");
  sky.addColorStop(0.32, "#9dbbe0");
  sky.addColorStop(0.64, "#c2d9f0");
  sky.addColorStop(0.84, "#dceaf8");
  sky.addColorStop(1.0, "#eaf2fa");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, S, S);

  // Soft snowy winter cirrus clouds
  for (let i = 0; i < 34; i++) {
    const cx = rng() * S;
    const cy = S * (0.08 + rng() * 0.44);
    const rx = 55 + rng() * 115;
    const ry = 10 + rng() * 26;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, "rgba(255,255,255,0.42)");
    cg.addColorStop(0.55, "rgba(232,242,254,0.18)");
    cg.addColorStop(1, "rgba(200,222,246,0)");
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft pale Nordic winter sun glow behind thin snow-mist (cool silvery-white, ZERO yellow!)
  const mx = S * 0.68;
  const my = S * 0.24;
  for (const [rad, alpha] of [[165, 0.24], [95, 0.36], [42, 0.52]]) {
    const halo = ctx.createRadialGradient(mx, my, 4, mx, my, rad);
    halo.addColorStop(0, `rgba(252,254,255,${alpha})`);
    halo.addColorStop(0.55, `rgba(222,238,255,${(alpha * 0.45).toFixed(3)})`);
    halo.addColorStop(1, "rgba(180,210,245,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant pale-blue snow-covered Scandinavian hills faded in snowy mist
  ctx.fillStyle = "#aec4de";
  ctx.beginPath();
  ctx.moveTo(0, S);
  for (let x = 0; x <= S; x += 16) {
    const hVal = S * 0.67 - Math.sin(x * 0.011) * 26 - Math.cos(x * 0.023 + 1.2) * 14;
    ctx.lineTo(x, hVal);
  }
  ctx.lineTo(S, S);
  ctx.closePath();
  ctx.fill();

  // Soft winter valley snow-mist veil
  const mist1 = ctx.createLinearGradient(0, S * 0.56, 0, S * 0.80);
  mist1.addColorStop(0, "rgba(232,242,254,0)");
  mist1.addColorStop(0.55, "rgba(235,244,254,0.52)");
  mist1.addColorStop(1, "rgba(214,230,248,0.12)");
  ctx.fillStyle = mist1;
  ctx.fillRect(0, S * 0.56, S, S * 0.24);

  // Soft misty snow-laden spruce tree canopy (organic layered bough dabs — NO triangles!)
  const drawMistySpruce = (cx, baseY, height, spread, darkCol, snowCol) => {
    const layers = 9;
    for (let l = 0; l < layers; l++) {
      const f = l / (layers - 1);
      const y = baseY - height * (1 - f * 0.88);
      const w = spread * (0.14 + f * 0.92);
      const nDabs = 5 + Math.floor(f * 8);
      for (let d = 0; d < nDabs; d++) {
        const dx = ((d / Math.max(1, nDabs - 1)) - 0.5) * 2 * w + (rng() - 0.5) * 6;
        const dy = (rng() - 0.5) * 6 + Math.abs(dx) * 0.14;
        const r = 4.5 + f * 6.5 + rng() * 3.5;
        ctx.fillStyle = darkCol;
        ctx.beginPath();
        ctx.ellipse(cx + dx, y + dy, r * 1.35, r * 0.72, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
        if (rng() > 0.22) {
          ctx.fillStyle = snowCol;
          ctx.beginPath();
          ctx.ellipse(cx + dx + 1.0, y + dy - r * 0.28, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  // Far misty snow-dusted spruce ridge
  for (let i = 0; i < 18; i++) {
    const px = (i / 17) * S + (rng() - 0.5) * 22;
    const py = S * (0.76 + rng() * 0.06);
    drawMistySpruce(px, py, 42 + rng() * 38, 14 + rng() * 12, "rgba(116,142,172,0.52)", "rgba(244,250,255,0.68)");
  }
  // Mid-ground frosted winter pines
  for (let i = 0; i < 10; i++) {
    const px = (i / 9) * S + (rng() - 0.5) * 30;
    const py = S * (0.86 + rng() * 0.06);
    drawMistySpruce(px, py, 56 + rng() * 44, 21 + rng() * 13, "rgba(74,102,126,0.78)", "rgba(248,252,255,0.82)");
  }

  // Crisp bright snowy foreground drifts
  const bank = ctx.createLinearGradient(0, S * 0.82, 0, S);
  bank.addColorStop(0, "#f2f7fc");
  bank.addColorStop(0.55, "#dbe7f5");
  bank.addColorStop(1, "#c4d7ec");
  ctx.fillStyle = bank;
  ctx.beginPath();
  ctx.moveTo(0, S);
  ctx.lineTo(0, S * 0.87);
  ctx.bezierCurveTo(S * 0.30, S * 0.80, S * 0.65, S * 0.90, S, S * 0.83);
  ctx.lineTo(S, S);
  ctx.closePath();
  ctx.fill();

  // Subtle snowy bokeh flurries in bright winter air
  for (let i = 0; i < 75; i++) {
    const sx = rng() * S;
    const sy = rng() * S * 0.92;
    const sr = 1.0 + rng() * 2.4;
    ctx.fillStyle = `rgba(255,255,255,${(0.32 + rng() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Delicate frost-rimmed window glass corners (albedo + crystalline bump + frosted roughness)
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);
  rctx.fillStyle = "#262626";
  rctx.fillRect(0, 0, S, S);

  for (const [fx, fy] of [[0, 0], [S, 0], [0, S], [S, S]]) {
    const fg = ctx.createRadialGradient(fx, fy, 8, fx, fy, 118);
    fg.addColorStop(0, "rgba(245,250,255,0.48)");
    fg.addColorStop(0.5, "rgba(220,238,255,0.16)");
    fg.addColorStop(1, "rgba(200,226,255,0)");
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, S, S);

    const frg = rctx.createRadialGradient(fx, fy, 8, fx, fy, 118);
    frg.addColorStop(0, "rgba(215,215,215,0.85)");
    frg.addColorStop(0.6, "rgba(130,130,130,0.30)");
    frg.addColorStop(1, "rgba(38,38,38,0)");
    rctx.fillStyle = frg;
    rctx.fillRect(0, 0, S, S);
  }

  return {
    map: reg(cCol, { srgb: true, clamp: true }),
    bumpMap: reg(cBmp, { srgb: false, clamp: true }),
    roughnessMap: reg(cRgh, { srgb: false, clamp: true }),
  };
}

// ---------------------------------------------------------------------------
// 13. Impressionist Impasto Oil Paintings (Snowy Cabin & Winter Birches, 512x384)
// ---------------------------------------------------------------------------

function applyCanvasAndImpasto(cCol, cBmp, cRgh, seed) {
  const w = cCol.width;
  const h = cCol.height;
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");

  const imgC = ctx.getImageData(0, 0, w, h);
  const imgB = bctx.getImageData(0, 0, w, h);
  const imgR = rctx.getImageData(0, 0, w, h);
  const cd = imgC.data;
  const bd = imgB.data;
  const rd = imgR.data;

  for (let y = 0; y < h; y++) {
    const weft = (y & 3) === 0 ? -7 : 4;
    for (let x = 0; x < w; x++) {
      const warp = (x & 3) === 0 ? -7 : 4;
      const i = (y * w + x) * 4;
      const lum = (cd[i] * 0.3 + cd[i + 1] * 0.59 + cd[i + 2] * 0.11) / 255;
      const stroke = (tileFbm(x / w, y / h, 14, 10, 3, seed) - 0.5) * 46;
      cd[i] = clampByte(cd[i] + (weft + warp) * 0.35);
      cd[i + 1] = clampByte(cd[i + 1] + (weft + warp) * 0.35);
      cd[i + 2] = clampByte(cd[i + 2] + (weft + warp) * 0.35);

      // Impasto thickness rises over brighter paint dabs + canvas weave
      const bv = clampByte(116 + lum * 56 + stroke + (weft + warp) * 2.4);
      bd[i] = bd[i + 1] = bd[i + 2] = bv;
      bd[i + 3] = 255;

      // Satin oil varnish 0.36 - 0.54 (92 - 138)
      const rv = clampByte(118 - lum * 20 + (hash2D(x >> 1, y >> 1, seed + 17) - 0.5) * 16);
      rd[i] = rd[i + 1] = rd[i + 2] = rv;
      rd[i + 3] = 255;
    }
  }
  ctx.putImageData(imgC, 0, 0);
  bctx.putImageData(imgB, 0, 0);
  rctx.putImageData(imgR, 0, 0);
}

function buildOilPaintingCabinSet(reg) {
  const W = 512, H = 384;
  const cCol = makeCanvas(W, H);
  const cBmp = makeCanvas(W, H);
  const cRgh = makeCanvas(W, H);
  const ctx = cCol.getContext("2d");
  const rng = mulberry32(4201);

  // Warm dusk-alpenglow winter sky
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  sky.addColorStop(0.0, "#1d2c4b");
  sky.addColorStop(0.45, "#465878");
  sky.addColorStop(0.80, "#b88267");
  sky.addColorStop(1.0, "#e5b482");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Painterly impressionist cloud dabs
  for (let i = 0; i < 65; i++) {
    const cx = rng() * W;
    const cy = rng() * H * 0.48;
    const rx = 18 + rng() * 44;
    const ry = 5 + rng() * 11;
    ctx.fillStyle = cy > H * 0.30
      ? `rgba(244,196,142,${(0.14 + rng() * 0.20).toFixed(2)})`
      : `rgba(116,136,174,${(0.12 + rng() * 0.16).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant blue-violet alpine peaks
  ctx.fillStyle = "#3a4c6e";
  ctx.beginPath();
  ctx.moveTo(0, H * 0.58);
  ctx.lineTo(W * 0.18, H * 0.36);
  ctx.lineTo(W * 0.38, H * 0.48);
  ctx.lineTo(W * 0.62, H * 0.31);
  ctx.lineTo(W * 0.85, H * 0.44);
  ctx.lineTo(W, H * 0.38);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  // Alpenglow snow facets on peaks
  ctx.fillStyle = "rgba(242,206,176,0.42)";
  ctx.beginPath();
  ctx.moveTo(W * 0.62, H * 0.31);
  ctx.lineTo(W * 0.56, H * 0.42);
  ctx.lineTo(W * 0.67, H * 0.40);
  ctx.closePath();
  ctx.fill();

  // Snowy valley slope with blue shadow strokes
  const snow = ctx.createLinearGradient(0, H * 0.54, 0, H);
  snow.addColorStop(0.0, "#cad4e4");
  snow.addColorStop(0.55, "#aab8d0");
  snow.addColorStop(1.0, "#7689ac");
  ctx.fillStyle = snow;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.60);
  ctx.bezierCurveTo(W * 0.35, H * 0.52, W * 0.68, H * 0.63, W, H * 0.56);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();

  // Impasto pine grove flanking the cabin
  const paintPine = (px, py, ph) => {
    for (let l = 0; l < 8; l++) {
      const f = l / 7;
      const y = py - ph * (1 - f * 0.86);
      const span = ph * 0.34 * (0.2 + f * 0.85);
      for (let k = 0; k < 7; k++) {
        const dx = ((k / 6) - 0.5) * 2 * span + (rng() - 0.5) * 6;
        ctx.fillStyle = rng() > 0.35 ? "#172d24" : "#223e31";
        ctx.beginPath();
        ctx.ellipse(px + dx, y, 7 + f * 6, 4 + f * 3, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
        if (rng() > 0.4) {
          ctx.fillStyle = "rgba(232,238,248,0.62)";
          ctx.beginPath();
          ctx.ellipse(px + dx + 1, y - 2, 5 + f * 4, 2.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };
  for (const [px, py, ph] of [[52, 274, 118], [108, 266, 98], [156, 258, 76], [378, 268, 108], [442, 282, 128]]) {
    paintPine(px, py, ph);
  }

  // Cozy snowy alpine timber cabin with glowing warm lantern windows
  const cx = W * 0.48, cy = H * 0.67;
  // Cabin warm shadow
  ctx.fillStyle = "rgba(38,48,74,0.45)";
  ctx.beginPath();
  ctx.ellipse(cx + 8, cy + 28, 76, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Timber walls
  ctx.fillStyle = "#543220";
  ctx.fillRect(cx - 52, cy - 32, 104, 58);
  ctx.fillStyle = "#3c2114";
  ctx.fillRect(cx + 22, cy - 32, 30, 58);
  // Chimney + curling smoke
  ctx.fillStyle = "#62534a";
  ctx.fillRect(cx + 18, cy - 82, 16, 36);
  for (let s = 0; s < 10; s++) {
    ctx.fillStyle = `rgba(225,222,230,${(0.24 - s * 0.02).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx + 28 + s * 6 + Math.sin(s) * 4, cy - 90 - s * 9, 5 + s * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Steep snow-covered gable roof
  ctx.fillStyle = "#e6ebf4";
  ctx.beginPath();
  ctx.moveTo(cx - 66, cy - 28);
  ctx.lineTo(cx, cy - 78);
  ctx.lineTo(cx + 66, cy - 28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#8a9cb8";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Glowing golden windows + warm light spill onto snow!
  const glow = ctx.createRadialGradient(cx - 10, cy + 4, 6, cx - 10, cy + 16, 94);
  glow.addColorStop(0, "rgba(255,196,92,0.52)");
  glow.addColorStop(0.5, "rgba(255,160,64,0.18)");
  glow.addColorStop(1, "rgba(255,140,40,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx - 10, cy + 16, 94, 0, Math.PI * 2);
  ctx.fill();

  for (const [wx, wy, ww, wh] of [[cx - 34, cy - 16, 20, 18], [cx - 4, cy - 16, 18, 18], [cx + 30, cy - 14, 14, 16]]) {
    ctx.fillStyle = "#ffcf6e";
    ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = "#fff5cc";
    ctx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
    ctx.strokeStyle = "#482816";
    ctx.lineWidth = 2;
    ctx.strokeRect(wx, wy, ww, wh);
  }

  // Painterly impressionist foreground snow brushstrokes
  for (let i = 0; i < 180; i++) {
    const bx = rng() * W;
    const by = H * 0.66 + rng() * H * 0.34;
    const nearLight = Math.hypot(bx - cx, by - (cy + 26)) < 115;
    ctx.fillStyle = nearLight && rng() > 0.35
      ? `rgba(255,212,144,${(0.18 + rng() * 0.25).toFixed(2)})`
      : rng() > 0.5
        ? `rgba(236,242,252,${(0.16 + rng() * 0.22).toFixed(2)})`
        : `rgba(118,136,174,${(0.14 + rng() * 0.18).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(bx, by, 10 + rng() * 20, 2.5 + rng() * 4.5, (rng() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  applyCanvasAndImpasto(cCol, cBmp, cRgh, 4219);
  return {
    map: reg(cCol, { srgb: true, clamp: true }),
    bumpMap: reg(cBmp, { srgb: false, clamp: true }),
    roughnessMap: reg(cRgh, { srgb: false, clamp: true }),
  };
}

function buildOilPaintingBirchSet(reg) {
  const W = 512, H = 384;
  const cCol = makeCanvas(W, H);
  const cBmp = makeCanvas(W, H);
  const cRgh = makeCanvas(W, H);
  const ctx = cCol.getContext("2d");
  const rng = mulberry32(8407);

  // Golden-ochre winter sunset behind frozen silver-birch woodland
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.68);
  sky.addColorStop(0.0, "#243554");
  sky.addColorStop(0.42, "#596a88");
  sky.addColorStop(0.76, "#c99a6c");
  sky.addColorStop(1.0, "#ebd1a4");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Soft impressionist horizon glow & distant birch mist
  const sunGlow = ctx.createRadialGradient(W * 0.52, H * 0.56, 12, W * 0.52, H * 0.56, 190);
  sunGlow.addColorStop(0, "rgba(255,232,182,0.58)");
  sunGlow.addColorStop(0.5, "rgba(232,174,116,0.22)");
  sunGlow.addColorStop(1, "rgba(180,120,88,0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, W, H);

  // Snowbanks + winding frozen amber-reflected brook
  ctx.fillStyle = "#b8c4d8";
  ctx.fillRect(0, H * 0.60, W, H * 0.40);

  // Winding brook reflecting sunset gold & indigo
  const brook = ctx.createLinearGradient(0, H * 0.60, 0, H);
  brook.addColorStop(0.0, "#e6c38d");
  brook.addColorStop(0.45, "#879bb8");
  brook.addColorStop(1.0, "#3d5376");
  ctx.fillStyle = brook;
  ctx.beginPath();
  ctx.moveTo(W * 0.46, H * 0.60);
  ctx.bezierCurveTo(W * 0.56, H * 0.72, W * 0.34, H * 0.84, W * 0.48, H);
  ctx.lineTo(W * 0.74, H);
  ctx.bezierCurveTo(W * 0.54, H * 0.84, W * 0.66, H * 0.72, W * 0.56, H * 0.60);
  ctx.closePath();
  ctx.fill();

  // Foreground impasto snow strokes
  for (let i = 0; i < 160; i++) {
    const bx = rng() * W;
    const by = H * 0.61 + rng() * H * 0.39;
    ctx.fillStyle = rng() > 0.48
      ? `rgba(244,238,232,${(0.20 + rng() * 0.28).toFixed(2)})`
      : `rgba(112,130,164,${(0.18 + rng() * 0.22).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(bx, by, 12 + rng() * 22, 3 + rng() * 4.5, (rng() - 0.5) * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Silver birch trunks with crisp palette-knife dark bark striations & warm rim light
  const trunks = [
    [68, 22, 1.0],
    [138, 16, 0.92],
    [186, 11, 0.78],
    [336, 13, 0.82],
    [392, 19, 0.96],
    [454, 24, 1.0],
  ];
  for (const [tx, tw, depth] of trunks) {
    const topX = tx + (rng() - 0.5) * 18;
    const botY = H * (0.72 + depth * 0.24);

    // Subtle blue snow shadow cast from trunk base
    ctx.fillStyle = "rgba(62,78,112,0.34)";
    ctx.beginPath();
    ctx.ellipse(tx + tw * 1.4, botY, tw * 2.2, 5.5, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Birch trunk gradient (cool shadow left -> bright parchment -> warm golden rim right)
    const tg = ctx.createLinearGradient(tx - tw * 0.5, 0, tx + tw * 0.5, 0);
    tg.addColorStop(0.0, "#7f8da6");
    tg.addColorStop(0.42, "#e8e4dc");
    tg.addColorStop(0.82, "#f8efe0");
    tg.addColorStop(1.0, "#e2b886");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.52, botY);
    ctx.lineTo(topX - tw * 0.34, 0);
    ctx.lineTo(topX + tw * 0.34, 0);
    ctx.lineTo(tx + tw * 0.52, botY);
    ctx.closePath();
    ctx.fill();

    // Horizontal dark birch bark lenticels (palette-knife strokes)
    for (let k = 0; k < 28; k++) {
      const f = rng();
      const by = botY * f;
      const bx = lerp(topX, tx, f);
      const bw = lerp(tw * 0.35, tw * 0.50, f);
      ctx.fillStyle = rng() > 0.3 ? "#2b2a2e" : "#554b44";
      ctx.fillRect(bx - bw * (0.2 + rng() * 0.7), by, bw * (0.4 + rng() * 0.7), 1.6 + rng() * 2.4);
    }

    // Delicate winter twigs & lingering golden-ochre autumn/winter leaves
    ctx.strokeStyle = "rgba(56,48,46,0.72)";
    ctx.lineWidth = 1.6;
    for (let b = 0; b < 5; b++) {
      const bf = 0.08 + rng() * 0.45;
      const by = botY * bf;
      const bx = lerp(topX, tx, bf);
      const dir = rng() > 0.5 ? 1 : -1;
      const ex = bx + dir * (28 + rng() * 44);
      const ey = by - (14 + rng() * 34);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo((bx + ex) * 0.5, by - 4, ex, ey);
      ctx.stroke();
      for (let d = 0; d < 6; d++) {
        ctx.fillStyle = rng() > 0.45 ? "rgba(218,162,86,0.58)" : "rgba(235,238,246,0.52)";
        ctx.beginPath();
        ctx.arc(lerp(bx, ex, 0.3 + rng() * 0.7), lerp(by, ey, 0.3 + rng() * 0.7) + (rng() - 0.5) * 10, 2.2 + rng() * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  applyCanvasAndImpasto(cCol, cBmp, cRgh, 8423);
  return {
    map: reg(cCol, { srgb: true, clamp: true }),
    bumpMap: reg(cBmp, { srgb: false, clamp: true }),
    roughnessMap: reg(cRgh, { srgb: false, clamp: true }),
  };
}

// ---------------------------------------------------------------------------
// 14. Clean Cool Silver-Glass Modern Nordic Mirror Reflection (512x512)
// ---------------------------------------------------------------------------

function buildMirrorGlassSet(reg) {
  const S = 512;
  const cCol = makeCanvas(S, S);
  const cBmp = makeCanvas(S, S);
  const cRgh = makeCanvas(S, S);
  const ctx = cCol.getContext("2d");
  const bctx = cBmp.getContext("2d");
  const rctx = cRgh.getContext("2d");
  const rng = mulberry32(202607);

  // Clean cool silver-glass Nordic room reflection (pale silvery-blue — ZERO yellow amber!)
  const bg = ctx.createRadialGradient(S * 0.44, S * 0.38, 16, S * 0.5, S * 0.5, S * 0.56);
  bg.addColorStop(0.0, "#dde6f0");
  bg.addColorStop(0.42, "#b8c7d8");
  bg.addColorStop(0.78, "#8fa2b8");
  bg.addColorStop(1.0, "#6e8196");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // Soft snowy window daylight reflection across upper-left mirror glass
  const skyPool = ctx.createRadialGradient(S * 0.28, S * 0.26, 8, S * 0.28, S * 0.26, S * 0.38);
  skyPool.addColorStop(0.0, "rgba(248,252,255,0.68)");
  skyPool.addColorStop(0.55, "rgba(210,228,248,0.28)");
  skyPool.addColorStop(1.0, "rgba(170,196,226,0)");
  ctx.fillStyle = skyPool;
  ctx.fillRect(0, 0, S, S);

  // Subtle reflected pale-slate architectural room horizon
  const roomPool = ctx.createLinearGradient(0, S * 0.62, 0, S);
  roomPool.addColorStop(0, "rgba(130,146,166,0)");
  roomPool.addColorStop(1, "rgba(104,118,136,0.34)");
  ctx.fillStyle = roomPool;
  ctx.fillRect(0, S * 0.62, S, S * 0.38);

  // Soft crisp silvery-white & subtle festive bokeh orbs reflected in glass
  for (let i = 0; i < 16; i++) {
    const bx = S * (0.18 + rng() * 0.64);
    const by = S * (0.18 + rng() * 0.64);
    const br = 8 + rng() * 20;
    const isCool = rng() > 0.25;
    const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
    g.addColorStop(0.0, isCool ? "rgba(248,252,255,0.52)" : "rgba(255,244,224,0.32)");
    g.addColorStop(0.6, isCool ? "rgba(205,224,246,0.18)" : "rgba(235,218,192,0.10)");
    g.addColorStop(1.0, "rgba(190,210,235,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp subtle diagonal silvered-glass bevel specular reflection sheen
  ctx.save();
  ctx.translate(S * 0.5, S * 0.5);
  ctx.rotate(-0.55);
  const sheen = ctx.createLinearGradient(-S * 0.5, 0, S * 0.5, 0);
  sheen.addColorStop(0.0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.38, "rgba(255,255,255,0)");
  sheen.addColorStop(0.46, "rgba(252,254,255,0.32)");
  sheen.addColorStop(0.50, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.55, "rgba(248,252,255,0.22)");
  sheen.addColorStop(0.62, "rgba(255,255,255,0)");
  sheen.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-S, -S, S * 2, S * 2);
  ctx.restore();

  // Clean silver-bevel mirror perimeter
  const rim = ctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.38, S * 0.5, S * 0.5, S * 0.50);
  rim.addColorStop(0.0, "rgba(96,112,130,0)");
  rim.addColorStop(0.86, "rgba(110,126,144,0.18)");
  rim.addColorStop(0.93, "rgba(242,248,255,0.34)");
  rim.addColorStop(1.0, "rgba(88,102,118,0.36)");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, S, S);

  // Polished mirror roughness (0.05 center, 0.16 bevel rim)
  bctx.fillStyle = "#808080";
  bctx.fillRect(0, 0, S, S);
  const rg = rctx.createRadialGradient(S * 0.5, S * 0.5, S * 0.1, S * 0.5, S * 0.5, S * 0.5);
  rg.addColorStop(0.0, "#101010");
  rg.addColorStop(0.80, "#1c1c1c");
  rg.addColorStop(1.0, "#343434");
  rctx.fillStyle = rg;
  rctx.fillRect(0, 0, S, S);

  return {
    map: reg(cCol, { srgb: true, clamp: true }),
    bumpMap: reg(cBmp, { srgb: false, clamp: true }),
    roughnessMap: reg(cRgh, { srgb: false, clamp: true }),
  };
}

// ---------------------------------------------------------------------------
// 15. Photoreal Branching Norway Spruce Pine-Needle Frond Spray (256x256 RGBA)
//     Designed for `alphaTest: 0.42` InstancedMesh on Tree, Wreath & Garland!
// ---------------------------------------------------------------------------

function buildSpruceFrondTexture(reg) {
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  const rng = mulberry32(122599);

  // Fully transparent background so alphaTest=0.42 clips cleanly to individual pine needles
  ctx.clearRect(0, 0, S, S);

  // Helper to paint one woody shoot bristling with layered pine needles
  const drawShoot = (x0, y0, x1, y1, needleLenBase, needleCount, depthScale) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const segLen = Math.hypot(dx, dy);
    const baseAngle = Math.atan2(dy, dx);

    // 1) Shadowy inner dark pine needles first (adds lush 3D volume!)
    for (let i = 0; i < needleCount; i++) {
      const f = i / Math.max(1, needleCount - 1);
      const sx = x0 + dx * f;
      const sy = y0 + dy * f;
      const taper = (1.0 - 0.58 * Math.pow(f, 1.3)) * (0.65 + 0.35 * Math.sin(f * Math.PI * 0.85 + 0.2));

      for (const side of [-1, 1]) {
        const splay = side * (0.48 + rng() * 0.44 - f * 0.16);
        const ang = baseAngle + splay;
        const nLen = needleLenBase * taper * (0.78 + rng() * 0.40);
        const ex = sx + Math.cos(ang) * nLen;
        const ey = sy + Math.sin(ang) * nLen;

        // Deep forest shadow core -> rich spruce emerald -> brighter tips
        const tipMix = Math.min(1, f * 0.55 + rng() * 0.35);
        const r = clampByte(lerp(13, 46, tipMix) * depthScale);
        const g = clampByte(lerp(36, 98, tipMix) * depthScale);
        const b = clampByte(lerp(22, 54, tipMix) * depthScale);

        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = 2.6 + (1 - f) * 1.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        // Crisp highlighted outer needle tip + delicate winter frost dusting
        if (rng() > 0.30) {
          const frosted = f > 0.55 && rng() > 0.64;
          ctx.strokeStyle = frosted
            ? `rgba(182,214,196,${(0.55 + rng() * 0.35).toFixed(2)})`
            : `rgb(${clampByte(r + 24)},${clampByte(g + 38)},${clampByte(b + 20)})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(lerp(sx, ex, 0.58), lerp(sy, ey, 0.58));
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
    }

    // 2) Woody brown spruce stem visible through base of needles
    ctx.strokeStyle = "#3b2416";
    ctx.lineWidth = Math.max(1.8, segLen * 0.032);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(lerp(x0, x1, 0.88), lerp(y0, y1, 0.88));
    ctx.stroke();

    // 3) Forward-pointing overlapping top needles over the twig for natural fullness
    const topCount = Math.floor(needleCount * 0.55);
    for (let i = 0; i < topCount; i++) {
      const f = (i + rng() * 0.5) / topCount;
      const sx = x0 + dx * f;
      const sy = y0 + dy * f;
      const ang = baseAngle + (rng() - 0.5) * 0.52;
      const nLen = needleLenBase * 0.72 * (1 - 0.45 * f) * (0.75 + rng() * 0.4);
      const ex = sx + Math.cos(ang) * nLen;
      const ey = sy + Math.sin(ang) * nLen;
      const r = clampByte(lerp(22, 62, f) * depthScale);
      const g = clampByte(lerp(56, 122, f) * depthScale);
      const b = clampByte(lerp(34, 68, f) * depthScale);
      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
  };

  // Multi-branching realistic spruce bough fan radiating from bottom stem (128, 248) -> upward
  // Rear-layer deeper shoots first (extra mid-lower shoots fill core for lush dense silhouette)
  drawShoot(128, 238, 46, 174, 28, 28, 0.78);
  drawShoot(128, 238, 210, 174, 28, 28, 0.78);
  drawShoot(128, 220, 26, 134, 30, 34, 0.85);
  drawShoot(128, 220, 230, 134, 30, 34, 0.85);
  drawShoot(128, 190, 22, 86, 28, 32, 0.92);
  drawShoot(128, 190, 234, 86, 28, 32, 0.92);
  // Upper-tier lateral forks
  drawShoot(128, 152, 48, 46, 26, 30, 0.99);
  drawShoot(128, 152, 208, 46, 26, 30, 0.99);
  drawShoot(128, 114, 76, 24, 23, 24, 1.05);
  drawShoot(128, 114, 180, 24, 23, 24, 1.05);
  // Central hero leader shoot
  drawShoot(128, 246, 128, 14, 32, 50, 1.08);

  return reg(c, { srgb: true, clamp: true });
}

// ---------------------------------------------------------------------------
// 16. Soft Gaussian Glow Halo, Contact-AO Shadow Disc, & Volumetric Cone Alpha
// ---------------------------------------------------------------------------

function buildGlowHaloTexture(reg) {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const half = S * 0.5;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      // Smooth Gaussian + bright pinpoint core, guaranteed 0.0 at r >= 1.0
      const edge = 1 - smoothstep(0.75, 1.0, r);
      const val = (0.55 * Math.exp(-r * r * 14.0) + 0.45 * Math.exp(-r * r * 3.8)) * edge;
      const i = (y * S + x) * 4;
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = clampByte(val * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return reg(c, { srgb: true, clamp: true, aniso: 1 });
}

function buildAODiscTexture(reg) {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const half = S * 0.5;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      // Natural soft Gaussian contact-AO blob (dark warm espresso shadow, zero hard ring!)
      const falloff = r >= 1.0 ? 0 : Math.pow(1 - smoothstep(0.0, 1.0, r), 1.65);
      const i = (y * S + x) * 4;
      d[i] = 10;
      d[i + 1] = 7;
      d[i + 2] = 5;
      d[i + 3] = clampByte(falloff * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return reg(c, { srgb: true, clamp: true, aniso: 1 });
}

function buildConeAlphaTexture(reg) {
  const W = 64, H = 256;
  const c = makeCanvas(W, H);
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1); // 0 = apex (top of cone), 1 = open bottom
    // Smooth ramp near fixture apex, silky exponential fade to 0 before floor
    const topFade = smoothstep(0.0, 0.14, v);
    const botFade = Math.pow(1 - smoothstep(0.18, 1.0, v), 1.75);
    const val = clampByte(topFade * botFade * 255);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = val;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return reg(c, { srgb: false, clamp: true, aniso: 1 });
}

// ---------------------------------------------------------------------------
// Public Factory: createCinemaPBR(THREE, renderer = null)
// ---------------------------------------------------------------------------

export function createCinemaPBR(THREE, renderer = null) {
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy
    ? Math.min(16, Math.max(4, renderer.capabilities.getMaxAnisotropy()))
    : 8;

  const texturesToDispose = [];
  const materialsToDispose = [];
  const geometriesToDispose = [];
  const reg = createTextureRegistrar(THREE, maxAniso, texturesToDispose);

  const trackMat = (mat) => {
    materialsToDispose.push(mat);
    return mat;
  };

  // --- 1. Build all paired PBR texture sets & alpha/utility textures ---
  const maps = {
    parquet: buildParquetSet(reg),
    plaster: buildPlasterSet(reg),
    wainscot: buildWainscotSet(reg),
    stone: buildStoneSet(reg),
    walnut: buildFiguredWoodSet(reg, {
      seed: 1103,
      baseRGB: [92, 84, 78],
      darkRGB: [58, 52, 48],
      lightRGB: [128, 118, 110],
      roughMin: 0.36,
      roughMax: 0.52,
      repeatX: 1,
      repeatY: 1,
    }),
    oak: buildFiguredWoodSet(reg, {
      seed: 2207,
      baseRGB: [184, 175, 162],
      darkRGB: [146, 138, 126],
      lightRGB: [212, 205, 194],
      roughMin: 0.38,
      roughMax: 0.54,
      repeatX: 1.2,
      repeatY: 1.2,
    }),
    velvetCrimson: buildVelvetCrimsonSet(reg),
    linenRunner: buildLinenRunnerSet(reg),
    knitWool: buildKnitWoolSet(reg),
    persianRug: buildPersianRugSet(reg),
    giftWrapRed: buildGiftWrapSet(reg, {
      baseHex: "#6c141d",
      motifHex: "#e6c373",
      paperRough: 0.80,
      foilRough: 0.24,
      seed: 6101,
    }),
    giftWrapGold: buildGiftWrapSet(reg, {
      baseHex: "#b69148",
      motifHex: "#f7e7ba",
      paperRough: 0.54,
      foilRough: 0.22,
      seed: 6203,
    }),
    ampTweed: buildAmpTweedSet(reg),
    ampGrille: buildAmpGrilleSet(reg),
    winterSky: buildWinterSkySet(reg),
    oilPaintingLeft: buildOilPaintingCabinSet(reg),
    oilPaintingRight: buildOilPaintingBirchSet(reg),
    mirrorGlass: buildMirrorGlassSet(reg),

    // Single-texture alpha & sprite utility maps
    spruceFrond: buildSpruceFrondTexture(reg),
    glowHalo: buildGlowHaloTexture(reg),
    aoDisc: buildAODiscTexture(reg),
    coneAlpha: buildConeAlphaTexture(reg),
  };

  // --- 2. Pre-built Calibrated Cinema PBR Materials ---
  const materials = {
    parquet: trackMat(new THREE.MeshStandardMaterial({
      map: maps.parquet.map,
      bumpMap: maps.parquet.bumpMap,
      bumpScale: 0.014,
      roughnessMap: maps.parquet.roughnessMap,
      roughness: 1.0, // modulated cleanly by roughnessMap (0.24 - 0.44 planks, 0.88 grooves)
      metalness: 0.04,
      envMapIntensity: 0.95,
    })),
    plaster: trackMat(new THREE.MeshStandardMaterial({
      map: maps.plaster.map,
      bumpMap: maps.plaster.bumpMap,
      bumpScale: 0.010,
      roughnessMap: maps.plaster.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.45,
    })),
    wainscot: trackMat(new THREE.MeshStandardMaterial({
      map: maps.wainscot.map,
      bumpMap: maps.wainscot.bumpMap,
      bumpScale: 0.008,
      roughnessMap: maps.wainscot.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.65,
    })),
    stone: trackMat(new THREE.MeshStandardMaterial({
      map: maps.stone.map,
      bumpMap: maps.stone.bumpMap,
      bumpScale: 0.028,
      roughnessMap: maps.stone.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.40,
    })),
    walnut: trackMat(new THREE.MeshStandardMaterial({
      map: maps.walnut.map,
      bumpMap: maps.walnut.bumpMap,
      bumpScale: 0.009,
      roughnessMap: maps.walnut.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.85,
    })),
    oak: trackMat(new THREE.MeshStandardMaterial({
      map: maps.oak.map,
      bumpMap: maps.oak.bumpMap,
      bumpScale: 0.009,
      roughnessMap: maps.oak.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.78,
    })),
    velvetCrimson: trackMat(new THREE.MeshStandardMaterial({
      map: maps.velvetCrimson.map,
      bumpMap: maps.velvetCrimson.bumpMap,
      bumpScale: 0.008,
      roughnessMap: maps.velvetCrimson.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.45,
    })),
    linenRunner: trackMat(new THREE.MeshStandardMaterial({
      map: maps.linenRunner.map,
      bumpMap: maps.linenRunner.bumpMap,
      bumpScale: 0.006,
      roughnessMap: maps.linenRunner.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    })),
    knitWool: trackMat(new THREE.MeshStandardMaterial({
      map: maps.knitWool.map,
      bumpMap: maps.knitWool.bumpMap,
      bumpScale: 0.016,
      roughnessMap: maps.knitWool.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.35,
    })),
    persianRug: trackMat(new THREE.MeshStandardMaterial({
      map: maps.persianRug.map,
      bumpMap: maps.persianRug.bumpMap,
      bumpScale: 0.010,
      roughnessMap: maps.persianRug.roughnessMap,
      roughness: 1.0, // matte wool 0.91-0.98
      metalness: 0.0,
      envMapIntensity: 0.25,
    })),
    giftWrapRed: trackMat(new THREE.MeshStandardMaterial({
      map: maps.giftWrapRed.map,
      bumpMap: maps.giftWrapRed.bumpMap,
      bumpScale: 0.005,
      roughnessMap: maps.giftWrapRed.roughnessMap,
      roughness: 1.0,
      metalness: 0.14,
      envMapIntensity: 0.85,
    })),
    giftWrapGold: trackMat(new THREE.MeshStandardMaterial({
      map: maps.giftWrapGold.map,
      bumpMap: maps.giftWrapGold.bumpMap,
      bumpScale: 0.005,
      roughnessMap: maps.giftWrapGold.roughnessMap,
      roughness: 1.0,
      metalness: 0.38,
      envMapIntensity: 1.05,
    })),
    ampTweed: trackMat(new THREE.MeshStandardMaterial({
      map: maps.ampTweed.map,
      bumpMap: maps.ampTweed.bumpMap,
      bumpScale: 0.008,
      roughnessMap: maps.ampTweed.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.55,
    })),
    ampGrille: trackMat(new THREE.MeshStandardMaterial({
      map: maps.ampGrille.map,
      bumpMap: maps.ampGrille.bumpMap,
      bumpScale: 0.014,
      roughnessMap: maps.ampGrille.roughnessMap,
      roughness: 1.0,
      metalness: 0.06,
      envMapIntensity: 0.45,
    })),
    winterSky: trackMat(new THREE.MeshBasicMaterial({
      map: maps.winterSky.map,
      toneMapped: true,
    })),
    oilPaintingLeft: trackMat(new THREE.MeshStandardMaterial({
      map: maps.oilPaintingLeft.map,
      bumpMap: maps.oilPaintingLeft.bumpMap,
      bumpScale: 0.007,
      roughnessMap: maps.oilPaintingLeft.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.55,
    })),
    oilPaintingRight: trackMat(new THREE.MeshStandardMaterial({
      map: maps.oilPaintingRight.map,
      bumpMap: maps.oilPaintingRight.bumpMap,
      bumpScale: 0.007,
      roughnessMap: maps.oilPaintingRight.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.55,
    })),
    mirrorGlass: trackMat(new THREE.MeshPhysicalMaterial({
      map: maps.mirrorGlass.map,
      bumpMap: maps.mirrorGlass.bumpMap,
      bumpScale: 0.002,
      roughnessMap: maps.mirrorGlass.roughnessMap,
      roughness: 1.0,
      metalness: 0.55,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 0.95,
      envMapIntensity: 1.4,
    })),
    spruceFrond: trackMat(new THREE.MeshStandardMaterial({
      map: maps.spruceFrond,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.55,
    })),

    // Luxury metallic, glass & architectural accent materials
    brass: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xcfa54c),
      metalness: 0.88,
      roughness: 0.24,
      envMapIntensity: 1.35,
    })),
    antiqueBrass: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x9e7a38),
      metalness: 0.82,
      roughness: 0.34,
      envMapIntensity: 1.15,
    })),
    chrome: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xdcdde0),
      metalness: 0.95,
      roughness: 0.14,
      envMapIntensity: 1.45,
    })),
    brushedSilver: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xc9cdd4),
      metalness: 0.86,
      roughness: 0.26,
      envMapIntensity: 1.30,
    })),
    castIron: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x232224),
      metalness: 0.62,
      roughness: 0.68,
      envMapIntensity: 0.70,
    })),
    porcelain: trackMat(new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xf2ede2),
      roughness: 0.14,
      metalness: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.10,
      envMapIntensity: 1.0,
    })),
    crystalGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xf6f9ff),
      roughness: 0.06,
      metalness: 0.05,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.95,
      envMapIntensity: 1.5,
      depthWrite: false,
    })),
    windowGlass: trackMat(new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0xd8e8ff),
      roughness: 0.08,
      metalness: 0.0,
      transparent: true,
      opacity: 0.16,
      reflectivity: 0.90,
      clearcoat: 0.8,
      envMapIntensity: 1.35,
      depthWrite: false,
    })),
    ribbonGold: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd6ae54),
      metalness: 0.42,
      roughness: 0.34,
      envMapIntensity: 1.15,
    })),
    ribbonCrimson: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x7d1420),
      metalness: 0.10,
      roughness: 0.44,
      envMapIntensity: 0.75,
    })),
    hollyBerry: trackMat(new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0x8e1118),
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.1,
    })),
    waxCandle: trackMat(new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xf0e4cb),
      roughness: 0.56,
      metalness: 0.0,
      emissive: new THREE.Color(0x4a280a),
      emissiveIntensity: 0.25,
    })),
    bark: trackMat(new THREE.MeshStandardMaterial({
      map: maps.walnut.map,
      bumpMap: maps.stone.bumpMap,
      bumpScale: 0.022,
      color: new THREE.Color(0x6e4e38),
      roughness: 0.92,
      metalness: 0.0,
    })),
  };

  // --- 3. Helper Factories (Tracked for Clean Disposal) ---

  // Shared unit PlaneGeometry in MuJoCo XY floor plane (+Z normal, zero rotation!)
  const aoUnitGeo = new THREE.PlaneGeometry(2, 2);
  geometriesToDispose.push(aoUnitGeo);

  /**
   * Soft contact-AO shadow disc lying flat in MuJoCo XY floor plane (+Z normal, zero rotation).
   * Place at `(mx, my, 0.002)` in native MuJoCo coordinates.
   */
  function makeAOShadowDisc(rx, ry = rx, opacity = 0.48) {
    const mat = trackMat(new THREE.MeshBasicMaterial({
      map: maps.aoDisc,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }));
    const mesh = new THREE.Mesh(aoUnitGeo, mat);
    mesh.scale.set(rx, ry, 1);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    mesh.name = "cinema_ao_disc";
    return mesh;
  }

  /**
   * Additive soft Gaussian glow halo sprite for fairy bulbs, candle flames, star & sconces.
   */
  function makeGlowSprite(hexColor = 0xffcf7a, size = 0.14, opacity = 0.85) {
    const mat = trackMat(new THREE.SpriteMaterial({
      map: maps.glowHalo,
      color: new THREE.Color(hexColor),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }));
    const spr = new THREE.Sprite(mat);
    spr.scale.set(size, size, 1);
    spr.renderOrder = 4;
    spr.name = "cinema_glow_sprite";
    return spr;
  }

  function dispose() {
    for (const t of texturesToDispose) {
      try { t.dispose(); } catch (_) {}
    }
    texturesToDispose.length = 0;
    for (const m of materialsToDispose) {
      try { m.dispose(); } catch (_) {}
    }
    materialsToDispose.length = 0;
    for (const g of geometriesToDispose) {
      try { g.dispose(); } catch (_) {}
    }
    geometriesToDispose.length = 0;
  }

  return {
    maps,
    materials,
    texturesToDispose,
    makeAOShadowDisc,
    makeGlowSprite,
    dispose,
  };
}
