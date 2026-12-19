// Patchwork Ace — game state, flight model, contract flow, HUD and board.
// 24 farms · 96 spray gates · 12 crop contracts · 6 weathers.
// Core loop: pick a contract → thread its 8 gates → spray the field to its
// coverage target (tank, fuel, wind and daylight all push back) → land on
// the strip for a grade, payout coins and the next unlock.

import { CROPS, FARMS, CONTRACTS, WEATHERS, RADIO, RUNWAY, REFILL, WORLD, farmCentre } from "./data.js";
import { buildWorld, contractGates } from "./world.js";
import { Renderer, drawInstruments } from "./render.js";
import { AceAudio } from "./audio.js";

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = parseInt(params.get("seed") || "20261219", 10) || 1;
const shot = params.get("shot");
const world = buildWorld(seed);
const renderer = new Renderer($("scene"));
const audio = new AceAudio();
renderer.resize();
addEventListener("resize", () => renderer.resize());

// ---------- persistent progress ----------
let progress = { unlocked: 1, best: {}, coins: 0 };
try { progress = { ...progress, ...JSON.parse(localStorage.getItem("patchwork-ace") || "{}") }; }
catch { /* private mode: play session-only */ }
const saveProgress = () => { try { localStorage.setItem("patchwork-ace", JSON.stringify(progress)); } catch {} };

// ---------- state ----------
const state = {
  mode: "board",            // board | flying | paused | help | results | crash
  free: false,
  contractIdx: 0,
  selected: 0,
  plane: { x: 0, y: 95, z: -980, heading: 0.35, bank: 0, pitch: 0, speed: 46, throttle: 0.62, spraying: false, vy: 0 },
  gates: [], gateIdx: 0, targetFarm: -1, coverage: 0,
  coverCells: new Array(48).fill(0), onTarget: false,
  fuel: 100, tank: 100, timeLeft: 240, elapsed: 0, crashes: 0,
  weather: WEATHERS[0], particles: [], floaters: [],
  radioUntil: 0, coverFloaterAt: 0, warnedTank: false, warnedFuel: false,
  shotFreeze: !!shot,
};
const contract = () => CONTRACTS[state.contractIdx];
const farmOf = c => FARMS[c.farm];
const keys = new Set();
let mouseSteer = null;
let bannerTimer = 0;

function radio(text) {
  $("radio-text").textContent = text;
  state.radioUntil = performance.now() + 5200;
}
function banner(text, ms = 1900) {
  const b = $("banner");
  b.textContent = text; b.classList.remove("hidden");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.add("hidden"), ms);
}
function floater(text, color = "#ffd84e") {
  state.floaters.push({ text, color, life: 1.6,
    x: (Math.random() - 0.5) * 190, y: (Math.random() - 0.5) * 40 });
}

