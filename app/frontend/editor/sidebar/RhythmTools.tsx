import type { MusicXmlDurationInfo, MusicXmlTripletInfo } from '../../music/musicxml-editor';
import { DURATION_DENOMINATORS } from '../rhythm';

export const DURATION_COMMANDS = DURATION_DENOMINATORS.map(value => `duration-${value}`);

// The selected beat's duration in words: "1/8, dotted", "Whole rest".
export function durationText(rhythm: Pick<MusicXmlDurationInfo, 'denominator' | 'dots' | 'rest'>, triplet: MusicXmlTripletInfo | null) {
  if (rhythm.denominator === null) return 'Kept as written';
  const value = rhythm.denominator === 1 ? 'Whole' : `1/${rhythm.denominator}`;
  const parts = [rhythm.rest ? `${value} rest` : value];
  if (rhythm.dots === 1) parts.push('dotted');
  else if (rhythm.dots > 1) parts.push(`${rhythm.dots} dots`);
  if (triplet?.triplet) parts.push('triplet');
  return parts.join(', ');
}

// The selected beat's duration; it is changed from the ribbon or the
// right-click menu. Why it cannot be changed is shown here.
export function DurationSummary({ rhythm, triplet }: {
  rhythm: Pick<MusicXmlDurationInfo, 'denominator' | 'dots' | 'rest' | 'reason'>; triplet: MusicXmlTripletInfo | null;
}) {
  return <div className="properties-section properties-duration" aria-label="Duration">
    <span className="properties-field-label">Duration</span>
    <p className="properties-value">{durationText(rhythm, triplet)}</p>
    {rhythm.reason && <p className="editor-rhythm-reason">{rhythm.reason}</p>}
    {triplet?.reason && triplet.reason !== rhythm.reason && <p className="editor-rhythm-reason">{triplet.reason}</p>}
  </div>;
}
