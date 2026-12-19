# 1.1.20

### Changed

- 3D video render defaults to 120 frames when `--frames` is not given (rendering every source frame through WebGL software rendering is impractically slow). Pass `--frames` for more.
- 3D video frames are captured as JPEG instead of PNG (faster, smaller).
- 3D video viewport follows the grid aspect ratio, rounded to even dimensions, so the output matches the source shape.

### Fixed

- 3D video encoding failed on odd heights ("Nothing was written into output file") — frames are now scaled to even dimensions during encoding.

# 1.1.19

### Fixed

- `--invert` was accepted in the help text but rejected by the parser ("Opsi tidak dikenal") — the flag was registered under the wrong key.
- `--controls` (positive form) was not registered; only `--no-controls` worked.
- `--antialias` (positive form) was not registered; only `--no-antialias` worked.

### Changed

- CLI help now documents every registered option with its default: dither methods, dot shapes, effect sub-options (grain/scanlines/vignette/chromatic/phosphor/CRT), audio flags, runtime flags (`--quality`, `--start`, `--opacity`, `--font-size`), and all 3D camera/scene options.
- README options tables expanded to match: image adjustments with ranges, video/animation flags, runtime flags, and the full 3D option list.
- README "Plain text vs ANSI" now shows how to save colored output to a file (`.ansi`) and replay it with `cat`.

# 1.1.18

### Changed

- Default 3D brightness lowered to 1.2 (1.35 was too hot).
- `--3d` / `--3d-mp4` defaults to 90 columns when `-c` is not given.

# 1.1.17

### Changed

- Default 3D relief depth raised to 20 and default 3D brightness raised to 1.35 for a punchier relief.
- `--3d` / `--3d-mp4` defaults to 70 columns when `-c` is not given.
- 3D video output now matches the grid aspect ratio instead of forcing a square canvas.

### Fixed

- `to3DVideoFile` accepts prebuilt frame data, so `--3d` video export no longer analyses the video twice (the duplicated progress bar).
- 3D video export now falls back to system Chrome (`/usr/bin/google-chrome`, chromium) when the bundled puppeteer browser is missing, instead of failing with a misleading install hint.

# 1.1.16

### Fixed

- `--print` now prints ANSI colors automatically when the terminal supports truecolor (COLORTERM set) and the color mode is not mono/none. Previously `--print` always stripped colors even with `--color original`, so output looked plain white. `--ansi` still forces colors on, and piping to a file still writes plain text.

# 1.1.15

### Changed

- Default `cellAspect` restored to `0.5` (the value used up to 1.1.5). Terminal, text and video output are proportional to the input again — 1.1.10/1.1.11 shipped `0.85`, which made text and terminal output stretch vertically. Pass `--cell-aspect` to override.

# 1.1.14

Bugfixes untuk rasio output dan encoder video.

### Fixed

- **Video output ratio**: video/GIF output now matches the input aspect ratio. The frame renderer used a 1:2 cell ratio while the grid is computed with `cellAspect` 0.85, which stretched videos to twice their proper height. Cell height is now derived from `cellAspect`, consistent with PNG export.
- **MP4/WebM encoding failure**: libx264 with `yuv420p` requires even dimensions, and the corrected cell height can produce odd heights (e.g. 1017), which made ffmpeg fail with "Nothing was written into output file". Frames are now scaled to even dimensions during encoding.
- **Double generate**: `toVideoFile` accepts prebuilt frame data from `convertVideo`, so the CLI no longer analyses the video twice (the duplicated progress bar).
- **`--3d` with `.mp4` output**: `glyphter input.mp4 --3d -o out.mp4` now renders a 3D MP4 video instead of silently rewriting the extension to `.html`. Use `--3d-mp4` or just give the output an `.mp4`/`.webm` extension.
- `renderColorFrame` is now exported from the video module.

### Changed

- Default 3D relief depth reduced from 45 to 22 for a more subtle extrusion.

# 1.1.13

### Added

- Live build progress for video and frame-sequence conversion. The CLI shows a progress bar with percent, frame count and frames-per-second by default (off when stderr is not a TTY, disable with `--no-progress`). The module API accepts `progress: true` and an `onProgress` callback with `{ current, total, percent, fps, elapsed }`.

# 1.1.10

### Changed

- Default 3D depth raised to 45 so the relief reads thick from the side.

# 1.1.9

The 3D scene now rotates around the true centre of the relief, and the default depth is deeper.

### Fixed