// ---------- board ----------
function renderBoard() {
  $("season-day").textContent = CONTRACTS[state.selected].day;
  const grid = $("contract-grid");
  grid.innerHTML = "";
  CONTRACTS.forEach((c, i) => {
    const farm = farmOf(c), crop = CROPS[farm.crop], wx = WEATHERS[c.weather];
    const locked = i >= progress.unlocked;
    const btn = document.createElement("button");
    btn.className = "contract" + (i === state.selected ? " sel" : "") + (locked ? " locked" : "");
    btn.innerHTML =
      `<div class="no">CONTRACT ${i + 1} · DAY ${c.day}${locked ? " 🔒" : ""}</div>` +
      `<div class="farm"><span class="swatch" style="background:${crop.color}"></span>${farm.name}</div>` +
      `<div class="meta">${crop.name} · ${farm.acres} ac<br>${wx.icon} ${wx.name}<br>` +
      `8 gates · ${c.target}% · par ${Math.floor(c.par / 60)}:${String(c.par % 60).padStart(2, "0")}</div>` +
      `<div class="pay">◉ ${c.payout} coins</div>` +
      (progress.best[i] ? `<div class="best">${progress.best[i]}</div>` : "");
    btn.onclick = () => { audio.ensure(); state.selected = i; renderBoard(); };
    grid.appendChild(btn);
  });

  const c = CONTRACTS[state.selected], farm = farmOf(c), crop = CROPS[farm.crop];
  const wx = WEATHERS[c.weather], locked = state.selected >= progress.unlocked;
  $("contract-card").innerHTML =
    `<div class="kicker">CONTRACT ${state.selected + 1} OF 12 · SEASON DAY ${c.day}</div>` +
    `<h3>${farm.name} ${crop.name}</h3><div class="rows">` +
    `<span>Field</span><b>${farm.acres} acres</b>` +
    `<span>Spray gates</span><b>8 of 96</b>` +
    `<span>Coverage target</span><b>${c.target}%</b>` +
    `<span>Par time</span><b>${Math.floor(c.par / 60)}:${String(c.par % 60).padStart(2, "0")}</b>` +
    `<span>Weather</span><b>${wx.icon} ${wx.name}</b>` +
    `<span>Wind</span><b>${Math.round(wx.wind * 1.94)} kt W</b>` +
    `<span>Payout</span><b>◉ ${c.payout} + bonus</b>` +
    `<span>Best grade</span><b>${progress.best[state.selected] || "—"}</b></div>` +
    `<div class="note">${wx.note}</div>`;
  $("weather-strip").innerHTML = WEATHERS.map((w, i) =>
    `<div class="wx${i === c.weather ? " on" : ""}"><b>${w.icon}</b>${w.name}</div>`).join("");
  $("fly-btn").textContent = locked ? "🔒 FINISH THE PREVIOUS CONTRACT" : "▶  FLY THIS CONTRACT";
  $("fly-btn").disabled = locked;
  $("fly-btn").style.opacity = locked ? 0.55 : 1;

  const list = $("farm-list");
  list.innerHTML = "";
  FARMS.forEach((f, i) => {
    const cropF = CROPS[f.crop];
    const row = document.createElement("div");
    row.className = "farm-row" + (CONTRACTS[state.selected].farm === i ? " sel" : "");
    row.innerHTML = `<span class="sw" style="background:${cropF.color}"></span>` +
      `<b>${f.name}</b><i>${f.acres} ac</i>`;
    row.title = `${f.name} — ${cropF.name}, ${f.acres} acres`;
    row.onclick = () => {
      const ci = CONTRACTS.findIndex(ct => ct.farm === i);
      if (ci >= 0) { state.selected = ci; renderBoard(); }
    };
    list.appendChild(row);
  });
}

function showBoard() {
  state.mode = "board";
  $("board").classList.remove("hidden");
  $("hud").classList.add("hidden");
  for (const id of ["pause", "help", "results", "crash"]) $(id).classList.add("hidden");
  renderBoard();
}

// ---------- flight setup ----------
function placePlane(x, y, z, heading) {
  Object.assign(state.plane, { x, y, z, heading, bank: 0, pitch: 0, speed: 47, throttle: 0.66, spraying: false });
}
function startContract(idx, free = false) {
  state.contractIdx = idx; state.free = free;
  const c = contract();
  state.weather = free ? WEATHERS[0] : WEATHERS[c.weather];
  state.gates = free ? [] : contractGates(c);
  state.gateIdx = 0; state.coverage = 0; state.coverCells.fill(0); state.onTarget = false;
  state.targetFarm = free ? -1 : c.farm;
  state.fuel = 100; state.tank = 100; state.crashes = 0; state.elapsed = 0;
  state.timeLeft = free ? Infinity : c.par + 95;
  state.particles = []; state.floaters = [];
  state.warnedTank = state.warnedFuel = false;
  if (free) placePlane(0, 80, -1010, 0);
  else {
    const fc = farmCentre(farmOf(c)), g = state.gates[0];
    const sx = fc.x - 430, sz = fc.z - 430;
    placePlane(sx, 78, sz, Math.atan2(g.x - sx, g.z - sz));
  }
  state.mode = "flying";
  $("board").classList.add("hidden");
  for (const id of ["pause", "help", "results", "crash"]) $(id).classList.add("hidden");
  $("hud").classList.remove("hidden");
  buildGatePips();
  radio(free ? "Tower: free flight — land on the strip to refuel."
             : RADIO.start[idx % RADIO.start.length]);
  banner(free ? "FREE FLIGHT" : `CONTRACT ${idx + 1} — ${farmOf(c).name.toUpperCase()}`, 1700);
  updateObjective();
}
function buildGatePips() {
  $("gate-pips").innerHTML = state.gates.map(() => "<i></i>").join("");
}

