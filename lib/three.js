"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const glyphs = require("./glyphs");

const THREE_BUNDLE = path.join(__dirname, "..", "assets", "three", "three.module.min.js.gz");
const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
const CONTROLS_BUNDLE = path.join(__dirname, "..", "assets", "three", "OrbitControls.js.gz");
const CONTROLS_CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
const CURVE_STEPS = 6;
const FONT_RESOLUTION = 1000;
const PRINTABLE_START = 33;
const PRINTABLE_END = 126;
const BRAILLE_START = 0x2800;
const BRAILLE_END = 0x28ff;
const SHADE_START = 0x2588;
const SHADE_END = 0x2593;
const SHADE_LEVELS = [1, 0.25, 0.5, 0.75];
const GLYPH_SIZE = 0.92;
const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const DEFAULTS = {
  depth: 22,
  depthMode: "brightness",
  characterSize: 1,
  spacing: 0.85,
  autoRotate: 0,
  background: "#000000",
  flatColor: null,
  colorMode: "original",
  wireframe: false,
  lit: false,
  glow: false,
  controls: true,
  hud: true,
  inline: true,
  fov: 45,
  yaw: 0,
  pitch: 0,
  zoom: 1,
  pixelRatio: 0,
  title: "glyphter · 3d",
  rotateSpeed: 0.55,
  zoomSpeed: 0.8,
  panSpeed: 0.8,
  damping: 0.08,
  bloom: false,
  bloomStrength: 1.2,
  bloomRadius: 0.6,
  bloomThreshold: 0.25,
  toneMapping: "none",
  toneMappingExposure: 1,
  transparent: false,
  panel: false,
  antialias: true,
  shadowMap: false,
  shadowOpacity: 0.35,
  bevel: 0.5,
  brightness: 1.12,
  contrast: 1,
  saturate: 1,
  depthStyle: null,
  depthScale: null,
};

const DEPTH_MODES = ["flat", "brightness", "density", "ripple", "stairs"];

let bundleCache = null;

let controlsCache = null;

function controlsBase64() {
  if (controlsCache) return controlsCache;
  if (!fs.existsSync(CONTROLS_BUNDLE)) {
    throw new Error(`Bundel OrbitControls tidak ditemukan: ${CONTROLS_BUNDLE}`);
  }
  controlsCache = fs.readFileSync(CONTROLS_BUNDLE).toString("base64");
  return controlsCache;
}

function bundleBase64() {
  if (bundleCache) return bundleCache;
  if (!fs.existsSync(THREE_BUNDLE)) {
    throw new Error(`Bundel Three.js tidak ditemukan: ${THREE_BUNDLE}`);
  }
  bundleCache = fs.readFileSync(THREE_BUNDLE).toString("base64");
  return bundleCache;
}

function flattenGlyph(glyph) {
  const contours = [];
  let current = null;

  for (const cmd of glyph.path.commands) {
    if (cmd.type === "M") {
      current = [[cmd.x, cmd.y]];
      contours.push(current);
      continue;
    }
    if (cmd.type === "L") {
      if (current) current.push([cmd.x, cmd.y]);
      continue;
    }
    if (cmd.type === "Q" || cmd.type === "C") {
      if (!current) continue;
      const start = current[current.length - 1];
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const u = 1 - t;
        if (cmd.type === "Q") {
          current.push([
            u * u * start[0] + 2 * u * t * cmd.x1 + t * t * cmd.x,
            u * u * start[1] + 2 * u * t * cmd.y1 + t * t * cmd.y,
          ]);
        } else {
          current.push([
            u * u * u * start[0] + 3 * u * u * t * cmd.x1 + 3 * u * t * t * cmd.x2 + t * t * t * cmd.x,
            u * u * u * start[1] + 3 * u * u * t * cmd.y1 + 3 * u * t * t * cmd.y2 + t * t * t * cmd.y,
          ]);
        }
      }
    }
  }

  return contours;
}

function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function circleContour(cx, cy, radius, segments) {
  const points = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return points;
}

function brailleContours(code, font) {
  const bits = code - BRAILLE_START;
  const advance = font.charToGlyph("M").advanceWidth;
  const radius = advance * 0.1;
  const columns = [advance * 0.3, advance * 0.7];
  const rowPitch = radius * 2.7;
  const top = font.ascender * 0.75;
  const contours = [];

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      const bit = row === 3 ? (col === 0 ? 0x40 : 0x80) : 1 << (row + col * 3);
      if (!(bits & bit)) continue;
      contours.push(circleContour(columns[col], top - row * rowPitch, radius, 12));
    }
  }

  return contours;
}

function shadeContours(code, font) {
  const level = SHADE_LEVELS[code - BRAILLE_START];
  if (!level) return null;

  const advance = font.charToGlyph("M").advanceWidth;
  const box = advance * 0.98;
  const left = (advance - box) / 2;
  const bottom = font.ascender * 0.02;
  const cell = box / 4;
  const marker = code - 0x2588;
  const threshold = marker === 3 ? 0 : (marker + 1) * 4;
  const contours = [];

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      if (marker !== 3 && BAYER4[row * 4 + col] >= threshold) continue;
      const x = left + col * cell;
      const y = bottom + (3 - row) * cell;
      contours.push([[x, y], [x + cell * 0.92, y], [x + cell * 0.92, y + cell * 0.92], [x, y + cell * 0.92]]);
    }
  }

  return contours;
}

function synthContours(ch, font) {
  const code = ch.charCodeAt(0);
  if (code >= BRAILLE_START && code <= BRAILLE_END) return brailleContours(code, font);
  if (code >= SHADE_START && code <= SHADE_END) return shadeContours(code, font);
  return null;
}

function buildTypeface(fontPath, extraChars) {
  const font = glyphs.loadFont(fontPath);
  const scale = FONT_RESOLUTION / font.unitsPerEm;
  const reference = font.charToGlyph("M").advanceWidth;
  const output = {};
  const codes = [];

  for (let code = PRINTABLE_START; code <= PRINTABLE_END; code++) {
    codes.push(String.fromCharCode(code));
  }
  if (extraChars) {
    for (const ch of extraChars) {
      if (codes.indexOf(ch) === -1 && ch !== " " && ch !== "\u2800") codes.push(ch);
    }
  }

  for (const ch of codes) {
    const glyph = font.charToGlyph(ch);
    const usable = glyph && glyph.index !== 0;
    let contours = usable ? flattenGlyph(glyph) : null;
    if (!contours || !contours.length) contours = synthContours(ch, font);
    if (!contours || !contours.length) continue;

    const advance = usable && glyph.advanceWidth ? glyph.advanceWidth : reference;

    const depths = contours.map((contour, index) => {
      const probe = [contour[0][0] + 0.01, contour[0][1] + 0.01];
      let depth = 0;
      for (let j = 0; j < contours.length; j++) {
        if (j !== index && pointInPolygon(probe, contours[j])) depth++;
      }
      return depth;
    });

    output[ch] = {
      ha: Math.round(advance * scale),
      d: depths,
      c: contours.map((contour) =>
        contour.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]).flat(),
      ),
    };
  }

  return {
    familyName: "Glyphter Mono",
    resolution: FONT_RESOLUTION,
    ascender: Math.round(font.ascender * scale),
    descender: Math.round(font.descender * scale),
    glyphs: output,
  };
}

