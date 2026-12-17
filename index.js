"use strict";

const path = require("path");
const presets = require("./presets");
const image = require("./lib/image");
const glyphs = require("./lib/glyphs");
const ascii = require("./lib/ascii");
const dither = require("./lib/dither");
const braille = require("./lib/braille");
const effects = require("./lib/effects");
const render = require("./lib/render");
const exporter = require("./lib/export");
const video = require("./lib/video");
const player = require("./lib/player");
const chat = require("./lib/chat");
const three = require("./lib/three");

const MODES = ["ascii", "dither", "braille"];
const THREE_DEPTH_MODES = three.DEPTH_MODES;
const MOODS = ["default", "retro", "terminal", "print", "neon", "blueprint"];

function normalizeOptions(opts = {}) {
  const out = Object.assign({}, opts);
  out.mode = out.mode || "ascii";
  const cols = Number(out.cols);
  out.cols = Number.isFinite(cols) && cols > 0 ? Math.max(1, Math.min(1000, Math.round(cols))) : 100;
  if (out.rows !== undefined) {
    const rows = Number(out.rows);
    out.rows = Number.isFinite(rows) && rows > 0 ? Math.max(1, Math.min(1000, Math.round(rows))) : undefined;
  }
  out.sample = Math.max(1, Math.min(4, Math.round(out.sample || 3)));
  if (out.colorMode === undefined) {
    out.colorMode = out.mode === "braille" ? "mono" : "original";
  }
  return out;
}

function applyMood(opts) {
  const mood = opts.mood || "default";
  if (mood === "default") return opts;
  const out = Object.assign({}, opts);
  if (mood === "retro") {
    out.colorMode = "palette";
    out.palette = "c64";
    out.levels = 8;
    out.effects = Object.assign({ scanlines: { enabled: true, opacity: 0.12, spacing: 3 } }, out.effects);
  } else if (mood === "terminal") {
    out.colorMode = "mono";
    out.fg = out.fg || "#00ff66";
    out.mapping = out.mapping || 0.85;
    out.effects = Object.assign({ phosphor: { enabled: true, intensity: 0.25 }, scanlines: { enabled: true, opacity: 0.08, spacing: 3 } }, out.effects);
  } else if (mood === "print") {
    out.invert = true;
    out.colorMode = "mono";
    out.fg = "#111111";
    out.bg = "#ffffff";
  } else if (mood === "neon") {
    out.colorMode = "original";
    out.saturation = out.saturation === undefined ? 35 : out.saturation;
    out.effects = Object.assign({ bloom: { enabled: true, threshold: 0.25, intensity: 1.1, radius: 8 } }, out.effects);
  } else if (mood === "blueprint") {
    out.colorMode = "mono";
    out.fg = "#7fd4ff";
    out.bg = "#04121f";
    out.mapping = out.mapping || 0.8;
  }
  return out;
}

function prepare(img, opts) {
  const aspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const cols = Math.max(1, Math.round(opts.cols || 100));
  const rows = Math.max(1, Math.round(opts.rows || cols * (img.height / img.width) * aspect));

  let working;
  if (opts.mode === "dither") {
    working = image.resize(img, cols, rows);
  } else if (opts.mode === "braille") {
    working = image.resize(img, cols * 2, rows * 4);
  } else {
    const scale = Math.max(1, opts.sample || 3);
    working = image.resize(img, Math.max(cols * scale, 8), Math.max(rows * scale, 8));
  }

  working = image.applyAdjustments(working, {
    brightness: opts.brightness,
    contrast: opts.contrast,
    gamma: opts.gamma,
    saturation: opts.saturation,
    hue: opts.hue,
  });

  if (opts.blur) working = image.boxBlur(working, opts.blur);
  if (opts.sharpen) working = image.sharpen(working, opts.sharpen);
  if (opts.edges) working = image.edgeEnhance(working, opts.edges);
  if (opts.quantize) working = image.quantize(working, opts.quantize);

  return { working, cols, rows };
}

function paletteColorsOf(opts) {
  if (Array.isArray(opts.palette)) return opts.palette.map((color) => image.parseColor(color));
  const name = opts.palette || "gameboy";
  const palette = presets.palettes[name];
  if (!palette) return null;
  return palette.map((color) => image.parseColor(color));
}

