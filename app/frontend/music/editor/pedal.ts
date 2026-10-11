// Sustain-pedal marks (Ped. … *) as MusicXML <pedal> directions below the staff, written once per
// staff lane like a hairpin: a start at the first beat and a stop at the last. alphaTab reads them
// into its pedal markers and draws the pedal line under the staff.
import type { model } from '@coderline/alphatab';
import type { RhythmPosition } from './time';
import { addRange, inspectRange, removeRange, type RangeClassifier } from './rangeDirections';

const classifyPedal: RangeClassifier<'pedal'> = marking => {
  const type = marking.getAttribute('type');
  if (type === 'start') return { role: 'start', kind: 'pedal' };
  return type === 'stop' ? { role: 'stop' } : null;
};

// Whether the beat is under a pedal mark.
export const inspectMusicXmlPedal = (source: string, score: model.Score, position: RhythmPosition): boolean =>
  inspectRange(source, score, position, 'pedal', classifyPedal) === 'pedal';

// Pedal down at one beat and up at another of the same voice (in either order).
export function addMusicXmlPedal(source: string, score: model.Score, from: RhythmPosition, to: RhythmPosition): string {
  return addRange(source, score, from, to, 'pedal', classifyPedal, (document, role) => {
    const pedal = document.createElement('pedal');
    pedal.setAttribute('type', role);
    if (role === 'start') pedal.setAttribute('line', 'yes');
    return pedal;
  }, 'Pedal');
}

// Takes out the pedal mark the beat is under, in every staff lane.
export const removeMusicXmlPedal = (source: string, score: model.Score, position: RhythmPosition): string =>
  removeRange(source, score, position, 'pedal', classifyPedal, 'Pedal');
