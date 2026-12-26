/**
 * Film stocks. Each one is a colour recipe inspired by a classic film, not an
 * official emulation. Colour is built the way film builds it:
 *
 * - `mix`: dye crosstalk between channels (rows: output R, G, B), in linear light.
 * - `curve`: contrast of each channel's S-curve, in stops. Unequal values give
 *   film's colour crossover (for example warm highlights over cooler shadows).
 * - `lift` / `gain`: the colour of the blacks and of the paper white.
 * - `sat`, `satLow`, `satHigh`: saturation overall, in the shadows and in the highlights.
 * - `greens`: -1 pushes greens toward cyan (Fuji), +1 toward yellow-olive (Kodak).
 * - `skin`, `blues`: saturation of skin/orange tones and of skies.
 * - `grain`: grains across the short side of a 35mm frame at the stock's base ISO.
 * - `chroma`: how much grain is coloured dye clouds rather than neutral silver.
 */
type Vec3 = readonly [number, number, number];
type Stock = {
  name: string;
  kind: string;
  inspired: string;
  text: string;
  isos: readonly number[];
  mono?: Vec3;
  exposure: number;
  mix: readonly [Vec3, Vec3, Vec3];
  curve: Vec3;
  lift: Vec3;
  gain: Vec3;
  sat: number;
  satLow: number;
  satHigh: number;
  greens: number;
  skin: number;
  blues: number;
  halo: number;
  haloColor: Vec3;
  grain: number;
  chroma: number;
  swatch: readonly [string, string, string];
};

