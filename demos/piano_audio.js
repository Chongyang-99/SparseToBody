/**
 * Physics-Driven Concert Grand Piano WebAudio Synth & Key-Press Glow (`piano_audio.js`)
 * for SparseToBody Demo Studio.
 *
 * 100% pure browser WebAudio API (zero external audio files, zero network calls):
 * - Automatically detects real spring-hinged MuJoCo piano keys (`*_key_<NOTE>_geom`)
 *   and brass sustain pedals (`*_pedal_sustain_pad`) from `loadedProps`.
 * - Illuminates depressed keys & brass pedals 1:1 with live physical MuJoCo deflection.
 * - Triggers warm concert-grand tones strictly from real physical MuJoCo key depressions:
 *   uses full 50Hz `rm.piano_key_events` + `rm.pedal_intervals` when present in exported
 *   demo JSON (catching rapid eighth notes with zero missed triggers), with seamless
 *   fallback to real-time 25fps key-hinge quaternion detection.
 * - In single-robot 4-embodiment gallery `All 4` mode, plays ONE crisp lead robot voice
 *   (avoiding 4x phase-doubling echo) while all 4 physical keyboards glow live; clicking
 *   `G1`, `RP1`, `A3U`, or `H2` immediately solos THAT robot's exact physical keystrokes!
 */

const NOTE_SEMITONES = {
  C: 0, Cs: 1, Db: 1,
  D: 2, Ds: 3, Eb: 3,
  E: 4,
  F: 5, Fs: 6, Gb: 6,
  G: 7, Gs: 8, Ab: 8,
  A: 9, As: 10, Bb: 10,
  B: 11,
};

const VOICE_PAN = {
  g1: -0.42,
  rp1: -0.14,
  a3u: 0.14,
  h2: 0.42,
};

function parseNoteName(noteStr) {
  const m = /^([A-G]s?)(\d)$/i.exec(noteStr || "");
  if (!m) return null;
  const pitch = m[1].charAt(0).toUpperCase() + (m[1].length > 1 ? "s" : "");
  const oct = parseInt(m[2], 10);
  const semi = NOTE_SEMITONES[pitch];
  if (semi == null || !Number.isFinite(oct)) return null;
  const midi = (oct + 1) * 12 + semi;
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  return { note: `${pitch}${oct}`, midi, freq, isBlack: pitch.endsWith("s") };
}

function quatAngleRad(q0, q1) {
  const dot = Math.min(1.0, Math.abs(q0.x * q1.x + q0.y * q1.y + q0.z * q1.z + q0.w * q1.w));
  return 2.0 * Math.acos(dot);
}

function inferVoiceId(prName, prRobot, robotTags) {
  if (prRobot) return prRobot;
  const low = (prName || "").toLowerCase();
  for (const tag of robotTags) {
    if (low.startsWith(`${tag.toLowerCase()}_`) || low.includes(`_${tag.toLowerCase()}_`)) {
      return tag;
    }
  }
  const m = /^([a-z0-9_]+?)_(?:key|pedal)_/i.exec(prName || "");
  return m ? m[1] : "piano";
}

