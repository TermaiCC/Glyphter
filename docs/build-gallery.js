#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const glyphter = require("..");
const glyphs = require("../lib/glyphs");
const image = require("../lib/image");

const root = path.join(__dirname, "..");
const inputDir = path.join(root, "examples", "input");
const outDir = path.join(__dirname, "previews");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "glyphter-gallery-"));

const STILL_01 = path.join(inputDir, "sample-01.jpg");
const STILL_02 = path.join(inputDir, "sample-02.jpg");
const STILL_03 = path.join(inputDir, "sample-03.jpg");
const VIDEO_01 = path.join(inputDir, "sample-01.mp4");
const VIDEO_02 = path.join(inputDir, "sample-02.mp4");

fs.mkdirSync(outDir, { recursive: true });

function sh(command, args) {
  return execFileSync(command, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1024 * 1024 * 64 });
}

function tile(files, output, opts = {}) {
  const args = [
    "-background", opts.background || "#0b0b0f",
    "-fill", "#e8e8ee",
    "-pointsize", String(opts.pointsize || 22),
    "-font", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ...files,
    "-tile", opts.tile || "3x2",
    "-geometry", opts.geometry || "+10+10",
    "-label", "%f",
    output,
  ];
  if (opts.labels) {
    args.splice(args.length - 3, 3, "-label", "%f");
  }
  sh("montage", args);
  return output;
}

function montageLabelled(items, output, opts = {}) {
  const args = ["-background", opts.background || "#0b0b0f"];
  for (const item of items) {
    args.push("-fill", "#e8e8ee", "-font", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "-pointsize", String(opts.labelSize || 26));
    args.push("-label", item.label, item.file);
  }
  args.push("-tile", opts.tile || "3x2", "-geometry", opts.geometry || "+12+12");
  args.push(output);
  sh("montage", args);
  return output;
}

function renderToPng(result, file, opts) {
  const img = glyphter.toImage(result, opts);
  image.savePNG(file, img);
  scale(file, opts.width || 560);
  return file;
}

function scale(file, width) {
  if (file.toLowerCase().endsWith(".gif")) return file;
  sh("convert", [file, "-resize", `${width}x`, "-depth", "8", "-strip", `PNG8:${file}`]);
  return file;
}

function made(file) {
  const bytes = fs.statSync(file).size;
  const size = bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
  console.log(`  ${path.relative(root, file).padEnd(46)} ${size}`);
  return file;
}

function buildCharsets() {
  const names = ["standard", "blocks", "detailed", "shades", "minimal", "binary"];
  const items = names.map((name) => {
    const result = glyphter.convert(STILL_03, { cols: 56, charset: name, weight: 0.35, colorMode: "original" });
    const file = path.join(tmpDir, `charset-${name}.png`);
    renderToPng(result, file, { cellWidth: 9, cellHeight: 18, colorMode: "mono", fg: "#dfe6f2", width: 420 });
    return { label: name, file };
  });
  return made(montageLabelled(items, path.join(outDir, "01-charsets.png"), { tile: "3x2", geometry: "+14+18" }));
}

function buildAsciiVsBraille() {
  const asciiResult = glyphter.convert(STILL_03, { cols: 64, charset: "standard", weight: 0.3, colorMode: "original" });
  const brailleResult = glyphter.convert(STILL_03, { mode: "braille", cols: 64, colorMode: "original" });
  const a = renderToPng(asciiResult, path.join(tmpDir, "cmp-ascii.png"), { cellWidth: 8, cellHeight: 16, colorMode: "original", width: 640 });
  const b = renderToPng(brailleResult, path.join(tmpDir, "cmp-braille.png"), { cellWidth: 8, cellHeight: 16, colorMode: "original", width: 640 });
  return made(montageLabelled(
    [{ label: "ascii 64 cols", file: a }, { label: "braille 64 cols", file: b }],
    path.join(outDir, "02-ascii-vs-braille.png"),
    { tile: "2x1", geometry: "+14+18" },
  ));
}

function buildDitherMethods() {
  const methods = ["bayer2", "bayer8", "bluenoise", "halftone", "crosshatch", "fs", "atkinson", "cmyk", "engraving"];
  const items = methods.map((method) => {
    const result = glyphter.convert(STILL_02, {
      mode: "dither",
      cols: 90,
      method,
      levels: 4,
      colorMode: method === "cmyk" ? "rgb" : "palette",
      palette: method === "cmyk" ? undefined : "grayscale",
    });
    const png = path.join(tmpDir, `dither-${method}.png`);
    const isCmyk = method === "cmyk";
    image.savePNG(png, glyphter.toImage(result, { pixel: isCmyk ? 3 : 6 }));
    scale(png, 380);
    return { label: method, file: png };
  });
  return made(montageLabelled(items, path.join(outDir, "03-dither-methods.png"), { tile: "3x3", geometry: "+12+18" }));
}

