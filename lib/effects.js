"use strict";

const image = require("./image");

function bloom(img, opts = {}) {
  const threshold = opts.threshold === undefined ? 0.3 : opts.threshold;
  const intensity = opts.intensity === undefined ? 1.5 : opts.intensity;
  const radius = opts.radius === undefined ? 12 : opts.radius;
  if (intensity <= 0) return img;

  const bright = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data.length) };
  for (let i = 0; i < img.data.length; i += 4) {
    const l = image.luma(img.data[i], img.data[i + 1], img.data[i + 2]);
    const factor = l > threshold ? (l - threshold) / (1 - threshold) : 0;
    bright.data[i] = img.data[i] * factor;
    bright.data[i + 1] = img.data[i + 1] * factor;
    bright.data[i + 2] = img.data[i + 2] * factor;
    bright.data[i + 3] = 255;
  }

  const blurred = image.boxBlur(bright, radius);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = img.data[i] + blurred.data[i] * intensity;
    out[i + 1] = img.data[i + 1] + blurred.data[i + 1] * intensity;
    out[i + 2] = img.data[i + 2] + blurred.data[i + 2] * intensity;
  }
  return { width: img.width, height: img.height, data: out };
}

function grain(img, opts = {}) {
  const intensity = opts.intensity === undefined ? 20 : opts.intensity;
  if (intensity <= 0) return img;
  const size = Math.max(1, Math.round(opts.size || 1));
  const seed = opts.seed === undefined ? Date.now() : opts.seed;
  const amount = (intensity / 100) * 128;
  const out = new Uint8ClampedArray(img.data);
  const cols = Math.ceil(img.width / size);

  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const n = (Math.sin((Math.floor(x / size) + 1) * 12.9898 + (Math.floor(y / size) + 1) * 78.233 + seed * 0.0001) * 43758.5453) % 1;
      const noise = (Math.abs(n) - 0.5) * amount;
      const i = (y * img.width + x) * 4;
      out[i] = img.data[i] + noise;
      out[i + 1] = img.data[i + 1] + noise;
      out[i + 2] = img.data[i + 2] + noise;
    }
  }
  return { width: img.width, height: img.height, data: out };
}

function chromatic(img, opts = {}) {
  const offset = Math.max(0, Math.round(opts.offset || 2));
  if (!offset) return img;
  const out = new Uint8ClampedArray(img.data);
  const w = img.width;
  const h = img.height;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const rx = Math.min(w - 1, Math.max(0, x - offset));
      const bx = Math.min(w - 1, Math.max(0, x + offset));
      out[i] = img.data[(y * w + rx) * 4];
      out[i + 2] = img.data[(y * w + bx) * 4 + 2];
    }
  }
  return { width: w, height: h, data: out };
}

function scanlines(img, opts = {}) {
  const opacity = opts.opacity === undefined ? 0.1 : opts.opacity;
  if (opacity <= 0) return img;
  const spacing = Math.max(1, Math.round(opts.spacing || 4));
  const out = new Uint8ClampedArray(img.data);
  for (let y = 0; y < img.height; y++) {
    if (y % spacing !== 0) continue;
    for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4;
      out[i] = img.data[i] * (1 - opacity);
      out[i + 1] = img.data[i + 1] * (1 - opacity);
      out[i + 2] = img.data[i + 2] * (1 - opacity);
    }
  }
  return { width: img.width, height: img.height, data: out };
}

function vignette(img, opts = {}) {
  const intensity = opts.intensity === undefined ? 0.5 : opts.intensity;
  if (intensity <= 0) return img;
  const radius = opts.radius === undefined ? 0.5 : opts.radius;
  const out = new Uint8ClampedArray(img.data);
  const cx = img.width / 2;
  const cy = img.height / 2;
  const maxDist = Math.hypot(cx, cy);

  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const dist = Math.hypot(x - cx, y - cy) / maxDist;
      const start = Math.max(0, Math.min(1, radius));
      const factor = dist <= start ? 1 : 1 - intensity * ((dist - start) / (1 - start));
      const i = (y * img.width + x) * 4;
      out[i] = img.data[i] * factor;
      out[i + 1] = img.data[i + 1] * factor;
      out[i + 2] = img.data[i + 2] * factor;
    }
  }
  return { width: img.width, height: img.height, data: out };
}

function phosphor(img, opts = {}) {
  const color = image.parseColor(opts.color || "#00ff66");
  const mix = opts.intensity === undefined ? 0.6 : opts.intensity;
  if (mix <= 0) return img;
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    const l = image.luma(img.data[i], img.data[i + 1], img.data[i + 2]);
    out[i] = img.data[i] * (1 - mix) + color[0] * l * mix;
    out[i + 1] = img.data[i + 1] * (1 - mix) + color[1] * l * mix;
    out[i + 2] = img.data[i + 2] * (1 - mix) + color[2] * l * mix;
  }
  return { width: img.width, height: img.height, data: out };
}

function crtCurve(img, opts = {}) {
  const amount = opts.amount === undefined ? 0.1 : opts.amount;
  if (amount <= 0) return img;
  const out = new Uint8ClampedArray(img.data.length);
  const w = img.width;
  const h = img.height;
  const cx = w / 2;
  const cy = h / 2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x - cx) / cx;
      const ny = (y - cy) / cy;
      const factor = 1 + amount * (nx * nx + ny * ny);
      const sx = Math.round(cx + nx * factor * cx);
      const sy = Math.round(cy + ny * factor * cy);
      const o = (y * w + x) * 4;
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 255;
        continue;
      }
      const s = (sy * w + sx) * 4;
      out[o] = img.data[s];
      out[o + 1] = img.data[s + 1];
      out[o + 2] = img.data[s + 2];
      out[o + 3] = 255;
    }
  }
  return { width: w, height: h, data: out };
}

function apply(img, effects = {}) {
  let result = img;
  if (effects.bloom && effects.bloom.enabled) result = bloom(result, effects.bloom);
  if (effects.chromatic && effects.chromatic.enabled) result = chromatic(result, effects.chromatic);
  if (effects.crtCurve && effects.crtCurve.enabled) result = crtCurve(result, effects.crtCurve);
  if (effects.scanlines && effects.scanlines.enabled) result = scanlines(result, effects.scanlines);
  if (effects.vignette && effects.vignette.enabled) result = vignette(result, effects.vignette);
  if (effects.grain && effects.grain.enabled) result = grain(result, effects.grain);
  if (effects.phosphor && effects.phosphor.enabled) result = phosphor(result, effects.phosphor);
  return result;
}

module.exports = {
  bloom,
  grain,
  chromatic,
  scanlines,
  vignette,
  phosphor,
  crtCurve,
  apply,
};