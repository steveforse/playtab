// A fretted 5th-string note written at its neck fret (7 with no 5th-string
// capo) sounds 5 frets lower than alphaTab's tuning + fret. Staves marked
// playtabFifthStringNeck are played that way; alphaTab's string 1 is the 5th
// string. The harmonic pass builds on this plain value.
import { model } from '@coderline/alphatab';
import { FIFTH_STRING_NUT, type NeckStaff } from './editor/tuning';

const prototype = model?.Note?.prototype;
if (prototype) {
  const calculateRealValue = prototype.calculateRealValue;
  prototype.calculateRealValue = function (this: model.Note, applyTranspositionPitch: boolean, applyHarmonic: boolean) {
    const value = calculateRealValue.call(this, applyTranspositionPitch, applyHarmonic);
    if (applyHarmonic || !this.isStringed || this.string !== 1 || this.fret <= FIFTH_STRING_NUT) return value;
    return (this.beat.voice.bar.staff as NeckStaff).playtabFifthStringNeck ? value - FIFTH_STRING_NUT : value;
  };
}
