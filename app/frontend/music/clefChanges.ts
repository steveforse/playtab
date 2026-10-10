// The clef changes a score lists: a score-level field, read straight from the
// source so the importer needs no editing code. See editor/clefs.ts.
import type { model } from '@coderline/alphatab';

export const CLEFS = ['treble', 'treble-8vb', 'treble-8va', 'bass', 'alto', 'tenor', 'percussion'] as const;
export type ClefId = (typeof CLEFS)[number];

export const CLEF_FIELD = 'playtab-clefs';

export type ClefChange = { part: string; measure: number; clef: ClefId };

// A part's tablature staff carrying the clef changes its notation follows.
export type ClefStaff = model.Staff & { playtabClefChanges?: ClefChange[] };

// The changes a score's source lists ("part:measure:clef", measure 1-based), in order.
export function readClefChanges(source: string): ClefChange[] {
  const field = /<miscellaneous-field\s+name="playtab-clefs"\s*>([^<]*)</.exec(source)?.[1] ?? '';
  return field.split(',').flatMap(entry => {
    const [part, measure, clef] = entry.trim().split(':');
    return part && /^\d+$/.test(measure ?? '') && (CLEFS as readonly string[]).includes(clef) ? [{ part, measure: Number(measure), clef: clef as ClefId }] : [];
  }).sort((left, right) => left.measure - right.measure);
}
