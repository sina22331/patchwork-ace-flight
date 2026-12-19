// Patchwork Ace — chase-camera painter renderer. A small hand-rolled 3D
// projection (no library, zero network) draws the valley far-to-near:
// patchwork fields with crop rows, river, roads, barns, turbines, village,
// spray gates, particles, and the yellow biplane large in frame.

import { RUNWAY, REFILL } from "./data.js";

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function mix(hex, other, t) {
  const a = hexRgb(hex), b = hexRgb(other);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;
}
function shade(hex, f) {
  const a = hexRgb(hex);
  return `rgb(${a.map(v => Math.max(0, Math.min(255, Math.round(v * f)))).join(",")})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.W = 1280; this.H = 720;
  }

  resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.canvas.style.width = this.W + "px";
    this.canvas.style.height = this.H + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Set up the chase camera from the plane state; returns project(x,y,z).
  camera(plane) {
    const { W, H } = this;
    const h = plane.heading;
    const fx = Math.sin(h), fz = Math.cos(h);
    const rx = Math.cos(h), rz = -Math.sin(h);
    const camX = plane.x - fx * 31, camZ = plane.z - fz * 31;
    const camY = plane.y + 10.5;
    const pd = 0.205 - plane.pitch * 0.32;          // camera pitch-down
    const cosPd = Math.cos(pd), sinPd = Math.sin(pd);
    const focal = H * 0.98;
    const roll = -plane.bank * 0.5;                  // world tilts against bank
    const cosR = Math.cos(roll), sinR = Math.sin(roll);
    const cx0 = W / 2, cy0 = H * 0.52;
    this.focal = focal; this.camY = camY;
    this.camSpace = (x, y, z) => {
      const dx = x - camX, dz = z - camZ, dy = y - camY;
      return { cx: dx * rx + dz * rz, cy: dy * cosPd + (dx * fx + dz * fz) * sinPd,
               cz: dx * fx + dz * fz };
    };
    this.toScreen = p => {
      let sx = focal * p.cx / p.cz, sy = -focal * p.cy / p.cz;
      return { x: cx0 + sx * cosR - sy * sinR, y: cy0 + sx * sinR + sy * cosR, z: p.cz };
    };
    this.horizonY = cy0 - focal * Math.tan(pd);
    return (x, y, z) => {
      const dx = x - camX, dz = z - camZ, dy = y - camY;
      const cz = dx * fx + dz * fz;
      if (cz < 3) return null;
      const cx = dx * rx + dz * rz;
      const cy = dy * cosPd + cz * sinPd;
      let sx = focal * cx / cz, sy = -focal * cy / cz;
      const px = cx0 + sx * cosR - sy * sinR;
      const py = cy0 + sx * sinR + sy * cosR;
      return { x: px, y: py, z: cz, s: focal / cz };
    };
  }

  poly(pts, fill, stroke) {
    const c = this.ctx;
    c.beginPath();
    pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
  }

  // Polygon clipped against the camera near plane (cz >= 4), so ground
  // quads under the plane fill the foreground instead of leaving sky holes.
  quad3(pts3, fill) {
    let poly = pts3.map(p => this.camSpace(p[0], p[1], p[2]));
    const clipped = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if (a.cz >= 4) clipped.push(a);
      if ((a.cz >= 4) !== (b.cz >= 4)) {
        const t = (4 - a.cz) / (b.cz - a.cz);
        clipped.push({ cx: a.cx + (b.cx - a.cx) * t,
                       cy: a.cy + (b.cy - a.cy) * t, cz: 4 });
      }
    }
    if (clipped.length < 3) return -1;
    const pts = clipped.map(p => this.toScreen(p));
    this.poly(pts, fill);
    return pts.reduce((sum, p) => sum + p.z, 0) / pts.length;
  }

  // Ground quad (y=0) centred x,z with size w,d; returns centre depth or -1.
  groundQuad(P, x, z, w, d, fill) {
    return this.quad3([[x - w / 2, 0, z - d / 2], [x + w / 2, 0, z - d / 2],
                       [x + w / 2, 0, z + d / 2], [x - w / 2, 0, z + d / 2]], fill);
  }

  cropRows(P, field, fogAmt) {
    const c = this.ctx;
    const corners = [P(field.x - field.w / 2, 0, field.z - field.d / 2),
                     P(field.x + field.w / 2, 0, field.z - field.d / 2),
                     P(field.x + field.w / 2, 0, field.z + field.d / 2),
                     P(field.x - field.w / 2, 0, field.z + field.d / 2)];
    if (corners.some(p => !p)) return;
    c.save();
    c.beginPath();
    corners.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
    c.closePath(); c.clip();
    c.strokeStyle = mix(field.row, "#dcebf2", fogAmt);
    c.globalAlpha = 0.5; c.lineWidth = 1.4;
    const step = 17;
    c.beginPath();
    if (field.rowAngle === 0) {
      for (let x = field.x - field.w / 2 + step; x < field.x + field.w / 2; x += step) {
        const a = P(x, 0, field.z - field.d / 2), b = P(x, 0, field.z + field.d / 2);
        if (a && b) { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
      }
    } else {
      for (let z = field.z - field.d / 2 + step; z < field.z + field.d / 2; z += step) {
        const a = P(field.x - field.w / 2, 0, z), b = P(field.x + field.w / 2, 0, z);
        if (a && b) { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
      }
    }
    c.stroke(); c.restore(); c.globalAlpha = 1;
  }

  box(P, x, z, w, d, hgt, wall, roof, fogAmt, opts = {}) {
    const c = this.ctx;
    const fog = col => mix(col, "#dcebf2", fogAmt);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => ({
      b: P(x + sx * w / 2, 0, z + sz * d / 2),
      t: P(x + sx * w / 2, hgt, z + sz * d / 2),
    }));
    if (corners.some(k => !k.b || !k.t)) return;
    const faces = [0, 1, 2, 3].map(i => {
      const a = corners[i], b = corners[(i + 1) % 4];
      return { pts: [a.b, b.b, b.t, a.t], z: (a.b.z + b.b.z) / 2, i };
    }).sort((p, q) => q.z - p.z);
    for (const f of faces) this.poly(f.pts, fog(shade(wall, f.i % 2 ? 0.82 : 1)));
    // Gabled roof: ridge along x.
    const r1 = P(x - w / 2 - 1, hgt + hgt * 0.42, z), r2 = P(x + w / 2 + 1, hgt + hgt * 0.42, z);
    if (r1 && r2) {
      this.poly([corners[0].t, corners[1].t, r2, r1], fog(shade(roof, 0.78)));
      this.poly([corners[3].t, corners[2].t, r2, r1], fog(roof));
      this.poly([corners[1].t, corners[2].t, r2], fog(shade(wall, 0.9)));
      this.poly([corners[0].t, corners[3].t, r1], fog(shade(wall, 0.9)));
    }
    if (opts.barnDoor) { // white X door on the south face
      const a = corners[0], b = corners[1];
      c.strokeStyle = fog("#ffffff"); c.lineWidth = Math.max(1, a.b.s * 0.55);
      c.beginPath();
      c.moveTo(a.b.x, a.b.y); c.lineTo(b.t.x, b.t.y);
      c.moveTo(b.b.x, b.b.y); c.lineTo(a.t.x, a.t.y);
      c.stroke();
      c.strokeRect(Math.min(a.b.x, b.b.x), Math.min(a.t.y, b.t.y),
                   Math.abs(b.b.x - a.b.x), Math.abs(a.b.y - a.t.y));
    }
  }

  tree(P, t, fogAmt) {
    const base = P(t.x, 0, t.z); if (!base) return;
    const top = P(t.x, 11 * t.s, t.z); if (!top) return;
    const c = this.ctx, r = Math.max(1.2, 6.4 * t.s * base.s);
    c.strokeStyle = mix("#6b4a2f", "#dcebf2", fogAmt);
    c.lineWidth = Math.max(1, 1.1 * base.s);
    c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(top.x, top.y + r * 0.4); c.stroke();
    const greens = ["#2f7d3a", "#3c9448", "#57a83e", "#2a6e46"];
    const g = greens[Math.floor(t.hue * 4) % 4];
    c.fillStyle = mix(g, "#dcebf2", fogAmt);
    for (const [ox, oy, rr] of [[0, 0, 1], [-0.55, 0.35, 0.68], [0.55, 0.35, 0.68], [0, -0.5, 0.72]]) {
      c.beginPath(); c.arc(top.x + ox * r, top.y + oy * r, r * rr, 0, 7); c.fill();
    }
    c.fillStyle = mix("#7cc24e", "#dcebf2", fogAmt);
    c.beginPath(); c.arc(top.x - r * 0.25, top.y - r * 0.35, r * 0.42, 0, 7); c.fill();
  }

  turbine(P, x, z, t, fogAmt, scale = 1) {
    const base = P(x, 0, z), hub = P(x, 52 * scale, z);
    if (!base || !hub) return;
    const c = this.ctx, white = mix("#f4f7f8", "#dcebf2", fogAmt);
    c.strokeStyle = white; c.lineCap = "round";
    c.lineWidth = Math.max(1, 2.6 * base.s);
    c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(hub.x, hub.y); c.stroke();
    const blade = 30 * scale * hub.s;
    c.lineWidth = Math.max(1, 1.7 * hub.s);
    for (let i = 0; i < 3; i++) {
      const a = t * 1.15 + i * Math.PI * 2 / 3 + x * 0.01;
      c.beginPath(); c.moveTo(hub.x, hub.y);
      c.lineTo(hub.x + Math.cos(a) * blade, hub.y + Math.sin(a) * blade); c.stroke();
    }
    c.fillStyle = white;
    c.beginPath(); c.arc(hub.x, hub.y, Math.max(1.4, 2.4 * hub.s), 0, 7); c.fill();
  }

  gate(P, g, idx, isNext, done, t) {
    const c = this.ctx;
    const centre = P(g.x, g.y, g.z); if (!centre) return;
    // Cap the ring so flying through a gate never fills the screen, and fade
    // completed gates out as the camera closes on them.
    let r = Math.min(170, Math.max(6, g.r * centre.s));
    if (!isNext && !done) r *= 0.78;
    let alpha = 1;
    if (done) {
      if (centre.z < 85) return;
      alpha = Math.min(0.85, (centre.z - 85) / 160);
    }
    if (isNext) { // beacon pillar to the ground
      const foot = P(g.x, 0, g.z);
      if (foot) {
        const grad = c.createLinearGradient(0, centre.y, 0, foot.y);
        grad.addColorStop(0, "rgba(255,190,40,0.30)");
        grad.addColorStop(1, "rgba(255,190,40,0.02)");
        c.fillStyle = grad;
        c.beginPath();
        c.moveTo(centre.x - r * 0.32, centre.y); c.lineTo(centre.x + r * 0.32, centre.y);
        c.lineTo(foot.x + r * 0.5, foot.y); c.lineTo(foot.x - r * 0.5, foot.y);
        c.closePath(); c.fill();
      }
    }
    const pulse = isNext ? 1 + Math.sin(t * 4) * 0.045 : 1;
    c.save(); c.globalAlpha = alpha;
    c.translate(centre.x, centre.y);
    c.lineWidth = Math.max(2, r * 0.13);
    c.strokeStyle = done ? "rgba(90,200,110,0.55)" : isNext ? "#ffb81e" : "rgba(255,255,255,0.75)";
    c.shadowColor = isNext ? "rgba(255,170,0,0.85)" : "transparent";
    c.shadowBlur = isNext ? 18 : 0;
    c.beginPath(); c.ellipse(0, 0, r * pulse, r * 0.94 * pulse, 0, 0, 7); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = Math.max(1, r * 0.045);
    c.strokeStyle = done ? "rgba(90,200,110,0.4)" : isNext ? "#fff3d0" : "rgba(255,255,255,0.45)";
    c.beginPath(); c.ellipse(0, 0, r * 0.86 * pulse, r * 0.81 * pulse, 0, 0, 7); c.stroke();
    // chevrons pointing through
    if (isNext && r > 26) {
      c.fillStyle = "#ffb81e";
      for (const sx of [-1, 1]) {
        c.beginPath();
        c.moveTo(sx * r * 1.12, -r * 0.16); c.lineTo(sx * r * 1.3, 0); c.lineTo(sx * r * 1.12, r * 0.16);
        c.closePath(); c.fill();
      }
    }
    c.fillStyle = done ? "#bff0c8" : "#ffffff";
    c.font = `800 ${Math.min(46, Math.max(11, r * 0.42))}px system-ui, sans-serif`;
    c.textAlign = "center"; c.textBaseline = "middle";
    c.shadowColor = "rgba(0,40,60,0.6)"; c.shadowBlur = 4;
    c.fillText(done ? "✓" : String(idx + 1), 0, 1);
    c.restore();
  }

  draw(state, world, t) {
    const { ctx: c, W, H } = this;
    const plane = state.plane, weather = state.weather;
    const P = this.camera(plane);
    const fogOf = z => 1 - Math.exp(-z * weather.fog);

    // Sky
    const sky = c.createLinearGradient(0, 0, 0, H * 0.72);
    if (weather.id === "rain") { sky.addColorStop(0, "#7d97ab"); sky.addColorStop(1, "#c3d2dc"); }
    else if (weather.id === "mist") { sky.addColorStop(0, "#a9c4d4"); sky.addColorStop(1, "#e6eef0"); }
    else if (weather.id === "haze") { sky.addColorStop(0, "#7fb6dd"); sky.addColorStop(0.7, "#f2ddae"); sky.addColorStop(1, "#f8e8c0"); }
    else { sky.addColorStop(0, "#2f7fd0"); sky.addColorStop(0.55, "#6db3e8"); sky.addColorStop(1, "#cfeaf7"); }
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // Sun
    const sunX = W * 0.82, sunY = H * 0.13;
    const glow = c.createRadialGradient(sunX, sunY, 4, sunX, sunY, H * 0.34);
    glow.addColorStop(0, "rgba(255,248,210,0.95)");
    glow.addColorStop(0.12, "rgba(255,240,180,0.55)");
    glow.addColorStop(1, "rgba(255,240,180,0)");
    c.fillStyle = glow; c.fillRect(0, 0, W, H * 0.7);
    c.fillStyle = "#fffbe8";
    c.beginPath(); c.arc(sunX, sunY, H * 0.032, 0, 7); c.fill();

    const items = [];
    const add = (z, fn) => { if (z > 0) items.push({ z, fn }); };
    const centreZ = (x, z) => { const p = P(x, 0, z); return p ? p.z : -1; };

    for (const hill of world.hills) {
      const p = P(hill.x, 0, hill.z); if (!p) continue;
      add(p.z + 400, () => {
        const top = P(hill.x, hill.h, hill.z); if (!top) return;
        const r = hill.r * p.s;
        c.fillStyle = mix(hill.color, "#cfe2ee", Math.min(0.82, fogOf(p.z) + 0.25));
        c.beginPath();
        c.moveTo(p.x - r, p.y);
        c.quadraticCurveTo(p.x - r * 0.4, top.y, p.x, top.y);
        c.quadraticCurveTo(p.x + r * 0.45, top.y, p.x + r, p.y);
        c.closePath(); c.fill();
      });
    }
    for (const q of world.patchwork) {
      const z = centreZ(q.x, q.z); if (z < 0 || z > 2400) continue;
      add(z + 6000, () => this.groundQuad(P, q.x, q.z, q.w, q.d, mix(q.color, "#dcebf2", fogOf(z))));
    }
    // River (banks then water) as projected ribbons.
    add(1500, () => {
      for (const [width, col] of [[30, "#c9b98a"], [22, "#3d8fc4"], [13, "#5fb2dd"]]) {
        if (col.length > 7) continue;
        c.strokeStyle = col; c.lineCap = "round"; c.lineJoin = "round";
        let started = false;
        c.beginPath();
        for (const pt of world.river) {
          const p = P(pt.x, 0.4, pt.z);
          if (!p) { started = false; continue; }
          c.lineWidth = Math.max(1, width * p.s);
          if (!started) { c.moveTo(p.x, p.y); started = true; }
          else { c.lineTo(p.x, p.y); c.stroke(); c.beginPath(); c.moveTo(p.x, p.y); }
        }
      }
    });
    for (const road of world.roads) {
      const mx = (road.x1 + road.x2) / 2, mz = (road.z1 + road.z2) / 2;
      const z = centreZ(mx, mz); if (z < 0) continue;
      add(z, () => {
        const dx = road.x2 - road.x1, dz = road.z2 - road.z1;
        const len = Math.hypot(dx, dz), nx = -dz / len * road.w / 2, nz = dx / len * road.w / 2;
        const pts = [P(road.x1 + nx, 0.3, road.z1 + nz), P(road.x2 + nx, 0.3, road.z2 + nz),
                     P(road.x2 - nx, 0.3, road.z2 - nz), P(road.x1 - nx, 0.3, road.z1 - nz)];
        if (pts.some(p => !p)) return;
        this.poly(pts, mix("#8d8578", "#dcebf2", fogOf(z)));
      });
    }
    // Farm fields + crop rows; target field gets the sprayed tint overlay.
    for (const field of world.fields) {
      const z = centreZ(field.x, field.z); if (z < 0 || z > 2400) continue;
      add(z, () => {
        this.groundQuad(P, field.x, field.z, field.w, field.d,
                        mix(field.color, "#dcebf2", fogOf(z)));
        if (z < 1150) this.cropRows(P, field, fogOf(z));
        if (state.targetFarm === field.farm) {
          // Spatial coverage: an 8x6 grid over the field; sprayed cells light
          // up pale so the pilot can see exactly which strips still need a pass.
          const cols = 8, rows = 6, cw = field.w / cols, cd = field.d / rows;
          if (state.coverCells) {
            c.globalAlpha = 0.45;
            for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
              if (!state.coverCells[gy * cols + gx]) continue;
              this.groundQuad(P, field.x - field.w / 2 + (gx + 0.5) * cw,
                              field.z - field.d / 2 + (gy + 0.5) * cd, cw, cd,
                              field.spray || "#f6ffd9");
            }
            c.globalAlpha = 1;
          }
          if (z < 1150) { // faint grid so unsprayed cells read as a checklist
            c.save(); c.strokeStyle = "rgba(255,255,255,0.28)"; c.lineWidth = 1.2;
            c.beginPath();
            for (let gx = 1; gx < cols; gx++) {
              const a = P(field.x - field.w / 2 + gx * cw, 0.8, field.z - field.d / 2);
              const b = P(field.x - field.w / 2 + gx * cw, 0.8, field.z + field.d / 2);
              if (a && b) { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
            }
            for (let gy = 1; gy < rows; gy++) {
              const a = P(field.x - field.w / 2, 0.8, field.z - field.d / 2 + gy * cd);
              const b = P(field.x + field.w / 2, 0.8, field.z - field.d / 2 + gy * cd);
              if (a && b) { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
            }
            c.stroke(); c.restore();
          }
          const pts = [P(field.x - field.w / 2, 1, field.z - field.d / 2),
                       P(field.x + field.w / 2, 1, field.z - field.d / 2),
                       P(field.x + field.w / 2, 1, field.z + field.d / 2),
                       P(field.x - field.w / 2, 1, field.z + field.d / 2)];
          if (!pts.some(p => !p)) {
            c.save(); c.setLineDash([14, 9]);
            for (const [col, w] of [["rgba(18,58,32,0.6)", 5.2], ["rgba(255,255,255,0.95)", 2.8]]) {
              c.strokeStyle = col; c.lineWidth = w;
              c.beginPath();
              pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
              c.closePath(); c.stroke();
            }
            c.restore();
          }
        }
      });
    }
    // Runway + refill strip.
    add(centreZ(RUNWAY.x, RUNWAY.z), () => this.runway(P, t));
    for (const bale of world.bales) {
      const z = centreZ(bale.x, bale.z); if (z < 0 || z > 900) continue;
      add(z, () => {
        const p = P(bale.x, bale.r, bale.z); if (!p) return;
        c.fillStyle = mix("#e3c169", "#dcebf2", fogOf(z));
        c.beginPath(); c.ellipse(p.x, p.y, bale.r * p.s, bale.r * 0.82 * p.s, 0, 0, 7); c.fill();
        c.strokeStyle = mix("#b39245", "#dcebf2", fogOf(z)); c.lineWidth = 1;
        c.beginPath(); c.ellipse(p.x, p.y, bale.r * 0.55 * p.s, bale.r * 0.45 * p.s, 0, 0, 7); c.stroke();
      });
    }
    for (const house of world.houses) {
      const z = centreZ(house.x, house.z); if (z < 0 || z > 1600) continue;
      add(z, () => this.box(P, house.x, house.z, house.w, house.d, house.h, house.wall, house.roof, fogOf(z)));
    }
    for (const tree of world.trees) {
      const z = centreZ(tree.x, tree.z); if (z < 0 || z > 1500) continue;
      add(z, () => this.tree(P, tree, fogOf(z)));
    }
    for (const lm of world.landmarks) {
      const z = centreZ(lm.x, lm.z); if (z < 0 || z > 2200) continue;
      add(z, () => this.landmark(P, lm, t, fogOf(z)));
    }
    for (const cloud of world.clouds) {
      const p = P(cloud.x, cloud.y, cloud.z); if (!p || p.z > 3200) continue;
      add(p.z + 600, () => {
        const s = cloud.s * p.s;
        c.fillStyle = weather.id === "rain" ? "rgba(210,220,228,0.92)" : "rgba(255,255,255,0.94)";
        for (let i = 0; i < cloud.puff; i++) {
          const ox = (i - (cloud.puff - 1) / 2) * s * 0.55;
          c.beginPath();
          c.ellipse(p.x + ox, p.y + Math.sin(i * 2.1) * s * 0.08, s * 0.52, s * 0.24, 0, 0, 7);
          c.fill();
        }
        c.fillStyle = "rgba(190,214,232,0.5)";
        c.beginPath(); c.ellipse(p.x, p.y + s * 0.16, s * 0.95, s * 0.15, 0, 0, 7); c.fill();
      });
    }
    // Plane shadow on the ground.
    add(centreZ(plane.x, plane.z) - 1, () => {
      const p = P(plane.x, 0.5, plane.z); if (!p) return;
      const a = Math.max(0.1, 0.46 - plane.y * 0.0026);
      c.fillStyle = `rgba(16,44,26,${a})`;
      c.beginPath();
      c.ellipse(p.x, p.y, 16 * p.s, 4.8 * p.s, -plane.bank * 0.4, 0, 7);
      c.fill();
      c.beginPath();
      c.ellipse(p.x, p.y, 4.2 * p.s, 8.5 * p.s, -plane.bank * 0.4, 0, 7);
      c.fill();
    });
    // Spray particles (world-space mist).
    for (const pt of state.particles) {
      const p = P(pt.x, pt.y, pt.z); if (!p) continue;
      add(p.z, () => {
        c.fillStyle = `rgba(246,255,244,${pt.life * 0.48})`;
        c.beginPath(); c.arc(p.x, p.y, Math.max(1.4, pt.r * 1.25 * p.s), 0, 7); c.fill();
        c.fillStyle = `rgba(255,255,255,${pt.life * 0.4})`;
        c.beginPath(); c.arc(p.x, p.y, Math.max(1, pt.r * 0.62 * p.s), 0, 7); c.fill();
      });
    }
    if (state.gateIdx < state.gates.length) state.gates.forEach((g, i) => {
      const p = P(g.x, g.y, g.z); if (!p) return;
      add(p.z, () => this.gate(P, g, i, i === state.gateIdx, i < state.gateIdx, t));
    });

    items.sort((a, b) => b.z - a.z);
    for (const item of items) item.fn();

    this.drawPlane(state, t);
    this.weatherOverlay(state, t);
    // Floating feedback (+GATE / +COVERAGE) rising near the plane.
    c.textAlign = "center";
    for (const f of state.floaters) {
      c.font = "800 25px system-ui, sans-serif";
      c.globalAlpha = Math.min(1, f.life);
      const fx = W / 2 + f.x, fy = H * 0.4 - (1.6 - f.life) * 46 + f.y;
      c.lineWidth = 5.5; c.lineJoin = "round";
      c.strokeStyle = "rgba(10,58,34,0.92)";
      c.strokeText(f.text, fx, fy);
      c.fillStyle = f.color;
      c.fillText(f.text, fx, fy);
      c.globalAlpha = 1;
    }
  }

  runway(P, t) {
    const c = this.ctx;
    const { x, z, length, width } = RUNWAY;
    const quad = (cx, cz, w, d, y, fill) => {
      this.quad3([[cx - w / 2, y, cz - d / 2], [cx + w / 2, y, cz - d / 2],
                  [cx + w / 2, y, cz + d / 2], [cx - w / 2, y, cz + d / 2]], fill);
    };
    quad(REFILL.x, REFILL.z, REFILL.width, REFILL.length, 0.35, "#c9b98a");
    quad(x, z, width + 7, length + 10, 0.3, "#7a7264");
    quad(x, z, width, length, 0.45, "#4a4f55");
    // Threshold piano keys + centreline dashes + edge lines.
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++)
        quad(x + i * 4.4, z + end * (length / 2 - 13), 2.2, 20, 0.6, "#f2f4f4");
    }
    for (let dz = -length / 2 + 34; dz < length / 2 - 30; dz += 26)
      quad(x, z + dz, 1.1, 13, 0.6, "#ffffff");
    quad(x - width / 2 + 0.8, z, 0.9, length, 0.6, "#e8e8e8");
    quad(x + width / 2 - 0.8, z, 0.9, length, 0.6, "#e8e8e8");
    // Runway numbers
    const num = P(x, 0.7, z - length / 2 + 42);
    if (num && num.s > 0.25) {
      c.save(); c.translate(num.x, num.y); c.scale(1, 0.62);
      c.fillStyle = "#ffffff"; c.font = `800 ${Math.max(9, 15 * num.s)}px system-ui`;
      c.textAlign = "center"; c.fillText("09", 0, 0); c.restore();
    }
    // PAPI lights: 2 white 2 red beside the threshold.
    for (let i = 0; i < 4; i++) {
      const p = P(x - width / 2 - 5 - i * 3.4, 1.2, z - length / 2 + 46);
      if (!p) continue;
      c.fillStyle = i < 2 ? "#ffffff" : "#ff3b30";
      c.shadowColor = c.fillStyle; c.shadowBlur = 9;
      c.beginPath(); c.arc(p.x, p.y, Math.max(2, 1.5 * p.s), 0, 7); c.fill();
      c.shadowBlur = 0;
    }
    // Refill rig: tank, pump shed, windsock.
    this.box(P, REFILL.x + 14, REFILL.z - 60, 16, 12, 7, "#e8e2d2", "#7a8a92", 0);
    const tank = P(REFILL.x + 14, 8, REFILL.z - 38);
    if (tank) {
      c.fillStyle = "#f0f3f2";
      c.beginPath(); c.ellipse(tank.x, tank.y, 7 * tank.s, 5.4 * tank.s, 0, 0, 7); c.fill();
      c.fillStyle = "#d84a35"; c.font = `800 ${Math.max(7, 4.4 * tank.s)}px system-ui`;
      c.textAlign = "center"; c.fillText("SPRAY", tank.x, tank.y + 2);
    }
    const sockBase = P(x + width / 2 + 9, 0, z - length / 2 + 30);
    const sockTop = P(x + width / 2 + 9, 11, z - length / 2 + 30);
    if (sockBase && sockTop) {
      c.strokeStyle = "#eef2f2"; c.lineWidth = Math.max(1, 0.7 * sockBase.s);
      c.beginPath(); c.moveTo(sockBase.x, sockBase.y); c.lineTo(sockTop.x, sockTop.y); c.stroke();
      const wave = Math.sin(t * 5) * 0.16;
      c.fillStyle = "#ff7a1e";
      c.beginPath();
      c.moveTo(sockTop.x, sockTop.y);
      c.lineTo(sockTop.x + 9 * sockTop.s, sockTop.y + (1.6 + wave * 4) * sockTop.s);
      c.lineTo(sockTop.x, sockTop.y + 3 * sockTop.s);
      c.closePath(); c.fill();
    }
  }

  landmark(P, lm, t, fogAmt) {
    const c = this.ctx, fog = col => mix(col, "#dcebf2", fogAmt);
    switch (lm.kind) {
      case "barn": this.box(P, lm.x, lm.z, 30, 20, 13, "#c04534", "#8f3527", fogAmt, { barnDoor: true }); break;
      case "silo": {
        const base = P(lm.x, 0, lm.z), top = P(lm.x, 30, lm.z);
        if (!base || !top) break;
        const w = 6.5 * base.s;
        const grad = c.createLinearGradient(base.x - w, 0, base.x + w, 0);
        grad.addColorStop(0, fog("#9fb2ba")); grad.addColorStop(0.45, fog("#e6edef"));
        grad.addColorStop(1, fog("#8fa4ae"));
        c.fillStyle = grad;
        c.fillRect(base.x - w, top.y, w * 2, base.y - top.y);
        c.fillStyle = fog("#c8d4da");
        c.beginPath(); c.ellipse(base.x, top.y, w, w * 0.62, 0, Math.PI, 0); c.fill();
        break;
      }
      case "turbine": this.turbine(P, lm.x, lm.z, t, fogAmt); break;
      case "windmill": {
        const base = P(lm.x, 0, lm.z), hub = P(lm.x, 24, lm.z);
        if (!base || !hub) break;
        c.fillStyle = fog("#e8dcc4");
        c.beginPath();
        c.moveTo(base.x - 6 * base.s, base.y); c.lineTo(base.x + 6 * base.s, base.y);
        c.lineTo(hub.x + 2.4 * hub.s, hub.y); c.lineTo(hub.x - 2.4 * hub.s, hub.y);
        c.closePath(); c.fill();
        c.strokeStyle = fog("#7a5a3a"); c.lineWidth = Math.max(1, 1.4 * hub.s);
        for (let i = 0; i < 4; i++) {
          const a = t * 0.5 + i * Math.PI / 2;
          c.beginPath(); c.moveTo(hub.x, hub.y);
          c.lineTo(hub.x + Math.cos(a) * 15 * hub.s, hub.y + Math.sin(a) * 15 * hub.s); c.stroke();
        }
        break;
      }
      case "tower": {
        const base = P(lm.x, 0, lm.z), top = P(lm.x, 34, lm.z);
        if (!base || !top) break;
        c.strokeStyle = fog("#7d8b92"); c.lineWidth = Math.max(1, 1.3 * base.s);
        for (const sx of [-1, 1]) {
          c.beginPath(); c.moveTo(base.x + sx * 7 * base.s, base.y);
          c.lineTo(top.x + sx * 3.4 * top.s, top.y); c.stroke();
        }
        c.fillStyle = fog("#d84a35");
        c.beginPath(); c.ellipse(top.x, top.y - 5 * top.s, 9.5 * top.s, 7 * top.s, 0, 0, 7); c.fill();
        c.fillStyle = "#ffffff"; c.font = `800 ${Math.max(7, 5.4 * top.s)}px system-ui`;
        c.textAlign = "center"; c.fillText("ACE", top.x, top.y - 3.4 * top.s);
        break;
      }
      case "church": {
        this.box(P, lm.x, lm.z, 18, 30, 12, "#f2ead8", "#8a5a3a", fogAmt);
        const base = P(lm.x, 12, lm.z - 12), tip = P(lm.x, 34, lm.z - 12);
        if (base && tip) {
          c.fillStyle = fog("#5e6a72");
          c.beginPath();
          c.moveTo(base.x - 5.4 * base.s, base.y); c.lineTo(base.x + 5.4 * base.s, base.y);
          c.lineTo(tip.x, tip.y); c.closePath(); c.fill();
        }
        break;
      }
      case "bridge": {
        const a = P(lm.x - 46, 5, lm.z), b = P(lm.x + 46, 5, lm.z);
        if (!a || !b) break;
        c.strokeStyle = fog("#a33f30"); c.lineWidth = Math.max(2, 3.4 * a.s);
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.lineWidth = Math.max(1, 1.1 * a.s);
        for (let i = 0; i <= 6; i++) {
          const px = a.x + (b.x - a.x) * i / 6, py = a.y + (b.y - a.y) * i / 6;
          c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - 6 * a.s); c.stroke();
        }
        c.beginPath(); c.moveTo(a.x, a.y - 6 * a.s); c.lineTo(b.x, b.y - 6 * b.s); c.stroke();
        break;
      }
      default: break; // village + strip draw elsewhere
    }
  }

  // The biplane, rear three-quarter, large in frame. Bank rolls the sprite,
  // pitch lifts the nose, the prop is a translucent blur disc.
  drawPlane(state, t) {
    const { ctx: c, W, H } = this;
    const plane = state.plane;
    const s = H / 720 * 0.93;
    const cx = W / 2, cy = H * 0.605 - plane.pitch * H * 0.055;
    c.save();
    c.translate(cx, cy);
    c.rotate(plane.bank * 0.82);
    c.scale(s, s);

    // Spray mist streaming from the boom (behind everything of the plane).
    if (plane.spraying) {
      // Translucent trail cone first, then the individual mist streaks.
      const cone = c.createLinearGradient(0, 58, 0, 245);
      cone.addColorStop(0, "rgba(242,255,242,0.2)");
      cone.addColorStop(0.55, "rgba(242,255,242,0.09)");
      cone.addColorStop(1, "rgba(242,255,242,0)");
      c.fillStyle = cone;
      c.beginPath();
      c.moveTo(-158, 60); c.lineTo(158, 60); c.lineTo(198, 238); c.lineTo(-198, 238);
      c.closePath(); c.fill();
      for (let i = 0; i < 26; i++) {
        const spread = (i / 25 - 0.5) * 330;
        const wob = Math.sin(t * 22 + i * 1.7) * 7;
        const grad = c.createLinearGradient(spread * 0.72, 58, spread, 230);
        grad.addColorStop(0, "rgba(248,255,248,0.42)");
        grad.addColorStop(1, "rgba(248,255,248,0)");
        c.strokeStyle = grad; c.lineWidth = 8;
        c.beginPath(); c.moveTo(spread * 0.72, 58);
        c.lineTo(spread + wob, 230); c.stroke();
      }
    }

    const yellow = "#ffc61e", yellowD = "#e09a10", red = "#d83a26", redD = "#a82a1a";
    const wing = (y, span, chord, col, colD) => {
      // one wing panel pair with red tips and rib shading
      for (const side of [-1, 1]) {
        const tipX = side * span / 2;
        const wg = c.createLinearGradient(0, y - chord / 2, 0, y + chord / 2);
        wg.addColorStop(0, "#ffe066"); wg.addColorStop(0.45, col); wg.addColorStop(1, colD);
        c.fillStyle = wg;
        c.beginPath();
        c.moveTo(side * 16, y - chord / 2);
        c.lineTo(tipX, y - chord / 2 + 7);
        c.quadraticCurveTo(tipX + side * 9, y, tipX, y + chord / 2 - 4);
        c.lineTo(side * 16, y + chord / 2);
        c.closePath(); c.fill();
        const tg = c.createLinearGradient(0, y - chord / 2, 0, y + chord / 2);
        tg.addColorStop(0, "#e84a30"); tg.addColorStop(1, redD);
        c.fillStyle = tg;
        c.beginPath();
        c.moveTo(side * (span / 2 - 52), y - chord / 2 + 5.4);
        c.lineTo(tipX, y - chord / 2 + 7);
        c.quadraticCurveTo(tipX + side * 9, y, tipX, y + chord / 2 - 4);
        c.lineTo(side * (span / 2 - 52), y + chord / 2 - 1.6);
        c.closePath(); c.fill();
        c.strokeStyle = "rgba(120,70,0,0.35)"; c.lineWidth = 1.4;
        for (let i = 1; i <= 5; i++) {
          const rx = side * (30 + i * (span / 2 - 44) / 6);
          c.beginPath(); c.moveTo(rx, y - chord / 2 + 3); c.lineTo(rx, y + chord / 2 - 2); c.stroke();
        }
        c.fillStyle = "rgba(255,255,255,0.4)"; // sunlit leading edge
        c.fillRect(Math.min(side * 16, tipX), y - chord / 2 + 2.2, Math.abs(tipX) - 16, 3);
        c.fillStyle = colD;
        c.fillRect(Math.min(side * 16, tipX), y + chord / 2 - 4.5, Math.abs(tipX) - 16, 4.5);
      }
    };

    // Tailplane + fin (nearest the camera, drawn first so fuselage overlaps)
    wing(96, 196, 30, yellow, yellowD);
    c.fillStyle = red;
    c.beginPath();
    c.moveTo(-4, 118); c.lineTo(-4, 52); c.quadraticCurveTo(0, 40, 7, 50);
    c.lineTo(10, 118); c.closePath(); c.fill();
    c.fillStyle = "#ffffff"; // fin stripes
    c.fillRect(-4, 62, 14, 6); c.fillRect(-4, 104, 14, 6);
    c.fillStyle = "#ffd84e"; c.fillRect(-4, 72, 14, 4);
    c.fillStyle = "#ffffff"; c.font = "800 17px system-ui"; c.textAlign = "center";
    c.fillText("24", 2, 96);

    // Lower wing + spray boom
    wing(52, 372, 40, yellow, yellowD);
    c.strokeStyle = "#5a646c"; c.lineWidth = 5;
    c.beginPath(); c.moveTo(-168, 74); c.lineTo(168, 74); c.stroke();
    c.fillStyle = "#39424a";
    for (let x = -160; x <= 160; x += 20) c.fillRect(x - 2, 74, 4, 8);

    // Fuselage: tapered body from tail (bottom) to nose (top)
    const body = c.createLinearGradient(-34, 0, 34, 0);
    body.addColorStop(0, yellowD); body.addColorStop(0.42, "#ffd84e");
    body.addColorStop(0.62, yellow); body.addColorStop(1, yellowD);
    c.fillStyle = body;
    c.beginPath();
    c.moveTo(-13, 122);
    c.quadraticCurveTo(-30, 60, -33, 6);
    c.quadraticCurveTo(-34, -52, -24, -88);
    c.quadraticCurveTo(-14, -112, 0, -114);
    c.quadraticCurveTo(14, -112, 24, -88);
    c.quadraticCurveTo(34, -52, 33, 6);
    c.quadraticCurveTo(30, 60, 13, 122);
    c.quadraticCurveTo(0, 130, -13, 122);
    c.closePath(); c.fill();
    // Red cheatline
    c.fillStyle = red;
    c.beginPath();
    c.moveTo(-32, -6); c.quadraticCurveTo(0, 4, 32, -6);
    c.lineTo(31, 12); c.quadraticCurveTo(0, 22, -31, 12);
    c.closePath(); c.fill();

    // Side shadow (right) + sun highlight (left) so the body reads round.
    c.fillStyle = "rgba(140,80,0,0.3)";
    c.beginPath();
    c.moveTo(13, 122); c.quadraticCurveTo(30, 60, 33, 6);
    c.quadraticCurveTo(34, -52, 24, -88); c.quadraticCurveTo(18, -60, 17, 0);
    c.quadraticCurveTo(16, 70, 7, 120); c.closePath(); c.fill();
    c.fillStyle = "rgba(255,255,255,0.34)";
    c.beginPath();
    c.moveTo(-24, -80); c.quadraticCurveTo(-30, -20, -27, 40);
    c.quadraticCurveTo(-23, -10, -19, -72); c.closePath(); c.fill();

    // Upper wing + cabane struts
    wing(-64, 438, 46, yellow, yellowD);
    c.strokeStyle = "#6e4a20"; c.lineWidth = 4.4;
    for (const sx of [-1, 1]) for (const ox of [58, 128]) {
      c.beginPath(); c.moveTo(sx * ox, -44); c.lineTo(sx * (ox - 16), 34); c.stroke();
      c.beginPath(); c.moveTo(sx * ox, -84); c.lineTo(sx * (ox - 10), 34); c.stroke();
    }
    c.fillStyle = "rgba(90,50,0,0.75)"; c.font = "800 21px system-ui";
    c.fillText("ACE-24", -128, -56);
    c.fillText("ACE-24", 128, -56);

    // Cockpit, pilot, scarf
    c.fillStyle = "#3a2c1c";
    c.beginPath(); c.ellipse(0, -26, 21, 27, 0, 0, 7); c.fill();
    c.fillStyle = "#7a4a28"; // leather helmet
    c.beginPath(); c.arc(0, -34, 14.5, 0, 7); c.fill();
    c.fillStyle = "#e8b48c"; // face
    c.beginPath(); c.arc(0, -30, 10.5, 0, 7); c.fill();
    c.fillStyle = "#26303a"; // goggles
    c.fillRect(-11, -38, 22, 6.5);
    c.fillStyle = "#bfe6f7"; c.fillRect(-9.5, -37, 8, 4.4); c.fillRect(1.5, -37, 8, 4.4);
    c.fillStyle = "#2e6e8e"; // teal flying jacket
    c.beginPath(); c.ellipse(0, -8, 17, 11, 0, 0, 7); c.fill();
    c.fillStyle = "#e8b48c"; // chin + grin under the goggles
    c.beginPath(); c.arc(0, -24, 4.6, 0, Math.PI); c.fill();
    c.strokeStyle = red; c.lineWidth = 6.5; c.lineCap = "round"; // fluttering scarf
    c.beginPath(); c.moveTo(8, -16);
    c.quadraticCurveTo(26 + Math.sin(t * 9) * 6, 2, 20 + Math.sin(t * 11) * 9, 26);
    c.stroke();

    // Engine cowling + prop blur
    c.fillStyle = red;
    c.beginPath(); c.ellipse(0, -104, 27, 19, 0, 0, 7); c.fill();
    c.fillStyle = redD;
    c.beginPath(); c.ellipse(0, -104, 19, 12.5, 0, 0, 7); c.fill();
    const propA = t * (26 + plane.throttle * 46);
    c.save(); c.translate(0, -112);
    c.fillStyle = "rgba(40,36,30,0.22)";
    c.beginPath(); c.ellipse(0, 0, 96, 15, 0, 0, 7); c.fill();
    c.strokeStyle = "rgba(40,36,30,0.38)"; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, 0, 96, 15, 0, 0, 7); c.stroke();
    c.fillStyle = "rgba(255,255,255,0.13)";
    c.beginPath(); c.ellipse(0, -3, 70, 8, 0, 0, 7); c.fill();
    c.rotate(Math.sin(propA) * 0.06);
    c.fillStyle = "rgba(52,44,36,0.55)";
    for (const sx of [-1, 1]) {
      c.beginPath();
      c.ellipse(sx * 52, 0, 46, 6.4, sx * 0.05, 0, 7); c.fill();
    }
    c.fillStyle = "#f2f2f2";
    c.beginPath(); c.arc(0, 0, 8.5, 0, 7); c.fill();
    c.fillStyle = red; c.beginPath(); c.arc(0, 0, 4.6, 0, 7); c.fill();
    c.restore();

    // Fixed gear + wheels + exhaust puffs
    c.strokeStyle = "#4a545e"; c.lineWidth = 5;
    for (const sx of [-1, 1]) {
      c.beginPath(); c.moveTo(sx * 18, 34); c.lineTo(sx * 52, 92); c.stroke();
      c.beginPath(); c.moveTo(sx * 30, 58); c.lineTo(sx * 52, 92); c.stroke();
      c.fillStyle = "#22282e";
      c.beginPath(); c.ellipse(sx * 54, 100, 11, 15, 0, 0, 7); c.fill();
      c.fillStyle = "#cfd8dc";
      c.beginPath(); c.arc(sx * 54, 100, 5, 0, 7); c.fill();
    }
    if (plane.throttle > 0.15) {
      for (let i = 0; i < 3; i++) {
        const ph = (t * 2.4 + i / 3) % 1;
        c.fillStyle = `rgba(235,240,242,${0.34 * (1 - ph)})`;
        c.beginPath();
        c.arc(30 + ph * 26, -78 + ph * 58, 4 + ph * 10, 0, 7); c.fill();
      }
    }
    c.restore();
  }

  weatherOverlay(state, t) {
    const { ctx: c, W, H } = this;
    const id = state.weather.id;
    if (id === "mist") {
      const g = c.createLinearGradient(0, H * 0.3, 0, H);
      g.addColorStop(0, "rgba(232,240,242,0.34)");
      g.addColorStop(1, "rgba(232,240,242,0.05)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (id === "haze") {
      c.fillStyle = "rgba(246,205,120,0.13)"; c.fillRect(0, 0, W, H);
    } else if (id === "rain") {
      c.fillStyle = "rgba(150,175,195,0.16)"; c.fillRect(0, 0, W, H);
      c.strokeStyle = "rgba(230,242,250,0.55)"; c.lineWidth = 1.4;
      c.beginPath();
      for (let i = 0; i < 130; i++) {
        const x = ((i * 173 + t * 620) % (W + 80)) - 40;
        const y = ((i * 291 + t * 980) % (H + 60)) - 30;
        c.moveTo(x, y); c.lineTo(x - 7, y + 22);
      }
      c.stroke();
    }
    // Gentle vignette for depth.
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.05);
    v.addColorStop(0, "rgba(10,40,70,0)");
    v.addColorStop(1, "rgba(10,40,70,0.20)");
    c.fillStyle = v; c.fillRect(0, 0, W, H);
  }
}

// Lit instrument cluster: airspeed, artificial horizon, altimeter.
export function drawInstruments(canvas, plane) {
  const c = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;
  c.clearRect(0, 0, W, H);
  const dial = (x, y, r, label) => {
    c.fillStyle = "#141a20";
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.strokeStyle = "#8fa4ae"; c.lineWidth = 2.4;
    c.beginPath(); c.arc(x, y, r - 1.4, 0, 7); c.stroke();
    c.fillStyle = "#ffd84e"; c.font = "700 10px system-ui";
    c.textAlign = "center"; c.fillText(label, x, y + r - 9);
  };
  const needle = (x, y, r, angle, col = "#ff5347") => {
    c.strokeStyle = col; c.lineWidth = 3; c.lineCap = "round";
    c.beginPath(); c.moveTo(x, y);
    c.lineTo(x + Math.sin(angle) * (r - 9), y - Math.cos(angle) * (r - 9)); c.stroke();
    c.fillStyle = "#e8eef2"; c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill();
  };
  const ticks = (x, y, r, n, fmt) => {
    c.fillStyle = "#e8eef2"; c.font = "700 10.5px system-ui"; c.textAlign = "center";
    for (let i = 0; i <= n; i++) {
      const a = -2.35 + (i / n) * 4.7;
      c.fillText(fmt(i), x + Math.sin(a) * (r - 15), y - Math.cos(a) * (r - 15) + 3.5);
    }
  };
  const y = H / 2, r = H / 2 - 5;
  // Airspeed (knots)
  dial(r + 4, y, r, "KNOTS"); ticks(r + 4, y, r, 6, i => String(i * 30));
  needle(r + 4, y, r, -2.35 + Math.min(1, plane.speed * 1.94 / 180) * 4.7);
  // Artificial horizon
  const hx = W / 2;
  dial(hx, y, r, "HORIZON");
  c.save();
  c.beginPath(); c.arc(hx, y, r - 4, 0, 7); c.clip();
  c.translate(hx, y); c.rotate(-plane.bank);
  c.fillStyle = "#3d8fc4"; c.fillRect(-r, -r - plane.pitch * 46, r * 2, r + plane.pitch * 46);
  c.fillStyle = "#8a6a42"; c.fillRect(-r, -plane.pitch * 46, r * 2, r);
  c.fillStyle = "#ffffff"; c.fillRect(-r, -plane.pitch * 46 - 1.2, r * 2, 2.4);
  c.restore();
  c.strokeStyle = "#ffd84e"; c.lineWidth = 3.4; c.lineCap = "round";
  c.beginPath();
  c.moveTo(hx - 24, y); c.lineTo(hx - 8, y); c.lineTo(hx, y + 6);
  c.lineTo(hx + 8, y); c.lineTo(hx + 24, y); c.stroke();
  // Altimeter (feet x100)
  const ax = W - r - 4;
  dial(ax, y, r, "ALT ×100FT"); ticks(ax, y, r, 9, i => String(i));
  needle(ax, y, r, (plane.y * 3.28 / 1000) * Math.PI * 2);
  needle(ax, y, r * 0.62, (plane.y * 3.28 / 10000) * Math.PI * 2, "#ffd84e");
}