function popcount(value) {
  let count = 0;
  let bits = value;
  while (bits) {
    count += bits & 1;
    bits >>= 1;
  }
  return count;
}

function cellAt(result, index) {
  const mode = result.mode || "ascii";

  if (mode === "braille") {
    const bits = result.bits[index];
    if (!bits) return null;
    return {
      ch: String.fromCharCode(0x2800 + bits),
      color: [result.colors[index * 3], result.colors[index * 3 + 1], result.colors[index * 3 + 2]],
      level: popcount(bits) / 8,
      weight: popcount(bits) / 8,
    };
  }

  if (mode === "dither") {
    const ramp = Array.from(result.ramp || " ");
    const level = result.indices[index];
    const position = Math.round((level / Math.max(1, result.levels - 1)) * (ramp.length - 1));
    const ch = ramp[Math.max(0, Math.min(ramp.length - 1, position))];
    if (!ch || ch === " ") return null;
    return {
      ch,
      color: [result.colors[index * 4], result.colors[index * 4 + 1], result.colors[index * 4 + 2]],
      level: level / Math.max(1, result.levels - 1),
      weight: 1,
    };
  }

  const ch = (result.chars || [])[result.indices[index]] || " ";
  if (ch === " " || ch === "\u2800") return null;
  return {
    ch,
    color: [result.colors[index * 3], result.colors[index * 3 + 1], result.colors[index * 3 + 2]],
    level: result.brightness ? result.brightness[index] : 0.5,
    weight: 1,
  };
}

function depthFor(cell, index, cols, opts) {
  const mode = opts.depthMode || DEFAULTS.depthMode;
  const x = index % cols;
  const y = Math.floor(index / cols);

  if (mode === "flat") return 0;
  if (mode === "ripple") return (Math.sin(x * 0.35) + Math.cos(y * 0.45) + 2) / 4;
  if (mode === "stairs") return (Math.floor((x + y) / 6) % 6) / 5;
  if (mode === "density") return cell.weight;
  return Math.max(0, Math.min(1, cell.level));
}

function sceneInstances(result, opts = {}) {
  const colorMode = opts.colorMode || DEFAULTS.colorMode;
  const colored = colorMode !== "mono" && colorMode !== "none";
  const total = result.cols * result.rows;
  const instances = [];
  const charsetCount = new Map();
  let peak = 0;

  for (let index = 0; index < total; index++) {
    const cell = cellAt(result, index);
    if (!cell) continue;
    const z = depthFor(cell, index, result.cols, opts);
    if (z > peak) peak = z;
    charsetCount.set(cell.ch, (charsetCount.get(cell.ch) || 0) + 1);
    instances.push({
      ch: cell.ch,
      x: (index % result.cols) - (result.cols - 1) / 2,
      y: (result.rows - 1) / 2 - Math.floor(index / result.cols),
      z,
      color: colored ? cell.color : null,
    });
  }

  return {
    instances,
    cols: result.cols,
    rows: result.rows,
    peak,
    glyphs: charsetCount.size,
    mode: result.mode || "ascii",
  };
}

const GLYPH_ORDER_START = 33;
const GLYPH_ORDER_END = 126;

function glyphIndexTable() {
  const table = [];
  for (let code = GLYPH_ORDER_START; code <= GLYPH_ORDER_END; code++) {
    table.push(String.fromCharCode(code));
  }
  return table;
}

const GLYPH_TABLE = glyphIndexTable();
const GLYPH_INDEX = new Map(GLYPH_TABLE.map((ch, index) => [ch, index]));

function encodeFrames(data, charList) {
  const cells = data.cols * data.rows;
  const frames = data.frames;
  const colors = data.colors;
  const chars = [" "].concat(charList || []);
  const index = new Map();
  for (let i = 1; i < chars.length; i++) index.set(chars[i], i);
  const flat = Buffer.alloc(frames.length * cells * 5);
  let offset = 0;

  for (let f = 0; f < frames.length; f++) {
    const row = frames[f];
    const rgb = colors ? colors[f] : null;
    for (let i = 0; i < cells; i++) {
      const ch = row[i] || " ";
      const glyph = index.get(ch) || 0;
      flat[offset++] = glyph;
      if (rgb) {
        const r = rgb[i * 3];
        const g = rgb[i * 3 + 1];
        const b = rgb[i * 3 + 2];
        flat[offset++] = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
        flat[offset++] = r;
        flat[offset++] = g;
        flat[offset++] = b;
      } else {
        flat[offset++] = Math.round(glyphBrightness(ch) * 255);
        flat[offset++] = 236;
        flat[offset++] = 240;
        flat[offset++] = 250;
      }
    }
  }

  return {
    chars: chars,
    count: frames.length,
    cells: cells,
    data: zlib.gzipSync(flat.subarray(0, offset), { level: 9 }).toString("base64"),
  };
}

const ASCII_DENSITY = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$";

function glyphBrightness(ch) {
  const code = ch.charCodeAt(0);
  if (code >= SHADE_START && code <= SHADE_END) return SHADE_LEVELS[code - SHADE_START];
  if (code >= BRAILLE_START && code <= BRAILLE_END) {
    let value = code & 0xff;
    let bits = 0;
    while (value) {
      bits += value & 1;
      value >>= 1;
    }
    return bits / 8;
  }
  const position = ASCII_DENSITY.indexOf(ch);
  if (position === -1) return 0;
  return position / (ASCII_DENSITY.length - 1);
}

function cellMetrics(typeface, settings) {
  const advance = (typeface.glyphs["M"] && typeface.glyphs["M"].ha) || 602;
  const aspect = Number(settings.cellAspect) > 0 ? Number(settings.cellAspect) : 0.85;
  const width = advance / FONT_RESOLUTION;
  return [Number(width.toFixed(5)), Number((width / aspect).toFixed(5))];
}

