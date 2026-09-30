// A score can hold several instruments' parts (a band arrangement). The
// editor edits one part at a time; these helpers keep the other parts'
// measures in step when a measure is added, removed, resized or given
// repeats, name them when they cannot follow, and add, name and choose
// parts.
import { child, children, descendants, directMeasures, EDITED_PART_FIELD, editablePart, editedPartField, midiToPitch, parseDocument, scorePart, text } from './xml';
import { ensureHeader } from './settings';
import type { model } from '@coderline/alphatab';
import { durationTime, fillRestTime, rationalTime } from '../../editor/rhythm';
import { makeRest } from './time';

export function otherParts(document: Document): Element[] {
  const banjo = scorePart(document);
  return children(document.documentElement).filter(item => item.localName === 'part' && item !== banjo);
}

export function partName(document: Document, part: Element): string {
  const id = part.getAttribute('id');
  const listed = children(child(document.documentElement, 'part-list') ?? document.documentElement)
    .find(item => item.localName === 'score-part' && item.getAttribute('id') === id);
  return text(listed ? child(listed, 'part-name') : undefined).trim() || 'Another part';
}

// Every other part must have the banjo part's measures before its measures
// can be changed with it.
export function alignedOtherParts(document: Document, measureCount: number): Element[] {
  const parts = otherParts(document);
  const misaligned = parts.find(part => directMeasures(part).length !== measureCount);
  if (misaligned) throw new Error(`${partName(document, misaligned)} does not have the same measures as the banjo part, so measures cannot be changed.`);
  return parts;
}

// The same measure renumbering the banjo part gets.
export function renumber(part: Element, sequential: boolean) {
  if (sequential) directMeasures(part).forEach((measure, index) => measure.setAttribute('number', String(index + 1)));
}

export function sequentialNumbers(part: Element) {
  return directMeasures(part).every((measure, index) => measure.getAttribute('number') === String(index + 1));
}

// Repeats and endings belong to the whole score: the other parts take the
// banjo part's repeat and ending barlines.
export function copyRepeatBarlines(document: Document) {
  const banjo = scorePart(document);
  if (!banjo) return;
  const source = directMeasures(banjo);
  const repeatBarline = (barline: Element) => children(barline).some(item => item.localName === 'repeat' || item.localName === 'ending');
  for (const part of otherParts(document)) {
    const measures = directMeasures(part);
    if (measures.length !== source.length) continue;
    measures.forEach((measure, index) => {
      children(measure).filter(item => item.localName === 'barline' && repeatBarline(item)).forEach(item => measure.removeChild(item));
      for (const barline of children(source[index]).filter(item => item.localName === 'barline' && repeatBarline(item))) {
        const copy = document.importNode(barline, true) as Element;
        if (copy.getAttribute('location') === 'left') measure.insertBefore(copy, measure.firstChild);
        else measure.appendChild(copy);
      }
    });
  }
}

// Any fretted part that is not a drum part can be the one edited. The choice
// is kept in the score (the order of its parts does not change) and read by
// scorePart.
export function setEditedPart(source: string, partId: string): string {
  const document = parseDocument(source);
  const root = document.documentElement;
  const parts = children(root).filter(item => item.localName === 'part');
  const target = parts.find(item => item.getAttribute('id') === partId);
  if (!target) throw new Error('That part is no longer in the score.');
  if (!editablePart(document, target)) throw new Error('Only a fretted part can be edited; drum parts cannot be edited yet.');
  const current = scorePart(document);
  if (target === current) return source;
  // A 5th-string capo apart from the capo is kept for one banjo part only;
  // it would carry over to another banjo.
  const fiveLines = Array.from(target.getElementsByTagName('staff-lines')).some(lines => lines.textContent?.trim() === '5');
  if (fiveLines && descendants(root, 'miscellaneous-field').some(field => field.getAttribute('name') === 'playtab-fifth-string-capo')) {
    throw new Error('The banjo part has its own 5th-string capo setting, which Playtab keeps for one banjo part only, so another banjo part cannot be edited.');
  }
  const field = editedPartField(document) ?? (() => {
    const identification = ensureHeader(document, 'identification');
    const miscellaneous = child(identification, 'miscellaneous') ?? identification.appendChild(document.createElement('miscellaneous'));
    const created = miscellaneous.appendChild(document.createElement('miscellaneous-field'));
    created.setAttribute('name', EDITED_PART_FIELD);
    return created;
  })();
  field.textContent = partId;
  return new XMLSerializer().serializeToString(document);
}