// ---------- objectives / results ----------
function objectivesDone() {
  return !state.free && state.gateIdx >= state.gates.length &&
         state.coverage >= contract().target;
}
function updateObjective() {
  const p = state.plane;
  if (state.free) {
    $("objective-title").textContent = "FREE FLIGHT · PATCHWORK VALLEY";
    $("objective-line").textContent = "24 farms to explore";
    $("objective-sub").textContent = "Land on the strip to refuel · board for contracts";
    return;
  }
  const c = contract(), farm = farmOf(c);
  $("objective-title").textContent =
    `CONTRACT ${state.contractIdx + 1} · ${farm.name.toUpperCase()} ${CROPS[farm.crop].name.toUpperCase()}`;
  if (state.gateIdx < state.gates.length) {
    const g = state.gates[state.gateIdx];
    const d = Math.round(Math.hypot(g.x - p.x, g.z - p.z));
    $("objective-line").textContent = `Gate ${state.gateIdx + 1}/8 · ${d} m`;
  } else if (state.coverage < c.target) {
    $("objective-line").textContent = `Spray ${farm.name} — low passes!`;
  } else {
    const d = Math.round(Math.hypot(RUNWAY.x - p.x, RUNWAY.z - p.z));
    $("objective-line").textContent = `✓ Land on the strip · ${d} m`;
  }
  $("objective-sub").textContent =
    `Coverage ${Math.floor(state.coverage)}% / ${c.target}% · ${state.weather.icon} ${state.weather.name}` +
    ` · ◉ ${c.payout}`;
}

function finishContract(reason) {
  const c = contract();
  const gateScore = state.gateIdx / state.gates.length * 45;
  const coverScore = Math.min(1, state.coverage / c.target) * 40;
  const timeScore = Math.max(0, 1 - state.elapsed / (c.par * 1.7)) * 15;
  const score = Math.max(0, Math.round(gateScore + coverScore + timeScore - state.crashes * 6));
  const grade = score >= 90 ? "S" : score >= 78 ? "A" : score >= 62 ? "B" : score >= 45 ? "C" : "D";
  const bonus = { S: 0.5, A: 0.3, B: 0.15, C: 0, D: 0 }[grade];
  const payout = Math.round(c.payout * (score / 100) * (1 + bonus));
  const prevBest = progress.best[state.contractIdx];
  const rank = g => "DCBAS".indexOf(g);
  if (!prevBest || rank(grade) > rank(prevBest)) progress.best[state.contractIdx] = grade;
  const unlockedNext = state.contractIdx + 1 < CONTRACTS.length &&
                       progress.unlocked <= state.contractIdx + 1 && score >= 45;
  if (unlockedNext) progress.unlocked = state.contractIdx + 2;
  progress.coins += payout; saveProgress();

  state.mode = "results";
  $("grade-badge").textContent = grade;
  $("results-title").textContent =
    reason === "time" ? "DAYLIGHT'S GONE" : score >= 62 ? "CONTRACT COMPLETE" : "CONTRACT FLOWN";
  const mm = Math.floor(state.elapsed / 60), ss = String(Math.floor(state.elapsed % 60)).padStart(2, "0");
  $("results-rows").innerHTML =
    `<div class="row"><span>Spray gates</span><b>${state.gateIdx} / 8</b></div>` +
    `<div class="row"><span>Field coverage</span><b>${Math.floor(state.coverage)}% of ${c.target}%</b></div>` +
    `<div class="row"><span>Flight time</span><b>${mm}:${ss} (par ${Math.floor(c.par / 60)}:${String(c.par % 60).padStart(2, "0")})</b></div>` +
    `<div class="row"><span>Bent props</span><b>${state.crashes}</b></div>` +
    `<div class="row"><span>Score</span><b>${score} / 100 · grade ${grade}</b></div>` +
    `<div class="row total"><span>Payout</span><b>◉ ${payout} coins</b></div>`;
  $("results-note").textContent = unlockedNext
    ? `Contract ${state.contractIdx + 2} unlocked on the board. Season coins: ◉ ${progress.coins}.`
    : score < 45 ? "Below the club standard — the next contract stays locked. Fly it again, Ace."
    : `Season coins: ◉ ${progress.coins}. ${state.contractIdx + 1 >= CONTRACTS.length ? "That was the last contract — the valley is yours." : ""}`;
  $("next-btn").style.display =
    state.contractIdx + 1 < CONTRACTS.length && progress.unlocked > state.contractIdx + 1 ? "" : "none";
  $("results").classList.remove("hidden");
  audio.jingle(score >= 62);
}