function htmlDocument(scene, typeface, opts = {}, video = null) {
  const settings = Object.assign({}, DEFAULTS, opts);
  const packed = scene.instances.map((entry) => [
    entry.ch,
    entry.x,
    entry.y,
    Number(entry.z.toFixed(3)),
    entry.color ? (entry.color[0] << 16) | (entry.color[1] << 8) | entry.color[2] : -1,
  ]);

  const payload = {
    mode: scene.mode,
    cols: scene.cols,
    rows: scene.rows,
    font: typeface,
    instances: packed,
    cell: cellMetrics(typeface, settings),
  };

  if (video) {
    payload.chars = video.chars;
    payload.frames = video.data;
    payload.count = video.count;
    payload.cells = video.cells;
    payload.fps = Number(video.fps) || 12;
    payload.audio = settings.audio || null;
    payload.instances = [];
  }

  const depthStyleScale = { flat: 0, layered: 1, extreme: 3 };
  const config = {
    depth: Number(settings.depth) * (settings.depthStyle && depthStyleScale[settings.depthStyle] !== undefined ? depthStyleScale[settings.depthStyle] : 1) * (Number(settings.depthScale) > 0 ? Number(settings.depthScale) : 1),
    size: Number(settings.characterSize),
    spacing: Number(settings.spacing),
    rotate: Number(settings.autoRotate),
    wireframe: !!settings.wireframe,
    lit: !!settings.lit,
    flatColor: settings.flatColor || null,
    hud: settings.hud !== false,
    glow: !!settings.glow,
    controls: !!settings.controls,
    fov: Number(settings.fov) || 45,
    yaw: Number(settings.yaw),
    pitch: Number(settings.pitch),
    zoom: Number(settings.zoom) || 1,
    ripple: settings.depthMode === "ripple",
    background: settings.background,
    gradient: !!(settings.bgTop || settings.bgBottom),
    bgTop: settings.bgTop || null,
    bgBottom: settings.bgBottom || null,
    fog: Number(settings.fog) || 0,
    grid: !!settings.grid,
    gridColor: settings.gridColor || "#3a4152",
    shadow: !!settings.shadow,
    wave: Number(settings.wave) || 0,
    float: Number(settings.float) || 0,
    reveal: Number(settings.reveal) || 0,
    turntable: Number(settings.turntable) || 0,
    stats: !!settings.stats,
    toolbar: settings.toolbar === true,
    paused: !!settings.paused,
    pan: settings.pan !== false,
    damping: Math.min(1, Math.max(0.02, Number(settings.damping) || 0.08)),
    rotateSpeed: Number(settings.rotateSpeed) > 0 ? Number(settings.rotateSpeed) : 0.55,
    zoomSpeed: Number(settings.zoomSpeed) > 0 ? Number(settings.zoomSpeed) : 0.8,
    panSpeed: Number(settings.panSpeed) > 0 ? Number(settings.panSpeed) : 0.8,
    bloom: !!settings.bloom,
    bloomStrength: Number(settings.bloomStrength) > 0 ? Number(settings.bloomStrength) : 1.2,
    bloomRadius: Number(settings.bloomRadius) >= 0 ? Number(settings.bloomRadius) : 0.6,
    bloomThreshold: Number(settings.bloomThreshold) >= 0 ? Number(settings.bloomThreshold) : 0.25,
    toneMapping: ["none", "linear", "reinhard", "cineon", "aces"].indexOf(settings.toneMapping) !== -1 ? settings.toneMapping : "none",
    toneMappingExposure: Number(settings.toneMappingExposure) > 0 ? Number(settings.toneMappingExposure) : 1,
    transparent: !!settings.transparent,
    panel: settings.panel === true,
    antialias: settings.antialias !== false,
    shadowMap: !!settings.shadowMap,
    shadowOpacity: Number(settings.shadowOpacity) >= 0 ? Number(settings.shadowOpacity) : 0.35,
    bevel: Number(settings.bevel) > 0 ? Number(settings.bevel) : 0.5,
    minZoom: Number(settings.minZoom) > 0 ? Number(settings.minZoom) : 0.35,
    maxZoom: Number(settings.maxZoom) > 0 ? Number(settings.maxZoom) : 4,
    sharp: !!settings.sharp,
    contrast: Number(settings.contrast) > 0 ? Number(settings.contrast) : 1,
    saturate: Number(settings.saturate) > 0 ? Number(settings.saturate) : 1,
    brightness: Number(settings.brightness) > 0 ? Number(settings.brightness) : 1.12,
    pixelRatio: Number(settings.pixelRatio),
  };

  const loader = settings.inline !== false
    ? `const raw = atob(${JSON.stringify(bundleBase64())});
const bytes = new Uint8Array(raw.length);
for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
const gzip = new DecompressionStream("gzip");
const sink = gzip.writable.getWriter();
sink.write(bytes);
sink.close();
const source = await new Response(gzip.readable).text();
const THREE = await import("data:text/javascript;base64," + btoa(unescape(encodeURIComponent(source))));
const controlsRaw = atob(${JSON.stringify(controlsBase64())});
const controlsBytes = new Uint8Array(controlsRaw.length);
for (let i = 0; i < controlsRaw.length; i++) controlsBytes[i] = controlsRaw.charCodeAt(i);
const controlsGzip = new DecompressionStream("gzip");
const controlsSink = controlsGzip.writable.getWriter();
controlsSink.write(controlsBytes);
controlsSink.close();
const controlsSource = await new Response(controlsGzip.readable).text();
const threeUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
const controlsUrl = URL.createObjectURL(new Blob([controlsSource], { type: "text/javascript" }));
const importMap = document.createElement("script");
importMap.type = "importmap";
importMap.textContent = JSON.stringify({ imports: { three: threeUrl, "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/" } });
document.head.appendChild(importMap);
const { OrbitControls } = await import(controlsUrl);`
    : `const THREE = await import(${JSON.stringify(THREE_CDN)});
const { OrbitControls } = await import(${JSON.stringify(CONTROLS_CDN)});`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${settings.title}</title>
<style>
  :root { color-scheme: dark; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${config.background}; }
  ${config.gradient ? `body { background: linear-gradient(180deg, ${config.bgTop || config.background} 0%, ${config.bgBottom || config.background} 100%); }` : ""}
  canvas { display: block; }
  #toolbar {
    position: fixed; right: 16px; top: 14px; z-index: 2; display: flex; gap: 6px;
    font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  #toolbar button {
    padding: 7px 11px; border: 1px solid rgba(127, 135, 152, .38); border-radius: 999px;
    background: rgba(7, 7, 12, .62); color: #9aa4ba; cursor: pointer; letter-spacing: .03em;
  }
  #toolbar button:hover { color: #d9e6ff; border-color: rgba(217, 230, 255, .6); }
  #toolbar[hidden] { display: none; }
  #fps {
    position: fixed; left: 16px; top: 14px; z-index: 2;
    font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #7f8798;
  }
  #fps:empty { display: none; }
  #hud {
    position: fixed; left: 16px; bottom: 14px; z-index: 2;
    font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #7f8798; letter-spacing: .02em; pointer-events: none;
  }
  #hud b { color: #d9e6ff; font-weight: 600; }
  #sound {
    position: fixed; right: 16px; bottom: 14px; z-index: 2; padding: 7px 13px;
    border: 1px solid rgba(127, 135, 152, .38); border-radius: 999px; background: rgba(7, 7, 12, .62);
    font: 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #9aa4ba;
    letter-spacing: .04em; cursor: pointer;
  }
  #sound[hidden] { display: none; }
  #sound.on { color: #d9e6ff; border-color: rgba(217, 230, 255, .5); }
  #panel {
    position: fixed; right: 16px; top: 52px; z-index: 3; width: 212px;
    background: rgba(7, 7, 12, .78); border: 1px solid rgba(127, 135, 152, .28); border-radius: 12px;
    padding: 10px 12px; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: #9aa4ba;
    backdrop-filter: blur(6px);
  }
  #panel[hidden] { display: none; }
  #panel .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0; }
  #panel label { letter-spacing: .03em; }
  #panel input[type="range"] { width: 104px; accent-color: #9aa4ba; }
  #panel input[type="color"] { width: 44px; height: 22px; border: 1px solid rgba(127, 135, 152, .38); border-radius: 6px; background: transparent; padding: 0; }
  #panel select { background: rgba(7, 7, 12, .9); color: #d9e6ff; border: 1px solid rgba(127, 135, 152, .38); border-radius: 6px; font: inherit; padding: 2px 4px; }
  #panel .val { min-width: 34px; text-align: right; color: #d9e6ff; }
  #panel .head { display: flex; justify-content: space-between; align-items: center; color: #d9e6ff; letter-spacing: .06em; margin-bottom: 4px; }
  #panel button { background: transparent; border: 1px solid rgba(127, 135, 152, .38); border-radius: 999px; color: #9aa4ba; font: inherit; padding: 3px 9px; cursor: pointer; }
  #panel button:hover { color: #d9e6ff; border-color: rgba(217, 230, 255, .6); }
  #panelToggle {
    position: fixed; right: 16px; top: 52px; z-index: 3; padding: 7px 13px;
    border: 1px solid rgba(127, 135, 152, .38); border-radius: 999px; background: rgba(7, 7, 12, .62);
    font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #9aa4ba; cursor: pointer;
  }
  #panelToggle[hidden] { display: none; }
  #panelToggle:hover { color: #d9e6ff; border-color: rgba(217, 230, 255, .6); }
