#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const glyphter = require("./index");

const input = process.argv[2];
if (!input) {
  console.error("Pemakaian: node demo.js <gambar> [folder-keluaran]");
  process.exit(1);
}

const outDir = process.argv[3] || path.join(__dirname, "demo-out");
fs.mkdirSync(outDir, { recursive: true });
const base = path.join(outDir, path.basename(input, path.extname(input)));

const variants = [
  { name: "01-ascii-standard", opts: { cols: 130, charset: "standard", weight: 0.3 } },
  { name: "02-ascii-blocks", opts: { cols: 150, charset: "blocks", weight: 0.4 } },
  { name: "03-ascii-terminal", opts: { cols: 120, mood: "terminal" } },
  { name: "04-ascii-neon", opts: { cols: 130, mood: "neon" } },
  { name: "05-dither-halftone", opts: { mode: "dither", cols: 200, method: "halftone", colorMode: "palette", palette: "gameboy", levels: 4 } },
  { name: "06-dither-fs", opts: { mode: "dither", cols: 220, method: "fs", colorMode: "palette", palette: "grayscale", levels: 4 } },
  { name: "07-braille", opts: { mode: "braille", cols: 110, colorMode: "original" } },
  { name: "08-retro-crt", opts: { cols: 120, mood: "retro", effects: { scanlines: { enabled: true, opacity: 0.15, spacing: 3 } } } },
];

for (const variant of variants) {
  const result = glyphter.convert(input, variant.opts);
  const file = glyphter.save(result, `${base}-${variant.name}.png`, Object.assign({ cellWidth: 8, cellHeight: 16 }, variant.opts));
  console.log(`${file} (${result.cols}x${result.rows})`);
}

const animated = glyphter.convert(input, { cols: 110, mood: "terminal" });
const player = glyphter.save(animated, `${base}-09-player.js`, { anim: "scramble" });
const html = glyphter.save(animated, `${base}-10-animation.html`, { anim: "rain" });
const text = glyphter.save(animated, `${base}-11-art.txt`);
console.log(`${player}\n${html}\n${text}`);