function crash(reason) {
  state.crashes++;
  state.mode = "crash";
  $("crash-title").textContent = reason === "hot" ? "TOO HOT — OVERRAN THE STRIP" :
    reason === "hard" ? "HARD ARRIVAL" : "THAT'S A BENT PROP";
  $("crash-line").textContent =
    reason === "turbine" ? "You clipped a turbine. They spin for a reason, Ace." :
    reason === "hard" ? "You dive-bombed the threshold. Flare her — gentle sink, then touch." :
    reason === "hot" ? "Touchdown way too fast. Slow her to under 110 kt, straight and gentle." :
    "You met the valley floor. The club mechanic is unimpressed — progress kept.";
  $("crash").classList.remove("hidden");
  audio.thud(); radio(RADIO.crash[0]);
}
function respawn() {
  const fc = state.free ? { x: 0, z: -700 } : farmCentre(farmOf(contract()));
  placePlane(fc.x - 380, 85, fc.z - 380, Math.atan2(fc.x - (fc.x - 380), fc.z - (fc.z - 380)));
  state.fuel = Math.max(state.fuel, 45); state.tank = Math.max(state.tank, 40);
  state.mode = "flying";
  $("crash").classList.add("hidden");
}

// ---------- simulation ----------
function step(dt, t) {
  const p = state.plane;
  if (state.mode === "board") { // gentle demo circuit behind the board
    p.heading += dt * 0.07;
    p.x += Math.sin(p.heading) * 34 * dt;
    p.z += Math.cos(p.heading) * 34 * dt;
    p.y = 105 + Math.sin(t * 0.4) * 14; p.bank = 0.32; p.speed = 40;
    if (Math.hypot(p.x, p.z) > 800) p.heading = Math.atan2(-p.x, -p.z);
    return;
  }
  if (state.mode !== "flying" || state.shotFreeze) return;

  state.elapsed += dt;
  if (!state.free) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) { finishContract("time"); return; }
  }

  // Controls → bank / pitch targets (keyboard, or hold-mouse steering).
  let bankT = 0, pitchT = 0;
  if (keys.has("a") || keys.has("arrowleft")) bankT = -0.92;
  if (keys.has("d") || keys.has("arrowright")) bankT = 0.92;
  if (keys.has("w") || keys.has("arrowup")) pitchT = 0.5;
  if (keys.has("s") || keys.has("arrowdown")) pitchT = -0.5;
  if (mouseSteer) {
    bankT = Math.max(-1, Math.min(1, mouseSteer.x * 1.6)) * 0.95;
    pitchT = Math.max(-0.55, Math.min(0.55, -mouseSteer.y * 1.1));
  }
  if (keys.has("shift") || keys.has("+") || keys.has("=")) p.throttle = Math.min(1, p.throttle + dt * 0.55);
  if (keys.has("control") || keys.has("-") || keys.has("_")) p.throttle = Math.max(0, p.throttle - dt * 0.55);

  const stall = p.speed < 23;
  if (stall) pitchT = Math.min(pitchT, -0.34);
  p.bank += (bankT - p.bank) * Math.min(1, dt * 4.2);
  p.pitch += (pitchT - p.pitch) * Math.min(1, dt * 3.4);
  p.heading += p.bank * dt * (0.62 - Math.min(0.2, p.speed * 0.0016));

  const power = state.fuel > 0 ? p.throttle : 0;
  const targetSpeed = 15 + power * 56 - p.pitch * 17 - Math.abs(p.bank) * 5;
  p.speed += (targetSpeed - p.speed) * Math.min(1, dt * 0.55);
  state.fuel = Math.max(0, state.fuel - dt * (0.32 + p.throttle * 0.85));
  if (state.fuel < 22 && !state.warnedFuel) {
    state.warnedFuel = true; radio("Tower: fuel's low — head for the strip, Ace.");
  }

  // Weather: steady west wind drift + thermal bumps.
  const wx = state.weather;
  const gust = Math.sin(t * 2.3) * Math.sin(t * 0.9 + 1.7) * wx.gust;
  p.x += (Math.sin(p.heading) * p.speed + wx.wind) * dt;
  p.z += Math.cos(p.heading) * p.speed * dt;
  p.vy = p.pitch * p.speed * 0.52 + gust * 2.1 - (stall ? 7 : 0);
  p.y += p.vy * dt;
  p.y = Math.min(330, p.y);
  const distC = Math.hypot(p.x, p.z);
  if (distC > WORLD) { // soft valley boundary
    p.x *= WORLD / distC; p.z *= WORLD / distC;
    radio("Tower: valley edge, Ace — turn her back.");
  }

  // Over the target field low enough to spray? Drives the ON TARGET tag.
  if (!state.free) {
    const farm = farmOf(contract()), fc = farmCentre(farm);
    state.onTarget = p.y < 62 &&
      Math.abs(p.x - fc.x) < farm.w / 2 && Math.abs(p.z - fc.z) < farm.d / 2;
  } else state.onTarget = false;

  // Spraying + coverage.
  p.spraying = keys.has(" ") && state.tank > 0;
  if (p.spraying) {
    state.tank = Math.max(0, state.tank - dt * 6.4);
    for (let i = 0; i < 3; i++) {
      const back = 9 + Math.random() * 7, side = (Math.random() - 0.5) * 17;
      state.particles.push({
        x: p.x - Math.sin(p.heading) * back + Math.cos(p.heading) * side,
        y: p.y - 2.4 - Math.random() * 2,
        z: p.z - Math.cos(p.heading) * back - Math.sin(p.heading) * side,
        r: 2.6 + Math.random() * 3.4, life: 1,
      });
    }
    if (!state.free && p.y < 62) {
      // Spatial coverage: the field is an 8x6 grid; spraying lights the cells
      // under the boom, and coverage % is the lit share — re-spraying a lit
      // strip gains nothing, so passes must be planned across the field.
      const farm = farmOf(contract()), fc = farmCentre(farm);
      const cols = 8, rows = 6, cw = farm.w / cols, cd = farm.d / rows;
      const reach = p.y < 38 ? 31 : 20;
      const before = state.coverage;
      for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
        const cx = fc.x - farm.w / 2 + (gx + 0.5) * cw;
        const cz = fc.z - farm.d / 2 + (gy + 0.5) * cd;
        if (Math.hypot(cx - p.x, cz - p.z) < reach) state.coverCells[gy * cols + gx] = 1;
      }
      state.coverage = state.coverCells.reduce((a, v) => a + v, 0) / (cols * rows) * 100;
      if (Math.floor(before / 20) < Math.floor(state.coverage / 20) && state.coverage < 100) {
        floater(`+COVERAGE ${Math.floor(state.coverage)}%`, "#ffffff");
        radio(RADIO.spray[Math.floor(state.coverage / 20) % RADIO.spray.length]);
      }
      if (before < contract().target && state.coverage >= contract().target) {
        floater("COVERAGE TARGET ✓", "#ffffff"); audio.chime();
        if (objectivesDone()) { banner("CONTRACT DONE — LAND HER!"); radio(RADIO.done[0]); }
      }
    }
    if (state.tank < 18 && !state.warnedTank) { state.warnedTank = true; radio(RADIO.lowTank[0]); }
  }
  for (const pt of state.particles) { pt.life -= dt * 0.55; pt.y -= dt * 3.2; pt.r += dt * 6; }
  state.particles = state.particles.filter(pt => pt.life > 0).slice(-340);
  for (const f of state.floaters) f.life -= dt;
  state.floaters = state.floaters.filter(f => f.life > 0);

  // Refill skim over the pale strip.
  if (p.y < 27 && Math.abs(p.x - REFILL.x) < REFILL.width / 2 + 9 &&
      Math.abs(p.z - REFILL.z) < REFILL.length / 2) {
    if (state.tank < 100 || state.fuel < 100) {
      state.tank = Math.min(100, state.tank + dt * 46);
      state.fuel = Math.min(100, state.fuel + dt * 22);
      if (Math.random() < dt * 2.2) floater("REFILLING…", "#7ee0ff");
    }
  }

  // Gate threading.
  if (!state.free && state.gateIdx < state.gates.length) {
    const g = state.gates[state.gateIdx];
    if (Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z) < g.r + 6) {
      state.gateIdx++;
      floater(`+GATE ${state.gateIdx}/8`);
      audio.chime();
      radio(state.gateIdx >= state.gates.length
        ? (objectivesDone() ? RADIO.done[0] : "Tower: all 8 gates. Now paint the field.")
        : RADIO.gate[state.gateIdx % RADIO.gate.length]);
      if (objectivesDone()) banner("CONTRACT DONE — LAND HER!");
      buildGatePips();
    }
  }

  // Collisions: turbines, barns, tower, church.
  for (const lm of world.landmarks) {
    const d = Math.hypot(lm.x - p.x, lm.z - p.z);
    if (lm.kind === "turbine" && d < 8 && p.y < 56) return crash("turbine");
    if (lm.kind === "barn" && d < 17 && p.y < 17) return crash("ground");
    if (lm.kind === "tower" && d < 10 && p.y < 44) return crash("ground");
    if (lm.kind === "church" && d < 13 && p.y < 36) return crash("ground");
    if (lm.kind === "windmill" && d < 9 && p.y < 30) return crash("ground");
  }

  // Ground contact: landing or crash.
  if (p.y <= 2.4) {
    const onStrip = Math.abs(p.x - RUNWAY.x) < RUNWAY.width / 2 + 4 &&
                    Math.abs(p.z - RUNWAY.z) < RUNWAY.length / 2;
    const aligned = Math.abs(Math.sin(p.heading)) < 0.42;
    if (onStrip && aligned && p.speed < 57 && Math.abs(p.bank) < 0.55 && p.vy < -11) {
      crash("hard"); // dive-bombed the threshold: neat spot, bent prop
    } else if (onStrip && aligned && p.speed < 57 && Math.abs(p.bank) < 0.55) {
      p.y = 2.4;
      if (state.free) {
        state.fuel = 100; state.tank = 100;
        banner("TOUCHDOWN — REFUELLED"); radio("Tower: greaser. Tanks full, off you go.");
        placePlane(p.x, 26, p.z + 60, 0);
      } else finishContract("landed");
    } else if (onStrip && p.speed >= 57) crash("hot");
    else crash("ground");
  }
  updateObjective();
}

