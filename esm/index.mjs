import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const glyphter = require("../index.js");

export default glyphter;

export const {
  convert,
  convertVideo,
  saveVideo,
  video,
  toText,
  toAnsi,
  toImage,
  toSVG,
  save,
  animationFrames,
  info,
  presets,
  parseColor,
  toHex,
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
} = glyphter;
