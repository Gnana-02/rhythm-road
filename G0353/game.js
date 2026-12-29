(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("startBtn");
  const nextBtn = document.getElementById("nextBtn");
  const retryBtn = document.getElementById("retryBtn");
  const muteBtn = document.getElementById("muteBtn");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayText = document.getElementById("overlayText");

  const progressEl = document.getElementById("progressValue");
  const scoreEl = document.getElementById("scoreValue");
  const timeEl = document.getElementById("timeValue");

  const LANE_COUNT = 4;
  const LANE_WIDTH = canvas.width / LANE_COUNT;
  const HIT_Y = canvas.height - 96;
  const BPM = 120;
  const BEAT_SEC = 60 / BPM;
  const NOTE_SPEED = 290; // px per second
  const LANE_COLORS = ["#38bdf8", "#a855f7", "#22c55e", "#f59e0b"];
  const SCALE_FREQS = [261.63, 329.63, 392.0, 523.25]; // C4, E4, G4, C5
  const LEVELS = {
    1: {
      bpm: 120,
      noteSpeed: 290,
      maxMisses: 3,
      minHitsToClear: 5,
      showHint: true,
      precisionWindowPx: 26,
      enforceDynamicHazards: false,
      hazardBlockRadius: 0,
      cues: [[2], [1], [0], [2], [3], [2], [1], [0]],
      obstacles: () => [
        { lane: 1, x: 1 * LANE_WIDTH + LANE_WIDTH / 2, y: 260, vx: 0, active: true },
        { lane: 2, x: 2 * LANE_WIDTH + LANE_WIDTH / 2, y: 120, vx: 0, active: false },
        { lane: 0, x: 0 * LANE_WIDTH + LANE_WIDTH / 2, y: 60, vx: 0, active: false }
      ]
    },
    2: {
      bpm: 136,
      noteSpeed: 340,
      maxMisses: 4,
      minHitsToClear: 14,
      showHint: false,
      precisionWindowPx: 16,
      enforceDynamicHazards: true,
      hazardBlockRadius: 52,
      cues: [[0, 2], [1, 3], [0, 3], [1, 2], [0, 2], [2, 3], [1, 3], [0, 1]],
      obstacles: () => [
        { lane: 1, x: 1 * LANE_WIDTH + LANE_WIDTH / 2, y: 210, vx: 130, active: true },
        { lane: 2, x: 2 * LANE_WIDTH + LANE_WIDTH / 2, y: 310, vx: -150, active: true }
      ]
    }
  };

  function createLevelCues(levelNum) {
    const cfg = LEVELS[levelNum];
    const beatSec = 60 / cfg.bpm;
    return cfg.cues.map((lanes, index) => ({
      id: index,
      time: (index + 1) * beatSec,
      lanes,
      spawned: false
    }));
  }

  function getTotalTargets(levelNum) {
    return LEVELS[levelNum].cues.reduce((sum, lanes) => sum + lanes.length, 0);
  }

  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let audioCtx = null;
  let rafId = null;
  let lastTime = 0;

  function createInitialLanePads() {
    return Array.from({ length: LANE_COUNT }, (_, lane) => {
      const x = lane * LANE_WIDTH + LANE_WIDTH / 2;
      const y = HIT_Y;
      const initialState = lane === 1 ? "selected" : "idle";
      return {
        id: `pad-${lane}`,
        lane,
        position: { x, y },
        shape: { type: "roundRect", width: 88, height: 44, radius: 10 },
        state: initialState,
        resetValue: { lane, x, y, state: initialState }
      };
    });
  }

  const heldKeys = new Set();

  const state = {
    level: 1,
    running: false,
    paused: false,
    muted: false,
    completed: false,
    elapsedTime: 0,
    playerLane: 1,
    targetLane: 1,
    playerX: 1 * LANE_WIDTH + LANE_WIDTH / 2,
    score: 0,
    combo: 0,
    hits: 0,
    misses: 0,
    totalNotes: 0,
    beatTimer: 0,
    beatIndex: 0,
    notes: [],
    cueQueue: createLevelCues(1),
    lanePads: createInitialLanePads(),
    obstacles: LEVELS[1].obstacles(),
    firstHintCleared: false,
    feedbackText: "",
    feedbackColor: "#38bdf8",
    feedbackTimer: 0,
    successOutlineTimer: 0,
    invalidCueTimer: 0,
    pulse: 0
  };

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playTone(freq, duration = 0.12, type = "triangle", gainValue = 0.14) {
    if (!audioCtx || state.muted) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playCompletionCue(won) {
    if (!audioCtx || state.muted) return;
    if (won) {
      playTone(523.25, 0.12, "triangle", 0.14);
      setTimeout(() => playTone(659.25, 0.12, "triangle", 0.14), 90);
      setTimeout(() => playTone(783.99, 0.2, "triangle", 0.16), 180);
    } else {
      playTone(220, 0.14, "sawtooth", 0.1);
      setTimeout(() => playTone(165, 0.22, "sawtooth", 0.1), 120);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    muteBtn.textContent = state.muted ? "UNMUTE" : "MUTE";
  }

  function resetGame() {
    state.running = true;
    state.paused = false;
    state.completed = false;
    state.elapsedTime = 0;
    state.playerLane = 1;
    state.targetLane = 1;
    state.playerX = state.playerLane * LANE_WIDTH + LANE_WIDTH / 2;
    state.score = 0;
    state.combo = 0;
    state.hits = 0;
    state.misses = 0;
    state.totalNotes = 0;
    state.beatTimer = 0;
    state.beatIndex = 0;
    state.notes = [];
    state.cueQueue = createLevelCues(state.level);
    state.lanePads = createInitialLanePads();
    state.obstacles = LEVELS[state.level].obstacles();
    state.firstHintCleared = !LEVELS[state.level].showHint;
    state.feedbackText = state.level === 2 ? "LEVEL 2!" : "GO!";
    state.feedbackColor = "#38bdf8";
    state.feedbackTimer = 0.6;
    state.successOutlineTimer = 0;
    state.invalidCueTimer = 0;
    state.pulse = 1;
    heldKeys.clear();
    nextBtn.classList.add("hidden");
    updateHud();
  }

  function updateHud() {
    if (state.completed) return;
    const totalTargets = getTotalTargets(state.level);
    progressEl.textContent = `${state.hits}/${totalTargets}`;
    scoreEl.textContent = String(state.score);
    timeEl.textContent = `${state.elapsedTime.toFixed(1)}s`;
  }

  function playBeatCue(lane) {
    // Low kick on every beat + pitched cue for the upcoming lane
    playTone(95, 0.09, "sine", 0.18);
    playTone(SCALE_FREQS[lane], 0.16, "triangle", 0.1);
  }

  function endLevel(won, reason) {
    if (state.completed) return;
    updateHud();
    state.completed = true;
    state.running = false;
    playCompletionCue(won);
    overlayTitle.textContent = won ? `LEVEL ${state.level} COMPLETE!` : `LEVEL ${state.level} FAILED`;
    overlayText.textContent = reason;
    startBtn.textContent = won ? "PLAY AGAIN" : "RETRY";
    if (won && state.level === 1) {
      nextBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.add("hidden");
    }
    overlay.classList.remove("hidden");
  }

  function spawnNote(lanes, cueId) {
    for (const lane of lanes) {
      state.notes.push({
        cueId,
        lane,
        y: -24,
        hit: false,
        missed: false
      });
    }
    state.pulse = 1;
    playBeatCue(lanes[0]);
  }

  function selectLane(lane) {
    const clamped = Math.max(0, Math.min(LANE_COUNT - 1, lane));
    if (clamped === state.playerLane && lane !== state.playerLane) {
      state.invalidCueTimer = 0.25;
      playTone(130, 0.08, "sawtooth", 0.08);
      return;
    }
    if (clamped !== state.playerLane) {
      state.playerLane = clamped;
      state.targetLane = clamped;
      for (const pad of state.lanePads) {
        if (pad.state !== "completed") {
          pad.state = pad.lane === clamped ? "selected" : "idle";
        }
      }
      playTone(180 + clamped * 40, 0.05, "sine", 0.06);
    }
  }

  function moveLane(delta) {
    if (!state.running) return;
    selectLane(state.playerLane + delta);
  }

  function boundsOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }

  function update(dt) {
    // Smoothly glide player X toward target lane center (snap if reduced motion)
    const targetX = state.targetLane * LANE_WIDTH + LANE_WIDTH / 2;
    if (prefersReducedMotion) {
      state.playerX = targetX;
      state.pulse = 0;
    } else {
      state.playerX += (targetX - state.playerX) * Math.min(1, dt * 18);
      state.pulse = Math.max(0, state.pulse - dt * 3.5);
    }

    if (state.feedbackTimer > 0) {
      state.feedbackTimer = Math.max(0, state.feedbackTimer - dt);
    }
    if (state.successOutlineTimer > 0) {
      state.successOutlineTimer = Math.max(0, state.successOutlineTimer - dt);
    }
    if (state.invalidCueTimer > 0) {
      state.invalidCueTimer = Math.max(0, state.invalidCueTimer - dt);
    }

    if (!state.running || state.paused || state.completed) return;

    state.elapsedTime += dt;
    updateHud();

    // Queue timed changes once: spawn each cue when elapsedTime reaches its time
    for (const cue of state.cueQueue) {
      if (!cue.spawned && state.elapsedTime >= cue.time) {
        cue.spawned = true;
        spawnNote(cue.lanes, cue.id);
      }
    }

    // Update dynamic hazards in Level 2
    for (const obs of state.obstacles) {
      if (obs.active && obs.vx !== 0) {
        obs.x += obs.vx * dt;
        if (obs.x < 56) {
          obs.x = 56;
          obs.vx *= -1;
        } else if (obs.x > canvas.width - 56) {
          obs.x = canvas.width - 56;
          obs.vx *= -1;
        }
      }
    }

    const playerBounds = {
      left: state.playerX - 24,
      right: state.playerX + 24,
      top: HIT_Y - 22,
      bottom: HIT_Y + 18
    };

    const levelCfg = LEVELS[state.level];
    const noteSpeed = levelCfg.noteSpeed;
    const halfWindow = levelCfg.precisionWindowPx;
    for (let i = state.notes.length - 1; i >= 0; i -= 1) {
      const note = state.notes[i];
      note.y += noteSpeed * dt;

      const cx = note.lane * LANE_WIDTH + LANE_WIDTH / 2;
      const noteBounds = {
        left: cx - 32,
        right: cx + 32,
        top: note.y - halfWindow,
        bottom: note.y + halfWindow
      };

      const hazardBlockingLane = levelCfg.enforceDynamicHazards && state.obstacles.some(
        (obs) => obs.active && Math.abs((obs.x ?? 0) - state.playerX) < levelCfg.hazardBlockRadius
      );

      // Sprite bounds contact + exact state check (prevents double credit)
      if (!note.hit && !note.missed && !hazardBlockingLane && note.lane === state.playerLane && boundsOverlap(noteBounds, playerBounds)) {
          note.hit = true;
          state.hits += 1;
          state.totalNotes += 1;
          state.combo += 1;
          state.score += 100 + state.combo * 10;
          state.firstHintCleared = true;
          state.successOutlineTimer = 0.28;
          if (state.lanePads[note.lane]) {
            state.lanePads[note.lane].state = "completed";
          }
          state.feedbackText = state.combo >= 5 ? `GREAT x${state.combo}` : "HIT!";
          state.feedbackColor = "#22c55e";
          state.feedbackTimer = 0.45;
          playTone(SCALE_FREQS[note.lane] * 1.5, 0.1, "sine", 0.12);
          updateHud();
      }

      if (!note.hit && !note.missed && note.y > HIT_Y + 34) {
        note.missed = true;
        state.misses += 1;
        state.totalNotes += 1;
        state.combo = 0;
        state.feedbackText = "MISS";
        state.feedbackColor = "#ef4444";
        state.feedbackTimer = 0.45;
        updateHud();

        if (state.misses > levelCfg.maxMisses) {
          endLevel(false, `Too many missed cues (${state.misses} misses; max ${levelCfg.maxMisses}).`);
          return;
        }
      }

      if (note.y > canvas.height + 40 || note.hit) {
        if (note.hit || note.y > canvas.height + 40) {
          state.notes.splice(i, 1);
        }
      }
    }

    const totalTargets = getTotalTargets(state.level);
    if (state.totalNotes >= totalTargets && state.notes.length === 0) {
      const won = state.hits >= levelCfg.minHitsToClear && state.misses <= levelCfg.maxMisses;
      endLevel(
        won,
        won
          ? `Hit ${state.hits}/${totalTargets} targets in ${state.elapsedTime.toFixed(1)}s! Score: ${state.score}`
          : `Near win: ${state.hits}/${totalTargets} hits (need ${levelCfg.minHitsToClear} to clear).`
      );
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Low-contrast background sky/horizon & road lanes
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, "#050811");
    bgGrad.addColorStop(1, "#0b1224");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < LANE_COUNT; i += 1) {
      const x = i * LANE_WIDTH;
      ctx.fillStyle = i % 2 === 0 ? "rgba(15, 23, 42, 0.55)" : "rgba(20, 30, 54, 0.55)";
      ctx.fillRect(x, 0, LANE_WIDTH, canvas.height);

      // Highlight active player lane
      if (i === state.playerLane) {
        ctx.fillStyle = "rgba(56, 189, 248, 0.09)";
        ctx.fillRect(x, 0, LANE_WIDTH, canvas.height);
      }

      // Muted lane dividers
      if (i > 0) {
        ctx.strokeStyle = "rgba(143, 163, 200, 0.16)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
    }

    // Beat-pulsed hit line
    const pulseAlpha = 0.35 + state.pulse * 0.45;
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulseAlpha.toFixed(2)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, HIT_Y);
    ctx.lineTo(canvas.width, HIT_Y);
    ctx.stroke();

    // Interactive lane pads (idle, selected, completed)
    for (const pad of state.lanePads) {
      const { x, y } = pad.position;
      const { width, height, radius } = pad.shape;
      ctx.save();
      if (pad.state === "completed") {
        ctx.fillStyle = "rgba(34, 197, 94, 0.28)";
        ctx.strokeStyle = "#22c55e";
      } else if (pad.state === "selected") {
        ctx.fillStyle = "rgba(56, 189, 248, 0.24)";
        ctx.strokeStyle = "#38bdf8";
      } else {
        ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
        ctx.strokeStyle = "#334155";
      }
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(x - width / 2, y - height / 2, width, height, radius);
      ctx.fill();
      ctx.stroke();

      if (pad.state === "completed") {
        ctx.fillStyle = "#22c55e";
        ctx.font = "bold 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("✓", x + width / 2 - 12, y - height / 2 + 16);
      }
      ctx.restore();
    }

    // 2. Static & dynamic obstacles
    for (const obs of state.obstacles) {
      const ox = obs.x !== undefined ? obs.x : obs.lane * LANE_WIDTH + LANE_WIDTH / 2;
      ctx.save();
      if (!obs.active) {
        ctx.globalAlpha = 0.28;
        ctx.setLineDash([6, 4]);
      }
      ctx.fillStyle = obs.active ? "#ef4444" : "#64748b";
      ctx.beginPath();
      ctx.roundRect(ox - 46, obs.y - 16, 92, 32, 6);
      ctx.fill();
      ctx.strokeStyle = obs.active ? "#fbbf24" : "#94a3b8";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 3. High-contrast musical cue notes + dual-target overlap window
    const cueGroups = new Map();
    for (const note of state.notes) {
      if (!cueGroups.has(note.cueId)) cueGroups.set(note.cueId, []);
      cueGroups.get(note.cueId).push(note);
    }
    for (const group of cueGroups.values()) {
      if (group.length === 2) {
        const x1 = group[0].lane * LANE_WIDTH + LANE_WIDTH / 2;
        const x2 = group[1].lane * LANE_WIDTH + LANE_WIDTH / 2;
        ctx.save();
        ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(x1, group[0].y);
        ctx.lineTo(x2, group[1].y);
        ctx.stroke();
        ctx.restore();
      }
    }

    for (const note of state.notes) {
      const cx = note.lane * LANE_WIDTH + LANE_WIDTH / 2;
      const color = LANE_COLORS[note.lane];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(cx - 32, note.y - 14, 64, 28, 8);
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 4. High-contrast player marker with success outline & invalid-action cue
    const shakeX = !prefersReducedMotion && state.invalidCueTimer > 0
      ? Math.sin(state.invalidCueTimer * 60) * 5
      : 0;
    const px = state.playerX + shakeX;
    ctx.fillStyle = "#eef3ff";
    ctx.beginPath();
    ctx.moveTo(px, HIT_Y - 22);
    ctx.lineTo(px + 24, HIT_Y + 18);
    ctx.lineTo(px - 24, HIT_Y + 18);
    ctx.closePath();
    ctx.fill();

    if (state.successOutlineTimer > 0) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    } else if (state.invalidCueTimer > 0) {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // 5. Short hint for first interaction (removed after success)
    if (state.running && !state.firstHintCleared) {
      const hintX = 2 * LANE_WIDTH + LANE_WIDTH / 2;
      ctx.save();
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SWITCH LANE (D / →)", hintX, HIT_Y - 46);
      ctx.restore();
    }

    // Feedback text
    if (state.feedbackTimer > 0 && state.feedbackText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.feedbackTimer * 2);
      ctx.fillStyle = state.feedbackColor;
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(state.feedbackText, canvas.width / 2, HIT_Y - 76);
      ctx.restore();
    }
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    draw();

    rafId = window.requestAnimationFrame(loop);
  }

  function getCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height
    };
  }

  function startGame() {
    ensureAudio();
    resetGame();
    overlay.classList.add("hidden");
  }

  startBtn.addEventListener("click", () => {
    if (state.completed && startBtn.textContent === "PLAY AGAIN") {
      state.level = 1;
    }
    startGame();
  });
  nextBtn.addEventListener("click", () => {
    state.level = 2;
    startGame();
  });
  retryBtn.addEventListener("click", () => {
    ensureAudio();
    resetGame();
    overlay.classList.add("hidden");
  });
  muteBtn.addEventListener("click", toggleMute);

  canvas.addEventListener("pointerdown", (event) => {
    if (!state.running || state.paused) return;
    const pt = getCanvasPoint(event.clientX, event.clientY);
    const lane = Math.max(0, Math.min(LANE_COUNT - 1, Math.floor(pt.x / LANE_WIDTH)));
    selectLane(lane);
  });

  window.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    heldKeys.add(key);

    if (key === "p" && state.running) {
      state.paused = !state.paused;
      return;
    }
    if (key === "m") {
      toggleMute();
      return;
    }
    if (key === "r" && (state.running || state.completed)) {
      ensureAudio();
      resetGame();
      overlay.classList.add("hidden");
      return;
    }
    if (!state.running || state.paused) return;

    if (key === "arrowleft" || key === "a") {
      moveLane(-1);
    } else if (key === "arrowright" || key === "d") {
      moveLane(1);
    } else if (key >= "1" && key <= "4") {
      selectLane(Number(key) - 1);
    }
  });

  window.addEventListener("keyup", (event) => {
    heldKeys.delete(event.key.toLowerCase());
  });

  window.addEventListener("blur", () => {
    heldKeys.clear();
  });

  // Start the single requestAnimationFrame loop
  rafId = window.requestAnimationFrame(loop);
})();
