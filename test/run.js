"use strict";

const { execFile, execFileSync } = require("child_process");
const { promisify } = require("util");
const runFile = promisify(execFile);
const zlib = require("zlib");
const three = require("../lib/three");

const assert = require("assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const glyphter = require("..");
const presets = require("../presets");
const image = require("../lib/image");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "glyphter-test-"));
const input = path.join(tmp, "input.png");

function makeTestImage() {
  const width = 240;
  const height = 160;
  const img = image.create(width, height, [8, 10, 16, 255]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const inCircle = Math.hypot(x - width * 0.35, y - height * 0.5) < height * 0.3;
      const inSquare = x > width * 0.65 && x < width * 0.9 && y > height * 0.25 && y < height * 0.75;
      const v = inCircle ? 235 : inSquare ? 140 : 20;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
    }
  }
  image.savePNG(input, img);
  return img;
}

function tonalCorrelation(a, b) {
  const n = Math.min(a.length, b.length);
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
  }
  const cov = sxy / n - (sx / n) * (sy / n);
  const va = sxx / n - (sx / n) ** 2;
  const vb = syy / n - (sy / n) ** 2;
  return cov / Math.sqrt(va * vb);
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("charset preset tersedia", () => {
  for (const name of ["standard", "blocks", "binary", "detailed", "minimal", "math"]) {
    assert.ok(presets.charsets[name], `charset ${name} hilang`);
    assert.ok(presets.charsets[name].length >= 2);
  }
});