function needsAsyncInput(input) {
  if (typeof input === "string") return /^https?:\/\//i.test(input.trim());
  return !!(input && typeof input === "object" && (typeof input.pipe === "function" || typeof input[Symbol.asyncIterator] === "function"));
}

async function resolveInput(input, opts = {}) {
  if (!needsAsyncInput(input)) return input;
  return image.toBuffer(input, opts);
}

function convert(input, options = {}) {
  if (needsAsyncInput(input)) {
    throw new Error(
      "Input URL/stream bersifat async. Gunakan `await glyphter.convertAsync(input, opts)` atau unduh dulu menjadi Buffer.",
    );
  }
  const opts = applyMood(normalizeOptions(options));
  const source = image.load(input);
  const prepared = prepare(source, opts);

  if (opts.mode === "dither") {
    const result = dither.render(prepared.working, Object.assign({}, opts, { cols: prepared.cols, rows: prepared.rows }));
    result.mode = "dither";
    result.source = { width: source.width, height: source.height };
    return result;
  }

  if (opts.mode === "braille") {
    const result = braille.render(prepared.working, Object.assign({}, opts, { cols: prepared.cols, rows: prepared.rows }));
    result.mode = "braille";
    result.source = { width: source.width, height: source.height };
    return result;
  }

  const grid = ascii.analyze(prepared.working, Object.assign({}, opts, { cols: prepared.cols, rows: prepared.rows }));
  grid.mode = "ascii";
  grid.chars = Array.from(ascii.resolveCharset(opts.charset));
  grid.source = { width: source.width, height: source.height };
  return grid;
}

function toText(result, opts = {}) {
  if (result.mode === "dither") return dither.toText(result, opts);
  if (result.mode === "braille") return braille.toText(result, opts);
  return ascii.toText(result, opts);
}

function toAnsi(result, opts = {}) {
  if (result.mode === "dither") return dither.toAnsi(result, opts);
  if (result.mode === "braille") return braille.toAnsi(result, opts);
  return ascii.toAnsi(result, opts);
}

function toImage(result, opts = {}) {
  const cellWidth = Math.max(2, Math.round(opts.cellWidth || 8));
  const cellHeight = Math.max(2, Math.round(opts.cellHeight || cellWidth * (opts.cellAspect === undefined ? 1 / 0.5 : 1 / opts.cellAspect)));

  let img;
  if (result.mode === "dither") {
    img = render.renderDitherImage(result, { pixel: opts.pixel || cellWidth });
  } else if (result.mode === "braille") {
    img = render.renderBrailleImage(result, { cellWidth, cellHeight, fg: opts.fg, bg: opts.bg });
  } else {
    img = render.renderAsciiImage(result, {
      cellWidth,
      cellHeight,
      fg: opts.fg,
      bg: opts.bg,
      opacity: opts.opacity,
      colorMode: opts.colorMode,
      paletteColors: opts.colorMode === "palette" ? paletteColorsOf(opts) : null,
    });
  }

  if (opts.effects) img = effects.apply(img, opts.effects);
  return img;
}

function toSVG(result, opts = {}) {
  if (result.mode === "dither") return render.renderDitherSVG(result, { pixel: opts.pixel || 8 });
  const cellWidth = opts.cellWidth || 8;
  const cellHeight = opts.cellHeight || cellWidth * 2;
  if (result.mode === "braille") {
    const img = render.renderBrailleImage(result, { cellWidth, cellHeight, fg: opts.fg, bg: opts.bg });
    return svgFromImage(img);
  }
  return render.renderSVG(result, { cellWidth, cellHeight, fg: opts.fg, bg: opts.bg, colorMode: opts.colorMode });
}

function svgFromImage(img) {
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}" shape-rendering="crispEdges">`];
  for (let y = 0; y < img.height; y++) {
    let x = 0;
    while (x < img.width) {
      const i = (y * img.width + x) * 4;
      const hex = image.toHex(img.data[i], img.data[i + 1], img.data[i + 2]);
      let run = 1;
      while (x + run < img.width) {
        const j = (y * img.width + x + run) * 4;
        if (image.toHex(img.data[j], img.data[j + 1], img.data[j + 2]) !== hex) break;
        run++;
      }
      parts.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${hex}"/>`);
      x += run;
    }
  }
  parts.push("</svg>");
  return parts.join("\n");
}