</style>
</head>
<body>
${config.hud ? '<div id="hud"></div>' : ''}
${config.stats ? '<div id="fps"></div>' : ''}
${config.toolbar ? `<div id="toolbar">
  <button data-action="reset" title="Reset view (R)">⟲ reset</button>
  <button data-action="wireframe" title="Wireframe (W)">▦ wire</button>
  <button data-action="snapshot" title="Save PNG (S)">⬇ png</button>
  <button data-action="fullscreen" title="Fullscreen (F)">⤢ full</button>
</div>` : ''}
<button id="sound" hidden>♪ sound off</button>
${config.panel ? `<button id="panelToggle" hidden>⚙ controls</button>
<div id="panel" hidden>
  <div class="head"><span>CONTROLS</span><button id="panelClose" title="Hide panel">✕</button></div>
  <div class="row"><label>rotate speed</label><input id="pRotate" type="range" min="0.05" max="2" step="0.05"><span class="val" id="vRotate"></span></div>
  <div class="row"><label>zoom speed</label><input id="pZoom" type="range" min="0.1" max="2.5" step="0.05"><span class="val" id="vZoom"></span></div>
  <div class="row"><label>pan speed</label><input id="pPan" type="range" min="0.1" max="2.5" step="0.05"><span class="val" id="vPan"></span></div>
  <div class="row"><label>damping</label><input id="pDamping" type="range" min="0.02" max="0.4" step="0.01"><span class="val" id="vDamping"></span></div>
  <div class="row"><label>auto-rotate</label><input id="pAuto" type="range" min="0" max="3" step="0.1"><span class="val" id="vAuto"></span></div>
  <div class="row"><label>bloom</label><input id="pBloom" type="checkbox"><span class="val" id="vBloom"></span></div>
  <div class="row"><label>bloom strength</label><input id="pBloomS" type="range" min="0" max="3" step="0.1"><span class="val" id="vBloomS"></span></div>
  <div class="row"><label>background</label><input id="pBg" type="color"><span class="val" id="vBg"></span></div>
  <div class="row"><label>tone mapping</label><select id="pTone"><option value="none">none</option><option value="linear">linear</option><option value="reinhard">reinhard</option><option value="cineon">cineon</option><option value="aces">aces</option></select><span class="val"></span></div>
  <div class="row"><label>wireframe</label><input id="pWire" type="checkbox"><span class="val"></span></div>
  <div class="row"><label>transparent</label><input id="pAlpha" type="checkbox"><span class="val"></span></div>
</div>` : ''}
<script type="module">
${loader}

const DATA = ${JSON.stringify(payload)};
const CONFIG = ${JSON.stringify(config)};
const RES = DATA.font.resolution;
const THICKNESS = 0.02;
const RELIEF = CONFIG.depth;

const hud = document.getElementById("hud");
const sound = document.getElementById("sound");
const audio = DATA.audio ? new Audio(DATA.audio) : null;
if (hud && !CONFIG.hud) hud.style.display = "none";

function hudText(frame) {
  if (DATA.frames) {
    return "frame <b>" + (frame + 1) + "</b>/" + DATA.count + " · " + DATA.cols + "×" + DATA.rows + " · " + DATA.fps + " fps · <b>" + placed.toLocaleString("en-US") + "</b> glyphs" + (audio && !audio.paused ? " · ♪" : "");
  }
  return "<b>" + placed.toLocaleString("en-US") + "</b> characters · " + DATA.cols + "×" + DATA.rows + " · " + DATA.mode + " · drag to orbit, scroll to zoom";
}

function paintHud(frame) {
  if (!hud) return;
  hud.innerHTML = hudText(frame);
}

let reflectSound = null;

if (audio) {
  audio.loop = true;
  let unlocked = false;
  const markSound = function (on) {
    sound.classList.toggle("on", on);
    sound.textContent = on ? "♪ sound on" : "♪ sound off";
    paintHud(currentFrame < 0 ? 0 : currentFrame);
if (reflectSound) reflectSound(false);
  };
  const unlock = function () {
    if (unlocked) return;
    unlocked = true;
    const attempt = audio.play();
    if (attempt && attempt.then) {
      attempt.then(function () { markSound(true); sound.hidden = false; }).catch(function () { sound.hidden = false; });
    } else {
      markSound(true);
      sound.hidden = false;
    }
  };
  sound.hidden = false;
  sound.addEventListener("click", function (event) {
    event.stopPropagation();
    unlocked = true;
    if (audio.paused) {
      audio.play();
      markSound(true);
    } else {
      audio.pause();
      markSound(false);
    }
  });
  window.addEventListener("pointerdown", unlock, { once: false });
  window.addEventListener("keydown", unlock, { once: false });
  reflectSound = markSound;
}

function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum / 2);
}

function pointInPolygon(point, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0], yi = polygon[i][1];
    const xj = polygon[j][0], yj = polygon[j][1];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function shapesFor(glyph, size) {
  const k = size / RES;
  const contours = glyph.c.map(function (flat) {
    const out = [];
    for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
    return out;
  });

  const groups = contours.map(function (contour, index) {
    return { contour: contour, depth: glyph.d[index], area: polygonArea(contour), holes: [] };
  });

  for (const child of groups) {
    if (child.depth % 2 === 0) continue;
    let best = null;
    for (const candidate of groups) {
      if (candidate === child || candidate.depth !== child.depth - 1) continue;
      if (!pointInPolygon([child.contour[0][0] + 0.01, child.contour[0][1] + 0.01], candidate.contour)) continue;
      if (!best || candidate.area < best.area) best = candidate;
    }
    if (best) best.holes.push(child);
  }

  const shapes = [];
  for (const group of groups) {
    if (group.depth % 2 !== 0) continue;
    const shape = new THREE.Shape();
    shape.moveTo(group.contour[0][0] * k, group.contour[0][1] * k);
    for (let i = 1; i < group.contour.length; i++) shape.lineTo(group.contour[i][0] * k, group.contour[i][1] * k);
    shape.closePath();
    for (const hole of group.holes) {
      const path = new THREE.Path();
      path.moveTo(hole.contour[0][0] * k, hole.contour[0][1] * k);
      for (let i = 1; i < hole.contour.length; i++) path.lineTo(hole.contour[i][0] * k, hole.contour[i][1] * k);
      path.closePath();
      shape.holes.push(path);
    }
    shapes.push(shape);
  }
  return shapes;
}

const geometryCache = new Map();

