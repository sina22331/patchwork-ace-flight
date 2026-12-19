// Patchwork Ace — valley data: 24 named farms, 12 crop contracts (96 spray
// gates in total), 6 weathers and 18 landmarks. Every count in the title is
// a real array here, and the contract board renders straight from this file.

export const CROPS = {
  wheat:   { name: "Wheat",    color: "#e8b93e", row: "#c9972a", spray: "#fff3c4" },
  barley:  { name: "Barley",   color: "#d9c25a", row: "#b39a3e", spray: "#fff8d0" },
  canola:  { name: "Canola",   color: "#f2d81e", row: "#cdb40f", spray: "#fffbc0" },
  clover:  { name: "Clover",   color: "#4fae4a", row: "#39853a", spray: "#d8ffd0" },
  alfalfa: { name: "Alfalfa",  color: "#63b84e", row: "#478f38", spray: "#e2ffd4" },
  maize:   { name: "Maize",    color: "#7fbf3a", row: "#5d9429", spray: "#ecffd0" },
  lavender:{ name: "Lavender", color: "#9a7fd4", row: "#7a5fb8", spray: "#efe6ff" },
  poppy:   { name: "Poppies",  color: "#d94f4f", row: "#b03a3a", spray: "#ffe0d8" },
  sunflower:{name: "Sunflower",color: "#f0a51e", row: "#c47f10", spray: "#fff0c0" },
  beet:    { name: "Sugar beet",color:"#3e9e63", row: "#2c7a4a", spray: "#d4ffe2" },
  oats:    { name: "Oats",     color: "#d8b96a", row: "#b39245", spray: "#fff4d4" },
  pea:     { name: "Field peas",color:"#58b368", row: "#3f8f4e", spray: "#dcffe0" },
};

// 24 farms on a 6 x 4 valley grid. x/z = field centre, w/d = field size in
// metres, acres is the board figure, barn = barn corner offset sign.
const F = (name, crop, acres, gx, gz, w, d) => ({ name, crop, acres, gx, gz, w, d });
export const FARMS = [
  F("Hollowbrook", "wheat",    142, 0, 0, 300, 210), F("Marigold Flats", "canola", 118, 1, 0, 270, 200),
  F("Ternwick", "clover",      96,  2, 0, 250, 190), F("Ambercombe", "barley",    164, 3, 0, 320, 220),
  F("Larkspur", "lavender",    88,  4, 0, 240, 180), F("Dunmore", "oats",         131, 5, 0, 290, 205),
  F("Puddleford", "beet",      107, 0, 1, 260, 195), F("Sunhill", "sunflower",   154, 1, 1, 310, 215),
  F("Fernholt", "alfalfa",     99,  2, 1, 255, 190), F("Copperfield", "maize",   176, 3, 1, 330, 230),
  F("Wren's Acre", "pea",      84,  4, 1, 235, 175), F("Gorsebank", "wheat",     139, 5, 1, 295, 210),
  F("Millrace", "barley",      121, 0, 2, 275, 200), F("Poppygate", "poppy",     92,  1, 2, 245, 185),
  F("Highclere", "canola",     148, 2, 2, 305, 215), F("Stonyford", "clover",    103, 3, 2, 260, 195),
  F("Bramblewick", "lavender", 90,  4, 2, 240, 180), F("Otterbourne", "maize",   167, 5, 2, 325, 225),
  F("Kestrel Rise", "oats",    126, 0, 3, 280, 205), F("Thistledown", "pea",     87,  1, 3, 238, 178),
  F("Goldfinch", "sunflower",  158, 2, 3, 315, 220), F("Rookery", "beet",        112, 3, 3, 268, 198),
  F("Wallowmere", "alfalfa",   101, 4, 3, 252, 188), F("Farthing", "wheat",      145, 5, 3, 302, 212),
];

// Farm world centres: valley spans x,z in [-1050, 1050].
export function farmCentre(farm) {
  return { x: -875 + farm.gx * 350, z: -640 + farm.gz * 430 };
}

