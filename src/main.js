import '@fontsource-variable/libre-bodoni';
import '@fontsource-variable/public-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '../src/apple-tokens.css';
import '../src/styles.css';
import barba from '@barba/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const samplePhoto = '/assets/editorial-film.png';
const photoDatabase = { name: 'infinite-film', store: 'photos', key: 'current' };
let activePhotoUrl = null;

function openPhotoDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(photoDatabase.name, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(photoDatabase.store)) request.result.createObjectStore(photoDatabase.store);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function savePhotoFile(file) {
  const database = await openPhotoDatabase();
  await new Promise((resolve, reject) => {
    const transaction = database.transaction(photoDatabase.store, 'readwrite');
    transaction.objectStore(photoDatabase.store).put(file, photoDatabase.key);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
  database.close();
}

async function loadPhotoFile() {
  const database = await openPhotoDatabase();
  const file = await new Promise((resolve, reject) => {
    const request = database.transaction(photoDatabase.store, 'readonly').objectStore(photoDatabase.store).get(photoDatabase.key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return file;
}

async function clearStoredPhoto() {
  try {
    const database = await openPhotoDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction(photoDatabase.store, 'readwrite');
      transaction.objectStore(photoDatabase.store).delete(photoDatabase.key);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  } catch { /* Demo mode remains usable when storage is unavailable. */ }
}

function usePhotoFile(file) {
  if (activePhotoUrl) URL.revokeObjectURL(activePhotoUrl);
  activePhotoUrl = URL.createObjectURL(file);
  return activePhotoUrl;
}

const looks = [
  { name: 'Portra 400 / Soft Print', family: 'KODAK PORTRA 400 — INSPIRED', recipe: 'Natural skin · fine grain · forgiving highlight', iso: 400, values: [58,25,50,45,48,63,47,82,20,82], grade: { contrast: 1.08, saturation: 1.04, brightness: 1.018, sepia: .045, hue: -1, shadow: '41 58 60', highlight: '255 216 174', bloom: .04, halation: .035 } },
  { name: 'Gold 200 / Summer Print', family: 'KODAK GOLD 200 — INSPIRED', recipe: 'Saturated daylight · warm yellow · crisp detail', iso: 200, values: [72,42,50,38,61,76,44,68,24,84], grade: { contrast: 1.16, saturation: 1.14, brightness: 1.015, sepia: .07, hue: -3, shadow: '58 57 42', highlight: '255 198 105', bloom: .045, halation: .045 } },
  { name: 'Ektar 100 / Vivid Scan', family: 'KODAK EKTAR 100 — INSPIRED', recipe: 'Ultra-vivid color · micro grain · defined edge', iso: 100, values: [85,14,50,18,72,56,52,50,18,88], grade: { contrast: 1.26, saturation: 1.26, brightness: .995, sepia: .018, hue: 1, shadow: '30 48 65', highlight: '246 210 175', bloom: .022, halation: .018 } },
  { name: 'UltraMax 400 / Everyday', family: 'KODAK ULTRAMAX 400 — INSPIRED', recipe: 'Bright color · clean skin · high-speed snap', iso: 400, values: [76,48,50,30,66,60,48,70,28,86], grade: { contrast: 1.22, saturation: 1.2, brightness: 1.012, sepia: .035, hue: -1, shadow: '38 54 66', highlight: '255 214 156', bloom: .038, halation: .038 } },
  { name: 'Vision3 500T / Night Scan', family: 'KODAK VISION3 500T — INSPIRED', recipe: 'Tungsten balance · deep shadow detail · held highlight', iso: 500, values: [54,36,50,48,45,30,66,76,30,86], grade: { contrast: 1.1, saturation: 1.02, brightness: 1.0, sepia: .012, hue: 4, shadow: '20 55 72', highlight: '247 181 118', bloom: .065, halation: .025 } },
  { name: 'Tri-X 400 / D-76', family: 'KODAK TRI-X 400 — INSPIRED', recipe: 'Panchromatic mono · rich tone · push-ready grain', iso: 400, values: [35,68,50,32,74,48,50,38,36,90], grade: { contrast: 1.3, saturation: 0, brightness: .995, sepia: 0, hue: 0, shadow: '32 32 30', highlight: '235 229 213', bloom: .025, halation: 0, monochrome: true } },
  { name: 'Velvia 50 / Chrome', family: 'FUJICHROME VELVIA 50 — INSPIRED', recipe: 'Dense slide · vivid primary · deep neutral shadow', iso: 50, values: [94,12,50,10,82,47,55,42,32,82], grade: { contrast: 1.12, saturation: 1.08, brightness: .975, sepia: 0, hue: 1, shadow: '24 43 55', highlight: '225 231 206', bloom: .015, halation: .012 } },
  { name: 'Provia 100F / Clean Chrome', family: 'FUJICHROME PROVIA 100F — INSPIRED', recipe: 'Faithful color · fine grain · linear highlight', iso: 100, values: [72,10,50,16,67,46,52,66,18,84], grade: { contrast: 1.22, saturation: 1.2, brightness: .99, sepia: 0, hue: 0, shadow: '31 48 59', highlight: '228 232 218', bloom: .012, halation: .01 } }
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, precision = 3) => Number(value.toFixed(precision));

// Photographic S-curve: pivots at 0.5, approaches 0/1 with zero slope (smooth toe/shoulder
// rolloff) instead of the hard linear clip CSS contrast() produces at the tonal extremes.
const sCurve = (x, power) => {
  const xp = x ** power;
  const nxp = (1 - x) ** power;
  const sum = xp + nxp;
  return sum > 0 ? xp / sum : x;
};
// Tone-zone weights used for split-toning: shadows peak at x=0, highlights peak at x=1,
// both fall to ~0 through the midtones so skin-tone midtones stay protected.
const shadowWeight = x => { const t = clamp(1 - x / .55, 0, 1); return t * t; };
const highlightWeight = x => { const t = clamp((x - .45) / .55, 0, 1); return t * t; };

function curveChannelValue(x, curve, channelIndex) {
  let y = sCurve(x, curve.contrastPower);
  y = curve.blackFloor + y * (1 - curve.blackFloor);
  const sw = shadowWeight(x) * curve.shadowStrength;
  const hw = highlightWeight(x) * curve.highlightStrength;
  y = y + (curve.shadowTint[channelIndex] / 255 - y) * sw + (curve.highlightTint[channelIndex] / 255 - y) * hw;
  return clamp(y, 0, 1);
}

// Builds one shared tone-curve/split-tone definition consumed both as a per-channel 256-entry
// LUT (canvas export) and as a compact feComponentTransfer table (live SVG preview), so the
// two renders are mathematically identical rather than two independently-tuned looks.
function buildToneCurve(curve) {
  const lut8 = { r: new Uint8ClampedArray(256), g: new Uint8ClampedArray(256), b: new Uint8ClampedArray(256) };
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    lut8.r[i] = Math.round(curveChannelValue(x, curve, 0) * 255);
    lut8.g[i] = Math.round(curveChannelValue(x, curve, 1) * 255);
    lut8.b[i] = Math.round(curveChannelValue(x, curve, 2) * 255);
  }
  const sampleCount = 17;
  const svgTables = { r: [], g: [], b: [] };
  for (let s = 0; s < sampleCount; s++) {
    const x = s / (sampleCount - 1);
    svgTables.r.push(round(curveChannelValue(x, curve, 0), 4));
    svgTables.g.push(round(curveChannelValue(x, curve, 1), 4));
    svgTables.b.push(round(curveChannelValue(x, curve, 2), 4));
  }
  return { lut8, svgTables: { r: svgTables.r.join(' '), g: svgTables.g.join(' '), b: svgTables.b.join(' ') } };
}

function buildFilmStyle(look, analysis = { luminance: .5, contrast: .2 }) {
  const values = [...look.values];
  while (values.length < 14) values.push([50, 1, 50, 50][values.length - 10]);
  const [film, grain, exposure, fade, contrast, warmth, colorShift, skin, vignette, amount, pushPull, grainFormat, bloomControl, halationControl] = values.map((value, index) => index === 11 ? value : value / 100);
  const strength = amount;
  const autoExposure = clamp((.48 - analysis.luminance) * .16, -.045, .065);
  const autoContrast = clamp((.2 - analysis.contrast) * .15, -.035, .035);
  const autoWhiteBalance = clamp(-(analysis.temperatureBias || 0) * 9, -4, 4);
  const cssContrast = 1 + ((look.grade.contrast - 1) + (contrast - .5) * .28 + autoContrast) * strength;
  const cssSaturation = 1 + ((look.grade.saturation - 1) + (film - .5) * .22 - skin * .035) * strength;
  const exposureGain = 2 ** (((exposure - .5) * 1.8) + (pushPull - .5) * 1.5);
  const cssBrightness = (1 + ((look.grade.brightness - 1) + autoExposure) * strength) * (1 + (exposureGain - 1) * strength);
  const cssSepia = clamp((look.grade.sepia + warmth * .075) * strength, 0, .2);
  const cssHue = (look.grade.hue + (colorShift - .5) * 14 + autoWhiteBalance) * strength;
  const monochrome = look.grade.monochrome ? strength : 0;
  // Contrast, black depth and shadow/highlight color now live in the tone curve (see buildToneCurve)
  // instead of CSS contrast() + a screen-space gradient, so they respond to actual tonal value
  // per pixel rather than clipping linearly or painting the same tint regardless of content.
  const filter = `brightness(${round(cssBrightness)}) saturate(${round(cssSaturation)}) sepia(${round(cssSepia)}) hue-rotate(${round(cssHue, 1)}deg) grayscale(${round(monochrome)})`;
  const shadowTint = look.grade.shadow.split(' ').map(Number);
  const highlightTint = look.grade.highlight.split(' ').map(Number);
  const curve = {
    contrastPower: clamp(1 + (cssContrast - 1) * 2.4, .72, 2.6),
    blackFloor: round(clamp(fade * strength * .03, 0, .03)),
    shadowTint,
    highlightTint,
    shadowStrength: round(clamp((.06 + colorShift * .09) * strength * 1.6, 0, .24) * (1 - monochrome)),
    highlightStrength: round(clamp((.05 + warmth * .1) * strength * 1.6, 0, .24) * (1 - monochrome))
  };

  return {
    filter,
    curve,
    grain: round((.025 + grain * .16) * strength),
    grainScale: round([.58, .88, 1.24][Math.round(clamp(grainFormat, 0, 2))] + grain * .28, 2),
    vignette: round(vignette * .48 * strength),
    bloom: round((look.grade.bloom + fade * .025 + bloomControl * .055) * strength),
    blur: round(4 + fade * 7, 1),
    halation: round((look.grade.halation + warmth * .02 + halationControl * .055) * strength),
    monochrome
  };
}

function analysePhoto(image) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, 48, 48);
    const pixels = context.getImageData(0, 0, 48, 48).data;
    let sum = 0; let squared = 0; let red = 0; let blue = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const luminance = (.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]) / 255;
      sum += luminance; squared += luminance * luminance; red += pixels[i]; blue += pixels[i + 2];
    }
    const count = pixels.length / 4;
    const luminance = sum / count;
    return { luminance, contrast: Math.sqrt(Math.max(0, squared / count - luminance * luminance)), temperatureBias: clamp((red - blue) / count / 255, -.35, .35) };
  } catch {
    return { luminance: .5, contrast: .2, temperatureBias: 0 };
  }
}

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
}