function geometryFor(ch) {
  if (geometryCache.has(ch)) return geometryCache.get(ch);
  const glyph = DATA.font.glyphs[ch];
  if (!glyph) {
    geometryCache.set(ch, null);
    return null;
  }
  const shapes = shapesFor(glyph, 1.35 * (CONFIG.size || 1));
  if (!shapes.length) {
    geometryCache.set(ch, null);
    return null;
  }
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: THICKNESS,
    bevelEnabled: CONFIG.bevel > 0,
    bevelThickness: CONFIG.bevel > 0 ? THICKNESS * CONFIG.bevel : 0,
    bevelSize: CONFIG.bevel > 0 ? 0.02 * CONFIG.bevel : 0,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  geometry.translate(
    -(box.min.x + box.max.x) / 2,
    -(box.min.y + box.max.y) / 2,
    -(box.min.z + box.max.z) / 2
  );
  geometry.computeBoundingSphere();
  geometryCache.set(ch, geometry);
  return geometry;
}

const renderer = new THREE.WebGLRenderer({ antialias: CONFIG.antialias !== false, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
const dprCap = CONFIG.pixelRatio > 0 ? Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatio) : (window.devicePixelRatio || 1);
renderer.setPixelRatio(dprCap);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = { none: THREE.NoToneMapping, linear: THREE.LinearToneMapping, reinhard: THREE.ReinhardToneMapping, cineon: THREE.CineonToneMapping, aces: THREE.ACESFilmicToneMapping }[CONFIG.toneMapping] || THREE.NoToneMapping;
renderer.toneMappingExposure = CONFIG.toneMappingExposure || 1;
if (CONFIG.shadowMap) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.domElement.style.touchAction = "none";
renderer.domElement.style.cursor = "grab";
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
if (CONFIG.fog > 0) {
  scene.fog = new THREE.FogExp2(new THREE.Color(CONFIG.background), CONFIG.fog * 0.012);
}
if (!CONFIG.gradient && !CONFIG.transparent) scene.background = new THREE.Color(CONFIG.background);

const camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth / window.innerHeight, 0.1, 100000);

const root = new THREE.Group();
scene.add(root);

const buckets = new Map();
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const stepX = DATA.cell[0] * CONFIG.spacing;
const stepY = DATA.cell[1] * CONFIG.spacing;
const spanX = DATA.cols * stepX;
const spanY = DATA.rows * stepY;
const span = Math.max(spanX, spanY, 1);

function gradeColor(packed) {
  color.setHex(packed);
  if (CONFIG.flatColor) color.set(CONFIG.flatColor);
  const lift = CONFIG.brightness > 1 ? Math.pow(CONFIG.brightness, 2.2) : CONFIG.brightness;
  if (lift !== 1) {
    color.r = Math.min(1, color.r * lift);
    color.g = Math.min(1, color.g * lift);
    color.b = Math.min(1, color.b * lift);
  }
  if (CONFIG.contrast !== 1) {
    color.r = Math.min(1, Math.max(0, (color.r - 0.5) * CONFIG.contrast + 0.5));
    color.g = Math.min(1, Math.max(0, (color.g - 0.5) * CONFIG.contrast + 0.5));
    color.b = Math.min(1, Math.max(0, (color.b - 0.5) * CONFIG.contrast + 0.5));
  }
  if (CONFIG.saturate !== 1) {
    const gray = 0.299 * color.r + 0.587 * color.g + 0.114 * color.b;
    color.r = Math.min(1, Math.max(0, gray + (color.r - gray) * CONFIG.saturate));
    color.g = Math.min(1, Math.max(0, gray + (color.g - gray) * CONFIG.saturate));
    color.b = Math.min(1, Math.max(0, gray + (color.b - gray) * CONFIG.saturate));
  }
  return color;
}

function placeAt(mesh, slot, col, row, depth, packed) {
  dummy.position.set(
    (col - (DATA.cols - 1) / 2) * stepX,
    ((DATA.rows - 1) / 2 - row) * stepY,
    (depth - 0.5) * RELIEF
  );
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(1, 1, 1);
  dummy.updateMatrix();
  mesh.setMatrixAt(slot, dummy.matrix);
  mesh.setColorAt(slot, gradeColor(packed));
}

const meshes = [];
let placed = 0;

function createMesh(ch, capacity, glyphIndex) {
  const geometry = geometryFor(ch);
  if (!geometry) return null;
  const material = CONFIG.lit
    ? new THREE.MeshLambertMaterial({ color: 0xffffff, wireframe: CONFIG.wireframe })
    : new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: CONFIG.wireframe });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(DATA.frames ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage);
  mesh.frustumCulled = false;
  if (CONFIG.shadowMap) { mesh.castShadow = true; mesh.receiveShadow = true; }
  mesh.userData.glyphIndex = glyphIndex;
  root.add(mesh);
  meshes.push(mesh);
  return mesh;
}

let frameData = null;
let currentFrame = 0;
let paused = !!CONFIG.paused;

function applyFrame(index) {
  if (!frameData) return;
  const frameOffset = index * frameData.cells * 5;
  for (const mesh of meshes) {
    mesh.count = 0;
    mesh.userData.cursor = 0;
  }
  for (let i = 0; i < frameData.cells; i++) {
    const glyphIndex = frameData.frames[frameOffset + i * 5];
    if (glyphIndex === 255) continue;
    const mesh = meshesByGlyph[glyphIndex];
    if (!mesh) continue;
    const slot = mesh.userData.cursor++;
    const col = i % DATA.cols;
    const row = Math.floor(i / DATA.cols);
    const depth = frameData.frames[frameOffset + i * 5 + 1] / 255;
    const packed = (frameData.frames[frameOffset + i * 5 + 2] << 16) | (frameData.frames[frameOffset + i * 5 + 3] << 8) | frameData.frames[frameOffset + i * 5 + 4];
    placeAt(mesh, slot, col, row, depth, packed);
  }
  for (const mesh of meshes) {
    mesh.count = mesh.userData.cursor;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  placed = frameData.cells;
}

const meshesByGlyph = [];

async function decodeVideo(base64, count, cells) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const gzip = new DecompressionStream("gzip");
  const sink = gzip.writable.getWriter();
  sink.write(bytes);
  sink.close();
  const buffer = await new Response(gzip.readable).arrayBuffer();
  return { frames: new Uint8Array(buffer), count: count, cells: cells };
}

