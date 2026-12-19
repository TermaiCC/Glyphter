"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");
const image = require("./image");
const ascii = require("./ascii");

const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v", ".gif", ".ts"];

function hasBinary(name) {
  const dirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  return dirs.some((dir) => {
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return true;
    } catch (error) {
      return false;
    }
  });
}

function requireFfmpeg() {
  if (!hasBinary("ffmpeg") || !hasBinary("ffprobe")) {
    throw new Error(
      "Membaca video membutuhkan ffmpeg dan ffprobe. Pasang dengan: apt install ffmpeg, brew install ffmpeg, atau pkg install ffmpeg (Termux). Tanpa keduanya, gunakan input gambar (PNG/JPEG) atau folder berisi rangkaian gambar.",
    );
  }
}

function isVideoFile(file) {
  return VIDEO_EXTENSIONS.includes(path.extname(String(file)).toLowerCase());
}

function ffmpeg(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args]);
    const chunks = [];
    let stderr = "";
    proc.stdout.on("data", (chunk) => chunks.push(chunk));
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    proc.on("error", (error) => reject(new Error(`ffmpeg gagal dijalankan: ${error.message}`)));
    proc.on("close", (code) => {
      if (opts.allowFailure || code === 0) resolve({ buffer: Buffer.concat(chunks), stderr });
      else reject(new Error(`ffmpeg keluar dengan kode ${code}${stderr ? `: ${stderr.trim().split("\n").pop()}` : ""}`));
    });
  });
}

function probeSync(file) {
  return new Promise((resolve, reject) => {
    const proc = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "stream=index,codec_type,width,height,r_frame_rate,nb_frames,duration,codec_name",
      "-of", "json",
      file,
    ]);
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    proc.on("error", (error) => reject(new Error(`ffprobe gagal dijalankan: ${error.message}`)));
    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Bukan video yang valid: ${stderr.trim().split("\n").pop() || code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout || "{}");
        const streams = parsed.streams || [];
        const stream = streams.find((entry) => entry.codec_type === "video") || null;
        const audio = streams.find((entry) => entry.codec_type === "audio") || null;
        if (!stream || !stream.width || !stream.height) {
          reject(new Error("Tidak menemukan aliran video pada berkas ini."));
          return;
        }
        const info = {
          width: Number(stream.width),
          height: Number(stream.height),
          fps: 25,
          duration: 0,
          frames: Number(stream.nb_frames) || 0,
          codec: stream.codec_name || null,
          hasAudio: !!audio,
          audioCodec: audio ? audio.codec_name || null : null,
        };
        if (stream.r_frame_rate && stream.r_frame_rate.includes("/")) {
          const [num, den] = stream.r_frame_rate.split("/").map(Number);
          if (den) info.fps = num / den;
        }
        if (stream.duration) info.duration = Number(stream.duration);
        resolve(info);
      } catch (error) {
        reject(new Error(`Gagal membaca metadata video: ${error.message}`));
      }
    });
  });
}

async function extractAudio(input, output, opts = {}) {
  const dir = path.dirname(output);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const bitrate = opts.audioBitrate || "128k";
  const channels = opts.audioChannels || 2;
  const ext = path.extname(output).toLowerCase();
  const trimArgs = opts.trimTo ? ["-t", String(opts.trimTo)] : [];

  if (ext === ".m4a" || ext === ".aac") {
    await ffmpeg(["-y", "-i", input, "-vn", ...trimArgs, "-c:a", "aac", "-b:a", bitrate, "-ac", String(channels), output]);
    return output;
  }
  if (ext === ".ogg" || ext === ".opus") {
    await ffmpeg(["-y", "-i", input, "-vn", ...trimArgs, "-c:a", "libvorbis", "-q:a", "4", "-ac", String(channels), output]);
    return output;
  }
  await ffmpeg(["-y", "-i", input, "-vn", ...trimArgs, "-c:a", "libmp3lame", "-b:a", bitrate, "-ac", String(channels), output]);
  return output;
}