function buildXmp(look, analysis) {
  const [film, grain, exposureControl, fade, contrast, warmth, colorShift, skin, vignette, amount, pushPull = 50, grainFormat = 1] = look.values;
  const strength = amount / 100;
  const exposure = clamp((.48 - analysis.luminance) * .7 + (exposureControl - 50) / 25 + (pushPull - 50) / 35, -2.5, 2.5);
  const shadowHue = Math.round(195 + (colorShift - 50) * .45);
  const highlightHue = Math.round(42 - (warmth - 50) * .18);
  const attrs = {
    PresetType: 'Normal', Cluster: 'Infinite Film', Name: look.name, ProcessVersion: '15.4', SupportsAmount2: 'True', SupportsColor: 'True', SupportsMonochrome: 'True', ConvertToGrayscale: look.grade.monochrome ? 'True' : 'False',
    Exposure2012: round(exposure, 2), Contrast2012: Math.round((contrast - 50) * .7 * strength), Highlights2012: -Math.round((18 + fade * .28) * strength), Shadows2012: Math.round((8 + fade * .34) * strength),
    Whites2012: -Math.round((fade * .16) * strength), Blacks2012: Math.round((fade * .22 - film * .16) * strength), Texture: -Math.round(skin * .11 * strength), Clarity2012: -Math.round(skin * .14 * strength), Dehaze: Math.round((contrast - fade) * .1 * strength),
    Temperature: Math.round(5000 + (warmth - 50) * 34 * strength - (analysis.temperatureBias || 0) * 1800), Tint: Math.round((colorShift - 50) * .32 * strength), Vibrance: Math.round((film - 50) * .28 * strength), Saturation: Math.round((film - 50) * .1 * strength),
    GrainAmount: Math.round(grain * strength), GrainSize: Math.round(18 + grain * .22 + grainFormat * 9), GrainFrequency: Math.round(34 + film * .34), PostCropVignetteAmount: -Math.round(vignette * .48 * strength), PostCropVignetteMidpoint: 42,
    SplitToningShadowHue: shadowHue, SplitToningShadowSaturation: Math.round((8 + colorShift * .12) * strength), SplitToningHighlightHue: highlightHue, SplitToningHighlightSaturation: Math.round((6 + warmth * .14) * strength), SplitToningBalance: Math.round((warmth - 50) * .35)
  };
  const attributes = Object.entries(attrs).map(([key, value]) => `crs:${key}="${xmlEscape(value)}"`).join(' ');
  return `<?xpacket begin="﻿"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" ${attributes}/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
}

let cleanup = () => {};

function showToast(text) {
  const toast = document.querySelector('[data-toast]');
  if (!toast) return;
  toast.textContent = text;
  gsap.killTweensOf(toast);
  gsap.timeline().set(toast, { display: 'block' }).fromTo(toast, { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .25 }).to(toast, { autoAlpha: 0, duration: .25, delay: 2, onComplete: () => toast.style.display = 'none' });
}

const controlDefinitions = [
  { label: 'COLOR DENSITY', tab: 'basic', help: 'Overall film color response', format: value => `${value}%` },
  { label: 'GRAIN AMOUNT', tab: 'film', help: 'Visible silver-grain texture', format: value => `${value}%` },
  { label: 'EXPOSURE', tab: 'basic', help: 'Image brightness in stops', format: value => `${value === 50 ? '±0.0' : `${value > 50 ? '+' : ''}${((value - 50) / 25).toFixed(1)}`} EV` },
  { label: 'BLACK FADE', tab: 'film', help: 'Lift density from deep blacks', format: value => `${value}%` },
  { label: 'CONTRAST', tab: 'basic', format: value => `${value === 50 ? '±0' : value > 50 ? `+${value - 50}` : value - 50}` },
  { label: 'TEMPERATURE', tab: 'basic', help: 'Cooler or warmer color balance', format: value => `${value === 50 ? 'NEUTRAL' : value > 50 ? `WARM +${value - 50}` : `COOL ${value - 50}`}` },
  { label: 'TINT', tab: 'basic', help: 'Green to magenta color balance', format: value => `${value === 50 ? 'NEUTRAL' : value > 50 ? `MAGENTA +${value - 50}` : `GREEN ${value - 50}`}` },
  { label: 'SKIN TEXTURE', tab: 'basic', help: 'Gentle texture reduction', format: value => `${value}%` },
  { label: 'VIGNETTE', tab: 'film', help: 'Edge density falloff', format: value => `${value}%` },
  { label: 'LOOK AMOUNT', tab: 'basic', help: 'Mix between original and develop', format: value => `${value}%` },
  { label: 'PUSH / PULL', tab: 'film', help: 'Simulated development shift', format: value => `${value === 50 ? 'BOX SPEED' : `${value > 50 ? 'PUSH +' : 'PULL −'}${Math.abs((value - 50) / 25).toFixed(1)}`}` },
  { label: 'NEGATIVE FORMAT', tab: 'film', help: 'Grain scale by film format', min: 0, max: 2, step: 1, format: value => ['65 MM · FINE', '35 MM · NATIVE', '16 MM · COARSE'][value] },
  { label: 'HIGHLIGHT BLOOM', tab: 'film', help: 'Soft diffusion around light', format: value => `${value}%` },
  { label: 'RED HALATION', tab: 'film', help: 'Warm glow at bright edges', format: value => `${value}%` }
];

const toSentenceCase = label => { const lower = label.toLowerCase(); return lower.charAt(0).toUpperCase() + lower.slice(1); };

// Rasterizes the same fractalNoise texture used by the live-preview .grain layer (see styles.css)
// so exported grain matches what was previewed instead of using a cruder, unrelated algorithm.
let grainTilePromise = null;
function getGrainTile(size = 256) {
  if (!grainTilePromise) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><filter id="n" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" stitchTiles="stitch" seed="7"/><feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 1 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const image = new Image();
    grainTilePromise = new Promise((resolve, reject) => {
      image.onload = () => {
        URL.revokeObjectURL(url);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.drawImage(image, 0, 0, size, size);
        resolve({ data: context.getImageData(0, 0, size, size).data, size });
      };
      image.onerror = reject;
      image.src = url;
    });
  }
  return grainTilePromise;
}

// Grain "dot size" is derived from the actual output width (not the viewport), so a small
// preview export and a 24MP full-resolution export show the same relative grain structure.
const computeGrainPixelSize = (referenceWidth, grainScale) => clamp(referenceWidth / (900 / Math.max(.3, grainScale)), 1, 40);

// Single per-pixel pass: remaps tones through the shared LUT (contrast/black-depth/split-tone),
// gently protects already-saturated warm (skin) tones from oversaturation, then adds grain as a
// luminance-only multiplicative factor — never touching hue/saturation directly, so it can't
// introduce RGB color noise — weighted down in deep shadows and blown highlights, heaviest in
// the midtones where film grain actually reads as texture rather than as muddy shadow noise.
function applyToneCurveAndGrain(context, width, height, style, grainTile, frameSeed) {
  const imageData = context.getImageData(0, 0, width, height);
  const data = imageData.data;
  const { r: rLut, g: gLut, b: bLut } = style.curve.lut8;
  const grainAmount = style.grain;
  const grainPixelSize = computeGrainPixelSize(width, style.grainScale);
  const tileData = grainTile.data;
  const tileSize = grainTile.size;
  const seedX = Math.abs(Math.round(frameSeed * 13)) % tileSize;
  const seedY = Math.abs(Math.round(frameSeed * 37)) % tileSize;
  for (let y = 0; y < height; y++) {
    const gy = (((y / grainPixelSize) | 0) + seedY) % tileSize;
    const rowOffset = gy * tileSize * 4;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      let r = rLut[data[idx]];
      let g = gLut[data[idx + 1]];
      let b = bLut[data[idx + 2]];

      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
      if (r > g && g >= b && (r - b) > 12 && sat > .32) {
        const skinLuminance = .2126 * r + .7152 * g + .0722 * b;
        const pull = Math.min(.5, (sat - .32) * .55);
        r += (skinLuminance - r) * pull; g += (skinLuminance - g) * pull; b += (skinLuminance - b) * pull;
      }

      if (grainAmount > 0) {
        const gx = (((x / grainPixelSize) | 0) + seedX) % tileSize;
        const noiseValue = tileData[rowOffset + gx * 4] / 255;
        const luminance = (.2126 * r + .7152 * g + .0722 * b) / 255;
        const weight = Math.exp(-((luminance - .48) ** 2) / (2 * .28 * .28));
        const factor = 1 + (noiseValue - .5) * 2 * grainAmount * weight;
        r *= factor; g *= factor; b *= factor;
      }

      data[idx] = clamp(r, 0, 255);
      data[idx + 1] = clamp(g, 0, 255);
      data[idx + 2] = clamp(b, 0, 255);
    }
  }
  context.putImageData(imageData, 0, 0);
}

async function renderPhotoBlob(image, look, analysis, frame = 1, maxEdge = 0, quality = .94) {
  if (!image.complete || !image.naturalWidth) await image.decode();
  const maxPixels = 24_000_000;
  const pixelScale = Math.sqrt(maxPixels / (image.naturalWidth * image.naturalHeight));
  const edgeScale = maxEdge ? maxEdge / Math.max(image.naturalWidth, image.naturalHeight) : 1;
  const scale = Math.min(1, pixelScale, edgeScale);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  const style = buildFilmStyle(look, analysis);
  style.curve.lut8 = buildToneCurve(style.curve).lut8;

  context.fillStyle = '#f4f1e8'; context.fillRect(0, 0, width, height);
  context.filter = style.filter;
  context.drawImage(image, 0, 0, width, height);
  context.filter = 'none';

  context.globalCompositeOperation = 'screen';
  context.globalAlpha = style.bloom;
  context.filter = `blur(${Math.max(2, style.blur * scale)}px) brightness(1.08)`;
  context.drawImage(canvas, 0, 0);
  context.filter = 'none';
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;

  if (style.halation > 0) {
    const glow = context.createRadialGradient(width * .54, height * .43, 0, width * .54, height * .43, Math.max(width, height) * .2);
    glow.addColorStop(0, `rgba(255,72,24,${style.halation})`); glow.addColorStop(1, 'rgba(255,72,24,0)');
    context.globalCompositeOperation = 'screen'; context.fillStyle = glow; context.fillRect(0, 0, width, height);
    context.globalCompositeOperation = 'source-over';
  }

  const grainTile = await getGrainTile();
  applyToneCurveAndGrain(context, width, height, style, grainTile, frame * 7919 + Math.round(look.values[1]));

  const vignette = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * .28, width / 2, height / 2, Math.max(width, height) * .72);
  vignette.addColorStop(0, 'rgba(8,8,7,0)'); vignette.addColorStop(1, `rgba(8,8,7,${style.vignette})`);
  context.fillStyle = vignette; context.fillRect(0, 0, width, height);

  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve({ blob, width, height }) : reject(new Error('Photo encoding failed')), 'image/jpeg', quality));
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function initHome(container) {
  document.body.dataset.theme = 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0b0c0b');

  // The landing contact sheet is rendered by the same development pipeline as the lab.
  const filmStrip = container.querySelector('[data-film-strip]');
  if (filmStrip) {
    const showcaseIndexes = [1, 6, 0, 4, 5];
    filmStrip.innerHTML = showcaseIndexes.map((lookIndex, frameIndex) => {
      const look = looks[lookIndex];
      const shortName = look.name.split(' / ')[0];
      const treatment = look.name.split(' / ')[1];
      return `<figure class="home-film-frame${frameIndex === 2 ? ' is-active' : ''}">
        <svg class="film-filter-defs" aria-hidden="true" focusable="false">
          <filter id="home-curve-${frameIndex}" color-interpolation-filters="sRGB">
            <feComponentTransfer>
              <feFuncR type="table" tableValues="0 1" data-curve-r />
              <feFuncG type="table" tableValues="0 1" data-curve-g />
              <feFuncB type="table" tableValues="0 1" data-curve-b />
            </feComponentTransfer>
          </filter>
        </svg>
        <div class="home-film-frame__image">
          <img src="${samplePhoto}" alt="The same photograph developed as ${look.name}" data-film-photo="${frameIndex}" />
          <div class="home-film-frame__grain" aria-hidden="true"></div>
        </div>
        <figcaption><strong>${shortName}</strong><span>${treatment}</span></figcaption>
      </figure>`;
    }).join('');
    showcaseIndexes.forEach((lookIndex, frameIndex) => {
      const look = looks[lookIndex];
      const style = buildFilmStyle(look);
      const toneCurve = buildToneCurve(style.curve);
      const filterRoot = filmStrip.querySelector(`#home-curve-${frameIndex}`);
      filterRoot.querySelector('[data-curve-r]').setAttribute('tableValues', toneCurve.svgTables.r);
      filterRoot.querySelector('[data-curve-g]').setAttribute('tableValues', toneCurve.svgTables.g);
      filterRoot.querySelector('[data-curve-b]').setAttribute('tableValues', toneCurve.svgTables.b);
      filmStrip.querySelector(`[data-film-photo="${frameIndex}"]`).style.filter = `${style.filter} url(#home-curve-${frameIndex})`;
    });
  }

  const proofPhoto = container.querySelector('[data-proof-photo]');
  if (proofPhoto) {
    const style = buildFilmStyle(looks[0]);
    const toneCurve = buildToneCurve(style.curve);
    container.querySelector('[data-proof-curve-r]').setAttribute('tableValues', toneCurve.svgTables.r);
    container.querySelector('[data-proof-curve-g]').setAttribute('tableValues', toneCurve.svgTables.g);
    container.querySelector('[data-proof-curve-b]').setAttribute('tableValues', toneCurve.svgTables.b);
    proofPhoto.style.filter = `${style.filter} url(#home-proof-curve)`;
  }

  {
    gsap.fromTo(container.querySelectorAll('.home-title__line'), { yPercent: 110 }, { yPercent: 0, duration: 1.05, stagger: .08, ease: 'power4.out', delay: .08 });
    gsap.fromTo(container.querySelectorAll('.home-intro,.home-actions'), { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .7, stagger: .08, ease: 'power3.out', delay: .28 });
    gsap.fromTo(container.querySelectorAll('.home-film-frame'), { y: 42, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .9, stagger: .065, ease: 'power4.out', delay: .4 });
    gsap.to('.home-title__line--first', { xPercent: -4, ease: 'none', scrollTrigger: { trigger: '.home-hero', start: 'top top', end: 'bottom top', scrub: .65 } });
    gsap.fromTo('.home-editor', { y: 70 }, { y: -18, ease: 'none', scrollTrigger: { trigger: '.home-product', start: 'top bottom', end: 'bottom top', scrub: .8 } });
    gsap.fromTo('.home-specs > div', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .65, stagger: .09, ease: 'power3.out', scrollTrigger: { trigger: '.home-specs', start: 'top 86%', once: true } });
    gsap.fromTo('.home-method > *', { y: 36, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .8, stagger: .12, ease: 'power4.out', scrollTrigger: { trigger: '.home-method', start: 'top 78%', once: true } });
    gsap.fromTo('.home-upload__zone > *', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .75, stagger: .07, ease: 'power3.out', scrollTrigger: { trigger: '.home-upload', start: 'top 72%', once: true } });
  }

  const scrollBtn = container.querySelector('[data-scroll-to-upload]');
  scrollBtn?.addEventListener('click', () => document.querySelector('#upload')?.scrollIntoView({ behavior: 'smooth' }));

  const zone = container.querySelector('[data-upload-zone]');
  const input = container.querySelector('[data-file-input]');
  const feedback = container.querySelector('[data-upload-feedback]');
  const openPicker = () => input?.click();
  const setFeedback = text => { if (feedback) feedback.textContent = text; };
  const receiveFile = async file => {
    if (!file || !file.type.startsWith('image/')) { setFeedback('CHOOSE A JPG, PNG OR WEBP IMAGE.'); return; }
    if (file.size > 24 * 1024 * 1024) { setFeedback('FRAME TOO LARGE — MAXIMUM 24 MB.'); return; }
    setFeedback('LOADING FRAME…');
    usePhotoFile(file);
    sessionStorage.setItem('if-photo-mode', 'upload');
    sessionStorage.removeItem('if-photo');
    try { await savePhotoFile(file); }
    catch { setFeedback('FRAME LOADED FOR THIS SESSION.'); }
    barba.go('/lab.html');
  };
  zone?.addEventListener('click', openPicker);
  zone?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); } });
  zone?.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('is-dragging'); });
  zone?.addEventListener('dragleave', () => zone.classList.remove('is-dragging'));
  zone?.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('is-dragging'); receiveFile(e.dataTransfer.files[0]); });
  input?.addEventListener('change', () => receiveFile(input.files[0]));
  container.querySelector('[data-demo-link]')?.addEventListener('click', () => {
    sessionStorage.setItem('if-photo-mode', 'demo');
    sessionStorage.removeItem('if-photo');
    if (activePhotoUrl) { URL.revokeObjectURL(activePhotoUrl); activePhotoUrl = null; }
    clearStoredPhoto();
  });

  cleanup = () => ScrollTrigger.getAll().forEach(t => t.kill());
}

