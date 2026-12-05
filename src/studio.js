// PALTU! Chess Universe — Design Studio (Cosmetic Only — strictly isolated from Physics parameters)

export const STUDIO_OPTIONS = {
  pieceSkins: [
    { id: "blender", name: "Blender Sculpted (.glb)" },
    { id: "staunton", name: "Classic Staunton" },
    { id: "modern", name: "Modern Cylinder" },
    { id: "royal", name: "Royal Crown" }
  ],
  teamColors: {
    w: [
      { id: "ivory", name: "Ivory Cream", hex: 0xfef3c7, accent: 0x15803d },
      { id: "marble", name: "Pure Marble", hex: 0xf8fafc, accent: 0x0284c7 },
      { id: "gold", name: "Imperial Gold", hex: 0xfde047, accent: 0x92400e },
      { id: "ice", name: "Glacier Ice", hex: 0xbae6fd, accent: 0x0369a1 }
    ],
    b: [
      { id: "ebony", name: "Ebony Charcoal", hex: 0x18181b, accent: 0xd97706 },
      { id: "navy", name: "Midnight Navy", hex: 0x0f172a, accent: 0x38bdf8 },
      { id: "crimson", name: "Ruby Crimson", hex: 0x7f1d1d, accent: 0xfca5a5 },
      { id: "emerald", name: "Jade Emerald", hex: 0x064e3b, accent: 0x6ee7b7 }
    ]
  },
  boardThemes: [
    { id: "classic_blue", name: "Tournament Blue", light: 0xf5f5f4, dark: 0x1c1917, rim: 0x0369a1 },
    { id: "royal_wood", name: "Royal Walnut", light: 0xfde68a, dark: 0x78350f, rim: 0x451a03 },
    { id: "navy_gold", name: "Grandmaster Navy", light: 0xe2e8f0, dark: 0x1e293b, rim: 0xd97706 },
    { id: "cyber_neon", name: "Cyber Arena", light: 0x334155, dark: 0x09090b, rim: 0x0ea5e9 }
  ],
  environments: [
    { id: "warm_studio", name: "Warm Studio", bg: 0x1f1a17, floor: 0x2a231e },
    { id: "deep_navy", name: "Deep Arena", bg: 0x0a1022, floor: 0x111827 },
    { id: "daylight", name: "Daylight Stone", bg: 0x292524, floor: 0x3f3a36 }
  ]
};

export const DEFAULT_COSMETICS = {
  pieceSkin: "blender",
  whiteColor: "ivory",
  blackColor: "ebony",
  boardTheme: "classic_blue",
  environment: "warm_studio"
};

export function loadCosmetics() {
  try {
    const raw = localStorage.getItem("paltu_cosmetics_v1");
    return raw ? { ...DEFAULT_COSMETICS, ...JSON.parse(raw) } : { ...DEFAULT_COSMETICS };
  } catch {
    return { ...DEFAULT_COSMETICS };
  }
}

export function saveCosmetics(cfg) {
  try { localStorage.setItem("paltu_cosmetics_v1", JSON.stringify(cfg)); } catch {}
}

export function loadPresets() {
  try {
    const raw = localStorage.getItem("paltu_presets_v1");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function savePreset(name, cfg) {
  const list = loadPresets().filter((p) => p.name !== name);
  list.unshift({ name, cfg: { ...cfg }, savedAt: new Date().toISOString() });
  const trimmed = list.slice(0, 6);
  try { localStorage.setItem("paltu_presets_v1", JSON.stringify(trimmed)); } catch {}
  return trimmed;
}
