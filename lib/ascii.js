"use strict";

const presets = require("../presets");
const image = require("./image");
const glyphs = require("./glyphs");

const DEFAULT_COLUMNS = 100;
const DEFAULT_CELL_ASPECT = 0.5;
const MATCH_SAMPLES = 3;
const GLYPH_W = 24;
const GLYPH_H = 48;

function resolveCharset(charset) {
  if (!charset) return presets.charsets.standard;
  if (presets.charsets[charset]) return presets.charsets[charset];
  if (charset === "blocks") return presets.charsets.blocks;
  return String(charset);
}

function cellAspectOf(opts) {
  const value = opts.cellAspect === undefined ? DEFAULT_CELL_ASPECT : Number(opts.cellAspect);
  return value > 0 ? value : DEFAULT_CELL_ASPECT;
}

function gridSize(img, opts) {
  const cols = Math.max(1, Math.round(opts.cols || DEFAULT_COLUMNS));
  const aspect = cellAspectOf(opts);
  const rows = Math.max(1, Math.round(opts.rows || (cols * (img.height / img.width) * aspect)));
  return { cols, rows };
}

function sampleGlyph(glyph, samples) {
  const out = new Float32Array(samples * samples);
  const { mask, width, height } = glyph;
  for (let sy = 0; sy < samples; sy++) {
    for (let sx = 0; sx < samples; sx++) {
      let sum = 0;
      let count = 0;
      const x0 = Math.floor((sx * width) / samples);
      const x1 = Math.max(x0 + 1, Math.floor(((sx + 1) * width) / samples));
      const y0 = Math.floor((sy * height) / samples);
      const y1 = Math.max(y0 + 1, Math.floor(((sy + 1) * height) / samples));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += mask[y * width + x];
          count++;
        }
      }
      out[sy * samples + sx] = count ? sum / count : 0;
    }
  }
  return out;
}

function prepareGlyphs(opts, chars) {
  const samples = Math.max(1, Math.min(4, opts.sample || MATCH_SAMPLES));
  const set = glyphs.glyphSet(opts.font, chars, opts.glyphWidth || GLYPH_W, opts.glyphHeight || GLYPH_H);
  return {
    samples,
    list: set.map((glyph) => ({
      char: glyph.char,
      ink: glyph.ink,
      samples: sampleGlyph(glyph, samples),
      glyph,
    })),
  };
}