function initInfo(container) {
  document.body.dataset.theme = 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0b0c0b');

  const library = container.querySelector('[data-library-grid]');
  if (library) {
    library.innerHTML = looks.map((look, index) => `<figure class="library-look">
      <svg class="film-filter-defs" aria-hidden="true" focusable="false"><filter id="library-curve-${index}" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues="0 1" data-curve-r /><feFuncG type="table" tableValues="0 1" data-curve-g /><feFuncB type="table" tableValues="0 1" data-curve-b /></feComponentTransfer></filter></svg>
      <div class="library-look__image"><img src="${samplePhoto}" alt="The sample photograph developed as ${look.name}" data-library-photo="${index}" /><div class="home-film-frame__grain" aria-hidden="true"></div></div>
      <figcaption><strong>${look.name}</strong><p>${look.recipe}</p><a href="/lab.html" data-demo-link>Develop this response</a></figcaption>
    </figure>`).join('');
    looks.forEach((look, index) => {
      const style = buildFilmStyle(look);
      const curve = buildToneCurve(style.curve);
      const filter = library.querySelector(`#library-curve-${index}`);
      filter.querySelector('[data-curve-r]').setAttribute('tableValues', curve.svgTables.r);
      filter.querySelector('[data-curve-g]').setAttribute('tableValues', curve.svgTables.g);
      filter.querySelector('[data-curve-b]').setAttribute('tableValues', curve.svgTables.b);
      library.querySelector(`[data-library-photo="${index}"]`).style.filter = `${style.filter} url(#library-curve-${index})`;
    });
  }

  container.querySelectorAll('[data-demo-link]').forEach(link => link.addEventListener('click', () => {
    sessionStorage.setItem('if-photo-mode', 'demo');
    sessionStorage.removeItem('if-photo');
    if (activePhotoUrl) { URL.revokeObjectURL(activePhotoUrl); activePhotoUrl = null; }
    clearStoredPhoto();
  }));

  gsap.fromTo(container.querySelectorAll('.subpage-hero > *'), { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .8, stagger: .08, ease: 'power4.out' });
  gsap.fromTo(container.querySelectorAll('.process-sequence article,.library-look'), { y: 34, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .75, stagger: .06, ease: 'power3.out', delay: .2 });
  cleanup = () => ScrollTrigger.getAll().forEach(trigger => trigger.kill());
}