function buildPalettes() {
  const names = ["grayscale", "gameboy", "c64", "pico8", "amber", "blueprint"];
  const items = names.map((name) => {
    const result = glyphter.convert(STILL_03, { cols: 70, charset: "blocks", weight: 0.4, colorMode: "palette", palette: name });
    const png = path.join(tmpDir, `palette-${name}.png`);
    renderToPng(result, png, { cellWidth: 9, cellHeight: 18, colorMode: "palette", palette: name, width: 420 });
    return { label: name, file: png };
  });
  return made(montageLabelled(items, path.join(outDir, "04-palettes.png"), { tile: "3x2", geometry: "+12+18" }));
}

function buildMoods() {
  const moods = ["default", "retro", "terminal", "print", "neon", "blueprint"];
  const items = moods.map((mood) => {
    const result = glyphter.convert(STILL_03, { cols: 70, mood });
    const png = path.join(tmpDir, `mood-${mood}.png`);
    renderToPng(result, png, { cellWidth: 9, cellHeight: 18, mood, width: 420, bg: mood === "print" ? "#ffffff" : "#000000" });
    return { label: mood, file: png };
  });
  return made(montageLabelled(items, path.join(outDir, "05-moods.png"), { tile: "3x2", geometry: "+12+18" }));
}

function buildEffects() {
  const base = { cols: 70, charset: "blocks", weight: 0.4, colorMode: "original" };
  const EFFECT_SOURCE = STILL_03;
  const items = [
    { label: "plain", opts: {} },
    { label: "bloom", opts: { effects: { bloom: { enabled: true, threshold: 0.25, intensity: 1.2, radius: 8 } } } },
    { label: "grain", opts: { effects: { grain: { enabled: true, intensity: 45, size: 1 } } } },
    { label: "scanlines", opts: { effects: { scanlines: { enabled: true, opacity: 0.22, spacing: 3 } } } },
    { label: "vignette", opts: { effects: { vignette: { enabled: true, intensity: 0.7, radius: 0.35 } } } },
    { label: "chromatic", opts: { effects: { chromatic: { enabled: true, offset: 3 } } } },
  ].map((entry) => {
    const result = glyphter.convert(EFFECT_SOURCE, Object.assign({}, base, entry.opts));
    const png = path.join(tmpDir, `fx-${entry.label}.png`);
    renderToPng(result, png, Object.assign({ cellWidth: 9, cellHeight: 18, colorMode: "original", width: 420 }, entry.opts));
    return { label: entry.label, file: png };
  });
  const fx = montageLabelled(items, path.join(outDir, "06-effects.png"), { tile: "3x2", geometry: "+12+18", labelSize: 22 });
  scale(fx, 1200);
  return made(fx);
}

function buildColorModes() {
  const modes = [
    { label: "mono", opts: { colorMode: "mono", fg: "#7cff9b" } },
    { label: "palette c64", opts: { colorMode: "palette", palette: "c64" } },
    { label: "original", opts: { colorMode: "original" } },
  ];
  const items = modes.map((entry) => {
    const result = glyphter.convert(STILL_03, Object.assign({ cols: 74, charset: "blocks", weight: 0.4 }, entry.opts));
    const png = path.join(tmpDir, `color-${entry.label.replace(/\\s+/g, "-")}.png`);
    renderToPng(result, png, Object.assign({ cellWidth: 9, cellHeight: 18, width: 400 }, entry.opts));
    return { label: entry.label, file: png };
  });
  const cm = montageLabelled(items, path.join(outDir, "07-color-modes.png"), { tile: "3x1", geometry: "+12+18", labelSize: 22 });
  scale(cm, 1200);
  return made(cm);
}

function buildAnimationGif() {
  const grid = glyphter.convert(STILL_01, { cols: 84, charset: "standard", weight: 0.3, colorMode: "original" });
  const file = path.join(outDir, "08-image-animation.gif");
  glyphter.save(grid, file, { cellWidth: 8, cellHeight: 16, colorMode: "original", reveal: "dissolve", fps: 14, frames: 26 });
  return made(file);
}

function buildVideoGif(id, video, opts, output) {
  const file = path.join(outDir, output);
  execFileSync(process.execPath, [
    path.join(root, "cli.js"),
    video,
    "--frames", String(opts.frames),
    "--sample-fps", String(opts.fps),
    "-c", String(opts.cols),
    "--color", opts.color,
    ...(opts.palette ? ["-p", opts.palette] : []),
    "--cell-width", String(opts.cellWidth),
    "--cell-height", String(opts.cellHeight),
    "-o", file,
  ], { stdio: "ignore" });
  return made(file);
}

