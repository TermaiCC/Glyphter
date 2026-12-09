"use strict";

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const FRAME_SEPARATOR = "\x1e";
const ASCII_RAMP = " .:-=+*#%@";
const ANSI_CELL_BYTES = 20;

function ensureDir(file) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  return file;
}

function packRigid(frames, cols, rows) {
  const size = cols * rows;
  const parts = frames.map((frame) => {
    let flat = String(frame).replace(/\r?\n/g, "");
    if (flat.length > size) flat = flat.slice(0, size);
    else if (flat.length < size) flat = flat.padEnd(size, " ");
    return flat;
  });
  return zlib.gzipSync(Buffer.from(parts.join(""), "utf8"), { level: 9 }).toString("base64");
}

function packColors(colors) {
  if (!colors || !colors.length) return null;
  const total = colors.reduce((sum, entry) => sum + entry.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const entry of colors) {
    merged.set(entry instanceof Uint8Array ? entry : Uint8Array.from(entry), offset);
    offset += entry.length;
  }
  return zlib.gzipSync(Buffer.from(merged), { level: 9 }).toString("base64");
}

function encodeAsciiRampFrame(frame, ramp) {
  const chars = Array.from(ramp);
  const source = Array.from(frame);
  const out = new Array(source.length);
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\n") {
      out[i] = "\n";
      continue;
    }
    let best = 0;
    let bestDist = Infinity;
    const code = ch.codePointAt(0);
    for (let j = 0; j < chars.length; j++) {
      const dist = Math.abs(code - chars[j].codePointAt(0));
      if (dist < bestDist) {
        bestDist = dist;
        best = j;
        if (!dist) break;
      }
    }
    out[i] = chars[best];
  }
  return out.join("");
}

function pad3(value) {
  const v = Math.max(0, Math.min(255, Math.round(value)));
  return v < 10 ? `00${v}` : v < 100 ? `0${v}` : String(v);
}

function monoShFrames(frames, cols, rows, ramp) {
  return frames.map((frame) => {
    const flat = encodeAsciiRampFrame(frame, ramp);
    const lines = [];
    for (let y = 0; y < rows; y++) lines.push(flat.slice(y * cols, (y + 1) * cols));
    return lines.join("\n") + "\n";
  });
}

function colorShFrames(frames, colors, cols, rows) {
  return frames.map((frame, frameIndex) => {
    const rgb = (colors && colors[frameIndex]) || new Uint8Array(cols * rows * 3).fill(255);
    const parts = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const index = y * cols + x;
        const ch = frame[index] || " ";
        parts.push(
          `\x1b[38;2;${pad3(rgb[index * 3])};${pad3(rgb[index * 3 + 1])};${pad3(rgb[index * 3 + 2])}m${ch}`,
        );
      }
      parts.push("\n");
    }
    return parts.join("");
  });
}

function buildPayload(frames, meta = {}) {
  return {
    rigidFrames: frames,
    rigidColors: meta.colors || null,
    ramp: meta.ramp || ASCII_RAMP,
    cols: meta.cols,
    rows: meta.rows,
    fps: meta.fps || 12,
    count: frames.length,
    color: !!meta.colors,
    rigid: true,
    charset: meta.charset || "",
    title: meta.title || "glyphter",
    data: packRigid(frames, meta.cols, meta.rows),
    colors: packColors(meta.colors),
    audio: meta.audio || null,
    bg: meta.bg || "#000000",
    fg: meta.fg || "#ffffff",
    fontSize: meta.fontSize || 9,
    bytes: frames.length * meta.cols * meta.rows,
  };
}

