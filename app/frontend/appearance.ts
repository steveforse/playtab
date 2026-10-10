import { apiRequest } from './api';

/**
 * Score appearance: the typeface, text size and colour mode the app renders in.
 *
 * The interface colours are custom properties in `styles/base.css`; the dark
 * palette is the same roles under `:root[data-color-mode='dark']`, so a mode
 * is one attribute on the root element. The score is drawn by alphaTab, which
 * reads its fonts from `settings.display.resources` (defaults: Georgia for
 * fingering/effect text, Arial for TAB and numbered notation) and its ink from
 * the colour entries of the same object. Those Font objects expose `families`
 * and `size` setters and the colours expose `r`/`g`/`b`/`a` with
 * `updateRgba()`, so the stored choice is applied to them before a render.
 *
 * Bravura is deliberately NOT in the text stacks. It is the notation glyph
 * font, loaded through `core.fontDirectory`, and its ASCII letterforms are
 * serif engraving forms — naming it first made the "sans" option render serifs.
 *
 * Size scales the score's text only. Notation glyphs follow
 * `engravingSettings.musicFontSize` and `display.scale`, which is the app's
 * zoom; moving them with the text control would resize the staves too.
 */

export type ScoreFaceId = 'arimo' | 'atkinson' | 'fira-sans' | 'lato' | 'open-sans' |'gentium' | 'tinos' | 'eb-garamond' | 'libre-caslon' | 'alegreya' | 'lora' | 'josefin-sans' | 'space-grotesk' | 'share-tech-mono' | 'edwin' | 'academico';

export type ScoreFace = { label: string; group: 'sans' | 'serif'; families: string[]; note?: string };

/** The bundled faces, in the order the page lists them. */
export const scoreFaces: Record<ScoreFaceId, ScoreFace> = {
  arimo: { label: 'Arimo', group: 'sans', families: ['"Arimo"', 'Arial', 'Helvetica', 'sans-serif'], note: 'most similar to TablEdit font face' },
  atkinson: { label: 'Atkinson Hyperlegible', group: 'sans', families: ['"Atkinson Hyperlegible"', 'system-ui', 'sans-serif'] },
  gentium: { label: 'Gentium Plus', group: 'serif', families: ['"Gentium Plus"', 'Georgia', 'serif'] },
  lato: { label: 'Lato', group: 'sans', families: ['"Lato"', 'system-ui', 'sans-serif'] },
  'open-sans': { label: 'Open Sans', group: 'sans', families: ['"Open Sans"', 'system-ui', 'sans-serif'] },
  'fira-sans': { label: 'Fira Sans', group: 'sans', families: ['"Fira Sans"', 'system-ui', 'sans-serif'] },
  'josefin-sans': { label: 'Josefin Sans', group: 'sans', families: ['"Josefin Sans"', 'system-ui', 'sans-serif'] },
  'space-grotesk': { label: 'Space Grotesk', group: 'sans', families: ['"Space Grotesk"', 'system-ui', 'sans-serif'] },
  'share-tech-mono': { label: 'Share Tech Mono', group: 'sans', families: ['"Share Tech Mono"', 'monospace'] },
  alegreya: { label: 'Alegreya', group: 'serif', families: ['"Alegreya"', 'Georgia', 'serif'] },
  lora: { label: 'Lora', group: 'serif', families: ['"Lora"', 'Georgia', 'serif'] },
  'eb-garamond': { label: 'EB Garamond', group: 'serif', families: ['"EB Garamond"', 'Georgia', 'serif'] },
  'libre-caslon': { label: 'Libre Caslon Text', group: 'serif', families: ['"Libre Caslon Text"', 'Georgia', 'serif'] },
  tinos: { label: 'Tinos', group: 'serif', families: ['"Tinos"', 'Times New Roman', 'Times', 'serif'], note: 'most similar to Sibelius text font' },
  academico: { label: 'Academico', group: 'serif', families: ['"Academico"', 'Georgia', 'serif'], note: 'Dorico’s default text font' },
  edwin: { label: 'Edwin', group: 'serif', families: ['"Edwin"', 'Georgia', 'serif'], note: 'MuseScore’s text face' },
};

export type AppearanceSettings = { scoreFace: ScoreFaceId; scoreScale: number; colorMode: ColorMode };

export const minimumScoreScale = 0.7;
export const maximumScoreScale = 1.5;

export const defaultAppearance: AppearanceSettings = { scoreFace: 'arimo', scoreScale: 1, colorMode: 'system' };

// A score's own typeface and text size, saved with the score. Keep in sync with
// ScoreDocument.validate_display! in app/services/score_document.rb.
export type ScoreDisplay = Pick<AppearanceSettings, 'scoreFace' | 'scoreScale'>;
export const defaultScoreDisplay: ScoreDisplay = { scoreFace: defaultAppearance.scoreFace, scoreScale: defaultAppearance.scoreScale };