// ---------- HUD ----------
function buildCompass() {
  const card = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  let html = "";
  for (let d = -360; d <= 720; d += 15) {
    const m = ((d % 360) + 360) % 360;
    html += `<span>${card[m] ? `<b>${card[m]}</b>` : m % 30 === 0 ? `<i>${String(m / 10).padStart(2, "0")}</i>` : `<i>·</i>`}</span>`;
  }
  $("compass-tape").innerHTML = html;
}
buildCompass();

function drawMinimap() {
  const c = $("minimap").getContext("2d");
  const S = 196, scale = S / 2350, cx = S / 2, cy = S / 2;
  const mx = x => cx + x * scale, my = z => cy - z * scale;
  c.fillStyle = "#8fce6e"; c.fillRect(0, 0, S, S);
  for (const q of world.patchwork) {
    c.fillStyle = q.color;
    c.fillRect(mx(q.x - q.w / 2), my(q.z + q.d / 2), q.w * scale, q.d * scale);
  }
  for (const f of world.fields) {
    c.fillStyle = f.color;
    c.fillRect(mx(f.x - f.w / 2), my(f.z + f.d / 2), f.w * scale, f.d * scale);
  }
  c.strokeStyle = "#3d8fc4"; c.lineWidth = 3; c.beginPath();
  world.river.forEach((pt, i) => i ? c.lineTo(mx(pt.x), my(pt.z)) : c.moveTo(mx(pt.x), my(pt.z)));
  c.stroke();
  c.fillStyle = "#4a4f55";
  c.fillRect(mx(RUNWAY.x - 7), my(RUNWAY.z + RUNWAY.length / 2), 14 * scale * 2.4, RUNWAY.length * scale);
  if (!state.free) {
    const farm = farmOf(contract()), fc = farmCentre(farm);
    c.strokeStyle = "#ffffff"; c.lineWidth = 2; c.setLineDash([4, 3]);
    c.strokeRect(mx(fc.x - farm.w / 2), my(fc.z + farm.d / 2), farm.w * scale, farm.d * scale);
    c.setLineDash([]);
    state.gates.forEach((g, i) => {
      c.fillStyle = i < state.gateIdx ? "#2fae6e" : i === state.gateIdx ? "#ffb81e" : "#ffffff";
      c.beginPath(); c.arc(mx(g.x), my(g.z), i === state.gateIdx ? 4.4 : 3, 0, 7); c.fill();
      c.strokeStyle = "rgba(10,50,70,.6)"; c.lineWidth = 1; c.stroke();
    });
  }
  const p = state.plane;
  c.save(); c.translate(mx(p.x), my(p.z)); c.rotate(p.heading);
  c.fillStyle = "#d83a26"; c.strokeStyle = "#ffffff"; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(0, -8); c.lineTo(5.4, 6); c.lineTo(0, 3.2); c.lineTo(-5.4, 6);
  c.closePath(); c.fill(); c.stroke(); c.restore();
  c.fillStyle = "rgba(10,50,70,.85)"; c.font = "800 11px system-ui"; c.textAlign = "left";
  c.fillText("N ↑", 6, 15);
}

