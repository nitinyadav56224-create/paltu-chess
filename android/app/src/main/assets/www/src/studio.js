// PALTU! Chess Universe — Design Studio v2 (Cosmetic Only — strictly isolated from Physics parameters)

export const STUDIO_OPTIONS = {
  pieceSkins: [
    { id: "blender_wood", name: "Carved Wood (Blender)", geom: "blender", finish: "wood" },
    { id: "blender_gold", name: "Royal Gold & Obsidian", geom: "blender", finish: "metallic" },
    { id: "blender_crystal", name: "Crystal Glass", geom: "blender", finish: "crystal" },
    { id: "blender", name: "Tournament Matte", geom: "blender", finish: "matte" },
    { id: "modern", name: "Futuristic Cylinder", geom: "modern", finish: "metallic" }
  ],
  baseStyles: [
    { id: "classic_ring", name: "Classic Ring" },
    { id: "gold_ring", name: "Gold Ring" },
    { id: "wooden_base", name: "Wooden Base" },
    { id: "marble_base", name: "Marble Base" },
    { id: "neon_glow", name: "Neon Glow" },
    { id: "crystal_base", name: "Crystal Base" },
    { id: "no_base", name: "No Base" }
  ],
  teamColors: {
    w: [
      { id: "ivory", name: "Ivory Cream", hex: "#fef3c7", accent: "#15803d" },
      { id: "gold", name: "Royal Gold", hex: "#facc15", accent: "#78350f" },
      { id: "marble", name: "White Marble", hex: "#f8fafc", accent: "#0284c7" },
      { id: "oak", name: "Warm Maple", hex: "#e7c697", accent: "#78350f" },
      { id: "ice", name: "Crystal Silver", hex: "#e0f2fe", accent: "#38bdf8" }
    ],
    b: [
      { id: "ebony", name: "Ebony Charcoal", hex: "#18181b", accent: "#d97706" },
      { id: "walnut", name: "Dark Walnut", hex: "#5c3317", accent: "#d97706" },
      { id: "obsidian", name: "Obsidian Gold", hex: "#09090b", accent: "#facc15" },
      { id: "emerald", name: "Emerald Jade", hex: "#064e3b", accent: "#6ee7b7" },
      { id: "crimson", name: "Ruby Crimson", hex: "#7f1d1d", accent: "#fca5a5" }
    ]
  },
  boardThemes: [
    { id: "classic_wood", name: "Classic Wooden", light: "#e7c697", dark: "#5c3317", rim: "#3f200d", tex: "wood" },
    { id: "emerald_marble", name: "Emerald Green", light: "#ecfdf5", dark: "#065f46", rim: "#064e3b", tex: "marble" },
    { id: "royal_gold", name: "Royal Gold", light: "#fef9c3", dark: "#18181b", rim: "#ca8a04", tex: "marble" },
    { id: "black_marble", name: "Black Marble", light: "#cbd5e1", dark: "#09090b", rim: "#27272a", tex: "marble" },
    { id: "white_marble", name: "White Marble", light: "#ffffff", dark: "#64748b", rim: "#94a3b8", tex: "marble" },
    { id: "dark_glass", name: "Dark Glass", light: "#94a3b8", dark: "#0f172a", rim: "#1e293b", tex: "glass" },
    { id: "carbon_fiber", name: "Carbon Fiber", light: "#3f3f46", dark: "#09090b", rim: "#18181b", tex: "carbon" },
    { id: "cyber_neon", name: "Cyber Neon", light: "#1e293b", dark: "#020617", rim: "#06b6d4", tex: "neon" },
    { id: "classic_blue", name: "Tournament Blue", light: "#f5f5f4", dark: "#1c1917", rim: "#0369a1", tex: "matte" },
    { id: "custom", name: "Custom Colors", light: "#f5f5f4", dark: "#1c1917", rim: "#0369a1", tex: "matte" }
  ],
  tableProps: [
    { id: "lounge", name: "Luxury Table & Chairs" },
    { id: "tournament", name: "Tournament Hall + Clock" },
    { id: "cyber_lounge", name: "Neon Gaming Table" },
    { id: "minimal", name: "Board Only (Minimal)" }
  ],
  environments: [
    { id: "warm_studio", name: "Warm Wood Lounge", bg: "#1a110b", top: "#452715", floor: "#3a2415", tex: "wood", accent: "#f59e0b", stars: false, grid: false },
    { id: "palace_hall", name: "Grand Palace Hall", bg: "#0b1120", top: "#1e3a8a", floor: "#1e293b", tex: "marble", accent: "#facc15", stars: false, grid: false },
    { id: "cyber_arena", name: "Cyber Neon Grid", bg: "#040714", top: "#0f172a", floor: "#090d16", tex: "matte", accent: "#06b6d4", stars: true, grid: true },
    { id: "emerald_garden", name: "Emerald Terrace", bg: "#051b14", top: "#064e3b", floor: "#1b3328", tex: "marble", accent: "#34d399", stars: false, grid: false },
    { id: "starry_cosmos", name: "Starry Night Sky", bg: "#03040c", top: "#1e1b4b", floor: "#111827", tex: "matte", accent: "#a855f7", stars: true, grid: false },
    { id: "custom", name: "Custom Backdrop", bg: "#1c140e", top: "#3b2618", floor: "#2c1e14", tex: "wood", accent: "#38bdf8", stars: false, grid: false }
  ]
};

export const DEFAULT_COSMETICS = {
  pieceSkin: "blender_wood",
  baseStyle: "wooden_base",
  whiteColor: "oak",
  blackColor: "walnut",
  boardTheme: "classic_wood",
  environment: "warm_studio",
  tableProp: "lounge",
  customLight: "#f5f5f4",
  customDark: "#1c1917",
  customRim: "#0369a1",
  customWhiteHex: "#fef3c7",
  customBlackHex: "#18181b",
  customEnvBg: "#1c140e",
  customEnvFloor: "#3b2618"
};

export function loadCosmetics() {
  try {
    const raw = localStorage.getItem("paltu_cosmetics_v2");
    return raw ? { ...DEFAULT_COSMETICS, ...JSON.parse(raw) } : { ...DEFAULT_COSMETICS };
  } catch {
    return { ...DEFAULT_COSMETICS };
  }
}

export function saveCosmetics(cfg) {
  try { localStorage.setItem("paltu_cosmetics_v2", JSON.stringify(cfg)); } catch {}
}

export function loadPresets() {
  try {
    const raw = localStorage.getItem("paltu_presets_v2");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function savePreset(name, cfg) {
  const list = loadPresets().filter((p) => p.name !== name);
  list.unshift({ name, cfg: { ...cfg }, savedAt: new Date().toISOString() });
  const trimmed = list.slice(0, 8);
  try { localStorage.setItem("paltu_presets_v2", JSON.stringify(trimmed)); } catch {}
  return trimmed;
}
