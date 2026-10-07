/**
 * Score appearance: the typeface and text size the rendered score uses.
 *
 * The interface keeps the palette and type in `styles/base.css`; the score is
 * drawn by alphaTab, which reads its fonts from `settings.display.resources`
 * (defaults: Georgia for fingering/effect text, Arial for TAB and numbered
 * notation). Those Font objects expose `families` and `size` setters, so the
 * stored choice is applied to them before the score renders.
 *
 * Size scales the score's text only. Notation glyphs follow
 * `engravingSettings.musicFontSize` and `display.scale`, which is the app's
 * zoom; moving them with the text control would resize the staves too.
 */

export type ScoreTypeface = 'sans' | 'serif';

export type AppearanceSettings = { scoreTypeface: ScoreTypeface; scoreScale: number };

export const minimumScoreScale = 0.7;
export const maximumScoreScale = 1.5;

export const defaultAppearance: AppearanceSettings = { scoreTypeface: 'sans', scoreScale: 1 };

const storageKey = 'playtab:appearance';

/** The alphaTab render resources that carry score text, in their default fonts. */
const scoreFontKeys = ['fingeringFont', 'inlineFingeringFont', 'effectFont', 'numberedNotationFont', 'numberedNotationGraceFont', 'tablatureFont', 'graceFont'] as const;

type ScoreFont = { families: string[]; size: number };
export type ScoreRenderResources = Partial<Record<(typeof scoreFontKeys)[number], ScoreFont>>;

export function scoreFontFamilies(typeface: ScoreTypeface): string[] {
  // Bravura stays first: it carries the notation glyphs, and alphaTab falls
  // through the list per character, so text glyphs come from the chosen face.
  if (typeface === 'serif') return ['Bravura', 'Newsreader', 'Georgia', 'serif'];
  return ['Bravura', 'IBM Plex Sans', 'system-ui', 'sans-serif'];
}

export function clampScoreScale(scale: number): number {
  return Math.min(maximumScoreScale, Math.max(minimumScoreScale, scale));
}

export function applyScoreTypeface(resources: ScoreRenderResources, typeface: ScoreTypeface): void {
  const families = scoreFontFamilies(typeface);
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

export function readAppearance(): AppearanceSettings {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (!stored) return defaultAppearance;
    // AP-01 stored the bare typeface; keep reading it.
    if (stored === 'serif' || stored === 'sans') return { ...defaultAppearance, scoreTypeface: stored };
    const parsed: unknown = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object') return defaultAppearance;
    const fields = new Map<string, unknown>(Object.entries(parsed));
    const typeface = fields.get('scoreTypeface');
    const scale = fields.get('scoreScale');
    return {
      scoreTypeface: typeface === 'serif' || typeface === 'sans' ? typeface : defaultAppearance.scoreTypeface,
      scoreScale: typeof scale === 'number' && Number.isFinite(scale) ? clampScoreScale(scale) : defaultAppearance.scoreScale,
    };
  } catch { /* storage unavailable */ }
  return defaultAppearance;
}

export function writeAppearance(settings: AppearanceSettings): void {
  try { window.localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* storage unavailable */ }
}
