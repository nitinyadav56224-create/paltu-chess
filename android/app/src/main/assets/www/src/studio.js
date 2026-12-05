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
  environments: [
    { id: "warm_studio", name: "Warm Wood Lounge", bg: "#1c140e", floor: "#2c1e14" },
    { id: "deep_arena", name: "Obsidian Gallery", bg: "#0a0d14", floor: "#141821" },
    { id: "daylight", name: "Sunlit Stone", bg: "#26221f", floor: "#3a3531" }
  ]
};

export const DEFAULT_COSMETICS = {
  pieceSkin: "blender_wood",
  baseStyle: "wooden_base",
  whiteColor: "oak",
  blackColor: "walnut",
  boardTheme: "classic_wood",
  environment: "warm_studio",
  customLight: "#f5f5f4",
  customDark: "#1c1917",
  customRim: "#0369a1",
  customWhiteHex: "#fef3c7",
  customBlackHex: "#18181b"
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