- The orbit pivot was offset along Z by half the relief depth, so rotating felt like the scene swung around a point in front of it. Glyph depth is now centred on the bounding box, so orbit, auto-rotate and reset all turn around the middle of the picture.
- Static image scenes and video scenes now share the same centred depth placement.

### Changed

- Default 3D depth raised to 45 so the relief reads thick from the side.

# 1.1.8

The info strip is back on by default, and the 3D defaults are deeper and brighter.

### Changed

- The bottom info strip (running frame counter, glyph count, fps, sound toggle) now shows by default. Use `--no-hud` to hide it. The control panel stays off by default.
- Default 3D depth raised to 16 and brightness to 1.12, so relief reads deeper and dark sources stay visible.

# 1.1.7

Colour grading no longer crushes dark sources to black.

### Fixed

- Brightness lift now runs before contrast, so dark clips keep their colour instead of clamping to zero. Use `--3d-brightness` above 1 for a stronger lift on dark sources.

# 1.1.6

The 3D scene now stands upright and rotates around its centre, with a calmer camera and a richer page.

### Fixed

- Image scenes were upside down and orbited around a corner. Glyph positions are now centred on the origin with the top row at the top, so orbiting, auto-rotate and reset all pivot on the middle of the picture.
- Glyph shapes were mirrored vertically. Each character now renders the right way up.
- Video scenes used a different depth scale than image scenes. Both now share the same `--depth` scaling.
- The video decoder was called but never defined, which broke 3D video pages. It is now included.
- Video frames were indexed as if they were nested arrays, so 3D video meshes were never created. Frame offsets are now computed correctly.
- Video conversion silently capped at 200 frames. Without `--frames`, every source frame is now kept (up to 3000).

### Added

- `--bloom`, `--bloom-strength`, `--bloom-radius` and `--bloom-threshold` for a glowing post-processed look.
- `--tone-mapping` (`none`, `linear`, `reinhard`, `cineon`, `aces`) with `--tone-exposure`.
- `--shadow-map` with `--shadow-opacity` for real cast shadows, and `--bevel` for softened glyph edges.
- `--transparent` for a clear background, `--no-antialias`, and `--depth-style` / `--depth-scale` quick depth controls.
- `--panel`, `--toolbar` and `--hud` opt back into the on-page controls when you want them. Pages are clean by default.
- `--rotate-speed`, `--zoom-speed` and `--pan-speed` so the camera can be made as gentle or as lively as you like. Defaults are calmer than before.

### Changed

- Default damping is softer (0.08) and default drag speed is gentler, so the scene no longer jumps away under your hand.
- Relief is deeper by default: glyphs stay thin while their brightness pushes them far in Z, so the picture reads as a textured relief from the side instead of a flat sheet. A light bevel is on by default for softer edges.
- Video ASCII mapping is lifted by default so dark clips use the full glyph ramp instead of collapsing to dots.

# 1.1.5

Same as 1.1.4, with the OrbitControls bundle actually included in the package.

# 1.1.4

The 3D page now moves the way the big viewers do.

### Changed

- Camera controls are the standard OrbitControls from three.js, embedded in the file so pages still work offline. Dragging, panning and pinch zoom are damped and clamped, and auto-rotation pauses while you hold the scene.
- Colours are written in sRGB, so the scene looks like the source image instead of washed out. `--sharp` still renders at the full device pixel ratio.

### Added

- Double-click resets the view, and the keyboard shortcuts (arrows, +/-, R, W, F, S, space) work alongside the mouse and touch controls.

# 1.1.3

The 3D page is easier to move around and has more ways to look.

### Fixed

- Dragging no longer fights the camera. Auto-rotate now pauses while you drag and resumes after, instead of overwriting your position every frame.
- Zoom is smooth and clamped, and the view eases to a stop instead of snapping.

### Added

- Full pointer controls: drag to orbit, right-drag or two fingers to pan, wheel or pinch to zoom, double-click to reset. Keyboard works too (arrows, +/-, R, W, F, S, space).
- `--sharp` renders at the device pixel ratio so glyphs stay crisp when you zoom right in, and `--dpr` sets the cap.
- Gradient background with `--bg-top` / `--bg-bottom`, depth fog with `--fog`, a floor grid with `--grid`, and a soft contact shadow with `--shadow`.
- Motion: `--wave`, `--float`, `--turntable`, `--reveal`, and `--paused` for video.
- Colour grading for the 3D scene: `--3d-brightness`, `--3d-contrast`, `--3d-saturate`.
- `--stats` shows the frame rate, and a small toolbar (reset, wireframe, PNG snapshot, fullscreen) can be hidden with `--no-toolbar`.
- Camera limits with `--min-zoom` / `--max-zoom`, `--damping` for how smoothly the view settles, and `--no-pan` to disable panning.
- `window.glyphter` gains `reset()`, `snapshot()`, `fullscreen()`, `wireframe()`, `setOption()`, and `options`.

