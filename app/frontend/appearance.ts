/**
 * Score appearance: the typeface and text size the rendered score uses.
 *
 * The interface keeps the palette and type in `styles/base.css`; the score is
 * drawn by alphaTab, which reads its fonts from `settings.display.resources`
 * (defaults: Georgia for fingering/effect text, Arial for TAB and numbered
 * notation). Those Font objects expose `families` and `size` setters, so the
 * stored choice is applied to them before the score renders.
 *
 * Bravura is deliberately NOT in these stacks. It is the notation glyph font,
 * loaded through `core.fontDirectory`, and its ASCII letterforms are serif
 * engraving forms — naming it first made the "sans" option render serifs.
 *
 * Size scales the score's text only. Notation glyphs follow
 * `engravingSettings.musicFontSize` and `display.scale`, which is the app's
 * zoom; moving them with the text control would resize the staves too.
 */

export type ScoreFaceId = 'plex-sans' | 'source-sans' | 'atkinson' | 'newsreader' | 'source-serif' | 'gentium' | 'edwin';

export type ScoreFace = { label: string; group: 'sans' | 'serif'; families: string[] };

/** The bundled faces, in the order the page lists them. */
export const scoreFaces: Record<ScoreFaceId, ScoreFace> = {
  'plex-sans': { label: 'IBM Plex Sans', group: 'sans', families: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'] },
  'source-sans': { label: 'Source Sans 3', group: 'sans', families: ['"Source Sans 3"', 'system-ui', 'sans-serif'] },
  atkinson: { label: 'Atkinson Hyperlegible', group: 'sans', families: ['"Atkinson Hyperlegible"', 'system-ui', 'sans-serif'] },
  newsreader: { label: 'Newsreader', group: 'serif', families: ['"Newsreader"', 'Georgia', 'serif'] },
  'source-serif': { label: 'Source Serif 4', group: 'serif', families: ['"Source Serif 4"', 'Georgia', 'serif'] },
  gentium: { label: 'Gentium Plus', group: 'serif', families: ['"Gentium Plus"', 'Georgia', 'serif'] },
  edwin: { label: 'Edwin', group: 'serif', families: ['"Edwin"', 'Georgia', 'serif'] },
};

export type AppearanceSettings = { scoreFace: ScoreFaceId; scoreScale: number };

export const minimumScoreScale = 0.7;
export const maximumScoreScale = 1.5;

export const defaultAppearance: AppearanceSettings = { scoreFace: 'plex-sans', scoreScale: 1 };

const storageKey = 'playtab:appearance';

/** The alphaTab render resources that carry score text, in their default fonts. */
const scoreFontKeys = ['fingeringFont', 'inlineFingeringFont', 'effectFont', 'numberedNotationFont', 'numberedNotationGraceFont', 'tablatureFont', 'graceFont'] as const;

type ScoreFont = { families: string[]; size: number };
export type ScoreRenderResources = Partial<Record<(typeof scoreFontKeys)[number], ScoreFont>>;

export function isScoreFace(value: unknown): value is ScoreFaceId {
  return typeof value === 'string' && value in scoreFaces;
}

export function scoreFontFamilies(face: ScoreFaceId): string[] {
  return scoreFaces[face].families;
}

export function clampScoreScale(scale: number): number {
  return Math.min(maximumScoreScale, Math.max(minimumScoreScale, scale));
}

export function applyScoreFace(resources: ScoreRenderResources, face: ScoreFaceId): void {
  const families = scoreFontFamilies(face);
  for (const key of scoreFontKeys) {
    const font = resources[key];
    if (font) font.families = families;
  }
}

/**
 * Scale each font from the size alphaTab chose for it, so TAB numbers, lyrics
 * and fingering keep their relative sizes. Applied once per renderer instance,
 * which is why the Player rebuilds the instance when the scale changes.
 */
export function applyScoreScale(resources: ScoreRenderResources, scale: number): void {
  for (const key of scoreFontKeys) {
    const font = resources[key];
    if (font) font.size = Math.round(font.size * clampScoreScale(scale));
  }
}

/** The values AP-01 stored before the face list existed. */
const legacyFaces: Record<string, ScoreFaceId> = { sans: 'plex-sans', serif: 'newsreader' };

export function readAppearance(): AppearanceSettings {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return defaultAppearance;
    const legacy = legacyFaces[stored];
    if (legacy) return { ...defaultAppearance, scoreFace: legacy };
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return defaultAppearance;
    const fields = new Map<string, unknown>(Object.entries(parsed));
    const face = fields.get('scoreFace');
    const scale = fields.get('scoreScale');
    return {
      scoreFace: isScoreFace(face) ? face : defaultAppearance.scoreFace,
      scoreScale: typeof scale === 'number' && Number.isFinite(scale) ? clampScoreScale(scale) : defaultAppearance.scoreScale,
    };
  } catch { /* storage unavailable */ }
  return defaultAppearance;
}

export function writeAppearance(settings: AppearanceSettings): void {
  try { window.localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
}