async function init() {
  if (DATA.frames) {
    frameData = await decodeVideo(DATA.frames, DATA.count, DATA.cells);
    const capacity = new Map();
    for (let f = 0; f < frameData.count; f++) {
      const frameOffset = f * frameData.cells * 5;
      const local = new Map();
      for (let i = 0; i < frameData.cells; i++) {
        const glyphIndex = frameData.frames[frameOffset + i * 5];
        if (glyphIndex === 255) continue;
        local.set(glyphIndex, (local.get(glyphIndex) || 0) + 1);
      }
      for (const entry of local) {
        if (!capacity.has(entry[0]) || entry[1] > capacity.get(entry[0])) capacity.set(entry[0], entry[1]);
      }
    }

    for (const entry of capacity) {
      buckets.set(DATA.chars[entry[0]], entry[1]);
      const mesh = createMesh(DATA.chars[entry[0]], entry[1], entry[0]);
      if (mesh) meshesByGlyph[entry[0]] = mesh;
    }

    applyFrame(0);
    currentFrame = 0;
  } else {
    for (const entry of DATA.instances) {
      const ch = entry[0];
      if (!buckets.has(ch)) buckets.set(ch, []);
      buckets.get(ch).push(entry);
    }

    let glyph = 0;
    for (const entry of buckets) {
      const list = entry[1];
      const mesh = createMesh(entry[0], list.length, glyph);
      if (!mesh) continue;
      meshesByGlyph[glyph] = mesh;
      for (let i = 0; i < list.length; i++) {
        const piece = list[i];
        dummy.position.set(piece[1] * stepX, piece[2] * stepY, (piece[3] - 0.5) * RELIEF);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, gradeColor(piece[4]));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      glyph++;
    }
    placed = DATA.instances.length;
  }

  if (CONFIG.lit) {
    const ambient = new THREE.AmbientLight(0xffffff, 0.85);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(span * 0.6, span * 0.8, span * 1.2);
    if (CONFIG.shadowMap) {
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.left = -span;
      key.shadow.camera.right = span;
      key.shadow.camera.top = span;
      key.shadow.camera.bottom = -span;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = span * 6;
      key.shadow.bias = -0.0005;
    }
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.5);
    fill.position.set(-span * 0.8, -span * 0.3, span * 0.6);
    scene.add(fill);
  }

  if (CONFIG.shadowMap) {
    const catcher = new THREE.Mesh(
      new THREE.PlaneGeometry(spanX * 1.6, spanY * 1.6),
      new THREE.ShadowMaterial({ opacity: CONFIG.shadowOpacity })
    );
    catcher.position.set(0, -spanY / 2 - stepY * 1.5, -THICKNESS * 3);
    catcher.receiveShadow = true;
    scene.add(catcher);
  }

  if (CONFIG.grid) {
    const size = Math.max(spanX, spanY) * 1.6;
    const grid = new THREE.GridHelper(size, Math.max(8, Math.round(size / (stepX || 1))), new THREE.Color(CONFIG.gridColor), new THREE.Color(CONFIG.gridColor));
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    grid.position.y = -spanY / 2 - stepY * 1.5;
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
  }

  if (CONFIG.shadow) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(0.6, "rgba(0,0,0,0.28)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(canvas);
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(spanX * 1.25, spanY * 1.25),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
    );
    plane.position.set(0, -spanY / 2 - stepY * 1.2, -THICKNESS * 2);
    scene.add(plane);
  }

  if (CONFIG.glow) {
    const halo = new THREE.PointLight(0xffffff, 0.6, span * 3);
    halo.position.set(0, 0, span * 0.8);
    scene.add(halo);
  }
}

let fitDistance = 10;

function computeFit() {
  const tangent = Math.tan((camera.fov * Math.PI) / 360);
  const vertical = spanY / (2 * tangent);
  const horizontal = spanX / (2 * tangent * camera.aspect);
  fitDistance = Math.max(vertical, horizontal, 4) * 1.5;
}

computeFit();

fitDistance = fitDistance / CONFIG.zoom;

const home = { yaw: CONFIG.yaw, pitch: CONFIG.pitch, distance: fitDistance };

const view = {
  yaw: CONFIG.yaw,
  pitch: CONFIG.pitch,
  distance: fitDistance,
  targetYaw: CONFIG.yaw,
  targetPitch: CONFIG.pitch,
  targetDistance: fitDistance,
  targetX: 0,
  targetY: 0,
  targetZ: 0,
  autoRotate: CONFIG.rotate,
  lock: false,
  interacting: false,
};

const MIN_PITCH = -1.45;
const MAX_PITCH = 1.45;
const MIN_DIST = Math.max(1.5, fitDistance * CONFIG.minZoom);
const MAX_DIST = fitDistance * CONFIG.maxZoom;

function clampView() {
  view.targetPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, view.targetPitch));
  view.targetDistance = Math.max(MIN_DIST, Math.min(MAX_DIST, view.targetDistance));
}

function updateCamera() {
  const cp = Math.cos(view.pitch);
  camera.position.set(
    view.targetX + Math.sin(view.yaw) * view.distance * cp,
    view.targetY + Math.sin(view.pitch) * view.distance,
    view.targetZ + Math.cos(view.yaw) * view.distance * cp
  );
  camera.lookAt(view.targetX, view.targetY, view.targetZ);
}

function resetView() {
  view.targetYaw = home.yaw;
  view.targetPitch = home.pitch;
  view.targetDistance = home.distance;
  view.targetX = 0;
  view.targetY = 0;
  view.targetZ = 0;
  if (orbit) {
    orbit.target.set(0, 0, 0);
    const cp = Math.cos(home.pitch);
    camera.position.set(
      Math.sin(home.yaw) * home.distance * cp,
      Math.sin(home.pitch) * home.distance,
      Math.cos(home.yaw) * home.distance * cp
    );
    orbit.update();
  }
}

let orbit = null;

{
  const cp = Math.cos(home.pitch);
  camera.position.set(
    Math.sin(home.yaw) * home.distance * cp,
    Math.sin(home.pitch) * home.distance,
    Math.cos(home.yaw) * home.distance * cp
  );
  camera.lookAt(0, 0, 0);
}

if (CONFIG.controls) {
  orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = CONFIG.damping;
  orbit.rotateSpeed = CONFIG.rotateSpeed;
  orbit.zoomSpeed = CONFIG.zoomSpeed;
  orbit.panSpeed = CONFIG.panSpeed;
  orbit.screenSpacePanning = true;
  orbit.enablePan = CONFIG.pan;
  orbit.minDistance = MIN_DIST;
  orbit.maxDistance = MAX_DIST;
  orbit.minPolarAngle = Math.PI / 2 - MAX_PITCH;
  orbit.maxPolarAngle = Math.PI / 2 - MIN_PITCH;
  orbit.target.set(0, 0, 0);
  orbit.addEventListener("start", function () { view.interacting = true; });
  orbit.addEventListener("end", function () { view.interacting = false; });
  orbit.update();
}

let composer = null;
let bloomPass = null;
if (CONFIG.bloom) {
  try {
    const composerMod = await import("three/addons/postprocessing/EffectComposer.js");
    const renderPassMod = await import("three/addons/postprocessing/RenderPass.js");
    const bloomMod = await import("three/addons/postprocessing/UnrealBloomPass.js");
    const outputMod = await import("three/addons/postprocessing/OutputPass.js");
    composer = new composerMod.EffectComposer(renderer);
    composer.addPass(new renderPassMod.RenderPass(scene, camera));
    bloomPass = new bloomMod.UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), CONFIG.bloomStrength, CONFIG.bloomRadius, CONFIG.bloomThreshold);
    composer.addPass(bloomPass);
    composer.addPass(new outputMod.OutputPass());
  } catch (error) {
    composer = null;
    bloomPass = null;
  }
}

function drawScene() {
  if (composer && CONFIG.bloom) composer.render();
  else renderer.render(scene, camera);
}

renderer.domElement.addEventListener("dblclick", function () {
  if (!view.lock) resetView();
});

window.addEventListener("keydown", function (event) {
  if (view.lock) return;
  const step = 0.12;
  if (event.key === "ArrowLeft") { view.targetYaw -= step; if (orbit) orbit.object.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), -step); clampView(); }
  else if (event.key === "ArrowRight") { view.targetYaw += step; if (orbit) orbit.object.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), step); clampView(); }
  else if (event.key === "ArrowUp") { view.targetPitch += step; clampView(); }
  else if (event.key === "ArrowDown") { view.targetPitch -= step; clampView(); }
  else if (event.key === "+" || event.key === "=") { if (orbit) orbit.object.position.sub(orbit.target).multiplyScalar(0.9).add(orbit.target); }
  else if (event.key === "-" || event.key === "_") { if (orbit) orbit.object.position.sub(orbit.target).multiplyScalar(1.11).add(orbit.target); }
  else if (event.key === "r" || event.key === "R") { resetView(); }
  else if (event.key === "w" || event.key === "W") { toggleWireframe(); }
  else if (event.key === "f" || event.key === "F") { toggleFullscreen(); }
  else if (event.key === "s" || event.key === "S") { snapshot(); }
  else if (event.key === " ") { event.preventDefault(); paused = !paused; }
});

