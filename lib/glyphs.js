"use strict";

const fs = require("fs");
const path = require("path");
const opentype = require("opentype.js");

const BUNDLED_FONT = path.join(__dirname, "..", "assets", "fonts", "DejaVuSansMono.ttf");

const FONT_CANDIDATES = [
  process.env.GLYPHTER_FONT,
  BUNDLED_FONT,
].filter(Boolean);

const fontCache = new Map();
const glyphCache = new Map();

function resolveFont(fontPath) {
  if (fontPath) {
    const resolved = path.isAbsolute(fontPath) ? fontPath : path.resolve(process.cwd(), fontPath);
    if (!fs.existsSync(resolved)) throw new Error(`Font tidak ditemukan: ${resolved}`);
    return resolved;
  }
  for (const candidate of FONT_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Font bawaan hilang: ${BUNDLED_FONT}. Set GLYPHTER_FONT atau kembalikan folder assets/fonts/.`,
  );
}

function loadFont(fontPath) {
  const resolved = resolveFont(fontPath);
  if (fontCache.has(resolved)) return fontCache.get(resolved);
  const font = opentype.loadSync(resolved);
  fontCache.set(resolved, font);
  return font;
}

function flattenPath(font, ch, fontSize) {
  const glyph = font.charToGlyph(ch);
  const advance = font.getAdvanceWidth(ch, fontSize);
  const pathData = glyph.getPath(0, 0, fontSize);
  const polygons = [];
  let current = null;

  for (const cmd of pathData.commands) {
    if (cmd.type === "M") {
      current = [[cmd.x, cmd.y]];
      polygons.push(current);
    } else if (cmd.type === "L") {
      if (!current) continue;
      current.push([cmd.x, cmd.y]);
    } else if (cmd.type === "Q") {
      if (!current) continue;
      const p0 = current[current.length - 1];
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const m = 1 - t;
        current.push([
          m * m * p0[0] + 2 * m * t * cmd.x1 + t * t * cmd.x,
          m * m * p0[1] + 2 * m * t * cmd.y1 + t * t * cmd.y,
        ]);
      }
    } else if (cmd.type === "C") {
      if (!current) continue;
      const p0 = current[current.length - 1];
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const m = 1 - t;
        current.push([
          m * m * m * p0[0] + 3 * m * m * t * cmd.x1 + 3 * m * t * t * cmd.x2 + t * t * t * cmd.x,
          m * m * m * p0[1] + 3 * m * m * t * cmd.y1 + 3 * m * t * t * cmd.y2 + t * t * t * cmd.y,
        ]);
      }
    }
  }

  return { polygons, advance, glyph };
}

function metrics(font) {
  const upm = font.unitsPerEm || 1000;
  const ascender = (font.ascender || upm * 0.8) / upm;
  const descender = (font.descender || -upm * 0.2) / upm;
  const advance = font.getAdvanceWidth("M", 1000) / 1000;
  return { upm, ascender, descender, lineEm: ascender - descender, advanceEm: advance || 0.6 };
}

function rasterize(font, ch, width, height) {
  const mask = new Float32Array(width * height);
  if (!ch || ch === " ") return mask;

  const m = metrics(font);
  const fontSize = Math.max(1, Math.min((height / m.lineEm) * 0.98, (width / m.advanceEm) * 0.98));
  const { polygons, advance, glyph } = flattenPath(font, ch, fontSize);
  if (!polygons.length || glyph.index === 0) return mask;

  const linePx = m.lineEm * fontSize;
  const baseline = (height - linePx) / 2 + m.ascender * fontSize;
  const dx = (width - advance) / 2;
  const dy = baseline;
  const subSamples = 4;

  for (let y = 0; y < height; y++) {
    for (let s = 0; s < subSamples; s++) {
      const sampleY = y + (s + 0.5) / subSamples;
      const crossings = [];

      for (const poly of polygons) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const ay = a[1] + dy;
          const by = b[1] + dy;
          if ((ay <= sampleY && by > sampleY) || (by <= sampleY && ay > sampleY)) {
            const t = (sampleY - ay) / (by - ay);
            crossings.push(a[0] + dx + t * (b[0] - a[0]));
          }
        }
      }

      if (crossings.length < 2) continue;
      crossings.sort((a, b) => a - b);

      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const from = Math.max(0, crossings[i]);
        const to = Math.min(width, crossings[i + 1]);
        if (to <= from) continue;
        for (let px = Math.max(0, Math.floor(from)); px < Math.ceil(to); px++) {
          const cover = Math.min(to, px + 1) - Math.max(from, px);
          if (cover > 0) mask[y * width + px] += cover / subSamples;
        }
      }
    }
  }

  for (let i = 0; i < mask.length; i++) {
    if (mask[i] > 1) mask[i] = 1;
  }

  return mask;
}

function glyphFor(fontPath, ch, width, height) {
  const font = loadFont(fontPath);
  const key = `${resolveFont(fontPath)}|${ch}|${width}|${height}`;
  const cached = glyphCache.get(key);
  if (cached) return cached;

  const mask = rasterize(font, ch, width, height);
  let ink = 0;
  for (let i = 0; i < mask.length; i++) ink += mask[i];
  const glyph = { char: ch, mask, ink: ink / (width * height), width, height, advance: font.getAdvanceWidth(ch, 1000) / 1000 };
  glyphCache.set(key, glyph);
  return glyph;
}

function glyphSet(fontPath, chars, width, height) {
  const list = [];
  for (const ch of chars) list.push(glyphFor(fontPath, ch, width, height));
  return list;
}

function clearCache() {
  glyphCache.clear();
  fontCache.clear();
}

module.exports = {
  loadFont,
  resolveFont,
  rasterize,
  glyphFor,
  glyphSet,
  metrics,
  clearCache,
  FONT_CANDIDATES,
  BUNDLED_FONT,
};