function analyze(img, opts = {}) {
  const charset = resolveCharset(opts.charset);
  const chars = Array.from(charset);
  if (!chars.length) throw new Error("Charset tidak boleh kosong.");

  const { cols, rows } = gridSize(img, opts);
  const cellW = img.width / cols;
  const cellH = img.height / rows;
  const samples = Math.max(1, Math.min(4, opts.sample || MATCH_SAMPLES));

  const glyphData = prepareGlyphs(opts, chars);
  const brightnessWeight = opts.weight === undefined ? 0.3 : Math.max(0, Math.min(1, Number(opts.weight)));
  const spatialWeight = 1 - brightnessWeight;
  const mapping = opts.mapping && opts.mapping > 0 ? opts.mapping : 1;
  const invert = opts.invert ? 1 : 0;
  const contrast = opts.localContrast === undefined ? 0 : Math.max(0, Math.min(1, opts.localContrast));

  const totalCells = cols * rows;
  const indices = new Int32Array(totalCells);
  const brightness = new Float32Array(totalCells);
  const colors = new Uint8ClampedArray(totalCells * 3);
  const cellSamples = new Float32Array(samples * samples);
  const data = img.data;

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let sumLuma = 0;
      let r = 0, g = 0, b = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = Math.min(img.width - 1, Math.floor((cx + (sx + 0.5) / samples) * cellW));
          const py = Math.min(img.height - 1, Math.floor((cy + (sy + 0.5) / samples) * cellH));
          const p = (py * img.width + px) * 4;
          const rr = data[p];
          const gg = data[p + 1];
          const bb = data[p + 2];

          let value = image.luma(rr, gg, bb);
          value = Math.pow(Math.max(0, value), mapping);
          if (invert) value = 1 - value;
          value = Math.min(1, Math.max(0, value));

          cellSamples[sy * samples + sx] = value;
          sumLuma += value;
          r += rr;
          g += gg;
          b += bb;
        }
      }

      const count = samples * samples;
      let average = sumLuma / count;

      if (contrast > 0) {
        let mean = 0;
        for (let s2 = 0; s2 < count; s2++) mean += cellSamples[s2];
        mean /= count;
        for (let s2 = 0; s2 < count; s2++) {
          const sharpened = mean + (cellSamples[s2] - mean) * (1 + contrast * 2);
          cellSamples[s2] = Math.min(1, Math.max(0, sharpened));
        }
      }

      if (average > 0.999) average = 0.999;

      let index;
      if (spatialWeight === 0) {
        index = Math.floor(average * chars.length);
      } else {
        const expected = average * (chars.length - 1);
        const invLen = 1 / chars.length;
        let best = Infinity;
        index = 0;

        for (let i = 0; i < glyphData.list.length; i++) {
          const candidate = glyphData.list[i];
          let squared = 0;
          for (let s = 0; s < count; s++) {
            const diff = cellSamples[s] - candidate.samples[s];
            squared += diff * diff;
          }
          const indexDist = Math.abs(i - expected) * invLen;
          const score = indexDist * brightnessWeight + (squared / count) * spatialWeight;
          if (score < best) {
            best = score;
            index = i;
          }
        }
      }

      if (index < 0) index = 0;
      if (index >= chars.length) index = chars.length - 1;

      const cell = cy * cols + cx;
      indices[cell] = index;
      brightness[cell] = average;
      colors[cell * 3] = r / count;
      colors[cell * 3 + 1] = g / count;
      colors[cell * 3 + 2] = b / count;
    }
  }

  return {
    cols,
    rows,
    charset,
    chars,
    indices,
    brightness,
    colors,
    cellAspect: cellAspectOf(opts),
    options: {
      weight: brightnessWeight,
      mapping,
      invert: !!opts.invert,
      font: glyphs.resolveFont(opts.font),
      samples,
    },
  };
}

function toText(grid, opts = {}) {
  const palette = opts.palette;
  const lines = [];
  for (let y = 0; y < grid.rows; y++) {
    let line = "";
    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      line += grid.chars[grid.indices[i]];
    }
    if (opts.trimRight !== false) line = line.replace(/\s+$/, "");
    lines.push(line);
  }
  return lines.join("\n");
}

function colorAt(grid, index, opts = {}) {
  const mode = opts.colorMode || "original";
  if (mode === "mono") return image.parseColor(opts.fg || "#ffffff");
  const cell = index * 3;
  let r = grid.colors[cell];
  let g = grid.colors[cell + 1];
  let b = grid.colors[cell + 2];
  if (mode === "palette") {
    const palette = opts.paletteColors;
    if (palette && palette.length) {
      let best = palette[0];
      let bestDist = Infinity;
      for (const color of palette) {
        const dr = r - color[0];
        const dg = g - color[1];
        const db = b - color[2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          best = color;
        }
      }
      return best;
    }
  }
  return [r, g, b];
}

function toAnsi(grid, opts = {}) {
  const bg = image.parseColor(opts.bg || "#000000");
  const useBg = opts.ansiBackground !== false;
  const lines = [];
  for (let y = 0; y < grid.rows; y++) {
    let line = "";
    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      const ch = grid.chars[grid.indices[i]];
      if (opts.colorMode === "mono" || opts.colorMode === "none") {
        line += ch;
        continue;
      }
      const color = colorAt(grid, i, opts);
      line += `\x1b[38;2;${color[0]};${color[1]};${color[2]}m${ch}`;
    }
    if (useBg) line = `\x1b[48;2;${bg[0]};${bg[1]};${bg[2]}m${line}`;
    lines.push(line + "\x1b[0m");
  }
  return lines.join("\n");
}

module.exports = {
  analyze,
  toText,
  toAnsi,
  colorAt,
  resolveCharset,
  gridSize,
  DEFAULT_COLUMNS,
};