function toggleWireframe() {
  for (const mesh of meshes) {
    if (mesh.material) mesh.material.wireframe = !mesh.material.wireframe;
  }
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else if (document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen();
  }
}

function snapshot() {
  drawScene();
  const link = document.createElement("a");
  link.download = "glyphter-3d.png";
  link.href = renderer.domElement.toDataURL("image/png");
  link.click();
}

const toolbar = document.getElementById("toolbar");
if (toolbar && CONFIG.toolbar) {
  toolbar.hidden = false;
  toolbar.addEventListener("click", function (event) {
    const action = event.target && event.target.getAttribute("data-action");
    if (action === "reset") resetView();
    else if (action === "wireframe") toggleWireframe();
    else if (action === "snapshot") snapshot();
    else if (action === "fullscreen") toggleFullscreen();
    else if (action === "pause") paused = !paused;
  });
}

const panel = document.getElementById("panel");
const panelToggle = document.getElementById("panelToggle");
if (panel && panelToggle && CONFIG.panel) {
  panelToggle.hidden = false;
  panel.hidden = false;
  const bindRange = function (id, valId, key, fmt) {
    const input = document.getElementById(id);
    const val = document.getElementById(valId);
    if (!input) return;
    input.value = CONFIG[key];
    if (val) val.textContent = fmt(CONFIG[key]);
    input.addEventListener("input", function () {
      const next = parseFloat(input.value);
      if (val) val.textContent = fmt(next);
      window.glyphter.setOption(key, next);
    });
  };
  const bindCheck = function (id, key, apply) {
    const input = document.getElementById(id);
    if (!input) return;
    input.checked = !!CONFIG[key];
    input.addEventListener("change", function () {
      window.glyphter.setOption(key, input.checked);
      if (apply) apply(input.checked);
    });
  };
  bindRange("pRotate", "vRotate", "rotateSpeed", function (v) { return v.toFixed(2); });
  bindRange("pZoom", "vZoom", "zoomSpeed", function (v) { return v.toFixed(2); });
  bindRange("pPan", "vPan", "panSpeed", function (v) { return v.toFixed(2); });
  bindRange("pDamping", "vDamping", "damping", function (v) { return v.toFixed(2); });
  bindRange("pAuto", "vAuto", "rotate", function (v) { return v.toFixed(1); });
  bindRange("pBloomS", "vBloomS", "bloomStrength", function (v) { return v.toFixed(1); });
  bindCheck("pBloom", "bloom", function (on) {
    CONFIG.bloom = on;
    drawScene();
  });
  bindCheck("pWire", "wireframe");
  bindCheck("pAlpha", "transparent");
  const bgInput = document.getElementById("pBg");
  const bgVal = document.getElementById("vBg");
  if (bgInput) {
    bgInput.value = CONFIG.background;
    if (bgVal) bgVal.textContent = CONFIG.background;
    bgInput.addEventListener("input", function () {
      if (bgVal) bgVal.textContent = bgInput.value;
      window.glyphter.setOption("background", bgInput.value);
    });
  }
  const toneInput = document.getElementById("pTone");
  if (toneInput) {
    toneInput.value = CONFIG.toneMapping;
    toneInput.addEventListener("change", function () {
      window.glyphter.setOption("toneMapping", toneInput.value);
    });
  }
  const panelClose = document.getElementById("panelClose");
  if (panelClose) panelClose.addEventListener("click", function () { panel.hidden = true; panelToggle.hidden = false; });
  panelToggle.addEventListener("click", function () { panel.hidden = false; panelToggle.hidden = true; });
}

window.addEventListener("resize", function () {
  const previous = fitDistance;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  computeFit();
  if (!view.lock && Math.abs(view.targetDistance - previous) < 0.5) view.targetDistance = fitDistance;
});

const clock = new THREE.Clock();
const ripple = CONFIG.ripple;
const waveAmp = CONFIG.wave;
const floatAmp = CONFIG.float;
const revealSeconds = CONFIG.reveal;
const turntableSpeed = CONFIG.turntable;
const startTime = performance.now();

function applyRipple(t) {
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, dummy.matrix);
      const e = dummy.matrix.elements;
      const wave = Math.sin(e[12] * 0.35 + t * 2) * Math.cos(e[13] * 0.45 - t * 1.5);
      dummy.position.set(e[12], e[13], e[14] + wave * THICKNESS * 6);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function applyWave(t) {
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, dummy.matrix);
      const e = dummy.matrix.elements;
      const wave = Math.sin(e[12] * 0.3 + t * 2.2) * Math.cos(e[13] * 0.4 - t * 1.7);
      dummy.position.set(e[12], e[13], e[14] + wave * waveAmp * THICKNESS * 4);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function applyReveal() {
  const elapsed = (performance.now() - startTime) / 1000;
  const progress = Math.min(1, elapsed / Math.max(0.1, revealSeconds));
  const total = Math.max(1, placed);
  let seen = 0;
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, dummy.matrix);
      const e = dummy.matrix.elements;
      const local = Math.min(1, Math.max(0, progress * 1.15 - (seen / total) * 0.15));
      const s = 0.001 + local * 0.999;
      dummy.position.set(e[12], e[13], e[14]);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      seen++;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  return progress >= 1;
}

let fpsFrames = 0;
let fpsTime = performance.now();
let fpsValue = 0;

function render() {
  const t = clock.getElapsedTime();
  if (!paused) {
    if (orbit) {
      orbit.autoRotate = view.autoRotate > 0 && !view.lock && !view.interacting;
      orbit.autoRotateSpeed = view.autoRotate * 30;
      orbit.update();
      view.yaw = orbit.getAzimuthalAngle();
      view.pitch = Math.PI / 2 - orbit.getPolarAngle();
      view.distance = camera.position.distanceTo(orbit.target);
    } else {
      if (view.autoRotate > 0 && !view.lock && !view.interacting) {
        view.targetYaw += view.autoRotate * 0.016;
      }
      const ease = CONFIG.damping;
      view.yaw += (view.targetYaw - view.yaw) * ease;
      view.pitch += (view.targetPitch - view.pitch) * ease;
      view.distance += (view.targetDistance - view.distance) * (ease + 0.04);
      updateCamera();
    }
  }

  if (frameData && !paused) {
    const elapsed = audio && !audio.paused && audio.currentTime > 0 ? audio.currentTime : t;
    const next = Math.floor(elapsed * DATA.fps) % frameData.count;
    if (next !== currentFrame) {
      currentFrame = next;
      applyFrame(next);
      paintHud(next);
    }
  }

  if (ripple) applyRipple(t);
  if (waveAmp > 0) applyWave(t);
  if (floatAmp > 0) root.position.y = Math.sin(t * 1.1) * floatAmp * stepY;
  if (turntableSpeed !== 0) root.rotation.y = t * turntableSpeed;
  if (revealSeconds > 0) applyReveal();

  drawScene();

  if (CONFIG.stats) {
    fpsFrames++;
    const now = performance.now();
    if (now - fpsTime >= 500) {
      fpsValue = Math.round((fpsFrames * 1000) / (now - fpsTime));
      fpsFrames = 0;
      fpsTime = now;
      const el = document.getElementById("fps");
      if (el) el.textContent = fpsValue + " fps";
    }
  }

  requestAnimationFrame(render);
}

