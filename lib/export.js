"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const image = require("./image");

const ANSI_RESET = "\x1b[0m";
const HIDE_CURSOR = "\x1b[?25l";
const SHOW_CURSOR = "\x1b[?25h";

function ensureDir(file) {
  const dir = path.dirname(path.resolve(file));
  fs.mkdirSync(dir, { recursive: true });
  return file;
}

function writeText(file, text) {
  ensureDir(file);
  fs.writeFileSync(file, text, "utf8");
  return file;
}

function encodeGrid(base64Grid) {
  return Buffer.from(base64Grid).toString("base64");
}

function asciiClip(grid, opts = {}) {
  const lines = [];
  const mono = opts.colorMode === "mono" || opts.colorMode === "none";
  for (let y = 0; y < grid.rows; y++) {
    const chars = [];
    const colors = [];
    let plain = "";
    for (let x = 0; x < grid.cols; x++) {
      const i = y * grid.cols + x;
      const ch = grid.chars[grid.indices[i]];
      chars.push(ch);
      plain += ch;
      if (!mono) {
        const c = [grid.colors[i * 3], grid.colors[i * 3 + 1], grid.colors[i * 3 + 2]];
        colors.push(image.toHex(c[0], c[1], c[2]));
      }
    }
    lines.push({ chars, colors, plain });
  }
  return lines;
}

function ditherClip(result) {
  const lines = [];
  const ramp = Array.from(result.ramp);
  for (let y = 0; y < result.rows; y++) {
    const chars = [];
    const colors = [];
    let plain = "";
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const p = i * 4;
      const level = result.indices[i];
      const ch = ramp[Math.max(0, Math.min(ramp.length - 1, Math.round((level / Math.max(1, result.levels - 1)) * (ramp.length - 1))))];
      chars.push(ch);
      plain += ch;
      colors.push(image.toHex(result.colors[p], result.colors[p + 1], result.colors[p + 2]));
    }
    lines.push({ chars, colors, plain });
  }
  return lines;
}

function brailleClip(result) {
  const lines = [];
  for (let y = 0; y < result.rows; y++) {
    const chars = [];
    const colors = [];
    let plain = "";
    for (let x = 0; x < result.cols; x++) {
      const i = y * result.cols + x;
      const ch = String.fromCharCode(0x2800 + result.bits[i]);
      chars.push(ch);
      plain += ch;
      colors.push(image.toHex(result.colors[i * 3], result.colors[i * 3 + 1], result.colors[i * 3 + 2]));
    }
    lines.push({ chars, colors, plain });
  }
  return lines;
}

function base64Bytes(bytes) {
  return Buffer.from(bytes).toString("base64");
}

function buildPayload(lines, meta) {
  return {
    cols: meta.cols,
    rows: meta.rows,
    fps: meta.fps || 24,
    anim: meta.anim || "scramble",
    charset: meta.charset || "",
    mono: meta.mono !== false,
    lines: lines.map((line) => ({
      p: line.plain,
      c: meta.mono === false ? line.colors : undefined,
    })),
  };
}