test("palet tervalidasi sebagai hex", () => {
  for (const [name, palette] of Object.entries(presets.palettes)) {
    for (const color of palette) {
      assert.match(color, /^#[0-9a-f]{6}$/i, `palet ${name} tidak valid: ${color}`);
      image.parseColor(color);
    }
  }
});

test("grid ascii konsisten dengan dimensi", () => {
  const grid = glyphter.convert(input, { cols: 80, weight: 0.3 });
  assert.strictEqual(grid.mode, "ascii");
  assert.strictEqual(grid.cols, 80);
  assert.ok(grid.rows > 0);
  assert.strictEqual(grid.indices.length, grid.cols * grid.rows);
  assert.strictEqual(grid.colors.length, grid.cols * grid.rows * 3);
  for (const index of grid.indices) {
    assert.ok(index >= 0 && index < grid.chars.length, "index karakter keluar batas");
  }
});

test("teks ascii punya jumlah baris benar", () => {
  const grid = glyphter.convert(input, { cols: 60 });
  const lines = glyphter.toText(grid).split("\n");
  assert.strictEqual(lines.length, grid.rows);
  assert.ok(lines[0].length > 0);
});

test("mode braille menghasilkan karakter braille", () => {
  const result = glyphter.convert(input, { mode: "braille", cols: 40 });
  const text = glyphter.toText(result);
  const chars = Array.from(text.replace(/\n/g, ""));
  assert.ok(chars.length > 0);
  for (const ch of chars) {
    const code = ch.codePointAt(0);
    assert.ok(code >= 0x2800 && code <= 0x28ff, `karakter bukan braille: ${code.toString(16)}`);
  }
});

test("mode braille punya bit valid", () => {
  const result = glyphter.convert(input, { mode: "braille", cols: 40 });
  assert.strictEqual(result.bits.length, result.cols * result.rows);
  for (const bits of result.bits) assert.ok(bits >= 0 && bits <= 255);
});

test("semua metode dither menghasilkan warna terisi", () => {
  for (const method of presets.ditherMethods) {
    const result = glyphter.convert(input, { mode: "dither", cols: 60, method, levels: 4 });
    assert.strictEqual(result.colors.length, result.cols * result.rows * 4, method);
    for (let i = 0; i < result.colors.length; i += 4) {
      assert.strictEqual(result.colors[i + 3], 255, `alpha transparan pada ${method}`);
    }
    const text = glyphter.toText(result);
    assert.strictEqual(text.split("\n").length, result.rows, method);
  }
});

test("dither mempertahankan struktur gambar", () => {
  const source = image.load(input);
  for (const method of ["bayer8", "halftone", "fs", "bluenoise"]) {
    const result = glyphter.convert(input, { mode: "dither", cols: 120, method, levels: 2 });
    const rendered = glyphter.toImage(result, { pixel: 2 });
    const gray = image.grayscale(image.resize(rendered, 24, 24));
    const reference = image.grayscale(image.resize(source, 24, 24));
    const corr = tonalCorrelation(gray, reference);
    assert.ok(corr > 0.75, `korelasi ${method} terlalu rendah: ${corr.toFixed(3)}`);
  }
});

test("ascii mempertahankan struktur gambar", () => {
  const source = image.load(input);
  const grid = glyphter.convert(input, { cols: 120, weight: 0.3 });
  const rendered = glyphter.toImage(grid, { cellWidth: 8, cellHeight: 16, colorMode: "mono", fg: "#ffffff", bg: "#000000" });
  const gray = image.grayscale(image.resize(rendered, 24, 24));
  const reference = image.grayscale(image.resize(source, 24, 24));
  const corr = tonalCorrelation(gray, reference);
  assert.ok(corr > 0.7, `korelasi ascii terlalu rendah: ${corr.toFixed(3)}`);
});

test("semua format tersimpan dan tidak kosong", () => {
  const grid = glyphter.convert(input, { cols: 60 });
  const outputs = [
    ["out.txt", 100],
    ["out.ansi", 100],
    ["out.svg", 1000],
    ["out.html", 2000],
    ["out.js", 1000],
    ["out.json", 100],
    ["out.png", 1000],
    ["out.jpg", 1000],
  ];
  for (const [name, minimum] of outputs) {
    const file = path.join(tmp, name);
    glyphter.save(grid, file);
    const size = fs.statSync(file).size;
    assert.ok(size > minimum, `${name} terlalu kecil: ${size}`);
  }
});

test("html berisi data grid dan script animasi", () => {
  const grid = glyphter.convert(input, { cols: 40 });
  const file = path.join(tmp, "anim.html");
  glyphter.save(grid, file, { anim: "rain" });
  const html = fs.readFileSync(file, "utf8");
  assert.ok(html.includes("requestAnimationFrame"));
  assert.ok(html.includes('"rain"'));
  assert.ok(html.trim().endsWith("</html>"));
});

test("player terminal js valid secara sintaks", () => {
  const grid = glyphter.convert(input, { cols: 30 });
  const file = path.join(tmp, "player.js");
  glyphter.save(grid, file, { anim: "scramble" });
  const source = fs.readFileSync(file, "utf8");
  new Function(source.replace(/^#!.*\n/, "").replace(/^"use strict";/, ""));
});

test("input invalid ditolak dengan pesan jelas", () => {
  const bad = path.join(tmp, "bad.txt");
  fs.writeFileSync(bad, "bukan gambar");
  assert.throws(() => glyphter.convert(bad), /bukan gambar|valid/i);
  assert.throws(() => glyphter.convert(path.join(tmp, "missing.png")), /tidak ditemukan|ENOENT/i);
});

test("opsi ekstrem tetap aman", () => {
  const tiny = glyphter.convert(input, { cols: 1 });
  assert.strictEqual(tiny.cols, 1);
  assert.ok(tiny.rows >= 1);

  const clamped = glyphter.convert(input, { cols: 20, weight: 9 });
  assert.ok(clamped.options.weight <= 1);

  const inverted = glyphter.convert(input, { cols: 20, invert: true });
  assert.strictEqual(inverted.options.invert, true);
});

test("mood mengubah opsi keluaran", () => {
  const print = glyphter.convert(input, { cols: 20, mood: "print" });
  assert.strictEqual(print.options.invert, true);
  const terminal = glyphter.convert(input, { cols: 20, mood: "terminal" });
  assert.strictEqual(terminal.options.invert, false);
});

test("efek post-process menjaga dimensi", () => {
  const grid = glyphter.convert(input, { cols: 40 });
  const base = glyphter.toImage(grid, { cellWidth: 8, cellHeight: 16 });
  const withEffects = glyphter.toImage(grid, {
    cellWidth: 8,
    cellHeight: 16,
    effects: {
      bloom: { enabled: true, intensity: 1, radius: 4, threshold: 0.2 },
      grain: { enabled: true, intensity: 10, size: 1 },
      scanlines: { enabled: true, opacity: 0.1, spacing: 3 },
      vignette: { enabled: true, intensity: 0.4, radius: 0.5 },
      chromatic: { enabled: true, offset: 1 },
    },
  });
  assert.strictEqual(withEffects.width, base.width);
  assert.strictEqual(withEffects.height, base.height);
  assert.strictEqual(withEffects.data.length, base.data.length);
  assert.notDeepStrictEqual(Array.from(withEffects.data.slice(0, 400)), Array.from(base.data.slice(0, 400)));
});

test("resize menjaga rasio & jumlah piksel", () => {
  const src = image.load(input);
  const out = image.resize(src, 48, 32);
  assert.strictEqual(out.width, 48);
  assert.strictEqual(out.height, 32);
  assert.strictEqual(out.data.length, 48 * 32 * 4);
});

test("font bawaan berada di dalam project", () => {
  const bundled = path.join(__dirname, "..", "assets", "fonts", "DejaVuSansMono.ttf");
  assert.ok(fs.existsSync(bundled), "font bundled hilang");
  assert.strictEqual(glyphter.glyphs.resolveFont(), require("path").resolve(bundled));
  assert.ok(fs.existsSync(path.join(__dirname, "..", "assets", "fonts", "LICENSE.txt")));
});

test("modul inti tidak menyentuh path sistem di luar project", () => {
  const files = ["index.js", "presets.js", "cli.js"];
  for (const entry of fs.readdirSync(path.join(__dirname, "..", "lib"))) files.push(path.join("lib", entry));
  for (const file of files) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    for (const forbidden of ["/usr/share/fonts", "/opt/", "/home/"]) {
      assert.ok(!source.includes(forbidden), `${file} masih merujuk ${forbidden}`);
    }
  }
});

test("player .js dan .sh berisi data frame yang bisa dipulihkan", () => {
  const frames = ["ab\ncd", "ef\ngh", "ij\nkl"];
  const player = require("../lib/player");
  const built = player.buildPayload(frames, { cols: 2, rows: 2, fps: 10 });
  assert.strictEqual(built.rigid, true);
  assert.strictEqual(built.count, 3);
  const restored = require("zlib").gunzipSync(Buffer.from(built.data, "base64")).toString("utf8");
  assert.strictEqual(restored, "abcd efgh ijkl".replace(/ /g, ""));

});

test("GIF ditulis tanpa ffmpeg", () => {
  const frames = [];
  for (let f = 0; f < 5; f++) {
    const img = image.create(40, 20, [0, 0, 0, 255]);
    for (let y = 5; y < 15; y++) for (let x = 2 + f * 6; x < 8 + f * 6; x++) {
      const o = (y * 40 + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 180;
    }
    frames.push(img);
  }
  const file = path.join(tmp, "anim.gif");
  image.saveGIF(file, frames, { fps: 10 });
  const data = fs.readFileSync(file);
  assert.ok(data.length > 100);
  assert.strictEqual(data.subarray(0, 6).toString("ascii"), "GIF89a");
});

test("input folder gambar menghasilkan frame berurutan", async () => {
  const dir = path.join(tmp, "seq");
  fs.mkdirSync(dir, { recursive: true });
  for (let f = 0; f < 4; f++) {
    const img = image.create(120, 60, [5, 5, 8, 255]);
    for (let y = 20; y < 40; y++) for (let x = 5 + f * 20; x < 20 + f * 20; x++) {
      const o = (y * 120 + x) * 4;
      img.data[o] = 250;
      img.data[o + 1] = 250;
      img.data[o + 2] = 250;
    }
    image.savePNG(path.join(dir, `frame_${String(f).padStart(3, "0")}.png`), img);
  }
  const data = await glyphter.video.framesFromImages(glyphter.video.listImageFiles(dir), { cols: 40 });
  assert.strictEqual(data.frames.length, 4);
  assert.strictEqual(data.cols, 40);
  for (const frame of data.frames) {
    assert.strictEqual(frame.length, data.cols * data.rows);
    assert.ok(!frame.includes("\n"), "frame harus rata tanpa newline");
  }
  assert.ok(data.frames[0] !== data.frames[3], "frame tidak berubah antar waktu");
});

test("pesan jelas ketika ffmpeg tidak tersedia", async () => {
  const original = process.env.PATH;
  process.env.PATH = path.join(tmp, "kosong");
  try {
    await assert.rejects(() => glyphter.video.toTextFrames("/tmp/tidak-ada.mp4"), /ffmpeg/i);
  } finally {
    process.env.PATH = original;
  }
});

test("frame video berwarna membawa data RGB", async () => {
  const dir = path.join(tmp, "seqcolor");
  fs.mkdirSync(dir, { recursive: true });
  for (let f = 0; f < 3; f++) {
    const img = image.create(80, 40, [0, 0, 0, 255]);
    for (let y = 10; y < 30; y++) {
      for (let x = 5 + f * 10; x < 25 + f * 10; x++) {
        const o = (y * 80 + x) * 4;
        img.data[o] = 200;
        img.data[o + 1] = 40 + f * 40;
        img.data[o + 2] = 90;
      }
    }
    image.savePNG(path.join(dir, `f${f}.png`), img);
  }
  const data = await glyphter.video.framesFromImages(glyphter.video.listImageFiles(dir), {
    cols: 30,
    colorMode: "original",
  });
  assert.strictEqual(data.colorMode, "original");
  assert.ok(Array.isArray(data.colors) && data.colors.length === 3);
  for (const frame of data.colors) {
    assert.strictEqual(frame.length, data.cols * data.rows * 3);
  }
  const nonZero = Array.from(data.colors[1]).filter((v) => v > 0).length;
  assert.ok(nonZero > 0, "warna tidak terisi");

  const player = require("../lib/player");
  const payload = player.buildPayload(data.frames, {
    cols: data.cols,
    rows: data.rows,
    fps: 8,
    colors: data.colors,
  });
  assert.ok(payload.colors, "payload warna kosong");
  assert.strictEqual(payload.color, true);

  const file = path.join(tmp, "colored.js");
  player.writeJsPlayer(file, payload);
  const source = fs.readFileSync(file, "utf8");
  assert.ok(source.includes("38;2;"), "player tidak memakai warna truecolor");
  new Function(source.replace(/^#!.*\n/, ""));
});

test("player bash mewarnai tiap sel dan berukuran tetap", () => {
  const player = require("../lib/player");
  const cols = 4;
  const rows = 2;
  const frames = ["abcd", "efgh"];
  const colors = [new Uint8Array(cols * rows * 3).fill(120), new Uint8Array(cols * rows * 3).fill(30)];
  const payload = player.buildPayload(frames, { cols, rows, fps: 8, colors });
  const file = path.join(tmp, "colored.sh");
  player.writeShPlayer(file, payload);
  const source = fs.readFileSync(file, "utf8");
  assert.ok(source.includes("FRAME="), "player bash tanpa ukuran frame");
  assert.ok(source.includes("#!/usr/bin/env bash"));

  const packed = source.match(/DATA='([^']+)'/)[1];
  const decoded = require("zlib").gunzipSync(Buffer.from(packed, "base64")).toString("utf8");
  assert.ok(decoded.includes("38;2;"), "player bash tidak mewarnai sel");

  const expectedFrame = cols * player.ANSI_CELL_BYTES + 1;
  assert.ok(source.includes(`FRAME=${expectedFrame * rows}`), "ukuran frame bash tidak konsisten");
  assert.strictEqual(decoded.length, expectedFrame * rows * frames.length);
});

test("audio ikut tertanam di payload player", () => {
  const player = require("../lib/player");
  const audio = { mime: "audio/mpeg", base64: Buffer.from("abcdefgh").toString("base64"), bytes: 8, ext: "mp3" };
  const payload = player.buildPayload(["ab", "cd"], { cols: 2, rows: 1, fps: 5, audio });
  assert.deepStrictEqual(payload.audio, audio);
  const file = path.join(tmp, "audio.js");
  player.writeJsPlayer(file, payload);
  const source = fs.readFileSync(file, "utf8");
  assert.ok(source.includes("ffplay"), "player js tidak menyiapkan pemutaran audio");
  assert.ok(source.includes("mpv"), "player js tidak memiliki fallback mpv");
  assert.ok(source.includes("GLYPHTER_AUDIO"), "tidak ada opsi menonaktifkan audio");
});

test("video dari URL, buffer, dan data URI", async () => {
  const clip = path.join(__dirname, "..", "examples", "input", "sample-02.mp4");
  const payload = fs.readFileSync(clip);

  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "video/mp4", "content-length": payload.length });
    res.end(payload);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}/clip.mp4`;

  try {
    const fromUrl = await glyphter.convertVideo(url, { cols: 28, frames: 8, sampleFps: 6 });
    assert.ok(fromUrl.frames.length > 0, "URL tidak menghasilkan frame");
    assert.ok(fromUrl.audio && fromUrl.audio.base64, "audio URL tidak dilampirkan");
    assert.ok(fromUrl.remote && fromUrl.remote.bytes > 0, "metadata remote tidak diisi");

    const fromBuffer = await glyphter.convertVideo(payload, { cols: 28, frames: 8, sampleFps: 6 });
    assert.ok(fromBuffer.frames.length > 0, "buffer tidak menghasilkan frame");
    assert.ok(fromBuffer.audio && fromBuffer.audio.base64, "audio buffer tidak dilampirkan");

    const fromData = await glyphter.convertVideo(
      `data:video/mp4;base64,${payload.toString("base64")}`,
      { cols: 20, frames: 4, sampleFps: 4 },
    );
    assert.ok(fromData.frames.length > 0, "data URI tidak menghasilkan frame");

    const sisa = fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith("glyphter-input-"));
    assert.strictEqual(sisa.length, 0, "berkas sementara tidak dibersihkan");
  } finally {
    server.close();
  }
});

test("video beraudio: audio ikut otomatis, bisa dimatikan", async () => {
  const dir = path.join(tmp, "seqa");
  fs.mkdirSync(dir, { recursive: true });
  const clips = [];
  for (let f = 0; f < 3; f++) {
    const img = image.create(80, 40, [0, 0, 0, 255]);
    for (let y = 8; y < 30; y++) for (let x = 4 + f * 12; x < 20 + f * 12; x++) {
      const o = (y * 80 + x) * 4;
      img.data[o] = 240;
      img.data[o + 1] = 180;
    }
    image.savePNG(path.join(dir, `f${f}.png`), img);
    clips.push(path.join(dir, `f${f}.png`));
  }

  const auto = await glyphter.convertVideo(clips, { cols: 30 });
  assert.strictEqual(auto.audio === undefined || auto.audio === null, true, "folder gambar tidak punya audio");

  const off = await glyphter.convertVideo(clips, { cols: 30, audio: false });
  assert.ok(!off.audio, "audio:false harus menonaktifkan audio");

  const player = require("../lib/player");
  const payload = player.buildPayload(auto.frames, { cols: auto.cols, rows: auto.rows, fps: 8 });
  assert.strictEqual(payload.audio, null);
  const file = path.join(tmp, "noaudio.js");
  player.writeJsPlayer(file, payload);
  assert.ok(!fs.readFileSync(file, "utf8").includes("\"audio\":{"));
});

test("video progress: onProgress callback dan flag progress", async () => {
  const dir = path.join(tmp, "prog");
  fs.mkdirSync(dir, { recursive: true });
  const clips = [];
  for (let f = 0; f < 4; f++) {
    const img = image.create(60, 30, [0, 0, 0, 255]);
    for (let y = 6; y < 24; y++) for (let x = 2 + f * 8; x < 16 + f * 8; x++) {
      const o = (y * 60 + x) * 4;
      img.data[o] = 200;
      img.data[o + 1] = 120;
    }
    image.savePNG(path.join(dir, `f${f}.png`), img);
    clips.push(path.join(dir, `f${f}.png`));
  }

  const events = [];
  const data = await glyphter.convertVideo(clips, {
    cols: 20,
    onProgress: (info) => events.push(info),
  });
  assert.ok(events.length >= 4, `onProgress harus dipanggil per frame, dapat ${events.length}`);
  const last = events[events.length - 1];
  assert.strictEqual(last.percent, 100, "persen terakhir harus 100");
  assert.strictEqual(last.current, last.total, "current harus sama dengan total");
  assert.ok(Number.isFinite(last.fps) && last.fps > 0, "fps harus angka positif");
  assert.strictEqual(data.frames.length, 4, "frame tetap terproses semua");
});

test("semua jenis input gambar diterima", async () => {
  const file = path.join(tmp, "input.png");
  const bytes = fs.readFileSync(file);

  const variants = {
    path: file,
    buffer: bytes,
    uint8: new Uint8Array(bytes),
    arraybuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    base64: bytes.toString("base64"),
    dataurl: `data:image/png;base64,${bytes.toString("base64")}`,
  };

  for (const [name, value] of Object.entries(variants)) {
    const grid = glyphter.convert(value, { cols: 24 });
    assert.strictEqual(grid.mode, "ascii", `${name} gagal`);
    assert.strictEqual(grid.cols, 24, `${name} kolom salah`);
  }

  const streamGrid = await glyphter.convertAsync(fs.createReadStream(file), { cols: 24 });
  assert.strictEqual(streamGrid.mode, "ascii");
});

test("glyphter dapat dipanggil langsung", () => {
  const file = path.join(tmp, "input.png");
  const viaCall = glyphter(file, { cols: 20 });
  const viaName = glyphter.convert(file, { cols: 20 });
  assert.strictEqual(viaCall.cols, viaName.cols);
  assert.strictEqual(viaCall.rows, viaName.rows);
  assert.strictEqual(typeof glyphter.async, "function");
  assert.ok(glyphter.info().modes.length === 3);
});

test("URL dan stream ditolak dengan pesan jelas pada jalur sinkron", () => {
  assert.throws(() => glyphter.convert("https://example.com/a.png"), /convertAsync|async/i);

  const fakeStream = new (require("stream").Readable)({ read() {} });
  assert.throws(() => glyphter.convert(fakeStream), /convertAsync|async/i);
});

test("input rusak ditolak", () => {
  assert.throws(() => glyphter.convert(Buffer.from("nope")), /bukan gambar|valid/i);
  assert.throws(() => glyphter.convert(path.join(tmp, "tidak-ada.png")), /tidak ditemukan|ENOENT/i);
  assert.throws(() => glyphter.convert(""), /kosong|tidak ditemukan/i);
});

test("toText bersih tanpa escape, toAnsi memakai escape", () => {
  const grid = glyphter.convert(path.join(tmp, "input.png"), { cols: 40, colorMode: "original" });
  const plain = glyphter.toText(grid);
  const ansi = glyphter.toAnsi(grid);

  assert.ok(!plain.includes("\x1b["), "toText tidak boleh memuat escape");
  assert.ok(!/\[38;2;/.test(plain), "toText memuat kode warna");
  assert.ok(ansi.includes("\x1b[38;2;"), "toAnsi harus memakai truecolor");
  assert.strictEqual(plain.split("\n").length, grid.rows);
});

test("mode mono memakai escape minimal", () => {
  const grid = glyphter.convert(path.join(tmp, "input.png"), { cols: 30, colorMode: "mono" });
  const ansi = glyphter.toAnsi(grid, { colorMode: "mono" });
  assert.ok(!/\[38;2;/.test(ansi), "mono tidak boleh mengirim warna per sel");
  assert.ok(!ansi.includes("\x1b["), "mono seharusnya tanpa escape sama sekali");
});

test("toChat membungkus teks dan menjaga lebar kolom", () => {
  const grid = glyphter.convert(path.join(tmp, "input.png"), { cols: 24, charset: "chat", weight: 0.45, colorMode: "mono" });
  const message = glyphter.toChat(grid);
  const lines = message.split("\n");

  assert.strictEqual(lines[0], "```");
  assert.strictEqual(lines[lines.length - 1], "```");

  const body = lines.slice(1, -1);
  assert.strictEqual(body.length, grid.rows);
  for (const line of body) {
    assert.strictEqual([...line].length, grid.cols, "baris tidak selebar kolom");
  }

  const plain = glyphter.toChat(grid, { fence: false });
  assert.ok(!plain.startsWith("```"), "fence:false harus tanpa pagar");
});

test("charset chat punya lebar glyph seragam", () => {
  const opentype = require("opentype.js");
  const fonts = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  ].filter((file) => fs.existsSync(file));
  assert.ok(fonts.length, "tidak ada font proporsional untuk diuji");

  for (const file of fonts) {
    const font = opentype.loadSync(file);
    for (const name of ["chat", "chat-soft", "chat-solid", "chat-empty"]) {
      const chars = [...presets.charsets[name]];
      const widths = new Set(chars.map((c) => Math.round(font.getAdvanceWidth(c, 1000))));
      assert.strictEqual(widths.size, 1, `${name} tidak seragam di ${require("path").basename(file)}`);
    }
  }
});

