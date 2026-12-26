/**
 * Film stocks. Each one is a recipe inspired by a classic film, not an official
 * emulation. The picture is built the way film builds it:
 *
 * - `mix`: how the three dye layers see each other's light (rows: output R, G, B).
 * - `curve`: contrast of each layer. Unequal values give film's colour
 *   crossover (for example warm highlights over cooler shadows).
 * - `lift` / `gain`: the colour of the blacks and of the paper white.
 * - `shade`: a tint in the darker mid-tones only.
 * - `sat`, `satHigh`: how much dye, overall and in the highlights.
 * - `greens`: -1 pushes greens toward cyan (Fuji), +1 toward yellow-olive (Kodak).
 * - `skin`, `blues`: saturation of skin/orange tones and of skies.
 * - `bloom`: mist around bright areas. `soft`: how far a point of light spreads,
 *   as a part of the short side. `scene`: how much of a phone's flat HDR light
 *   is undone.
 * - `grain`: grains across the short side of the frame at the base ISO.
 * - `chroma`: how much grain is coloured dye clouds rather than neutral silver.
 * - `plastic`: a cheap lens, with darker corners.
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
  shade: Vec3;
  sat: number;
  satHigh: number;
  greens: number;
  skin: number;
  blues: number;
  halo: number;
  haloColor: Vec3;
  bloom: number;
  soft: number;
  scene: number;
  grain: number;
  chroma: number;
  plastic?: number;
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
    exposure: 0.3,
    mix: [
      [1.03, -0.02, -0.01],
      [-0.01, 1.02, -0.01],
      [0, -0.03, 1.03],
    ],
    curve: [0.94, 0.92, 0.86],
    lift: [0.07, 0.062, 0.06],
    gain: [1, 0.965, 0.885],
    shade: [0.012, 0.004, -0.012],
    sat: 1.0,
    satHigh: 0.7,
    greens: 0.6,
    skin: 1.02,
    blues: 0.8,
    halo: 0.35,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.1,
    soft: 0.0011,
    scene: 0.1,
    grain: 760,
    chroma: 0.35,
  },
  {
    name: "Ruby",
    kind: "Vivid colour",
    inspired: "Kodak Ektar 100",
    text: "The finest-grain colour negative. Punchy reds, deep blues and clean whites.",
    isos: [100],
    exposure: 0,
    mix: [
      [1.1, -0.07, -0.03],
      [-0.05, 1.08, -0.03],
      [-0.02, -0.07, 1.09],
    ],
    curve: [1.14, 1.1, 1.05],
    lift: [0.03, 0.028, 0.042],
    gain: [1, 0.98, 0.94],
    shade: [0.008, -0.004, 0.004],
    sat: 1.28,
    satHigh: 0.85,
    greens: 0,
    skin: 1.05,
    blues: 1.12,
    halo: 0.2,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.05,
    soft: 0.0008,
    scene: 0.14,
    grain: 1150,
    chroma: 0.3,
  },
  {
    name: "Amber",
    kind: "Warm everyday colour",
    inspired: "Kodak Gold 200",
    text: "Summer-holiday colour. Golden light, warm shadows and yellow-green leaves.",
    isos: [200, 400],
    exposure: 0.2,
    mix: [
      [1.06, -0.03, -0.03],
      [0, 1.03, -0.03],
      [0.02, -0.04, 0.96],
    ],
    curve: [1.04, 1.0, 0.88],
    lift: [0.075, 0.052, 0.03],
    gain: [1, 0.945, 0.76],
    shade: [0.028, 0.008, -0.026],
    sat: 1.16,
    satHigh: 0.8,
    greens: 0.9,
    skin: 1.08,
    blues: 0.72,
    halo: 0.45,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.1,
    soft: 0.0012,
    scene: 0.12,
    grain: 680,
    chroma: 0.45,
  },
  {
    name: "Mint",
    kind: "Pastel colour",
    inspired: "Fujifilm Pro 400H",
    text: "Airy and cool. Mint greens, cyan shadows and soft, pastel skin.",
    isos: [400],
    exposure: 0.5,
    mix: [
      [1, 0.01, -0.01],
      [-0.03, 1.04, -0.01],
      [-0.02, 0.03, 0.99],
    ],
    curve: [0.86, 0.9, 0.9],
    lift: [0.05, 0.08, 0.082],
    gain: [0.97, 1, 0.965],
    shade: [-0.014, 0.014, 0.01],
    sat: 0.92,
    satHigh: 0.62,
    greens: -0.9,
    skin: 0.94,
    blues: 0.92,
    halo: 0.25,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.14,
    soft: 0.0011,
    scene: 0.06,
    grain: 740,
    chroma: 0.35,
  },
  {
    name: "Verde",
    kind: "Everyday colour",
    inspired: "Fujifilm Superia 400",
    text: "Crisp consumer colour. Rich greens, cool shadows and a touch of magenta.",
    isos: [200, 400, 800],
    exposure: 0.05,
    mix: [
      [1.05, -0.02, -0.03],
      [-0.04, 1.08, -0.04],
      [0.01, -0.03, 1.02],
    ],
    curve: [1.1, 1.1, 1.02],
    lift: [0.03, 0.05, 0.05],
    gain: [1, 0.985, 0.92],
    shade: [-0.014, 0.018, 0.004],
    sat: 1.16,
    satHigh: 0.8,
    greens: -0.7,
    skin: 1.05,
    blues: 1.0,
    halo: 0.3,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.07,
    soft: 0.0011,
    scene: 0.15,
    grain: 620,
    chroma: 0.55,
  },
  {
    name: "Neon",
    kind: "Tungsten cinema",
    inspired: "CineStill 800T",
    text: "Cinema film for night. Cool, teal light and glowing red halos around every lamp.",
    isos: [800],
    exposure: 0.3,
    mix: [
      [0.95, 0.03, 0],
      [-0.01, 1, 0.02],
      [0.02, 0.05, 1.1],
    ],
    curve: [1.06, 1.02, 0.94],
    lift: [0.02, 0.045, 0.085],
    gain: [0.95, 0.975, 0.98],
    shade: [-0.022, 0.01, 0.03],
    sat: 1.12,
    satHigh: 0.8,
    greens: -0.6,
    skin: 1.08,
    blues: 1.05,
    halo: 2.2,
    haloColor: [1, 0.1, 0.03],
    bloom: 0.16,
    soft: 0.0012,
    scene: 0.12,
    grain: 600,
    chroma: 0.5,
  },
  {
    name: "Reel",
    kind: "Motion picture",
    inspired: "Kodak Vision3 500T",
    text: "Hollywood negative. Teal shadows, warm faces and a long highlight roll-off.",
    isos: [250, 500],
    exposure: 0.15,
    mix: [
      [1.04, -0.02, -0.02],
      [-0.02, 1.02, 0],
      [-0.02, 0, 1.02],
    ],
    curve: [1.02, 0.96, 0.86],
    lift: [0.03, 0.055, 0.07],
    gain: [1, 0.945, 0.82],
    shade: [-0.022, 0.008, 0.018],
    sat: 1.06,
    satHigh: 0.72,
    greens: -0.35,
    skin: 1.14,
    blues: 0.85,
    halo: 0.8,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.12,
    soft: 0.0011,
    scene: 0.16,
    grain: 660,
    chroma: 0.3,
  },
  {
    name: "Carmine",
    kind: "Classic slide",
    inspired: "Kodachrome 64",
    text: "The magazine look of the 60s. Deep reds, dense blacks and warm, saturated daylight.",
    isos: [64],
    exposure: -0.1,
    mix: [
      [1.12, -0.06, -0.06],
      [-0.02, 1.04, -0.02],
      [-0.03, -0.05, 1.08],
    ],
    curve: [1.34, 1.24, 1.14],
    lift: [0.035, 0.026, 0.032],
    gain: [1, 0.955, 0.84],
    shade: [0.018, -0.004, -0.006],
    sat: 1.22,
    satHigh: 0.9,
    greens: 0.3,
    skin: 1.12,
    blues: 1.0,
    halo: 0.3,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.05,
    soft: 0.001,
    scene: 0.2,
    grain: 980,
    chroma: 0.2,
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
    curve: [1.32, 1.3, 1.26],
    lift: [0.018, 0.018, 0.04],
    gain: [1, 0.985, 0.97],
    shade: [0.01, -0.008, 0.012],
    sat: 1.5,
    satHigh: 0.95,
    greens: -0.2,
    skin: 0.95,
    blues: 1.15,
    halo: 0.2,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.04,
    soft: 0.0008,
    scene: 0.2,
    grain: 1200,
    chroma: 0.2,
  },
  {
    name: "Grit",
    kind: "Black & white",
    inspired: "Kodak Tri-X 400",
    text: "The photojournalist's film. Punchy contrast, bright skin and honest, visible grain.",
    isos: [400, 1600],
    mono: [0.36, 0.52, 0.12],
    exposure: 0.15,
    mix: I,
    curve: [1.36, 1.36, 1.36],
    lift: [0.035, 0.034, 0.032],
    gain: [0.975, 0.97, 0.955],
    shade: [0, 0, 0],
    sat: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.3,
    haloColor: [1, 1, 1],
    bloom: 0.08,
    soft: 0.0011,
    scene: 0.2,
    grain: 560,
    chroma: 0,
  },
  {
    name: "Ash",
    kind: "Soft black & white",
    inspired: "Ilford HP5 Plus",
    text: "Gentle and silvery. Open shadows, soft contrast and a classic, even grain.",
    isos: [400, 800],
    mono: [0.3, 0.56, 0.14],
    exposure: 0.25,
    mix: I,
    curve: [1.04, 1.04, 1.04],
    lift: [0.085, 0.082, 0.076],
    gain: [0.95, 0.94, 0.915],
    shade: [0, 0, 0],
    sat: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.35,
    haloColor: [1, 1, 1],
    bloom: 0.14,
    soft: 0.0012,
    scene: 0.12,
    grain: 620,
    chroma: 0,
  },
  {
    name: "Silk",
    kind: "Fine black & white",
    inspired: "Kodak T-Max 100",
    text: "Smooth, quiet black and white. Long tones, rich blacks and very fine grain.",
    isos: [100],
    mono: [0.26, 0.58, 0.16],
    exposure: 0.05,
    mix: I,
    curve: [1.2, 1.2, 1.2],
    lift: [0.028, 0.028, 0.028],
    gain: [0.985, 0.98, 0.97],
    shade: [0, 0, 0],
    sat: 0,
    satHigh: 0,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.2,
    haloColor: [1, 1, 1],
    bloom: 0.07,
    soft: 0.0008,
    scene: 0.18,
    grain: 1100,
    chroma: 0,
  },
  {
    name: "Snap",
    kind: "Disposable camera",
    inspired: "Fujifilm QuickSnap",
    text: "A plastic lens and a night out. Hard light, green shadows, soft corners and coarse grain.",
    isos: [800],
    exposure: 0.35,
    mix: [
      [1.06, -0.02, -0.04],
      [-0.03, 1.07, -0.04],
      [0.02, 0, 0.98],
    ],
    curve: [1.22, 1.14, 1.02],
    lift: [0.05, 0.075, 0.06],
    gain: [1, 0.975, 0.86],
    shade: [-0.014, 0.022, -0.012],
    sat: 1.2,
    satHigh: 0.7,
    greens: -0.3,
    skin: 1.12,
    blues: 0.85,
    halo: 0.9,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.16,
    soft: 0.0021,
    scene: 0.1,
    grain: 440,
    chroma: 0.6,
    plastic: 1,
  },
  {
    name: "Keepsake",
    kind: "Instant print",
    inspired: "Polaroid 600",
    text: "A print that develops in your hand. Milky blacks, peach light and quiet blues.",
    isos: [640],
    exposure: 0.3,
    mix: [
      [0.98, 0.05, -0.03],
      [0.02, 0.95, 0.03],
      [0.03, 0.1, 0.87],
    ],
    curve: [0.98, 0.9, 0.78],
    lift: [0.13, 0.105, 0.115],
    gain: [0.985, 0.945, 0.83],
    shade: [0.004, 0.012, 0.02],
    sat: 0.86,
    satHigh: 0.62,
    greens: 0.4,
    skin: 1.02,
    blues: 0.8,
    halo: 0.3,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.24,
    soft: 0.0024,
    scene: 0.04,
    grain: 820,
    chroma: 0.15,
  },
  {
    name: "Attic",
    kind: "Expired film",
    inspired: "Kodak Gold, 20 years expired",
    text: "Found in a drawer. Fogged shadows, magenta drift and colours that shifted with time.",
    isos: [100, 200],
    exposure: 0.25,
    mix: [
      [1.06, 0.02, -0.06],
      [-0.02, 0.94, 0.02],
      [0.06, -0.02, 0.98],
    ],
    curve: [0.92, 1.0, 0.76],
    lift: [0.16, 0.085, 0.125],
    gain: [1, 0.92, 0.76],
    shade: [0.034, -0.018, 0.008],
    sat: 0.92,
    satHigh: 0.7,
    greens: 0.8,
    skin: 1.02,
    blues: 0.75,
    halo: 0.5,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.18,
    soft: 0.0016,
    scene: 0.1,
    grain: 470,
    chroma: 0.6,
  },
  {
    name: "Acid",
    kind: "Cross-processed",
    inspired: "Slide film in the wrong chemistry",
    text: "Slide film developed as a negative. Yellow-green light, blue shadows and wild contrast.",
    isos: [100],
    exposure: 0,
    mix: [
      [1.08, -0.04, -0.04],
      [-0.04, 1.1, -0.06],
      [0, -0.05, 1.05],
    ],
    curve: [1.4, 1.26, 0.92],
    lift: [0.0, 0.045, 0.13],
    gain: [1, 1, 0.68],
    shade: [-0.03, 0.02, 0.016],
    sat: 1.3,
    satHigh: 0.85,
    greens: 0.35,
    skin: 1.02,
    blues: 1.0,
    halo: 0.3,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.08,
    soft: 0.0011,
    scene: 0.16,
    grain: 700,
    chroma: 0.4,
  },
  {
    name: "Ember",
    kind: "Redscale",
    inspired: "Redscale 100",
    text: "Film loaded back to front. Light reaches the red layer first and everything burns orange.",
    isos: [100],
    exposure: 0.75,
    mix: [
      [0.62, 0.42, 0.08],
      [0.16, 0.4, 0.02],
      [0.03, 0.1, 0.05],
    ],
    curve: [1.08, 1.1, 1.05],
    lift: [0.07, 0.018, 0.01],
    gain: [1, 0.86, 0.5],
    shade: [0.03, -0.004, -0.01],
    sat: 1.0,
    satHigh: 0.85,
    greens: 0,
    skin: 1,
    blues: 1,
    halo: 0.6,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.1,
    soft: 0.0012,
    scene: 0.12,
    grain: 640,
    chroma: 0.3,
  },
  {
    name: "Violet",
    kind: "Colour-shift film",
    inspired: "LomoChrome Purple",
    text: "Leaves turn violet, skies turn teal and skin stays almost right.",
    isos: [400],
    exposure: 0.25,
    mix: [
      [0.88, 0.24, -0.1],
      [0.34, 0.2, 0.45],
      [-0.02, 0.62, 0.4],
    ],
    curve: [1.1, 1.06, 1.0],
    lift: [0.05, 0.03, 0.075],
    gain: [1, 0.95, 0.9],
    shade: [0.012, -0.008, 0.016],
    sat: 1.5,
    satHigh: 0.85,
    greens: 0,
    skin: 1.05,
    blues: 1,
    halo: 0.4,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.1,
    soft: 0.0012,
    scene: 0.12,
    grain: 600,
    chroma: 0.4,
  },
  {
    name: "Super",
    kind: "Home movie",
    inspired: "Kodachrome Super 8",
    text: "A family reel from the attic. Warm light, dancing grain, soft edges and a strong vignette.",
    isos: [40],
    exposure: 0.15,
    mix: [
      [1.1, -0.03, -0.07],
      [0, 1.03, -0.03],
      [-0.02, -0.04, 1.0],
    ],
    curve: [1.28, 1.14, 0.96],
    lift: [0.07, 0.045, 0.045],
    gain: [1, 0.93, 0.74],
    shade: [0.026, 0.004, -0.014],
    sat: 1.12,
    satHigh: 0.8,
    greens: 0.4,
    skin: 1.1,
    blues: 0.85,
    halo: 0.7,
    haloColor: [1, 0.2, 0.05],
    bloom: 0.16,
    soft: 0.0027,
    scene: 0.14,
    grain: 360,
    chroma: 0.4,
    plastic: 1,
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
  // Every roll had its own light, lab and age. Enough to see, never a new film.
  const v = (x: number, spread: number) => x * between(1 - spread, 1 + spread);
  const push = between(-0.14, 0.2);
  const warm = between(-0.13, 0.15),
    tint = between(-0.045, 0.045);
  const fade = random() < 0.3 ? between(0.03, 0.09) : 0;
  const plastic = s.plastic ?? 0;
  return {
    seed,
    family,
    name: s.name,
    iso,
    mono: s.mono ? 1 : 0,
    monoMix: s.mono ?? [0.3, 0.59, 0.11],
    exposure: s.exposure + between(-0.35, 0.4),
    // Column-major for WebGL.
    mixer: [0, 1, 2].flatMap((c) => s.mix.map((row) => row[c])),
    light: s.mono ? [1, 1, 1] : [1 + warm, 1 + tint, 1 - warm],
    curve: s.curve.map((k) => k * (1 + push)),
    lift: s.lift.map((x) => x + fade),
    gain: s.gain,
    shade: s.shade,
    sat: v(s.sat, 0.08),
    satHigh: s.satHigh,
    greens: s.greens,
    skin: s.skin,
    blues: s.blues,
    halo: v(s.halo, 0.3),
    haloColor: s.haloColor,
    bloom: v(s.bloom, 0.35),
    soft: v(s.soft, 0.12),
    scene: s.scene,
    // Faster film: bigger, stronger grain.
    grainDensity: s.grain * 2 ** (-stop * 0.3) * between(0.9, 1.1),
    grain:
      (0.12 + Math.log2(iso / 50) * 0.034 + plastic * 0.05) *
      (s.mono ? 1.15 : 1) *
      between(0.88, 1.15),
    chroma: s.chroma,
    vignette: between(0.12, 0.38) + plastic * 0.4,
    leak: random() < 0.3 ? between(0.25, 0.9) : 0,
    side: Math.floor(random() * 4),
    burn: random() < 0.12 ? between(0.3, 0.8) : 0,
    spot: random(),
    scratch: random() < 0.04 + plastic * 0.4 ? 0.6 : 0,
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
    look.grainDensity < 600
      ? "Heavy grain"
      : look.grainDensity < 900
        ? "Visible grain"
        : "Fine grain",
  ];
  if (look.halo > 0.6) tags.push("Halation glow");
  if (look.leak) tags.push("Light leak");
  if (look.burn) tags.push("Edge burn");
  return {
    kind: family.kind,
    text: family.text,
    inspired: "Inspired by " + family.inspired,
    tags,
  };
}
