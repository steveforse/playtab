// A fretted 5th-string note written at its neck fret (7 with no 5th-string
// capo on a standard banjo, 10 on a long neck) sounds a nut's worth of frets
// lower than alphaTab's tuning + fret. Staves (or notes) marked
// playtabFifthStringNeck are played that way; alphaTab's string 1 is the 5th
// string. The harmonic pass builds on this plain value.
import { model } from '@coderline/alphatab';
import { FIFTH_STRING_NUT, type NeckNote, type NeckStaff } from './editor/tuning';

const prototype = model?.Note?.prototype;
if (prototype) {
  const calculateRealValue = prototype.calculateRealValue;
  prototype.calculateRealValue = function (this: model.Note, applyTranspositionPitch: boolean, applyHarmonic: boolean) {
    const value = calculateRealValue.call(this, applyTranspositionPitch, applyHarmonic);
    if (applyHarmonic || !this.isStringed || this.string !== 1) return value;
    const staff = this.beat.voice.bar.staff as NeckStaff;
    const nut = staff.playtabFifthStringNut ?? FIFTH_STRING_NUT;
    if (this.fret <= nut) return value;
    const neck = (this as NeckNote).playtabFifthStringNeck || staff.playtabFifthStringNeck;
    return neck ? value - nut : value;
  };
}
