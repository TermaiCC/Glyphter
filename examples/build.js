#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const glyphter = require("..");

const root = path.join(__dirname);
const inputDir = path.join(root, "input");
const outDir = path.join(root, "output");

const SAMPLES = [
  {
    id: "sample-01",
    title: "Retro CRT",
    videoPath: path.join(inputDir, "sample-01.mp4"),
    image: path.join(inputDir, "sample-01.jpg"),
    videoOpts: { cols: 84, frames: 48, sampleFps: 8, colorMode: "original", cellWidth: 5, cellHeight: 10 },
    still: { cols: 150, charset: "standard", weight: 0.3, mood: "neon", cellWidth: 8 },
  },
  {
    id: "sample-02",
    title: "Gameboy Dither",
    videoPath: path.join(inputDir, "sample-02.mp4"),
    image: path.join(inputDir, "sample-02.jpg"),
    videoOpts: { cols: 88, frames: 48, sampleFps: 8, colorMode: "palette", palette: "gameboy", cellWidth: 6, cellHeight: 12 },
    still: { cols: 120, mode: "dither", method: "halftone", colorMode: "palette", palette: "gameboy", levels: 4, cellWidth: 6 },
  },
];

function size(file) {
  const bytes = fs.statSync(file).size;
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

async function buildSample(sample) {
  fs.mkdirSync(outDir, { recursive: true });
  const made = [];
  const push = (file) => {
    made.push([path.relative(root, file), size(file)]);
    return file;
  };

  const grid = glyphter.convert(sample.image, sample.still);
  push(glyphter.save(grid, path.join(outDir, `${sample.id}-still.txt`), sample.still));
  push(glyphter.save(grid, path.join(outDir, `${sample.id}-still.png`), sample.still));
  push(glyphter.save(grid, path.join(outDir, `${sample.id}-still.svg`), sample.still));

  const data = await glyphter.convertVideo(sample.videoPath, Object.assign({}, sample.videoOpts, { audio: true }));

  const playerOpts = {
    cols: data.cols,
    rows: data.rows,
    fps: 12,
    anim: "scramble",
    colors: data.colorMode === "mono" ? null : data.colors,
    audio: data.audio,
    title: sample.title,
  };
  push(glyphter.saveVideo(data, path.join(outDir, `${sample.id}-player.sh`), playerOpts));
  push(glyphter.saveVideo(data, path.join(outDir, `${sample.id}-player.js`), playerOpts));
  push(glyphter.saveVideo(data, path.join(outDir, `${sample.id}-player.html`), playerOpts));

  push(await glyphter.video.toVideoFile(sample.videoPath, path.join(outDir, `${sample.id}.gif`), Object.assign({}, sample.videoOpts, { frames: 40 })));
  const silent = path.join(outDir, `${sample.id}-silent.mp4`);
  await glyphter.video.toVideoFile(sample.videoPath, silent, sample.videoOpts);

  const audio = await glyphter.video.attachAudio(sample.videoPath, { audioFormat: "m4a" });
  if (audio) {
    const track = path.join(outDir, `${sample.id}-audio.m4a`);
    fs.writeFileSync(track, Buffer.from(audio.base64, "base64"));
    await glyphter.video.muxAudio(silent, track, path.join(outDir, `${sample.id}-with-audio.mp4`));
    fs.unlinkSync(silent);
    fs.unlinkSync(track);
    push(path.join(outDir, `${sample.id}-with-audio.mp4`));
  }

  return made;
}

(async () => {
  for (const sample of SAMPLES) {
    process.stdout.write(`• ${sample.id} (${sample.title})\n`);
    const made = await buildSample(sample);
    for (const [file, bytes] of made) process.stdout.write(`  ${file.padEnd(44)} ${bytes}\n`);
  }
  process.stdout.write("✔ Selesai\n");
})().catch((error) => {
  console.error(`✖ ${error.message}`);
  process.exit(1);
});