/** A saved score's display settings; a score without its own opens with the defaults. */
export function scoreDisplayOf(document: { display?: unknown }): ScoreDisplay {
  return isScoreDisplay(document.display) ? document.display : defaultScoreDisplay;
}

export function isScoreDisplay(value: unknown): value is ScoreDisplay {
  if (!value || typeof value !== 'object') return false;
  const { scoreFace, scoreScale } = value as Record<string, unknown>;
  return Object.keys(value).length === 2 && isScoreFace(scoreFace)
    && typeof scoreScale === 'number' && scoreScale >= minimumScoreScale && scoreScale <= maximumScoreScale;
}

const storageKey = 'playtab:appearance';

/** The colour mode the user asks for; `system` follows the OS setting. */
export type ColorMode = 'light' | 'dark' | 'system';

/** The mode the interface actually renders in. */
export type ResolvedColorMode = 'light' | 'dark';

export const colorModeLabels: Record<ColorMode, string> = { light: 'Light', dark: 'Dark', system: 'Match system' };

/** alphaTab's score ink: the six colour entries in `display.resources`. */
const scoreColourKeys = ['staffLineColor', 'barSeparatorColor', 'barNumberColor', 'mainGlyphColor', 'secondaryGlyphColor', 'scoreInfoColor'] as const;

export type ScoreColour = { raw: number; updateRgba: () => void };
export type ScoreColourResources = Partial<Record<(typeof scoreColourKeys)[number], ScoreColour>>;

/**
 * The score's ink per mode. Light is alphaTab's own default; dark keeps the
 * roles — staff lines stay quiet, barlines and glyphs go light, bar numbers
 * stay the red accent, lifted so they read on a dark page.
 */
export const scoreColours: Record<ResolvedColorMode, Record<(typeof scoreColourKeys)[number], string>> = {
  light: {
    staffLineColor: '#A5A5A5',
    barSeparatorColor: '#222211',
    barNumberColor: '#C80000',
    mainGlyphColor: '#000000',
    secondaryGlyphColor: 'rgba(0,0,0,0.39)',
    scoreInfoColor: '#000000',
  },
  dark: {
    staffLineColor: '#5f6f6a',
    barSeparatorColor: '#d8e7e2',
    barNumberColor: '#ff9c86',
    mainGlyphColor: '#e8efec',
    secondaryGlyphColor: 'rgba(232,239,236,0.62)',
    scoreInfoColor: '#e8efec',
  },
};

/** The alphaTab render resources that carry score text, in their default fonts. */
const scoreFontKeys = ['fingeringFont', 'inlineFingeringFont', 'effectFont', 'numberedNotationFont', 'numberedNotationGraceFont', 'tablatureFont', 'graceFont'] as const;

type ScoreFont = { families: string[]; size: number };
export type ScoreRenderResources = Partial<Record<(typeof scoreFontKeys)[number], ScoreFont>> & { elementFonts?: Map<unknown, ScoreFont> };

export function isScoreFace(value: unknown): value is ScoreFaceId {
  return typeof value === 'string' && value in scoreFaces;
}

export function scoreFontFamilies(face: ScoreFaceId): string[] {
  return scoreFaces[face].families;
}

export function clampScoreScale(scale: number): number {
  return Math.min(maximumScoreScale, Math.max(minimumScoreScale, scale));
}

/**
 * TablEdit prints tab numbers at 9.35 pt (12.5 px) and its technique letters
 * (`H`, `T`, `Sl`, `Po`) at 7.92-8.64 pt, i.e. 0.85 of the tab digit size.
 * alphaTab's defaults are 14 and 12.
 */
export const tablatureFontSize = 12.5;
export const effectFontSize = 10.5;

export function applyScoreFace(resources: ScoreRenderResources, face: ScoreFaceId): void {
  const families = scoreFontFamilies(face);
  for (const key of scoreFontKeys) {
    const font = resources[key];
    if (font) font.families = families;
  }
  if (resources.tablatureFont) resources.tablatureFont.size = tablatureFontSize;
  if (resources.effectFont) resources.effectFont.size = effectFontSize;
}

/**
 * Scale each font from the size alphaTab chose for it, so TAB numbers, lyrics
 * and fingering keep their relative sizes. Applied once per renderer instance,
 * which is why the Player rebuilds the instance when the scale changes.
 */
export function applyScoreScale(resources: ScoreRenderResources, scale: number): void {
  // Fonts can be held by several keys (the legacy effect and fingering fonts
  // are one object): each is scaled once. Sizes stay fractional, so 95% is 95%.
  const fonts = new Set<ScoreFont>();
  for (const key of scoreFontKeys) {
    const font = resources[key];
    if (font) fonts.add(font);
  }
  // The lyrics, chord names, titles and other words are drawn from the
  // element fonts, which a renderer owns.
  for (const font of resources.elementFonts?.values() ?? []) fonts.add(font);
  for (const font of fonts) font.size *= clampScoreScale(scale);
}

