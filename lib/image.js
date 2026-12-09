"use strict";

const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");
const jpeg = require("jpeg-js");
const gifenc = require("gifenc");

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function sniff(buf) {
  if (buf.length > 8 && buf.subarray(0, 8).equals(PNG_SIGNATURE)) return "png";
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return "jpeg";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  if (buf.length > 6 && buf.subarray(0, 3).toString() === "GIF") return "gif";
  return null;
}

function fromPng(buf) {
  const png = PNG.sync.read(buf);
  return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) };
}

function fromJpeg(buf) {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
  return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
}

function isReadableStream(value) {
  return value && typeof value === "object" && (typeof value.pipe === "function" || typeof value[Symbol.asyncIterator] === "function");
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function decodeDataUrl(value) {
  const comma = value.indexOf(",");
  if (comma < 0) throw new Error("Data URL tidak valid: bagian data tidak ditemukan.");
  const header = value.slice(0, comma);
  const payload = value.slice(comma + 1);
  const buffer = header.includes(";base64")
    ? Buffer.from(payload, "base64")
    : Buffer.from(decodeURIComponent(payload), "binary");
  if (!buffer.length) throw new Error("Data URL tidak berisi data.");
  return buffer;
}

function looksLikeBase64(value) {
  const compact = value.replace(/\s+/g, "");
  if (compact.length < 64) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return false;
  return compact.length % 4 === 0 || /^[A-Za-z0-9+/]+$/.test(compact.replace(/=+$/, ""));
}

async function toBuffer(input, opts = {}) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return Buffer.from(input);

  if (isReadableStream(input)) return streamToBuffer(input);

  if (input && typeof input === "object") {
    if (Buffer.isBuffer(input.buffer)) return input.buffer;
    if (input.data instanceof Uint8Array) return Buffer.from(input.data);
    throw new Error(
      `Input tidak dikenali (${Object.prototype.toString.call(input)}). Gunakan path, URL, Buffer, Uint8Array, ArrayBuffer, stream, base64, atau data URL.`,
    );
  }

  if (typeof input !== "string") {
    throw new Error(`Input tidak dikenali (${typeof input}).`);
  }

  const trimmed = input.trim();
  if (!trimmed) throw new Error("Input kosong.");

  if (trimmed.startsWith("data:")) return decodeDataUrl(trimmed);

  if (/^https?:\/\//i.test(trimmed)) {
    if (opts.allowRemote === false) {
      throw new Error("Pengambilan URL dinonaktifkan (allowRemote: false).");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeout || 30000);
    try {
      const response = await fetch(trimmed, {
        signal: controller.signal,
        headers: { "user-agent": opts.userAgent || "glyphter" },
        redirect: "follow",
      });
      if (!response.ok) throw new Error(`URL mengembalikan HTTP ${response.status}.`);
      const length = Number(response.headers.get("content-length") || 0);
      const limit = opts.maxBytes || 32 * 1024 * 1024;
      if (length && length > limit) throw new Error(`Berkas terlalu besar (${length} byte, batas ${limit}).`);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > limit) throw new Error(`Berkas terlalu besar (${buffer.length} byte, batas ${limit}).`);
      return buffer;
    } catch (error) {
      if (error.name === "AbortError") throw new Error("Waktu pengambilan URL habis.");
      throw new Error(`Gagal mengunduh ${trimmed}: ${error.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  if (fs.existsSync(trimmed)) return fs.readFileSync(trimmed);

  if (looksLikeBase64(trimmed)) {
    const buffer = Buffer.from(trimmed.replace(/\s+/g, ""), "base64");
    if (buffer.length) return buffer;
  }

  throw new Error(`Berkas tidak ditemukan: ${trimmed}`);
}

function loadSync(input) {
  if (isReadableStream(input) || /^https?:\/\//i.test(String(input).trim())) {
    throw new Error("Input stream atau URL harus dimuat lewat loadAsync()/convert() yang mengembalikan Promise.");
  }
  const buf = toBufferSync(input);
  return decodeImage(buf);
}

function toBufferSync(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  if (typeof input !== "string") throw new Error("Input non-string memerlukan jalur async.");
  const trimmed = input.trim();
  if (trimmed.startsWith("data:")) return decodeDataUrl(trimmed);
  if (fs.existsSync(trimmed)) return fs.readFileSync(trimmed);
  if (looksLikeBase64(trimmed)) return Buffer.from(trimmed.replace(/\s+/g, ""), "base64");
  throw new Error(`Berkas tidak ditemukan: ${trimmed}`);
}

async function loadAsync(input, opts = {}) {
  const buf = await toBuffer(input, opts);
  return decodeImage(buf);
}

function decodeImage(buf) {
  const kind = sniff(buf);
  if (kind === "png") return fromPng(buf);
  if (kind === "jpeg") return fromJpeg(buf);
  if (kind === "webp" || kind === "gif") {
    throw new Error(
      `Format ${kind.toUpperCase()} belum didukung decoder bawaan. Konversi dulu ke PNG/JPEG (ffmpeg -i input.${kind} output.png).`,
    );
  }
  if (!buf.length) throw new Error("Buffer gambar kosong.");
  throw new Error(`Isi berkas bukan gambar PNG/JPEG yang valid (${buf.length} byte).`);
}

function load(input) {
  return loadSync(input);
}

function create(width, height, color = [0, 0, 0, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
    data[i + 3] = color[3] === undefined ? 255 : color[3];
  }
  return { width, height, data };
}

function toPNGBuffer(img) {
  const png = new PNG({ width: img.width, height: img.height });
  png.data = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length);
  return PNG.sync.write(png);
}

function toJPEGBuffer(img, quality = 90) {
  const rgb = Buffer.alloc(img.width * img.height * 3);
  for (let i = 0, j = 0; i < img.data.length; i += 4, j += 3) {
    rgb[j] = img.data[i];
    rgb[j + 1] = img.data[i + 1];
    rgb[j + 2] = img.data[i + 2];
  }
  return jpeg.encode({ data: rgb, width: img.width, height: img.height }, Math.max(1, Math.min(100, quality))).data;
}

function saveJPEG(file, img, quality = 90) {
  const dir = path.dirname(file);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, toJPEGBuffer(img, quality));
  return file;
}

function savePNG(file, img) {
  const dir = path.dirname(file);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, toPNGBuffer(img));
  return file;
}

function resize(img, width, height) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (w === img.width && h === img.height) return img;

  const out = new Uint8ClampedArray(w * h * 4);
  const sx = img.width / w;
  const sy = img.height / h;
  const src = img.data;

  for (let y = 0; y < h; y++) {
    const y0 = y * sy;
    const y1 = y0 + sy;
    for (let x = 0; x < w; x++) {
      const x0 = x * sx;
      const x1 = x0 + sx;
      let r = 0, g = 0, b = 0, a = 0, area = 0;
      for (let py = Math.floor(y0); py < Math.ceil(y1); py++) {
        const wy = Math.min(y1, py + 1) - Math.max(y0, py);
        if (wy <= 0) continue;
        const row = Math.min(img.height - 1, py) * img.width;
        for (let px = Math.floor(x0); px < Math.ceil(x1); px++) {
          const wx = Math.min(x1, px + 1) - Math.max(x0, px);
          if (wx <= 0) continue;
          const weight = wx * wy;
          const i = (row + Math.min(img.width - 1, px)) * 4;
          r += src[i] * weight;
          g += src[i + 1] * weight;
          b += src[i + 2] * weight;
          a += src[i + 3] * weight;
          area += weight;
        }
      }
      const o = (y * w + x) * 4;
      if (area <= 0) {
        const i = (Math.min(img.height - 1, Math.floor(y0)) * img.width + Math.min(img.width - 1, Math.floor(x0))) * 4;
        out[o] = src[i];
        out[o + 1] = src[i + 1];
        out[o + 2] = src[i + 2];
        out[o + 3] = src[i + 3];
      } else {
        out[o] = r / area;
        out[o + 1] = g / area;
        out[o + 2] = b / area;
        out[o + 3] = a / area;
      }
    }
  }
  return { width: w, height: h, data: out };
}

function luma(r, g, b) {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function grayscale(img) {
  const n = img.width * img.height;
  const out = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    out[i] = luma(img.data[p], img.data[p + 1], img.data[p + 2]);
  }
  return out;
}

function applyAdjustments(img, opts = {}) {
  const brightness = (opts.brightness || 0) * 2.55;
  const contrastRaw = Math.max(-255, Math.min(255, (opts.contrast || 0) * 2.55));
  const contrast = (259 * (contrastRaw + 255)) / (255 * (259 - contrastRaw));
  const gamma = opts.gamma && opts.gamma > 0 ? opts.gamma : 1;
  const saturation = opts.saturation === undefined ? 1 : 1 + opts.saturation / 100;
  const hue = opts.hue || 0;

  if (!brightness && contrast === 1 && gamma === 1 && saturation === 1 && !hue) return img;

  const data = new Uint8ClampedArray(img.data);
  const cosH = Math.cos((hue * Math.PI) / 180);
  const sinH = Math.sin((hue * Math.PI) / 180);
  const invGamma = 1 / gamma;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (hue) {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const i2 = 0.596 * r - 0.274 * g - 0.322 * b;
      const q = 0.211 * r - 0.523 * g + 0.312 * b;
      const i3 = i2 * cosH - q * sinH;
      const q3 = i2 * sinH + q * cosH;
      r = y + 0.956 * i3 + 0.621 * q3;
      g = y - 0.272 * i3 - 0.647 * q3;
      b = y - 1.106 * i3 + 1.703 * q3;
    }

    if (saturation !== 1) {
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = y + (r - y) * saturation;
      g = y + (g - y) * saturation;
      b = y + (b - y) * saturation;
    }

    r = contrast * (r - 128) + 128 + brightness;
    g = contrast * (g - 128) + 128 + brightness;
    b = contrast * (b - 128) + 128 + brightness;

    if (gamma !== 1) {
      r = 255 * Math.pow(Math.max(0, Math.min(255, r)) / 255, invGamma);
      g = 255 * Math.pow(Math.max(0, Math.min(255, g)) / 255, invGamma);
      b = 255 * Math.pow(Math.max(0, Math.min(255, b)) / 255, invGamma);
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  return { width: img.width, height: img.height, data };
}

function boxBlur(img, radius) {
  const r = Math.round(radius);
  if (r <= 0) return img;
  const { width: w, height: h } = img;
  const size = r * 2 + 1;
  const tmp = new Float32Array(w * h * 3);
  const out = new Uint8ClampedArray(img.data.length);
  const d = img.data;

  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += d[(y * w + Math.min(w - 1, Math.max(0, k))) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = sum / size;
        const add = Math.min(w - 1, x + r + 1);
        const sub = Math.max(0, x - r);
        sum += d[(y * w + add) * 4 + c] - d[(y * w + sub) * 4 + c];
      }
    }
  }

  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 3 + c];
      for (let y = 0; y < h; y++) {
        const o = (y * w + x) * 4;
        const v = sum / size;
        out[o + c] = v;
        if (c === 2) out[o + 3] = d[o + 3];
        const add = Math.min(h - 1, y + r + 1);
        const sub = Math.max(0, y - r);
        sum += tmp[(add * w + x) * 3 + c] - tmp[(sub * w + x) * 3 + c];
      }
    }
  }

  return { width: w, height: h, data: out };
}

function sharpen(img, amount) {
  if (!amount) return img;
  const blurred = boxBlur(img, 1);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      out[i + c] = img.data[i + c] + amount * (img.data[i + c] - blurred.data[i + c]);
    }
  }
  return { width: img.width, height: img.height, data: out };
}

function edgeEnhance(img, amount) {
  if (!amount) return img;
  const { width: w, height: h } = img;
  const gray = grayscale(img);
  const out = new Uint8ClampedArray(img.data);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const at = (xx, yy) => gray[Math.min(h - 1, Math.max(0, yy)) * w + Math.min(w - 1, Math.max(0, xx))];
      const gx =
        -at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1) +
        at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1);
      const gy =
        -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) +
        at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
      const mag = Math.min(1, Math.hypot(gx, gy)) * amount * 255;
      const i = (y * w + x) * 4;
      out[i] = img.data[i] + mag;
      out[i + 1] = img.data[i + 1] + mag;
      out[i + 2] = img.data[i + 2] + mag;
    }
  }
  return { width: w, height: h, data: out };
}

function quantize(img, levels) {
  if (!levels || levels < 2) return img;
  const step = 255 / (levels - 1);
  const out = new Uint8ClampedArray(img.data);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = Math.round(out[i] / step) * step;
    out[i + 1] = Math.round(out[i + 1] / step) * step;
    out[i + 2] = Math.round(out[i + 2] / step) * step;
  }
  return { width: img.width, height: img.height, data: out };
}

function encodeGIF(frames, opts = {}) {
  if (!frames.length) throw new Error("Tidak ada frame untuk dijadikan GIF.");
  const gif = gifenc.GIFEncoder();
  const delay = Math.max(20, Math.round(1000 / (opts.fps || 20)));
  const format = "rgb444";
  let palette = null;

  for (const frame of frames) {
    const pixels = frame.data instanceof Uint8Array ? frame.data : new Uint8Array(frame.data.buffer, frame.data.byteOffset, frame.data.length);
    if (!palette) palette = gifenc.quantize(pixels, opts.colors || 256, { format });
    const indexed = gifenc.applyPalette(pixels, palette, format);
    gif.writeFrame(indexed, frame.width, frame.height, {
      palette: palette,
      delay: delay,
      repeat: opts.loop === false ? -1 : 0,
    });
  }

  gif.finish();
  return Buffer.from(gif.bytes());
}

function saveGIF(file, frames, opts = {}) {
  const dir = path.dirname(file);
  if (dir) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, encodeGIF(frames, opts));
  return file;
}

function parseColor(value) {
  if (Array.isArray(value)) return [value[0] | 0, value[1] | 0, value[2] | 0];
  if (typeof value !== "string") return [255, 255, 255];
  let hex = value.trim().replace(/^#/, "");
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  if (hex.length === 8) hex = hex.slice(0, 6);
  const n = parseInt(hex, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r, g, b) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

module.exports = {
  load,
  loadSync,
  loadAsync,
  toBuffer,
  toBufferSync,
  toBuffer,
  create,
  resize,
  grayscale,
  applyAdjustments,
  boxBlur,
  sharpen,
  edgeEnhance,
  quantize,
  parseColor,
  toHex,
  luma,
  encodeGIF,
  saveGIF,
  toPNGBuffer,
  toJPEGBuffer,
  savePNG,
  saveJPEG,
  sniff,
};