function terminalPlayerScript(payload, opts = {}) {
  const data = JSON.stringify(payload);
  const title = opts.title || "glyphter";
  return `#!/usr/bin/env node
"use strict";

const DATA = ${data};
const ESC = "\\x1b[";
const CLEAR = ESC + "H";
const RESET = ESC + "0m";
const HIDE = ESC + "?25l";
const SHOW = ESC + "?25h";
const FRAMES = Number(process.argv[2]) || 0;
const FPS = Number(process.env.GLYPHTER_FPS) || DATA.fps;
const SPEED = Math.max(1, Math.round(1000 / FPS));

const noise = (function () {
  const pool = ["#", "%", "@", "*", "+", "=", "-", ":", ".", "/", "\\\\", "|", "0", "1"];
  return pool;
})();

function rand(n) {
  return Math.floor(Math.random() * n);
}

function scrambleCell(finalChar, idx, total, frame) {
  const reveal = Math.floor((frame / 24) * total);
  if (idx < reveal) return finalChar;
  return noise[rand(noise.length)];
}

function buildFrame(frame) {
  const out = [];
  const total = DATA.cols * DATA.rows;
  let i = 0;
  for (let y = 0; y < DATA.rows; y++) {
    const line = DATA.lines[y];
    let row = "";
    for (let x = 0; x < DATA.cols; x++, i++) {
      const ch = line.p[x] || " ";
      if (frame < 0) {
        row += ch;
        continue;
      }
      if (DATA.anim === "typewriter") {
        const reveal = Math.floor((frame / 20) * total);
        row += i < reveal ? ch : " ";
      } else if (DATA.anim === "rain") {
        const colDelay = x * 2;
        const reveal = frame * 6 - colDelay;
        row += reveal > y * 3 ? ch : " ";
      } else if (DATA.anim === "wave") {
        const offset = Math.sin((x / DATA.cols) * Math.PI * 2 + frame / 4) * 0.5 + 0.5;
        row += offset > 0.5 ? ch : (ch === " " ? " " : noise[rand(noise.length)]);
      } else {
        row += scrambleCell(ch, i, total, frame);
      }
    }
    out.push(row);
  }
  return out.join("\\n");
}

function colorFrame(frame) {
  if (DATA.mono) return buildFrame(frame);
  const out = [];
  const total = DATA.cols * DATA.rows;
  let i = 0;
  for (let y = 0; y < DATA.rows; y++) {
    const line = DATA.lines[y];
    let row = "";
    for (let x = 0; x < DATA.cols; x++, i++) {
      const ch = line.p[x] || " ";
      const hex = (line.c && line.c[x]) || "#ffffff";
      let shown = ch;
      if (frame >= 0 && DATA.anim === "scramble") {
        const reveal = Math.floor((frame / 24) * total);
        if (i >= reveal) shown = noise[rand(noise.length)];
      }
      row += "\\x1b[38;2;" + parseInt(hex.slice(1, 3), 16) + ";" + parseInt(hex.slice(3, 5), 16) + ";" + parseInt(hex.slice(5, 7), 16) + "m" + shown;
    }
    out.push(row + RESET);
  }
  return out.join("\\n");
}

function show(frame) {
  process.stdout.write(CLEAR + (DATA.mono ? buildFrame(frame) : colorFrame(frame)));
}

process.stdout.write(HIDE);
process.on("SIGINT", () => {
  process.stdout.write(SHOW + RESET + "\\n");
  process.exit(0);
});
process.on("exit", () => process.stdout.write(SHOW + RESET));

let frame = 0;
const maxFrame = 72;
const timer = setInterval(() => {
  if (FRAMES && frame >= FRAMES) {
    clearInterval(timer);
    show(-1);
    process.stdout.write("\\n");
    process.exit(0);
  }
  show(frame < maxFrame ? frame : -1);
  if (frame >= maxFrame + 2) {
    clearInterval(timer);
    if (!FRAMES) process.exit(0);
  }
  frame++;
}, SPEED);

process.stdout.write(CLEAR);
`;
}

function writeTerminalPlayer(file, lines, meta) {
  const payload = buildPayload(lines, meta);
  return writeText(file, terminalPlayerScript(payload, meta));
}