function jsPlayer(payload) {
  const header = {
    cols: payload.cols,
    rows: payload.rows,
    fps: payload.fps,
    count: payload.count,
    color: payload.color,
    title: payload.title,
    data: payload.data,
    colors: payload.colors,
    audio: payload.audio,
  };

  return `#!/usr/bin/env node
"use strict";

const zlib = require("zlib");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");

const META = ${JSON.stringify(header)};
const CELL = META.cols * META.rows;
const ESC = String.fromCharCode(27);
const RESET = ESC + "[0m";

function pad3(value) {
  const v = value < 10 ? "00" + value : value < 100 ? "0" + value : String(value);
  return v;
}

function decode() {
  const flat = zlib.gunzipSync(Buffer.from(META.data, "base64")).toString("utf8");
  const grid = [];
  for (let i = 0; i + CELL <= flat.length; i += CELL) grid.push(flat.slice(i, i + CELL));
  return grid;
}

function decodeColors() {
  if (!META.colors) return null;
  const raw = zlib.gunzipSync(Buffer.from(META.colors, "base64"));
  const frames = [];
  for (let i = 0; i + CELL * 3 <= raw.length; i += CELL * 3) {
    frames.push(raw.subarray(i, i + CELL * 3));
  }
  return frames;
}

function layout(flat) {
  const lines = [];
  for (let y = 0; y < META.rows; y++) {
    lines.push(flat.slice(y * META.cols, y * META.cols + COLS));
  }
  return lines.join("\\n");
}

function toAnsi(flat, rgb) {
  if (!rgb) return layout(flat);
  const cache = new Map();
  const out = [];
  for (let y = 0; y < META.rows; y++) {
    let line = "";
    let current = -1;
    for (let x = 0; x < COLS; x++) {
      const i = y * META.cols + x;
      const key = (rgb[i * 3] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3 + 2];
      if (key !== current) {
        current = key;
        let escape = cache.get(key);
        if (!escape) {
          escape = ESC + "[38;2;" + pad3(rgb[i * 3]) + ";" + pad3(rgb[i * 3 + 1]) + ";" + pad3(rgb[i * 3 + 2]) + "m";
          cache.set(key, escape);
        }
        line += escape;
      }
      line += flat[i] || " ";
    }
    out.push(line + RESET);
  }
  return out.join("\\n");
}

function terminalColumns() {
  const env = Number(process.env.GLYPHTER_COLS || process.env.COLUMNS || 0);
  if (env > 0) return env;
  const size = process.stdout.isTTY ? process.stdout.columns : 0;
  if (size > 0) return size;
  try {
    const result = spawnSync("tput", ["cols"], { encoding: "utf8" });
    const parsed = Number(String(result.stdout || "").trim());
    if (parsed > 0) return parsed;
  } catch (error) {}
  return 0;
}

const SIZE = terminalColumns();
const TERM_COLS = SIZE > 0 ? SIZE : META.cols;
const COLS = Math.max(10, Math.min(META.cols, TERM_COLS > 2 ? TERM_COLS - 1 : TERM_COLS));
const NARROW = COLS < META.cols;

const grid = decode();
const colors = decodeColors();
const rendered = grid.map((flat, index) => toAnsi(flat, colors ? colors[index] : null));

const args = process.argv.slice(2);
const mode = (args.find((a) => !a.startsWith("-")) || "loop").toLowerCase();
const fpsArg = args.find((a) => /^\\d+$/.test(a) && args.indexOf(a) > args.indexOf(mode));
const fps = Number(process.env.GLYPHTER_FPS) || Number(fpsArg) || META.fps;
const delay = Math.max(8, Math.round(1000 / fps));
const out = process.stdout;

function stop(code) {
  out.write(RESET + ESC + "[?25h\\n");
  process.exit(code || 0);
}

let audioProcess = null;
let audioFile = null;
let audioPlayed = false;

function notice(message) {
  process.stderr.write("glyphter: " + message + "\\n");
}

function hasDevice() {
  if (process.platform === "android") return true;
  if (process.platform !== "linux") return true;
  if (process.env.PREFIX && String(process.env.PREFIX).includes("com.termux")) return true;
  if (process.env.TERMUX_VERSION) return true;
  try {
    if (fs.existsSync("/dev/snd")) return true;
    if (fs.existsSync("/proc/asound/cards")) {
      const cards = fs.readFileSync("/proc/asound/cards", "utf8");
      if (/\[.*\]:/.test(cards) && !/no soundcards/i.test(cards)) return true;
    }
    if (fs.existsSync("/system/bin/tinyplay") || fs.existsSync("/system/bin/media")) return true;
  } catch (error) {}
  return false;
}

const LOOP_AUDIO = (process.argv.slice(2).find((a) => !a.startsWith("-")) || "loop").toLowerCase() !== "once";

function startAudio() {
  if (!META.audio) return;
  if (process.env.GLYPHTER_AUDIO === "off") return;

  audioFile = path.join(os.tmpdir(), "glyphter-player-" + process.pid + "." + (META.audio.ext || "mp3"));
  fs.writeFileSync(audioFile, Buffer.from(META.audio.base64, "base64"));

  const candidates = [
    ["ffplay", ["-nodisp", "-autoexit", "-loglevel", "error", ...(LOOP_AUDIO ? ["-loop", "0"] : []), audioFile]],
    ["mpv", ["--no-video", "--really-quiet", audioFile]],
    ["cvlc", ["--play-and-exit", "--intf", "dummy", audioFile]],
    ["play", ["-q", audioFile]],
    ["termux-media-player", ["play", audioFile]],
    ["am", ["start", "-a", "android.intent.action.VIEW", "-d", "file://" + audioFile, "-t", META.audio.mime || "audio/mpeg"]],
  ];

  let chosen = null;
  const found = [];
  for (const entry of candidates) {
    const probe = spawnSync(entry[0], ["--version"], { stdio: "ignore" });
    const missing = probe.error && probe.error.code === "ENOENT";
    if (!missing) {
      found.push(entry[0]);
      if (!chosen) chosen = entry;
    }
  }

  if (!chosen) {
    notice("audio ditanam, tetapi tidak ada pemutar yang ditemukan. Berkas audio: " + audioFile);
    return;
  }

  if (!found.length) {
    notice("tidak ada pemutar audio. Berkas audio: " + audioFile);
    return;
  }

  audioProcess = spawn(chosen[0], chosen[1], { stdio: ["ignore", "ignore", "pipe"], detached: false });
  let audioStderr = "";
  audioProcess.stderr.on("data", (chunk) => {
    audioStderr += chunk.toString();
  });
  audioProcess.on("error", (error) => notice("gagal memutar audio dengan " + chosen[0] + ": " + error.message));
  audioPlayed = true;
  audioProcess.on("exit", (code) => {
    const deviceError = /cannot find card|No such device|Could not open|snd_|audio_open|ao:|Failed to open|No available audio/i.test(audioStderr);
    if (deviceError) {
      notice("perangkat audio tidak tersedia, suara tidak keluar. Berkas audio: " + audioFile);
      return;
    }
    if (code && code !== 0) notice("pemutar audio keluar dengan kode " + code);
  });
}

function stopAudio(keepFile) {
  if (audioProcess) {
    try {
      audioProcess.kill("SIGTERM");
    } catch (error) {}
  }
  if (audioFile && !keepFile) fs.rm(audioFile, () => {});
}

if (NARROW && process.env.GLYPHTER_FIT !== "off") notice("lebar terminal " + TERM_COLS + " kolom, animasi dipotong dari " + META.cols + " kolom");
out.write(ESC + "[?25l" + ESC + "[2J");
process.on("SIGINT", () => stop(0));
process.on("exit", () => {
  stopAudio(process.env.GLYPHTER_KEEP_AUDIO === "1" || !audioPlayed);
  out.write(RESET + ESC + "[?25h");
});

let index = 0;
let cycles = 0;
const once = mode === "once";
if (once) process.env.GLYPHTER_AUDIO = process.env.GLYPHTER_AUDIO || "on";
startAudio();

let lastDrawn = -1;
const timer = setInterval(() => {
  if (index !== lastDrawn) {
    out.write(ESC + "[H" + rendered[index]);
    lastDrawn = index;
  }
  index++;
  if (index >= rendered.length) {
    index = 0;
    cycles++;
    if (once && cycles >= 1) {
      clearInterval(timer);
      out.write(ESC + "[H" + rendered[rendered.length - 1] + "\\n");
      stop(0);
    }
  }
}, delay);

out.write(ESC + "[H" + rendered[0]);
`;
}