async function attachAudio(input, opts = {}) {
  requireFfmpeg();
  const meta = await probeSync(input);
  if (!meta.hasAudio) return null;
  const file = path.join(
    fs.mkdtempSync(path.join(require("os").tmpdir(), "glyphter-audio-")),
    `track.${opts.audioFormat || "mp3"}`,
  );

  const trim = Number(opts.audioDuration || 0);
  if (trim > 0 && meta.duration > trim) {
    await extractAudio(input, file, Object.assign({}, opts, { trimTo: trim }));
  } else {
    await extractAudio(input, file, opts);
  }
  const buffer = fs.readFileSync(file);
  fs.rm(file, () => {});
  return {
    mime: opts.audioFormat === "ogg" ? "audio/ogg" : opts.audioFormat === "m4a" ? "audio/mp4" : "audio/mpeg",
    base64: buffer.toString("base64"),
    bytes: buffer.length,
    codec: meta.audioCodec,
    sourceDuration: meta.duration,
    trimmed: trim > 0 && meta.duration > trim,
  };
}

async function muxAudio(videoFile, audioFile, output) {
  const dir = path.dirname(output);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  await ffmpeg([
    "-y",
    "-i", videoFile,
    "-i", audioFile,
    "-c:v", "copy",
    "-c:a", "aac",
    "-b:a", "160k",
    "-shortest",
    "-movflags", "+faststart",
    output,
  ]);
  return output;
}

function listImageFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name))
    .map((entry) => path.join(dir, entry.name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

function gridToFrame(grid, colorMode, paletteColors) {
  const cells = new Array(grid.cols * grid.rows);
  let colored = null;
  const total = grid.cols * grid.rows;
  if (colorMode !== "mono") colored = new Uint8Array(total * 3);

  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < total; i++) {
    const b = grid.brightness ? grid.brightness[i] : 0;
    if (b < lo) lo = b;
    if (b > hi) hi = b;
  }
  const span = hi > lo ? hi - lo : 1;
  const ramp = Array.from(grid.chars || " .:-=+*#%@");

  for (let i = 0; i < total; i++) {
    const bv = grid.brightness ? grid.brightness[i] : 0;
    const rawT = Math.min(1, Math.max(0, (bv - lo) / span));
    const t = Math.pow(rawT, 0.55);
    cells[i] = ramp[Math.min(ramp.length - 1, Math.floor(t * ramp.length))];
    if (!colored) continue;
    let r = grid.colors[i * 3];
    let g = grid.colors[i * 3 + 1];
    let b = grid.colors[i * 3 + 2];
    if (paletteColors && paletteColors.length) {
      let best = paletteColors[0];
      let bestDist = Infinity;
      for (const candidate of paletteColors) {
        const dr = r - candidate[0];
        const dg = g - candidate[1];
        const db = b - candidate[2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          best = candidate;
        }
      }
      r = best[0];
      g = best[1];
      b = best[2];
    }
    const lift = 1.35;
    colored[i * 3] = Math.min(255, r);
    colored[i * 3 + 1] = Math.min(255, g);
    colored[i * 3 + 2] = Math.min(255, b);
  }

  return { cells: cells.join(""), colors: colored };
}

function resolvePaletteColors(opts) {
  if (opts.colorMode !== "palette") return null;
  const presets = require("../presets");
  const image = require("./image");
  const list = Array.isArray(opts.palette) ? opts.palette : presets.palettes[opts.palette || "gameboy"];
  if (!list) return null;
  return list.map((hex) => image.parseColor(hex));
}

function buildFrames(generator, count, opts) {
  const colorMode = opts.colorMode || "original";
  const paletteColors = resolvePaletteColors(Object.assign({}, opts, { colorMode }));
  const frames = [];
  let cols = 0;
  let rows = 0;
  const started = Date.now();
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const showProgress = opts.progress === true || (opts.progress !== false && onProgress);

  for (let i = 0; i < count; i++) {
    const grid = generator(i);
    if (!grid) break;
    cols = grid.cols;
    rows = grid.rows;
    const frame = gridToFrame(grid, colorMode, paletteColors);
    frames.push(frame);
    if (showProgress) {
      const elapsed = (Date.now() - started) / 1000;
      const done = i + 1;
      const percent = Math.min(100, Math.round((done / count) * 100));
      const fps = elapsed > 0 ? done / elapsed : 0;
      const info = { current: done, total: count, percent, fps, elapsed };
      if (onProgress) onProgress(info);
      else if (opts.progress === true && typeof process !== "undefined" && process.stderr && process.stderr.isTTY) {
        const barWidth = 24;
        const filled = Math.round((done / count) * barWidth);
        const bar = "█".repeat(filled) + "░".repeat(barWidth - filled);
        process.stderr.write(`\r  ${bar} ${String(percent).padStart(3)}% · ${done}/${count} frame · ${fps.toFixed(1)} fps`);
      }
    }
  }
  if (showProgress && opts.progress === true && typeof process !== "undefined" && process.stderr && process.stderr.isTTY) {
    process.stderr.write("\n");
  }

  return {
    cols,
    rows,
    fps: Math.max(1, Math.min(60, Number(opts.sampleFps || opts.fps || 12))),
    frames: frames.map((frame) => frame.cells),
    colors: colorMode === "mono" ? null : frames.map((frame) => frame.colors),
    colorMode,
    palette: paletteColors ? (Array.isArray(opts.palette) ? opts.palette : opts.palette || "gameboy") : null,
    options: {
      charset: ascii.resolveCharset(opts.charset || "standard"),
      weight: opts.weight === undefined ? 0.3 : opts.weight,
      sample: opts.sample,
      colorMode,
    },
  };
}

async function framesFromImages(files, opts = {}) {
  const cols = Math.max(8, Math.min(400, Math.round(opts.cols || 100)));
  const aspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const sample = Math.max(1, Math.min(4, Math.round(opts.sample || 2)));
  const charset = ascii.resolveCharset(opts.charset || "standard");
  const first = image.load(files[0]);
  const rows = Math.max(1, Math.round(cols * (first.height / first.width) * aspect));
  const wanted = Math.max(1, Math.min(3000, Math.round(opts.frames || files.length)));
  const selected = files.slice(0, wanted);

  return buildFrames(
    (index) => {
      const source = image.resize(image.load(selected[index]), cols * sample, rows * sample);
      return ascii.analyze(source, {
        cols,
        rows,
        charset,
        font: opts.font,
        weight: opts.weight === undefined ? 0 : opts.weight,
        sample,
        invert: opts.invert,
        mapping: opts.mapping === undefined ? 0.45 : opts.mapping,
      });
    },
    selected.length,
    opts,
  );
}


const VIDEO_SNIFF = [
  { ext: ".gif", test: (head) => head.slice(0, 4).toString("latin1") === "GIF8" },
  { ext: ".avi", test: (head) => head.slice(0, 4).toString("latin1") === "RIFF" && head.slice(8, 12).toString("latin1") === "AVI " },
  { ext: ".mov", test: (head) => head.slice(4, 8).toString("latin1") === "ftyp" && head.slice(8, 12).toString("latin1").startsWith("qt") },
  { ext: ".mp4", test: (head) => head.slice(4, 8).toString("latin1") === "ftyp" },
  { ext: ".webm", test: (head) => head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3 },
  { ext: ".mp3", test: (head) => head.slice(0, 3).toString("latin1") === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) },
];

const REMOTE_EXT = {
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "video/x-matroska": ".mkv",
  "video/mpeg": ".mp4",
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
};

function sniffExt(buffer) {
  const head = buffer.slice(0, 16);
  for (const entry of VIDEO_SNIFF) {
    try {
      if (entry.test(head)) return entry.ext;
    } catch (error) {}
  }
  return null;
}

function scratchFile(ext) {
  return path.join(
    os.tmpdir(),
    `glyphter-input-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext || ".mp4"}`,
  );
}

function extensionFromUrl(target) {
  try {
    const clean = target.split("?")[0].split("#")[0];
    const ext = path.extname(decodeURIComponent(clean)).toLowerCase();
    return ext.length > 1 ? ext : null;
  } catch (error) {
    return null;
  }
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return Promise.resolve(input);
  if (input instanceof Uint8Array) return Promise.resolve(Buffer.from(input.buffer, input.byteOffset, input.byteLength));
  if (input && typeof input.pipe === "function") {
    return new Promise((resolve, reject) => {
      const chunks = [];
      input.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      input.on("end", () => resolve(Buffer.concat(chunks)));
      input.on("error", reject);
    });
  }
  return null;
}

