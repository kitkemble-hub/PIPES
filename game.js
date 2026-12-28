/* Pipe Works — rendering, input, and run flow. No audio, no video. */
(function () {
  "use strict";

  const Engine = window.PipeEngine;
  const STORAGE_KEY = "pipeworks.v1";

  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");

  const els = {
    start: document.getElementById("screen-start"),
    help: document.getElementById("screen-help"),
    play: document.getElementById("screen-play"),
    bestScore: document.getElementById("start-best-score"),
    bestLevel: document.getElementById("start-best-level"),
    hudLevel: document.getElementById("hud-level"),
    hudScore: document.getElementById("hud-score"),
    hudTime: document.getElementById("hud-time"),
    timerFill: document.getElementById("timer-fill"),
    timerWrap: document.getElementById("timer-wrap"),
    banner: document.getElementById("level-banner"),
    pause: document.getElementById("overlay-pause"),
    win: document.getElementById("overlay-win"),
    fail: document.getElementById("overlay-fail"),
    winPoints: document.getElementById("win-points"),
    winTime: document.getElementById("win-time"),
    failScore: document.getElementById("fail-score"),
    failLevel: document.getElementById("fail-level"),
    failCopy: document.getElementById("fail-copy"),
  };

  const state = {
    screen: "start",
    mode: "idle",
    levelNumber: 1,
    score: 0,
    rotations: 0,
    remaining: 50,
    timeLimit: 50,
    level: null,
    flow: null,
    visuals: [],
    particles: [],
    flash: 0,
    failFlash: 0,
    lastTs: 0,
    bannerUntil: 0,
    winReadyAt: 0,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    save: loadSave(),
  };

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { bestScore: 0, bestLevel: 0 };
      const parsed = JSON.parse(raw);
      return {
        bestScore: Math.max(0, parsed.bestScore | 0),
        bestLevel: Math.max(0, parsed.bestLevel | 0),
      };
    } catch (err) {
      return { bestScore: 0, bestLevel: 0 };
    }
  }

  function persistSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.save));
    } catch (err) {
      /* Private mode can block storage; play still works. */
    }
  }

  function showScreen(name) {
    state.screen = name;
    els.start.classList.toggle("active", name === "start");
    els.help.classList.toggle("active", name === "help");
    els.play.classList.toggle("active", name === "play");
  }

  function showOverlay(which) {
    els.pause.classList.toggle("active", which === "pause");
    els.win.classList.toggle("active", which === "win");
    els.fail.classList.toggle("active", which === "fail");
    els.play.classList.toggle("overlay-open", Boolean(which));
  }

  function refreshStartStats() {
    els.bestScore.textContent = String(state.save.bestScore);
    els.bestLevel.textContent = String(state.save.bestLevel);
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + String(r).padStart(2, "0");
  }

  function updateHud() {
    els.hudLevel.textContent = String(state.levelNumber);
    els.hudScore.textContent = String(state.score);
    els.hudTime.textContent = formatTime(state.remaining);
    const ratio = state.timeLimit ? Math.max(0, state.remaining / state.timeLimit) : 0;
    els.timerFill.style.transform = "scaleX(" + ratio + ")";
    els.timerWrap.classList.toggle("urgent", state.mode === "play" && state.remaining <= 8);
  }

  function resizeCanvas() {
    const wrap = canvas.parentElement;
    const size = Math.max(240, Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight)));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function makeVisuals(level) {
    const visuals = [];
    for (let y = 0; y < level.size; y++) {
      const row = [];
      for (let x = 0; x < level.size; x++) {
        row.push({
          angle: level.cells[y][x].rotation * Math.PI / 2,
          target: level.cells[y][x].rotation * Math.PI / 2,
          fill: 0,
          pop: 0,
        });
      }
      visuals.push(row);
    }
    return visuals;
  }

  function refreshFlow() {
    state.flow = Engine.computeFlow(state.level);
    state.flowAt = performance.now();
  }

  function startRun() {
    state.score = 0;
    state.levelNumber = 1;
    beginLevel(1);
  }

  function beginLevel(number) {
    state.levelNumber = number;
    state.level = Engine.generateLevel(number, (Date.now() ^ (number * 9973)) >>> 0);
    state.rotations = 0;
    state.timeLimit = state.level.timeLimit;
    state.remaining = state.level.timeLimit;
    state.visuals = makeVisuals(state.level);
    state.particles = [];
    state.flash = 0;
    state.failFlash = 0;
    state.mode = "play";
    state.bannerUntil = performance.now() + 1100;
    els.banner.textContent = "Level " + number;
    els.banner.classList.add("show");
    refreshFlow();
    showScreen("play");
    showOverlay(null);
    updateHud();
    resizeCanvas();
  }

  function cellFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const size = state.level.size;
    const board = rect.width;
    const pad = board * 0.045;
    const inner = board - pad * 2;
    const cell = inner / size;
    const cx = Math.floor((x - pad) / cell);
    const cy = Math.floor((y - pad) / cell);
    if (cx < 0 || cy < 0 || cx >= size || cy >= size) return null;
    return { x: cx, y: cy };
  }

  function rotateCell(x, y) {
    if (state.mode !== "play") return;
    const cell = state.level.cells[y][x];
    if (cell.locked) {
      state.visuals[y][x].pop = 1;
      return;
    }
    cell.rotation = (cell.rotation + 1) % 4;
    state.visuals[y][x].target += Math.PI / 2;
    state.visuals[y][x].pop = 1;
    state.rotations += 1;
    refreshFlow();
    if (state.flow.reachedDrain) {
      completeLevel();
    }
  }

  function completeLevel() {
    state.mode = "won";
    const award = Engine.scoreClear(state.levelNumber, state.remaining, state.rotations);
    state.score += award.total;
    if (state.score > state.save.bestScore) state.save.bestScore = state.score;
    if (state.levelNumber > state.save.bestLevel) state.save.bestLevel = state.levelNumber;
    persistSave();
    els.winPoints.textContent = "+" + award.total;
    els.winTime.textContent = Math.max(0, Math.ceil(state.remaining)) + "s";
    updateHud();
    spawnBurst(true);
    state.flash = 1;
    state.winReadyAt = performance.now() + (state.reducedMotion ? 250 : 900);
  }

  function failLevel() {
    state.mode = "lost";
    state.failFlash = 1;
    if (state.score > state.save.bestScore) state.save.bestScore = state.score;
    persistSave();
    els.failScore.textContent = String(state.score);
    els.failLevel.textContent = String(state.levelNumber);
    els.failCopy.textContent = "Level " + state.levelNumber + " ran dry. Best score is " + state.save.bestScore + ".";
    spawnBurst(false);
    window.setTimeout(function () {
      if (state.mode === "lost") showOverlay("fail");
    }, state.reducedMotion ? 120 : 700);
    updateHud();
  }

  function spawnBurst(win) {
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const colors = win ? ["#FFD84A", "#4169E1", "#E31C3D", "#FFFFFF"] : ["#E31C3D", "#4169E1", "#7a849c"];
    const count = state.reducedMotion ? 10 : 46;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const spd = 40 + Math.random() * 180;
      state.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        life: 1,
        color: colors[i % colors.length],
        size: 2 + Math.random() * 3.5,
      });
    }
  }

  function layoutMetrics() {
    const css = canvas.clientWidth;
    const size = state.level.size;
    const pad = css * 0.045;
    const inner = css - pad * 2;
    const cell = inner / size;
    return { css: css, size: size, pad: pad, cell: cell };
  }

  function drawBackground(css) {
    const g = ctx.createLinearGradient(0, 0, css, css);
    g.addColorStop(0, "#151a2b");
    g.addColorStop(1, "#0c101b");
    roundRect(ctx, 0, 0, css, css, 24);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  function drawPipeShape(mask, radius, thick) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = thick;
    ctx.beginPath();
    const arms = [
      { bit: Engine.N, x: 0, y: -radius },
      { bit: Engine.E, x: radius, y: 0 },
      { bit: Engine.S, x: 0, y: radius },
      { bit: Engine.W, x: -radius, y: 0 },
    ];
    let drawn = false;
    for (let i = 0; i < arms.length; i++) {
      if ((mask & arms[i].bit) === 0) continue;
      ctx.moveTo(0, 0);
      ctx.lineTo(arms[i].x, arms[i].y);
      drawn = true;
    }
    if (!drawn) {
      ctx.moveTo(0, 0);
      ctx.lineTo(0.01, 0);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, thick * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCell(x, y, metrics, now) {
    const cell = state.level.cells[y][x];
    const vis = state.visuals[y][x];
    const { pad, cell: cs } = metrics;
    const px = pad + x * cs;
    const py = pad + y * cs;
    const cx = px + cs / 2;
    const cy = py + cs / 2;
    const filled = state.flow && state.flow.filled[y][x];
    const fillAmt = vis.fill;

    ctx.save();
    roundRect(ctx, px + 3, py + 3, cs - 6, cs - 6, Math.max(8, cs * 0.16));
    ctx.fillStyle = filled ? "rgba(65,105,225,0.16)" : "rgba(255,255,255,0.035)";
    ctx.fill();
    ctx.strokeStyle = filled ? "rgba(255,216,74,0.28)" : "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.translate(cx, cy);
    const pop = 1 + vis.pop * 0.06;
    ctx.scale(pop, pop);
    ctx.rotate(vis.angle);

    const radius = cs * 0.52;
    const thick = Math.max(11, cs * 0.3);

    ctx.save();
    ctx.shadowColor = filled ? "rgba(255,216,74,0.55)" : "rgba(65,105,225,0.45)";
    ctx.shadowBlur = filled ? 16 : 10;
    ctx.strokeStyle = "#1a2f86";
    ctx.fillStyle = "#1a2f86";
    drawPipeShape(cell.solution, radius, thick + 5);
    ctx.restore();

    const body = ctx.createLinearGradient(-radius, -radius, radius, radius);
    body.addColorStop(0, "#7d9bff");
    body.addColorStop(0.45, "#4169E1");
    body.addColorStop(1, "#2443b0");
    ctx.strokeStyle = body;
    ctx.fillStyle = "#4d74ea";
    drawPipeShape(cell.solution, radius, thick);

    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    drawPipeShape(cell.solution, radius, Math.max(3, thick * 0.22));

    if (fillAmt > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, fillAmt);
      const liquid = ctx.createLinearGradient(-radius, 0, radius, 0);
      liquid.addColorStop(0, "#E31C3D");
      liquid.addColorStop(0.45, "#FFD84A");
      liquid.addColorStop(1, "#fff3b0");
      ctx.strokeStyle = liquid;
      ctx.fillStyle = "#FFD84A";
      ctx.shadowColor = "rgba(255,216,74,0.8)";
      ctx.shadowBlur = 12;
      drawPipeShape(cell.solution, radius * Math.min(1, 0.18 + fillAmt * 0.82), Math.max(5, thick * 0.42));

      ctx.shadowBlur = 0;
      ctx.setLineDash([cs * 0.16, cs * 0.22]);
      ctx.lineDashOffset = -((now / 18) % (cs * 0.38));
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      drawPipeShape(cell.solution, radius * Math.min(1, fillAmt), Math.max(2, thick * 0.12));
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.restore();

    if (cell.kind === "source") {
      drawPort(cx - cs * 0.4, cy, "#E31C3D", "#ff8a9a", filled, now);
    }
    if (cell.kind === "drain") {
      drawPort(cx + cs * 0.4, cy, "#FFD84A", "#fff3b0", state.flow && state.flow.reachedDrain, now);
    }
    if (cell.locked && cell.kind === "pipe") {
      ctx.save();
      ctx.translate(cx + cs * 0.28, cy - cs * 0.28);
      ctx.fillStyle = "#FFD84A";
      ctx.shadowColor = "rgba(255,216,74,0.8)";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4.2, cs * 0.085), 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#9B1028";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPort(x, y, color, highlight, live, now) {
    const pulse = live ? 1 + Math.sin(now / 180) * 0.08 : 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pulse, pulse);
    ctx.shadowColor = color;
    ctx.shadowBlur = live ? 20 : 12;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = highlight;
    ctx.beginPath();
    ctx.arc(-2.5, -2.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt * 0.9;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function tick(ts) {
    const dt = Math.min(0.033, (ts - (state.lastTs || ts)) / 1000);
    state.lastTs = ts;

    if (state.screen === "play" && state.level) {
      if (state.mode === "play") {
        state.remaining -= dt;
        if (state.remaining <= 0) {
          state.remaining = 0;
          failLevel();
        }
        updateHud();
      }

      if (performance.now() > state.bannerUntil) {
        els.banner.classList.remove("show");
      }

      const metrics = layoutMetrics();
      ctx.clearRect(0, 0, metrics.css, metrics.css);
      drawBackground(metrics.css);

      for (let y = 0; y < state.level.size; y++) {
        for (let x = 0; x < state.level.size; x++) {
          const vis = state.visuals[y][x];
          const diff = vis.target - vis.angle;
          vis.angle += diff * Math.min(1, dt * 14);
          vis.pop = Math.max(0, vis.pop - dt * 4);
          const filled = state.flow && state.flow.filled[y][x];
          const depth = state.flow ? Math.max(0, state.flow.depth[y][x]) : 0;
          const waited = (performance.now() - state.flowAt) / 1000;
          const ready = !filled || waited >= depth * 0.045;
          const targetFill = filled && ready ? 1 : 0;
          vis.fill += (targetFill - vis.fill) * Math.min(1, dt * (filled ? 8 : 5));
          drawCell(x, y, metrics, ts);
        }
      }

      drawParticles(dt);

      if (state.flash > 0) {
        ctx.fillStyle = "rgba(255,216,74," + state.flash * 0.18 + ")";
        roundRect(ctx, 0, 0, metrics.css, metrics.css, 24);
        ctx.fill();
        state.flash = Math.max(0, state.flash - dt * 1.4);
      }
      if (state.failFlash > 0) {
        ctx.fillStyle = "rgba(227,28,61," + state.failFlash * 0.22 + ")";
        roundRect(ctx, 0, 0, metrics.css, metrics.css, 24);
        ctx.fill();
        state.failFlash = Math.max(0, state.failFlash - dt * 1.1);
      }

      if (state.mode === "won" && performance.now() >= state.winReadyAt) {
        showOverlay("win");
        state.winReadyAt = Infinity;
      }
    }

    requestAnimationFrame(tick);
  }

  function onBoardPointer(ev) {
    if (state.screen !== "play" || !state.level) return;
    ev.preventDefault();
    const cell = cellFromEvent(ev);
    if (cell) rotateCell(cell.x, cell.y);
  }

  document.getElementById("btn-play").addEventListener("click", startRun);
  document.getElementById("btn-help").addEventListener("click", function () {
    showScreen("help");
  });
  document.getElementById("btn-help-back").addEventListener("click", function () {
    showScreen("start");
    refreshStartStats();
  });
  document.getElementById("btn-pause").addEventListener("click", function () {
    if (state.mode !== "play") return;
    state.mode = "paused";
    showOverlay("pause");
  });
  document.getElementById("btn-resume").addEventListener("click", function () {
    if (state.mode !== "paused") return;
    state.mode = "play";
    showOverlay(null);
  });
  document.getElementById("btn-restart").addEventListener("click", startRun);
  document.getElementById("btn-pause-restart").addEventListener("click", startRun);
  document.getElementById("btn-quit").addEventListener("click", function () {
    state.mode = "idle";
    showOverlay(null);
    showScreen("start");
    refreshStartStats();
  });
  document.getElementById("btn-next").addEventListener("click", function () {
    beginLevel(state.levelNumber + 1);
  });
  document.getElementById("btn-again").addEventListener("click", startRun);
  document.getElementById("btn-fail-menu").addEventListener("click", function () {
    state.mode = "idle";
    showOverlay(null);
    showScreen("start");
    refreshStartStats();
  });

  canvas.addEventListener("pointerdown", onBoardPointer);
  window.addEventListener("resize", function () {
    if (state.screen === "play") resizeCanvas();
  });
  window.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && state.mode === "play") {
      state.mode = "paused";
      showOverlay("pause");
    } else if (ev.key === "Escape" && state.mode === "paused") {
      state.mode = "play";
      showOverlay(null);
    }
  });

  refreshStartStats();
  requestAnimationFrame(tick);
})();
