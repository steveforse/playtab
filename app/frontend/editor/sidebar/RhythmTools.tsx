import type { MusicXmlDurationInfo, MusicXmlTripletInfo } from '../../music/musicxml-editor';
import { tupletName } from '../../music/editor/durations';
import { DURATION_DENOMINATORS } from '../rhythm';

export const DURATION_COMMANDS = DURATION_DENOMINATORS.map(value => `duration-${value}`);

// The selected beat's duration in words: "1/8, dotted", "Whole rest".
export function durationText(rhythm: Pick<MusicXmlDurationInfo, 'denominator' | 'dots' | 'rest' | 'writtenDenominator' | 'writtenDots'>, triplet: MusicXmlTripletInfo | null) {
  const denominator = rhythm.denominator ?? rhythm.writtenDenominator ?? null;
  if (denominator === null) return 'Kept as written';
  const dots = rhythm.denominator === null ? rhythm.writtenDots ?? rhythm.dots : rhythm.dots;
  const value = denominator === 1 ? 'Whole' : `1/${denominator}`;
  const parts = [rhythm.rest ? `${value} rest` : value];
  if (dots === 1) parts.push('dotted');
  else if (dots > 1) parts.push(`${dots} dots`);
  if (triplet?.triplet) parts.push(tupletName(triplet.size ?? 3));
  return parts.join(', ');
}