# 1.1.2

Video input now accepts the same shapes as image input.

### Added

- `convertVideo()` takes a URL, a `Buffer`, a `Uint8Array`, a `Readable` stream, or a `data:` URI, not just a local path. The CLI already worked this way; the library now matches it.
- Format detection from the first bytes of the payload, so an unnamed buffer still lands with the right container.
- The audio track is embedded for remote and buffered sources too, instead of only for local files.

### Changed

- `video.materializeInput()` is exported for anyone who wants the download-and-cleanup step on its own.
- Temporary files created for remote or buffered input are always removed, including when decoding fails.

# 1.1.1

Dials for the 3D export, and a calmer default camera.

### Added

- `--lit` for directional lighting; flat shading stays the default so every glyph stays readable.
- `--flat-color` to force a single colour across the whole scene.
- `--fov`, `--yaw`, `--pitch`, `--zoom` to control the camera.
- `--no-hud` (and `--no-color` as another alias for plain output), `--dpr` as a short form of `--pixel-ratio`.
- CLI input straight from a URL: `glyphter https://example.com/photo.jpg --3d -o scene.3d.html`.

### Changed

- Rotation no longer happens by default — the camera only moves when you move it. Use `--rotate` for a turntable.
- The play overlay is gone. A small `sound` pill toggles audio, and playback unlocks on first interaction.
- `engines.node` is now declared so installs fail loudly instead of quietly on old runtimes.

# 1.1.0

Interactive 3D export, plus a couple of things that were missing around it.

### Added

- `--3d` (alias `--three`): extrude every character into real geometry and write a single
  self-contained HTML scene. Works for images and for videos, and the font plus the
  three.js runtime travel inside the file, so it runs offline.
- Extrusion controls: `--depth`, `--depth-mode` (`flat`, `brightness`, `density`, `ripple`,
  `stairs`), `--size`, `--spacing`, `--background`, `--rotate`, `--wireframe`,
  `--pixel-ratio`, `--no-rotate`, `--no-controls`, `--no-inline`.
- Video scenes carry their own audio, playback and orbit camera.
- `window.glyphter` control surface in every 3D page: `stats()`, `pause()`, `seek()`,
  `setView()`, `fitDistance()`.
- `glyphter.three` in the library API (`write`, `writeVideoHtml`, `buildTypeface`,
  `sceneInstances`, `encodeFrames`, `DEPTH_MODES`), with CJS, ESM and TypeScript types.
- 3D previews in `docs/previews` (image, video with audio, poster).

### Changed

- `--3d` always targets `.html`, whatever extension is passed to `-o`.
- Missing `ffmpeg`/`ffprobe` now prints install hints for apt, brew and Termux.
- `assets/three` is shipped with the package so 3D output works right after `npm install`.

# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.12] — 2026-12-09

### Added

- `--chat` for monospace output: uniform-width charset, fixed column count, and the result wrapped in a fenced block so chat clients render it without drifting.
- `--chat -o art.chat` writes the fenced block to a file.
- `toChat(result, opts)` in the library, plus the `chat` charsets whose glyphs share one advance width in proportional fonts.

### Changed

- The `chat` charsets were rebuilt from glyphs that measure identically in proportional fonts. Line-width drift across a full picture dropped from 80.9% to 0.0% on Liberation Sans.
- Dropped the earlier short flag aliases in favour of a single `--chat`.

### Fixed

- Terminal player audio: the track is trimmed to the animation length, loops with the animation, and plays on Android and Termux.

## [1.0.10] — 2026-12-09

### Added

- Automatic audio carry-over for video exports, with `--no-audio` to force silence.
- `--ansi` to opt in to coloured terminal output.

## [1.0.8] — 2026-12-09

### Fixed

- `--print` and `--stdout` emitted ANSI escapes when the color mode was `original`, which turned terminal output into unreadable escape sequences when copied or piped. They now print plain text.
- `mono` color mode no longer emits any escape codes in `toAnsi` for any render mode (ascii, dither, braille). It now returns exactly the same characters as `toText`.