test("drift lebar baris nol pada output chat", () => {
  const opentype = require("opentype.js");
  const font = opentype.loadSync("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf");
  const source = path.join(tmp, "input.png");

  for (const charset of ["chat", "chat-soft", "chat-solid", "chat-empty"]) {
    const grid = glyphter.convert(source, { cols: 40, charset, weight: 0.45, colorMode: "mono", invert: true });
    const text = glyphter.toText(grid, { trimRight: false });
    const widths = text.split("\n").map((line) =>
      [...line].reduce((sum, ch) => sum + font.getAdvanceWidth(ch, 1000), 0),
    );
    const min = Math.min(...widths);
    const max = Math.max(...widths);
    assert.strictEqual(max, min, `${charset} drift ${(((max - min) / min) * 100).toFixed(1)}%`);
  }
});

test("save mendukung ekstensi .chat", () => {
  const grid = glyphter.convert(path.join(tmp, "input.png"), { cols: 20, charset: "chat", colorMode: "mono" });
  const file = path.join(tmp, "out.chat");
  glyphter.save(grid, file, { chat: true });
  const text = fs.readFileSync(file, "utf8");
  assert.ok(text.startsWith("```"));
  assert.ok(text.trimEnd().endsWith("```"));
});

tests.push({
  name: "3D: html gambar memuat scene dan runtime WebGL",
  fn: async () => {
    const grid = await glyphter.convert(input, { cols: 24, charset: "shades" });
    const file = path.join(tmp, "scene.3d.html");
    glyphter.save(grid, file, { three: true });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(html.includes("window.__ready"), "penanda siap tidak ada");
    assert.ok(html.includes("const CONFIG ="), "config runtime tidak ada");
    assert.ok(html.includes('"font"'), "typeface tidak tertanam");
    assert.ok(html.includes("THREE"), "runtime three.js tidak tertanam");
    assert.ok(html.includes("seek: function"), "kontrol seek tidak ada");
  },
});

