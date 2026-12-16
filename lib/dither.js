"use strict";

const presets = require("../presets");
const image = require("./image");
const ascii = require("./ascii");

const DEFAULTS = {
  method: "bayer8",
  levels: 2,
  intensity: 1,
  angle: 45,
  dotSize: 6,
  spacing: 8,
  colorMode: "mono",
  fg: "#ffffff",
  bg: "#000000",
  palette: "gameboy",
};

const SHADE_RAMPS = {
  2: " █",
  3: " ▒█",
  4: " ░▒▓█",
  5: " ░▒▓█",
  8: " .:-=+*#",
  16: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
};

function rampFor(levels) {
  if (SHADE_RAMPS[levels]) return SHADE_RAMPS[levels];
  const source = presets.charsets.standard;
  const out = [];
  for (let i = 0; i < levels; i++) {
    out.push(source[Math.round((i / Math.max(1, levels - 1)) * (source.length - 1))]);
  }
  return out.join("");
}

function hash2(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return (h >>> 0) / 4294967295;
}

function rotate(x, y, angleDeg) {
  const a = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return [x * cos - y * sin, x * sin + y * cos];
}

function thresholdAt(method, x, y, opts, matrix) {
  const intensity = opts.intensity === undefined ? 1 : opts.intensity;

  switch (method) {
    case "threshold":
      return intensity * 0.5 + (1 - intensity) * 0.5;
    case "bluenoise":
      return 0.5 + (hash2(x, y) - 0.5) * intensity;
    case "stipple": {
      const grain = hash2(x * 7 + 13, y * 11 + 7);
      const coarse = hash2(Math.floor(x / 2), Math.floor(y / 2));
      return 0.5 + ((grain * 0.4 + coarse * 0.6) - 0.5) * intensity;
    }
    case "halftone": {
      const size = Math.max(1, opts.dotSize || 6);
      const [u, v] = rotate(x, y, opts.angle === undefined ? 45 : opts.angle);
      const cx = Math.floor(u / size);
      const cy = Math.floor(v / size);
      const fx = u / size - cx - 0.5;
      const fy = v / size - cy - 0.5;
      const shape = opts.dotShape || "round";
      let dist;
      if (shape === "square") dist = Math.max(Math.abs(fx), Math.abs(fy)) / 0.5;
      else if (shape === "diamond") dist = (Math.abs(fx) + Math.abs(fy)) / 0.5;
      else dist = Math.hypot(fx, fy) / 0.7071;
      return 0.5 + (Math.min(1, dist) - 0.5) * intensity;
    }
    case "engraving": {
      const spacing = Math.max(2, opts.spacing || 8);
      const phase = ((y % spacing) + spacing) % spacing;
      return 0.5 + ((phase / spacing) - 0.5) * intensity;
    }
    case "crosshatch": {
      const spacing = Math.max(2, opts.spacing || 8);
      const a = (((x + y) % spacing) + spacing) % spacing / spacing;
      const b = (((x - y) % spacing) + spacing) % spacing / spacing;
      const pattern = Math.min(a, b);
      return 0.5 + (pattern - 0.5) * intensity;
    }
    default: {
      const data = matrix || presets.matrices.bayer8;
      const size = data.size;
      const value = data.data[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
      return 0.5 + (value - 0.5) * intensity;
    }
  }
}

function matrixFor(method) {
  return presets.matrices[method] || null;
}

function sortPalette(palette) {
  return palette
    .map((hex) => {
      const rgb = image.parseColor(hex);
      return { hex, rgb, lum: image.luma(rgb[0], rgb[1], rgb[2]) };
    })
    .sort((a, b) => a.lum - b.lum);
}

function resolvePalette(opts) {
  if (opts.palette && Array.isArray(opts.palette)) return sortPalette(opts.palette);
  const name = opts.palette || DEFAULTS.palette;
  const palette = presets.palettes[name];
  if (!palette) return sortPalette(presets.palettes.mono);
  return sortPalette(palette);
}

function paintColors(indices, colors, total, levels, palette, opts) {
  const fg = image.parseColor(opts.fg || DEFAULTS.fg);
  const bg = image.parseColor(opts.bg || DEFAULTS.bg);
  for (let i = 0; i < total; i++) {
    const level = indices[i];
    const p = i * 4;
    if (palette && palette.length) {
      const position = Math.round((level / Math.max(1, levels - 1)) * (palette.length - 1));
      const color = palette[Math.max(0, Math.min(palette.length - 1, position))].rgb;
      colors[p] = color[0];
      colors[p + 1] = color[1];
      colors[p + 2] = color[2];
      colors[p + 3] = 255;
      continue;
    }
    const mix = levels === 2 ? level : level / (levels - 1);
    colors[p] = bg[0] + (fg[0] - bg[0]) * mix;
    colors[p + 1] = bg[1] + (fg[1] - bg[1]) * mix;
    colors[p + 2] = bg[2] + (fg[2] - bg[2]) * mix;
    colors[p + 3] = 255;
  }
}

function cmykHalftone(img, opts) {
  const { width: w, height: h, data } = img;
  const colors = new Uint8ClampedArray(w * h * 4);
  const indices = new Int32Array(w * h);
  const size = Math.max(2, Math.round(opts.dotSize || 6));
  const angles = opts.cmykAngles || { cyan: 15, magenta: 75, yellow: 0, black: 45 };
  const screen = (x, y, value, angle) => {
    const [u, v] = rotate(x, y, angle);
    const fx = u / size - Math.floor(u / size) - 0.5;
    const fy = v / size - Math.floor(v / size) - 0.5;
    const dist = Math.min(1, Math.hypot(fx, fy) / 0.7071);
    return value > dist ? 1 : 0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const k = 1 - Math.max(r, g, b);
      const divisor = Math.max(1e-6, 1 - k);
      const c = (1 - r - k) / divisor;
      const m = (1 - g - k) / divisor;
      const yellow = (1 - b - k) / divisor;

      const co = screen(x, y, c, angles.cyan);
      const mo = screen(x, y, m, angles.magenta);
      const yo = screen(x, y, yellow, angles.yellow);
      const ko = screen(x, y, k, angles.black);

      const rr = (1 - Math.min(1, co + ko)) * 255;
      const gg = (1 - Math.min(1, mo + ko)) * 255;
      const bb = (1 - Math.min(1, yo + ko)) * 255;
      colors[i] = rr;
      colors[i + 1] = gg;
      colors[i + 2] = bb;
      colors[i + 3] = 255;
      indices[y * w + x] = Math.round(((rr + gg + bb) / 3 / 255) * 3);
    }
  }

  return {
    width: w,
    height: h,
    cols: w,
    rows: h,
    method: "cmyk",
    levels: 4,
    colorMode: "rgb",
    indices,
    colors,
    palette: null,
    ramp: rampFor(4),
    options: { intensity: opts.intensity === undefined ? 1 : opts.intensity, dotSize: size },
  };
}