function updateHud() {
  const p = state.plane;
  const hdg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  const card = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(hdg / 45) % 8];
  $("compass-read").textContent = `${String(Math.round(hdg)).padStart(3, "0")}° ${card}`;
  $("compass-tape").style.transform = `translateX(${-(360 + hdg) / 15 * 46 - 23}px)`;
  $("r-alt").textContent = `${Math.round(p.y * 3.28)} ft`;
  $("r-spd").textContent = `${Math.round(p.speed * 1.94)} kt`;
  $("r-hdg").textContent = `${String(Math.round(hdg)).padStart(3, "0")}°`;
  $("r-time").textContent = state.free ? "∞" :
    `${Math.floor(Math.max(0, state.timeLeft) / 60)}:${String(Math.floor(Math.max(0, state.timeLeft) % 60)).padStart(2, "0")}`;
  $("r-time").className = !state.free && state.timeLeft < 30 ? "warn" : "";
  $("r-wind").textContent = `→ ${Math.round(state.weather.wind * 1.94)} kt`;
  $("r-coins").textContent = progress.coins;
  $("bar-fuel").style.width = state.fuel + "%";
  $("bar-tank").style.width = state.tank + "%";
  $("bar-cover").style.width = state.coverage + "%";
  $("v-fuel").textContent = Math.round(state.fuel);
  $("v-tank").textContent = Math.round(state.tank);
  $("v-cover").textContent = Math.floor(state.coverage) + "%";
  $("v-gates").textContent = state.free ? "—" : `${state.gateIdx}/8`;
  $("on-target").classList.toggle("hidden", !state.onTarget);
  [...$("gate-pips").children].forEach((el, i) => {
    el.className = i < state.gateIdx ? "done" : i === state.gateIdx ? "next" : "";
  });
  drawInstruments($("instruments"), p);
  drawMinimap();
}

