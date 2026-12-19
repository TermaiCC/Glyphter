# Glyphter

[![npm version](https://img.shields.io/npm/v/glyphter?logo=npm&color=cb3837)](https://www.npmjs.com/package/glyphter)
[![npm downloads](https://img.shields.io/npm/dm/glyphter?logo=npm&color=cb3837)](https://www.npmjs.com/package/glyphter)
[![license](https://img.shields.io/npm/l/glyphter?color=blue)](LICENSE)
[![node](https://img.shields.io/node/v/glyphter?logo=node.js&color=5fa04e)](package.json)
[![tests](https://img.shields.io/badge/tests-45%20passing-brightgreen)](test/run.js)

```bash
npm install glyphter
```

Turn images and videos into ASCII, dither, or braille art — and export the result as text, PNG, SVG, HTML, animated GIF, MP4, or a self-contained terminal player you can run anywhere.

Written in plain CommonJS, no native add-ons, no build step. Ships as both a CLI and a library (CJS + ESM + TypeScript types).

<p align="center">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/15-detail-200cols.png" alt="Glyphter — 200 columns, detailed charset" width="820">
</p>

<p align="center"><em>200 columns · <code>detailed</code> charset · shape weight 0.45 · 24-bit color</em></p>

<p align="center">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/16-preview.gif" alt="Glyphter output preview" width="380">
</p>

<p align="center"><em>Real output, animated. <a href="docs/previews/16-preview.mp4">Full video with audio (MP4, 33s)</a></em></p>

<p align="center">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/17-3d-image.png" alt="Glyphter 3D — interactive WebGL glyph export" width="820">
</p>

<p align="center"><em>3D export · <code>--3d</code> · real extruded glyph geometry you can orbit and zoom in the browser. <a href="docs/previews/18-3d-video.mp4">3D video with audio (MP4, 5s)</a></em></p>

---

## Table of contents

- [Install](#install)
- [Quick start](#quick-start)
- [CLI reference](#cli-reference)
- [Options](#options)
- [Modes](#modes)
- [Color](#color)
- [Audio](#audio)
- [Video with audio (MP4)](#video-with-audio-mp4)
- [Video to terminal player](#video-to-terminal-player)
- [3D (WebGL)](#3d-webgl)
- [Library usage](#library-usage)
- [API reference](#api-reference)
- [Examples](#examples)
- [How it works](#how-it-works)
- [Performance](#performance)
- [Requirements](#requirements)
- [Development](#development)
- [License](#license)

---

## Install

```bash
npm install glyphter
```

Or as a global command:

```bash
npm install -g glyphter
glyphter photo.jpg -c 120 -o art.txt
```

To run the latest source from the repository:

```bash
git clone https://github.com/TermaiCC/Glyphter.git
cd Glyphter
npm install
node cli.js examples/input/sample-01.jpg -c 100 --print
```

The CLI prints its own name when you ask for help, so it reads correctly whether you call the global binary, the local `bin/glyphter.js`, or `node cli.js`.

---

## Quick start

```bash
# image → interactive 3D scene (opens in a browser)
glyphter photo.jpg --3d -o photo.3d.html

# video → 3D scene with audio
glyphter clip.mp4 --3d --frames 120 -o clip.3d.html

# image to text
glyphter photo.jpg -c 120 -o art.txt

# image to a color PNG
glyphter photo.jpg -c 140 --color original -o art.png

# dithering with a retro palette
glyphter photo.jpg -m dither --method halftone -p gameboy -c 180 -o dither.png

# braille (4x more detail per character)
glyphter photo.jpg -m braille -c 110 -o braille.txt

# video to a terminal player
glyphter clip.mp4 -c 96 --color original --audio -o play.js
node play.js

# same thing as a bash script
glyphter clip.mp4 -c 96 --color original -o play.sh
bash play.sh
```

Or use it from code — see [Library usage](#library-usage) for the full guide covering input types, buffers, URLs, streams, and every output format:

```js
const glyphter = require("glyphter");            // CJS
// import glyphter from "glyphter";              // ESM

const grid = glyphter("photo.jpg", { cols: 120, charset: "blocks" });
console.log(glyphter.toText(grid));
glyphter.save(grid, "art.png", { cellWidth: 8 });
```

---

## CLI reference

```
glyphter <image|video|folder> [options]
```

Options accept both short and long form. Output format is decided by the file extension given to `--out`.

| Output | Extension | Notes |
| --- | --- | --- |
| Plain text | `.txt` | ASCII art, paste into any chat or file |
| ANSI | `.ansi` | 24-bit color escapes, for terminals |
| Image | `.png` `.jpg` | Rendered from glyph masks, no canvas needed |
| Vector | `.svg` | `/text` runs with `textLength`, scales cleanly |
| Web page | `.html` | Animation with a `<pre>` grid, optional audio |
| Terminal player | `.js` | `node play.js` — colors + audio, framed and self-contained |
| Terminal player | `.sh` | `bash play.sh` — plain bash, no Node required |
| Animation | `.gif` | Pure JS GIF encoder, no ffmpeg |
| Video | `.mp4` `.webm` | Requires ffmpeg; `--audio` muxes the source track |
| Data | `.json` | Grid, charset and text for programmatic use |

### Plain text vs ANSI

Anything written to a `.txt` file is **pure characters with no escape codes**. When printing with `--print` / `--stdout`, colors follow the color mode automatically: a truecolor terminal (`COLORTERM` set) with `--color original` prints 24-bit ANSI, while mono/none or a piped output stays plain:

```bash
glyphter photo.jpg -c 120 --print                 # colors on truecolor terminals, plain when piped
glyphter photo.jpg -c 120 --print --ansi          # force 24-bit ANSI, even when piped
glyphter photo.jpg -c 120 --color mono --print    # plain text, single-color glyphs
glyphter photo.jpg -c 120 -o art.txt              # file output is plain text too
glyphter photo.jpg -c 120 -o art.ansi             # file output with ANSI escapes
```

To save colored output to a file and replay it later, use `.ansi` and `cat` it:

```bash
glyphter photo.jpg -c 120 -o art.ansi
cat art.ansi                                      # replays with full color
node -e "console.log(require('fs').readFileSync('art.ansi','utf8'))"
```

The same rule applies in the library: `toText()` never emits escapes, `toAnsi()` always does. In `mono` color mode both produce identical output, because there is nothing to color.

```js
glyphter.toText(grid);                                  // no escapes, ever
glyphter.toAnsi(grid, { colorMode: "original" });        // 24-bit color
glyphter.toAnsi(grid, { colorMode: "mono" });            // identical to toText
```

### Monospace output for chat apps

Most chat clients render text with proportional fonts, so plain ASCII art drifts and the picture falls apart. Fenced code blocks are drawn in a monospace font, and a charset whose glyphs share one advance width keeps every column aligned.

`--chat` applies both:

```bash
glyphter photo.jpg --chat -o art.chat        # 44 columns
glyphter photo.jpg --chat -c 56 -o art.chat
glyphter photo.jpg --chat --print            # print the fenced block
glyphter photo.jpg --chat -o art.txt         # .txt works too when --chat is set
```

In the library:

```js
const grid = glyphter.convert("photo.jpg", { cols: 44, charset: "chat", colorMode: "mono" });
const message = glyphter.toChat(grid);    // fenced + padded, ready to paste
glyphter.save(grid, "art.chat");          // or write it to a file
```

`toChat` pads every line to the same column count so wrapping never shifts the picture, and returns plain text if you pass `{ fence: false }`.

| Charset | Glyphs | Look |
| --- | --- | --- |
| `chat` | `"░▒▌█"` | Default, four levels |
| `chat-soft` | `"░▒█"` | Three levels, lighter |
| `chat-solid` | `"▄▌█"` | Heavier, more contrast |
| `chat-empty` | `"▒▌█"` | Skips the lightest tone |

Every glyph in these sets shares one advance width, so no column ever drifts.

That constraint is easy to get wrong. Measured against Liberation Sans, the difference in rendered line width across a full picture is:

| Charset | Line-width drift |
| --- | --- |
| `standard` | 38.4% |
| a ramp built from `" ░▒▓█"` | 80.9% |
| `chat` | 0.0% |

Two traps worth knowing: a leading space is much narrower than a block (318 vs 769 units in DejaVu Sans), and `▓` is 21 units wider than the other shades in some fonts. The `chat` sets avoid both. Braille is also a poor fit for chat, because braille glyphs are missing from a number of phone fonts.

### Common commands

```bash
glyphter --info                       # engine capabilities
glyphter --help                       # full option list
glyphter photo.jpg --print            # print ANSI art straight to the terminal
glyphter photo.jpg -c 120 --stdout    # same as --print
glyphter clip.mp4 -o play.js --play   # build, then play immediately
```

---

## Options

### Geometry

| Option | Default | Description |
| --- | --- | --- |
| `-c, --cols <n>` | 100 (image), 100 (video), 90 (`--3d`) | Characters per row. Clamped to 1–1000 in the library, 20–240 in the bot integration |
| `--rows <n>` | auto | Force row count. Auto keeps the source aspect ratio using the cell aspect |
| `--cell-aspect <n>` | 0.5 | Character width/height ratio used for the auto row count, higher is tighter vertically |
| `--cell-width <px>` | 8 | Rendered cell width for PNG/SVG/GIF/MP4 |
| `--cell-height <px>` | cell-width / cell-aspect | Rendered cell height |

### ASCII shape matching

| Option | Default | Description |
| --- | --- | --- |
| `--charset <name or string>` | `standard` | See [charsets](#charsets) |
| `--weight <0..1>` | 0.3 | 0 = brightness ramp only, 1 = pure glyph shape matching |
| `--sample <2..4>` | 3 | Sub-samples per cell used for both the image and the glyph |
| `--mapping <n>` | 1 | Gamma applied to cell brightness before character selection |
| `--invert` | off | Flip brightness |
| `--font <file>` | bundled DejaVu Sans Mono | Any TTF/OTF monospace font |

### Dithering

| Option | Default | Description |
| --- | --- | --- |
| `-m, --mode <mode>` | `ascii` | `ascii`, `dither`, `braille` |
| `--method <name>` | `bayer8` | `bayer2`, `bayer4`, `bayer8`, `bayer16`, `bluenoise`, `halftone`, `crosshatch`, `engraving`, `stipple`, `threshold`, `fs`, `atkinson`, `cmyk` |
| `--levels <n>` | 2 | Quantization levels |
| `--intensity <0..1>` | 1 | Effect strength |
| `--dot-size <px>` | 6 | Halftone cell size |
| `--dot-shape <shape>` | `round` | `round`, `square`, `diamond` |
| `--angle <deg>` | 45 | Halftone screen angle |
| `--spacing <px>` | 8 | Line spacing for `crosshatch` and `engraving` |
| `--serpentine` | on | Alternate scan direction for error diffusion |

### Color

| Option | Default | Description |
| --- | --- | --- |
| `--color <mode>` | `original` | `original`, `palette`, `mono`, `none`, `rgb` |
| `-p, --palette <name>` | `gameboy` | See [palettes](#palettes) |
| `--fg <#hex>` | `#ffffff` | Foreground for mono modes |
| `--bg <#hex>` | `#000000` | Background |

### Image adjustments

| Option | Range | Description |
| --- | --- | --- |
| `--brightness <n>` | -100 to 100 | Lift or darken the source before conversion |
| `--contrast <n>` | -100 to 100 | Expand or compress tonal range |
| `--gamma <n>` | > 0 | Gamma correction, `< 1` brightens shadows |
| `--saturation <n>` | -100 to 100 | Colour intensity, `0` = grayscale |
| `--hue <deg>` | 0–360 | Hue rotation |
| `--blur <px>` | ≥ 0 | Box blur before conversion, smooths noise |
| `--sharpen <n>` | ≥ 0 | Unsharp mask amount, e.g. `--sharpen 2` |
| `--edges <n>` | ≥ 0 | Sobel edge enhancement, e.g. `--edges 1.5` |
| `--quantize <n>` | ≥ 2 | Reduce colour levels to n steps per channel |
| `--invert` | flag | Flip brightness (dark ↔ light) |
| `--pixel <px>` | ≥ 1 | Pixelate: average each n×n block into one colour |

### Post-processing

| Option | Extra options | Description |
| --- | --- | --- |
| `--bloom` | `--bloom-intensity`, `--bloom-radius`, `--bloom-threshold` | Bright-area glow |
| `--grain` | `--grain-intensity`, `--grain-size` | Film grain |
| `--scanlines` | `--scanlines-opacity`, `--scanlines-spacing` | CRT lines |
| `--vignette` | `--vignette-intensity`, `--vignette-radius` | Corner darkening |
| `--chromatic` | `--chromatic-offset` | Channel separation |
| `--phosphor` | `--phosphor-color`, `--phosphor-intensity` | Phosphor tint |
| `--crt` | `--crt-amount` | Barrel distortion |

### Presets

| Option | Description |
| --- | --- |
| `--mood <name>` | `default`, `retro`, `terminal`, `print`, `neon`, `blueprint` |

A mood is a named bundle of options. `print` inverts the image, uses a black foreground on white, and works well on paper. `terminal` uses a phosphor green with a slight gamma lift. `neon` adds bloom and saturation.

### Video and animation

| Option | Default | Description |
| --- | --- | --- |
| `--frames <n>` | all | Frame count to extract, omit to keep every source frame (max 3000) |
| `--sample-fps <n>` | 12 | Frames per second sampled from the source |
| `--fps <n>` | 12 | Sampling and playback speed. `--fps 30` samples 30 source frames per second |
| `--progress` / `--no-progress` | **on** (video) | Live build progress bar with percent, frame count and frames-per-second. Off when stderr is not a TTY |
| `--color <mode>` | `original` | Color mode for video too |
| `--audio` | **on** | Audio ikut otomatis bila sumber punya audio |
| `--no-audio` | — | Force audio off |
| `--audio-format <f>` | `mp3` | `mp3`, `m4a`, `ogg` |
| `--audio-bitrate <b>` | `128k` | Audio bitrate |
| `--anim <name>` | `scramble` | Image animation: `scramble`, `typewriter`, `rain`, `wave` |
| `--reveal <name>` | `wipe` | Video reveal: `wipe`, `dissolve`, `slide` |
| `--cell-width <px>` | 8 | Rendered cell width for PNG/SVG/GIF/MP4 |
| `--cell-height <px>` | cell-width / cell-aspect | Rendered cell height |
| `--pixel <px>` | 8 | Pixel size for dither image output |

### Runtime

| Option | Description |
| --- | --- |
| `--print`, `--stdout` | Print the result to stdout. Colors follow the color mode automatically on truecolor terminals (`COLORTERM` set) with `--color original`; plain text when piped |
| `--ansi` | Force 24-bit ANSI color output, even when piped |
| `--no-ansi` | Suppress ANSI colors when printing |
| `--no-color`, `--plain` | Alias: force plain text output |
| `--chat` | Uniform monospace block: fixed charset, 44 columns default, wrapped in triple backticks |
| `--play` | Play the generated player right after building it |
| `--title <text>` | Title used inside the HTML player |
| `--quality <n>` | Encode quality (0–100) |
| `--start <n>` | Start extracting from frame n |
| `--opacity <0..1>` | Glyph opacity for PNG rendering (default 1) |
| `--font-size <px>` | Font size for rendered output (default: derived from cell) |
| `--info` | Show charsets, palettes, methods, and the resolved font |
| `--help` | Full help text |

Environment variables read by the generated players:

| Variable | Effect |
| --- | --- |
| `GLYPHTER_FPS` | Override playback speed |
| `GLYPHTER_COLS` | Override terminal width detection |
| `GLYPHTER_FIT=off` | Disable automatic width clipping |
| `GLYPHTER_AUDIO=off` | Do not play embedded audio |

---

## Modes

### `ascii`

Each cell is sub-sampled into an N×N grid, and each candidate glyph is rasterized from the font into a coverage mask sampled the same way. The chosen character minimizes

```
score = indexDistance × brightnessWeight + meanSquaredError × (1 − brightnessWeight)
```

`indexDistance` measures how far the candidate sits from the brightness-implied position in the charset. `meanSquaredError` measures how similar the glyph's ink pattern is to the image patch. This is what makes the output look like the picture instead of a brightness ramp.

Measured tonal correlation against the source image: **0.93** at `--weight 0.3` with the `standard` charset, **0.98** with `blocks` or `shades`.

### `dither`

| Method | Character |
| --- | --- |
| `bayer2/4/8/16` | Ordered Bayer matrices, classic clean gradients |
| `bluenoise` | Hash-based noise, no visible structure |
| `halftone` | Rotated dot screen with `round`, `square`, or `diamond` dots |
| `crosshatch` | Crossing line screens, engraving-like |
| `engraving` | Horizontal line modulation |
| `stipple` | Random stippling, pen-and-ink feel |
| `threshold` | Hard two-level cut |
| `fs` | Floyd–Steinberg error diffusion with serpentine scanning |
| `atkinson` | Atkinson error diffusion, lighter mid-tones |
| `cmyk` | Four rotated CMYK screens, full color |

Measured tonal correlation: `fs` **0.999**, `bayer8` **0.997**, `atkinson` **0.997**, `bluenoise` **0.990**, `halftone` **0.990**.

### `braille`

Each character encodes a 2×4 dot grid, so a single cell carries eight pixels of information. Thresholding uses an ordered matrix, which keeps gradients smooth. Output detail is roughly four times higher than `ascii` at the same column count, at the cost of needing a braille-capable font in the terminal.

---

## Color

| Mode | Behavior |
| --- | --- |
| `original` | Per-cell average color, 24-bit truecolor |
| `palette` | Per-cell color snapped to the nearest palette entry |
| `mono` | Single foreground color, smallest output |
| `rgb` | Dither mode only: three channels dithered independently |
| `none` | Text only, no escapes |

Outputs honor the color mode everywhere: PNG, JPG, SVG, HTML, GIF, MP4, and both terminal players.

### Charsets

`standard` `blocks` `binary` `detailed` `minimal` `alphabetic` `numeric` `math` `symbols` `shades` `dots` `lines` `custom`

Any string also works: `--charset " .oO@"`.

### Palettes

`mono` `grayscale` `gameboy` `amber` `green` `ice` `sepia` `c64` `pico8` `cga` `thermal` `blueprint`

A custom palette can be passed to the library as an array of hex strings.

### Fonts

The bundled font is `assets/fonts/DejaVuSansMono.ttf` (Bitstream Vera license, see `assets/fonts/LICENSE.txt`). Override it with `--font /path/to/mono.ttf` or the `GLYPHTER_FONT` environment variable. Glyph rasterization is done in-process with `opentype.js` plus a scanline coverage pass, so no system font lookup and no canvas are involved.

---

## Audio

Audio is **automatic**. When the source video has a soundtrack, it is extracted and embedded without asking. Use `--no-audio` when you want a silent render.

For the players it is embedded into the file; for MP4/WebM it is muxed back in as AAC:

```bash
glyphter clip.mp4 -o clip.mp4          # audio included automatically
glyphter clip.mp4 -o clip.mp4 --no-audio
```

- `.js` writes the track to a temp file and plays it with `ffplay`, `mpv`, `cvlc`, or `sox`, whichever is present. If none exists, or if the machine has no audio device (`/dev/snd`), it says so on stderr and lists the temp file path instead of failing silently.
- `.sh` does the same in pure bash.
- `.html` embeds the track as a base64 blob and reveals a play button, since browsers block autoplay.
- `.mp4` / `.webm` are re-muxed: the ASCII render is encoded, then the original audio is attached as AAC 160k with `+faststart`.

Silence during playback is controlled with `GLYPHTER_AUDIO=off`. Silence at export time is controlled with `--no-audio` (CLI) or `audio: false` (library). If the source has no soundtrack, the CLI says so and writes a video-only file instead of failing.

Verified on the shipped examples:

```bash
$ ffprobe -v error -show_entries stream=codec_type,codec_name -of default=nw=1 \
    examples/output/sample-01-with-audio.mp4
codec_type=video
codec_name=h264
codec_type=audio
codec_name=aac
```

---

## Video to terminal player

```bash
glyphter clip.mp4 -c 96 --color original --audio -o play.js
node play.js          # loop
node play.js once     # play once and exit
```

The player is a single file. Every frame is stored inside it as gzip + base64, padded to a fixed `cols × rows` layout so it can be sliced without parsing. There is no companion data file.

While playing, the player detects your terminal width with `COLUMNS`, `stdout.columns`, or `tput cols` and clips the art one column short of the edge, which prevents the line wrapping that otherwise shreds the display. It prints a one-line notice when clipping happens. Set `GLYPHTER_FIT=off` to keep the original width.

The `.sh` variant is plain bash and relies only on `base64`, `gzip`, `dd`, and the shell. It works on a machine with no Node installed.

You can also feed a **folder of PNG/JPEG frames** instead of a video. That path needs no ffmpeg at all:

```bash
glyphter ./frames -c 90 -o play.sh
```

---

## 3D (WebGL)

Every glyph can be extruded into real geometry and written to a single self-contained
HTML file. Open it anywhere: orbit by dragging, zoom with the wheel or two fingers. The
font, the mesh data and the three.js runtime all live inside that one file, so it works
offline with no server and no internet connection.

The camera stays exactly where you leave it — nothing spins on its own unless you ask for
it with `--rotate`. Glyphs are shaded flat by default so the whole surface reads clearly;
add `--lit` if you want directional lighting instead. When a video carries audio, a small
`sound` pill appears in the corner and playback starts on your first interaction.

<p align="center">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/17-3d-image.png" width="49%" alt="3D default">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/21-3d-lit.png" width="49%" alt="3D lit">
</p>
<p align="center">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/20-3d-wireframe.png" width="49%" alt="3D wireframe">
  <img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/19-3d-video-poster.png" width="49%" alt="3D video poster">
</p>

<p align="center"><em>default · lit · wireframe · video frame — <a href="docs/previews/18-3d-video.mp4">3D video with audio (MP4, 5s)</a></em></p>

### Examples

```bash
# the basic case: image → interactive scene
glyphter photo.jpg --3d -o photo.3d.html

# high relief: deeper extrusion, stepped depth, denser glyphs
glyphter photo.jpg --3d --charset shades -c 100 --depth 14 --depth-mode stairs -o relief.3d.html

# flat plate look: everything at the same height, colour kept
glyphter photo.jpg --3d --depth-mode flat --depth 2 -o plate.3d.html

# monochrome neon wireframe, no interface clutter
glyphter photo.jpg --3d --wireframe --flat-color "#7dd3fc" --background "#04070f" -o wire.3d.html

# lit version with ambient + key + rim lights
glyphter photo.jpg --3d --lit --depth 12 -o lit.3d.html

# fixed camera angle, no mouse control (good for embedding or filming)
glyphter photo.jpg --3d --no-rotate --no-controls --yaw -0.5 --pitch 0.3 --fov 30 --zoom 1.2 -o fixed.3d.html

# slow showcase turntable
glyphter photo.jpg --3d --rotate 0.5 --zoom 1.05 -o turntable.3d.html

# heavy scene? trade quality for speed
glyphter photo.jpg --3d -c 70 --dpr 1 --no-inline -o light.3d.html

# video → scene that plays in the browser with its own audio
glyphter clip.mp4 --3d -o clip.3d.html

# image → 3D video MP4 with a slow orbit and a closer camera
glyphter photo.jpg --3d-mp4 --3d-yaw 30 --3d-pitch 15 --3d-zoom 1.5 --3d-orbit 0.5 -o spin.mp4

# video → 3D video MP4, one full spin with a zoom punch-in
glyphter clip.mp4 --3d-mp4 --3d-orbit 1 --3d-orbit-zoom 0.4 --frames 120 -o clip-spin.mp4

# video, tuned: fewer frames, richer charset
glyphter clip.mp4 --3d --charset shades -c 90 --sample-fps 12 -o clip-hd.3d.html

# dressed-up scene: gradient sky, floor grid, soft shadow, depth fog, gentle wave
glyphter photo.jpg --3d --charset shades -c 90 --bg-top "#0b1226" --bg-bottom "#02030a" --grid --shadow --fog 0.35 --wave 0.6 --stats --sharp -o dressed.3d.html

# living scene: the object floats and turns on its own, glyphs ripple in
glyphter photo.jpg --3d --float 0.5 --turntable 0.4 --reveal 2.5 -o alive.3d.html

# colour-graded and locked down: no pan, tight zoom range, no toolbar
glyphter photo.jpg --3d --3d-brightness 1.15 --3d-contrast 1.2 --3d-saturate 0.7 --no-pan --min-zoom 0.6 --max-zoom 2 -o graded.3d.html

# straight from a URL, image or video, no download step
glyphter https://example.com/photo.jpg --3d -o remote.3d.html
glyphter https://example.com/clip.mp4 --3d -o remote-clip.3d.html
```

`--3d` writes `.html` by default. Hand `-o` an `.mp4` or `.webm` file (or pass `--3d-mp4`) and the scene is rendered to a real video file instead, driven by `--3d-yaw`, `--3d-pitch`, `--3d-zoom` and the `--3d-orbit-*` options.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `--3d`, `--three` | off | Build the interactive 3D HTML export. Defaults to 90 columns when `-c` is not given |
| `--3d-mp4` | off | Render the 3D scene to an MP4 video (needs puppeteer + Chrome; falls back to system Chrome) |
| `--3d-size <n>` | `640` | 3D video resolution (square base, height follows the grid aspect) |
| `--3d-yaw <deg>` | `0` | Starting horizontal camera angle in degrees for 3D video |
| `--3d-pitch <deg>` | `0` | Starting vertical camera angle in degrees for 3D video |
| `--3d-zoom <n>` | `1` | Camera zoom factor for 3D video, higher is closer |
| `--3d-orbit <n>` | `0` | Full auto-rotation turns over the video (e.g. `1` = one full spin) |
| `--3d-orbit-yaw <deg>` | `0` | Extra horizontal sweep in degrees across the video |
| `--3d-orbit-pitch <deg>` | `0` | Extra vertical sweep in degrees across the video |
| `--3d-orbit-zoom <n>` | `0` | Extra zoom-in factor across the video |
| `--depth <n>` | `20` | Relief depth: how far brightness pushes glyphs in Z (thin glyphs, deep relief) |
| `--depth-mode <mode>` | `brightness` | Per-cell height: `flat`, `brightness`, `density`, `ripple`, `stairs` |
| `--depth-style <style>` | — | Quick depth scale: `flat`, `layered`, `extreme` |
| `--depth-scale <n>` | — | Extra depth multiplier |
| `--size <n>` | `1` | Glyph size inside its cell |
| `--spacing <n>` | `0.85` | Gap between cells |
| `--bevel <n>` | `0.5` | Edge bevel amount, `0` = flat edges |
| `--lit` | off | Directional lighting instead of flat shading |
| `--glow` | off | Point light in front of the scene for a soft glow |
| `--wireframe` | off | Draw edges only |
| `--flat-color <color>` | — | Force one colour for every glyph, disables per-cell colour |
| `--background <color>` | `#000000` | Scene background, any CSS colour |
| `--rotate <n>` | `0` | Turntable speed; `0` means the camera only moves when you do |
| `--no-rotate` | — | Explicitly lock auto-rotation |
| `--controls` / `--no-controls` | on | Enable or disable mouse orbit and zoom |
| `--fov <deg>` | `45` | Camera field of view |
| `--yaw <rad>` / `--pitch <rad>` | `0` / `0` | Starting camera angle, `0` faces the picture straight on |
| `--zoom <n>` | `1` | Starting zoom, higher is closer |
| `--3d-brightness <n>` | `1.2` | Scene colour lift (higher is brighter) |
| `--3d-contrast <n>` | `1` | Scene contrast |
| `--3d-saturate <n>` | `1` | Scene saturation |
| `--hud` / `--no-hud` | on | Info strip at the bottom: running frame counter, glyph count, fps and sound toggle. No control panel by default |
| `--panel` / `--no-panel` | off | Live control panel (sliders for depth, spacing, brightness, …) |
| `--pixel-ratio <n>`, `--dpr <n>` | `0` (full device) | Renderer pixel ratio cap, `0` means full device ratio for the sharpest edges |
| `--no-inline` | — | Load three.js from a CDN instead of embedding it |
| `--tone-mapping <m>` | `none` | `none`, `linear`, `reinhard`, `cineon`, `aces` |
| `--tone-exposure <n>` | `1` | Tone mapping exposure |
| `--transparent` | off | Transparent background (no scene colour) |
| `--antialias` / `--no-antialias` | on | Glyph edge anti-aliasing |
| `--shadow-map` | off | Real shadows from lights (needs `--lit`) |
| `--shadow-opacity <n>` | `0.35` | Contact shadow opacity |
| `--bg-top <color>` / `--bg-bottom <color>` | — | Gradient background, top to bottom |
| `--fog <0..1>` | `0` | Depth fog, higher is thicker |
| `--grid` / `--grid-color <color>` | off / `#3a4152` | Floor grid under the scene |
| `--shadow` | off | Soft contact shadow beneath the glyphs |
| `--wave <n>` | `0` | Surface wave amplitude, `0` is still |
| `--float <n>` | `0` | Whole object drifts up and down |
| `--turntable <n>` | `0` | Spins the object itself, not the camera |
| `--reveal <sec>` | `0` | Glyphs grow in over this many seconds |
| `--damping <0..1>` | `0.08` | How smoothly the camera settles after you let go |
| `--min-zoom <n>` / `--max-zoom <n>` | `0.35` / `4` | Zoom limits, relative to the fitted view |
| `--sharp` | off | Force the full device pixel ratio even when `--dpr` caps it |
| `--stats` | off | Show the frame rate in the corner |
| `--paused` | off | Start video scenes paused |
| `--no-pan` | — | Disable right-drag / two-finger panning |
| `--toolbar` / `--no-toolbar` | off | Show the reset / wireframe / PNG / fullscreen buttons (clean by default) |
| `--rotate-speed <n>` | `0.55` | Drag orbit speed, lower is gentler |
| `--zoom-speed <n>` | `0.8` | Wheel / pinch zoom speed |
| `--pan-speed <n>` | `0.8` | Pan speed |
| `--bloom` | off | Glowing post-process pass |
| `--bloom-strength <n>` / `--bloom-radius <n>` / `--bloom-threshold <n>` | `1.2` / `0.6` / `0.25` | Bloom intensity, spread and brightness threshold |
| `--tone-mapping <mode>` | `none` | `none`, `linear`, `reinhard`, `cineon` or `aces` filmic curve |
| `--tone-exposure <n>` | `1` | Tone mapping exposure |
| `--transparent` | off | Clear background, no scene colour |
| `--panel` / `--no-panel` | off | Show the on-page control panel (clean by default) |
| `--no-antialias` | — | Disable glyph edge anti-aliasing |
| `--shadow-map` | off | Real cast shadows from the key light (needs `--lit`) |
| `--shadow-opacity <n>` | `0.35` | Shadow catcher opacity |
| `--bevel <n>` | `0.5` | Softened glyph edges, `0` is flat |
| `--depth-style <mode>` | — | Quick relief presets: `flat`, `layered` (×1) or `extreme` (×3) |
| `--depth-scale <n>` | `1` | Extra relief multiplier on top of `--depth` |
| `--frames <n>` | 120 (3D video), all (plain) | Video frames to keep. 3D video renders max 120 by default — pass `--frames` for more (max 3000) |
| `--sample-fps <n>` | `12` | Video sampling rate for 3D scenes |
| `--weight <0..1>` / `--mapping <n>` | `0` / `0.45` (video) | ASCII matching: brightness weight and lift for dark clips |

### Controls

| Gesture | Action |
| --- | --- |
| Drag | Orbit around the scene |
| Right-drag, or drag with `Shift` | Pan |
| Mouse wheel, or pinch two fingers | Zoom |
| Two-finger drag | Pan |
| Double-click | Reset the view |
| Arrow keys | Orbit step by step |
| `+` / `-` | Zoom in / out |
| `R` | Reset view |
| `W` | Toggle wireframe |
| `F` | Fullscreen |
| `S` | Save a PNG snapshot |
| `Space` | Pause / resume video |

Movement eases to a stop, and auto-rotation pauses while you are dragging, so the camera never fights your hand. Zoom is clamped between `--min-zoom` and `--max-zoom`.

### Driving the scene from code

Every generated page puts a small API on `window.glyphter`, which is handy for
screenshots, recordings, tests, or embedding the scene in another app:

| Call | Returns |
| --- | --- |
| `glyphter.stats()` | `{ placed, meshes, glyphs, triangles, frame, count }` |
| `glyphter.pause(true)` | freezes the animation loop, `false` resumes |
| `glyphter.reset()` | returns the camera to its starting view |
| `glyphter.snapshot()` | downloads the current frame as a PNG |
| `glyphter.fullscreen()` | toggles fullscreen |
| `glyphter.wireframe()` | toggles wireframe rendering |
| `glyphter.options` | the live configuration object |
| `glyphter.setOption(key, value)` | changes one option at runtime, e.g. `setOption("fog", 0.5)` |
| `glyphter.seek(index)` | jumps to an exact video frame and renders it |
| `glyphter.seek(index, { yaw, pitch })` | same, with a camera angle for that frame |
| `glyphter.setView({ yaw, pitch, distance, fit })` | place the camera |
| `glyphter.fitDistance()` | camera distance that frames the whole scene |
| `glyphter.frame(t)` | set the orbit angle directly and render once |

```js
// screenshot every 10th frame of a 3D video, deterministically
const page = await browser.newPage();
await page.goto("file:///tmp/clip.3d.html");
await page.waitForFunction("window.__ready === true");
const count = await page.evaluate(() => window.glyphter.stats().count);
for (let i = 0; i < count; i += 10) {
  await page.evaluate((idx) => window.glyphter.seek(idx, { yaw: -0.4, pitch: 0.25 }), i);
  await page.screenshot({ path: `frame-${i}.png` });
}
```

### From the library

```js
// CommonJS
const glyphter = require("glyphter");

// ESM
import glyphter from "glyphter";
```

```js
const art = await glyphter.convert("photo.jpg", { cols: 110, charset: "shades" });

// simple: save the art straight to a 3D scene
glyphter.save(art, "photo.3d.html", { three: true });

// tuned
glyphter.save(art, "relief.3d.html", {
  three: true,
  depth: 12,
  depthMode: "stairs",
  lit: true,
  background: "#000000",
  yaw: -0.5,
  pitch: 0.3,
  zoom: 1.15,
});

// lower level: build the scene and the HTML yourself, no file needed
const built = glyphter.toThree(art, { depthMode: "density", three: true });
built.scene.instances.length;   // how many glyphs
built.html;                     // the full HTML document as a string

// or write the file and get the HTML back at the same time
const html = glyphter.three.write("photo.jpg", art, { three: true, wireframe: true });

// raw data, no filesystem: build the scene yourself
const scene = glyphter.three.sceneInstances(art, { depthMode: "density" });
const page = glyphter.three.htmlDocument(
  scene,
  glyphter.three.buildTypeface(undefined, ["#", "█", "░"]),
  { three: true, flatColor: "#9ad5ff", hud: false }
);

// video: same options, and the audio track rides along
const clip = await glyphter.convertVideo("clip.mp4", { cols: 90, sampleFps: 12 });
glyphter.saveVideo(clip, "clip.3d.html", { three: true, depth: 10 });
```

Because the input layer accepts buffers, URLs and streams, nothing has to touch the disk
before it becomes a scene:

```js
import glyphter from "glyphter";

const art = await glyphter.convertAsync("https://example.com/photo.jpg", { cols: 100 });
glyphter.save(art, "remote.3d.html", { three: true, depthMode: "stairs" });

const buf = await fs.promises.readFile("photo.jpg");
const fromBuffer = glyphter(buf, { cols: 90, charset: "shades" });
glyphter.save(fromBuffer, "buffer.3d.html", { three: true });
```

### Notes

- The HTML file is fully self-contained unless you pass `--no-inline`.
- Flat shading is the default because it keeps every glyph legible; `--lit` adds depth
  cues but darkens the faces turned away from the light.
- Large videos make large files: `--frames` and `--sample-fps` are the two dials that
  matter most. Without `--frames`, every source frame is kept, so a 33-second clip at
  12 fps and `-c 80` lands around 5 MB including audio.
- Nothing is uploaded anywhere. The file is generated locally and opened locally.

## Library usage

The API is identical in every runtime. The only difference is how you bring it into scope.

### Importing

<table>
<tr><th>CommonJS</th><th>ESM</th><th>TypeScript</th></tr>
<tr><td>

```js
const glyphter = require("glyphter");
```

</td><td>

```js
import glyphter from "glyphter";
```

</td><td>

```ts
import glyphter from "glyphter";
```

</td></tr>
</table>

Named imports work the same way in ESM and TypeScript:

```js
import { convert, toText, save, presets } from "glyphter";
```

Everything below this point is runtime-agnostic: copy any snippet and it works in CJS, ESM, and TypeScript without changes.

### Two calling styles

`glyphter` is callable, so `glyphter(input, options)` and `glyphter.convert(input, options)` are the same call. Use whichever reads better; the returned object is identical.

```js
const a = glyphter("photo.jpg", { cols: 100 });
const b = glyphter.convert("photo.jpg", { cols: 100 });
```

Calling with no arguments returns engine information instead of a conversion:

```js
glyphter();          // { modes, moods, charsets, palettes, ditherMethods, font }
```

### Input types

### Video input types

`convert` accepts any of these. Detection is automatic, so you do not pass a flag.

| Input | Example |
| --- | --- |
| Local path | `glyphter("./photo.jpg")` |
| `Buffer` | `glyphter(fs.readFileSync("photo.jpg"))` |
| `Uint8Array` | `glyphter(new Uint8Array(bytes))` |
| `ArrayBuffer` | `glyphter(arrayBuffer)` |
| Base64 string | `glyphter(base64String)` |
| Data URL | `glyphter("data:image/jpeg;base64,...")` |
| Stream / async iterable | `await glyphter.convertAsync(fs.createReadStream("photo.jpg"))` |
| HTTP(S) URL | `await glyphter.convertAsync("https://example.com/photo.jpg")` |

Remote URLs and streams are asynchronous, so they go through `convertAsync`. The synchronous `convert` refuses them with a message that says exactly what to use instead:

```js
// async inputs
const grid = await glyphter.convertAsync("https://example.com/photo.jpg", { cols: 120 });
const grid2 = await glyphter.convertAsync(fs.createReadStream("photo.jpg"), { cols: 120 });
const grid3 = await glyphter.async(remoteUrl, { cols: 120 });   // same function

// synchronous inputs
const grid4 = glyphter.convert(Buffer.from(bytes), { cols: 120 });
```

Remote fetching is guarded: 30 second timeout, 32 MB size limit, redirects followed, and a clear error if the server returns a non-2xx status. Pass `{ allowRemote: false, timeout, maxBytes }` to control it.

```js
try {
  const grid = await glyphter.convertAsync(url);
} catch (error) {
  console.error(error.message);   // "Gagal mengunduh ...: URL mengembalikan HTTP 404."
}
```

WebP and GIF are not decoded by the built-in decoders. Convert them first, or feed PNG/JPEG.

### Video input types

`convertVideo` takes the same shapes, so a remote clip or a buffer in memory works as well as a file on disk.

| Input | Example |
| --- | --- |
| Local path | `await glyphter.convertVideo("clip.mp4")` |
| HTTP(S) URL | `await glyphter.convertVideo("https://example.com/clip.mp4")` |
| `Buffer` | `await glyphter.convertVideo(fs.readFileSync("clip.mp4"))` |
| `Uint8Array` | `await glyphter.convertVideo(new Uint8Array(bytes))` |
| Data URI | `await glyphter.convertVideo("data:video/mp4;base64,...")` |
| `Readable` stream | `await glyphter.convertVideo(fs.createReadStream("clip.mp4"))` |

The container is read from the first bytes of the payload, so an unnamed buffer still lands with the right format. MP4, WebM, MOV, GIF and AVI are recognised.

```js
const clip = await glyphter.convertVideo("https://example.com/holiday.mp4", {
  cols: 100,
  frames: 240,
  sampleFps: 12,
});

clip.mode;            // "video"
clip.frames.length;   // 240
clip.audio.base64;    // mp3 track, embedded automatically

await glyphter.saveVideo(clip, "holiday.3d.html", { three: true });
```

The audio track is pulled out for remote and buffered sources too, so a clip from a URL plays with sound. Pass `{ audio: false }` when you only want the frames.

Remote and buffered input is written to a scratch file while ffmpeg runs and removed when decoding finishes, failures included, so a long batch leaves nothing behind in `/tmp`. `convertVideo` also works on a folder of images, and on a list of paths:

```js
await glyphter.convertVideo("./frames/", { cols: 80 });
await glyphter.convertVideo(["a.png", "b.png", "c.png"], { cols: 80 });
```

### Converting an image

```js
const grid = glyphter.convert("photo.jpg", {
  cols: 120,          // characters per row
  charset: "blocks",  // or "detailed", "standard", any custom string
  weight: 0.35,       // 0 = brightness ramp, 1 = pure glyph shape matching
  colorMode: "original",
});

console.log(glyphter.toText(grid));          // plain text
console.log(glyphter.toAnsi(grid));          // truecolor ANSI
glyphter.save(grid, "art.png", { cellWidth: 8 });
glyphter.save(grid, "art.svg", { cellWidth: 10 });
glyphter.save(grid, "art.txt");
```

### Rendering to a buffer instead of a file

`toImage` returns raw RGBA. Encode it yourself if you want to stream the result somewhere:

```js
const raw = glyphter.toImage(grid, { cellWidth: 8, cellHeight: 16 });
const png = glyphter.image.toPNGBuffer(raw);
const jpg = glyphter.image.toJPEGBuffer(raw, 90);

res.setHeader("content-type", "image/png");
res.end(png);
```

### Dithering and braille

```js
const mono = glyphter.convert("photo.jpg", {
  mode: "dither",
  method: "halftone",     // bayer2/4/8/16, bluenoise, crosshatch, engraving,
                          // stipple, threshold, fs, atkinson, cmyk
  levels: 4,
  colorMode: "palette",
  palette: "gameboy",
});

glyphter.save(mono, "dither.png", { pixel: 6 });

const dots = glyphter.convert("photo.jpg", { mode: "braille", cols: 110 });
glyphter.save(dots, "braille.txt");
```

### Post-processing

```js
const styled = glyphter.convert("photo.jpg", {
  cols: 140,
  mood: "neon",
  effects: {
    bloom: { enabled: true, threshold: 0.25, intensity: 1.2, radius: 8 },
    scanlines: { enabled: true, opacity: 0.12, spacing: 3 },
    vignette: { enabled: true, intensity: 0.5, radius: 0.4 },
    grain: { enabled: true, intensity: 20, size: 1 },
    chromatic: { enabled: true, offset: 2 },
    phosphor: { enabled: true, color: "#00ff66", intensity: 0.5 },
    crtCurve: { enabled: true, amount: 0.1 },
  },
});

glyphter.save(styled, "styled.png", { cellWidth: 8 });
```

### Animation and terminal players

```js
// animated GIF, no ffmpeg needed
glyphter.save(grid, "anim.gif", { reveal: "dissolve", frames: 30, fps: 14 });

// self-contained terminal player
glyphter.save(grid, "play.js", { anim: "scramble" });      // node play.js
glyphter.save(grid, "play.sh", { anim: "rain" });          // bash play.sh
glyphter.save(grid, "play.html", { anim: "wave" });        // open in a browser
```

### Video from code

Audio is automatic. If the clip has a soundtrack it is embedded, no flag required.

```js
const data = await glyphter.convertVideo("clip.mp4", {
  cols: 96,
  frames: 120,
  sampleFps: 10,
  colorMode: "original",
  progress: true, // live build progress (percent + frames-per-second)
  onProgress: ({ current, total, percent, fps }) => {
    console.log(`frame ${current}/${total} · ${percent}% · ${fps.toFixed(1)} fps`);
  },
});

glyphter.saveVideo(data, "play.js", {
  fps: 10,
  colors: data.colors,
  audio: data.audio,
});

await glyphter.video.toVideoFile("clip.mp4", "clip.gif", { cols: 96, frames: 40 });
await glyphter.video.toVideoFile("clip.mp4", "clip.mp4", { cols: 96, frames: 40 });
```

A folder of PNG/JPEG frames works as a video source without ffmpeg:

```js
const data = await glyphter.convertVideo("./frames", { cols: 90 });
```

### Errors

All errors are plain `Error` objects with a message that names the cause.

```js
try {
  glyphter.convert("missing.png");
} catch (error) {
  // "Berkas tidak ditemukan: missing.png"
}

try {
  glyphter.convert(Buffer.from("not an image"));
} catch (error) {
  // "Isi berkas bukan gambar PNG/JPEG yang valid (12 byte)."
}
```

### Video from code

```js
const glyphter = require("glyphter");

(async () => {
  const data = await glyphter.convertVideo("clip.mp4", {
    cols: 96,
    frames: 120,
    sampleFps: 10,
    colorMode: "original",
    audio: true,
  });

  glyphter.saveVideo(data, "play.js", { fps: 10, colors: data.colors, audio: data.audio });
  await glyphter.video.toVideoFile("clip.mp4", "ascii.gif", { cols: 96, frames: 60 });
})();
```

---

## API reference

### `convert(input, options)`

`input` is a file path or a `Buffer`. Returns a grid object whose shape depends on `options.mode`.

- ASCII: `cols`, `rows`, `chars`, `indices`, `brightness`, `colors`, `options`
- Dither: `cols`, `rows`, `method`, `levels`, `indices`, `colors`, `palette`, `ramp`
- Braille: `cols`, `rows`, `bits`, `colors`, plus `dotCols` / `dotRows`

`indices` holds the character index per cell, `colors` holds RGB triples (three bytes per cell), and `bits` holds the braille dot mask.

### `toText(result)` / `toAnsi(result)`

`toText` returns plain characters. `toAnsi` returns the same grid wrapped in 24-bit color escapes.

### `toImage(result, options)` / `toSVG(result, options)`

`toImage` returns `{ width, height, data }` where `data` is RGBA. Pass it to `image.savePNG` or `image.saveJPEG`. `toSVG` returns a string.

### `save(result, file, options)`

Picks a writer based on the extension: `.txt` `.ansi` `.png` `.jpg` `.svg` `.html` `.js` `.sh` `.json` `.gif` `.mp4` `.webm`. Returns the written path.

### `convertVideo(input, options)` and `saveVideo(data, file, options)`

`convertVideo` reads a video, a folder of images, or an array of image paths and returns `{ cols, rows, fps, frames, colors, audio }`. Each entry in `frames` is a flat string of `cols × rows` characters; each entry in `colors` is a `Uint8Array` of `cols × rows × 3` bytes. `saveVideo` writes a `.js`, `.sh`, or `.html` player from that data.

### `video`

`probe(file)` returns `{ width, height, fps, duration, frames, codec, hasAudio, audioCodec }`. `listImageFiles(dir)` and `framesFromImages(files, options)` handle image sequences. `attachAudio`, `extractAudio`, and `muxAudio` cover the audio pipeline. `toVideoFile(input, output, options)` writes a GIF or an MP4/WebM.

### `image`

Low-level helpers: `load`, `create`, `resize`, `grayscale`, `applyAdjustments`, `boxBlur`, `sharpen`, `edgeEnhance`, `quantize`, `savePNG`, `saveJPEG`, `encodeGIF`, `saveGIF`, `parseColor`, `toHex`.

### `info()`

Returns the resolved font path along with every available mode, mood, charset, palette, and dither method.

### `presets`

Exposes `charsets`, `palettes`, `ditherMethods`, and the Bayer `matrices` if you want to build on them.

---

## Examples

Two clips in `examples/input/` are used as fixtures. One is a wide-screen clip, the other is a vertical clip.

![charsets](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/01-charsets.png)

![ascii vs braille](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/02-ascii-vs-braille.png)

![dither methods](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/03-dither-methods.png)

![palettes](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/04-palettes.png)

![moods](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/05-moods.png)

![effects](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/06-effects.png)

![color modes](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/07-color-modes.png)

![image animation](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/08-image-animation.gif)

![terminal player screenshot](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/09-terminal-player.png)

![output formats](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/10-output-formats.png)

![video sample 01](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/11-video-sample-01.gif)

![video sample 02](https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/12-video-sample-02.gif)

### Video with audio (MP4)

These are the video exports. Each one is an ASCII render of the source clip with the **original soundtrack re-muxed in as AAC**. Audio is carried automatically whenever the source clip has it.

GitHub does not render embedded video players in READMEs, so the animations below are looping GIFs. The MP4 files, with the original audio track, are linked underneath each one.

<table>
<tr>
<td width="50%" align="center">

**sample-01 · truecolor + audio**

<img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/11-video-sample-01.gif" width="380">

[▶ MP4 with audio](examples/output/sample-01-with-audio.mp4)

`glyphter clip.mp4 -c 84 --frames 48 --sample-fps 8 -o clip.mp4`

</td>
<td width="50%" align="center">

**sample-02 · gameboy palette + audio**

<img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/12-video-sample-02.gif" width="380">

[▶ MP4 with audio](examples/output/sample-02-with-audio.mp4)

`glyphter clip.mp4 -c 88 -p gameboy -o clip.mp4`

</td>
</tr>
</table>

### Recorded terminal playback

Captured frame by frame from the generated players, with the source audio track muxed in. The GIF loops on GitHub; the MP4 links carry the audio.

<table>
<tr>
<td width="50%" align="center">

**sample-01 player running**

<img src="https://raw.githubusercontent.com/TermaiCC/Glyphter/main/docs/previews/13-terminal-recording-sample-01.gif" width="380">

[▶ MP4](docs/previews/13-terminal-recording-sample-01.mp4)

</td>
<td width="50%" align="center">

**sample-02 player running**

[▶ MP4](docs/previews/14-terminal-recording-sample-02.mp4)

</td>
</tr>
</table>

Direct downloads:
[sample-01](examples/output/sample-01-with-audio.mp4) ·
[sample-02](examples/output/sample-02-with-audio.mp4) ·
[terminal recording 01](docs/previews/13-terminal-recording-sample-01.mp4) ·
[terminal recording 02](docs/previews/14-terminal-recording-sample-02.mp4)

### Audio pipeline

`--audio` does three things, depending on the output:

| Output | What happens |
| --- | --- |
| `.mp4` / `.webm` | Frames are encoded, then the source track is attached as **AAC 160k** with `+faststart` (automatic) |
| `.js` | The track is embedded as base64 and played through `ffplay`, `mpv`, `cvlc`, or `sox` |
| `.sh` | Same, in pure bash |
| `.html` | Embedded as a blob with a play button, since browsers block autoplay |
| `.gif` | No audio (GIF has no audio track) |

Verify the mux yourself:

```bash
ffprobe -v error -show_entries stream=codec_type,codec_name \
  -of default=nw=1 examples/output/sample-01-with-audio.mp4
# codec_name=h264  codec_type=video
# codec_name=aac   codec_type=audio
```

If the machine has no audio device, the players say so instead of failing silently:

```
glyphter: perangkat audio tidak tersedia, suara tidak keluar. Berkas audio: /tmp/glyphter-player-18422.mp3
```

Regenerate the whole gallery with:

```bash
node docs/build-gallery.js
node docs/record-terminal.js
```

### Input

| File | Specification |
| --- | --- |
| `examples/input/sample-01.mp4` | 768×576, 30 fps, 34.6 s, AAC audio |
| `examples/input/sample-02.mp4` | 576×1024, 30 fps, 47.8 s, AAC audio |
| `examples/input/sample-01.jpg` | First-frame still of sample 01 |
| `examples/input/sample-02.jpg` | First-frame still of sample 02 |

### Output

Regenerate everything with:

```bash
node examples/build.js
```

| File | Size | What it shows |
| --- | --- | --- |
| `sample-01-still.txt` | 8.3 KB | 150-column ASCII still, `neon` mood |
| `sample-01-still.png` | 389 KB | Same grid rendered to pixels |
| `sample-01-still.svg` | 824 KB | Vector version, color runs as `<text>` |
| `sample-01-player.js` | 1.04 MB | Node player, truecolor + embedded audio |
| `sample-01-player.sh` | 1.25 MB | Bash player, same frames, no Node needed |
| `sample-01-player.html` | 1.04 MB | Browser player with a play button |
| `sample-01.gif` | 459 KB | 40-frame GIF, pure JS encoder |
| `sample-01-with-audio.mp4` | 333 KB | MP4 render with the source audio muxed in |
| `sample-02-still.txt` | 37.6 KB | 120-column dither still (halftone, gameboy) |
| `sample-02-still.png` | 8.9 KB | Palette-locked dither render |
| `sample-02-player.js` | — | Gameboy-palette player |
| `sample-02-with-audio.mp4` | — | Vertical clip, MP4 with audio |

### Reproducing one of them

```bash
# still image
glyphter examples/input/sample-01.jpg -c 150 --mood neon -o still.png

# terminal player with color and audio
glyphter examples/input/sample-01.mp4 -c 84 --frames 48 --sample-fps 8 \
  --color original --audio -o player.js

# palette-locked dither
glyphter examples/input/sample-02.jpg -m dither --method halftone \
  -p gameboy --levels 4 -c 120 -o dither.png

# GIF (no ffmpeg required)
glyphter examples/input/sample-01.mp4 -c 84 --frames 40 --sample-fps 8 -o clip.gif

# MP4 with the original soundtrack
glyphter examples/input/sample-01.mp4 -c 84 --frames 48 --sample-fps 8 --audio -o clip.mp4
```

### Terminal player output

```
............................:-==+*#*+=:................................
.......................:=*#%@@@@@@@@@@%#*=:....................:--=++*#
..................:=#%@@@@@@@@@@@@@@@@@@@@@%*=:..........:-+#%@@@@@@@@@
..............:=%@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@#=:..:=#@@@@@@@@@@@@@@@
...........-#@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@%@@@@@@@@@@@@@@@@@@
```

---

## How it works

1. **Decode.** PNG through `pngjs`, JPEG through `jpeg-js`, both straight to RGBA. Alpha is preserved but not used for luminance.
2. **Downscale.** An area-average resize brings the image to the sampling resolution. Working at cell resolution rather than full resolution is what keeps the whole pipeline in the millisecond range.
3. **Adjust.** Brightness, contrast, gamma, saturation, and hue run in a single pass. Blur, unsharp mask, Sobel edges, and quantization are optional follow-ups.
4. **Analyze.** ASCII mode sub-samples each cell and scores it against rasterized glyph masks. Dither mode thresholds against the chosen matrix or diffuses error to neighbours. Braille mode thresholds a 2×4 dot grid per cell.
5. **Render.** Glyph masks are composited onto an RGBA buffer, or emitted as styled text for SVG and HTML.
6. **Encode.** PNG and JPEG through `pngjs` and `jpeg-js`. GIF through `gifenc` with a shared palette. MP4 and WebM through ffmpeg when it is available.

The glyph masks are cached per font, character, and cell size, so repeated conversions of the same size reuse the rasterization.

---

## Performance

Measured on a single core of a shared Linux server, 120-column output:

| Task | Time |
| --- | --- |
| ASCII analysis, 100 columns | ~150 ms |
| ASCII analysis, 240 columns | ~320 ms |
| Glyph blit to 2400×1180 PNG | ~46 ms |
| Dither, 200 columns | ~175 ms |
| Braille, 120 columns | ~330 ms |
| GIF encode, 40 frames at 420×320 | ~700 ms |

Peak memory for a 240-column conversion sits around 110 MB. Columns are capped at 1000 in the library to keep that bound.

---

## Requirements

Everything runs on plain Node.js — there is no native add-on and no build step, so the
same install works on a laptop, a VPS, or an Android device under Termux.

| Need | When | Install |
| --- | --- | --- |
| Node.js 16+ | always | `pkg install nodejs` (Termux), `apt install nodejs`, or nvm |
| ffmpeg + ffprobe | video input only | `pkg install ffmpeg` (Termux), `apt install ffmpeg`, `brew install ffmpeg` |
| Any modern browser | opening `.html`, `.3d.html`, or the terminal player | already there |

### Termux

```bash
pkg update && pkg install nodejs ffmpeg
npm install -g glyphter

glyphter photo.jpg -o art.txt
glyphter clip.mp4 -o player.html
glyphter photo.jpg --3d -o scene.3d.html
```

A few notes for phone-only setups:

- Still images, dither, braille, SVG, PNG, GIF, chat and 3D output need **only Node.js**.
- `ffmpeg`/`ffprobe` are used exclusively for video input and for MP4 output. If they are
  missing, glyphter says so instead of failing silently.
- For very large videos on a phone, lower the work with `-c 60 --frames 90 --sample-fps 10`.
- Columns are what really matter for legibility: `-c 100` and up is comfortable in Termux,
  while WhatsApp and similar chat apps look best around `-c 44 --chat`.
- If the terminal garbles colors, add `--plain` (also aliased as `--no-color`) for pure
  monochrome text.

### Requirements

- Node.js 16 or newer.
- Dependencies: `opentype.js`, `pngjs`, `jpeg-js`, `gifenc`. All pure JavaScript.
- The font is bundled, so no system font installation is needed.
- `ffmpeg` and `ffprobe` are optional. They are needed only to read video files and to write MP4/WebM. Without them, images, image folders, GIF, PNG, SVG, HTML, text, and both terminal players still work, and the error messages say exactly what is missing.

---

## Development

```bash
npm test                       # run the test suite
node examples/build.js         # regenerate the example outputs
glyphter --info                # inspect the engine
```

---

## License

MIT. See [LICENSE](LICENSE).

The bundled DejaVu Sans Mono font is distributed under the Bitstream Vera license; see [assets/fonts/LICENSE.txt](assets/fonts/LICENSE.txt).