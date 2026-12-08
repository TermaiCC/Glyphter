import assert from "node:assert";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esm = await import(pathToFileURL(require.resolve("../esm/index.mjs")).href);

const required = [
  "convert", "convertVideo", "saveVideo", "video", "toText", "toAnsi",
  "toImage", "toSVG", "save", "animationFrames", "info", "presets", "image",
  "glyphs", "ascii", "dither", "braille", "effects", "render", "exporter",
];

for (const name of required) {
  assert.ok(esm[name] !== undefined, `named export hilang: ${name}`);
  assert.ok(esm.default[name] !== undefined, `default export tidak memuat: ${name}`);
}

assert.ok(Array.isArray(esm.MODES) && esm.MODES.length === 3);
assert.ok(Object.keys(esm.presets.charsets).length >= 10);
assert.strictEqual(typeof esm.convert, "function");
console.log("ESM entry point OK");
