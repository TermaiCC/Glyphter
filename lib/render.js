"use strict";

const image = require("./image");
const glyphs = require("./glyphs");
const ascii = require("./ascii");
const presets = require("../presets");
const brailleLib = require("./braille");

function ensureGlyphs(grid, cellW, cellH, opacityChars) {
  const set = new Map();
  for (const ch of grid.chars) {
    if (opacityChars && !opacityChars.has(ch)) continue;
    set.set(ch, glyphs.glyphFor(grid.options.font, ch, cellW, cellH));
  }
  return set;
}

function resolveColorMode(opts, fallback) {
  return opts.colorMode || fallback || "original";
}

function cellColor(grid, index, opts) {
  const mode = resolveColorMode(opts, "original");
  if (mode === "mono" || mode === "none") return image.parseColor(opts.fg || "#ffffff");
  const color = ascii.colorAt(grid, index, opts);
  return color;
}

function renderAsciiImage(grid, opts = {}) {
  const cellW = Math.max(2, Math.round(opts.cellWidth || 8));
  const cellH = Math.max(2, Math.round(opts.cellHeight || cellW * 2));
  const width = grid.cols * cellW;
  const height = grid.rows * cellH;
  const bg = image.parseColor(opts.bg || "#000000");
  const out = image.create(width, height, [bg[0], bg[1], bg[2], 255]);
  const cache = ensureGlyphs(grid, cellW, cellH);
  const opacity = opts.opacity === undefined ? 1 : Math.max(0, Math.min(1, opts.opacity));
  const mono = resolveColorMode(opts, "original") === "mono" || resolveColorMode(opts, "original") === "none";

  const paletteColors = opts.paletteColors || null;

  for (let y = 0; y < grid.rows; y++) {
    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      const ch = grid.chars[grid.indices[i]];
      const glyph = cache.get(ch);
      if (!glyph) continue;

      let color;
      if (mono) color = image.parseColor(opts.fg || "#ffffff");
      else {
        color = [grid.colors[i * 3], grid.colors[i * 3 + 1], grid.colors[i * 3 + 2]];
        if (paletteColors && paletteColors.length) {
          let best = paletteColors[0];
          let bestDist = Infinity;
          for (const candidate of paletteColors) {
            const dr = color[0] - candidate[0];
            const dg = color[1] - candidate[1];
            const db = color[2] - candidate[2];
            const dist = dr * dr + dg * dg + db * db;
            if (dist < bestDist) {
              bestDist = dist;
              best = candidate;
            }
          }
          color = best;
        }
      }

      const ox = x * cellW;
      const oy = y * cellH;
      const mask = glyph.mask;
      for (let gy = 0; gy < cellH; gy++) {
        let dst = ((oy + gy) * width + ox) * 4;
        let src = gy * cellW;
        for (let gx = 0; gx < cellW; gx++) {
          const alpha = mask[src + gx] * opacity;
          if (alpha > 0.002) {
            const o = dst + gx * 4;
            out.data[o] = out.data[o] + (color[0] - out.data[o]) * alpha;
            out.data[o + 1] = out.data[o + 1] + (color[1] - out.data[o + 1]) * alpha;
            out.data[o + 2] = out.data[o + 2] + (color[2] - out.data[o + 2]) * alpha;
          }
        }
      }
    }
  }

  return out;
}

function renderDitherImage(result, opts = {}) {
  const pixel = Math.max(1, Math.round(opts.pixel || 8));
  const width = result.cols * pixel;
  const height = result.rows * pixel;
  const out = { width, height, data: new Uint8ClampedArray(width * height * 4) };

  for (let y = 0; y < result.rows; y++) {
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const p = i * 4;

      let r, g, b;
      if (result.colorMode === "mono" || result.colorMode === "palette") {
        r = result.colors[p];
        g = result.colors[p + 1];
        b = result.colors[p + 2];
      } else {
        r = result.colors[p];
        g = result.colors[p + 1];
        b = result.colors[p + 2];
      }

      const ox = x * pixel;
      const oy = y * pixel;
      for (let dy = 0; dy < pixel; dy++) {
        let dst = ((oy + dy) * width + ox) * 4;
        for (let dx = 0; dx < pixel; dx++) {
          out.data[dst] = r;
          out.data[dst + 1] = g;
          out.data[dst + 2] = b;
          out.data[dst + 3] = 255;
          dst += 4;
        }
      }
    }
  }

  return out;
}

