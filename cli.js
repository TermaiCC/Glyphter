#!/usr/bin/env node
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const glyphter = require("./index");
const presets = require("./presets");

function commandLabel() {
  const entry = process.argv[1] || "";
  const base = path.basename(entry, path.extname(entry));
  if (!base || base === "cli") return "node cli.js";
  return base;
}

function buildHelp(CLI) {
  return `glyphter · image to ASCII / dither / braille

Pemakaian:
  ${CLI} <gambar|video|folder> [opsi]
  ${CLI} <gambar> --out hasil.txt
  ${CLI} <gambar> --mode dither --method bayer8 --palette gameboy --out hasil.png
  ${CLI} <gambar> --format html --anim rain --out hasil.html
  ${CLI} <gambar> --format js --anim scramble --out hasil.js && node hasil.js
  ${CLI} --info

Opsi umum:
  -o, --out <file>        File keluaran (ekstensi menentukan format)
  -m, --mode <mode>       ascii | dither | braille            (default ascii)
  -c, --cols <n>          Jumlah kolom karakter                (default 100)
      --rows <n>          Jumlah baris (default otomatis)
      --charset <nama>    ${Object.keys(presets.charsets).join(" | ")}
      --weight <0..1>     Bobot shape matching ASCII (0 = brightness saja)
      --sample <2..4>     Subsample per sel (default 3)
      --invert            Balik kecerahan
      --mapping <n>       Gamma brightness (default 1)
      --local-contrast <0..1>  Pertajam kontras lokal per sel (default 0)
      --font <file>       Font TTF/OTF monospace
      --color <mode>      original | mono | palette
      --fg <#hex>         Warna depan
      --bg <#hex>         Warna latar
      --palette <nama>    ${Object.keys(presets.palettes).join(" | ")}
      --mood <nama>       ${glyphter.MOODS.join(" | ")}
      --brightness <n>    -100..100
      --contrast <n>      -100..100
      --gamma <n>         Gamma gambar
      --saturation <n>    -100..100
      --hue <deg>         Rotasi hue
      --blur <px>         Blur
      --sharpen <n>       Unsharp mask
      --edges <n>         Penajaman tepi
      --quantize <n>      Reduksi level warna
      --cell-width <px>   Lebar sel render (default 8)
      --cell-height <px>  Tinggi sel render
      --cell-aspect <n>   Rasio lebar/tinggi karakter (default 0.5)
      --serpentine        Arah bolak-balik pada error diffusion (default aktif)
      --no-serpentine     Matikan arah bolak-balik
      --pixel <px>        Ukuran piksel mode dither (default 8)
      --method <nama>     Metode dither: bayer2 | bayer4 | bayer8 | bayer16 | bluenoise |
                          halftone | crosshatch | engraving | stipple | threshold | fs |
                          atkinson | cmyk (default bayer8)
      --levels <n>        Jumlah level kuantisasi dither (default 2)
      --intensity <n>     Kekuatan efek (untuk --edges)
      --angle <deg>       Sudut pola halftone
      --dot-size <px>     Ukuran titik halftone (default 8)
      --dot-shape <nama>  Bentuk titik: circle | square | diamond | line (default circle)
      --anim <nama>       scramble | typewriter | rain | wave (default scramble)
      --reveal <nama>     wipe | dissolve | slide (untuk gif/mp4)
      --fps <n>           FPS sampling video (default 12) & FPS animasi keluaran
      --sample-fps <n>    Sama dengan --fps (alias)
      --frames <n>        Jumlah frame video (default semua, maks 3000)
      --quality <n>       Kualitas encode (0..100)
      --start <n>         Mulai dari frame ke-n
      --opacity <0..1>    Opasitas glyph render PNG (default 1)
      --font-size <px>    Ukuran font render (default otomatis dari sel)
      --progress          Tampilkan progres pembuatan frame (default: ON untuk video)
      --no-progress       Matikan progres pembuatan frame
      --title <teks>      Judul file html
      --bloom             Efek bloom (--bloom-intensity/radius/threshold)
      --grain             Film grain (--grain-intensity/size)
      --grain-intensity <n> Kekuatan grain (default 0.5)
      --grain-size <n>    Ukuran butir grain (default 1)
      --scanlines         Garis CRT (--scanlines-opacity/spacing)
      --scanlines-opacity <n> Opasitas garis CRT (default 0.15)
      --scanlines-spacing <n> Jarak antar garis (default 3)
      --vignette          Vignette (--vignette-intensity/radius)
      --vignette-intensity <n> Kekuatan vignette (default 0.5)
      --vignette-radius <n> Radius vignette (default 1)
      --chromatic         Aberasi kromatik (--chromatic-offset)
      --chromatic-offset <n> Geser saluran RGB (default 2)
      --phosphor          Tint fosfor (--phosphor-color/intensity)
      --phosphor-color <c> Warna fosfor (default #33ff66)
      --phosphor-intensity <n> Kekuatan tint fosfor (default 0.35)
      --crt               Lengkung CRT (--crt-amount)
      --crt-amount <n>    Kekuatan lengkung CRT (default 0.5)
      --audio             Paksa sertakan audio video
      --no-audio          Matikan audio (default: otomatis ikut bila sumber punya audio)
      --audio-format <f>  mp3 | m4a | ogg (default mp3)
      --audio-bitrate <n> Bitrate audio (default 160k)
      --3d, --three       Render 3D interaktif (output .mp4/.webm otomatis jadi video 3D, default 90 kolom)
      --3d-mp4            Render scene 3D menjadi file video MP4 (butuh puppeteer)
      --3d-yaw <n>        Sudut rotasi horizontal awal (derajat, default 0)
      --3d-pitch <n>      Sudut rotasi vertikal awal (derajat, default 0)
      --3d-zoom <n>       Faktor zoom kamera (default 1)
      --3d-orbit <n>      Putar otomatis penuh (derajat per detik, default 0)
      --3d-orbit-yaw <n>  Kecepatan rotasi horizontal per detik (default 0)
      --3d-orbit-pitch <n> Kecepatan rotasi vertikal per detik (default 0)
      --3d-orbit-zoom <n> Kecepatan zoom per detik (default 0)
      --3d-size <n>       Resolusi dasar video 3D (default 640, tinggi ikut rasio grid)
      --3d-fps <n>        Frame rate video 3D (default 12)
      --3d-audio <path>   Sertakan audio eksternal ke MP4 (opsional)
      --depth <n>         Kedalaman relief glyph (default 20)
      --depth-mode <m>    flat | brightness | density | ripple | stairs
      --size <n>          Ukuran karakter (default 1)
      --cell-aspect <n>   Rasio sel vertikal, makin besar makin rapat (default 0.5)
      --spacing <n>       Jarak antar sel (default 0.85)
      --background <c>    Warna latar (default #000000)
      --bg-top <c>        Atas gradasi latar (bersama --bg-bottom)
      --bg-bottom <c>     Bawah gradasi latar
      --flat-color <c>    Satu warna untuk semua glyph
      --wireframe         Tampilkan kerangka kawat
      --lit               Pencahayaan lampu (default: material rata terang)
      --glow              Cahaya titik di depan scene
      --grid              Lantai grid
      --grid-color <c>    Warna grid (default #3a4152)
      --shadow            Bayangan kontak lembut di bawah scene
      --fog <0..1>        Kabut kedalaman (0 = mati)
      --fov <n>           Sudut pandang kamera (default 45)
      --yaw <n>           Sudut awal horizontal (radian)
      --pitch <n>         Sudut awal vertikal (radian)
      --zoom <n>          Zoom awal (1 = pas layar)
      --min-zoom <n>      Batas zoom terdekat (default 0.35)
      --max-zoom <n>      Batas zoom terjauh (default 4)
      --rotate <n>        Putar kamera otomatis (rad/detik, berhenti saat digeser)
      --no-rotate         Matikan putar otomatis
      --turntable <n>     Putar objeknya (rad/detik)
      --wave <n>          Gelombang permukaan (0 = mati)
      --float <n>         Objek melayang naik-turun (0 = mati)
      --damping <0..1>    Kehalusan gerak kamera (default 0.08)
      --rotate-speed <n>  Kecepatan seret putar (default 0.55, makin kecil makin jinak)
      --zoom-speed <n>    Kecepatan zoom roda/pinch (default 0.8)
      --pan-speed <n>     Kecepatan geser (default 0.8)
      --bloom             Cahaya menyala (post-processing)
      --bloom-strength <n> Kuat cahaya bloom (default 1.2)
      --bloom-radius <n>  Radius sebar bloom (default 0.6)
      --bloom-threshold <n> Ambang terang bloom (default 0.25)
      --tone-mapping <m>  none | linear | reinhard | cineon | aces
      --tone-exposure <n> Eksposur tone mapping (default 1)
      --transparent       Latar transparan (tanpa warna scene)
      --panel             Tampilkan panel kontrol di halaman (default: bersih tanpa panel)
      --no-antialias      Matikan anti-aliasing tepi glyph
      --shadow-map        Bayangan asli dari lampu (butuh --lit)
      --shadow-opacity <n> Opasitas bayangan (default 0.35)
      --bevel <n>         Kemiringan tepi glyph (default 0.5, 0 = rata)
      --depth-style <m>   flat | layered | extreme (skala kedalaman cepat)
      --depth-scale <n>   Pengali kedalaman tambahan
      --sharp             Pixel ratio penuh perangkat (paling tajam)
      --dpr <n>           Batas pixel ratio (0 = penuh perangkat, paling tajam)
      --3d-brightness <n> Terang warna 3D (default 1.2)
      --3d-contrast <n>   Kontras warna 3D (default 1)
      --3d-saturate <n>   Saturasi warna 3D (default 1)
      --stats             Tampilkan FPS di halaman
      --paused            Mulai dalam keadaan jeda (video)
      --no-pan            Matikan geser kanan-dua jari
      --toolbar           Tampilkan toolbar halaman (default: bersih tanpa toolbar)
      --no-controls       Matikan kontrol kamera
      --controls          Aktifkan kontrol kamera (default aktif)
      --hud               Info bawah: frame/glyph/fps (default: tampil)
      --no-hud            Matikan info bawah
      --no-inline         Muat three.js dari CDN (file lebih kecil)
      --no-color          Cetak teks polos tanpa warna
      --plain             Sama dengan --no-color
      --no-ansi           Matikan warna ANSI saat cetak
      --no-panel          Matikan panel kontrol
      --no-toolbar        Matikan toolbar halaman
      --play              Langsung putar di terminal setelah dibuat
      --print             Cetak hasil langsung ke terminal (warna otomatis jika terminal truecolor)
      --stdout            Sama dengan --print
      --ansi              Paksa cetak dengan warna ANSI (butuh terminal truecolor)
      --chat              Blok monospace: charset seragam, lebar tetap
                          (default 44 kolom), dibungkus triple backtick
      --pixel-ratio <n>   Sama dengan --dpr
      --pixel <n>         Ukuran blok piksel (efek pixelate)
      --edges <n>         Deteksi tepi (edge enhance)
      --quantize <n>      Kuantisasi warna ke n level
      --cell-width <px>   Lebar sel render PNG (default 8)
      --cell-height <px>  Tinggi sel render PNG (default dari cell-aspect)
      --info              Tampilkan informasi engine
      --help              Tampilkan bantuan ini

Folder gambar → animasi:
  ${CLI} ./frames --frames 120 -c 90 -o play.sh

Video → player terminal:
  ${CLI} video.mp4 --frames 200 -c 90 -o play.sh
  ${CLI} video.mp4 --frames 200 -c 90 -o play.js
  ${CLI} video.mp4 --frames 120 -c 100 --color original -o play.js
  ${CLI} video.mp4 --frames 150 -c 100 -o video.gif

Contoh:
  ${CLI} foto.jpg -c 120 --stdout
  ${CLI} foto.jpg -c 80 --charset blocks --color palette --palette gameboy -o art.txt
  ${CLI} foto.jpg -m dither -c 160 --method halftone --dot-size 6 -o dither.png
  ${CLI} foto.jpg -m braille -c 100 -o braille.txt
  ${CLI} foto.jpg -o art.svg --cell-width 10
  ${CLI} foto.jpg -o art.gif --reveal dissolve

Blok monospace:
  ${CLI} foto.jpg --chat -c 44 -o art.chat
  ${CLI} foto.jpg --chat --print`;
}

