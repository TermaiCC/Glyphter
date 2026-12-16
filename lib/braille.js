"use strict";

const image = require("./image");
const ascii = require("./ascii");

const DOT_COORDS = [
  [0, 0, 0],
  [0, 1, 1],
  [0, 2, 2],
  [1, 0, 3],
  [1, 1, 4],
  [1, 2, 5],
  [0, 3, 6],
  [1, 3, 7],
];

const DEFAULTS = {
  cols: 100,
  levels: 2,
  method: "bayer4",
  colorMode: "mono",
};

function hash(x, y) {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return (h >>> 0) / 4294967295;
}

function threshold(method, x, y, intensity) {
  const amount = intensity === undefined ? 1 : intensity;
  if (method === "bluenoise" || method === "stipple") {
    return 0.5 + (hash(x * 3 + 1, y * 5 + 2) - 0.5) * amount;
  }
  if (method === "bayer8") {
    const matrix = require("../presets").matrices.bayer8;
    return 0.5 + (matrix.data[(y % 8) * 8 + (x % 8)] - 0.5) * amount;
  }
  const matrix = require("../presets").matrices.bayer4;
  return 0.5 + (matrix.data[(y % 4) * 4 + (x % 4)] - 0.5) * amount;
}

function render(img, opts = {}) {
  const cols = Math.max(1, Math.round(opts.cols || DEFAULTS.cols));
  const aspect = opts.cellAspect === undefined ? 0.85 : opts.cellAspect;
  const rows = Math.max(1, Math.round(opts.rows || cols * (img.height / img.width) * aspect));
  const dotCols = cols * 2;
  const dotRows = rows * 4;
  const small = image.resize(img, dotCols, dotRows);
  const gray = image.grayscale(small);
  const method = opts.method || DEFAULTS.method;
  const intensity = opts.intensity === undefined ? 1 : opts.intensity;
  const levels = Math.max(2, Math.round(opts.levels || DEFAULTS.levels));
  const colorMode = opts.colorMode || DEFAULTS.colorMode;
  const invert = !!opts.invert;
  const mapping = opts.mapping && opts.mapping > 0 ? opts.mapping : 1;

  const bits = new Uint8Array(cols * rows);
  const colors = new Uint8ClampedArray(cols * rows * 3);

  for (let dy = 0; dy < dotRows; dy++) {
    for (let dx = 0; dx < dotCols; dx++) {
      const si = dy * dotCols + dx;
      let value = Math.pow(Math.max(0, Math.min(1, gray[si])), mapping);
      if (invert) value = 1 - value;
      const t = threshold(method, dx, dy, intensity);
      const adjusted = value + (t - 0.5) * (1 / (levels - 1));
      const level = Math.max(0, Math.min(levels - 1, Math.round(Math.max(0, Math.min(1, adjusted)) * (levels - 1))));

      const cx = Math.floor(dx / 2);
      const cy = Math.floor(dy / 4);
      const ci = cy * cols + cx;
      const dotX = dx % 2;
      const dotY = dy % 4;

      if (level > 0) {
        for (const [x, y, bit] of DOT_COORDS) {
          if (x === dotX && y === dotY) {
            bits[ci] |= 1 << bit;
          }
        }
      }

      if (colorMode !== "mono") {
        const p = si * 4;
        colors[ci * 3] += small.data[p] / 8;
        colors[ci * 3 + 1] += small.data[p + 1] / 8;
        colors[ci * 3 + 2] += small.data[p + 2] / 8;
      }
    }
  }

  return {
    cols,
    rows,
    dotCols,
    dotRows,
    bits,
    colors,
    colorMode,
    levels,
    method,
    chars: Array.from({ length: 256 }, (_, i) => String.fromCharCode(0x2800 + i)),
  };
}

function toText(result, opts = {}) {
  const lines = [];
  for (let y = 0; y < result.rows; y++) {
    let line = "";
    for (let x = 0; x < result.cols; x++) {
      line += String.fromCharCode(0x2800 + result.bits[y * result.cols + x]);
    }
    if (opts.trimRight !== false) line = line.replace(/[\u2800]+$/, "");
    lines.push(line);
  }
  return lines.join("\n");
}

function toAnsi(result, opts = {}) {
  if (result.colorMode === "mono" || opts.colorMode === "mono" || opts.colorMode === "none") {
    return toText(result, opts);
  }
  const fg = image.parseColor(opts.fg || "#ffffff");
  const lines = [];
  for (let y = 0; y < result.rows; y++) {
    let line = "";
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const ch = String.fromCharCode(0x2800 + result.bits[i]);
      if (result.colorMode === "mono") {
        line += `\x1b[38;2;${fg[0]};${fg[1]};${fg[2]}m${ch}`;
      } else {
        line += `\x1b[38;2;${result.colors[i * 3]};${result.colors[i * 3 + 1]};${result.colors[i * 3 + 2]}m${ch}`;
      }
    }
    lines.push(line + "\x1b[0m");
  }
  return lines.join("\n");
}

module.exports = {
  render,
  toText,
  toAnsi,
  DOT_COORDS,
  DEFAULTS,
};