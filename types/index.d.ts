export type ColorMode = "original" | "mono" | "palette" | "none" | "rgb";
export type RenderMode = "ascii" | "dither" | "braille";
export type Mood = "default" | "retro" | "terminal" | "print" | "neon" | "blueprint";
export type DitherMethod =
  | "bayer2"
  | "bayer4"
  | "bayer8"
  | "bayer16"
  | "bluenoise"
  | "halftone"
  | "crosshatch"
  | "engraving"
  | "stipple"
  | "threshold"
  | "fs"
  | "atkinson"
  | "cmyk";

export type CharsetName =
  | "standard"
  | "blocks"
  | "binary"
  | "detailed"
  | "minimal"
  | "alphabetic"
  | "numeric"
  | "math"
  | "symbols"
  | "shades"
  | "dots"
  | "lines"
  | "custom";

export type PaletteName =
  | "mono"
  | "grayscale"
  | "gameboy"
  | "amber"
  | "green"
  | "ice"
  | "sepia"
  | "c64"
  | "pico8"
  | "cga"
  | "thermal"
  | "blueprint";

export type RGB = [number, number, number];
export type Input = string | Buffer | Uint8Array | ArrayBuffer;

export interface EffectOptions {
  enabled?: boolean;
}

export interface BloomOptions extends EffectOptions {
  threshold?: number;
  intensity?: number;
  radius?: number;
}

export interface GrainOptions extends EffectOptions {
  intensity?: number;
  size?: number;
  seed?: number;
}

export interface ChromaticOptions extends EffectOptions {
  offset?: number;
}

export interface ScanlinesOptions extends EffectOptions {
  opacity?: number;
  spacing?: number;
}

export interface VignetteOptions extends EffectOptions {
  intensity?: number;
  radius?: number;
}

export interface PhosphorOptions extends EffectOptions {
  color?: string;
  intensity?: number;
}

export interface CrtOptions extends EffectOptions {
  amount?: number;
}

export interface Effects {
  bloom?: BloomOptions;
  grain?: GrainOptions;
  chromatic?: ChromaticOptions;
  scanlines?: ScanlinesOptions;
  vignette?: VignetteOptions;
  phosphor?: PhosphorOptions;
  crtCurve?: CrtOptions;
}

export interface ConvertOptions {
  mode?: RenderMode;
  cols?: number;
  rows?: number;
  cellAspect?: number;
  charset?: CharsetName | string;
  font?: string;
  weight?: number;
  sample?: number;
  invert?: boolean;
  mapping?: number;
  colorMode?: ColorMode;
  fg?: string;
  bg?: string;
  palette?: PaletteName | string | string[];
  mood?: Mood;
  brightness?: number;
  contrast?: number;
  gamma?: number;
  saturation?: number;
  hue?: number;
  blur?: number;
  sharpen?: number;
  edges?: number;
  quantize?: number;
  effects?: Effects;
  method?: DitherMethod;
  levels?: number;
  intensity?: number;
  angle?: number;
  dotSize?: number;
  dotShape?: "round" | "square" | "diamond";
  spacing?: number;
  cmykAngles?: { cyan: number; magenta: number; yellow: number; black: number };
  three?: boolean | ThreeOptions;
  threeD?: boolean;
}

export interface GridResult {
  mode: "ascii";
  cols: number;
  rows: number;
  charset: string;
  chars: string[];
  indices: Int32Array;
  brightness: Float32Array;
  colors: Uint8ClampedArray;
  cellAspect: number;
  options: {
    weight: number;
    mapping: number;
    invert: boolean;
    font: string;
    samples: number;
  };
  source: { width: number; height: number };
}

export interface DitherResult {
  mode: "dither";
  cols: number;
  rows: number;
  method: DitherMethod;
  levels: number;
  colorMode: ColorMode;
  indices: Int32Array;
  colors: Uint8ClampedArray;
  palette: string[] | null;
  ramp: string;
  options: Record<string, unknown>;
  source: { width: number; height: number };
}

export interface BrailleResult {
  mode: "braille";
  cols: number;
  rows: number;
  dotCols: number;
  dotRows: number;
  bits: Uint8Array;
  colors: Uint8ClampedArray;
  colorMode: ColorMode;
  levels: number;
  method: string;
  chars: string[];
  source: { width: number; height: number };
}

export type ConvertResult = GridResult | DitherResult | BrailleResult;

