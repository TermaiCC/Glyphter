#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");
const { execFileSync } = require("child_process");
const puppeteer = require("/root/node_modules/puppeteer");

const root = path.join(__dirname, "..");
const outDir = path.join(__dirname, "previews");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glyphter-term-"));

fs.mkdirSync(outDir, { recursive: true });

function readPlayer(file) {
  const source = fs.readFileSync(file, "utf8");
  const start = source.indexOf("const META = ") + 13;
  const end = source.indexOf(";\nconst CELL");
  const meta = JSON.parse(source.slice(start, end));
  const cells = meta.cols * meta.rows;
  const grid = zlib.gunzipSync(Buffer.from(meta.data, "base64")).toString("utf8");
  const colors = meta.colors ? zlib.gunzipSync(Buffer.from(meta.colors, "base64")) : null;

  const frames = [];
  for (let f = 0; f < meta.count; f++) {
    const chunk = grid.slice(f * cells, (f + 1) * cells);
    const lines = [];
    for (let y = 0; y < meta.rows; y++) {
      let line = "";
      for (let x = 0; x < meta.cols; x++) {
        const i = y * meta.cols + x;
        if (colors) {
          const o = f * cells * 3 + i * 3;
          line += `\x1b[38;2;${colors[o]};${colors[o + 1]};${colors[o + 2]}m${chunk[i] || " "}`;
        } else {
          line += chunk[i] || " ";
        }
      }
      lines.push(line + "\x1b[0m");
    }
    frames.push(lines.join("\n"));
  }

  return { meta, frames };
}

const ANSI_TO_HTML = (text) => {
  let html = "";
  let color = null;
  const pattern = /\x1b\[38;2;(\d+);(\d+);(\d+)m|\x1b\[0m/g;
  let last = 0;
  let match;
  const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  while ((match = pattern.exec(text)) !== null) {
    const chunk = esc(text.slice(last, match.index));
    if (chunk) html += color ? `<span style="color:${color}">${chunk}</span>` : chunk;
    color = match[1] ? `rgb(${match[1]},${match[2]},${match[3]})` : null;
    last = pattern.lastIndex;
  }
  const tail = esc(text.slice(last));
  if (tail) html += color ? `<span style="color:${color}">${tail}</span>` : tail;
  return html;
};

function buildHtml(player, title) {
  const rendered = player.frames.map((frame) => ANSI_TO_HTML(frame));
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>
  html, body { margin: 0; height: 100%; background: #0b0b0f; overflow: hidden; }
  body { display: grid; place-items: center; }
  .term {
    background: #0e1016; border: 1px solid #2a2d38; border-radius: 10px;
    box-shadow: 0 20px 60px rgba(0,0,0,.55); overflow: hidden;
  }
  .bar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #171a22; border-bottom: 1px solid #242835; }
  .dot { width: 11px; height: 11px; border-radius: 50%; }
  .r { background: #ff5f57; } .y { background: #febc2e; } .g { background: #28c840; }
  .title { margin-left: 8px; color: #8b90a0; font: 12px/1 system-ui, sans-serif; letter-spacing: .02em; }
  pre {
    margin: 0; padding: 16px 18px;
    font: 12px/1.12 "DejaVu Sans Mono", monospace;
    color: #cfe3ff; white-space: pre;
  }
</style></head>
<body>
  <div class="term">
    <div class="bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><span class="title">${title}</span></div>
    <pre id="s"></pre>
  </div>
<script>
const frames = ${JSON.stringify(rendered)};
const screen = document.getElementById("s");
let i = 0;
screen.innerHTML = frames[0];
window.__next = () => { screen.innerHTML = frames[i++ % frames.length]; return i; };
window.__count = frames.length;
</script>
</body></html>`;
}

async function record({ playerFile, name, title, fps = 12, holdMs = 1800 }) {
  const player = readPlayer(playerFile);
  const html = path.join(tmp, `${name}.html`);
  fs.writeFileSync(html, buildHtml(player, title));

  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb", "--hide-scrollbars"],
    headless: "new",
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 1 });
  await page.goto(`file://${html}`, { waitUntil: "load" });
  await new Promise((r) => setTimeout(r, 250));

  const frameDir = path.join(tmp, name);
  fs.mkdirSync(frameDir, { recursive: true });

  const shots = [];
  const total = Math.min(player.frames.length, 60);
  for (let i = 0; i < total; i++) {
    await page.evaluate(() => window.__next());
    const file = path.join(frameDir, `f${String(i).padStart(4, "0")}.png`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1400, height: 900 } });
    shots.push(file);
  }

  await browser.close();

  const outMp4 = path.join(outDir, `${name}.mp4`);
  const audioSrc = path.join(root, "examples", "input", "sample-01.mp4");
  const hasAudio = fs.existsSync(audioSrc);

  const args = [
    "-y", "-framerate", String(fps),
    "-i", path.join(frameDir, "f%04d.png"),
  ];
  if (hasAudio) {
    args.push("-ss", "0", "-t", String(total / fps + 1), "-i", audioSrc, "-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac", "-b:a", "128k", "-shortest");
  }
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", outMp4);
  execFileSync("ffmpeg", args, { stdio: "ignore" });

  const outGif = path.join(outDir, `${name}.gif`);
  execFileSync("ffmpeg", [
    "-y", "-framerate", String(fps), "-i", path.join(frameDir, "f%04d.png"),
    "-vf", "fps=10,scale=1000:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=bayer",
    "-loop", "0", outGif,
  ], { stdio: "ignore" });

  fs.rmSync(frameDir, { recursive: true, force: true });

  const kb = (f) => `${(fs.statSync(f).size / 1024).toFixed(0)} KB`;
  console.log(`  ${path.basename(outMp4).padEnd(34)} ${kb(outMp4)}`);
  console.log(`  ${path.basename(outGif).padEnd(34)} ${kb(outGif)}`);
}

(async () => {
  console.log("Merekam terminal:");
  await record({
    playerFile: path.join(root, "examples", "output", "sample-01-player.js"),
    name: "13-terminal-recording-sample-01",
    title: "node sample-01-player.js — glyphter",
    fps: 12,
  });
  await record({
    playerFile: path.join(root, "examples", "output", "sample-02-player.js"),
    name: "14-terminal-recording-sample-02",
    title: "node sample-02-player.js — glyphter",
    fps: 12,
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("✔ Selesai");
})().catch((error) => {
  console.error(`✖ ${error.message}`);
  process.exit(1);
});