async function materializeInput(input, opts = {}) {
  const local = { file: null, cleanup: () => {}, remote: false, bytes: 0 };

  if (typeof input === "string" && /^data:/i.test(input.trim())) {
    const match = /^data:([^;,]*)(;base64)?,([\s\S]*)$/i.exec(input.trim());
    if (!match) throw new Error("Format data URI tidak dikenali.");
    const buffer = match[2] ? Buffer.from(match[3], "base64") : Buffer.from(decodeURIComponent(match[3]));
    const ext = REMOTE_EXT[String(match[1]).toLowerCase()] || sniffExt(buffer) || ".mp4";
    const file = scratchFile(ext);
    fs.writeFileSync(file, buffer);
    return { file, remote: true, bytes: buffer.length, cleanup: () => { removeScratch(file); } };
  }

  if (typeof input === "string" && /^https?:\/\//i.test(input.trim())) {
    const response = await fetch(input.trim(), { redirect: "follow" });
    if (!response.ok) {
      throw new Error(`Gagal mengunduh ${input.trim()}: HTTP ${response.status} ${response.statusText}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    const named = extensionFromUrl(input.trim());
    const byType = REMOTE_EXT[String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()];
    const ext = named || byType || sniffExt(buffer) || ".mp4";
    const file = scratchFile(ext);
    fs.writeFileSync(file, buffer);
    return { file, remote: true, bytes: buffer.length, cleanup: () => { removeScratch(file); } };
  }

  const buffer = await toBuffer(input);
  if (buffer) {
    const ext = sniffExt(buffer) || opts.ext || ".mp4";
    const file = scratchFile(ext);
    fs.writeFileSync(file, buffer);
    return { file, remote: false, bytes: buffer.length, cleanup: () => { removeScratch(file); } };
  }

  local.file = input;
  local.bytes = typeof input === "string" && fs.existsSync(input) ? fs.statSync(input).size : 0;
  return local;
}

function removeScratch(file) {
  try {
    fs.unlinkSync(file);
  } catch (error) {}
}

async function toTextFrames(input, opts = {}) {
  if (fs.existsSync(input) && fs.statSync(input).isDirectory()) {
    const files = listImageFiles(input);
    if (!files.length) throw new Error(`Tidak ada berkas PNG/JPEG di folder: ${input}`);
    return framesFromImages(files, opts);
  }
  if (Array.isArray(input)) return framesFromImages(input, opts);
  requireFfmpeg();
  const cols = Math.max(8, Math.min(400, Math.round(opts.cols || 100)));
  const cellAspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const sample = Math.max(1, Math.min(4, Math.round(opts.sample || opts.engineSample || 2)));
  const fps = Math.max(1, Math.min(60, Number(opts.sampleFps || opts.fps || 12)));
  const maxFrames = opts.frames === undefined || opts.frames === null || opts.frames === 0
    ? 3000
    : Math.max(1, Math.min(3000, Math.round(opts.frames)));
  const charset = ascii.resolveCharset(opts.charset || "standard");

  const meta = await probeSync(input);
  const aspect = meta.width && meta.height ? meta.height / meta.width : 0.5625;
  const rows = Math.max(1, Math.round(cols * aspect * cellAspect));
  const scaleW = cols * sample;
  const scaleH = rows * sample;

  const args = [
    "-i", input,
    "-vf", `fps=${fps},scale=${scaleW}:${scaleH}:flags=area`,
    "-frames:v", String(maxFrames),
    "-f", "rawvideo",
    "-pix_fmt", "rgba",
    "-",
  ];
  const { buffer } = await ffmpeg(args);
  const frameSize = scaleW * scaleH * 4;
  const total = Math.floor(buffer.length / frameSize);
  if (!total) throw new Error("Tidak ada frame video yang berhasil dibaca.");

  const result = buildFrames(
    (index) => {
      const source = {
        width: scaleW,
        height: scaleH,
        data: new Uint8ClampedArray(buffer.buffer, buffer.byteOffset + index * frameSize, frameSize),
      };
      return ascii.analyze(source, {
        cols,
        rows,
        charset,
        font: opts.font,
        weight: opts.weight === undefined ? 0 : opts.weight,
        sample,
        invert: opts.invert,
        mapping: opts.mapping === undefined ? 0.45 : opts.mapping,
      });
    },
    total,
    opts,
  );
  result.source = meta;
  return result;
}

function toAsciiFrames(input, opts = {}) {
  return toTextFrames(input, opts);
}

function frameToText(frame, cols, rows) {
  const lines = [];
  for (let y = 0; y < rows; y++) lines.push(frame.slice(y * cols, (y + 1) * cols));
  return lines.join("\n");
}

function renderFrameToImage(frameText, opts = {}) {
  const cellWidth = Math.max(1, Math.round(opts.cellWidth || 8));
  const aspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const cellHeight = Math.max(2, Math.round(opts.cellHeight || cellWidth / aspect));
  const glyphs = require("./glyphs");
  const lines = frameText.split("\n");
  const width = Math.max(...lines.map((line) => Array.from(line).length)) * cellWidth;
  const height = lines.length * cellHeight;
  const bg = image.parseColor(opts.bg || "#000000");
  const fg = image.parseColor(opts.fg || "#ffffff");
  const out = image.create(width, height, [bg[0], bg[1], bg[2], 255]);
  const cache = new Map();

  for (let y = 0; y < lines.length; y++) {
    const chars = Array.from(lines[y]);
    for (let x = 0; x < chars.length; x++) {
      const ch = chars[x];
      if (ch === " ") continue;
      let glyph = cache.get(ch);
      if (!glyph) {
        glyph = glyphs.glyphFor(opts.font, ch, cellWidth, cellHeight);
        cache.set(ch, glyph);
      }
      const ox = x * cellWidth;
      const oy = y * cellHeight;
      for (let gy = 0; gy < cellHeight; gy++) {
        for (let gx = 0; gx < cellWidth; gx++) {
          const alpha = glyph.mask[gy * cellWidth + gx];
          if (alpha <= 0.002) continue;
          const o = ((oy + gy) * width + ox + gx) * 4;
          out.data[o] += (fg[0] - out.data[o]) * alpha;
          out.data[o + 1] += (fg[1] - out.data[o + 1]) * alpha;
          out.data[o + 2] += (fg[2] - out.data[o + 2]) * alpha;
        }
      }
    }
  }

  return out;
}

function renderColorFrame(frame, cols, rows, colors, opts = {}) {
  const cellWidth = Math.max(1, Math.round(opts.cellWidth || 8));
  const aspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const cellHeight = Math.max(2, Math.round(opts.cellHeight || cellWidth / aspect));
  const width = cols * cellWidth;
  const height = rows * cellHeight;
  const bg = image.parseColor(opts.bg || "#000000");
  const fg = image.parseColor(opts.fg || "#ffffff");
  const out = image.create(width, height, [bg[0], bg[1], bg[2], 255]);
  const glyphs = require("./glyphs");
  const cache = new Map();
  const colored = !!colors;

  for (let index = 0; index < cols * rows; index++) {
    const ch = frame[index];
    if (!ch || ch === " ") continue;
    let glyph = cache.get(ch);
    if (!glyph) {
      glyph = glyphs.glyphFor(opts.font, ch, cellWidth, cellHeight);
      cache.set(ch, glyph);
    }
    const color = colored
      ? [colors[index * 3], colors[index * 3 + 1], colors[index * 3 + 2]]
      : fg;
    const ox = (index % cols) * cellWidth;
    const oy = Math.floor(index / cols) * cellHeight;
    for (let gy = 0; gy < cellHeight; gy++) {
      for (let gx = 0; gx < cellWidth; gx++) {
        const alpha = glyph.mask[gy * cellWidth + gx];
        if (alpha <= 0.002) continue;
        const o = ((oy + gy) * width + ox + gx) * 4;
        out.data[o] += (color[0] - out.data[o]) * alpha;
        out.data[o + 1] += (color[1] - out.data[o + 1]) * alpha;
        out.data[o + 2] += (color[2] - out.data[o + 2]) * alpha;
      }
    }
  }

  return out;
}

async function toVideoFile(input, output, opts = {}, prebuilt = null) {
  const cellWidth = Math.max(1, Math.round(opts.cellWidth || 8));
  const aspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const cellHeight = Math.max(2, Math.round(opts.cellHeight || cellWidth / aspect));
  const ext = path.extname(String(output)).toLowerCase();
  const data = prebuilt || await toTextFrames(input, opts);
  const colorMode = data.colorMode && data.colorMode !== "mono";

  const buildFrame = (index) =>
    renderColorFrame(
      data.frames[index],
      data.cols,
      data.rows,
      colorMode && data.colors ? data.colors[index] : null,
      Object.assign({}, opts, { cellWidth, cellHeight }),
    );

  if (ext === ".gif") {
    const frames = data.frames.map((_, index) => buildFrame(index));
    image.saveGIF(output, frames, { fps: data.fps, colors: 256 });
    return output;
  }

  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "glyphter-video-"));
  try {
    data.frames.forEach((_, index) => {
      image.savePNG(path.join(dir, `frame_${String(index).padStart(5, "0")}.png`), buildFrame(index));
    });
    const args = ["-y", "-framerate", String(data.fps), "-i", path.join(dir, "frame_%05d.png"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"];
    if (ext === ".webm") {
      args.push("-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "28", "-b:v", "0");
    } else {
      args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18");
    }
    args.push(output);
    await ffmpeg(args);
    return output;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}


async function to3DVideoFile(input, output, opts = {}, prebuilt = null) {
  const three = require("./three");
  const os = require("os");
  const { execFileSync } = require("child_process");
  const ext = path.extname(String(output)).toLowerCase();
  if (ext !== ".mp4" && ext !== ".webm") {
    throw new Error("Output 3D video harus .mp4 atau .webm");
  }

  const isImage = !isVideoFile(input) && !(fs.existsSync(input) && fs.statSync(input).isDirectory()) && !Array.isArray(input);
  const wantedFrames = Math.max(1, Math.min(3000, Math.round(opts.frames || 60)));
  const data = prebuilt || (isImage
    ? await framesFromImages(Array(wantedFrames).fill(input), Object.assign({}, opts, { frames: wantedFrames }))
    : await toTextFrames(input, opts));
  const cols = data.cols;
  const rows = data.rows;
  const fps = Math.max(1, Math.min(60, Number(opts.sampleFps || opts.fps || 12)));
  const maxRender = Math.max(1, Math.min(3000, Math.round(opts.frames || 120)));
  const count = Math.min(data.frames.length, maxRender);
  const size = Math.max(64, Math.min(1280, Math.round(opts.size || 640)));
  const gridAspect = rows > 0 && cols > 0 ? rows / cols : 1;
  const cellAspect = opts.cellAspect === undefined ? 0.5 : opts.cellAspect;
  const outAspect = Math.max(0.3, Math.min(3, gridAspect * cellAspect));
  const viewW = Math.max(2, Math.round((outAspect >= 1 ? size / outAspect : size) / 2) * 2);
  const viewH = Math.max(2, Math.round((outAspect >= 1 ? size : size * outAspect) / 2) * 2);
  const yawStart = Number(opts.yaw !== undefined ? opts.yaw : 0) * Math.PI / 180;
  const pitch = Number(opts.pitch !== undefined ? opts.pitch : 0) * Math.PI / 180;
  const zoom = Number(opts.zoom !== undefined ? opts.zoom : 1);
  const orbit = Number(opts.orbit !== undefined ? opts.orbit : 0);
  const orbitYaw = Number(opts.orbitYaw !== undefined ? opts.orbitYaw : 0) * Math.PI / 180;
  const orbitPitch = Number(opts.orbitPitch !== undefined ? opts.orbitPitch : 0) * Math.PI / 180;
  const orbitZoom = Number(opts.orbitZoom !== undefined ? opts.orbitZoom : 0);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "glyph3d-"));
  const htmlFile = path.join(tmpDir, "scene.html");
  three.writeVideoHtml(htmlFile, data, Object.assign({}, opts, {
    title: "glyphter 3d",
    hud: false,
    panel: false,
    toolbar: false,
    controls: false,
    autoRotate: 0,
  }));

  let puppeteer;
  try {
    puppeteer = require("puppeteer");
  } catch (error) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new Error("Output MP4 3D membutuhkan puppeteer + Chrome. Pasang dengan: npm i puppeteer");
  }

  const chromeCandidates = [
    opts.executablePath,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  let executablePath = chromeCandidates.find((candidate) => {
    try { return fs.existsSync(candidate); } catch (error) { return false; }
  });
  if (!executablePath) {
    try { executablePath = puppeteer.executablePath(); } catch (error) { executablePath = undefined; }
  }

  const browser = await puppeteer.launch({
    headless: "new",
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--disable-gpu-sandbox", "--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: viewW, height: viewH, deviceScaleFactor: 1 });
  await page.goto("file://" + htmlFile, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__ready === true && window.glyphter && window.glyphter.stats().placed > 0, { timeout: 45000 });
  await new Promise((r) => setTimeout(r, 1200));

  const started = Date.now();
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : null;
  const showProgress = opts.progress === true || (opts.progress !== false && onProgress);

  const frameDir = path.join(tmpDir, "frames");
  fs.mkdirSync(frameDir, { recursive: true });

  const baseDistance = await page.evaluate(() => window.glyphter.fitDistance());

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0;
    const yaw = yawStart + orbit * t * Math.PI * 2 + orbitYaw * t;
    const p = pitch + orbitPitch * t;
    const d = baseDistance / Math.max(0.1, 1 + orbitZoom * t);
    await page.evaluate((idx, y, p2, d2) => {
      window.glyphter.seek(idx, { yaw: y, pitch: p2, distance: d2 });
      window.glyphter.renderer.render(window.glyphter.scene, window.glyphter.camera);
    }, i, yaw, p, d);
    const shot = await page.screenshot({ type: "jpeg", quality: 92, encoding: "binary" });
    fs.writeFileSync(path.join(frameDir, `f_${String(i).padStart(4, "0")}.jpg`), shot);
    if (showProgress) {
      const elapsed = (Date.now() - started) / 1000;
      const done = i + 1;
      const percent = Math.min(100, Math.round((done / count) * 100));
      const fpsNow = elapsed > 0 ? done / elapsed : 0;
      const info = { current: done, total: count, percent, fps: fpsNow, elapsed };
      if (onProgress) onProgress(info);
      else if (opts.progress === true && process.stderr && process.stderr.isTTY) {
        const barWidth = 24;
        const filled = Math.round((done / count) * barWidth);
        const bar = "█".repeat(filled) + "░".repeat(barWidth - filled);
        process.stderr.write(`\r  ${bar} ${String(percent).padStart(3)}% · ${done}/${count} frame · ${fpsNow.toFixed(1)} fps`);
      }
    }
  }
  if (showProgress && opts.progress === true && process.stderr && process.stderr.isTTY) process.stderr.write("\n");
  await browser.close();

  const silent = path.join(tmpDir, "silent.mp4");
  execFileSync("ffmpeg", ["-y", "-framerate", String(fps), "-i", path.join(frameDir, "f_%04d.jpg"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", silent], { stdio: "inherit" });

  let final = silent;
  if (opts.audio !== false && data.audio) {
    try {
      const track = await attachAudio(input, Object.assign({}, opts, { audioFormat: "m4a", audioDuration: count / fps }));
      if (track) {
        const audioFile = path.join(tmpDir, "audio.m4a");
        fs.writeFileSync(audioFile, Buffer.from(track.base64, "base64"));
        final = await muxAudio(silent, audioFile, output);
      }
    } catch (error) {
      final = silent;
    }
  }
  if (final === silent) {
    const dir = path.dirname(path.resolve(output));
    if (dir) fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(silent, output);
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return output;
}

module.exports = {
  materializeInput,
  isVideoFile,
  isDirectory: (target) => {
    try {
      return fs.statSync(target).isDirectory();
    } catch (error) {
      return false;
    }
  },
  listImageFiles,
  framesFromImages,
  extractAudio,
  attachAudio,
  muxAudio,
  probe: probeSync,
  toTextFrames,
  toAsciiFrames,
  renderFrameToImage,
  renderColorFrame,
  toVideoFile,
  to3DVideoFile,
  VIDEO_EXTENSIONS,
};