// Parts whose sound was chosen in Playtab. The banjo part otherwise plays
// the banjo sound whatever its file says (see configureImportedPlayback).
export const CHOSEN_SOUNDS_FIELD = 'playtab-chosen-sounds';
export const PART_NAME_LIMIT = 60;

export function chosenSoundParts(document: Document): string[] {
  const field = descendants(document, 'miscellaneous-field').find(item => item.getAttribute('name') === CHOSEN_SOUNDS_FIELD);
  return text(field).split(',').map(id => id.trim()).filter(Boolean);
}

// Renames a part and sets the General MIDI sound (zero-based program) it
// plays with. Only the part list changes: no note moves.
export function setPartInstrument(source: string, partId: string, change: { name?: string; program?: number }): string {
  const document = parseDocument(source);
  const root = document.documentElement;
  const list = child(root, 'part-list');
  const listed = list && children(list).find(item => item.localName === 'score-part' && item.getAttribute('id') === partId);
  if (!list || !listed) throw new Error('That part is no longer in the score.');
  const scoreInstrument = () => {
    const existing = child(listed, 'score-instrument');
    if (existing) return existing;
    const created = document.createElement('score-instrument');
    created.setAttribute('id', `${partId}-I1`);
    listed.insertBefore(created, children(listed).find(item => ['player', 'midi-device', 'midi-instrument'].includes(item.localName)) ?? null);
    return created;
  };
  if (change.name !== undefined) {
    const name = change.name.replace(/\s+/g, ' ').trim();
    if (!name) throw new Error('Give the part a name.');
    if (name.length > PART_NAME_LIMIT) throw new Error(`A part name can be at most ${PART_NAME_LIMIT} characters.`);
    const partName = child(listed, 'part-name') ?? listed.insertBefore(document.createElement('part-name'), listed.firstChild);
    partName.textContent = name;
    const instrumentName = child(scoreInstrument(), 'instrument-name') ?? scoreInstrument().appendChild(document.createElement('instrument-name'));
    instrumentName.textContent = name;
  }
  if (change.program !== undefined) {
    if (!Number.isInteger(change.program) || change.program < 0 || change.program > 127) throw new Error('Choose a sound from the list.');
    let midi = child(listed, 'midi-instrument');
    if (!midi) {
      const used = descendants(list, 'midi-channel').map(item => Number(text(item)));
      const channel = Array.from({ length: 16 }, (_, index) => index + 1).find(value => value !== 10 && !used.includes(value)) ?? 1;
      midi = listed.appendChild(document.createElement('midi-instrument'));
      midi.setAttribute('id', scoreInstrument().getAttribute('id') ?? `${partId}-I1`);
      midi.appendChild(document.createElement('midi-channel')).textContent = String(channel);
    }
    if (text(child(midi, 'midi-channel')) === '10') throw new Error('A drum part plays drum sounds.');
    const program = child(midi, 'midi-program') ?? midi.insertBefore(document.createElement('midi-program'), children(midi).find(item => !['midi-channel', 'midi-name', 'midi-bank'].includes(item.localName)) ?? null);
    program.textContent = String(change.program + 1);
    // General MIDI sounds are in the first bank.
    const bank = child(midi, 'midi-bank');
    if (bank) bank.textContent = '1';
    const chosen = chosenSoundParts(document);
    if (!chosen.includes(partId)) {
      const identification = ensureHeader(document, 'identification');
      const miscellaneous = child(identification, 'miscellaneous') ?? identification.appendChild(document.createElement('miscellaneous'));
      const field = descendants(miscellaneous, 'miscellaneous-field').find(item => item.getAttribute('name') === CHOSEN_SOUNDS_FIELD)
        ?? miscellaneous.appendChild(document.createElement('miscellaneous-field'));
      field.setAttribute('name', CHOSEN_SOUNDS_FIELD);
      field.textContent = [...chosen, partId].join(',');
    }
  }
  return new XMLSerializer().serializeToString(document);
}

export type NewPart = { name: string; tuning: number[]; program: number; drums?: boolean; capo?: number };
export const PART_LIMIT = 16;

