"use strict";

const charsets = {
  standard: " .:-=+*#%@",
  blocks: " ░▒▓█",
  binary: " 01",
  detailed:
    " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  minimal: " .:#",
  alphabetic: " .icotCOXWM",
  numeric: " 1234567890",
  math: " .-+×÷=≠<>≤≥∞∑∏√∫",
  symbols: " ·•○◎●◐◑◒◓◔◕◖◗",
  shades: " ░▒▓█▀▄▌▐",
  dots: " .·•●",
  lines: " -_=≡",
  custom: " .:+*#@",
};

const uniform = {
  chat: " ░▒▓█",
  "chat-blocks": " ▁▂▃▄▅▆▇█",
  "chat-quad": " ▖▌▛█",
  "chat-shade": " ░▒▓█",
};

Object.assign(charsets, uniform);

const palettes = {
  mono: ["#000000", "#ffffff"],
  grayscale: ["#000000", "#555555", "#aaaaaa", "#ffffff"],
  gameboy: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"],
  amber: ["#1a0f00", "#5c3300", "#b36b00", "#ffb000"],
  green: ["#001100", "#004400", "#00aa00", "#00ff66"],
  ice: ["#000814", "#003566", "#3aa0ff", "#cfefff"],
  sepia: ["#1b120b", "#5b4636", "#a1866f", "#f0e6d2"],
  c64: [
    "#000000",
    "#352879",
    "#6c5eb5",
    "#8b9862",
    "#574200",
    "#b86962",
    "#ffffff",
  ],
  pico8: [
    "#000000",
    "#1d2b53",
    "#7e2553",
    "#008751",
    "#ab5236",
    "#5f574f",
    "#c2c3c7",
    "#fff1e8",
    "#ff004d",
    "#ffa300",
    "#ffec27",
    "#00e436",
    "#29adff",
    "#83769c",
    "#ff77a8",
    "#ffccaa",
  ],
  cga: ["#000000", "#0000aa", "#00aa00", "#00aaaa", "#aa0000", "#aa00aa", "#aa5500", "#aaaaaa", "#555555", "#5555ff", "#55ff55", "#55ffff", "#ff5555", "#ff55ff", "#ffff55", "#ffffff"],
  thermal: ["#000000", "#2b0a3d", "#7a1a5c", "#d13d5c", "#ff8a3d", "#ffe066"],
  blueprint: ["#031a2e", "#0b3d66", "#1f75b5", "#66c2ff", "#e6f6ff"],
};

const ditherMethods = [
  "bayer2",
  "bayer4",
  "bayer8",
  "bayer16",
  "bluenoise",
  "halftone",
  "crosshatch",
  "engraving",
  "stipple",
  "threshold",
  "fs",
  "atkinson",
  "cmyk",
];

const bayer2 = [0, 2, 3, 1];

const bayer4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
];

const bayer8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

function expandBayer(matrix, size) {
  const out = new Float32Array(size * size);
  const divisor = size * size;
  for (let i = 0; i < out.length; i++) out[i] = matrix[i] / divisor;
  return out;
}

const matrices = {
  bayer2: { data: expandBayer(bayer2, 2), size: 2 },
  bayer4: { data: expandBayer(bayer4, 4), size: 4 },
  bayer8: { data: expandBayer(bayer8, 8), size: 8 },
};

function buildBayer16() {
  const base = bayer8;
  const out = new Float32Array(256);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const block = (y >= 8 ? 2 : 0) + (x >= 8 ? 1 : 0);
      const by = y % 8;
      const bx = x % 8;
      out[y * 16 + x] = (base[by * 8 + bx] * 4 + block + 0.5) / 256;
    }
  }
  return { data: out, size: 16 };
}

matrices.bayer16 = buildBayer16();

module.exports = {
  charsets,
  palettes,
  ditherMethods,
  matrices,
};