function clipOf(result, opts) {
  if (result.mode === "dither") return exporter.ditherClip(result);
  if (result.mode === "braille") return exporter.brailleClip(result);
  return exporter.asciiClip(result, opts);
}

function toChat(result, opts = {}) {
  const text = toText(result, opts);
  const columns = opts.columns || result.cols;
  return chat.wrap(text, { columns, pad: opts.pad, fence: opts.fence });
}

function save(result, file, opts = {}) {
  const ext = path.extname(file).toLowerCase();
  const mono = opts.colorMode === "mono" || opts.colorMode === "none" || result.mode === "braille" && opts.colorMode !== "original";

  if (ext === ".txt" || ext === ".text" || ext === ".asc") {
    if (opts.chat) return exporter.writeText(file, toChat(result, opts));
    return exporter.writeText(file, toText(result, opts));
  }
  if (ext === ".chat") {
    return exporter.writeText(file, toChat(result, opts));
  }
  if (ext === ".ans" || ext === ".ansi" || ext === ".term") {
    return exporter.writeAnsi(file, toAnsi(result, opts));
  }
  if (ext === ".svg") {
    return exporter.writeText(file, toSVG(result, opts));
  }
  if (ext === ".json") {
    return exporter.writeJson(file, {
      mode: result.mode,
      cols: result.cols,
      rows: result.rows,
      charset: result.charset,
      text: toText(result, opts),
    });
  }

  const clip = clipOf(result, opts);
  const meta = {
    cols: result.cols,
    rows: result.rows,
    fps: opts.fps || 24,
    anim: opts.anim || "scramble",
    mono,
    bg: opts.bg || "#000000",
    fg: opts.fg || "#ffffff",
    fontSize: opts.fontSize || 10,
    title: opts.title || path.basename(file, ext),
    glow: opts.glow || 0,
  };

  if (ext === ".html" || ext === ".htm") {
    if (opts.three || opts.depth !== undefined || opts.depthMode !== undefined || /\.3d\.html$/i.test(file)) {
      return write3D(file, result, opts);
    }
    return exporter.writeHtml(file, clip, meta);
  }
  if (ext === ".js" || ext === ".mjs") return exporter.writeTerminalPlayer(file, clip, meta);

  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") {
    const img = toImage(result, opts);
    if (ext === ".png") return image.savePNG(file, img);
    return image.saveJPEG(file, img, opts.quality || 90);
  }

  if (ext === ".gif" || ext === ".mp4" || ext === ".webm") {
    const frames = animationFrames(result, opts);
    return exporter.writeVideo(file, frames, { fps: opts.fps || 20 });
  }

  throw new Error(`Format tidak dikenal: ${ext || "(tanpa ekstensi)"}`);
}

function animationFrames(result, opts = {}) {
  const total = opts.frames || 36;
  const base = toImage(result, opts);
  const frames = [];
  const style = opts.reveal || "wipe";

  for (let f = 0; f < total; f++) {
    const progress = f / Math.max(1, total - 1);
    const frame = { width: base.width, height: base.height, data: new Uint8ClampedArray(base.data) };
    const bg = image.parseColor(opts.bg || "#000000");
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x++) {
        let visible;
        if (style === "dissolve") {
          let h = x * 374761393 + y * 668265263;
          h = (h ^ (h >> 13)) * 1274126177;
          h = h ^ (h >> 16);
          visible = ((h >>> 0) / 4294967295) < progress;
        } else if (style === "slide") {
          visible = x / frame.width < progress;
        } else {
          visible = y / frame.height < progress;
        }
        if (!visible) {
          const i = (y * frame.width + x) * 4;
          frame.data[i] = bg[0];
          frame.data[i + 1] = bg[1];
          frame.data[i + 2] = bg[2];
          frame.data[i + 3] = 255;
        }
      }
    }
    frames.push(frame);
  }
  return frames;
}

async function convertAsync(input, options = {}) {
  const opts = applyMood(normalizeOptions(options));
  const buffer = await resolveInput(input, opts);
  return convert(buffer, options);
}