// A new part after the others: a rest filling each measure, with the
// score's time signatures, keys, repeats and endings. A drum part plays on
// General MIDI's drum channel; another part gets a free channel.
export function addMusicXmlPart(source: string, score: model.Score, spec: NewPart): { source: string; partId: string } {
  const document = parseDocument(source);
  const root = document.documentElement;
  const edited = scorePart(document);
  const list = child(root, 'part-list');
  const parts = children(root).filter(item => item.localName === 'part');
  const template = edited ? directMeasures(edited) : [];
  if (!edited || !list || !template.length || template.length !== score.masterBars.length) throw new Error('The score\'s measures cannot be matched safely.');
  if (parts.length >= PART_LIMIT) throw new Error(`A score can have at most ${PART_LIMIT} parts.`);
  const name = spec.name.replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Give the part a name.');
  if (name.length > PART_NAME_LIMIT) throw new Error(`A part name can be at most ${PART_NAME_LIMIT} characters.`);
  if (!spec.tuning.length || spec.tuning.length > 12 || spec.tuning.some(midi => !Number.isInteger(midi) || midi < 23 || midi > 96)) {
    throw new Error('A part needs one to twelve strings, each a note from B0 to C7.');
  }
  if (!Number.isInteger(spec.program) || spec.program < 0 || spec.program > 127) throw new Error('Choose a sound from the list.');
  const capo = spec.capo ?? 0;
  if (!Number.isInteger(capo) || capo < 0 || capo > 12) throw new Error('Capo must be a fret from 0 to 12.');

  const used = new Set(parts.map(item => item.getAttribute('id')));
  let number = parts.length + 1;
  while (used.has(`P${number}`)) number++;
  const partId = `P${number}`;
  const listed = list.appendChild(document.createElement('score-part'));
  listed.setAttribute('id', partId);
  listed.appendChild(document.createElement('part-name')).textContent = name;
  const instrument = listed.appendChild(document.createElement('score-instrument'));
  instrument.setAttribute('id', `${partId}-I1`);
  instrument.appendChild(document.createElement('instrument-name')).textContent = name;
  const midi = listed.appendChild(document.createElement('midi-instrument'));
  midi.setAttribute('id', `${partId}-I1`);
  const channels = descendants(list, 'midi-channel').map(item => Number(text(item)));
  const channel = spec.drums ? 10 : Array.from({ length: 16 }, (_, index) => index + 1).find(value => value !== 10 && !channels.includes(value)) ?? 1;
  midi.appendChild(document.createElement('midi-channel')).textContent = String(channel);
  midi.appendChild(document.createElement('midi-bank')).textContent = '1';
  midi.appendChild(document.createElement('midi-program')).textContent = String(spec.program + 1);

  // Whole measures of rest, in divisions that can hold each measure's rests.
  const lengths = score.masterBars.map(master => rationalTime(BigInt(master.calculateDuration()), 960n));
  const rests = lengths.map(length => fillRestTime(length));
  if (rests.some(values => !values.length)) throw new Error('A measure has no length to fill with rests.');
  const gcd = (a: bigint, b: bigint): bigint => b ? gcd(b, a % b) : a;
  const divisions = rests.flat().reduce((value, rest) => { const [, denominator] = durationTime(rest); return value / gcd(value, denominator) * denominator; }, 1n);
  const part = document.createElement('part');
  part.setAttribute('id', partId);
  template.forEach((source, index) => {
    const measure = part.appendChild(document.createElement('measure'));
    measure.setAttribute('number', source.getAttribute('number') ?? String(index + 1));
    if (source.getAttribute('implicit')) measure.setAttribute('implicit', source.getAttribute('implicit')!);
    const inherited = children(source).filter(item => item.localName === 'attributes').flatMap(attributes => children(attributes))
      .filter(item => item.localName === 'key' || item.localName === 'time');
    if (index === 0 || inherited.length) {
      const attributes = measure.appendChild(document.createElement('attributes'));
      if (index === 0) attributes.appendChild(document.createElement('divisions')).textContent = String(divisions);
      inherited.forEach(item => attributes.appendChild(document.importNode(item, true)));
      if (index === 0) {
        const clef = attributes.appendChild(document.createElement('clef'));
        clef.appendChild(document.createElement('sign')).textContent = 'TAB';
        clef.appendChild(document.createElement('line')).textContent = '5';
        const details = attributes.appendChild(document.createElement('staff-details'));
        details.appendChild(document.createElement('staff-lines')).textContent = String(spec.tuning.length);
        // MusicXML numbers tuning lines from the lowest string.
        spec.tuning.forEach((note, string) => {
          const tuning = details.appendChild(document.createElement('staff-tuning'));
          tuning.setAttribute('line', String(spec.tuning.length - string));
          const pitch = midiToPitch(note);
          tuning.appendChild(document.createElement('tuning-step')).textContent = pitch.step;
          if (pitch.alter) tuning.appendChild(document.createElement('tuning-alter')).textContent = String(pitch.alter);
          tuning.appendChild(document.createElement('tuning-octave')).textContent = String(pitch.octave);
        });
        if (capo) details.appendChild(document.createElement('capo')).textContent = String(capo);
      }
    }
    for (const value of rests[index]) {
      const [numerator, denominator] = durationTime(value);
      const rest = makeRest(document, '1', 1, value, numerator * divisions / denominator);
      rest.removeChild(child(rest, 'staff')!);
      measure.appendChild(rest);
    }
  });
  root.insertBefore(part, parts[parts.length - 1]?.nextSibling ?? null);
  copyRepeatBarlines(document);
  // The TablEdit instrument order (kept for TEF export) gets the new part.
  const order = descendants(root, 'miscellaneous-field').find(field => field.getAttribute('name') === 'playtab-tef-instrument-order');
  const indices = order?.textContent?.split(',').map(Number);
  if (order && indices?.length === parts.length) order.textContent = [...indices, parts.length].join(',');
  return { source: new XMLSerializer().serializeToString(document), partId };
}