type CopyableFont = ScoreFont & { withSize(size: number): ScoreFont };
type FontKey = (typeof scoreFontKeys)[number];

/**
 * alphaTab's legacy effect and fingering fonts are one object shared by every
 * renderer on the page. Changing a size on it would carry into the next
 * renderer (each rebuild shrank the text further), so a renderer takes its own
 * copy first.
 */
export function isolateScoreFonts(resources: ScoreRenderResources): void {
  const copies = new Map<ScoreFont, ScoreFont>();
  for (const key of scoreFontKeys) {
    const font = resources[key] as Partial<CopyableFont> | undefined;
    if (typeof font?.withSize !== 'function') continue;
    if (!copies.has(font as ScoreFont)) copies.set(font as ScoreFont, font.withSize(font.size!));
    (resources as Record<FontKey, ScoreFont>)[key] = copies.get(font as ScoreFont)!;
  }
}

export function isColorMode(value: unknown): value is ColorMode {
  return typeof value === 'string' && value in colorModeLabels;
}

/** jsdom has no matchMedia; every browser does. */
export function prefersDarkColourScheme(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** `system` follows the OS; the other two are the user's own word. */
export function resolveColorMode(mode: ColorMode, prefersDark: boolean): ResolvedColorMode {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
}

/**
 * Set the attribute the dark palette hangs on. The layout's inline script runs
 * this before the first paint, and the page calls it on every change.
 */
export function applyColorMode(mode: ColorMode): ResolvedColorMode {
  const resolved = resolveColorMode(mode, prefersDarkColourScheme());
  document.documentElement.dataset.colorMode = resolved;
  return resolved;
}

const parseColour = (value: string): number => {
  const hex = value.match(/^#([0-9a-fA-F]{6})$/);
  if (hex) return (255 << 24 | parseInt(hex[1].slice(0, 2), 16) << 16 | parseInt(hex[1].slice(2, 4), 16) << 8 | parseInt(hex[1].slice(4, 6), 16)) | 0;
  const rgba = value.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/);
  if (rgba) return (Math.round(Number(rgba[4]) * 255) << 24 | Number(rgba[1]) << 16 | Number(rgba[2]) << 8 | Number(rgba[3])) | 0;
  throw new Error(`unsupported colour: ${value}`);
};

/**
 * alphaTab builds these Color instances itself, and their `r`/`g`/`b`/`a` are
 * read-only views of `raw` (an ARGB int), so the code writes `raw` and lets
 * `updateRgba()` recompute the views.
 */
export function applyScoreColours(resources: ScoreColourResources, mode: ResolvedColorMode): void {
  const colours = scoreColours[mode];
  for (const key of scoreColourKeys) {
    const colour = resources[key];
    if (!colour) continue;
    colour.raw = parseColour(colours[key]);
    colour.updateRgba();
  }
}


// The app's settings are the colour mode alone; a score's typeface and text
// size come from the score itself (see ScoreDisplay).
const appearanceOf = (fields: Map<string, unknown>): AppearanceSettings => {
  const mode = fields.get('colorMode');
  return { ...defaultAppearance, colorMode: isColorMode(mode) ? mode : defaultAppearance.colorMode };
};

const fieldsOf = (raw: string): Map<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return new Map<string, unknown>(Object.entries(parsed));
  } catch { return null; }
};

/** The account's stored settings, rendered into the page by Rails. */
const accountAppearance = (): AppearanceSettings | null => {
  const raw = document.getElementById('playtab-root')?.dataset.preferences;
  if (!raw) return null;
  const fields = fieldsOf(raw);
  return fields && fields.size > 0 ? appearanceOf(fields) : null;
};

/**
 * The account's settings win; `localStorage` carries them before sign-in and
 * for browsers where the account has nothing stored yet.
 */
export function readAppearance(): AppearanceSettings {
  const account = accountAppearance();
  if (account) return account;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return defaultAppearance;
    const fields = fieldsOf(stored);
    return fields ? appearanceOf(fields) : defaultAppearance;
  } catch { /* storage unavailable */ }
  return defaultAppearance;
}

// A slider drag writes on every step; the account is written once the movement settles.
const writeDelayMs = 400;
let pendingWrite: NodeJS.Timeout | undefined;

// Only the colour mode is the account's; a score carries its own typeface and text size.
export function writeColourMode(colorMode: ColorMode): void {
  const settings = { colorMode };
  try { window.localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
  clearTimeout(pendingWrite);
  pendingWrite = setTimeout(() => {
    void apiRequest('/api/account', { method: 'PATCH', body: JSON.stringify({ preferences: settings }) })
      .catch(() => { /* the local copy stands; the next change retries */ });
  }, writeDelayMs);
}