### Added

- `--ansi` to opt in to colored terminal output, alongside `--plain` and `--no-ansi` for symmetry.

## [1.0.7] — 2026-12-09

### Added

- `glyphter(input, options)` is now callable, identical to `glyphter.convert(input, options)`. Calling with no arguments returns engine information.
- `convertAsync(input, options)` and its alias `glyphter.async()` for URL, stream, and async-iterable inputs.
- Input support expanded to local paths, `Buffer`, `Uint8Array`, `ArrayBuffer`, base64 strings, data URLs, readable streams, and HTTP(S) URLs.
- Remote fetching is guarded by a 30 second timeout, a 32 MB size limit, redirect following, and explicit errors for non-2xx responses. Configurable through `allowRemote`, `timeout`, and `maxBytes`.
- `image.loadAsync`, `image.toBuffer`, and `image.toBufferSync` are now exported.

### Changed

- Library documentation rewritten as a single runtime-agnostic guide. Import syntax is shown once per module system; every usage example below it works unchanged in CommonJS, ESM, and TypeScript.

## [1.0.6] — 2026-12-09

### Changed

- Preview animations in the README are looping GIFs, with MP4 files linked underneath.

## [1.0.4] — 2026-12-09

### Added

- npm badges and an install one-liner at the top of the README.
- An output preview video in `docs/previews/16-preview.mp4`.

## [1.0.3] — 2026-12-09

### Changed

- Audio is now carried over automatically. If the source video has a soundtrack it is embedded in players and muxed into MP4/WebM without needing `--audio`.
- Added `--no-audio` to force a silent render, and `audio: false` for the library equivalent.
- When the source has no soundtrack, the CLI reports it and writes a video-only file instead of failing.

## [1.0.2] — 2026-12-09

### Changed

- CLI help now prints the actual command used to invoke it (`glyphter`, `bin/glyphter.js`, or `node cli.js`) instead of always saying `node cli.js`.
- README quick start now shows CommonJS, ESM, and TypeScript import examples up front.

## [1.0.1] — 2026-12-09

### Fixed

- Corrected the `repository`, `homepage`, and `bugs` metadata.

## [1.0.0] — 2026-12-08

First public release.

### Added

- Image conversion to three render modes: `ascii` (glyph shape matching), `dither` (13 methods), and `braille` (2×4 dots per character).
- ASCII engine that sub-samples each cell and scores candidate glyphs against rasterized font masks, with a tunable brightness/shape weight.
- Dither methods: `bayer2`, `bayer4`, `bayer8`, `bayer16`, `bluenoise`, `halftone` (round/square/diamond), `crosshatch`, `engraving`, `stipple`, `threshold`, `fs`, `atkinson`, `cmyk`.
- 13 charsets and 12 palettes, plus custom strings and custom hex palettes.
- Twenty-four-bit color output in every format, with `original`, `palette`, `mono`, and per-channel `rgb` modes.
- Post-processing: bloom, film grain, chromatic aberration, scanlines, vignette, phosphor tint, and CRT curve.
- Six mood presets: `default`, `retro`, `terminal`, `print`, `neon`, `blueprint`.
- Export to `.txt`, `.ansi`, `.png`, `.jpg`, `.svg`, `.html`, `.json`, `.gif`, `.mp4`, and `.webm`.
- Self-contained terminal players in `.js` and `.sh`, with every frame embedded as gzip + base64 and no companion data file.
- GIF encoding in pure JavaScript through `gifenc`, so animations need no ffmpeg.
- Video pipeline: frame sampling through ffmpeg, image-sequence input that needs no ffmpeg, and image-to-text conversion per frame.
- Audio pipeline: extraction, embedding into `.js`, `.sh`, and `.html` players, and re-muxing into MP4 with AAC and `+faststart`.
- Automatic terminal width detection with graceful clipping, preventing the line wrapping that corrupts full-width animations.
- Dual module support: CommonJS entry, ESM entry, and bundled TypeScript declarations.
- CLI with an option for every engine feature, including `--print`, `--play`, and `--info`.
- Bundled DejaVu Sans Mono font, so glyph rendering works without any system font.
- 26 functional tests covering grid consistency, every dither method, tonal correlation against the source, all export formats, player payload integrity, color and audio embedding, and package self-containment.

### Notes

- `ffmpeg` and `ffprobe` are optional. They are used only to read video files and to write MP4/WebM.
- The library caps output at 1000 columns to keep memory bounded.