const partElements = (document: Document) => children(document.documentElement).filter(item => item.localName === 'part');
const listedPart = (document: Document, partId: string) =>
  children(child(document.documentElement, 'part-list') ?? document.documentElement).find(item => item.localName === 'score-part' && item.getAttribute('id') === partId);
const miscellaneousField = (document: Document, name: string) =>
  descendants(document.documentElement, 'miscellaneous-field').find(field => field.getAttribute('name') === name);

// The notes a part holds, for confirming its removal.
export function partNoteCount(source: string, partId: string): number {
  const part = partElements(parseDocument(source)).find(item => item.getAttribute('id') === partId);
  return part ? descendants(part, 'note').filter(note => !child(note, 'rest')).length : 0;
}

// Removes a part. A score keeps at least one part that can be edited; if the
// edited part goes, the next one that can be edited is edited instead.
export function removeMusicXmlPart(source: string, partId: string): string {
  const document = parseDocument(source);
  const root = document.documentElement;
  const parts = partElements(document);
  const target = parts.find(item => item.getAttribute('id') === partId);
  if (!target) throw new Error('That part is no longer in the score.');
  if (!parts.some(item => item !== target && editablePart(document, item))) {
    throw new Error('A score needs at least one part to edit, so this part cannot be removed.');
  }
  const index = parts.indexOf(target);
  root.removeChild(target);
  const listed = listedPart(document, partId);
  listed?.parentNode?.removeChild(listed);
  if (text(editedPartField(document)) === partId) {
    const field = editedPartField(document)!;
    field.parentNode?.removeChild(field);
  }
  const chosen = miscellaneousField(document, CHOSEN_SOUNDS_FIELD);
  if (chosen) chosen.textContent = text(chosen).split(',').map(id => id.trim()).filter(id => id && id !== partId).join(',');
  // The remaining parts keep their TablEdit order.
  const order = miscellaneousField(document, 'playtab-tef-instrument-order');
  const indices = order?.textContent?.split(',').map(Number);
  if (order && indices?.length === parts.length) {
    const kept = indices.filter((_, at) => at !== index);
    order.textContent = kept.map(value => kept.filter(other => other < value).length).join(',');
  }
  return new XMLSerializer().serializeToString(document);
}

// Moves a part before the one above it or after the one below it. The
// order of parts is the order they are shown, printed and exported in, so
// a TablEdit instrument order kept from an import no longer applies.
export function moveMusicXmlPart(source: string, partId: string, direction: 'up' | 'down'): string {
  const document = parseDocument(source);
  const root = document.documentElement;
  const parts = partElements(document);
  const index = parts.findIndex(item => item.getAttribute('id') === partId);
  if (index < 0) throw new Error('That part is no longer in the score.');
  const neighbour = parts[index + (direction === 'up' ? -1 : 1)];
  if (!neighbour) return source;
  const target = parts[index];
  if (direction === 'up') root.insertBefore(target, neighbour);
  else root.insertBefore(target, neighbour.nextSibling);
  const listed = listedPart(document, partId);
  const other = listedPart(document, neighbour.getAttribute('id') ?? '');
  if (listed && other) {
    if (direction === 'up') other.parentNode!.insertBefore(listed, other);
    else other.parentNode!.insertBefore(listed, other.nextSibling);
  }
  const order = miscellaneousField(document, 'playtab-tef-instrument-order');
  order?.parentNode?.removeChild(order);
  return new XMLSerializer().serializeToString(document);
}