tests.push({
  name: "3D: html video memuat frame biner dan audio",
  fn: async () => {
    const file = path.join(tmp, "clip.3d.html");
    const data = {
      cols: 3,
      rows: 2,
      fps: 8,
      colorMode: "color",
      frames: ["\u2588\u2591\u2593\u2591\u2588\u2588", "\u2591\u2588\u2591\u2588\u2591\u2588"],
      colors: new Array(3 * 2 * 3).fill(120),
      audio: { mime: "audio/mpeg", base64: "QUJD" },
    };
    const written = three.writeVideoHtml(file, data, { three: true, title: "tes" });
    assert.strictEqual(written, file);
    assert.ok(fs.existsSync(file), "berkas 3D video tidak ditulis");
    const text = fs.readFileSync(file, "utf8");
    assert.ok(text.includes("data:audio/mpeg;base64,QUJD"), "audio tidak tertanam");
    assert.ok(/"count":2/.test(text), "jumlah frame salah");
    assert.ok(text.includes("frameData"), "runtime video tidak ada");
  },
});

tests.push({
  name: "3D: encoder payload biner lima byte per sel",
  fn: () => {
    const data = {
      cols: 2,
      rows: 2,
      fps: 8,
      frames: ["\u2588\u2591\u2588\u2591", "\u2591\u2588\u2591\u2588"],
      colors: new Array(12).fill(64),
    };
    const encoded = three.encodeFrames(data, ["\u2588", "\u2591"]);
    assert.strictEqual(encoded.count, 2);
    assert.deepStrictEqual(encoded.chars, [" ", "\u2588", "\u2591"]);
    const raw = zlib.gunzipSync(Buffer.from(encoded.data, "base64"));
    assert.strictEqual(raw.length, 2 * 2 * 2 * 5);
  },
});