// ---------- input ----------
addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  audio.ensure();
  if (k === "m") { radio(audio.toggleMute() ? "Tower: radio muted." : "Tower: radio back."); return; }
  if (state.mode === "flying" && k === "p") {
    state.mode = "paused"; $("pause").classList.remove("hidden"); return;
  }
  if (state.mode === "paused" && (k === "p" || k === "escape")) {
    state.mode = "flying"; $("pause").classList.add("hidden"); return;
  }
  if (k === "h" && (state.mode === "flying" || state.mode === "help")) {
    const show = state.mode === "flying";
    state.mode = show ? "help" : "flying";
    $("help").classList.toggle("hidden", !show); return;
  }
  if (k === "r" && ["flying", "paused", "results", "crash"].includes(state.mode)) {
    startContract(state.contractIdx, state.free); return;
  }
  if (k === "enter" && state.mode === "board" && state.selected < progress.unlocked) {
    startContract(state.selected); return;
  }
  keys.add(k);
});
addEventListener("keyup", e => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => { keys.clear(); mouseSteer = null; });

$("scene").addEventListener("pointerdown", e => {
  audio.ensure();
  mouseSteer = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
});
addEventListener("pointermove", e => {
  if (mouseSteer) mouseSteer = { x: (e.clientX / innerWidth - 0.5) * 2, y: (e.clientY / innerHeight - 0.5) * 2 };
});
addEventListener("pointerup", () => mouseSteer = null);
addEventListener("wheel", e => {
  if (state.mode === "flying")
    state.plane.throttle = Math.max(0, Math.min(1, state.plane.throttle - Math.sign(e.deltaY) * 0.07));
}, { passive: true });

$("fly-btn").onclick = () => { audio.ensure(); if (state.selected < progress.unlocked) startContract(state.selected); };
$("free-flight").onclick = () => { audio.ensure(); startContract(0, true); };
document.querySelectorAll("[data-act]").forEach(btn => {
  btn.onclick = () => {
    audio.ensure();
    const act = btn.dataset.act;
    if (act === "resume") {
      state.mode = "flying";
      $("pause").classList.add("hidden"); $("help").classList.add("hidden");
    } else if (act === "restart") startContract(state.contractIdx, state.free);
    else if (act === "board") showBoard();
    else if (act === "respawn") respawn();
    else if (act === "next") startContract(Math.min(CONTRACTS.length - 1, state.contractIdx + 1));
  };
});