function buildControls(container, state, applyLook) {
  const list = container.querySelector('[data-control-list]');
  const activeTab = container.querySelector('[data-panel-tab].is-active')?.dataset.panelTab || 'basic';
  const isModified = i => state.look.values[i] !== state.baseValues[i];
  list.innerHTML = controlDefinitions.map(({ label, tab, format, min = 0, max = 100, step = 1 }, i) => `<div class="control-row${isModified(i) ? ' is-modified' : ''}" data-control="${i}" data-tab="${tab}"${tab === activeTab ? '' : ' hidden'}><div class="control-row__top"><button class="lock ${state.locks[i] ? 'is-locked' : ''}" aria-label="${state.locks[i] ? 'Unlock' : 'Lock'} ${label}">${state.locks[i] ? 'Locked' : 'Lock'}</button><label for="range-${i}">${toSentenceCase(label)}</label><output for="range-${i}">${format(state.look.values[i])}</output></div><input id="range-${i}" type="range" min="${min}" max="${max}" step="${step}" value="${state.look.values[i]}" aria-valuetext="${format(state.look.values[i])}"/></div>`).join('');
  list.querySelectorAll('.control-row').forEach((row, i) => {
    const range = row.querySelector('input'); const output = row.querySelector('output'); const lock = row.querySelector('.lock');
    const update = value => { state.look.values[i] = +value; output.value = controlDefinitions[i].format(+value); range.setAttribute('aria-valuetext', output.value); row.classList.toggle('is-modified', isModified(i)); applyLook(false); };
    range.addEventListener('input', () => update(range.value));
    range.addEventListener('change', () => state.checkpoint?.());
    range.addEventListener('dblclick', () => { range.value = state.baseValues[i]; update(range.value); showToast(`${controlDefinitions[i].label} RESET`); });
    lock.addEventListener('click', () => { state.locks[i] = !state.locks[i]; lock.classList.toggle('is-locked'); lock.textContent = state.locks[i] ? 'Locked' : 'Lock'; lock.setAttribute('aria-label', `${state.locks[i] ? 'Unlock' : 'Lock'} ${controlDefinitions[i].label}`); showToast(state.locks[i] ? `${controlDefinitions[i].label} LOCKED` : `${controlDefinitions[i].label} RELEASED`); });
  });
}

