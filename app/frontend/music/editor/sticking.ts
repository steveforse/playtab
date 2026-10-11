// Sticking for a drum hit: an R or L over the beat, written as the beat's anchored words (so it
// is drawn above the beat and survives like any other text there).
import type { model } from '@coderline/alphatab';
import type { RhythmPosition } from './time';
import { changeMusicXmlAnchor, inspectMusicXmlAnchor } from './text';

export const STICKINGS = ['R', 'L'] as const;
export type Sticking = (typeof STICKINGS)[number];

// The sticking written over a beat, or null.
export function inspectSticking(source: string, score: model.Score, position: RhythmPosition): Sticking | null {
  const words = inspectMusicXmlAnchor(source, score, position).words.map(item => item.text);
  return STICKINGS.find(hand => words.includes(hand)) ?? null;
}

// Writes `hand` over the beat; the same hand again takes it off, and the other hand replaces it.
export function toggleSticking(source: string, score: model.Score, position: RhythmPosition, hand: Sticking): string {
  const words = inspectMusicXmlAnchor(source, score, position).words.map(item => item.text);
  const here = words.indexOf(hand);
  if (here >= 0) return changeMusicXmlAnchor(source, score, position, 'words', here, null);
  const other = words.findIndex(text => STICKINGS.includes(text as Sticking));
  return changeMusicXmlAnchor(source, score, position, 'words', other >= 0 ? other : null, hand);
}