function shPlayer(payload) {
  const color = !!payload.rigidColors;
  const frames = color
    ? colorShFrames(payload.rigidFrames, payload.rigidColors, payload.cols, payload.rows)
    : monoShFrames(payload.rigidFrames, payload.cols, payload.rows, payload.ramp || ASCII_RAMP);
  const lineBytes = color ? payload.cols * ANSI_CELL_BYTES + 1 : payload.cols + 1;
  const frameBytes = lineBytes * payload.rows;
  const packedFrames = zlib.gzipSync(Buffer.from(frames.join(""), "utf8"), { level: 9 }).toString("base64");
  if (!frames.length) throw new Error("Player bash membutuhkan minimal satu frame.");

  const audioBlock = payload.audio
    ? `AUDIO='${payload.audio.base64}'
AUDIO_EXT='${payload.audio.ext || "mp3"}'
AUDIO_TMP="\${TMP}.audio.\${AUDIO_EXT}"
start_audio() {
  [ "\${GLYPHTER_AUDIO:-on}" = "off" ] && return 0
  printf '%s' "$AUDIO" | base64 -d > "$AUDIO_TMP"
  if command -v ffplay >/dev/null 2>&1; then
    ffplay -nodisp -autoexit -loglevel quiet "$AUDIO_TMP" >/dev/null 2>&1 &
    AUDIO_PID=$!
  elif command -v mpv >/dev/null 2>&1; then
    mpv --no-video --really-quiet "$AUDIO_TMP" >/dev/null 2>&1 &
    AUDIO_PID=$!
  else
    printf '(audio tidak diputar: ffplay/mpv tidak tersedia)\\n'
  fi
}
AUDIO_PID=""`
    : 'AUDIO_PID=""\nstart_audio() { :; }';

  return `#!/usr/bin/env bash
set -eo pipefail

COLS=${payload.cols}
ROWS=${payload.rows}
FPS=${payload.fps}
FRAME=${frameBytes}
COUNT=${payload.count}
LOOP=1
MODE="\${1:-loop}"
[ "$MODE" = "once" ] && LOOP=0
DELAY=$(awk -v f="$FPS" 'BEGIN { printf "%.4f", 1 / f }')

DATA='${packedFrames}'
${audioBlock}

TMP=$(mktemp)
cleanup() {
  rm -f "$TMP"
  [ -n "\${AUDIO_TMP:-}" ] && rm -f "$AUDIO_TMP"
  printf '\\033[0m\\033[?25h\\n'
}
cleanup_audio() {
  [ -n "\${AUDIO_PID:-}" ] && kill "$AUDIO_PID" 2>/dev/null || true
}
trap 'cleanup_audio; cleanup' EXIT

printf '%s' "$DATA" | base64 -d | gzip -d > "$TMP"
SIZE=$(stat -c%s "$TMP")
COUNT=$((SIZE / FRAME))
start_audio
printf '\\033[?25l\\033[2J'

while :; do
  for ((i = 0; i < COUNT; i++)); do
    printf '\\033[H'
    dd if="$TMP" bs=$FRAME skip=$i count=1 status=none
    sleep "$DELAY"
  done
  [ "$LOOP" = "1" ] || break
done
`;
}