const HELP = buildHelp("glyphter");

function parseArgs(argv) {
  const args = { _: [] };
  const flags = {
    "--invert": "invert",
    "--stdout": "stdout",
    "--bloom": "bloom",
    "--grain": "grain",
    "--scanlines": "scanlines",
    "--vignette": "vignette",
    "--chromatic": "chromatic",
    "--phosphor": "phosphor",
    "--crt": "crt",
    "--serpentine": "serpentine",
    "--no-serpentine": "noSerpentine",
    "--audio": "audio",
    "--no-audio": "noAudio",
    "--progress": "progress",
    "--no-progress": "noProgress",
    "--play": "play",
    "--print": "print",
    "--chat": "chat",
    "--ansi": "ansi",
    "--no-ansi": "noAnsi",
    "--plain": "plain",
    "--3d": "three",
    "--three": "three",
    "--3d-mp4": "threeMp4",
    "--wireframe": "wireframe",
    "--lit": "lit",
    "--no-hud": "noHud",
    "--no-color": "plain",
    "--no-rotate": "noRotate",
    "--no-controls": "noControls",
    "--controls": "controls",
    "--no-inline": "noInline",
    "--sharp": "sharp",
    "--grid": "grid",
    "--shadow": "shadow",
    "--stats": "stats",
    "--no-toolbar": "noToolbar",
    "--no-pan": "noPan",
    "--transparent": "transparent",
    "--no-panel": "noPanel",
    "--panel": "panel",
    "--toolbar": "toolbar",
    "--hud": "hud",
    "--no-antialias": "noAntialias",
    "--antialias": "antialias",
    "--shadow-map": "shadowMap",
    "--paused": "paused",
    "--info": "info",
    "--help": "help",
    info: "info",
    help: "help",
  };

  const valueKeys = {
    "-o": "out",
    "--out": "out",
    "-m": "mode",
    "--mode": "mode",
    "-c": "cols",
    "--cols": "cols",
    "--rows": "rows",
    "--charset": "charset",
    "--weight": "weight",
    "--sample": "sample",
    "--mapping": "mapping",
    "--local-contrast": "localContrast",
    "--font": "font",
    "--color": "colorMode",
    "--fg": "fg",
    "--bg": "bg",
    "-p": "palette",
    "--palette": "palette",
    "--mood": "mood",
    "--brightness": "brightness",
    "--contrast": "contrast",
    "--gamma": "gamma",
    "--saturation": "saturation",
    "--hue": "hue",
    "--blur": "blur",
    "--sharpen": "sharpen",
    "--edges": "edges",
    "--quantize": "quantize",
    "--cell-width": "cellWidth",
    "--cell-height": "cellHeight",
    "--cell-aspect": "cellAspect",
    "--pixel": "pixel",
    "--anim": "anim",
    "--reveal": "reveal",
    "--fps": "fps",
    "--frames": "frames",
    "--title": "title",
    "--method": "method",
    "--levels": "levels",
    "--intensity": "intensity",
    "--angle": "angle",
    "--dot-size": "dotSize",
    "--dot-shape": "dotShape",
    "--spacing": "spacing",
    "--size": "characterSize",
    "--flat-color": "flatColor",
    "--fov": "fov",
    "--yaw": "yaw",
    "--pitch": "pitch",
    "--zoom": "zoom",
    "--dpr": "pixelRatio",
    "--depth": "depth",
    "--depth-mode": "depthMode",
    "--background": "background",
    "--rotate": "autoRotate",
    "--pixel-ratio": "pixelRatio",
    "--bg-top": "bgTop",
    "--bg-bottom": "bgBottom",
    "--fog": "fog",
    "--grid-color": "gridColor",
    "--wave": "wave",
    "--float": "float",
    "--turntable": "turntable",
    "--damping": "damping",
    "--rotate-speed": "rotateSpeed",
    "--zoom-speed": "zoomSpeed",
    "--pan-speed": "panSpeed",
    "--bloom-strength": "bloomStrength",
    "--tone-mapping": "toneMapping",
    "--tone-exposure": "toneMappingExposure",
    "--shadow-opacity": "shadowOpacity",
    "--bevel": "bevel",
    "--depth-style": "depthStyle",
    "--depth-scale": "depthScale",
    "--min-zoom": "minZoom",
    "--max-zoom": "maxZoom",
    "--3d-brightness": "brightness3d",
    "--3d-contrast": "contrast3d",
    "--3d-saturate": "saturate3d",
    "--3d-yaw": "yaw",
    "--3d-pitch": "pitch",
    "--3d-zoom": "zoom",
    "--3d-orbit": "orbit",
    "--3d-orbit-yaw": "orbitYaw",
    "--3d-orbit-pitch": "orbitPitch",
    "--3d-orbit-zoom": "orbitZoom",
    "--3d-size": "size",
    "--3d-fps": "sampleFps",
    "--3d-audio": "audio",
    "--format": "format",
    "--opacity": "opacity",
    "--font-size": "fontSize",
    "--glow": "glow",
    "--bloom-intensity": "bloomIntensity",
    "--bloom-radius": "bloomRadius",
    "--bloom-threshold": "bloomThreshold",
    "--grain-intensity": "grainIntensity",
    "--grain-size": "grainSize",
    "--scanlines-opacity": "scanlinesOpacity",
    "--scanlines-spacing": "scanlinesSpacing",
    "--vignette-intensity": "vignetteIntensity",
    "--vignette-radius": "vignetteRadius",
    "--chromatic-offset": "chromaticOffset",
    "--phosphor-color": "phosphorColor",
    "--phosphor-intensity": "phosphorIntensity",
    "--crt-amount": "crtAmount",
    "--quality": "quality",
    "--frames": "frames",
    "--sample-fps": "sampleFps",
    "--start": "start",
    "--audio-format": "audioFormat",
    "--audio-bitrate": "audioBitrate",
  };

  const numeric = new Set([
    "cols", "rows", "weight", "sample", "mapping", "brightness", "contrast", "gamma",
    "saturation", "hue", "blur", "sharpen", "edges", "quantize", "cellWidth", "cellHeight",
    "pixel", "fps", "frames", "levels", "intensity", "angle", "dotSize", "spacing",
    "localContrast", "opacity", "fontSize", "glow", "bloomIntensity", "bloomRadius", "bloomThreshold",
    "grainIntensity", "grainSize", "scanlinesOpacity", "scanlinesSpacing",
    "vignetteIntensity", "vignetteRadius", "chromaticOffset", "phosphorIntensity",
    "crtAmount", "quality", "cellAspect", "characterSize", "depth",
    "autoRotate", "pixelRatio", "fov", "yaw", "pitch", "zoom",
    "rotateSpeed", "zoomSpeed", "panSpeed", "bloomStrength", "toneMappingExposure",
    "shadowOpacity", "bevel", "depthScale", "damping", "minZoom", "maxZoom",
    "wave", "float", "turntable", "fog", "brightness3d", "contrast3d", "saturate3d",
    "orbit", "orbitYaw", "orbitPitch", "orbitZoom", "size", "sampleFps",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (flags[token]) {
      args[flags[token]] = true;
      continue;
    }
    if (valueKeys[token]) {
      const key = valueKeys[token];
      let value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`Opsi ${token} butuh nilai.`);
      }
      i++;
      args[key] = numeric.has(key) ? Number(value) : value;
      continue;
    }
    if (token.startsWith("-")) throw new Error(`Opsi tidak dikenal: ${token}`);
    args._.push(token);
  }

  return args;
}