function htmlDocument(lines, meta) {
  const payload = buildPayload(lines, meta);
  const data = JSON.stringify(payload);
  const bg = meta.bg || "#000000";
  const mono = meta.mono !== false;

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>glyphter · ${meta.title || "ascii"}</title>
<style>
  :root { color-scheme: dark; }
  html, body { margin: 0; height: 100%; background: ${bg}; }
  body { display: flex; align-items: center; justify-content: center; overflow: hidden; }
  pre {
    margin: 0; padding: 24px;
    font-family: "DejaVu Sans Mono", "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
    font-size: ${meta.fontSize || 10}px;
    line-height: ${meta.lineHeight || 1}em;
    letter-spacing: 0;
    color: ${meta.fg || "#ffffff"};
    white-space: pre;
    transform-origin: center center;
    text-shadow: 0 0 ${meta.glow || 0}px currentColor;
  }
  .cell { display: inline-block; width: 1ch; }
</style>
</head>
<body>
<pre id="art"></pre>
<script>
const DATA = ${data};
const pre = document.getElementById("art");
const mono = ${mono ? "true" : "false"};
const total = DATA.cols * DATA.rows;
const rows = [];
for (let y = 0; y < DATA.rows; y++) {
  const div = document.createElement("div");
  const line = DATA.lines[y];
  for (let x = 0; x < DATA.cols; x++) {
    const span = document.createElement("span");
    span.textContent = line.p[x] || " ";
    if (!mono && line.c) span.style.color = line.c[x] || "#fff";
    div.appendChild(span);
  }
  pre.appendChild(div);
  rows.push(div);
}
const pool = ["#","%","@","*","+","=","-",":",".","/","|","0","1"];
const rand = (n) => Math.floor(Math.random() * n);
let frame = 0;
const maxFrame = 72;
function tick() {
  const reveal = Math.floor((frame / 24) * total);
  let i = 0;
  for (let y = 0; y < DATA.rows; y++) {
    const spans = rows[y].children;
    for (let x = 0; x < DATA.cols; x++, i++) {
      const finalChar = DATA.lines[y].p[x] || " ";
      let shown = finalChar;
      if (frame < maxFrame) {
        if (DATA.anim === "typewriter") shown = i < reveal ? finalChar : " ";
        else if (DATA.anim === "rain") shown = frame * 6 - x * 2 > y * 3 ? finalChar : " ";
        else if (DATA.anim === "wave") shown = (Math.sin((x / DATA.cols) * Math.PI * 2 + frame / 4) * 0.5 + 0.5) > 0.5 ? finalChar : (finalChar === " " ? " " : pool[rand(pool.length)]);
        else shown = i < reveal ? finalChar : pool[rand(pool.length)];
      }
      if (spans[x].textContent !== shown) spans[x].textContent = shown;
    }
  }
  frame++;
  if (frame < maxFrame + 2) requestAnimationFrame(tick);
}
tick();
function fit() {
  const scale = Math.min(window.innerWidth / pre.scrollWidth, window.innerHeight / pre.scrollHeight);
  pre.style.transform = "scale(" + Math.min(1, scale) + ")";
}
window.addEventListener("resize", fit);
setTimeout(fit, 30);
</script>
</body>
</html>`;
}

function writeHtml(file, lines, meta) {
  return writeText(file, htmlDocument(lines, meta));
}

function writeAnsi(file, text) {
  return writeText(file, text);
}

function writeJson(file, data) {
  return writeText(file, JSON.stringify(data, null, 2));
}

function ffmpegAvailable() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch (error) {
    return false;
  }
}

function writeVideo(file, frames, opts = {}) {
  const ext = path.extname(file).toLowerCase();
  ensureDir(file);

  if (ext === ".gif") {
    return image.saveGIF(file, frames, opts);
  }

  if (!ffmpegAvailable()) {
    throw new Error(
      `Ekspor ${ext.slice(1).toUpperCase()} membutuhkan ffmpeg. Gunakan .gif (murni JS, tanpa ffmpeg) atau .png/.svg/.html/.js/.sh.`,
    );
  }

  const fps = opts.fps || 20;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "glyphter-"));
  try {
    frames.forEach((frame, index) => {
      image.savePNG(path.join(dir, `frame_${String(index).padStart(4, "0")}.png`), frame);
    });

    const args = ["-y", "-framerate", String(fps), "-i", path.join(dir, "frame_%04d.png")];
    if (ext === ".webm") {
      args.push("-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "28", "-b:v", "0");
    } else {
      args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18");
    }
    args.push(file);
    execFileSync("ffmpeg", args, { stdio: "ignore" });
    return file;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = {
  writeText,
  writeAnsi,
  writeHtml,
  writeJson,
  writeTerminalPlayer,
  writeVideo,
  asciiClip,
  ditherClip,
  brailleClip,
  terminalPlayerScript,
  htmlDocument,
  ffmpegAvailable,
  HIDE_CURSOR,
  SHOW_CURSOR,
  ANSI_RESET,
};