tests.push({
  name: "3D: mode depth tersedia dan setiap sel punya kedalaman",
  fn: async () => {
    for (const mode of three.DEPTH_MODES) {
      const scene = three.sceneInstances(
        await glyphter.convert(input, { cols: 20, charset: "shades" }),
        { depthMode: mode }
      );
      assert.ok(scene.instances.length > 0, `scene kosong untuk mode ${mode}`);
      const sample = scene.instances[0];
      assert.ok(Number.isFinite(sample.z) || sample.z === undefined);
    }
  },
});

tests.push({
  name: "3D: cli memaksa keluaran html untuk --3d",
  fn: () => {
    const out = path.join(tmp, "forced.txt");
    execFileSync(process.execPath, [path.join(__dirname, "..", "cli.js"), input, "--3d", "-c", "16", "-o", out], {
      stdio: "pipe",
    });
    assert.ok(fs.existsSync(path.join(tmp, "forced.html")), "keluaran html tidak dibuat");
  },
});

tests.push({
  name: "3D: kontrol default tanpa muter otomatis dan tanpa overlay play",
  fn: async () => {
    const art = await glyphter.convert(input, { cols: 20, charset: "shades" });
    const file = path.join(tmp, "calm.3d.html");
    glyphter.save(art, file, { three: true });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(!html.includes('id="play"'), "overlay play masih ada");
    assert.ok(html.includes('id="sound"'), "tombol suara tidak ada");
    assert.ok(/"rotate":0/.test(html), "rotasi default bukan nol");
    assert.ok(/"lit":false/.test(html), "mode lit default salah");
    assert.ok(/"hud":true/.test(html), "hud default harus tampil");
    assert.ok(html.includes('id="hud"'), "markup hud harus ada secara default");
    assert.ok(!html.includes('id="panel"'), "markup panel harus absen secara default");
  },
});