function buildEffects(args) {
  const effects = {};
  if (args.bloom) {
    effects.bloom = {
      enabled: true,
      threshold: args.bloomThreshold === undefined ? 0.3 : args.bloomThreshold,
      intensity: args.bloomIntensity === undefined ? 1.5 : args.bloomIntensity,
      radius: args.bloomRadius === undefined ? 12 : args.bloomRadius,
    };
  }
  if (args.grain) {
    effects.grain = {
      enabled: true,
      intensity: args.grainIntensity === undefined ? 20 : args.grainIntensity,
      size: args.grainSize === undefined ? 1 : args.grainSize,
    };
  }
  if (args.scanlines) {
    effects.scanlines = {
      enabled: true,
      opacity: args.scanlinesOpacity === undefined ? 0.1 : args.scanlinesOpacity,
      spacing: args.scanlinesSpacing === undefined ? 4 : args.scanlinesSpacing,
    };
  }
  if (args.vignette) {
    effects.vignette = {
      enabled: true,
      intensity: args.vignetteIntensity === undefined ? 0.5 : args.vignetteIntensity,
      radius: args.vignetteRadius === undefined ? 0.5 : args.vignetteRadius,
    };
  }
  if (args.chromatic) {
    effects.chromatic = { enabled: true, offset: args.chromaticOffset === undefined ? 2 : args.chromaticOffset };
  }
  if (args.phosphor) {
    effects.phosphor = {
      enabled: true,
      color: args.phosphorColor || "#00ff66",
      intensity: args.phosphorIntensity === undefined ? 0.6 : args.phosphorIntensity,
    };
  }
  if (args.crt) {
    effects.crtCurve = { enabled: true, amount: args.crtAmount === undefined ? 0.1 : args.crtAmount };
  }
  return effects;
}