// 6 weathers. wind = steady drift m/s, gust = turbulence amplitude,
// fog = how fast distance fades, tint = sky wash.
export const WEATHERS = [
  { id: "clear",    name: "Clear & calm",   icon: "☀", wind: 1.5, gust: 0.2, fog: 0.00016, tint: null,      note: "Textbook spraying weather." },
  { id: "crosswind",name: "Crosswind",      icon: "≋", wind: 7.0, gust: 0.6, fog: 0.00018, tint: null,      note: "Steady push from the west — crab into it." },
  { id: "thermal",  name: "Thermal gusts",  icon: "♨", wind: 3.0, gust: 2.6, fog: 0.00015, tint: null,      note: "Bumpy lift over the dark fields." },
  { id: "mist",     name: "Morning mist",   icon: "☁", wind: 1.0, gust: 0.1, fog: 0.00085, tint: "#dfe9ee", note: "Gates appear late. Trust the beacon." },
  { id: "rain",     name: "Rain shower",    icon: "☂", wind: 4.5, gust: 1.2, fog: 0.00055, tint: "#b9c8d4", note: "Wet wings, slick turns, half the view." },
  { id: "haze",     name: "Golden haze",    icon: "✦", wind: 2.5, gust: 0.4, fog: 0.00038, tint: "#f6dfae", note: "Low sun glare on the westbound legs." },
];

// 12 contracts, 8 spray gates each = 96 gates. day = season day on the board.
const C = (farm, weather, target, par, payout, day) => ({ farm, weather, target, par, payout, day, gates: 8 });
export const CONTRACTS = [
  C(7,  0, 55, 150, 420, 3),   C(0,  0, 60, 150, 460, 4),   C(14, 1, 60, 145, 540, 6),
  C(4,  5, 65, 140, 600, 8),   C(9,  2, 65, 140, 680, 10),  C(13, 3, 70, 150, 760, 12),
  C(20, 1, 70, 135, 840, 14),  C(2,  4, 70, 150, 920, 16),  C(16, 2, 75, 135, 1020, 18),
  C(11, 5, 75, 130, 1140, 21), C(17, 3, 80, 145, 1280, 24), C(3,  4, 85, 140, 1500, 27),
];

// 18 landmarks the pilot navigates by (and must not hit).
export const LANDMARKS = [
  { name: "Kestrel water tower", kind: "tower",   x: -120, z: -560 },
  { name: "Millrace bridge",     kind: "bridge",  x: 210,  z: -180 },
  { name: "Ternwick turbines",   kind: "turbine", x: -420, z: -640 },
  { name: "Ternwick turbines",   kind: "turbine", x: -300, z: -700 },
  { name: "Ternwick turbines",   kind: "turbine", x: -540, z: -580 },
  { name: "Ambercombe silos",    kind: "silo",    x: 430,  z: -600 },
  { name: "Ambercombe silos",    kind: "silo",    x: 475,  z: -600 },
  { name: "Hollowbrook barn",    kind: "barn",    x: -760, z: -520 },
  { name: "Sunhill barn",        kind: "barn",    x: -400, z: -90 },
  { name: "Copperfield barn",    kind: "barn",    x: 300,  z: -60 },
  { name: "Goldfinch barn",      kind: "barn",    x: 90,   z: 800 },
  { name: "Otterbourne barn",    kind: "barn",    x: 760,  z: 330 },
  { name: "Village of Wrenford", kind: "village", x: 620,  z: 120 },
  { name: "Wrenford church",     kind: "church",  x: 655,  z: 165 },
  { name: "Rookery windmill",    kind: "windmill",x: 520,  z: 640 },
  { name: "Farthing turbines",   kind: "turbine", x: 830,  z: 700 },
  { name: "Farthing turbines",   kind: "turbine", x: 720,  z: 780 },
  { name: "Patchwork strip",     kind: "strip",   x: 0,    z: -880 },
];

export const RUNWAY = { x: 0, z: -880, length: 340, width: 26, heading: 0 };
export const REFILL = { x: 46, z: -880, length: 300, width: 18 };
export const WORLD = 1150; // soft boundary radius from valley centre

export const RADIO = {
  start: ["Tower: wind light, strip is yours, Ace.",
          "Tower: gates lit in order — follow the beacon."],
  gate:  ["Tower: gate clean. Next beacon lit.", "Tower: through the ring, nice line."],
  spray: ["Tower: coverage climbing, keep her low.", "Tower: that pass painted beautifully."],
  lowTank: ["Tower: tank near dry — refill east of the strip."],
  done:  ["Tower: contract done. Bring her home."],
  crash: ["Tower: we saw that. Shake it off, Ace."],
};