tests.push({
  name: "3D: opsi tampilan dan gerak mengalir ke payload",
  fn: async () => {
    const art = await glyphter.convert(input, { cols: 16, charset: "standard" });
    const file = path.join(tmp, "dressed.3d.html");
    glyphter.save(art, file, {
      three: true,
      bgTop: "#0b1226",
      bgBottom: "#02030a",
      fog: 0.35,
      grid: true,
      gridColor: "#445577",
      shadow: true,
      wave: 0.6,
      float: 0.4,
      reveal: 2,
      turntable: 0.3,
      stats: true,
      toolbar: false,
      paused: true,
      pan: false,
      damping: 0.2,
      minZoom: 0.5,
      maxZoom: 3,
      sharp: true,
      contrast: 1.2,
      saturate: 0.8,
      brightness: 1.1,
    });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(/"gradient":true/.test(html), "gradasi tidak aktif");
    assert.ok(/"bgTop":"#0b1226"/.test(html), "bgTop salah");
    assert.ok(/"fog":0.35/.test(html), "fog salah");
    assert.ok(/"grid":true/.test(html), "grid tidak aktif");
    assert.ok(/"shadow":true/.test(html), "shadow tidak aktif");
    assert.ok(/"wave":0.6/.test(html), "wave salah");
    assert.ok(/"float":0.4/.test(html), "float salah");
    assert.ok(/"reveal":2/.test(html), "reveal salah");
    assert.ok(/"turntable":0.3/.test(html), "turntable salah");
    assert.ok(/"stats":true/.test(html), "stats tidak aktif");
    assert.ok(/"toolbar":false/.test(html), "toolbar tidak mati");
    assert.ok(/"paused":true/.test(html), "paused tidak aktif");
    assert.ok(/"pan":false/.test(html), "pan tidak mati");
    assert.ok(/"damping":0.2/.test(html), "damping salah");
    assert.ok(/"minZoom":0.5/.test(html), "minZoom salah");
    assert.ok(/"maxZoom":3/.test(html), "maxZoom salah");
    assert.ok(/"sharp":true/.test(html), "sharp tidak aktif");
    assert.ok(/"contrast":1.2/.test(html), "contrast salah");
    assert.ok(/"saturate":0.8/.test(html), "saturate salah");
    assert.ok(/"brightness":1.1/.test(html), "brightness salah");
    assert.ok(!html.includes('id="toolbar"'), "markup toolbar harus absen saat toolbar mati");
    assert.ok(/id="fps"/.test(html), "markup fps hilang");
    assert.ok(/setOption: function/.test(html), "API setOption hilang");
    assert.ok(/snapshot: snapshot/.test(html), "API snapshot hilang");
  },
});