function initLab(container) {
  document.body.dataset.theme = 'darkroom';
  const photo = container.querySelector('[data-photo]');
  const bloom = container.querySelector('[data-bloom]');
  const original = container.querySelector('[data-original]');
  const photoMode = sessionStorage.getItem('if-photo-mode');
  let currentPhotoSource = photoMode === 'upload' && activePhotoUrl ? activePhotoUrl : samplePhoto;
  const setPhotoSource = source => { currentPhotoSource = source; photo.src = bloom.src = original.src = source; };
  setPhotoSource(currentPhotoSource);

  const normaliseLook = look => {
    const copy = structuredClone(look);
    const advancedDefaults = [50, 1, 36, 28];
    while (copy.values.length < controlDefinitions.length) copy.values.push(advancedDefaults[copy.values.length - 10]);
    return copy;
  };
  let restoredSession = null;
  try { restoredSession = JSON.parse(sessionStorage.getItem('if-develop-session') || 'null'); } catch { /* Start a clean roll. */ }
  const initialLook = normaliseLook(restoredSession?.look || looks[0]);
  const state = {
    index: restoredSession?.index ?? 0,
    frame: restoredSession?.frame ?? 1,
    look: initialLook,
    baseValues: [...initialLook.values],
    locks: restoredSession?.locks?.slice(0, controlDefinitions.length) || Array(controlDefinitions.length).fill(false),
    busy: false,
    analysis: { luminance: .5, contrast: .2, temperatureBias: 0 },
    history: (restoredSession?.history || []).map(item => ({ ...item, look: normaliseLook(item.look) })),
    historyIndex: restoredSession?.historyIndex ?? 0,
    develops: (restoredSession?.develops || []).map(item => ({ ...item, look: normaliseLook(item.look) }))
  };
  while (state.locks.length < controlDefinitions.length) state.locks.push(false);
  if (!state.history.length) state.history = [{ look: structuredClone(state.look), index: state.index, frame: state.frame }];
  state.historyIndex = clamp(state.historyIndex, 0, state.history.length - 1);
  const name = container.querySelector('[data-preset-name]');
  const recipe = container.querySelector('[data-recipe]');
  const family = container.querySelector('[data-family]');
  const frame = container.querySelector('[data-frame]');
  const iso = container.querySelector('[data-iso]');
  const grain = container.querySelector('.grain');
  const halation = container.querySelector('[data-halation]');
  const vignette = container.querySelector('[data-vignette]');
  const curveFuncR = container.querySelector('[data-curve-r]');
  const curveFuncG = container.querySelector('[data-curve-g]');
  const curveFuncB = container.querySelector('[data-curve-b]');
  const GRAIN_TILE_REFERENCE_PIXELS = 260; // native pixels one 180-unit CSS grain tile represents at grainScale = 1
  let lastGrainScale = 1;
  const photoWrap = photo.closest('.lab-photo-wrap');
  // Uses the stable wrap size, not the photo's own rect — the photo can be scaled by the
  // zoom/pan transform, and grain must stay tied to the frame's real display size, not that.
  const applyGrainSize = () => {
    const naturalWidth = photo.naturalWidth || 1;
    const displayedWidth = photoWrap.clientWidth || naturalWidth;
    const tileCss = Math.max(24, Math.round(GRAIN_TILE_REFERENCE_PIXELS * lastGrainScale * (displayedWidth / naturalWidth)));
    grain.style.backgroundSize = `${tileCss}px ${tileCss}px`;
  };
  if (window.ResizeObserver) new ResizeObserver(applyGrainSize).observe(photoWrap);
  const flash = container.querySelector('.exposure-flash');
  const meterNeedle = container.querySelector('[data-meter-needle]');
  const advanceState = container.querySelector('[data-advance-state]');
  const advanceLever = container.querySelector('[data-advance-lever]');
  const recipeId = container.querySelector('[data-recipe-id]');
  const undoButton = container.querySelector('[data-undo]');
  const redoButton = container.querySelector('[data-redo]');
  const developList = container.querySelector('[data-develop-list]');
  const labShell = container.querySelector('.lab');
  const modalOpeners = new WeakMap();
  let activeModal = null;

  const currentRecipeId = () => {
    const input = `${state.index}|${state.look.values.join('|')}|${state.look.name}`;
    let hash = 2166136261;
    for (const character of input) { hash ^= character.charCodeAt(0); hash = Math.imul(hash, 16777619); }
    return `IF-${(hash >>> 0).toString(16).slice(-6).toUpperCase().padStart(6, '0')}`;
  };
  const persistSession = () => sessionStorage.setItem('if-develop-session', JSON.stringify({ index: state.index, frame: state.frame, look: state.look, locks: state.locks, history: state.history.slice(-30), historyIndex: Math.min(state.historyIndex, 29), develops: state.develops.slice(-12) }));
  const updateHistoryButtons = () => {
    undoButton.disabled = state.historyIndex <= 0;
    redoButton.disabled = state.historyIndex >= state.history.length - 1;
  };
  const renderDevelops = () => {
    if (!state.develops.length) { developList.innerHTML = '<span class="develop-empty">No saved develops</span>'; return; }
    developList.innerHTML = state.develops.map((develop, index) => `<button data-develop="${index}"><span>${develop.name}</span><small class="mono">${develop.id}</small></button>`).join('');
    developList.querySelectorAll('[data-develop]').forEach(button => button.addEventListener('click', () => {
      const develop = state.develops[+button.dataset.develop];
      state.look = normaliseLook(develop.look); state.index = develop.index; state.baseValues = [...state.look.values]; state.frame += 1;
      state.checkpoint(); render(false); buildControls(container, state, render); showToast(`${develop.name.toUpperCase()} RESTORED`);
    }));
  };

  const focusableElements = modal => [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')].filter(element => element.getClientRects().length);
  const activateModal = (modal, opener, initialFocus) => {
    modalOpeners.set(modal, opener);
    modal.inert = false;
    modal.setAttribute('aria-hidden', 'false');
    labShell.inert = true;
    activeModal = modal;
    requestAnimationFrame(() => (initialFocus || focusableElements(modal)[0])?.focus());
  };
  const finishModalClose = modal => {
    modal.setAttribute('aria-hidden', 'true');
    modal.inert = true;
    if (activeModal !== modal) return;
    activeModal = null;
    labShell.inert = false;
    requestAnimationFrame(() => modalOpeners.get(modal)?.focus());
  };
  const trapModalFocus = event => {
    if (event.key !== 'Tab' || event.currentTarget !== activeModal) return;
    const focusable = focusableElements(activeModal);
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0]; const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const render = (animate = true) => {
    const next = state.look;
    const commit = () => {
      const style = buildFilmStyle(next, state.analysis);
      const toneCurve = buildToneCurve(style.curve);
      curveFuncR.setAttribute('tableValues', toneCurve.svgTables.r);
      curveFuncG.setAttribute('tableValues', toneCurve.svgTables.g);
      curveFuncB.setAttribute('tableValues', toneCurve.svgTables.b);
      name.textContent = next.name; recipe.textContent = next.recipe; family.textContent = next.family; frame.textContent = String(state.frame).padStart(2, '0'); iso.textContent = `ISO ${next.iso}`;
      recipeId.textContent = currentRecipeId();
      const meterPosition = clamp((.5 - state.analysis.luminance) * 180, -46, 46);
      meterNeedle.style.left = `${50 + meterPosition}%`;
      photo.style.filter = `${style.filter} url(#film-tone-curve)`;
      bloom.style.filter = `${style.filter} url(#film-tone-curve) blur(${style.blur}px) brightness(1.08)`;
      bloom.style.opacity = style.bloom;
      grain.style.opacity = style.grain;
      lastGrainScale = style.grainScale;
      applyGrainSize();
      halation.style.opacity = style.halation;
      vignette.style.boxShadow = `inset 0 0 ${Math.round(80 + next.values[8] * 1.8)}px rgba(8, 8, 7, ${style.vignette})`;
      persistSession();
    };
    if (!animate) { commit(); return; }
    state.busy = true;
    advanceState.textContent = 'ADV';
    advanceState.closest('.film-state')?.classList.add('is-advancing');
    gsap.timeline({ onComplete: () => { state.busy = false; advanceState.textContent = 'READY'; advanceState.closest('.film-state')?.classList.remove('is-advancing'); } })
      .to(name, { yPercent: -120, duration: .28, ease: 'power3.in' })
      .to(advanceLever, { rotation: -14, duration: .14, ease: 'power2.in' }, 0)
      .to(photo, { x: -5, scale: 1.006, duration: .16, ease: 'power2.inOut' }, 0)
      .to(flash, { autoAlpha: .75, duration: .08 }, .12)
      .add(commit, .2)
      .set(name, { yPercent: 120 }, .2)
      .to(flash, { autoAlpha: 0, duration: .22 }, .2)
      .to(photo, { x: 0, scale: 1, duration: .38, ease: 'power3.out' }, .2)
      .to(advanceLever, { rotation: 0, duration: .34, ease: 'power3.out' }, .2)
      .to(name, { yPercent: 0, duration: .5, ease: 'power4.out' }, .25)
      .fromTo([recipe, family, frame], { autoAlpha: .35 }, { autoAlpha: 1, duration: .3 }, .25);
  };
  state.checkpoint = () => {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push({ look: structuredClone(state.look), index: state.index, frame: state.frame });
    if (state.history.length > 30) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateHistoryButtons(); persistSession();
  };
  const restoreHistory = offset => {
    const nextIndex = clamp(state.historyIndex + offset, 0, state.history.length - 1);
    if (nextIndex === state.historyIndex) return;
    state.historyIndex = nextIndex;
    const snapshot = state.history[nextIndex];
    state.look = normaliseLook(snapshot.look); state.index = snapshot.index; state.frame = snapshot.frame; state.baseValues = [...state.look.values];
    render(false); buildControls(container, state, render); updateHistoryButtons();
  };
  render(false);
  updateHistoryButtons(); renderDevelops();
  undoButton.addEventListener('click', () => restoreHistory(-1));
  redoButton.addEventListener('click', () => restoreHistory(1));
  container.querySelector('[data-save-develop]').addEventListener('click', () => {
    const number = state.develops.length + 1;
    state.develops.push({ name: `Develop ${String(number).padStart(2, '0')}`, id: currentRecipeId(), look: structuredClone(state.look), index: state.index });
    renderDevelops(); persistSession(); showToast(`DEVELOP ${String(number).padStart(2, '0')} SAVED`);
  });
  // Scroll/pinch to zoom toward the cursor, drag to pan once zoomed, double-click to reset —
  // the same tone-curve/grain/vignette stack lives inside the transformed wrapper so every
  // layer scales and pans together instead of only the base photo.
  const photoZoom = container.querySelector('[data-photo-zoom]');
  const zoomReadout = container.querySelector('[data-zoom-readout]');
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 4;
  const zoomState = { scale: 1, x: 0, y: 0 };
  const isInteractiveTarget = event => !!event.target.closest('button, input, a');
  const clampPan = () => {
    const maxX = ((zoomState.scale - 1) * photoWrap.clientWidth) / 2;
    const maxY = ((zoomState.scale - 1) * photoWrap.clientHeight) / 2;
    zoomState.x = clamp(zoomState.x, -maxX, maxX);
    zoomState.y = clamp(zoomState.y, -maxY, maxY);
  };
  const applyZoomTransform = () => {
    photoZoom.style.transform = `translate(${round(zoomState.x, 1)}px, ${round(zoomState.y, 1)}px) scale(${round(zoomState.scale, 4)})`;
    const zoomed = zoomState.scale > 1.001;
    photoWrap.dataset.zoomed = zoomed ? 'true' : 'false';
    if (zoomReadout) {
      zoomReadout.textContent = `${Math.round(zoomState.scale * 100)}%`;
      zoomReadout.classList.toggle('is-visible', zoomed);
    }
  };
  const setZoom = (nextScale, originX = 0, originY = 0) => {
    const clamped = clamp(nextScale, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(clamped - zoomState.scale) < .0005) return;
    const ratio = clamped / zoomState.scale;
    zoomState.x = originX - (originX - zoomState.x) * ratio;
    zoomState.y = originY - (originY - zoomState.y) * ratio;
    zoomState.scale = clamped;
    if (clamped <= 1.001) { zoomState.scale = 1; zoomState.x = 0; zoomState.y = 0; }
    clampPan();
    applyZoomTransform();
  };
  const resetZoom = () => { zoomState.scale = 1; zoomState.x = 0; zoomState.y = 0; applyZoomTransform(); };
  photoWrap.addEventListener('wheel', event => {
    if (isInteractiveTarget(event)) return;
    event.preventDefault();
    const rect = photoWrap.getBoundingClientRect();
    const originX = event.clientX - rect.left - rect.width / 2;
    const originY = event.clientY - rect.top - rect.height / 2;
    const intensity = event.ctrlKey ? .045 : .0022;
    setZoom(zoomState.scale * (1 - event.deltaY * intensity), originX, originY);
  }, { passive: false });
  let panPointerId = null;
  let panStart = null;
  photoWrap.addEventListener('pointerdown', event => {
    if (zoomState.scale <= 1.001 || isInteractiveTarget(event)) return;
    panPointerId = event.pointerId;
    panStart = { x: event.clientX, y: event.clientY, originX: zoomState.x, originY: zoomState.y };
    photoWrap.dataset.panning = 'true';
    photoWrap.setPointerCapture(panPointerId);
  });
  photoWrap.addEventListener('pointermove', event => {
    if (panPointerId === null || event.pointerId !== panPointerId) return;
    zoomState.x = panStart.originX + (event.clientX - panStart.x);
    zoomState.y = panStart.originY + (event.clientY - panStart.y);
    clampPan();
    applyZoomTransform();
  });
  const endPan = event => {
    if (panPointerId === null || (event && event.pointerId !== panPointerId)) return;
    photoWrap.dataset.panning = 'false';
    panPointerId = null;
  };
  photoWrap.addEventListener('pointerup', endPan);
  photoWrap.addEventListener('pointercancel', endPan);
  photoWrap.addEventListener('dblclick', event => {
    if (isInteractiveTarget(event)) return;
    if (zoomState.scale > 1.001) { resetZoom(); return; }
    const rect = photoWrap.getBoundingClientRect();
    setZoom(2.5, event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
  });

  const analyse = () => {
    state.analysis = analysePhoto(photo);
    if (photo.naturalWidth && photo.naturalHeight) photo.closest('.lab-photo-wrap')?.style.setProperty('--photo-ratio', `${photo.naturalWidth} / ${photo.naturalHeight}`);
    resetZoom();
    render(false);
  };
  photo.addEventListener('load', analyse);
  if (photo.complete && photo.naturalWidth) analyse();
  if (photoMode === 'upload' && !activePhotoUrl) {
    loadPhotoFile().then(file => {
      if (!file) throw new Error('No stored photo');
      setPhotoSource(usePhotoFile(file));
    }).catch(() => showToast('ORIGINAL PHOTO UNAVAILABLE — DEMO FRAME LOADED'));
  }

  const chooseLook = (nearby = false) => {
    if (state.busy) return;
    const previous = state.look;
    state.index = nearby ? state.index : (state.index + 1 + Math.floor(Math.random() * (looks.length - 1))) % looks.length;
    const candidate = normaliseLook(looks[state.index]);
    if (nearby) {
      const baseName = previous.name.split(' / ')[0];
      candidate.name = `${baseName} / ${['Soft Scan', 'Push +1', 'Lab Print'][state.frame % 3]}`;
      candidate.values = previous.values.map((v, index) => clamp(v + Math.round(Math.random() * (index === 11 ? 2 : 10) - (index === 11 ? 1 : 5)), controlDefinitions[index]?.min ?? 0, controlDefinitions[index]?.max ?? 100));
      candidate.grade = structuredClone(previous.grade);
      candidate.family = previous.family;
      candidate.recipe = previous.recipe;
      candidate.iso = previous.iso;
    } else {
      candidate.values = candidate.values.map((v, index) => clamp(v + Math.round(Math.random() * (index === 11 ? 2 : 8) - (index === 11 ? 1 : 4)), controlDefinitions[index]?.min ?? 0, controlDefinitions[index]?.max ?? 100));
    }
    state.locks.forEach((locked, i) => { if (locked) candidate.values[i] = previous.values[i]; });
    state.look = candidate; state.baseValues = [...candidate.values]; state.frame += 1; state.checkpoint(); render(); buildControls(container, state, render);
  };

  container.querySelector('[data-reroll]').addEventListener('click', () => chooseLook(false));
  container.querySelector('[data-more]').addEventListener('click', () => chooseLook(true));

  const holdTriggers = [...container.querySelectorAll('[data-original-hold]')];
  const showOriginal = () => { gsap.to(original, { autoAlpha: 1, duration: .12 }); if (inspectClip) gsap.to(inspectClip, { autoAlpha: 0, duration: .1 }); };
  const hideOriginal = () => { gsap.to(original, { autoAlpha: 0, duration: .16 }); if (inspectClip) gsap.to(inspectClip, { autoAlpha: 1, duration: .14 }); };
  holdTriggers.forEach(hold => {
    ['pointerdown','keydown'].forEach(type => hold.addEventListener(type, e => { if (type === 'keydown' && !['Enter',' '].includes(e.key)) return; e.preventDefault(); showOriginal(); }));
    ['pointerup','pointerleave','keyup'].forEach(type => hold.addEventListener(type, hideOriginal));
  });

  const panel = container.querySelector('[data-controls-panel]');
  const controlsTrigger = container.querySelector('[data-controls]');
  let controlsOpener = controlsTrigger;
  const openPanel = (opener, { animate = true } = {}) => {
    controlsOpener = opener || controlsTrigger;
    labShell.dataset.controlsOpen = 'true';
    panel.inert = false;
    panel.setAttribute('aria-hidden', 'false');
    controlsTrigger.setAttribute('aria-expanded', 'true');
    if (animate) gsap.fromTo(panel, { autoAlpha: 0, x: 10 }, { autoAlpha: 1, x: 0, duration: .2, ease: 'power2.out', overwrite: true, clearProps: 'transform,opacity,visibility' });
    else gsap.set(panel, { clearProps: 'transform,opacity,visibility' });
  };
  const closePanel = () => {
    if (panel.getAttribute('aria-hidden') === 'true') return;
    panel.setAttribute('aria-hidden', 'true');
    panel.inert = true;
    controlsTrigger.setAttribute('aria-expanded', 'false');
    delete labShell.dataset.controlsOpen;
    requestAnimationFrame(() => controlsOpener?.focus());
  };
  controlsTrigger.addEventListener('click', event => panel.getAttribute('aria-hidden') === 'true' ? openPanel(event.currentTarget) : closePanel());
  container.querySelector('[data-close-controls]').addEventListener('click', closePanel);
  panel.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
  container.querySelector('[data-reset-controls]').addEventListener('click', () => {
    state.look.values = [...state.baseValues];
    state.checkpoint(); buildControls(container, state, render); render(false); showToast('LOOK RESET');
  });
  buildControls(container, state, render);
  if (window.matchMedia('(min-width: 1280px)').matches) openPanel(null, { animate: false });

  const panelTabs = [...container.querySelectorAll('[data-panel-tab]')];
  const setActiveTab = (tab, { focus = false } = {}) => {
    panelTabs.forEach(button => {
      const active = button.dataset.panelTab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      if (active && focus) button.focus();
    });
    container.querySelector('[data-control-list]').querySelectorAll('.control-row').forEach(row => {
      row.hidden = row.dataset.tab !== tab;
    });
  };
  panelTabs.forEach((button, index) => {
    button.addEventListener('click', () => setActiveTab(button.dataset.panelTab));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const nextIndex = event.key === 'ArrowLeft' ? (index - 1 + panelTabs.length) % panelTabs.length
        : event.key === 'ArrowRight' ? (index + 1) % panelTabs.length
        : event.key === 'Home' ? 0 : panelTabs.length - 1;
      setActiveTab(panelTabs[nextIndex].dataset.panelTab, { focus: true });
    });
  });

  const contact = container.querySelector('[data-contact]'); const grid = container.querySelector('[data-contact-grid]');
  contact.addEventListener('keydown', trapModalFocus);
  container.querySelector('[data-six]').addEventListener('click', event => {
    grid.innerHTML = looks.map((look, i) => {
      const style = buildFilmStyle(look, state.analysis);
      return `<button class="contact-frame" data-look="${i}"><span class="mono">${String(i + 1).padStart(2,'0')}A</span><span class="contact-frame__image"><img src="${currentPhotoSource}" alt="${look.name} preview" style="filter:${style.filter}"><i class="contact-frame__grade" style="background:linear-gradient(180deg,rgb(${look.grade.highlight} / ${style.highlightOpacity}),transparent 48%,rgb(${look.grade.shadow} / ${style.shadowOpacity})),rgba(232,218,188,${style.fade})"></i><i class="contact-frame__grain" style="opacity:${style.grain}"></i><i class="contact-frame__vignette" style="box-shadow:inset 0 0 70px rgba(8,8,7,${style.vignette})"></i></span><strong>${look.name}</strong><small>${look.family}</small></button>`;
    }).join('');
    gsap.set(contact, { display: 'block' }); activateModal(contact, event.currentTarget, container.querySelector('[data-close-contact]')); gsap.fromTo(contact, { opacity: 0 }, { opacity: 1, duration: .2 }); gsap.fromTo('.contact-frame', { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .03, duration: .22, ease: 'power2.out' });
    grid.querySelectorAll('.contact-frame').forEach(button => button.addEventListener('click', () => { state.index = +button.dataset.look; state.look = normaliseLook(looks[state.index]); state.baseValues = [...state.look.values]; state.frame += 1; state.checkpoint(); render(false); buildControls(container, state, render); closeContact(); }));
  });
  const closeContact = () => {
    if (contact.getAttribute('aria-hidden') === 'true') return;
    gsap.to(contact, { opacity: 0, duration: .3, onComplete: () => { contact.style.display = 'none'; finishModalClose(contact); } });
  };
  container.querySelector('[data-close-contact]').addEventListener('click', closeContact);

  const inspectPanel = container.querySelector('[data-inspect-panel]');
  const inspectViewport = container.querySelector('[data-inspect-viewport]');
  const inspectOriginal = container.querySelector('[data-inspect-original]');
  const inspectDeveloped = container.querySelector('[data-inspect-developed]');
  const inspectClip = container.querySelector('[data-inspect-clip]');
  const inspectDivider = container.querySelector('[data-inspect-divider]');
  const histogram = container.querySelector('[data-histogram]');
  const clipping = container.querySelector('[data-clipping]');
  let inspectRenderUrl = null;
  inspectPanel.addEventListener('keydown', trapModalFocus);
  const renderHistogram = async () => {
    if (!photo.complete || !photo.naturalWidth) await photo.decode();
    const sample = document.createElement('canvas'); sample.width = 192; sample.height = 128;
    const sampleContext = sample.getContext('2d', { willReadFrequently: true });
    sampleContext.drawImage(photo, 0, 0, sample.width, sample.height);
    const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
    const bins = Array(64).fill(0); let shadowClip = 0; let highlightClip = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const luminance = Math.round(.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2]);
      bins[Math.min(63, Math.floor(luminance / 4))] += 1;
      if (luminance <= 3) shadowClip += 1; if (luminance >= 252) highlightClip += 1;
    }
    const context = histogram.getContext('2d'); const maximum = Math.max(...bins);
    context.clearRect(0, 0, histogram.width, histogram.height); context.fillStyle = '#e9e7df';
    bins.forEach((count, index) => context.fillRect(index * 4, histogram.height - (count / maximum) * histogram.height, 3, (count / maximum) * histogram.height));
    const count = pixels.length / 4;
    clipping.textContent = `${((shadowClip / count) * 100).toFixed(1)}% SHADOW / ${((highlightClip / count) * 100).toFixed(1)}% HIGH`;
  };
  const prepareInspect = async () => {
    inspectOriginal.src = currentPhotoSource;
    const proof = await renderPhotoBlob(photo, state.look, state.analysis, state.frame, 2400, .94);
    if (inspectRenderUrl) URL.revokeObjectURL(inspectRenderUrl);
    inspectRenderUrl = URL.createObjectURL(proof.blob);
    inspectDeveloped.src = inspectRenderUrl;
    inspectDeveloped.style.filter = 'none';
    inspectClip.style.clipPath = `inset(0 ${100 - +inspectDivider.value}% 0 0)`;
    inspectClip.parentElement.style.setProperty('--split', `${inspectDivider.value}%`);
    container.querySelector('[data-inspect-recipe]').textContent = currentRecipeId();
    await renderHistogram();
  };
  const closeInspect = () => {
    if (inspectPanel.getAttribute('aria-hidden') === 'true') return;
    gsap.to(inspectPanel, { opacity: 0, duration: .2, onComplete: () => finishModalClose(inspectPanel) });
  };
  container.querySelector('[data-inspect]').addEventListener('click', async event => {
    activateModal(inspectPanel, event.currentTarget, container.querySelector('[data-close-inspect]'));
    gsap.fromTo(inspectPanel, { opacity: 0 }, { opacity: 1, duration: .18 });
    try { await prepareInspect(); } catch { clipping.textContent = 'PREVIEW UNAVAILABLE'; }
  });
  container.querySelector('[data-close-inspect]').addEventListener('click', closeInspect);
  inspectDivider.addEventListener('input', () => { inspectClip.style.clipPath = `inset(0 ${100 - +inspectDivider.value}% 0 0)`; inspectClip.parentElement.style.setProperty('--split', `${inspectDivider.value}%`); });
  container.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => {
    inspectViewport.dataset.zoom = button.dataset.zoom;
    container.querySelectorAll('[data-zoom]').forEach(item => item.classList.toggle('is-active', item === button));
  }));

  const rollPanel = container.querySelector('[data-roll-panel]');
  const rollList = container.querySelector('[data-roll-list]');
  const rollCurrent = container.querySelector('[data-roll-current]');
  const rollInput = container.querySelector('[data-roll-input]');
  const rollUrls = [];
  const rollFrames = [{ name: photoMode === 'upload' ? 'Loaded frame' : 'Demo frame', source: currentPhotoSource }];
  let rollIndex = 0; let referenceIndex = 0;
  rollPanel.addEventListener('keydown', trapModalFocus);
  const renderRoll = () => {
    rollCurrent.textContent = `FRAME ${String(rollIndex + 1).padStart(2, '0')} / ${String(rollFrames.length).padStart(2, '0')}`;
    rollList.innerHTML = rollFrames.map((item, index) => `<button data-roll-frame="${index}" data-reference="${index === referenceIndex}" class="${index === rollIndex ? 'is-current' : ''}"><span class="roll-thumb"><img src="${item.source}" alt="${item.name}"><i>${index === referenceIndex ? 'REFERENCE' : String(index + 1).padStart(2, '0')}</i></span><strong>${item.name}</strong><small class="mono">${index === rollIndex ? 'IN DEVELOP' : 'READY'}</small></button>`).join('');
    rollList.querySelectorAll('[data-roll-frame]').forEach(button => button.addEventListener('click', () => {
      rollIndex = +button.dataset.rollFrame; setPhotoSource(rollFrames[rollIndex].source); renderRoll();
    }));
  };
  const closeRoll = () => {
    if (rollPanel.getAttribute('aria-hidden') === 'true') return;
    gsap.to(rollPanel, { opacity: 0, duration: .2, onComplete: () => finishModalClose(rollPanel) });
  };
  container.querySelector('[data-roll]').addEventListener('click', event => {
    renderRoll(); activateModal(rollPanel, event.currentTarget, container.querySelector('[data-close-roll]'));
    gsap.fromTo(rollPanel, { opacity: 0 }, { opacity: 1, duration: .18 });
  });
  container.querySelector('[data-close-roll]').addEventListener('click', closeRoll);
  rollInput.addEventListener('change', () => {
    const files = [...rollInput.files].filter(file => file.type.startsWith('image/')).slice(0, Math.max(0, 100 - rollFrames.length));
    if (photoMode !== 'upload' && rollFrames.length === 1 && rollFrames[0].source === samplePhoto) { rollFrames.length = 0; rollIndex = 0; referenceIndex = 0; }
    files.forEach(file => { const source = URL.createObjectURL(file); rollUrls.push(source); rollFrames.push({ name: file.name, source }); });
    if (rollFrames[0]) setPhotoSource(rollFrames[0].source);
    renderRoll(); showToast(`${files.length} FRAME${files.length === 1 ? '' : 'S'} ADDED TO ROLL`);
  });
  container.querySelector('[data-set-reference]').addEventListener('click', () => { referenceIndex = rollIndex; renderRoll(); showToast('REFERENCE FRAME SET'); });

  container.querySelector('[data-theme-toggle]').addEventListener('click', e => { const light = document.body.dataset.theme === 'lab-light'; document.body.dataset.theme = light ? 'darkroom' : 'lab-light'; e.currentTarget.textContent = light ? 'LIGHT' : 'DARKROOM'; });

  const exportPanel = container.querySelector('[data-export-panel]');
  exportPanel.addEventListener('keydown', trapModalFocus);
  const exportName = container.querySelector('[data-export-name]');
  const exportSize = container.querySelector('[data-export-size]');
  const updateExportSummary = () => {
    exportName.textContent = state.look.name;
    exportSize.textContent = photo.naturalWidth ? `${photo.naturalWidth} × ${photo.naturalHeight} PX` : 'READING ORIGINAL…';
  };
  const openExport = opener => {
    updateExportSummary(); activateModal(exportPanel, opener, container.querySelector('[data-export-photo]'));
    gsap.fromTo(exportPanel, { opacity: 0 }, { opacity: 1, duration: .18, overwrite: true });
  };
  const closeExport = () => {
    if (exportPanel.getAttribute('aria-hidden') === 'true') return;
    gsap.to(exportPanel, { opacity: 0, duration: .2, overwrite: true, onComplete: () => finishModalClose(exportPanel) });
  };
  container.querySelector('[data-export]').addEventListener('click', event => openExport(event.currentTarget));
  container.querySelector('[data-close-export]').addEventListener('click', closeExport);
  exportPanel.addEventListener('click', event => { if (event.target === exportPanel) closeExport(); });
  photo.addEventListener('load', updateExportSummary);

  container.querySelector('[data-export-xmp]').addEventListener('click', () => {
    const xmp = buildXmp(state.look, state.analysis);
    downloadBlob(new Blob([xmp], { type: 'application/rdf+xml' }), `Infinite Film — ${state.look.name}.xmp`);
    closeExport(); showToast('LIGHTROOM XMP EXPORTED');
  });
  container.querySelector('[data-export-photo]').addEventListener('click', async event => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true; button.classList.add('is-rendering'); showToast('RENDERING FULL-RES PHOTO…');
    try {
      const sizeOption = container.querySelector('[data-export-size-option]').value;
      const quality = +container.querySelector('[data-export-quality]').value;
      const { blob, width, height } = await renderPhotoBlob(photo, state.look, state.analysis, state.frame, sizeOption === 'full' ? 0 : +sizeOption, quality);
      const safeName = state.look.name.replace(/[\\/:*?"<>|]/g, '-');
      downloadBlob(blob, `Infinite Film — ${safeName} — ${width}x${height}.jpg`);
      closeExport(); showToast('DEVELOPED PHOTO EXPORTED');
    } catch {
      showToast('PHOTO EXPORT FAILED — TRY AGAIN');
    } finally {
      button.disabled = false; button.classList.remove('is-rendering');
    }
  });

  const key = e => {
    if (e.key.toLowerCase() === 'r' && !['INPUT','BUTTON'].includes(document.activeElement.tagName)) chooseLook(false);
    if (e.key === 'Escape') {
      if (activeModal === exportPanel) closeExport();
      else if (activeModal === contact) closeContact();
      else if (activeModal === inspectPanel) closeInspect();
      else if (activeModal === rollPanel) closeRoll();
      else if (panel.getAttribute('aria-hidden') === 'false') closePanel();
    }
  };
  window.addEventListener('keydown', key);
  gsap.fromTo('.lab-photo-wrap', { clipPath: 'inset(50% 0)' }, { clipPath: 'inset(0% 0)', duration: .85, ease: 'power4.inOut' });
  cleanup = () => { window.removeEventListener('keydown', key); photo.removeEventListener('load', analyse); rollUrls.forEach(url => URL.revokeObjectURL(url)); if (inspectRenderUrl) URL.revokeObjectURL(inspectRenderUrl); };
}

barba.init({
  preventRunning: true,
  transitions: [{
    name: 'film-shutter',
    async leave({ current }) {
      cleanup();
      const curtain = document.querySelector('.page-transition');
      gsap.set(curtain, { display: 'grid', yPercent: 100 });
      await gsap.to(curtain, { yPercent: 0, duration: .48, ease: 'power4.inOut' });
      current.container.style.display = 'none';
    },
    async enter({ next }) {
      window.scrollTo(0,0);
      const nextTitle = new DOMParser().parseFromString(next.html, 'text/html').title;
      if (nextTitle) document.title = nextTitle;
      const curtain = document.querySelector('.page-transition');
      await gsap.to(curtain, { yPercent: -100, duration: .58, ease: 'power4.inOut', onComplete: () => gsap.set(curtain, { display: 'none', yPercent: 100 }) });
      initPage(next.container);
    }
  }]
});

function initPage(container) {
  if (container.dataset.barbaNamespace === 'home') initHome(container);
  if (container.dataset.barbaNamespace === 'info') initInfo(container);
  if (container.dataset.barbaNamespace === 'lab') initLab(container);
}

initPage(document.querySelector('[data-barba="container"]'));