const I: readonly [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export const families: readonly Stock[] = [
  {
    name: "Aster",
    kind: "Portrait colour",
    inspired: "Kodak Portra 400",
    text: "Soft, forgiving colour negative. Warm skin, creamy highlights and gentle, olive greens.",
    isos: [160, 400, 800],
    exposure: 0.2,
    mix: [
      [1.04, -0.03, -0.01],
      [-0.02, 1.02, 0],
      [-0.01, -0.05, 1.06],
    ],
    curve: [0.86, 0.86, 0.82],
    lift: [0.035, 0.03, 0.032],
    gain: [0.99, 0.965, 0.91],
    sat: 0.9,
    satLow: 0.95,
    satHigh: 0.72,
    greens: 0.55,
    skin: 0.98,
    blues: 0.88,
    halo: 0.1,
    haloColor: [1, 0.36, 0.12],
    grain: 1300,
    chroma: 0.35,
    swatch: ["#f6d2a8", "#d99a6c", "#6f8296"],
  },
  {
    name: "Ruby",
    kind: "Vivid colour",
    inspired: "Kodak Ektar 100",
    text: "The world's finest-grain colour negative. Punchy reds, deep blues and clean whites.",
    isos: [100],
    exposure: 0,
    mix: [
      [1.12, -0.08, -0.04],
      [-0.05, 1.08, -0.03],
      [-0.02, -0.08, 1.1],
    ],
    curve: [1.12, 1.08, 1.06],
    lift: [0.016, 0.018, 0.026],
    gain: [1, 0.985, 0.96],
    sat: 1.22,
    satLow: 1.1,
    satHigh: 0.9,
    greens: -0.1,
    skin: 1.08,
    blues: 1.15,
    halo: 0.06,
    haloColor: [1, 0.32, 0.1],
    grain: 2000,
    chroma: 0.3,
    swatch: ["#ffd9c2", "#d6283b", "#1f4d8f"],
  },
  {
    name: "Amber",
    kind: "Warm everyday colour",
    inspired: "Kodak Gold 200",
    text: "Summer-holiday colour. Golden light, warm shadows and yellow-green leaves.",
    isos: [200, 400],
    exposure: 0.1,
    mix: [
      [1.06, -0.04, -0.02],
      [-0.01, 1.03, -0.02],
      [0.02, -0.06, 0.98],
    ],
    curve: [0.98, 0.98, 0.92],
    lift: [0.04, 0.03, 0.012],
    gain: [1, 0.955, 0.82],
    sat: 1.06,
    satLow: 1.08,
    satHigh: 0.82,
    greens: 0.9,
    skin: 1.06,
    blues: 0.82,
    halo: 0.14,
    haloColor: [1, 0.42, 0.12],
    grain: 1350,
    chroma: 0.45,
    swatch: ["#ffe08a", "#f0a040", "#7a8a3a"],
  },
  {
    name: "Mint",
    kind: "Pastel colour",
    inspired: "Fujifilm Pro 400H",
    text: "Airy and cool. Mint greens, cyan shadows and soft, pastel skin.",
    isos: [400],
    exposure: 0.3,
    mix: [
      [1.0, 0.01, -0.01],
      [-0.03, 1.04, -0.01],
      [-0.02, 0.02, 1.0],
    ],
    curve: [0.84, 0.88, 0.88],
    lift: [0.025, 0.04, 0.045],
    gain: [0.975, 1, 0.985],
    sat: 0.86,
    satLow: 0.9,
    satHigh: 0.7,
    greens: -0.9,
    skin: 0.92,
    blues: 0.95,
    halo: 0.08,
    haloColor: [1, 0.45, 0.25],
    grain: 1350,
    chroma: 0.35,
    swatch: ["#e8f3ee", "#9fd1c2", "#6b8fa3"],
  },
  {
    name: "Verde",
    kind: "Everyday colour",
    inspired: "Fujifilm Superia 400",
    text: "Crisp consumer colour. Rich greens, cool shadows and a touch of magenta.",
    isos: [200, 400, 800],
    exposure: 0,
    mix: [
      [1.05, -0.02, -0.03],
      [-0.04, 1.08, -0.04],
      [0.01, -0.03, 1.03],
    ],
    curve: [1.04, 1.06, 1.02],
    lift: [0.02, 0.025, 0.035],
    gain: [0.99, 1, 0.97],
    sat: 1.1,
    satLow: 1.05,
    satHigh: 0.85,
    greens: -0.55,
    skin: 1.02,
    blues: 1.05,
    halo: 0.1,
    haloColor: [1, 0.35, 0.15],
    grain: 1150,
    chroma: 0.5,
    swatch: ["#d8f0d0", "#3f9a5a", "#4a5f9a"],
  },
  {
    name: "Neon",
    kind: "Tungsten cinema",
    inspired: "CineStill 800T",
    text: "Cinema film for night. Cool, teal light and glowing red halos around every lamp.",
    isos: [800],
    exposure: 0.15,
    mix: [
      [0.93, 0.03, 0],
      [-0.01, 1.0, 0.02],
      [0.02, 0.06, 1.08],
    ],
    curve: [0.98, 1, 0.96],
    lift: [0.01, 0.025, 0.05],
    gain: [0.93, 0.985, 1],
    sat: 1.02,
    satLow: 1.1,
    satHigh: 0.85,
    greens: -0.6,
    skin: 1.04,
    blues: 1.05,
    halo: 0.5,
    haloColor: [1, 0.16, 0.06],
    grain: 950,
    chroma: 0.5,
    swatch: ["#ff5a4a", "#2a8a9a", "#0e1f3a"],
  },
  {
    name: "Reel",
    kind: "Motion picture",
    inspired: "Kodak Vision3 500T",
    text: "Hollywood negative. Low contrast, teal shadows, warm faces and a long highlight roll-off.",
    isos: [250, 500],
    exposure: 0.15,
    mix: [
      [1.03, -0.02, -0.01],
      [-0.02, 1.02, 0],
      [-0.02, 0.0, 1.02],
    ],
    curve: [0.8, 0.8, 0.78],
    lift: [0.02, 0.04, 0.05],
    gain: [1, 0.95, 0.86],
    sat: 0.9,
    satLow: 1.12,
    satHigh: 0.78,
    greens: -0.35,
    skin: 1.1,
    blues: 0.9,
    halo: 0.2,
    haloColor: [1, 0.3, 0.1],
    grain: 1100,
    chroma: 0.3,
    swatch: ["#f0b98a", "#3d7a80", "#14262c"],
  },
  {
    name: "Carmine",
    kind: "Classic slide",
    inspired: "Kodachrome 64",
    text: "The magazine look of the 60s. Deep reds, dense blacks and warm, saturated daylight.",
    isos: [64],
    exposure: -0.05,
    mix: [
      [1.12, -0.06, -0.06],
      [-0.03, 1.05, -0.02],
      [-0.03, -0.06, 1.09],
    ],
    curve: [1.28, 1.22, 1.2],
    lift: [0.016, 0.018, 0.024],
    gain: [1, 0.97, 0.9],
    sat: 1.18,
    satLow: 1.05,
    satHigh: 0.95,
    greens: 0.25,
    skin: 1.12,
    blues: 1.12,
    halo: 0.05,
    haloColor: [1, 0.3, 0.1],
    grain: 2100,
    chroma: 0.2,
    swatch: ["#f7d36b", "#b3261e", "#1d3f6e"],
  },
  {
    name: "Prism",
    kind: "Vivid slide",
    inspired: "Fujifilm Velvia 50",
    text: "Landscape slide film. Electric blues and greens, inky shadows and maximum colour.",
    isos: [50],
    exposure: -0.1,
    mix: [
      [1.1, -0.05, -0.05],
      [-0.06, 1.12, -0.06],
      [-0.04, -0.06, 1.1],
    ],
    curve: [1.3, 1.28, 1.28],
    lift: [0.014, 0.016, 0.024],
    gain: [0.98, 1, 1],
    sat: 1.42,
    satLow: 1.15,
    satHigh: 1,
    greens: -0.25,
    skin: 0.95,
    blues: 1.25,
    halo: 0.04,
    haloColor: [1, 0.3, 0.12],
    grain: 2300,
    chroma: 0.2,
    swatch: ["#7ad3ff", "#1f9e4a", "#0b2a5e"],
  },
  {
    name: "Grit",
    kind: "Black & white",
    inspired: "Kodak Tri-X 400",
    text: "The photojournalist's film. Punchy contrast, bright skin and honest, visible grain.",
    isos: [400, 1600],
    mono: [0.3, 0.56, 0.14],
    exposure: 0.1,
    mix: I,
    curve: [1.25, 1.25, 1.25],
    lift: [0.02, 0.02, 0.02],
    gain: [0.98, 0.98, 0.98],
    sat: 0,
    satLow: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.06,
    haloColor: [1, 1, 1],
    grain: 950,
    chroma: 0,
    swatch: ["#f2f2f2", "#8c8c8c", "#1a1a1a"],
  },
  {
    name: "Ash",
    kind: "Soft black & white",
    inspired: "Ilford HP5 Plus",
    text: "Gentle and silvery. Open shadows, soft contrast and a classic, even grain.",
    isos: [400, 800],
    mono: [0.27, 0.58, 0.15],
    exposure: 0.15,
    mix: I,
    curve: [1.02, 1.02, 1.02],
    lift: [0.045, 0.045, 0.045],
    gain: [0.96, 0.96, 0.96],
    sat: 0,
    satLow: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.05,
    haloColor: [1, 1, 1],
    grain: 1100,
    chroma: 0,
    swatch: ["#e6e6e3", "#9a9a96", "#3a3a38"],
  },
  {
    name: "Silk",
    kind: "Fine black & white",
    inspired: "Kodak T-Max 100",
    text: "Modern, razor-sharp black and white. Smooth tones, rich blacks and very fine grain.",
    isos: [100],
    mono: [0.24, 0.6, 0.16],
    exposure: 0,
    mix: I,
    curve: [1.15, 1.15, 1.15],
    lift: [0.01, 0.01, 0.01],
    gain: [0.99, 0.99, 0.99],
    sat: 0,
    satLow: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.03,
    haloColor: [1, 1, 1],
    grain: 2000,
    chroma: 0,
    swatch: ["#fafafa", "#7a7a7a", "#0d0d0d"],
  },
];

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
  const family = Math.floor(random() * families.length);
  const s = families[family];
  const iso = pick(s.isos);
  const stop = Math.log2(iso / s.isos[0]);
  // Small per-roll variation: no two rolls develop exactly alike.
  const v = (x: number, spread: number) => x * between(1 - spread, 1 + spread);
  const tint = () => between(-0.008, 0.008);
  return {
    seed,
    family,
    name: s.name,
    iso,
    mono: s.mono ? 1 : 0,
    monoMix: s.mono ?? [0.3, 0.59, 0.11],
    exposure: s.exposure + between(-0.12, 0.12),
    // Column-major for WebGL.
    mixer: [0, 1, 2].flatMap((c) => s.mix.map((row) => row[c])),
    curve: s.curve.map((k) => v(k, 0.04)),
    lift: s.lift.map((x) => Math.max(0, x + tint())),
    gain: s.gain.map((x) => Math.min(1, x + tint())),
    sat: v(s.sat, 0.05),
    satLow: s.satLow,
    satHigh: s.satHigh,
    greens: s.greens,
    skin: s.skin,
    blues: s.blues,
    halo: v(s.halo, 0.25),
    haloColor: s.haloColor,
    // Faster film: bigger, stronger grain.
    grainDensity: s.grain * 2 ** (-stop * 0.4) * between(0.92, 1.08),
    grain: (0.042 + Math.log2(iso / 50) * 0.011) * between(0.9, 1.1),
    chroma: s.chroma,
    vignette: between(0.06, 0.2),
    leak: random() < 0.35 ? between(0.08, 0.3) : 0,
    side: Math.floor(random() * 4),
    burn: random() < 0.1 ? between(0.2, 0.45) : 0,
    spot: random(),
    frame: pick(frames),
    frameNo: 1 + Math.floor(random() * 36),
    code: seed.toString(36).padStart(6, "0"),
  };
}
export type Look = ReturnType<typeof develop>;

/** Plain-language description of a generated look. */
export function describe(look: Look) {
  const family = families[look.family];
  const tags = [
    "ISO " + look.iso,
    look.grainDensity < 1000
      ? "Heavy grain"
      : look.grainDensity < 1500
        ? "Visible grain"
        : "Fine grain",
  ];
  if (look.halo > 0.25) tags.push("Halation glow");
  if (look.leak) tags.push("Light leak");
  if (look.burn) tags.push("Edge burn");
  return {
    kind: family.kind,
    text: family.text,
    inspired: "Inspired by " + family.inspired,
    tags,
  };
}