function buildTerminalShot() {
  const playerFile = path.join(root, "examples", "output", "sample-01-player.js");
  const source = fs.readFileSync(playerFile, "utf8");
  const meta = JSON.parse(source.slice(source.indexOf("const META = ") + 13, source.indexOf(";\nconst CELL")));
  const cells = meta.cols * meta.rows;
  const frameIndex = Math.floor(meta.count / 2);

  const grid = require("zlib").gunzipSync(Buffer.from(meta.data, "base64")).toString("utf8");
  const frameGrid = grid.slice(frameIndex * cells, (frameIndex + 1) * cells);
  const rgb = meta.colors
    ? require("zlib").gunzipSync(Buffer.from(meta.colors, "base64")).subarray(frameIndex * cells * 3, (frameIndex + 1) * cells * 3)
    : null;

  const cellWidth = 8;
  const cellHeight = 16;
  const width = meta.cols * cellWidth;
  const height = meta.rows * cellHeight;
  const shot = image.create(width, height, [8, 9, 13, 255]);
  const cache = new Map();

  for (let y = 0; y < meta.rows; y++) {
    for (let x = 0; x < meta.cols; x++) {
      const i = y * meta.cols + x;
      const ch = frameGrid[i];
      if (!ch || ch === " ") continue;

      let glyph = cache.get(ch);
      if (!glyph) {
        glyph = glyphs.glyphFor(null, ch, cellWidth, cellHeight);
        cache.set(ch, glyph);
      }

      const color = rgb ? [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]] : [235, 240, 250];
      for (let gy = 0; gy < cellHeight; gy++) {
        for (let gx = 0; gx < cellWidth; gx++) {
          const alpha = glyph.mask[gy * cellWidth + gx];
          if (alpha <= 0.002) continue;
          const o = ((y * cellHeight + gy) * width + x * cellWidth + gx) * 4;
          shot.data[o] += (color[0] - shot.data[o]) * alpha;
          shot.data[o + 1] += (color[1] - shot.data[o + 1]) * alpha;
          shot.data[o + 2] += (color[2] - shot.data[o + 2]) * alpha;
        }
      }
    }
  }

  const file = path.join(outDir, "09-terminal-player.png");
  image.savePNG(file, shot);
  sh("convert", [file, "-bordercolor", "#23252e", "-border", "12", "-background", "#0b0b0f", "-flatten", file]);
  return made(file);
}

function buildOutputFormats() {
  const grid = glyphter.convert(STILL_03, { cols: 76, charset: "blocks", weight: 0.4, colorMode: "original" });
  const pngFile = path.join(tmpDir, "format-png.png");
  image.savePNG(pngFile, glyphter.toImage(grid, { cellWidth: 9, cellHeight: 18 }));
  scale(pngFile, 420);

  const svgFile = path.join(tmpDir, "format-svg.svg");
  fs.writeFileSync(svgFile, glyphter.toSVG(grid, { cellWidth: 12, cellHeight: 24, colorMode: "original" }));
  const svgPng = path.join(tmpDir, "format-svg.png");
  sh("convert", ["-background", "#0b0b0f", svgFile, "-resize", "420x", svgPng]);

  const ascii = glyphter.convert(STILL_03, { cols: 46, charset: "shades", weight: 0.4, colorMode: "original" });
  const txtPng = path.join(tmpDir, "format-txt.png");
  image.savePNG(txtPng, glyphter.toImage(ascii, { cellWidth: 12, cellHeight: 24, colorMode: "mono", fg: "#c9d4e6" }));
  scale(txtPng, 420);

  const file10 = montageLabelled(
    [
      { label: "png", file: pngFile },
      { label: "svg", file: svgPng },
      { label: "txt (mono)", file: txtPng },
    ],
    path.join(outDir, "10-output-formats.png"),
    { tile: "3x1", geometry: "+12+18" },
  );
  scale(file10, 1200);
  return made(file10);
}

console.log("Membangun galeri preview...");
buildCharsets();
buildAsciiVsBraille();
buildDitherMethods();
buildPalettes();
buildMoods();
buildEffects();
buildColorModes();
buildAnimationGif();
buildVideoGif("sample-01", VIDEO_01, { cols: 84, frames: 48, fps: 8, color: "original", cellWidth: 5, cellHeight: 10 }, "11-video-sample-01.gif");
buildVideoGif("sample-02", VIDEO_02, { cols: 60, frames: 48, fps: 8, color: "palette", palette: "gameboy", cellWidth: 6, cellHeight: 12 }, "12-video-sample-02.gif");
buildTerminalShot();
buildOutputFormats();

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("✔ Galeri selesai");
