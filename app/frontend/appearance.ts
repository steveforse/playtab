/**
 * Score appearance: the typeface the rendered score sets its text in.
 *
 * The interface keeps the palette and type in `styles/base.css`; the score is
 * drawn by alphaTab, which reads its fonts from `settings.display.resources`
 * (defaults: Georgia for fingering/effect text, Arial for TAB and numbered
 * notation). Those Font objects expose `families` and `size` setters, so the
 * stored choice is applied to them before the score renders.
 */

export type ScoreTypeface = 'sans' | 'serif';

export type AppearanceSettings = { scoreTypeface: ScoreTypeface };

export const defaultAppearance: AppearanceSettings = { scoreTypeface: 'sans' };

const storageKey = 'playtab:appearance';

/** The alphaTab render resources that carry score text, in their default fonts. */
const scoreFontKeys = ['fingeringFont', 'inlineFingeringFont', 'effectFont', 'numberedNotationFont', 'numberedNotationGraceFont', 'tablatureFont', 'graceFont'] as const;

type ScoreFont = { families: string[] };
export type ScoreRenderResources = Partial<Record<(typeof scoreFontKeys)[number], ScoreFont>>;

export function scoreFontFamilies(typeface: ScoreTypeface): string[] {
  // Bravura stays first: it carries the notation glyphs, and alphaTab falls
  // through the list per character, so text glyphs come from the chosen face.
  if (typeface === 'serif') return ['Bravura', 'Newsreader', 'Georgia', 'serif'];
  return ['Bravura', 'IBM Plex Sans', 'system-ui', 'sans-serif'];
}

export function applyScoreTypeface(resources: ScoreRenderResources, typeface: ScoreTypeface): void {
  const families = scoreFontFamilies(typeface);
  for (const key of scoreFontKeys) {
    const font = resources[key];
    if (font) font.families = families;
  }
}

export function readAppearance(): AppearanceSettings {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'serif' || stored === 'sans') return { scoreTypeface: stored };
  } catch { /* storage unavailable */ }
  return defaultAppearance;
}

export function writeAppearance(settings: AppearanceSettings): void {
  try { window.localStorage.setItem(storageKey, settings.scoreTypeface); } catch { /* storage unavailable */ }
}