export type VideoInput = string | Buffer | Uint8Array | NodeJS.ReadableStream;

export type DepthMode = "flat" | "brightness" | "density" | "ripple" | "stairs";

export interface ThreeOptions {
  depth?: number;
  depthMode?: DepthMode;
  characterSize?: number;
  spacing?: number;
  autoRotate?: number;
  background?: string;
  flatColor?: string | null;
  colorMode?: ColorMode;
  wireframe?: boolean;
  lit?: boolean;
  glow?: boolean;
  controls?: boolean;
  hud?: boolean;
  inline?: boolean;
  fov?: number;
  yaw?: number;
  pitch?: number;
  zoom?: number;
  pixelRatio?: number;
  title?: string;
  bgTop?: string;
  bgBottom?: string;
  fog?: number;
  grid?: boolean;
  gridColor?: string;
  shadow?: boolean;
  wave?: number;
  float?: number;
  reveal?: number;
  turntable?: number;
  stats?: boolean;
  toolbar?: boolean;
  paused?: boolean;
  pan?: boolean;
  damping?: number;
  minZoom?: number;
  maxZoom?: number;
  sharp?: boolean;
  contrast?: number;
  saturate?: number;
  brightness?: number;
  rotateSpeed?: number;
  zoomSpeed?: number;
  panSpeed?: number;
  bloom?: boolean;
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  toneMapping?: "none" | "linear" | "reinhard" | "cineon" | "aces";
  toneMappingExposure?: number;
  transparent?: boolean;
  panel?: boolean;
  antialias?: boolean;
  shadowMap?: boolean;
  shadowOpacity?: number;
  bevel?: number;
  depthStyle?: "flat" | "layered" | "extreme";
  depthScale?: number;
}

export interface SaveOptions extends ConvertOptions {
  cellWidth?: number;
  cellHeight?: number;
  pixel?: number;
  opacity?: number;
  anim?: "scramble" | "typewriter" | "rain" | "wave";
  reveal?: "wipe" | "dissolve" | "slide";
  fps?: number;
  frames?: number;
  title?: string;
  fontSize?: number;
  glow?: number;
  quality?: number;
  ramp?: string;
  audio?: AudioTrack | null;
}

export interface RawImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface AudioTrack {
  mime: string;
  base64: string;
  bytes: number;
  codec?: string | null;
  ext?: string;
}

export interface ThreeVideoOptions extends VideoOptions {
  size?: number;
  yaw?: number;
  pitch?: number;
  zoom?: number;
  orbit?: number;
  orbitYaw?: number;
  orbitPitch?: number;
  orbitZoom?: number;
  progress?: boolean;
  onProgress?: (info: { current: number; total: number; percent: number; fps: number; elapsed: number }) => void;
}

export interface VideoOptions extends ConvertOptions {
  frames?: number;
  sampleFps?: number;
  fps?: number;
  audio?: boolean;
  audioFormat?: "mp3" | "m4a" | "ogg";
  audioBitrate?: string;
  audioChannels?: number;
  cellWidth?: number;
  cellHeight?: number;
  progress?: boolean;
  onProgress?: (info: { current: number; total: number; percent: number; fps: number; elapsed: number }) => void;
}

export interface VideoData {
  mode: "video";
  cols: number;
  rows: number;
  fps: number;
  frames: string[];
  colors: Uint8Array[] | null;
  colorMode: ColorMode;
  palette: string[] | string | null;
  audio?: AudioTrack | null;
  source?: VideoMeta;
  options: {
    charset: string;
    weight: number;
    sample?: number;
    colorMode: ColorMode;
  };
}

export interface VideoMeta {
  width: number;
  height: number;
  fps: number;
  duration: number;
  frames: number;
  codec?: string | null;
  hasAudio?: boolean;
  audioCodec?: string | null;
}

export interface EngineInfo {
  modes: RenderMode[];
  moods: Mood[];
  charsets: string[];
  palettes: string[];
  ditherMethods: DitherMethod[];
  font: string;
}

export declare function convert(input: Input, options?: ConvertOptions): ConvertResult;
export declare function convertAsync(input: Input, options?: ConvertOptions): Promise<ConvertResult>;
export declare function toBuffer(input: Input, opts?: { allowRemote?: boolean; timeout?: number; maxBytes?: number }): Promise<Buffer>;

