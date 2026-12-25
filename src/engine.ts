const stocks = [
  // Name roots, warmth, contrast, saturation, black lift, shadow and highlight colour
  [
    "Aster",
    0.057,
    0.22,
    1.09,
    0.033,
    [-0.015, 0.009, 0.028],
    [0.032, 0.012, -0.039],
  ],
  [
    "Cirrus",
    -0.036,
    0.47,
    1.18,
    0.008,
    [-0.036, 0.006, 0.056],
    [0.025, 0.003, 0.008],
  ],
  [
    "Vesper",
    -0.008,
    0.19,
    0.77,
    0.048,
    [-0.05, 0.028, 0.034],
    [0.052, 0.018, -0.028],
  ],
  [
    "Solenne",
    0.03,
    -0.09,
    0.82,
    0.102,
    [0.042, -0.011, 0.016],
    [0.043, 0.021, -0.043],
  ],
  ["Brenne", 0, 0.63, 0, 0.014, [0, 0, 0], [0, 0, 0]],
  [
    "Tindra",
    0.012,
    0.33,
    1.04,
    0.025,
    [-0.028, 0.036, 0.073],
    [0.055, 0.028, -0.076],
  ],
] as const;
const variants = [
  ["Alba", "Marea", "Solen", "Sorrel", "Ambra"],
  ["Nival", "Serein", "Boreal", "Arden", "Glace"],
  ["Selene", "Orsa", "Luma", "Caelum", "Talis"],
  ["Oriel", "Ecru", "Sola", "Brume", "Elio"],
  ["Sable", "Cinder", "Nocte", "Slate", "Ferrum"],
  ["Talus", "Lyra", "Orionne", "Vireo", "Calyx"],
];
/** What each family is, in plain words. Shown under the print. */
export const families = [
  {
    kind: "Portrait colour",
    text: "Warm, forgiving colour negative. Soft contrast, golden highlights and gentle skin tones.",
    swatch: ["#f6c28b", "#d9825b", "#5b6f8a"],
  },
  {
    kind: "Slide film",
    text: "Crisp and cool, like projected slides. Deep blues, punchy contrast and clean whites.",
    swatch: ["#cfe6f2", "#3d7fb8", "#14213d"],
  },
  {
    kind: "Cinema stock",
    text: "Muted motion-picture colour. Teal shadows, amber highlights and a quiet palette.",
    swatch: ["#e8c38e", "#6f8f8a", "#1f3a3d"],
  },
  {
    kind: "Faded print",
    text: "An old print found in a drawer. Lifted blacks, creamy tones and sun-bleached colour.",
    swatch: ["#f3e3c7", "#d6a99a", "#8a9aa3"],
  },
  {
    kind: "Black & white",
    text: "Classic silver gelatin. Deep blacks, bright whites and honest, visible grain.",
    swatch: ["#f2f2f2", "#8c8c8c", "#1a1a1a"],
  },
  {
    kind: "Golden hour",
    text: "Vivid travel colour. Blue shadows, glowing light and rich, saturated tones.",
    swatch: ["#ffd27a", "#f0753a", "#2b4c8c"],
  },
] as const;
/** Film shoulder strength per family: how gently highlights roll off. */
const shoulders = [0.8, 0.45, 0.7, 0.9, 0.55, 0.65];
export const frames = ["clean", "35mm", "120", "instant"] as const;
export function generator(seed: number) {
  return () => {
    let z = (seed = (seed + 0x6d2b79f5) >>> 0);
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}
export function develop(seed: number) {
  const random = generator(seed);
  const between = (a: number, b: number) => a + (b - a) * random();
  const pick = <T>(values: readonly T[]) =>
    values[Math.floor(random() * values.length)];
  const family = Math.floor(random() * stocks.length);
  const [base, temp, slope, chroma, lift, shadows, lights] = stocks[family];
  const iso = pick([100, 200, 200, 400, 400, 800, 1600, 3200]);
  const name = pick([base, ...variants[family]]);
  const stop = Math.log2(iso / 100);
  return {
    seed,
    family,
    name,
    iso,
    frame: pick(frames),
    frameNo: 1 + Math.floor(random() * 36),
    warmth: chroma ? temp + between(-0.025, 0.025) : 0,
    contrast: slope + between(-0.12, 0.13),
    saturation: chroma ? chroma + between(-0.09, 0.09) : 0,
    toe: lift * between(0.7, 1.3),
    gamma: between(0.93, 1.08),
    shadows: shadows.map((v) => v * between(0.73, 1.24)),
    lights: lights.map((v) => v * between(0.74, 1.25)),
    grain: (0.041 + stop * 0.015) * between(0.85, 1.15),
    size: 1.04 + stop * 0.34,
    halo: between(0.065, 0.21),
    vignette: between(0.07, 0.23),
    leak: random() < 0.58 ? between(0.09, 0.38) : 0,
    side: Math.floor(random() * 4),
    burn: random() < 0.18 ? between(0.25, 0.58) : 0,
    spot: random(),
    code: seed.toString(36).padStart(6, "0"),
    shoulder: shoulders[family],
  };
}
/** Plain-language description of a generated look. */
export function describe(look: ReturnType<typeof develop>) {
  const family = families[look.family];
  const tags = [
    "ISO " + look.iso,
    look.iso >= 1600
      ? "Heavy grain"
      : look.iso >= 400
        ? "Visible grain"
        : "Fine grain",
  ];
  if (look.halo > 0.15) tags.push("Halation glow");
  if (look.leak) tags.push("Light leak");
  if (look.burn) tags.push("Edge burn");
  if (look.toe > 0.06) tags.push("Lifted blacks");
  return { kind: family.kind, text: family.text, tags };
}
export type Look = ReturnType<typeof develop>;
