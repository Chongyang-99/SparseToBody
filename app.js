(() => {
  // 0. Left-Side Vertical Tab Rail scroll-spy (hidden on Home first screen, appears on scroll)
  const sideNav = document.getElementById("sideNav");
  const sideTabs = Array.from(document.querySelectorAll(".side-tab[data-sec]"));
  const secEls = sideTabs.map((t) => document.getElementById(t.dataset.sec)).filter(Boolean);
  let lastActiveSideId = "";
  function updateSideTabs() {
    const y = window.scrollY + 180;
    let activeId = "top";
    for (const el of secEls) {
      if (el.id !== "top" && el.offsetTop <= y) activeId = el.id;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24 && secEls.length) {
      activeId = secEls[secEls.length - 1].id;
    }
    if (sideNav) sideNav.classList.toggle("on-home", activeId === "top");
    sideTabs.forEach((t) => t.classList.toggle("active", t.dataset.sec === activeId));
    if (activeId !== lastActiveSideId && window.innerWidth <= 960 && sideNav) {
      lastActiveSideId = activeId;
      const activeTab = sideTabs.find((t) => t.dataset.sec === activeId);
      if (activeTab) {
        const targetLeft = Math.max(0, activeTab.offsetLeft - (sideNav.clientWidth - activeTab.offsetWidth) * 0.5);
        sideNav.scrollTo({ left: targetLeft, behavior: "smooth" });
      }
    }
  }
  window.addEventListener("scroll", updateSideTabs, { passive: true });
  updateSideTabs();

  // 0b. Home Hero: Live 12-Humanoid Christmas Party Three.js Mini Controls + Top-Right Progressive Loading Indicator
  const heroPartyIframe = document.getElementById("heroPartyIframe");
  const heroStreamPill = document.getElementById("heroStreamPill");
  const heroStreamText = document.getElementById("heroStreamText");
  const heroStreamBar = document.getElementById("heroStreamBar");
  const heroPartyPlayBtn = document.getElementById("heroPartyPlayBtn");
  const heroPartyAudioBtn = document.getElementById("heroPartyAudioBtn");
  const heroPartyBubBtn = document.getElementById("heroPartyBubBtn");
  const heroPartyResetBtn = document.getElementById("heroPartyResetBtn");

  window.addEventListener("message", (ev) => {
    const d = ev.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "s2b_hero_stage_live") {
      if (heroStreamText) heroStreamText.textContent = "Loading robots & props…";
      if (heroStreamBar) heroStreamBar.style.width = "18%";
    } else if (d.type === "s2b_hero_progress") {
      if (d.phase === "props") {
        if (heroStreamText) heroStreamText.textContent = "Placing holiday props…";
        if (heroStreamBar) heroStreamBar.style.width = "90%";
      } else if (d.phase === "robots") {
        if (heroStreamText) heroStreamText.textContent = "Spawning 12 humanoids…";
        if (heroStreamBar) heroStreamBar.style.width = "96%";
      } else if (typeof d.pct === "number") {
        const dlPct = Math.min(99, Math.max(1, Math.round(((d.pct - 35) / 53) * 100)));
        if (heroStreamText) heroStreamText.textContent = `Loading robots & props… ${dlPct}%`;
        if (heroStreamBar) heroStreamBar.style.width = `${18 + Math.round(dlPct * 0.70)}%`;
      }
    } else if (d.type === "s2b_hero_ready") {
      if (heroStreamBar) heroStreamBar.style.width = "100%";
      heroStreamPill?.classList.add("ready");
      syncHeroPartyBar();
    }
  });

  // Optional screenshot/debug forwarding (?heroFrame=577&maxDpr=4) without affecting default browsing
  const heroPageQs = new URLSearchParams(window.location.search);
  if (heroPartyIframe && (heroPageQs.has("heroFrame") || heroPageQs.has("maxDpr"))) {
    const u = new URL(heroPartyIframe.getAttribute("src"), window.location.href);
    if (heroPageQs.has("heroFrame")) u.searchParams.set("frame", heroPageQs.get("heroFrame"));
    if (heroPageQs.has("maxDpr")) u.searchParams.set("maxDpr", heroPageQs.get("maxDpr"));
    heroPartyIframe.src = u.href;
  }

  const syncHeroPartyBar = () => {
    try {
      const ctrl = heroPartyIframe?.contentWindow?.__SPARSETOBODY_HERO_CTRL__;
      if (!ctrl || typeof ctrl.getState !== "function") return;
      const st = ctrl.getState();
      if (heroPartyPlayBtn) heroPartyPlayBtn.textContent = st.playing ? "Pause" : "Play";
      if (heroPartyAudioBtn) {
        heroPartyAudioBtn.textContent = st.audioOn ? "Piano Audio On" : "Audio Off";
        heroPartyAudioBtn.classList.toggle("on", Boolean(st.audioOn));
      }
      if (heroPartyBubBtn) {
        heroPartyBubBtn.classList.toggle("on", Boolean(st.bubblesOn));
      }
    } catch (_) {}
  };

  heroPartyIframe?.addEventListener("load", () => {
    setTimeout(syncHeroPartyBar, 300);
  });

  heroPartyPlayBtn?.addEventListener("click", () => {
    heroPartyIframe?.contentWindow?.__SPARSETOBODY_HERO_CTRL__?.togglePlay();
    setTimeout(syncHeroPartyBar, 30);
  });
  heroPartyAudioBtn?.addEventListener("click", () => {
    heroPartyIframe?.contentWindow?.__SPARSETOBODY_HERO_CTRL__?.toggleAudio();
    setTimeout(syncHeroPartyBar, 30);
  });
  heroPartyBubBtn?.addEventListener("click", () => {
    heroPartyIframe?.contentWindow?.__SPARSETOBODY_HERO_CTRL__?.toggleBubbles();
    setTimeout(syncHeroPartyBar, 30);
  });
  heroPartyResetBtn?.addEventListener("click", () => {
    heroPartyIframe?.contentWindow?.__SPARSETOBODY_HERO_CTRL__?.resetView();
  });

  // 1. Sparse Keypoint Control Video Pause / Play control
  const heroV = document.getElementById("heroV");
  const heroBtn = document.getElementById("heroBtn");
  const heroBtnIcon = document.getElementById("heroBtnIcon");
  const PAUSE_PATH = '<path d="M4.2 2.8h3.2v12.4H4.2zM10.6 2.8h3.2v12.4h-3.2z" fill="currentColor"/>';
  const PLAY_PATH = '<path d="M5 2.8 14.4 9 5 15.2Z" fill="currentColor"/>';

  if (heroV && heroBtn && heroBtnIcon) {
    const hydrateHeroV = () => {
      if (!heroV.getAttribute("src") && heroV.dataset.src) {
        heroV.src = heroV.dataset.src;
      }
    };
    const syncIcon = () => {
      heroBtnIcon.innerHTML = heroV.paused ? PLAY_PATH : PAUSE_PATH;
      heroBtn.setAttribute("aria-label", heroV.paused ? "Play hero animation" : "Pause hero animation");
    };
    heroBtn.addEventListener("click", () => {
      hydrateHeroV();
      if (heroV.paused) heroV.play().catch(() => {});
      else heroV.pause();
      syncIcon();
    });
    heroV.addEventListener("play", syncIcon);
    heroV.addEventListener("pause", syncIcon);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        (entries) => {
          const vis = entries.some((e) => e.isIntersecting);
          if (vis) {
            hydrateHeroV();
            heroV.play().catch(() => {});
          } else if (!heroV.paused) {
            heroV.pause();
          }
        },
        { rootMargin: "0px", threshold: 0.05 }
      ).observe(heroV);
    } else {
      hydrateHeroV();
      heroV.play().catch(() => {});
    }
  }

  // 1b. Synchronized Right-Side Light-Xcode Agent Dispatch Panel + Top-Left Video CoT Overlay
  const dpBody = document.getElementById("dpBody");
  const sigProgFill = document.getElementById("sigProgFill");
  const sigTime = document.getElementById("sigTime");
  const sigScrub = document.getElementById("sigScrub");
  const dpKpEls = Array.from(document.querySelectorAll(".dp-kp[data-kp]"));
  const heroCotOverlay = document.getElementById("heroCotOverlay");
  const hcotText = document.getElementById("hcotText");
  const hcotCaret = document.getElementById("hcotCaret");
  const hcotDots = document.getElementById("hcotDots");
  const hcotState = document.getElementById("hcotState");

  const T_STILL_OPEN = 1.90;   // 0.00..1.90s: robots completely still while Agent inspects interface (Opening CoT)
  const T_BOOT_END   = 3.50;   // 1.90..3.50s: floor pulse + sequential 6D bloom + physical stand-up boot motion (f=0..32)
  const BOOT_OFFSET  = T_BOOT_END - 32.0 / 25.0;  // 2.22s offset for exact 1.000x real-time execution
  const T_EXEC_END   = BOOT_OFFSET + 760.0 / 25.0; // 32.62s: robots return to exact opening pose (f=0)
  const VIDEO_DUR    = 37.80;  // 32.62..37.80s: 5.18s closing stillness hold + final Mastery CoT

  const DISPATCH_BLOCKS = [
    {
      tStart: 0.00, tEnd: 1.90,
      active: [],
      cot: "👀 Inspecting embodiment harness... Found 4 humanoids (G1, RP1, A3U, H2) with 29-DoF bodies and 5-finger hands, all unified behind 6 sparse 6D curves. Bringing them online! ⚡",
      comment: "Probe harness schema & attach 4× frozen 50Hz WBC",
      lines: [
        'spec = harness.inspect_interface()',
        'harness.attach(["g1","rp1","a3u","h2"], wbc="50Hz")',
      ],
    },
    {
      tStart: 1.90, tEnd: 3.50,
      active: ["pelvis", "torso", "lwrist", "rwrist", "lankle", "rankle"],
      comment: "Boot startup: bring 6D frames online & rise to poise",
      lines: [
        'team.boot_stand(pelvis_dz=+0.056, frames="6D_all")',
        'await sync_barrier("embodiment_online")',
      ],
    },
    {
      tStart: 3.50, tEnd: 6.14,
      active: ["lwrist"],
      comment: "Discover left 5-finger hand & 6D wrist rotation",
      lines: [
        'team.pose_6d(lwrist=(+0.36, +0.18, +0.44), rpy=(-54, -20, +17))',
        'team.hand_synergy("inspect_5f", side="left", curl=0.45)',
      ],
    },
    {
      tStart: 6.14, tEnd: 8.50,
      active: ["rwrist"],
      comment: "Discover right 5-finger hand & 6D wrist rotation",
      lines: [
        'team.pose_6d(rwrist=(+0.36, -0.18, +0.44), rpy=(+54, +18, -17))',
        'team.hand_synergy("inspect_5f", side="right", curl=0.48)',
      ],
    },
    {
      tStart: 8.50, tEnd: 10.42,
      active: ["torso", "lwrist", "rwrist"],
      comment: "Coupled torso bow & symmetric dual-arm sweep",
      lines: [
        'team.pose_6d(torso_pitch=+32.0, pelvis_dz=-0.06)',
        'team.se3_spline(hands="dual_sweep", span_y=0.44)',
      ],
    },
    {
      tStart: 10.42, tEnd: 13.46,
      active: ["pelvis", "lankle", "rankle"],
      comment: "Synchronized 180° pivot across all 4 embodiments",
      lines: [
        'team.turn_6d(yaw=180.0, foot_clear=0.08)',
        'await sync_barrier("face_back")',
      ],
    },
    {
      tStart: 13.46, tEnd: 17.18,
      active: ["pelvis", "lankle", "rankle"],
      comment: "Bézier velocity stride back (-1.50m) in unison",
      lines: [
        'team.walk_6d(dist=-1.50, vx=-0.45, arm_swing=True)',
        'await sync_barrier("back_mark")',
      ],
    },
    {
      tStart: 17.18, tEnd: 20.10,
      active: ["pelvis", "lankle", "rankle"],
      comment: "180° return pivot to face forward",
      lines: [
        'team.turn_6d(yaw=0.0, foot_clear=0.08)',
        'await sync_barrier("face_front")',
      ],
    },
    {
      tStart: 20.10, tEnd: 24.26,
      active: ["pelvis", "lankle", "rankle"],
      comment: "Athletic return stride (+1.50m) back to studio mark",
      lines: [
        'team.walk_6d(dist=+1.50, vx=+0.45, arm_swing=True)',
        'await sync_barrier("home_mark")',
      ],
    },
    {
      tStart: 24.26, tEnd: 28.14,
      active: ["lankle", "pelvis"],
      comment: "Single-leg crane balance & left 6D ankle tilt",
      lines: [
        'team.pose_6d(pelvis_dy=-0.12, lankle_dz=+0.43, rpy=(-14, +22, 0))',
        'await sync_barrier("crane_left")',
      ],
    },
    {
      tStart: 28.14, tEnd: 31.78,
      active: ["rankle", "pelvis"],
      comment: "Switch stance: right leg lift & 6D ankle tilt",
      lines: [
        'team.pose_6d(pelvis_dy=+0.12, rankle_dz=+0.44, rpy=(+14, +22, 0))',
        'await sync_barrier("crane_right")',
      ],
    },
    {
      tStart: 31.78, tEnd: 32.62,
      active: ["torso", "pelvis"],
      comment: "Harmonic settle back to exact neutral pose",
      lines: [
        'team.stand_settle(pelvis_dz=0.0, hands="relax")',
      ],
    },
    {
      tStart: 32.62, tEnd: 37.85,
      active: ["pelvis", "torso"],
      cot: "✨ I've mastered my body! Hands, waist, gait, and single-leg balance all respond smoothly through one sparse 6D interface across all four humanoids. Ready for any loco-manipulation task! 🤖",
      comment: "Embodiment verified, poised & ready",
      lines: [
        'await sync_barrier("embodiment_mastered")',
        'harness.set_state("ready")',
      ],
    },
  ];

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function highlightDslLine(rawCode) {
    const esc = escapeHtml(rawCode);
    const rx = /("(?:[^"\\]|\\.)*")|\b(await|True|False)\b|\b(team|harness)\b|\b(inspect_interface|attach|set_state|boot_stand|walk_6d|turn_6d|pose_6d|se3_spline|hand_synergy|sync_barrier|stand_settle)\b|\b([a-z_][a-z0-9_]*)(=)|([+-]?\d+(?:\.\d+)?)/g;
    return esc.replace(rx, (m, str, kw, rob, fn, argName, argEq, num) => {
      if (str) return `<span class="tok-str">${str}</span>`;
      if (kw) return `<span class="tok-kw">${kw}</span>`;
      if (rob) return `<span class="tok-r-team">${rob}</span>`;
      if (fn) return `<span class="tok-fn">${fn}</span>`;
      if (argName) return `<span class="tok-arg">${argName}</span>${argEq}`;
      if (num) return `<span class="tok-num">${num}</span>`;
      return m;
    });
  }

  // Build static clickable code blocks once, then toggle classes cleanly at 60 FPS!
  const blockEls = [];
  if (dpBody) {
    dpBody.innerHTML = "";
    DISPATCH_BLOCKS.forEach((b, idx) => {
      const card = document.createElement("div");
      card.className = "codeBlock wait";
      const cotHtml = b.cot
        ? `<div class="codeCot"><span class="cotTag">✦ CoT</span><span class="cotText">${escapeHtml(b.cot)}</span></div>`
        : "";
      card.innerHTML =
        `<div class="codeBlockHead">` +
          `<span class="codeTime">${b.tStart.toFixed(1)}s</span>` +
          `<span class="codeRobotPill"><span class="rDot"></span>4 Robots</span>` +
          `<span class="codeStatus wait">WAIT</span>` +
        `</div>` +
        cotHtml +
        `<div class="codeComment"># ${escapeHtml(b.comment)}</div>` +
        `<pre class="codePre">${b.lines.map((ln) => `<span class="codeLine">${highlightDslLine(ln)}</span>`).join("")}</pre>`;
      card.addEventListener("click", () => {
        if (heroV) {
          heroV.currentTime = Math.min(b.tStart + 0.05, VIDEO_DUR - 0.05);
          renderSignalFrame(heroV.currentTime);
        }
      });
      dpBody.appendChild(card);
      blockEls.push({ card, statusEl: card.querySelector(".codeStatus"), idx });
    });
  }

  let sigData = null;
  let lastExecIdx = -1;

  function videoTimeToReplayFrame(t) {
    if (t <= T_STILL_OPEN) return 0.0;
    if (t < T_BOOT_END) {
      const u = (t - T_STILL_OPEN) / (T_BOOT_END - T_STILL_OPEN);
      const m1 = 25.0 * (T_BOOT_END - T_STILL_OPEN);
      const rf = (3 * u * u - 2 * u * u * u) * 32.0 + (u * u * u - u * u) * (m1 - 32.0);
      return Math.max(0, Math.min(32, rf));
    }
    if (t >= T_EXEC_END) return 0.0;
    return Math.min(759.9, (t - BOOT_OFFSET) * 25.0);
  }

  function sampleChannel(arr, idxFloat) {
    const n = arr.length;
    const w = ((idxFloat % n) + n) % n;
    const i0 = Math.floor(w);
    const i1 = (i0 + 1) % n;
    const a = w - i0;
    const v0 = arr[i0];
    const v1 = arr[i1];
    return [
      v0[0] + (v1[0] - v0[0]) * a,
      v0[1] + (v1[1] - v0[1]) * a,
      v0[2] + (v1[2] - v0[2]) * a,
    ];
  }

  function formatCompactKp(kp, v) {
    const sgn = (x) => (x >= 0 ? "+" : "");
    if (kp === "lwrist" || kp === "rwrist") return `${sgn(v[0])}${v[0].toFixed(2)}`;
    if (kp === "torso") return `${sgn(v[0])}${Math.round(v[0])}°`;
    if (kp === "pelvis") return `${Math.round(v[2])}°`;
    return `${sgn(v[0])}${v[0].toFixed(2)}`;
  }

  function renderSignalFrame(tSec) {
    const dur = VIDEO_DUR;
    const t = ((tSec % dur) + dur) % dur;

    // 1. Update Light-Xcode Agent Dispatch code block states & auto-scroll
    let execIdx = 0;
    for (let i = 0; i < DISPATCH_BLOCKS.length; i++) {
      if (t >= DISPATCH_BLOCKS[i].tStart && t < DISPATCH_BLOCKS[i].tEnd) {
        execIdx = i;
        break;
      }
    }
    if (execIdx !== lastExecIdx) {
      const prevIdx = lastExecIdx;
      lastExecIdx = execIdx;
      for (const item of blockEls) {
        const st = item.idx < execIdx ? "done" : (item.idx === execIdx ? "exec" : "wait");
        item.card.className = `codeBlock ${st}`;
        item.statusEl.className = `codeStatus ${st}`;
        item.statusEl.textContent = st === "exec" ? "EXEC" : (st === "done" ? "✓ DONE" : "WAIT");
      }
      if (dpBody && blockEls[execIdx]) {
        const el = blockEls[execIdx].card;
        const targetScroll = Math.max(0, el.offsetTop - 8);
        const smooth = prevIdx >= 0 && Math.abs(execIdx - prevIdx) === 1;
        dpBody.scrollTo({ top: targetScroll, behavior: smooth ? "smooth" : "instant" });
      }
    }

    // 2. Update live 6-keypoint numeric micro-strip
    const activeSet = new Set(DISPATCH_BLOCKS[execIdx]?.active || []);
    if (sigData) {
      const rf = videoTimeToReplayFrame(t);
      const idxNow = (rf / 760.0) * sigData.n;
      for (const el of dpKpEls) {
        const kp = el.dataset.kp;
        el.classList.toggle("active", activeSet.has(kp));
        const arr = sigData.channels[kp];
        if (!arr) continue;
        const valEl = document.getElementById(`val-${kp}`);
        if (valEl) valEl.textContent = formatCompactKp(kp, sampleChannel(arr, idxNow));
      }
    }

    // 3. Animated Top-Left Video Agent CoT Overlay (Opening Stillness & Closing Mastery only!)
    if (heroCotOverlay && hcotText) {
      const openBlock = DISPATCH_BLOCKS[0];
      const closeBlock = DISPATCH_BLOCKS[DISPATCH_BLOCKS.length - 1];
      const inOpen = t >= 0.02 && t < 2.25;
      const inClose = t >= 32.55 && t < 37.45;

      if (inOpen || inClose) {
        const isMastery = inClose;
        const fullStr = isMastery ? closeBlock.cot : openBlock.cot;
        const chars = Array.from(fullStr); // Unicode grapheme-safe slicing so emojis never split!
        const t0 = isMastery ? 32.60 : 0.06;
        const typeDur = isMastery ? 1.38 : 1.48;
        const prog = Math.max(0, Math.min(1, (t - t0) / typeDur));
        const nVis = Math.max(1, Math.round(prog * chars.length));
        const doneTyping = prog >= 0.995;

        heroCotOverlay.classList.add("show");
        heroCotOverlay.classList.remove("exit");
        heroCotOverlay.classList.toggle("mastery", isMastery);
        hcotText.textContent = chars.slice(0, nVis).join("");
        if (hcotCaret) hcotCaret.classList.toggle("hidden", doneTyping);
        if (hcotDots) hcotDots.classList.toggle("done", doneTyping);
        if (hcotState) {
          hcotState.textContent = isMastery
            ? (doneTyping ? "✓ Ready" : "Reflecting")
            : (doneTyping ? "⚡ Booting 6D" : "Inspecting");
        }
      } else {
        const wasVisible = heroCotOverlay.classList.contains("show");
        heroCotOverlay.classList.remove("show");
        if (wasVisible) heroCotOverlay.classList.add("exit");
      }
    }

    if (sigProgFill) sigProgFill.style.width = `${((t / dur) * 100).toFixed(2)}%`;
    if (sigTime) sigTime.textContent = `${t.toFixed(1).padStart(4, "0")} / ${dur.toFixed(1)}s`;
  }

  if (sigScrub && heroV) {
    const scrubFromEvent = (ev) => {
      const rect = sigScrub.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
      heroV.currentTime = frac * VIDEO_DUR;
      renderSignalFrame(heroV.currentTime);
    };
    let scrubbing = false;
    sigScrub.addEventListener("pointerdown", (ev) => {
      scrubbing = true;
      sigScrub.setPointerCapture(ev.pointerId);
      scrubFromEvent(ev);
    });
    sigScrub.addEventListener("pointermove", (ev) => { if (scrubbing) scrubFromEvent(ev); });
    sigScrub.addEventListener("pointerup", () => { scrubbing = false; });
  }

  window.__s2bSyncSignal = renderSignalFrame;
  renderSignalFrame(heroV ? heroV.currentTime || 0 : 0);

  fetch("./assets/hero_signals.json?v=1", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d) sigData = d;
      renderSignalFrame(heroV ? heroV.currentTime || 0 : 0);
      const tick = () => {
        if (heroV) renderSignalFrame(heroV.currentTime || 0);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })
    .catch(() => {});

  // 2a. Portal the real Live Studio #inspector panel into the right-margin whitespace (#studioPanelHost)
  const studioIframe = document.getElementById("studioIframe");
  const studioPanelHost = document.getElementById("studioPanelHost");
  let studioPanelMounted = false;

  function tryMountStudioPanel() {
    if (studioPanelMounted || !studioIframe || !studioPanelHost) return;
    try {
      const cw = studioIframe.contentWindow;
      if (cw && typeof cw.__s2bMountExternalPanel === "function") {
        studioPanelMounted = Boolean(cw.__s2bMountExternalPanel(studioPanelHost));
      }
    } catch (_) {}
  }

  window.addEventListener("s2b-studio-ready", tryMountStudioPanel);
  window.addEventListener("s2b-ext-panel-toggle", (ev) => {
    if (studioPanelHost) {
      studioPanelHost.classList.toggle("ext-hidden", !ev.detail?.visible);
    }
  });
  tryMountStudioPanel();
  if (studioIframe) {
    let studioPollIv = null;
    const startStudioPoll = () => {
      if (studioPanelMounted || studioPollIv) return;
      studioPollIv = setInterval(() => {
        tryMountStudioPanel();
        if (studioPanelMounted) {
          clearInterval(studioPollIv);
          studioPollIv = null;
        }
      }, 300);
    };
    const mountStudio = () => {
      if (!studioIframe.getAttribute("src") && studioIframe.dataset.src) {
        studioIframe.src = studioIframe.dataset.src;
      }
      startStudioPoll();
    };
    if ("IntersectionObserver" in window && studioIframe.dataset.src) {
      const sObs = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            mountStudio();
            sObs.disconnect();
          }
        },
        { rootMargin: "500px 0px" }
      );
      sObs.observe(studioIframe);
    } else {
      mountStudio();
    }
    studioIframe.addEventListener("load", () => {
      tryMountStudioPanel();
      startStudioPoll();
    });
  }

  // 2. Mount Demo Viewer lazily near viewport (or immediately when ?demo= is specified)
  const demoIframe = document.getElementById("demoIframe");
  const demoBox = document.getElementById("demoBox");
  const demoOpenLink = document.getElementById("demoOpenLink");

  const qs = new URLSearchParams(window.location.search);
  const initialDemo = qs.get("demo") || "part2a_squat_box";
  const initialOpenUrl = `./demos/?demo=${encodeURIComponent(initialDemo)}`;
  const initialEmbedUrl = `./demos/?demo=${encodeURIComponent(initialDemo)}&ext_panel=1`;
  demoIframe.dataset.src = initialEmbedUrl;
  demoOpenLink.href = initialOpenUrl;

  const demoPanelHost = document.getElementById("demoPanelHost");
  let demoDrawerMounted = false;
  let demoPollIv = null;

  const tryMountDemoPanel = () => {
    if (demoDrawerMounted || !demoPanelHost || !demoIframe) return;
    try {
      const cw = demoIframe.contentWindow;
      const doc = demoIframe.contentDocument;
      if (!doc) return;
      let mounted = false;
      if (cw && typeof cw.__s2bMountExternalDemoPanel === "function") {
        mounted = Boolean(cw.__s2bMountExternalDemoPanel(demoPanelHost));
      } else {
        const drawer = doc.getElementById("chatDrawer");
        const roster = doc.getElementById("chatRoster");
        const bootEl = doc.getElementById("boot");
        const booted = (roster && roster.children.length > 0) || (bootEl && bootEl.classList.contains("hidden"));
        if (drawer && booted) {
          drawer.style.display = "";
          demoPanelHost.innerHTML = "";
          demoPanelHost.appendChild(drawer);
          mounted = true;
        }
      }
      if (!mounted) return;
      demoDrawerMounted = true;
      if (demoPollIv) {
        clearInterval(demoPollIv);
        demoPollIv = null;
      }
      const drawer = demoPanelHost.querySelector("#chatDrawer");
      if (drawer) {
        const syncDrawerVis = () => {
          demoPanelHost.classList.toggle("ext-hidden", drawer.classList.contains("hidden"));
        };
        new MutationObserver(syncDrawerVis).observe(drawer, { attributes: true, attributeFilter: ["class"] });
        syncDrawerVis();
      }
    } catch (_) {}
  };

  const startDemoPanelPoll = () => {
    if (demoDrawerMounted || demoPollIv) return;
    demoPollIv = setInterval(() => {
      tryMountDemoPanel();
      if (demoDrawerMounted && demoPollIv) {
        clearInterval(demoPollIv);
        demoPollIv = null;
      }
    }, 300);
  };

  window.addEventListener("s2b-demo-ready", tryMountDemoPanel);
  window.addEventListener("message", (ev) => {
    if (ev.data && ev.data.type === "s2b_demo_ready") tryMountDemoPanel();
  });

  const mountDemo = () => {
    if (!demoIframe.getAttribute("src")) {
      demoIframe.src = demoIframe.dataset.src;
    }
    startDemoPanelPoll();
  };

  if (qs.get("demo") || !("IntersectionObserver" in window)) {
    mountDemo();
  } else {
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          mountDemo();
          obs.disconnect();
        }
      },
      { rootMargin: "500px 0px" }
    );
    obs.observe(demoBox);
  }

  // Keep "Open Fullscreen" synced & portal Agent Dispatch (#chatDrawer) into right-margin #demoPanelHost
  let catalog = [];
  fetch("./demos/data/demos.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && Array.isArray(d.demos)) catalog = d.demos;
    })
    .catch(() => {});

  demoIframe.addEventListener("load", () => {
    try {
      const pill = demoIframe.contentDocument?.getElementById("demoPill");
      if (pill) {
        const sync = () => {
          const txt = (pill.textContent || "").trim();
          const hit = catalog.find((x) => x.display_title === txt || x.title === txt);
          if (hit) demoOpenLink.href = `./demos/?demo=${encodeURIComponent(hit.id)}`;
        };
        new MutationObserver(sync).observe(pill, { childList: true, characterData: true, subtree: true });
        sync();
      }
    } catch (_) {}
    tryMountDemoPanel();
    startDemoPanelPoll();
  });

  if (demoIframe.getAttribute("src")) startDemoPanelPoll();

  // 2b. Horizontal Auto-Scrolling Live Video Gallery (clickable skill pills + continuous live-playing reel)
  const GALLERY_CLIPS = [
    // 01 Single-Robot Agentic Control
    {
      tier: "agentic", tag: "01 Agentic Control", robots: "G1, RP1, A3U, H2",
      title: "Live 6D Interface & Hand Control",
      sub: "6-keypoint self-discovery, hand raise & wrist roll",
      video: "./assets/gallery/01_agentic_hands.mp4", poster: "./assets/gallery/01_agentic_hands.jpg",
    },
    {
      tier: "agentic", tag: "01 Agentic Control", robots: "G1, RP1, A3U, H2",
      title: "Zero-IK Squat & Shove Recovery",
      sub: "Pelvis crouch, single-leg balance & perturbation recovery",
      video: "./assets/gallery/01_agentic_recovery.mp4", poster: "./assets/gallery/01_agentic_recovery.jpg",
    },
    {
      tier: "agentic", tag: "01 Agentic Control", robots: "G1, RP1, A3U, H2",
      title: "Full-Body 6D Motion Suite",
      sub: "12-phase 6D tracking, 180-degree turns & crane balance",
      video: "./assets/gallery/01_motion_suite.mp4", poster: "./assets/gallery/01_motion_suite.jpg",
    },
    // 02 Single-Robot Mobile Manipulation
    {
      tier: "loco", tag: "02 Mobile Manipulation", robots: "G1, RP1, A3U, H2",
      title: "Can Grasp & Foot-Pedal Bin",
      sub: "5-finger grasp, 6D stepping turn & foot-pedal release",
      video: "./assets/gallery/02_pedal_trash.mp4", poster: "./assets/gallery/02_pedal_trash.jpg",
    },
    {
      tier: "loco", tag: "02 Mobile Manipulation", robots: "G1, RP1, A3U, H2",
      title: "Full-Size Door Pull & Walk",
      sub: "1.18 m articulated hinge pull & doorway walk-through",
      video: "./assets/gallery/02_door_pull.mp4", poster: "./assets/gallery/02_door_pull.jpg",
    },
    {
      tier: "loco", tag: "02 Mobile Manipulation", robots: "G1, RP1, A3U, H2",
      title: "Non-Prehensile Crate Push",
      sub: "Two-hand palm bracing & whole-body heavy crate push",
      video: "./assets/gallery/02_crate_push.mp4", poster: "./assets/gallery/02_crate_push.jpg",
    },
    {
      tier: "loco", tag: "02 Mobile Manipulation", robots: "G1, RP1, A3U, H2",
      title: "Single-Knee Kneel to High Shelf",
      sub: "Floor kneel pickup, athletic stand-up & overhead shelf",
      video: "./assets/gallery/02_kneel_shelf.mp4", poster: "./assets/gallery/02_kneel_shelf.jpg",
    },
    {
      tier: "loco", tag: "02 Mobile Manipulation", robots: "G1, RP1, A3U, H2",
      title: "2-Step Podium Box Climb",
      sub: "10-finger carry up 0.24 m architectural podium",
      video: "./assets/gallery/02_podium_climb.mp4", poster: "./assets/gallery/02_podium_climb.jpg",
    },
    // 03 Dual-Humanoid Interaction
    {
      tier: "dual", tag: "03 Dual Interaction", robots: "G1 x A3U",
      title: "Social Greeting Combo",
      sub: "3-act handshake, overhead high-five & chest fist-bump",
      video: "./assets/gallery/03_social_greeting.mp4", poster: "./assets/gallery/03_social_greeting.jpg",
    },
    {
      tier: "dual", tag: "03 Dual Interaction", robots: "RP1 -> A3U",
      title: "High-Impulse Table-Slide Pass",
      sub: "4.3 m/s wrist flick, 0.88 m glide & concave catch",
      video: "./assets/gallery/03_table_slide.mp4", poster: "./assets/gallery/03_table_slide.jpg",
    },
    {
      tier: "dual", tag: "03 Dual Interaction", robots: "RP1 -> H2",
      title: "Mid-Air 20-Finger Handover",
      sub: "Simultaneous mid-air box transfer & high-shelf placement",
      video: "./assets/gallery/03_midair_handover.mp4", poster: "./assets/gallery/03_midair_handover.jpg",
    },
    {
      tier: "dual", tag: "03 Dual Interaction", robots: "A3U -> G1",
      title: "Step-Stool Assist & Climb",
      sub: "Dead-level stool delivery for elevated box shelf reach",
      video: "./assets/gallery/03_stool_assist.mp4", poster: "./assets/gallery/03_stool_assist.jpg",
    },
    // 04 Multi-Robot Team Planning
    {
      tier: "team", tag: "04 Multi-Robot Team", robots: "G1, RP1, A3U, H2",
      title: "4-Robot Giant Table Carry",
      sub: "Alternating tall and short crouch-matched co-transport",
      video: "./assets/gallery/04_giant_table.mp4", poster: "./assets/gallery/04_giant_table.jpg",
    },
    {
      tier: "team", tag: "04 Multi-Robot Team", robots: "G1, RP1, A3U, H2",
      title: "3.4 m Beam S-Curve Slalom",
      sub: "Rigid 4-humanoid formation weaving around pillars",
      video: "./assets/gallery/04_beam_slalom.mp4", poster: "./assets/gallery/04_beam_slalom.jpg",
    },
    {
      tier: "team", tag: "04 Multi-Robot Team", robots: "G1, RP1, A3U, H2",
      title: "Podium Relay & 90° Carousel",
      sub: "40-finger mid-air beam relay & elevated 90-degree pivot",
      video: "./assets/gallery/04_podium_relay.mp4", poster: "./assets/gallery/04_podium_relay.jpg",
    },
    // 05 Long-Horizon Multi-Robot Planning (8 Humanoids)
    {
      tier: "horizon", tag: "05 Long-Horizon", robots: "8 Humanoids",
      title: "Act I: Live Concert & Stage Trio",
      sub: "Vocalist + 3 MoCap dancers alongside 4 party hosts",
      video: "./assets/gallery/05_christmas_party.mp4", poster: "./assets/gallery/05_ch1_setup.jpg",
      startAt: 0.0,
    },
    {
      tier: "horizon", tag: "05 Long-Horizon", robots: "8 Humanoids",
      title: "Act II: Hearth, Tree & Feast Setup",
      sub: "Step-stool ornament, wreath hang, gifts & banquet tray",
      video: "./assets/gallery/05_christmas_party.mp4", poster: "./assets/gallery/05_ch2_feast.jpg",
      startAt: 5.5,
    },
    {
      tier: "horizon", tag: "05 Long-Horizon", robots: "8 Humanoids",
      title: "Act III: 8-Humanoid Grand Finale",
      sub: "Synchronized multi-task house party in one MuJoCo world",
      video: "./assets/gallery/05_christmas_party.mp4", poster: "./assets/gallery/05_ch3_concert.jpg",
      startAt: 10.6,
    },
  ];

  const galSection = document.getElementById("gallery");
  const galRail = document.getElementById("galRail");
  const galTrack = document.getElementById("galTrack");
  const galLegend = document.getElementById("galLegend");
  const galPrevBtn = document.getElementById("galPrevBtn");
  const galNextBtn = document.getElementById("galNextBtn");

  if (galSection && galRail && galTrack) {
    const buildCard = (clip, passIdx, clipIdx) => {
      const card = document.createElement("article");
      card.className = `gal-vcard tier-${clip.tier}`;
      card.dataset.tier = clip.tier;
      card.dataset.pass = String(passIdx);
      card.innerHTML =
        `<div class="gal-vmedia">` +
          `<video muted loop playsinline preload="none" data-poster="${clip.poster}" data-src="${clip.video}"></video>` +
        `</div>` +
        `<div class="gal-vfoot">` +
          `<div class="gal-vtop">` +
            `<span class="gal-vtag"><i></i>${clip.tag}</span>` +
            `<span class="gal-vrobots">${clip.robots}</span>` +
          `</div>` +
          `<div class="gal-vtitle">${clip.title}</div>` +
          `<div class="gal-vsub">${clip.sub}</div>` +
        `</div>`;
      const v = card.querySelector("video");
      if (typeof clip.startAt === "number" && clip.startAt > 0) {
        v.addEventListener("loadedmetadata", () => {
          try { v.currentTime = clip.startAt; } catch (_) {}
        }, { once: true });
      }
      return card;
    };

    // Duplicate track once for seamless infinite horizontal loop
    const primaryCards = GALLERY_CLIPS.map((c, i) => buildCard(c, 0, i));
    const cloneCards = GALLERY_CLIPS.map((c, i) => buildCard(c, 1, i));
    primaryCards.forEach((c) => galTrack.appendChild(c));
    cloneCards.forEach((c) => galTrack.appendChild(c));

    // Only hydrate posters when near #gallery, and ONLY decode & play videos visible in the horizontal rail!
    let sectionInView = false;
    let postersHydrated = false;
    const allVideos = Array.from(galTrack.querySelectorAll("video"));
    const visibleSet = new Set();

    const hydratePosters = () => {
      if (postersHydrated) return;
      postersHydrated = true;
      for (const v of allVideos) {
        if (!v.getAttribute("poster") && v.dataset.poster) {
          v.poster = v.dataset.poster;
        }
      }
    };

    const syncVideoPlayback = () => {
      for (const v of allVideos) {
        if (sectionInView && visibleSet.has(v)) {
          if (!v.getAttribute("src") && v.dataset.src) {
            v.src = v.dataset.src;
          }
          if (v.paused) v.play().catch(() => {});
        } else if (!v.paused) {
          v.pause();
        }
      }
    };

    if ("IntersectionObserver" in window) {
      const hObs = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) visibleSet.add(e.target);
            else visibleSet.delete(e.target);
          }
          syncVideoPlayback();
        },
        { root: galRail, rootMargin: "0px 320px 0px 320px", threshold: 0.01 }
      );
      allVideos.forEach((v) => hObs.observe(v));

      new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) hydratePosters();
        },
        { rootMargin: "250px 0px", threshold: 0.01 }
      ).observe(galSection);

      new IntersectionObserver(
        (entries) => {
          sectionInView = entries.some((e) => e.isIntersecting);
          if (sectionInView) hydratePosters();
          syncVideoPlayback();
        },
        { rootMargin: "150px 0px", threshold: 0.01 }
      ).observe(galSection);
    } else {
      sectionInView = true;
      hydratePosters();
      syncVideoPlayback();
    }

    // Highlight active skill pill matching whichever card is currently at the left edge
    const legendBtns = Array.from(galLegend ? galLegend.querySelectorAll(".gal-pill[data-tier]") : []);
    let lastActiveTier = "agentic";
    const syncActiveLegend = () => {
      const half = galTrack.scrollWidth * 0.5;
      if (half <= 0) return;
      const probe = (galRail.scrollLeft % half) + 120;
      let hitTier = "agentic";
      for (const c of primaryCards) {
        if (c.offsetLeft <= probe) hitTier = c.dataset.tier;
        else break;
      }
      if (hitTier !== lastActiveTier) {
        lastActiveTier = hitTier;
        legendBtns.forEach((b) => b.classList.toggle("active", b.dataset.tier === hitTier));
      }
    };

    // Click any skill pill -> smoothly scroll directly to that tier's first live video card
    let autoPauseUntil = 0;
    let isHovering = false;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartLeft = 0;

    legendBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const tier = btn.dataset.tier;
        const target = primaryCards.find((c) => c.dataset.tier === tier);
        if (!target) return;
        autoPauseUntil = performance.now() + 1400;
        lastActiveTier = tier;
        legendBtns.forEach((b) => b.classList.toggle("active", b.dataset.tier === tier));
        galRail.scrollTo({ left: Math.max(0, target.offsetLeft - 32), behavior: "smooth" });
      });
    });

    const nudge = (dir) => {
      const cardW = (primaryCards[0]?.offsetWidth || 440) + 16;
      autoPauseUntil = performance.now() + 1200;
      const half = galTrack.scrollWidth * 0.5;
      if (dir < 0 && galRail.scrollLeft < cardW) {
        galRail.scrollLeft += half;
      }
      galRail.scrollBy({ left: dir * cardW, behavior: "smooth" });
    };
    galPrevBtn?.addEventListener("click", () => nudge(-1));
    galNextBtn?.addEventListener("click", () => nudge(1));

    // Pause gentle auto-glide on hover, wheel/trackpad, or drag
    galRail.addEventListener("mouseenter", () => { isHovering = true; });
    galRail.addEventListener("mouseleave", () => { isHovering = false; isDragging = false; });
    galRail.addEventListener("wheel", () => { autoPauseUntil = performance.now() + 1800; }, { passive: true });
    galRail.addEventListener("touchstart", () => { autoPauseUntil = performance.now() + 2200; }, { passive: true });
    galRail.addEventListener("pointerdown", (e) => {
      isDragging = true;
      dragStartX = e.clientX;
      dragStartLeft = galRail.scrollLeft;
      autoPauseUntil = performance.now() + 1800;
    });
    window.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      galRail.scrollLeft = dragStartLeft - (e.clientX - dragStartX);
    });
    window.addEventListener("pointerup", () => { isDragging = false; });

    // Gentle continuous cinema glide (~36 px/s) with seamless infinite wrap
    let lastTs = performance.now();
    let carry = 0;
    let lastLegendTs = 0;
    const step = (now) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const half = galTrack.scrollWidth * 0.5;
      if (sectionInView && half > 0 && !isHovering && !isDragging && now > autoPauseUntil) {
        carry += dt * 36;
        if (carry >= 1) {
          const px = Math.floor(carry);
          carry -= px;
          galRail.scrollLeft += px;
        }
      }
      if (half > 0) {
        if (galRail.scrollLeft >= half) galRail.scrollLeft -= half;
        else if (galRail.scrollLeft < 0) galRail.scrollLeft += half;
      }
      if (now - lastLegendTs > 120) {
        lastLegendTs = now;
        syncActiveLegend();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // 3. Copy BibTeX
  const copyBtn = document.getElementById("copyBibBtn");
  const bibPre = document.getElementById("bibtexPre");
  copyBtn.addEventListener("click", async () => {
    const text = bibPre.textContent.trim();
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    copyBtn.textContent = "Copied";
    copyBtn.classList.add("copied");
    setTimeout(() => {
      copyBtn.textContent = "Copy";
      copyBtn.classList.remove("copied");
    }, 1600);
  });

  // 4. Minimal click-to-zoom lightbox for figures
  const lb = document.getElementById("lightbox");
  const lbImg = document.getElementById("lightboxImg");
  document.querySelectorAll("img[data-zoom]").forEach((img) => {
    img.addEventListener("click", () => {
      lbImg.src = img.src;
      lbImg.alt = img.alt;
      lb.classList.remove("hidden");
    });
  });
  lb.addEventListener("click", () => lb.classList.add("hidden"));
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") lb.classList.add("hidden");
  });
})();