tests.push({
  name: "3D: OrbitControls resmi tertanam dan color space disetel",
  fn: async () => {
    const art = await glyphter.convert(input, { cols: 16, charset: "standard" });
    const file = path.join(tmp, "orbit.3d.html");
    glyphter.save(art, file, { three: true });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(/OrbitControls/.test(html), "OrbitControls tidak tertanam");
    assert.ok(/outputColorSpace/.test(html), "color space tidak disetel");
    assert.ok(/SRGBColorSpace/.test(html), "SRGB tidak dipakai");
    assert.ok(/enableDamping/.test(html), "damping tidak diaktifkan");
    assert.ok(/screenSpacePanning/.test(html), "pan layar tidak diaktifkan");
    assert.ok(/dblclick/.test(html), "reset double-click hilang");
  },
});

tests.push({
  name: "3D: opsi kamera dan gaya mengalir ke payload",
  fn: async () => {
    const art = await glyphter.convert(input, { cols: 16, charset: "standard" });
    const file = path.join(tmp, "tuned.3d.html");
    glyphter.save(art, file, {
      three: true,
      lit: true,
      hud: false,
      flatColor: "#7dd3fc",
      fov: 30,
      yaw: -0.5,
      pitch: 0.3,
      zoom: 1.4,
      autoRotate: 0.6,
    });
    const html = fs.readFileSync(file, "utf8");
    assert.ok(/"lit":true/.test(html), "lit tidak aktif");
    assert.ok(/"hud":false/.test(html), "hud eksplisit mati harus dihormati");
    assert.ok(/"fov":30/.test(html), "fov salah");
    assert.ok(/"yaw":-0.5/.test(html), "yaw salah");
    assert.ok(/"pitch":0.3/.test(html), "pitch salah");
    assert.ok(/"zoom":1.4/.test(html), "zoom salah");
    assert.ok(/"flatColor":"#7dd3fc"/.test(html), "flat color salah");
  },
});

tests.push({
  name: "cli menerima input URL dan menulis hasilnya",
  fn: async () => {
    const http = require("http");
    const png = fs.readFileSync(input);
    const server = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "image/png", "content-length": png.length });
      res.end(png);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const out = path.join(tmp, "from-url.png");
    try {
      await runFile(
        process.execPath,
        [path.join(__dirname, "..", "cli.js"), `http://127.0.0.1:${port}/input.png`, "-c", "24", "-o", out]
      );
      assert.ok(fs.existsSync(out), "keluaran URL tidak dibuat");
      assert.ok(fs.statSync(out).size > 0, "keluaran URL kosong");
    } finally {
      server.close();
    }
  },
});

async function run() {
  makeTestImage();
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`  ✔ ${name}`);
    } catch (error) {
      failed++;
      console.log(`  ✖ ${name}`);
      console.log(`    ${error.message}`);
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${tests.length - failed}/${tests.length} tes lulus`);
  if (failed) process.exit(1);
}

run();