window.glyphter = {
  placed: placed,
  meshes: meshes.length,
  glyphs: buckets.size,
  camera: camera,
  renderer: renderer,
  scene: scene,
  span: span,
  fitDistance: function () { return fitDistance; },
  view: view,
  options: CONFIG,
  setView: function (next) {
    if (next && typeof next === "object") {
      view.lock = true;
      if (typeof next.yaw === "number") { view.yaw = next.yaw; view.targetYaw = next.yaw; }
      if (typeof next.pitch === "number") { view.pitch = next.pitch; view.targetPitch = next.pitch; }
      if (typeof next.distance === "number") { view.distance = next.distance; view.targetDistance = next.distance; }
      if (typeof next.x === "number") { view.targetX = next.x; }
      if (typeof next.y === "number") { view.targetY = next.y; }
      if (typeof next.z === "number") { view.targetZ = next.z; }
      if (next.fit === true) { computeFit(); view.distance = fitDistance; view.targetDistance = fitDistance; }
      if (next.autoRotate === false) view.autoRotate = 0;
    }
    updateCamera();
    drawScene();
    return { yaw: view.yaw, pitch: view.pitch, distance: view.distance };
  },
  reset: function () { resetView(); if (!orbit) updateCamera(); drawScene(); },
  stats: function () { return { placed: placed, meshes: meshes.length, glyphs: buckets.size, triangles: renderer.info.render.triangles, frame: currentFrame, count: frameData ? frameData.count : 0, fps: fpsValue }; },
  pause: function (on) { paused = on !== false; return paused; },
  seek: function (index, next) {
    if (!frameData) return -1;
    const i = ((Math.floor(index) % frameData.count) + frameData.count) % frameData.count;
    paused = true;
    view.lock = true;
    if (next && typeof next.yaw === "number") { view.yaw = view.targetYaw = next.yaw; }
    if (next && typeof next.pitch === "number") { view.pitch = view.targetPitch = next.pitch; }
    if (next && typeof next.distance === "number") { view.distance = view.targetDistance = next.distance; }
    applyFrame(i);
    currentFrame = i;
    paintHud(i);
    updateCamera();
    drawScene();
    return i;
  },
  frame: function (t) { if (typeof t === "number") { view.lock = true; view.yaw = view.targetYaw = t; } updateCamera(); drawScene(); },
  snapshot: snapshot,
  fullscreen: toggleFullscreen,
  wireframe: toggleWireframe,
  setOption: function (key, value) {
    CONFIG[key] = value;
    if (key === "wireframe") toggleWireframe();
    if (key === "background" && !CONFIG.gradient) scene.background = new THREE.Color(value);
    if (key === "fog") scene.fog = value > 0 ? new THREE.FogExp2(new THREE.Color(CONFIG.background), value * 0.012) : null;
    if (key === "bloomStrength" && bloomPass) bloomPass.strength = value;
    if (key === "bloomRadius" && bloomPass) bloomPass.radius = value;
    if (key === "bloomThreshold" && bloomPass) bloomPass.threshold = value;
    if (key === "toneMapping") renderer.toneMapping = { none: THREE.NoToneMapping, linear: THREE.LinearToneMapping, reinhard: THREE.ReinhardToneMapping, cineon: THREE.CineonToneMapping, aces: THREE.ACESFilmicToneMapping }[value] || THREE.NoToneMapping;
    if (key === "toneMappingExposure") renderer.toneMappingExposure = value;
    if (key === "transparent") scene.background = value ? null : new THREE.Color(CONFIG.background);
    if (key === "rotateSpeed" && orbit) orbit.rotateSpeed = value;
    if (key === "zoomSpeed" && orbit) orbit.zoomSpeed = value;
    if (key === "panSpeed" && orbit) orbit.panSpeed = value;
    if (key === "damping" && orbit) orbit.dampingFactor = value;
    if (key === "autoRotate") view.autoRotate = value;
    drawScene();
    return CONFIG[key];
  },
};
window.__ready = true;

init().then(function () {
  if (!orbit) updateCamera();
  render();
});

render();
</script>
</body>
</html>`;
}

function write(file, result, opts = {}) {
  const scene = sceneInstances(result, opts);
  if (!scene.instances.length) {
    throw new Error("Mode 3D membutuhkan minimal satu karakter yang terisi.");
  }

  const seen = new Set();
  for (const piece of scene.instances) seen.add(piece.ch);

  const typeface = buildTypeface(opts.font, Array.from(seen));
  const html = htmlDocument(scene, typeface, Object.assign({}, opts, {
    title: opts.title || `${path.basename(file, path.extname(file))} · glyphter 3d`,
  }));

  const dir = path.dirname(path.resolve(file));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, html, "utf8");
  return file;
}

function frameCharset(data) {
  const seen = new Set();
  for (const frame of data.frames) {
    for (const ch of frame) {
      if (ch !== " " && ch !== "\n" && ch !== "\r") seen.add(ch);
    }
  }
  return Array.from(seen).sort();
}

function normalizeAudio(audio) {
  if (!audio) return null;
  if (typeof audio === "string") {
    if (/^data:/.test(audio)) return audio;
    return `data:audio/mpeg;base64,${audio}`;
  }
  if (audio.base64) {
    return `data:${audio.mime || "audio/mpeg"};base64,${audio.base64}`;
  }
  return null;
}

function writeVideoHtml(file, data, opts = {}) {
  const chars = frameCharset(data);
  if (!chars.length) {
    throw new Error("Mode 3D video membutuhkan minimal satu karakter yang terisi.");
  }

  const typeface = buildTypeface(opts.font, chars);
  const scene = {
    mode: data.colorMode && data.colorMode !== "mono" ? "color" : "mono",
    cols: data.cols,
    rows: data.rows,
    instances: [],
  };

  const aspect = opts.cellAspect === undefined
    ? (data.options && data.options.cellAspect !== undefined ? data.options.cellAspect : 0.85)
    : opts.cellAspect;

  const settings = Object.assign({}, opts, {
    title: opts.title || `${path.basename(file, path.extname(file))} · glyphter 3d`,
    cellAspect: aspect,
    audio: normalizeAudio(opts.audio || data.audio),
  });

  const encoded = encodeFrames(data, chars);

  const html = htmlDocument(scene, typeface, settings, {
    chars: encoded.chars,
    count: encoded.count,
    cells: encoded.cells,
    data: encoded.data,
    fps: data.fps,
  });

  const dir = path.dirname(path.resolve(file));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, html, "utf8");
  return file;
}

function clearCache() {
  bundleCache = null;
}

module.exports = {
  DEFAULTS,
  GLYPH_TABLE,
  encodeFrames,
  DEPTH_MODES,
  THREE_BUNDLE,
  THREE_CDN,
  buildTypeface,
  flattenGlyph,
  pointInPolygon,
  polygonArea,
  cellAt,
  depthFor,
  sceneInstances,
  htmlDocument,
  write,
  writeVideoHtml,
  clearCache,
};