// ---------- screenshot staging (?shot=cover|board|spray|landing) ----------
// Puts real gameplay state into photogenic positions; physics frozen so the
// composition is exact. Everything rendered is the game's own code.
function stageShot(name) {
  if (name === "board") {
    progress.unlocked = 6;
    progress.best = { 0: "S", 1: "A", 2: "A", 3: "B" };
    progress.coins = 2840;
    state.selected = 3;
    placePlane(-260, 120, -520, 0.5);
    showBoard();
    return;
  }
  startContract(0);
  const c = contract(), fc = farmCentre(farmOf(c));
  const sprayTrail = () => {
    state.plane.spraying = true;
    const p = state.plane;
    for (let i = 0; i < 175; i++) {
      const back = 10 + i * 1.05, side = (Math.sin(i * 12.9898) * 0.5) * (6 + i * 0.17);
      state.particles.push({
        x: p.x - Math.sin(p.heading) * back + Math.cos(p.heading) * side,
        y: p.y - 2.6 - i * 0.15,
        z: p.z - Math.cos(p.heading) * back - Math.sin(p.heading) * side,
        r: 3.4 + i * 0.16, life: 1 - i / 200,
      });
    }
  };
  const lightCells = frac => {
    // Deterministic swath pattern: whole rows lit, one part-row, rest bare.
    const want = Math.round(frac * 48);
    state.coverCells.fill(0);
    const order = [];
    for (const gy of [2, 3, 1, 4, 0, 5]) for (let gx = 0; gx < 8; gx++) order.push(gy * 8 + gx);
    order.slice(0, want).forEach(i => state.coverCells[i] = 1);
    state.coverage = want / 48 * 100;
  };
  if (name === "cover") {
    state.gateIdx = 1; state.tank = 71; state.fuel = 84;
    state.timeLeft = 168;
    lightCells(0.46);
    // West of the field heading ENE: gate 2 large centre-right, the rest of
    // the ring spaced across the horizon, none under the HUD.
    placePlane(fc.x - 375, 45, fc.z - 170, 1.09);
    $("banner").classList.add("hidden");
    state.plane.bank = 0.24; state.plane.pitch = 0.05; state.plane.speed = 52;
    sprayTrail();
    floater("+GATE 1/8");
    Object.assign(state.floaters[0], { life: 1.45, x: -110, y: -70 });
    radio("Tower: gate clean. Next beacon lit — keep her low.");
  } else if (name === "spray") {
    state.gateIdx = 8; state.tank = 46; state.fuel = 63;
    state.timeLeft = 96;
    lightCells(0.52);
    state.onTarget = true;
    // Low pass over the sunflower field itself, heading ENE across the lit
    // swaths toward the still-bare strips.
    placePlane(fc.x - 95, 34, fc.z - 40, 1.25);
    $("banner").classList.add("hidden");
    state.plane.bank = -0.18; state.plane.pitch = -0.03; state.plane.speed = 44;
    sprayTrail();
    floater(`+COVERAGE ${Math.floor(state.coverage)}%`, "#ffffff");
    Object.assign(state.floaters[0], { life: 1.45, x: -40, y: -78 });
    radio("Tower: that pass painted beautifully — 52%!");
  } else if (name === "landing") {
    state.gateIdx = 8; state.tank = 34; state.fuel = 41;
    lightCells(0.83);
    state.timeLeft = 74;
    placePlane(5, 23, RUNWAY.z - RUNWAY.length / 2 - 92, 0.02);
    state.plane.bank = 0.05; state.plane.pitch = -0.13; state.plane.speed = 31;
    state.plane.throttle = 0.3;
    banner("CONTRACT DONE — LAND HER!", 60000);
    radio("Tower: final approach, PAPI two-and-two.");
  }
  buildGatePips(); updateObjective();
}

// ---------- main loop ----------
let last = performance.now(), simT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  simT += state.shotFreeze ? dt * 0.35 : dt;
  step(dt, simT);
  renderer.draw(state, world, simT);
  if (state.mode !== "board") updateHud();
  audio.update(state.plane.throttle, state.plane.speed, state.plane.spraying,
               state.mode === "flying");
}
if (shot) stageShot(shot); else { placePlane(-260, 110, -560, 0.45); showBoard(); }
requestAnimationFrame(frame);

// Test/QA hooks (also handy for curious pilots in the console).
window.__ace = { state, startContract, showBoard, finishContract, crash, respawn,
                 CONTRACTS, FARMS, WEATHERS };