function render(img, opts = {}) {
  const method = opts.method || DEFAULTS.method;
  const cols = Math.max(1, Math.round(opts.cols || ascii.DEFAULT_COLUMNS));
  const aspect = opts.cellAspect === undefined ? 0.85 : opts.cellAspect;
  const rows = Math.max(1, Math.round(opts.rows || cols * (img.height / img.width) * aspect));
  const small = image.resize(img, cols, rows);
  if (method === "cmyk") return cmykHalftone(small, opts);
  const gray = image.grayscale(small);

  const colorMode = opts.colorMode || DEFAULTS.colorMode;
  const intensity = opts.intensity === undefined ? 1 : opts.intensity;
  const palette = colorMode === "palette" || opts.palette ? resolvePalette(opts) : null;
  const levels = Math.max(2, Math.round(opts.levels || (palette ? palette.length : 2)));
  const matrix = matrixFor(method);

  const indices = new Int32Array(cols * rows);
  const colors = new Uint8ClampedArray(cols * rows * 4);

  if (method === "fs" || method === "atkinson") {
    const buffer = Float32Array.from(gray);
    const serpentine = opts.serpentine !== false;
    for (let y = 0; y < rows; y++) {
      const reverse = serpentine && y % 2 === 1;
      for (let step = 0; step < cols; step++) {
        const x = reverse ? cols - 1 - step : step;
        const i = y * cols + x;
        const old = buffer[i];
        const level = Math.round(old * (levels - 1)) / (levels - 1);
        const error = old - level;
        indices[i] = Math.max(0, Math.min(levels - 1, Math.round(level * (levels - 1))));
        const dir = reverse ? -1 : 1;
        const spreads =
          method === "fs"
            ? [
                [x + dir, y, 7 / 16],
                [x - dir, y + 1, 3 / 16],
                [x, y + 1, 5 / 16],
                [x + dir, y + 1, 1 / 16],
              ]
            : [
                [x + dir, y, 1 / 8],
                [x + 2 * dir, y, 1 / 8],
                [x - dir, y + 1, 1 / 8],
                [x, y + 1, 1 / 8],
                [x + dir, y + 1, 1 / 8],
                [x, y + 2, 1 / 8],
              ];
        for (const [nx, ny, weight] of spreads) {
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          buffer[ny * cols + nx] += error * weight * intensity;
        }
      }
    }

    paintColors(indices, colors, cols * rows, levels, palette, opts);
  } else if (colorMode === "rgb") {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const p = i * 4;
        const t = thresholdAt(method, x, y, opts, matrix) - 0.5;
        const offset = t * (255 / (levels - 1));
        const r = small.data[p] + offset;
        const g = small.data[p + 1] + offset;
        const b = small.data[p + 2] + offset;
        const step = 255 / (levels - 1);
        const qr = Math.max(0, Math.min(255, Math.round(r / step) * step));
        const qg = Math.max(0, Math.min(255, Math.round(g / step) * step));
        const qb = Math.max(0, Math.min(255, Math.round(b / step) * step));
        colors[p] = qr;
        colors[p + 1] = qg;
        colors[p + 2] = qb;
        colors[p + 3] = 255;
        indices[i] = Math.round((qr + qg + qb) / 3 / step);
      }
    }
  } else {
    const fg = image.parseColor(opts.fg || DEFAULTS.fg);
    const bg = image.parseColor(opts.bg || DEFAULTS.bg);

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const value = gray[i];
        const t = thresholdAt(method, x, y, opts, matrix);
        const adjusted = value + (t - 0.5) * (1 / (levels - 1));
        let level = Math.round(Math.max(0, Math.min(1, adjusted)) * (levels - 1));
        level = Math.max(0, Math.min(levels - 1, level));
        indices[i] = level;

        const p = i * 4;
        if (palette && (colorMode === "palette" || colorMode === "mono")) {
          const color = palette[Math.min(palette.length - 1, Math.round((level / (levels - 1)) * (palette.length - 1)))].rgb;
          colors[p] = color[0];
          colors[p + 1] = color[1];
          colors[p + 2] = color[2];
          colors[p + 3] = 255;
        } else {
          const mix = levels === 2 ? level : level / (levels - 1);
          colors[p] = bg[0] + (fg[0] - bg[0]) * mix;
          colors[p + 1] = bg[1] + (fg[1] - bg[1]) * mix;
          colors[p + 2] = bg[2] + (fg[2] - bg[2]) * mix;
          colors[p + 3] = 255;
        }
      }
    }
  }

  if (palette && colorMode === "palette") {
    for (let i = 0; i < cols * rows; i++) {
      const p = i * 4;
      if (colors[p + 3] === 0 && indices[i] > 0) continue;
    }
  }

  return {
    width: cols,
    height: rows,
    cols,
    rows,
    method,
    levels,
    colorMode,
    indices,
    colors,
    palette: palette ? palette.map((entry) => entry.hex) : null,
    ramp: rampFor(levels),
    options: {
      intensity,
      angle: opts.angle === undefined ? DEFAULTS.angle : opts.angle,
      dotSize: opts.dotSize || DEFAULTS.dotSize,
      spacing: opts.spacing || DEFAULTS.spacing,
    },
  };
}