function htmlPlayer(payload) {
  const data = JSON.stringify({
    cols: payload.cols,
    rows: payload.rows,
    fps: payload.fps,
    count: payload.count,
    data: payload.data,
    colors: payload.colors,
    audio: payload.audio,
    title: payload.title,
  });

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>glyphter · ${payload.title || "video"}</title>
<style>
  :root { color-scheme: dark; }
  html, body { margin: 0; height: 100%; background: ${payload.bg || "#000"}; overflow: hidden; }
  body { display: flex; align-items: center; justify-content: center; }
  pre {
    margin: 0; padding: 16px;
    font-family: "DejaVu Sans Mono", "JetBrains Mono", Consolas, monospace;
    font-size: ${payload.fontSize || 9}px; line-height: 1em;
    color: ${payload.fg || "#d8ffe9"}; white-space: pre;
    transform-origin: center center;
    text-shadow: 0 0 6px rgba(0, 255, 140, 0.25);
  }
  #play {
    position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);
    padding: 10px 18px; border-radius: 999px; cursor: pointer;
    background: #0f2a1c; color: #7bffb0; border: 1px solid #1f5c3b;
    font-family: system-ui, sans-serif; font-size: 13px;
  }
  #play[hidden] { display: none; }
</style>
</head>
<body>
<pre id="screen"></pre>
<button id="play" hidden>▶ Putar dengan audio</button>
<script>
const META = ${data};
const screen = document.getElementById("screen");
const cols = META.cols, rows = META.rows, cell = cols * rows;