const REMOTE_TYPES = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
  "video/x-matroska": ".mkv",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/bmp": ".bmp",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/ogg": ".ogg",
};

async function fetchRemote(url) {
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

  const type = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const pathname = new URL(url).pathname;
  let name = decodeURIComponent(path.basename(pathname));
  let ext = path.extname(name).toLowerCase();

  if (!ext || !glyphter.video.isVideoFile(name)) {
    const mapped = REMOTE_TYPES[type];
    if (mapped) {
      if (!name) name = "glyphter-input";
      name = name.replace(/\.[^./\\]*$/, "") + mapped;
      ext = mapped;
    }
  }
  if (!path.extname(name)) name = `${name || "glyphter-input"}.bin`;

  const file = path.join(os.tmpdir(), `glyphter-url-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${path.extname(name)}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(file, bytes);
  return { file: file, name: name.replace(/\.[^./\\]*$/, ""), bytes: bytes.length, type: type };
}

function cleanupScratch(file) {
  if (!file) return;
  try { fs.unlinkSync(file); } catch (error) {}
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`✖ ${error.message}\n`);
    console.log(buildHelp(commandLabel()));
    process.exit(1);
  }

  const CLI = commandLabel();
  const help = buildHelp(CLI);

  if (args.help || (!args._.length && !args.info)) {
    console.log(help);
    return;
  }

  if (args.info) {
    const info = glyphter.info();
    console.log("glyphter engine");
    console.log(`font     : ${info.font}`);
    console.log(`mode     : ${info.modes.join(", ")}`);
    console.log(`charset  : ${info.charsets.join(", ")}`);
    console.log(`palette  : ${info.palettes.join(", ")}`);
    console.log(`dither   : ${info.ditherMethods.join(", ")}`);
    console.log(`mood     : ${info.moods.join(", ")}`);
    return;
  }

  const source = args._[0];
  const remote = /^https?:\/\//i.test(source.trim());
  let input = source;
  let scratch = null;
  let baseName = path.basename(source, path.extname(source));
  let sourceDir = path.dirname(source);

  const remoteVideo = remote && glyphter.video.isVideoFile(new URL(source).pathname);
  if (remote && !remoteVideo) {
    try {
      const fetched = await fetchRemote(source);
      scratch = fetched.file;
      input = fetched.file;
      baseName = fetched.name;
      sourceDir = process.cwd();
    } catch (error) {
      console.error(`✖ Gagal mengunduh ${source}`);
      console.error(`  ${error.message}`);
      process.exit(1);
    }
  } else if (remoteVideo) {
    baseName = path.basename(new URL(source).pathname, path.extname(new URL(source).pathname)) || "glyphter-video";
    sourceDir = process.cwd();
  } else if (!fs.existsSync(input)) {
    console.error(`✖ File tidak ditemukan: ${input}`);
    process.exit(1);
  }

  const opts = Object.assign({}, args);
  delete opts._;
  if (opts.chat) {
    delete opts.chat;
    opts.chat = true;
    if (opts.charset === undefined) opts.charset = "chat";
    if (opts.cols === undefined) opts.cols = 44;
    if (opts.colorMode === undefined) opts.colorMode = "mono";
  }
  if (opts.noAudio) {
    delete opts.noAudio;
    delete opts.audio;
    opts.audio = false;
  }
  if (opts.noProgress) {
    delete opts.noProgress;
    opts.progress = false;
  }
  if (opts.noRotate) {
    delete opts.noRotate;
    opts.autoRotate = 0;
  }
  if (opts.noControls) {
    delete opts.noControls;
    opts.controls = false;
  }
  if (opts.controls !== undefined) {
    opts.controls = opts.controls !== false && opts.controls !== "false";
  }
  if (opts.noInline) {
    delete opts.noInline;
    opts.inline = false;
  }
  if (opts.hud) { opts.hud = true; }
  if (opts.noHud) {
    delete opts.noHud;
    opts.hud = false;
  }
  if (opts.noSerpentine) {
    delete opts.noSerpentine;
    opts.serpentine = false;
  } else {
    delete opts.serpentine;
  }
  const effects = buildEffects(args);
  if (Object.keys(effects).length) opts.effects = effects;
  if (args.format && !args.out) {
    opts.out = path.join(sourceDir, `${baseName}.${args.format}`);
  }
  if (!opts.out) opts.out = path.join(sourceDir, `${baseName}.txt`);
  if (args.format && !path.extname(opts.out)) opts.out = `${opts.out}.${args.format}`;
  if (opts.brightness3d !== undefined) { opts.brightness = opts.brightness3d; delete opts.brightness3d; }
  if (opts.contrast3d !== undefined) { opts.contrast = opts.contrast3d; delete opts.contrast3d; }
  if (opts.saturate3d !== undefined) { opts.saturate = opts.saturate3d; delete opts.saturate3d; }
  if (opts.toolbar) { opts.toolbar = true; }
  if (opts.noToolbar) { opts.toolbar = false; delete opts.noToolbar; }
  if (opts.noPan) { opts.pan = false; delete opts.noPan; }
  if (opts.panel) { opts.panel = true; }
  if (opts.noPanel) { opts.panel = false; delete opts.noPanel; }
  if (opts.noAntialias) { opts.antialias = false; delete opts.noAntialias; }
  if (opts.bloomIntensity !== undefined && opts.bloomStrength === undefined) { opts.bloomStrength = opts.bloomIntensity; }
  delete opts.bloomIntensity;
  if (opts.threeMp4) {
    opts.three = true;
    if (opts.cols === undefined) opts.cols = 90;
    if (!opts.out || !/\.(mp4|webm)$/i.test(opts.out)) {
      opts.out = `${(opts.out || "out").replace(/\.[^./\\]+$/, "")}.mp4`;
    }
  } else if (opts.three && /\.(mp4|webm)$/i.test(opts.out)) {
    opts.threeMp4 = true;
    if (opts.cols === undefined) opts.cols = 90;
  } else if (opts.three && path.extname(opts.out).toLowerCase() !== ".html") {
    opts.out = `${opts.out.replace(/\.[^./\\]+$/, "")}.html`;
  }

  const started = Date.now();
  const isVideo = remoteVideo || glyphter.video.isVideoFile(input) || glyphter.video.isDirectory(input);
  const playerExts = [".sh", ".bash"];
  const wantsPlayer = playerExts.includes(path.extname(opts.out).toLowerCase()) || (isVideo && [".js", ".html"].includes(path.extname(opts.out).toLowerCase()));
  const wantsVideoFile = isVideo && !wantsPlayer && [".gif", ".mp4"].includes(path.extname(opts.out).toLowerCase());

  if (wantsPlayer || wantsVideoFile) {
    try {
      if (opts.progress === undefined && process.stderr && process.stderr.isTTY) opts.progress = true;
      const data = await glyphter.convertVideo(input, opts);
      let out;
      if (wantsVideoFile) {
        if (opts.threeMp4) {
          out = await glyphter.video.to3DVideoFile(input, opts.out, opts, data);
        } else {
          const isMp4 = /\.(mp4|webm)$/i.test(opts.out);
          const silent = isMp4 && opts.audio !== false ? opts.out.replace(/(\.(mp4|webm))$/i, "-silent$1") : opts.out;
          out = await glyphter.video.toVideoFile(input, silent, opts, data);
          if (silent !== opts.out) {
            const track = opts.out.replace(/(\.(mp4|webm))$/i, `-audio.${opts.audioFormat || "m4a"}`);
            const audio = await glyphter.video.attachAudio(input, { audioFormat: opts.audioFormat || "m4a" });
            if (audio) {
              fs.writeFileSync(track, Buffer.from(audio.base64, "base64"));
              await glyphter.video.muxAudio(silent, track, opts.out);
              fs.unlinkSync(silent);
              fs.unlinkSync(track);
              out = opts.out;
            } else {
              fs.renameSync(silent, opts.out);
              out = opts.out;
              console.error(`ℹ Video sumber tidak punya audio, ${path.basename(opts.out)} ditulis tanpa suara.`);
            }
          }
        }
      } else {
        out = glyphter.saveVideo(data, opts.out, opts);
      }
      const size = fs.statSync(out).size;
      const human = size > 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)} MB` : `${(size / 1024).toFixed(1)} KB`;
      if (args.play) {
        const { spawnSync } = require("child_process");
        const runner = out.endsWith(".sh") ? "bash" : out.endsWith(".js") ? process.execPath : null;
        if (runner) spawnSync(runner, [out, "once"], { stdio: "inherit" });
      }
      console.error(`✔ video ${data.cols}×${data.rows} · ${data.frames.length} frame @${data.fps}fps${data.audio ? " + audio" : ""} → ${out} (${human}) dalam ${Date.now() - started} ms`);
      cleanupScratch(scratch);
      return;
    } catch (error) {
      console.error(`✖ ${error.message}`);
      process.exit(1);
    }
  }

  try {
    const result = glyphter.convert(input, opts);
    const elapsed = Date.now() - started;

    if (args.stdout || args.print || args.ansi) {
      const colorMode = (opts.colorMode || "original").toLowerCase();
      const wantsColor = args.ansi === true || (colorMode !== "mono" && colorMode !== "none" && process.stdout && process.stdout.isTTY && process.env.COLORTERM);
      const plain = !wantsColor;
      const output = plain ? glyphter.toText(result, opts) : glyphter.toAnsi(result, opts);
      process.stdout.write(output + "\n");
    }

    const out = glyphter.save(result, opts.out, opts);
    const stat = fs.statSync(out);
    const size = stat.size > 1024 * 1024 ? `${(stat.size / 1024 / 1024).toFixed(1)} MB` : `${(stat.size / 1024).toFixed(1)} KB`;
    console.error(
      `✔ ${result.mode} ${result.cols}×${result.rows} → ${out} (${size}) dalam ${elapsed} ms`,
    );
    cleanupScratch(scratch);
  } catch (error) {
    console.error(`✖ ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main, parseArgs, buildEffects };
