"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const glyphs = require("./glyphs");

const THREE_BUNDLE = path.join(__dirname, "..", "assets", "three", "three.module.min.js.gz");
const THREE_CDN = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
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
  depth: 1,
  depthMode: "brightness",
  characterSize: 1,
  spacing: 1,
  autoRotate: 0,
  background: "#07070c",
  flatColor: null,
  colorMode: "original",
  wireframe: false,
  lit: false,
  glow: false,
  controls: true,
  hud: true,
  inline: true,
  fov: 45,
  yaw: 0.35,
  pitch: 0.22,
  zoom: 1,
  pixelRatio: 2,
  title: "glyphter · 3d",
};

const DEPTH_MODES = ["flat", "brightness", "density", "ripple", "stairs"];

let bundleCache = null;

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
      x: index % result.cols,
      y: Math.floor(index / result.cols),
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
  const aspect = Number(settings.cellAspect) > 0 ? Number(settings.cellAspect) : 0.5;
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

  const config = {
    depth: Number(settings.depth),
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
const THREE = await import("data:text/javascript;base64," + btoa(unescape(encodeURIComponent(source))));`
    : `const THREE = await import(${JSON.stringify(THREE_CDN)});`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${settings.title}</title>
<style>
  :root { color-scheme: dark; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${config.background}; }
  canvas { display: block; }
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
</style>
</head>
<body>
<div id="hud"></div>
<button id="sound" hidden>♪ sound off</button>
<script type="module">
${loader}

const DATA = ${JSON.stringify(payload)};
const CONFIG = ${JSON.stringify(config)};
const RES = DATA.font.resolution;
const THICKNESS = 0.16 * CONFIG.depth;

const hud = document.getElementById("hud");
const sound = document.getElementById("sound");
const audio = DATA.audio ? new Audio(DATA.audio) : null;
if (!CONFIG.hud) hud.style.display = "none";

function hudText(frame) {
  if (DATA.frames) {
    return "frame <b>" + (frame + 1) + "</b>/" + DATA.count + " · " + DATA.cols + "×" + DATA.rows + " · " + DATA.fps + " fps · <b>" + placed.toLocaleString("en-US") + "</b> glyphs" + (audio && !audio.paused ? " · ♪" : "");
  }
  return "<b>" + placed.toLocaleString("en-US") + "</b> characters · " + DATA.cols + "×" + DATA.rows + " · " + DATA.mode + " · drag to orbit, scroll to zoom";
}

function paintHud(frame) {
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
    shape.moveTo(group.contour[0][0] * k, -group.contour[0][1] * k);
    for (let i = 1; i < group.contour.length; i++) shape.lineTo(group.contour[i][0] * k, -group.contour[i][1] * k);
    shape.closePath();
    for (const hole of group.holes) {
      const path = new THREE.Path();
      path.moveTo(hole.contour[0][0] * k, -hole.contour[0][1] * k);
      for (let i = 1; i < hole.contour.length; i++) path.lineTo(hole.contour[i][0] * k, -hole.contour[i][1] * k);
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
  const shapes = shapesFor(glyph, 0.92 * (CONFIG.size || 1));
  if (!shapes.length) {
    geometryCache.set(ch, null);
    return null;
  }
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: THICKNESS,
    bevelEnabled: false,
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

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.background);

const camera = new THREE.PerspectiveCamera(CONFIG.fov, window.innerWidth / window.innerHeight, 0.1, 100000);

const buckets = new Map();
const dummy = new THREE.Object3D();
const color = new THREE.Color();
const stepX = DATA.cell[0] * CONFIG.spacing;
const stepY = DATA.cell[1] * CONFIG.spacing;
const spanX = DATA.cols * stepX;
const spanY = DATA.rows * stepY;
const depthSpan = THICKNESS * 8;
const meshes = [];
const meshOf = new Map();
const frameCursor = new Int32Array(256);
let frameData = null;
let currentFrame = -1;
let paused = false;
let placed = 0;

function packColor(r, g, b) {
  return (r << 16) | (g << 8) | b;
}

function placeAt(mesh, slot, col, row, depth, packed) {
  const x = col * stepX - spanX / 2 + stepX / 2;
  const y = spanY / 2 - row * stepY - stepY / 2;
  dummy.position.set(x, y, (depth - 0.5) * depthSpan);
  dummy.rotation.set(0, 0, 0);
  dummy.updateMatrix();
  mesh.setMatrixAt(slot, dummy.matrix);

  if (CONFIG.flatColor) {
    color.set(CONFIG.flatColor);
  } else if (packed >= 0) {
    color.setRGB(((packed >> 16) & 255) / 255, ((packed >> 8) & 255) / 255, (packed & 255) / 255);
  } else {
    color.setHSL(0.52, 0, 0.94);
  }
  mesh.setColorAt(slot, color);
}

function createMesh(ch, capacity, glyph) {
  const geometry = geometryFor(ch);
  if (!geometry || capacity <= 0) return null;

  const material = CONFIG.lit
    ? new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, wireframe: CONFIG.wireframe })
    : new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, wireframe: CONFIG.wireframe });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.userData = { capacity: capacity, glyph: glyph };

  scene.add(mesh);
  meshes.push(mesh);
  meshOf.set(glyph, mesh);
  return mesh;
}

function applyFrame(index) {
  if (!frameData) return;

  frameCursor.fill(0);
  const base = index * DATA.cells;
  for (let i = 0; i < DATA.cells; i++) {
    const glyph = frameData.glyph[base + i];
    if (glyph === 0) continue;
    const mesh = meshOf.get(glyph);
    if (!mesh) continue;
    const slot = frameCursor[glyph]++;
    if (slot >= mesh.userData.capacity) continue;
    placeAt(
      mesh,
      slot,
      i % DATA.cols,
      (i / DATA.cols) | 0,
      frameData.depth[base + i] / 255,
      packColor(frameData.r[base + i], frameData.g[base + i], frameData.b[base + i]),
    );
  }

  placed = 0;
  for (const mesh of meshes) {
    mesh.count = frameCursor[mesh.userData.glyph];
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    placed += mesh.count;
  }
}

function inflateBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer().then(function (buffer) { return new Uint8Array(buffer); });
}

function decodeVideo(base64, count, cells) {
  return inflateBase64(base64).then(function (raw) {
    const total = count * cells;
    const out = {
      count: count,
      glyph: new Uint8Array(total),
      depth: new Uint8Array(total),
      r: new Uint8Array(total),
      g: new Uint8Array(total),
      b: new Uint8Array(total),
    };
    for (let i = 0; i < total; i++) {
      const o = i * 5;
      out.glyph[i] = raw[o];
      out.depth[i] = raw[o + 1];
      out.r[i] = raw[o + 2];
      out.g[i] = raw[o + 3];
      out.b[i] = raw[o + 4];
    }
    return out;
  });
}

if (DATA.frames) {
  frameData = await decodeVideo(DATA.frames, DATA.count, DATA.cells);

  const capacity = new Map();
  for (let f = 0; f < frameData.count; f++) {
    const local = new Map();
    const base = f * DATA.cells;
    for (let i = 0; i < DATA.cells; i++) {
      const glyph = frameData.glyph[base + i];
      if (glyph === 0) continue;
      local.set(glyph, (local.get(glyph) || 0) + 1);
    }
    for (const entry of local) {
      if (!capacity.has(entry[0]) || entry[1] > capacity.get(entry[0])) capacity.set(entry[0], entry[1]);
    }
  }

  for (const entry of capacity) {
    buckets.set(DATA.chars[entry[0]], entry[1]);
    createMesh(DATA.chars[entry[0]], entry[1], entry[0]);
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
    const mesh = createMesh(entry[0], list.length, -1 - glyph);
    glyph++;
    if (!mesh) continue;

    for (let i = 0; i < list.length; i++) {
      const piece = list[i];
      placeAt(mesh, i, piece[1], piece[2], piece[3], piece[4]);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    placed += list.length;
  }
}

paintHud(currentFrame < 0 ? 0 : currentFrame);

if (CONFIG.glow) {
  for (const mesh of meshes) {
    const halo = new THREE.InstancedMesh(
      mesh.geometry,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        wireframe: false,
      }),
      mesh.count
    );
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, dummy.matrix);
      const e = dummy.matrix.elements;
      dummy.matrix.makeScale(1.28, 1.28, 1.28);
      dummy.matrix.setPosition(e[12], e[13], e[14]);
      halo.setMatrixAt(i, dummy.matrix);
      if (mesh.instanceColor) {
        mesh.getColorAt(i, color);
        halo.setColorAt(i, color);
      }
    }
    halo.instanceMatrix.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
    scene.add(halo);
  }
}

if (CONFIG.lit) {
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
  keyLight.position.set(1, 1.4, 1.8);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x88aaff, 0.5);
  rimLight.position.set(-1.6, -0.7, -1.1);
  scene.add(rimLight);
}

const span = Math.max(spanX, spanY);
let fitDistance = 10;

function computeFit() {
  const tangent = Math.tan((camera.fov * Math.PI) / 360);
  const vertical = spanY / (2 * tangent);
  const horizontal = spanX / (2 * tangent * camera.aspect);
  fitDistance = Math.max(vertical, horizontal, 4) * 1.06;
}

computeFit();

fitDistance = fitDistance / CONFIG.zoom;

const view = {
  yaw: CONFIG.yaw,
  pitch: CONFIG.pitch,
  distance: fitDistance,
  targetYaw: CONFIG.yaw,
  targetPitch: CONFIG.pitch,
  targetDistance: fitDistance,
  autoRotate: CONFIG.rotate,
  lock: false,
};

camera.position.set(
  Math.sin(view.yaw) * view.distance * Math.cos(view.pitch),
  Math.sin(view.pitch) * view.distance,
  Math.cos(view.yaw) * view.distance * Math.cos(view.pitch)
);
camera.lookAt(0, 0, 0);

if (CONFIG.controls) {
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  renderer.domElement.addEventListener("pointerdown", function (event) {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    if (renderer.domElement.setPointerCapture) renderer.domElement.setPointerCapture(event.pointerId);
  });

  renderer.domElement.addEventListener("pointerup", function (event) {
    dragging = false;
    if (renderer.domElement.releasePointerCapture) renderer.domElement.releasePointerCapture(event.pointerId);
  });

  renderer.domElement.addEventListener("pointermove", function (event) {
    if (!dragging) return;
    if (view.lock) return;
    view.targetYaw += (event.clientX - lastX) * 0.008;
    view.targetPitch = Math.max(-1.2, Math.min(1.2, view.targetPitch + (event.clientY - lastY) * 0.006));
    lastX = event.clientX;
    lastY = event.clientY;
  });

  renderer.domElement.addEventListener("wheel", function (event) {
    event.preventDefault();
    if (view.lock) return;
    view.targetDistance = Math.max(2, Math.min(span * 3, view.targetDistance + event.deltaY * 0.02));
  }, { passive: false });
}

window.addEventListener("resize", function () {
  const previous = fitDistance;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  computeFit();
  if (!view.lock && Math.abs(view.targetDistance - previous) < 0.5) view.targetDistance = fitDistance;
});

const clock = new THREE.Clock();
const ripple = CONFIG.ripple;

function applyRipple(t) {
  for (const mesh of meshes) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, dummy.matrix);
      const e = dummy.matrix.elements;
      const wave = Math.sin(e[12] * 0.35 + t * 2) * Math.cos(e[13] * 0.45 - t * 1.5);
      dummy.position.set(e[12], e[13], wave * THICKNESS * 6);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

function updateCamera() {
  camera.position.set(
    Math.sin(view.yaw) * view.distance * Math.cos(view.pitch),
    Math.sin(view.pitch) * view.distance,
    Math.cos(view.yaw) * view.distance * Math.cos(view.pitch)
  );
  camera.lookAt(0, 0, 0);
}

function render() {
  const t = clock.getElapsedTime();
  if (!paused) {
    if (view.autoRotate > 0 && !view.lock) view.targetYaw = t * view.autoRotate;
    view.yaw += (view.targetYaw - view.yaw) * 0.1;
    view.pitch += (view.targetPitch - view.pitch) * 0.1;
    view.distance += (view.targetDistance - view.distance) * 0.12;
    updateCamera();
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
  renderer.render(scene, camera);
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
  setView: function (next) {
    if (next && typeof next === "object") {
      view.lock = true;
      if (typeof next.yaw === "number") { view.yaw = next.yaw; view.targetYaw = next.yaw; }
      if (typeof next.pitch === "number") { view.pitch = next.pitch; view.targetPitch = next.pitch; }
      if (typeof next.distance === "number") { view.distance = next.distance; view.targetDistance = next.distance; }
      if (next.fit === true) { computeFit(); view.distance = fitDistance; view.targetDistance = fitDistance; }
      if (next.autoRotate === false) view.autoRotate = 0;
    }
    updateCamera();
    renderer.render(scene, camera);
    return { yaw: view.yaw, pitch: view.pitch, distance: view.distance };
  },
  stats: function () { return { placed: placed, meshes: meshes.length, glyphs: buckets.size, triangles: renderer.info.render.triangles, frame: currentFrame, count: frameData ? frameData.count : 0 }; },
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
    renderer.render(scene, camera);
    return i;
  },
  frame: function (t) { if (typeof t === "number") { view.lock = true; view.yaw = view.targetYaw = t; } updateCamera(); renderer.render(scene, camera); }
};
window.__ready = true;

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
    ? (data.options && data.options.cellAspect !== undefined ? data.options.cellAspect : 0.5)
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