function renderBrailleImage(result, opts = {}) {
  const cellW = Math.max(2, Math.round(opts.cellWidth || 8));
  const cellH = Math.max(4, Math.round(opts.cellHeight || 16));
  const width = result.cols * cellW;
  const height = result.rows * cellH;
  const bg = image.parseColor(opts.bg || "#000000");
  const out = image.create(width, height, [bg[0], bg[1], bg[2], 255]);
  const dotW = cellW / 2;
  const dotH = cellH / 4;
  const fg = image.parseColor(opts.fg || "#ffffff");

  for (let y = 0; y < result.rows; y++) {
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const bits = result.bits[i];
      if (!bits) continue;
      const mono = result.colorMode === "mono";
      const color = mono ? fg : [result.colors[i * 3], result.colors[i * 3 + 1], result.colors[i * 3 + 2]];
      for (const [dx, dy, bit] of brailleLib.DOT_COORDS) {
        if (!(bits & (1 << bit))) continue;
        const ox = x * cellW + dx * dotW;
        const oy = y * cellH + dy * dotH;
        for (let py = 0; py < dotH; py++) {
          const rowStart = ((oy + py) * width + ox) * 4;
          for (let px = 0; px < dotW; px++) {
            const o = rowStart + px * 4;
            out.data[o] = color[0];
            out.data[o + 1] = color[1];
            out.data[o + 2] = color[2];
          }
        }
      }
    }
  }

  return out;
}

function escapeXml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderSVG(grid, opts = {}) {
  const cellW = (opts.cellWidth || 8) * 1;
  const cellH = (opts.cellHeight || 16) * 1;
  const width = grid.cols * cellW;
  const height = grid.rows * cellH;
  const bg = opts.bg || "#000000";
  const mono = resolveColorMode(opts, "original") === "mono";
  const fg = opts.fg || "#ffffff";
  const fontSize = cellH * (opts.fontScale || 1.02);
  const baseline = cellH * 0.8;

  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`);
  parts.push(`<rect width="100%" height="100%" fill="${bg}"/>`);
  parts.push(`<g font-family="DejaVu Sans Mono, Liberation Mono, monospace" font-size="${fontSize.toFixed(2)}" xml:space="preserve">`);

  for (let y = 0; y < grid.rows; y++) {
    const yPos = (y * cellH + baseline).toFixed(2);
    if (mono) {
      let line = "";
      for (let x = 0; x < grid.cols; x++) line += grid.chars[grid.indices[y * grid.cols + x]];
      parts.push(`<text x="0" y="${yPos}" fill="${fg}">${escapeXml(line)}</text>`);
      continue;
    }

    let runStart = 0;
    let runText = "";
    let runColor = null;
    const flush = (endX) => {
      if (!runText) return;
      const hex = image.toHex(runColor[0], runColor[1], runColor[2]);
      const runWidth = (endX - runStart) * cellW;
      parts.push(
        `<text x="${(runStart * cellW).toFixed(2)}" y="${yPos}" fill="${hex}" textLength="${runWidth.toFixed(2)}" lengthAdjust="spacingAndGlyphs">${escapeXml(runText)}</text>`,
      );
      runText = "";
    };

    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      const color = [grid.colors[i * 3], grid.colors[i * 3 + 1], grid.colors[i * 3 + 2]];
      if (runColor && (color[0] !== runColor[0] || color[1] !== runColor[1] || color[2] !== runColor[2])) {
        flush(x);
        runStart = x;
      }
      if (!runColor) {
        runColor = color;
        runStart = x;
      }
      runText += grid.chars[grid.indices[i]];
    }
    flush(grid.cols);
  }

  parts.push("</g></svg>");
  return parts.join("\n");
}

function renderDitherSVG(result, opts = {}) {
  const pixel = Math.max(1, Math.round(opts.pixel || 8));
  const width = result.cols * pixel;
  const height = result.rows * pixel;
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges">`);

  for (let y = 0; y < result.rows; y++) {
    let x = 0;
    while (x < result.cols) {
      const i = (y * result.cols + x) * 4;
      const hex = image.toHex(result.colors[i], result.colors[i + 1], result.colors[i + 2]);
      let run = 1;
      while (x + run < result.cols) {
        const j = (y * result.cols + x + run) * 4;
        if (image.toHex(result.colors[j], result.colors[j + 1], result.colors[j + 2]) !== hex) break;
        run++;
      }
      parts.push(`<rect x="${x * pixel}" y="${y * pixel}" width="${run * pixel}" height="${pixel}" fill="${hex}"/>`);
      x += run;
    }
  }

  parts.push("</svg>");
  return parts.join("\n");
}

module.exports = {
  renderAsciiImage,
  renderDitherImage,
  renderBrailleImage,
  renderSVG,
  renderDitherSVG,
};