async function convertVideo(input, options = {}) {
  const opts = normalizeOptions(Object.assign({ cols: 100 }, options));
  if (opts.cols === undefined) opts.cols = 100;
  if (opts.sampleFps === undefined && opts.fps === undefined) opts.sampleFps = 12;
  const source = await video.materializeInput(input, opts);

  try {
    const data = await video.toTextFrames(source.file, Object.assign({}, opts, { cols: opts.cols }));

    const wantsAudio = opts.audio !== false && opts.noAudio !== true && !!source.file;
    if (wantsAudio) {
      const audioFormat = opts.audioFormat || "mp3";
      const playbackSeconds = data.frames.length / Math.max(1, data.fps);
      try {
        data.audio = await video.attachAudio(source.file, Object.assign({}, opts, {
          audioFormat,
          audioDuration: playbackSeconds,
        }));
        if (data.audio) {
          data.audio.ext = audioFormat;
          data.audio.playbackSeconds = playbackSeconds;
        }
      } catch (error) {
        data.audio = null;
      }
    }
    if (source.remote) data.remote = { bytes: source.bytes };
    data.mode = "video";
    return data;
  } finally {
    source.cleanup();
  }
}

function saveVideo(data, file, opts = {}) {
  const ext = path.extname(file).toLowerCase();
  const colored = data.colorMode && data.colorMode !== "mono" && data.colors;
  const meta = {
    cols: data.cols,
    rows: data.rows,
    fps: opts.fps || data.fps,
    charset: data.options ? data.options.charset : "",
    title: opts.title || path.basename(file, ext),
    colors: colored ? data.colors : null,
    audio: data.audio || opts.audio || null,
    ramp: opts.ramp || player.ASCII_RAMP,
    bg: opts.bg || "#000000",
    fg: opts.fg || "#ffffff",
    fontSize: opts.fontSize || 9,
  };

  if (ext === ".js" || ext === ".mjs") {
    return player.writeJsPlayer(file, player.buildPayload(data.frames, meta));
  }
  if (ext === ".sh" || ext === ".bash") {
    return player.writeShPlayer(file, player.buildPayload(data.frames, meta));
  }
  if (ext === ".html" || ext === ".htm") {
    if (opts.three || opts.threeD || opts.depth !== undefined || opts.depthMode !== undefined || /\.3d\.html?$/i.test(file)) {
      return three.writeVideoHtml(file, data, opts);
    }
    return player.writeHtmlPlayer(file, player.buildPayload(data.frames, meta));
  }
  throw new Error(`Format player tidak dikenal: ${ext}. Gunakan .js, .sh, atau .html.`);
}

function to3D(file, result, opts = {}) {
  return three.write(file, result, opts);
}

function write3D(file, result, opts = {}) {
  return three.write(file, result, opts);
}

function toThree(result, opts = {}) {
  const scene = three.sceneInstances(result, opts);
  const seen = new Set();
  for (const piece of scene.instances) seen.add(piece.ch);
  const typeface = three.buildTypeface(opts.font, Array.from(seen));
  return {
    scene,
    typeface,
    html: three.htmlDocument(scene, typeface, opts),
  };
}

function info() {
  return {
    modes: MODES,
    moods: MOODS,
    charsets: Object.keys(presets.charsets),
    palettes: Object.keys(presets.palettes),
    ditherMethods: presets.ditherMethods,
    font: glyphs.resolveFont(),
  };
}

function glyphter(input, options) {
  if (arguments.length === 0) return glyphter.info();
  return convert(input, options);
}

glyphter.async = convertAsync;

Object.assign(glyphter, {
  convert,
  convertAsync,
  convertVideo,
  saveVideo,
  video,
  toText,
  toAnsi,
  toChat,
  toImage,
  toSVG,
  to3D,
  toThree,
  to3DVideoFile: (input, output, opts) => video.to3DVideoFile(input, output, opts),
  three,
  save,
  animationFrames,
  info,
  presets,
  parseColor: image.parseColor,
  toHex: image.toHex,
  image,
  glyphs,
  ascii,
  dither,
  braille,
  effects,
  render,
  exporter,
  MODES,
  MOODS,
  THREE_DEPTH_MODES,
});

module.exports = glyphter;