function toText(result, opts = {}) {
  const ramp = opts.ramp || result.ramp;
  const chars = Array.from(ramp);
  const lines = [];
  for (let y = 0; y < result.rows; y++) {
    let line = "";
    for (let x = 0; x < result.cols; x++) {
      const level = result.indices[y * result.cols + x];
      const index = Math.round((level / Math.max(1, result.levels - 1)) * (chars.length - 1));
      line += chars[Math.max(0, Math.min(chars.length - 1, index))];
    }
    if (opts.trimRight !== false) line = line.replace(/\s+$/, "");
    lines.push(line);
  }
  return lines.join("\n");
}

function toAnsi(result, opts = {}) {
  if (result.colorMode === "mono" && opts.colorMode !== "original") {
    return toText(result, opts);
  }
  const lines = [];
  for (let y = 0; y < result.rows; y++) {
    let line = "";
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const p = i * 4;
      const ramp = Array.from(opts.ramp || result.ramp);
      const level = result.indices[i];
      const ch = ramp[Math.max(0, Math.min(ramp.length - 1, Math.round((level / Math.max(1, result.levels - 1)) * (ramp.length - 1))))];
      const r = result.colors[p];
      const g = result.colors[p + 1];
      const b = result.colors[p + 2];
      line += `\x1b[38;2;${r};${g};${b}m${ch}`;
    }
    lines.push(line + "\x1b[0m");
  }
  return lines.join("\n");
}

module.exports = {
  render,
  toText,
  toAnsi,
  rampFor,
  DEFAULTS,
};