export interface GlyphterApi {
  (input: Input, options?: ConvertOptions): ConvertResult;
  (): EngineInfo;
  convert: typeof convert;
  convertAsync: typeof convertAsync;
  async: typeof convertAsync;
  convertVideo: typeof convertVideo;
  toTextFrames: typeof videoToTextFrames;
  saveVideo: typeof saveVideo;
  video: typeof video;
  toText: typeof toText;
  toAnsi: typeof toAnsi;
  toImage: typeof toImage;
  toSVG: typeof toSVG;
  save: typeof save;
  animationFrames: typeof animationFrames;
  info: typeof info;
  presets: typeof presets;
  parseColor: typeof parseColor;
  toHex: typeof toHex;
  image: typeof image;
  MODES: typeof MODES;
  MOODS: typeof MOODS;
}

export declare const glyphter: GlyphterApi;
export declare function convertVideo(input: VideoInput, options?: VideoOptions): Promise<VideoData>;
export declare function saveVideo(data: VideoData, file: string, options?: SaveOptions): string;
export declare function toText(result: ConvertResult, options?: SaveOptions): string;
export declare function toAnsi(result: ConvertResult, options?: SaveOptions): string;
export declare function toImage(result: ConvertResult, options?: SaveOptions): RawImage;
export declare function toSVG(result: ConvertResult, options?: SaveOptions): string;
export declare function save(result: ConvertResult, file: string, options?: SaveOptions): string;
export declare function animationFrames(result: ConvertResult, options?: SaveOptions): RawImage[];
export declare function info(): EngineInfo;
export declare function parseColor(value: string | number[]): RGB;
export declare function toHex(r: number, g: number, b: number): string;

export declare const MODES: RenderMode[];
export declare const MOODS: Mood[];
export declare const presets: {
  charsets: Record<string, string>;
  palettes: Record<string, string[]>;
  ditherMethods: DitherMethod[];
  matrices: Record<string, { data: Float32Array; size: number }>;
};

export declare const image: {
  load(input: Input): RawImage;
  create(width: number, height: number, color?: [number, number, number, number]): RawImage;
  resize(img: RawImage, width: number, height: number): RawImage;
  grayscale(img: RawImage): Float32Array;
  applyAdjustments(img: RawImage, opts: ConvertOptions): RawImage;
  boxBlur(img: RawImage, radius: number): RawImage;
  sharpen(img: RawImage, amount: number): RawImage;
  edgeEnhance(img: RawImage, amount: number): RawImage;
  quantize(img: RawImage, levels: number): RawImage;
  parseColor(value: string | number[]): RGB;
  toHex(r: number, g: number, b: number): string;
  luma(r: number, g: number, b: number): number;
  toPNGBuffer(img: RawImage): Buffer;
  toJPEGBuffer(img: RawImage, quality?: number): Buffer;
  savePNG(file: string, img: RawImage): string;
  saveJPEG(file: string, img: RawImage, quality?: number): string;
  encodeGIF(frames: RawImage[], opts?: { fps?: number; colors?: number; loop?: boolean }): Buffer;
  saveGIF(file: string, frames: RawImage[], opts?: { fps?: number; colors?: number; loop?: boolean }): string;
  sniff(buffer: Buffer): "png" | "jpeg" | "webp" | "gif" | null;
};

export declare const video: {
  isVideoFile(file: string): boolean;
  isDirectory(target: string): boolean;
  listImageFiles(dir: string): string[];
  framesFromImages(files: string[], opts?: VideoOptions): Promise<VideoData>;
  toTextFrames(input: string | string[], opts?: VideoOptions): Promise<VideoData>;
  toAsciiFrames(input: string | string[], opts?: VideoOptions): Promise<VideoData>;
  renderFrameToImage(frameText: string, opts?: SaveOptions): RawImage;
  toVideoFile(input: string, output: string, opts?: VideoOptions): Promise<string>;
  to3DVideoFile(input: string, output: string, opts?: ThreeVideoOptions): Promise<string>;
  probe(file: string): Promise<VideoMeta>;
  extractAudio(input: string, output: string, opts?: VideoOptions): Promise<string>;
  attachAudio(input: string, opts?: VideoOptions): Promise<AudioTrack | null>;
  muxAudio(videoFile: string, audioFile: string, output: string): Promise<string>;
  VIDEO_EXTENSIONS: string[];
};

declare const _default: GlyphterApi;
export default _default;