export function createPianoAudioEngine(THREE) {
  let ctx = null;
  let masterGain = null;
  let dryGain = null;
  let wetGain = null;
  let enabled = true; // Armed by default on piano demos; auto-unlocks on first user gesture!
  let hasPiano = false;
  let isSharedWorld = false;
  let fps = 25;
  let leadVoiceId = null;

  // Bound scene state
  let keyEntries = [];   // [{ id, voiceId, noteInfo, mesh, q0, pressed, prevAngle, baseEmissive }]
  let pedalEntries = []; // [{ voiceId, mesh, q0, down, baseEmissive }]
  const pedalStateByVoice = new Map();
  // Optional high-resolution 50Hz MuJoCo event lists keyed by voiceId
  const eventsByVoice = new Map();       // voiceId -> [{ t_s, t_end_s, note, freq_hz, peak_rad, fired }]
  const pedalIvByVoice = new Map();      // voiceId -> [{ t0, t1 }]
  const activeVoices = new Map();        // keyId -> { stop(releaseSec), voiceId, sustained, startedAt }

  let lastTimeSec = -1;
  let lastPlaying = false;
  let lastFocusTag = "all";

  const WHITE_GLOW = new THREE.Color(0xf59e0b);
  const BLACK_GLOW = new THREE.Color(0x38bdf8);
  const PEDAL_GLOW = new THREE.Color(0xfbbf24);

  function ensureAudioGraph() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.65;

    dryGain = ctx.createGain();
    dryGain.gain.value = 0.80;

    wetGain = ctx.createGain();
    wetGain.gain.value = 0.28;

    // Procedural warm chamber-hall impulse response (1.35s stereo)
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 1.35);
    const ir = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      let s = 1234567 + ch * 97131;
      for (let i = 0; i < len; i++) {
        s = (s * 16807) % 2147483647;
        const rnd = (s / 1073741823.5) - 1.0;
        const t = i / len;
        const env = Math.pow(1.0 - t, 2.7) * (i < rate * 0.018 ? i / (rate * 0.018) : 1.0);
        data[i] = rnd * env * 0.45;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;

    dryGain.connect(comp);
    wetGain.connect(conv);
    conv.connect(comp);
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);
    return ctx;
  }

  function unlock() {
    const ac = ensureAudioGraph();
    if (ac && ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
  }

  function stopAllVoices(releaseSec = 0.08) {
    for (const v of activeVoices.values()) {
      v.stop(releaseSec);
    }
    activeVoices.clear();
  }

  function triggerNoteOn(keyId, voiceId, freq, velocity, panVal, autoDurSec = 0) {
    if (!enabled) return;
    const ac = ensureAudioGraph();
    if (!ac || ac.state !== "running") return;

    const existing = activeVoices.get(keyId);
    if (existing) {
      existing.stop(0.035);
      activeVoices.delete(keyId);
    }

    if (activeVoices.size >= 36) {
      let oldestK = null;
      let oldestT = Infinity;
      for (const [k, v] of activeVoices.entries()) {
        if (v.startedAt < oldestT) { oldestT = v.startedAt; oldestK = k; }
      }
      if (oldestK) {
        activeVoices.get(oldestK).stop(0.05);
        activeVoices.delete(oldestK);
      }
    }

    const now = ac.currentTime;
    const vel = Math.max(0.32, Math.min(1.0, velocity));
    const peakGain = 0.25 * vel * (freq < 220 ? 1.15 : (freq > 700 ? 0.85 : 1.0));

    const envGain = ac.createGain();
    envGain.gain.setValueAtTime(0.0001, now);
    envGain.gain.linearRampToValueAtTime(peakGain, now + 0.005);
    envGain.gain.exponentialRampToValueAtTime(peakGain * 0.48, now + 0.22);
    envGain.gain.exponentialRampToValueAtTime(peakGain * 0.16, now + 1.85);
    envGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.20);

    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    const startCut = Math.min(9000, freq * (4.5 + 5.5 * vel));
    const endCut = Math.min(2800, Math.max(420, freq * 2.1));
    lpf.frequency.setValueAtTime(startCut, now);
    lpf.frequency.exponentialRampToValueAtTime(endCut, now + 0.42);
    lpf.Q.value = 0.7;

    // 3-string chorused grand-piano harmonic partials
    const oscSpecs = [
      { type: "triangle", mult: 1.0,   detune: -1.1, gain: 0.62 },
      { type: "sine",     mult: 1.0,   detune: +1.3, gain: 0.42 },
      { type: "sine",     mult: 2.001, detune: +0.6, gain: 0.26 },
      { type: "sine",     mult: 3.004, detune: -0.8, gain: 0.10 },
    ];
    const oscs = [];
    for (const sp of oscSpecs) {
      if (freq * sp.mult > 11000) continue;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = sp.type;
      o.frequency.setValueAtTime(freq * sp.mult, now);
      o.detune.setValueAtTime(sp.detune, now);
      g.gain.value = sp.gain;
      o.connect(g);
      g.connect(lpf);
      o.start(now);
      o.stop(now + 4.35);
      oscs.push(o);
    }

    // Subtle wooden hammer transient (12 ms)
    const hLen = Math.max(64, Math.floor(ac.sampleRate * 0.012));
    const hBuf = ac.createBuffer(1, hLen, ac.sampleRate);
    const hData = hBuf.getChannelData(0);
    for (let i = 0; i < hLen; i++) {
      hData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / hLen, 2.2);
    }
    const hammer = ac.createBufferSource();
    hammer.buffer = hBuf;
    const hFilt = ac.createBiquadFilter();
    hFilt.type = "bandpass";
    hFilt.frequency.value = Math.min(3600, freq * 3.0 + 400);
    hFilt.Q.value = 1.4;
    const hGain = ac.createGain();
    hGain.gain.value = 0.09 * vel;
    hammer.connect(hFilt);
    hFilt.connect(hGain);
    hGain.connect(envGain);
    hammer.start(now);

    lpf.connect(envGain);

    let outNode = envGain;
    if (typeof ac.createStereoPanner === "function") {
      const panner = ac.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
      envGain.connect(panner);
      outNode = panner;
    }
    outNode.connect(dryGain);
    outNode.connect(wetGain);

    let stopped = false;
    const stop = (releaseSec = 0.24) => {
      if (stopped) return;
      stopped = true;
      const t = ac.currentTime;
      try {
        envGain.gain.cancelScheduledValues(t);
        const cur = Math.max(0.0001, envGain.gain.value);
        envGain.gain.setValueAtTime(cur, t);
        envGain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, releaseSec));
        for (const o of oscs) {
          try { o.stop(t + Math.max(0.05, releaseSec + 0.02)); } catch {}
        }
      } catch {}
    };

    const rec = { stop, voiceId, sustained: false, startedAt: now, releaseAtSec: autoDurSec > 0 ? autoDurSec : 0 };
    activeVoices.set(keyId, rec);
    oscs[0].onended = () => {
      if (activeVoices.get(keyId) === rec) activeVoices.delete(keyId);
    };
  }

  function releaseNote(keyId, releaseSec = 0.24) {
    const rec = activeVoices.get(keyId);
    if (!rec) return;
    rec.stop(releaseSec);
    activeVoices.delete(keyId);
  }

  function unbind() {
    stopAllVoices(0.05);
    for (const k of keyEntries) {
      if (k.mesh?.material?.emissive) {
        k.mesh.material.emissive.copy(k.baseEmissive);
        k.mesh.material.emissiveIntensity = 0.0;
      }
    }
    for (const p of pedalEntries) {
      if (p.mesh?.material?.emissive) {
        p.mesh.material.emissive.copy(p.baseEmissive);
        p.mesh.material.emissiveIntensity = 0.0;
      }
    }
    keyEntries = [];
    pedalEntries = [];
    pedalStateByVoice.clear();
    eventsByVoice.clear();
    pedalIvByVoice.clear();
    hasPiano = false;
    isSharedWorld = false;
    leadVoiceId = null;
    lastTimeSec = -1;
    lastPlaying = false;
    document.body.classList.remove("piano-mode");
  }

  function bind(loadedProps, robotsMeta, meta = {}) {
    unbind();
    isSharedWorld = Boolean(meta?.shared_world);
    fps = Number(meta?.fps) || 25;
    const robotTags = (robotsMeta || []).map((r) => r.tag);
    const seenVoices = new Set();

    // 1. Optional full-50Hz MuJoCo physical piano_key_events + pedal_intervals per robot
    const topPianoRobots = meta?.piano_audio?.robots || {};
    const parsedEventTags = new Set();
    const ingestEvents = (voiceTag, evs, piv) => {
      if (Array.isArray(evs) && evs.length > 0 && !eventsByVoice.has(voiceTag)) {
        const sorted = evs
          .map((e, idx) => {
            const parsed = e.freq_hz ? { note: e.note, freq: Number(e.freq_hz) } : parseNoteName(e.note);
            return parsed ? {
              id: `${voiceTag}::ev_${idx}_${parsed.note}`,
              t_s: Number(e.t_s) || 0,
              t_end_s: Number(e.t_end_s) || ((Number(e.t_s) || 0) + 0.35),
              note: parsed.note,
              freq: parsed.freq,
              peak_rad: Number(e.peak_rad) || 0.06,
              velocity: e.velocity != null ? Number(e.velocity) : null,
              prop_name: e.prop_name || null,
            } : null;
          })
          .filter(Boolean)
          .sort((a, b) => a.t_s - b.t_s);
        if (sorted.length > 0) {
          eventsByVoice.set(voiceTag, sorted);
          seenVoices.add(voiceTag);
          parsedEventTags.add(voiceTag);
        }
      }
      if (Array.isArray(piv) && piv.length > 0 && !pedalIvByVoice.has(voiceTag)) {
        pedalIvByVoice.set(voiceTag, piv.map((iv) => ({ t0: Number(iv.t0) || 0, t1: Number(iv.t1) || 0 })));
      }
    };
    for (const rm of (robotsMeta || [])) {
      const evs = rm.piano_key_events || rm.piano_audio?.key_events || topPianoRobots[rm.tag]?.key_events || rm.metrics?.piano_key_events;
      const piv = rm.pedal_intervals || rm.piano_audio?.pedal_intervals || topPianoRobots[rm.tag]?.pedal_intervals || rm.metrics?.pedal_intervals;
      ingestEvents(rm.tag, evs, piv);
    }
    for (const [k, rec] of Object.entries(topPianoRobots)) {
      if (!parsedEventTags.has(k) && rec) {
        ingestEvents(k, rec.key_events, rec.pedal_intervals);
      }
    }
    const singleSharedEventVoice = (isSharedWorld && eventsByVoice.size === 1) ? [...eventsByVoice.keys()][0] : null;

    // 2. Bind 3D moving piano key & brass sustain pedal meshes for real-time glow + quaternion fallback
    for (let i = 0; i < (loadedProps || []).length; i++) {
      const lp = loadedProps[i];
      if (!lp?.mesh || !lp.poseArr) continue;
      const prName = lp.name || lp.mesh.name || "";
      const mKey = /_key_([A-G]s?[0-8])_geom$/i.exec(prName);
      if (mKey) {
        const noteInfo = parseNoteName(mKey[1]);
        if (!noteInfo) continue;
        let voiceId = inferVoiceId(prName, lp.robot, robotTags);
        if (singleSharedEventVoice && !eventsByVoice.has(voiceId)) voiceId = singleSharedEventVoice;
        seenVoices.add(voiceId);
        const q0 = new THREE.Quaternion(lp.poseArr[4], lp.poseArr[5], lp.poseArr[6], lp.poseArr[3]).normalize();
        keyEntries.push({
          id: `${voiceId}::${noteInfo.note}::${i}`,
          voiceId,
          noteInfo,
          mesh: lp.mesh,
          q0,
          pressed: false,
          prevAngle: 0,
          baseEmissive: lp.mesh.material?.emissive ? lp.mesh.material.emissive.clone() : new THREE.Color(0x000000),
        });
        continue;
      }
      if (/_pedal_sustain_pad$/i.test(prName)) {
        let voiceId = inferVoiceId(prName, lp.robot, robotTags);
        if (singleSharedEventVoice && !eventsByVoice.has(voiceId)) voiceId = singleSharedEventVoice;
        seenVoices.add(voiceId);
        const q0 = new THREE.Quaternion(lp.poseArr[4], lp.poseArr[5], lp.poseArr[6], lp.poseArr[3]).normalize();
        pedalEntries.push({
          voiceId,
          mesh: lp.mesh,
          q0,
          down: false,
          baseEmissive: lp.mesh.material?.emissive ? lp.mesh.material.emissive.clone() : new THREE.Color(0x000000),
        });
      }
    }

    // Choose crisp single lead voice for gallery "All 4" mode (prefer G1 for 98% pure G-major melody + 7 pedal intervals, zero 4x echo!)
    const voiceList = [...seenVoices];
    leadVoiceId = (eventsByVoice.has("g1") ? "g1" : null) ||
      (eventsByVoice.has("rp1") ? "rp1" : null) ||
      voiceList.find((v) => eventsByVoice.has(v)) ||
      voiceList[0] || null;

    hasPiano = keyEntries.length > 0 || eventsByVoice.size > 0;
    for (const v of seenVoices) pedalStateByVoice.set(v, false);
    document.body.classList.toggle("piano-mode", hasPiano);
    return hasPiano;
  }

  function isVoiceAllowedForAudio(voiceId, focusTag) {
    if (focusTag && focusTag !== "all") return voiceId === focusTag;
    // Shared-world quartet plays all voices together; single-robot gallery plays 1 clean lead voice!
    if (isSharedWorld) return true;
    return voiceId === leadVoiceId;
  }

  function isPedalDownAt(voiceId, tSec) {
    const ivs = pedalIvByVoice.get(voiceId);
    if (ivs && ivs.length > 0) {
      for (const iv of ivs) {
        if (tSec >= iv.t0 && tSec <= iv.t1) return true;
      }
      return false;
    }
    return Boolean(pedalStateByVoice.get(voiceId));
  }

  function update(frameFloat, playing, focusTag = "all") {
    if (!hasPiano) return;
    const tSec = frameFloat / fps;
    const jumped = lastTimeSec >= 0 && (tSec < lastTimeSec - 0.08 || Math.abs(tSec - lastTimeSec) > 0.6);

    if (jumped || (!playing && lastPlaying)) {
      stopAllVoices(0.06);
      for (const k of keyEntries) {
        k.pressed = false;
        k.prevAngle = 0;
      }
    }
    if (focusTag !== lastFocusTag) {
      for (const [kid, v] of activeVoices.entries()) {
        if (!isVoiceAllowedForAudio(v.voiceId, focusTag)) {
          v.stop(0.08);
          activeVoices.delete(kid);
        }
      }
      lastFocusTag = focusTag;
    }

    // 1. Evaluate physical brass sustain pedals (visual glow + live damper release)
    for (const p of pedalEntries) {
      const ang = quatAngleRad(p.q0, p.mesh.quaternion);
      const wasDown = p.down;
      const isDown = wasDown ? (ang >= 0.045) : (ang >= 0.085);
      p.down = isDown;
      pedalStateByVoice.set(p.voiceId, isDown);

      if (p.mesh.material?.emissive) {
        const t = Math.max(0, Math.min(1, (ang - 0.03) / 0.20));
        p.mesh.material.emissive.copy(t > 0.01 ? PEDAL_GLOW : p.baseEmissive);
        p.mesh.material.emissiveIntensity = t * 0.45;
      }

      if (wasDown && !isDown) {
        for (const [kid, v] of activeVoices.entries()) {
          if (v.voiceId === p.voiceId && v.sustained) {
            v.stop(0.24);
            activeVoices.delete(kid);
          }
        }
      }
    }

    const canPlayAudio = enabled && playing && !jumped && lastTimeSec >= 0;

    // 2. High-precision 50Hz MuJoCo `piano_key_events` audio playback (when present for a voice)
    if (canPlayAudio) {
      for (const [voiceId, evs] of eventsByVoice.entries()) {
        if (!isVoiceAllowedForAudio(voiceId, focusTag)) continue;
        const baseVoice = voiceId.split("_")[0];
        const pan = isSharedWorld ? (VOICE_PAN[baseVoice] ?? 0.0) : 0.0;
        const pedDown = isPedalDownAt(voiceId, tSec);

        // Release any finished event-driven notes whose damper is up
        for (const [kid, rec] of activeVoices.entries()) {
          if (rec.voiceId === voiceId && rec.releaseAtSec > 0 && tSec >= rec.releaseAtSec) {
            if (pedDown) {
              rec.sustained = true;
            } else {
              rec.stop(0.24);
              activeVoices.delete(kid);
            }
          }
        }
        // Fire newly crossed real physical keystroke events
        for (const ev of evs) {
          if (ev.t_s > lastTimeSec && ev.t_s <= tSec) {
            const vel = ev.velocity != null
              ? Math.max(0.35, Math.min(1.0, ev.velocity))
              : Math.max(0.50, Math.min(0.95, 0.48 + (ev.peak_rad / 0.095) * 0.45));
            triggerNoteOn(ev.id, voiceId, ev.freq, vel, pan, ev.t_end_s);
          }
        }
      }
    }

    // Build fast lookup of active 50Hz event keys for crisp visual highlight on every struck key
    const activeEventProps = new Set();
    const activeEventVoiceNotes = new Set();
    for (const [voiceId, evs] of eventsByVoice.entries()) {
      for (const ev of evs) {
        if (tSec >= ev.t_s - 0.02 && tSec <= ev.t_end_s + 0.04) {
          if (ev.prop_name) activeEventProps.add(ev.prop_name);
          activeEventVoiceNotes.add(`${voiceId}::${ev.note}`);
        }
      }
    }

    // 3. Evaluate all 3D spring-hinged piano keys (ALWAYS glow live; audio fallback if voice has no 50Hz event list)
    for (const k of keyEntries) {
      const ang = quatAngleRad(k.q0, k.mesh.quaternion);

      if (k.mesh.material?.emissive) {
        const quatGlow = Math.max(0, Math.min(1, (ang - 0.014) / 0.068));
        const evHit = activeEventProps.has(k.mesh.name) || activeEventVoiceNotes.has(`${k.voiceId}::${k.noteInfo.note}`);
        const glowAmt = Math.max(quatGlow, evHit ? 0.85 : 0.0);
        if (glowAmt > 0.01) {
          k.mesh.material.emissive.copy(k.noteInfo.isBlack ? BLACK_GLOW : WHITE_GLOW);
          k.mesh.material.emissiveIntensity = glowAmt * (k.noteInfo.isBlack ? 0.78 : 0.56);
        } else {
          k.mesh.material.emissive.copy(k.baseEmissive);
          k.mesh.material.emissiveIntensity = 0.0;
        }
      }

      if (eventsByVoice.has(k.voiceId)) continue;

      const wasPressed = k.pressed;
      const isPressed = wasPressed ? (ang >= 0.014) : (ang >= 0.025);
      const dAng = Math.max(0, ang - k.prevAngle);
      k.prevAngle = ang;
      k.pressed = isPressed;

      if (canPlayAudio && isVoiceAllowedForAudio(k.voiceId, focusTag) && !wasPressed && isPressed) {
        const vel = Math.max(0.48, Math.min(0.96, 0.50 + dAng * 12.0));
        const baseVoice = k.voiceId.split("_")[0];
        const pan = isSharedWorld ? (VOICE_PAN[baseVoice] ?? 0.0) : 0.0;
        triggerNoteOn(k.id, k.voiceId, k.noteInfo.freq, vel, pan, 0);
      } else if (wasPressed && !isPressed) {
        const rec = activeVoices.get(k.id);
        if (rec) {
          if (pedalStateByVoice.get(k.voiceId)) {
            rec.sustained = true;
          } else {
            releaseNote(k.id, 0.24);
          }
        }
      }
    }

    lastTimeSec = tSec;
    lastPlaying = playing;
  }

  function setEnabled(on) {
    enabled = Boolean(on);
    if (enabled) {
      unlock();
    } else {
      stopAllVoices(0.08);
    }
    return enabled;
  }

  return {
    bind,
    unbind,
    update,
    unlock,
    setEnabled,
    isEnabled: () => enabled,
    hasPiano: () => hasPiano,
  };
}