function decodeFrames() {
  const binary = atob(META.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const text = new TextDecoder("utf-8").decode(bytes);
  const out = [];
  for (let i = 0; i + cell <= text.length; i += cell) out.push(text.slice(i, i + cell));
  return out;
}

function decodeColors() {
  if (!META.colors) return null;
  const binary = atob(META.colors);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const text = new TextDecoder("latin1").decode(bytes);
  const out = [];
  for (let i = 0; i + cell * 3 <= text.length; i += cell * 3) {
    out.push(Array.from(text.slice(i, i + cell * 3), (c) => c.charCodeAt(0)));
  }
  return out;
}

const frames = decodeFrames();
const colors = decodeColors();

function escapeHtml(ch) {
  return ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === "&" ? "&amp;" : ch;
}

function toHtml(flat, rgb) {
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = "";
    let runColor = null;
    let runText = "";
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const ch = escapeHtml(flat[i] || " ");
      if (!rgb) { line += ch; continue; }
      const color = "rgb(" + rgb[i * 3] + "," + rgb[i * 3 + 1] + "," + rgb[i * 3 + 2] + ")";
      if (color !== runColor) {
        if (runText) line += '<span style="color:' + runColor + '">' + runText + "</span>";
        runColor = color;
        runText = "";
      }
      runText += ch;
    }
    if (runText) line += '<span style="color:' + runColor + '">' + runText + "</span>";
    lines.push(line);
  }
  return lines.join("\\n");
}

const cache = new Map();
function frameAt(index) {
  if (!cache.has(index)) cache.set(index, toHtml(frames[index], colors ? colors[index] : null));
  return cache.get(index);
}

let index = 0;
function tick() {
  screen.innerHTML = frameAt(index);
  index = (index + 1) % frames.length;
  setTimeout(tick, 1000 / META.fps);
}

function fit() {
  const scale = Math.min(window.innerWidth / screen.scrollWidth, window.innerHeight / screen.scrollHeight);
  screen.style.transform = "scale(" + Math.min(1, scale) + ")";
}

let audio = null;
function startWithAudio() {
  if (!META.audio) return;
  const ext = META.audio.ext || "mp3";
  const bytes = Uint8Array.from(atob(META.audio.base64), (c) => c.charCodeAt(0));
  audio = new Audio(URL.createObjectURL(new Blob([bytes], { type: META.audio.mime || "audio/mpeg" })));
  audio.loop = true;
  audio.play().catch(() => {});
}

const playButton = document.getElementById("play");
if (META.audio) {
  playButton.hidden = false;
  playButton.addEventListener("click", () => {
    startWithAudio();
    playButton.hidden = true;
  });
}

window.addEventListener("resize", fit);
tick();
setTimeout(fit, 60);
</script>
</body>
</html>`;
}

function write(file, content, executable) {
  ensureDir(file);
  fs.writeFileSync(file, content, "utf8");
  if (executable) fs.chmodSync(file, 0o755);
  return file;
}

function writeJsPlayer(file, payload) {
  return write(file, jsPlayer(payload), true);
}

function writeShPlayer(file, payload) {
  return write(file, shPlayer(payload), true);
}

function writeHtmlPlayer(file, payload) {
  return write(file, htmlPlayer(payload));
}

module.exports = {
  buildPayload,
  packRigid,
  packColors,
  monoShFrames,
  colorShFrames,
  writeJsPlayer,
  writeShPlayer,
  writeHtmlPlayer,
  ASCII_RAMP,
  ANSI_CELL_BYTES,
  FRAME_SEPARATOR,
};