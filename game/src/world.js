// Patchwork Ace — deterministic valley construction. A seeded RNG lays the
// background patchwork, tree lines, village houses and clouds once, so every
// visit (and every screenshot) sees the same valley for a given ?seed=.

import { CROPS, FARMS, LANDMARKS, farmCentre } from "./data.js";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PATCH = ["#69b84c", "#8fce4e", "#e8c33e", "#d9a83a", "#4fae5e", "#a8d45a",
               "#e2b84b", "#5cb85e", "#c9d64e", "#7fbf3a", "#f0d24e", "#3e9e63"];

// Background patchwork: jittered grid quads filling the valley floor, leaving
// the 24 farm fields (drawn on top, with crop rows) to read as the big blocks.
export function buildPatchwork(rng) {
  const quads = [];
  const cell = 175, span = 1400;
  for (let gx = -span; gx < span; gx += cell) {
    for (let gz = -span; gz < span; gz += cell) {
      const jx = (rng() - 0.5) * 36, jz = (rng() - 0.5) * 36;
      quads.push({
        x: gx + cell / 2 + jx, z: gz + cell / 2 + jz,
        w: cell + 14, d: cell + 14,
        color: PATCH[Math.floor(rng() * PATCH.length)],
        rows: rng() < 0.55, rowAngle: rng() < 0.5 ? 0 : 1,
      });
    }
  }
  return quads;
}

// The 24 farm fields as renderable quads with crop colour + row direction.
export function buildFarmFields() {
  return FARMS.map((farm, i) => {
    const c = farmCentre(farm), crop = CROPS[farm.crop];
    return { farm: i, x: c.x, z: c.z, w: farm.w, d: farm.d,
             color: crop.color, row: crop.row, spray: crop.spray, rowAngle: i % 2 };
  });
}

// River: a lazy S-curve of segments running south to north-east.
export function buildRiver() {
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    pts.push({ x: -260 + Math.sin(t * 5.2) * 240 + t * 620, z: -1250 + t * 2500 });
  }
  return pts;
}

// Roads: one east-west, one north-south past the strip, plus farm tracks.
export function buildRoads() {
  return [
    { x1: -1250, z1: -235, x2: 1250, z2: -235, w: 13 },
    { x1: 95, z1: -1250, x2: 95, z2: 1250, w: 13 },
    { x1: -1250, z1: 430, x2: 1250, z2: 430, w: 11 },
    { x1: -560, z1: -1250, x2: -560, z2: 1250, w: 10 },
    { x1: 620, z1: -235, x2: 620, z2: 430, w: 10 },
  ];
}

// Trees along field edges and the river; village houses; scattered hay bales.
export function buildScenery(rng) {
  const trees = [], houses = [], bales = [];
  for (const farm of FARMS) {
    const c = farmCentre(farm);
    const n = 5 + Math.floor(rng() * 5);
    for (let i = 0; i < n; i++) {
      const side = Math.floor(rng() * 4);
      const t = rng() - 0.5;
      trees.push({
        x: c.x + (side < 2 ? t * farm.w : (side === 2 ? -1 : 1) * (farm.w / 2 + 9)),
        z: c.z + (side < 2 ? (side === 0 ? -1 : 1) * (farm.d / 2 + 9) : t * farm.d),
        s: 0.8 + rng() * 0.7, hue: rng(),
      });
    }
    if (farm.crop === "wheat" || farm.crop === "barley" || farm.crop === "oats") {
      for (let i = 0; i < 6; i++) {
        bales.push({ x: c.x + (rng() - 0.5) * (farm.w - 50),
                     z: c.z + (rng() - 0.5) * (farm.d - 50), r: 2.6 + rng() });
      }
    }
  }
  for (let i = 0; i < 46; i++) { // riverbank trees
    const t = rng();
    trees.push({ x: -260 + Math.sin(t * 5.2) * 240 + t * 620 + (rng() - 0.5) * 60,
                 z: -1250 + t * 2500, s: 0.9 + rng() * 0.8, hue: rng() });
  }
  for (let i = 0; i < 26; i++) { // Wrenford village
    houses.push({ x: 620 + (rng() - 0.5) * 190, z: 120 + (rng() - 0.5) * 150,
                  w: 13 + rng() * 9, d: 11 + rng() * 7, h: 7 + rng() * 5,
                  wall: ["#f4ead8", "#e8d8bc", "#f7f2e4", "#e2cfae"][i % 4],
                  roof: ["#b04a38", "#8a5a3a", "#a83e32", "#6e7a82"][i % 4] });
  }
  return { trees, houses, bales };
}

export function buildClouds(rng) {
  const clouds = [];
  for (let i = 0; i < 42; i++) {
    clouds.push({ x: (rng() - 0.5) * 3600, z: (rng() - 0.5) * 3600,
                  y: 300 + rng() * 190, s: 60 + rng() * 130, puff: 3 + Math.floor(rng() * 3) });
  }
  return clouds;
}

// Distant hill ring so the horizon is never empty.
export function buildHills(rng) {
  const hills = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rng() * 0.12;
    hills.push({ x: Math.sin(a) * 1750, z: Math.cos(a) * 1750,
                 r: 330 + rng() * 320, h: 130 + rng() * 170,
                 color: i % 3 ? "#5d9e63" : "#4c8a5e" });
  }
  return hills;
}

// 8 spray gates looped around a contract's farm field, altitudes stepping
// between low spray passes and higher repositioning legs.
export function contractGates(contract) {
  const farm = FARMS[contract.farm], c = farmCentre(farm);
  const gates = [];
  const rx = farm.w / 2 + 95, rz = farm.d / 2 + 95;
  for (let i = 0; i < contract.gates; i++) {
    const a = Math.PI + (i / contract.gates) * Math.PI * 2; // start south-west
    gates.push({
      x: c.x + Math.sin(a) * rx, z: c.z + Math.cos(a) * rz,
      y: [52, 40, 66, 44, 58, 40, 70, 48][i], r: 21,
    });
  }
  return gates;
}

export function buildWorld(seed) {
  const rng = mulberry32(seed);
  return {
    patchwork: buildPatchwork(rng),
    fields: buildFarmFields(),
    river: buildRiver(),
    roads: buildRoads(),
    ...buildScenery(rng),
    clouds: buildClouds(rng),
    hills: buildHills(rng),
    landmarks: LANDMARKS,
  };
}
