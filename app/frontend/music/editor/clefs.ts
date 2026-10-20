// Clef changes and key changes along the score.
//
// alphaTab draws the standard notation from the TAB staff, whose clef follows
// the instrument's range, so a clef the editor sets is kept as a score-level
// field (`playtab-clefs`: "part:measure:clef", comma separated) that the
// importer hands to the staff. It is also written as an ordinary <clef> on the
// notation staff, for other MusicXML programs. A clef holds from its measure
// until the next one; a measure with none follows the instrument.
import { child, children, descendants, directMeasures, drumPart, parseDocument, readDocument, scorePart, setText, sourceTabStaff, text, serializeDocument } from './xml';
import { ensureHeader } from './settings';
import { CLEFS, CLEF_FIELD, readClefChanges, type ClefChange, type ClefId } from '../clefChanges';

export { CLEFS, readClefChanges, type ClefChange, type ClefId };

// MusicXML's description of each clef.
const SIGNS: Record<ClefId, { sign: string; line: number; octave: number }> = {
  treble: { sign: 'G', line: 2, octave: 0 }, 'treble-8vb': { sign: 'G', line: 2, octave: -1 }, 'treble-8va': { sign: 'G', line: 2, octave: 1 },
  bass: { sign: 'F', line: 4, octave: 0 }, alto: { sign: 'C', line: 3, octave: 0 }, tenor: { sign: 'C', line: 4, octave: 0 }, percussion: { sign: 'percussion', line: 2, octave: 0 },
};

export type ClefInfo = {
  // The clef written at this measure, if one is.
  here: ClefId | null;
  // The clef in force at this measure; null follows the instrument.
  effective: ClefId | null;
};

function partId(document: Document) {
  const part = scorePart(document);
  if (!part) throw new Error('This source has no part to put a clef in.');
  return { part, id: part.getAttribute('id') ?? 'P1' };
}

export function inspectMusicXmlClef(source: string, measureIndex: number): ClefInfo {
  const { id } = partId(readDocument(source));
  const changes = readClefChanges(source).filter(change => change.part === id && change.measure <= measureIndex + 1);
  return { here: changes.find(change => change.measure === measureIndex + 1)?.clef ?? null, effective: changes.at(-1)?.clef ?? null };
}

function writeField(document: Document, changes: ClefChange[]) {
  const existing = descendants(document.documentElement, 'miscellaneous-field').find(item => item.getAttribute('name') === CLEF_FIELD);
  if (!changes.length) {
    if (existing) { const miscellaneous = existing.parentNode as Element; miscellaneous.removeChild(existing); if (!children(miscellaneous).length) miscellaneous.parentNode?.removeChild(miscellaneous); }
    return;
  }
  const identification = ensureHeader(document, 'identification');
  const miscellaneous = child(identification, 'miscellaneous') ?? identification.appendChild(document.createElement('miscellaneous'));
  const field = existing ?? miscellaneous.appendChild(document.createElement('miscellaneous-field'));
  field.setAttribute('name', CLEF_FIELD);
  field.textContent = changes.map(change => `${change.part}:${change.measure}:${change.clef}`).join(',');
}

// The measure's <attributes> (the first, which opens the measure), made if it has none.
function openingAttributes(measure: Element) {
  const existing = children(measure).find(item => item.localName === 'attributes');
  if (existing) return existing;
  const created = measure.ownerDocument!.createElement('attributes');
  measure.insertBefore(created, measure.firstChild);
  return created;
}

// MusicXML puts clefs after the key, time and staff count, before the staff details.
const AFTER_CLEF = ['staff-details', 'transpose', 'directive', 'measure-style'];

// The notation staff's own clef, for other MusicXML programs; a score with
// no notation staff has nothing to write.
function writeNotationClef(document: Document, measureIndex: number, clef: ClefId | null) {
  const { part } = partId(document);
  const tab = sourceTabStaff(document);
  const staves = [...new Set(descendants(part, 'note').map(note => Number(text(child(note, 'staff')) || '1')))];
  const notation = staves.filter(staff => staff !== tab).sort()[0];
  if (notation === undefined) return;
  const measure = directMeasures(part)[measureIndex];
  const existing = descendants(measure, 'clef').find(item => Number(item.getAttribute('number') ?? '1') === notation);
  // The opening clef is always there; a later one only while it is a change.
  const shown = clef ?? (measureIndex === 0 ? 'treble-8vb' : null);
  if (shown === null) {
    if (existing?.getAttribute('data-playtab-clef')) { const owner = existing.parentNode as Element; owner.removeChild(existing); if (!children(owner).length) owner.parentNode?.removeChild(owner); }
    return;
  }
  const element = existing ?? document.createElement('clef');
  element.setAttribute('number', String(notation));
  element.setAttribute('data-playtab-clef', 'yes');
  children(element).forEach(item => element.removeChild(item));
  const { sign, line, octave } = SIGNS[shown];
  setText(element, 'sign', sign);
  setText(element, 'line', String(line));
  if (octave) setText(element, 'clef-octave-change', String(octave));
  if (existing) return;
  const attributes = openingAttributes(measure);
  attributes.insertBefore(element, children(attributes).find(item => AFTER_CLEF.includes(item.localName)) ?? null);
}

// Puts a clef at a measure (it holds until the next one), or with 'auto'
// takes the change at that measure out so the instrument's clef returns.
export function setMusicXmlClef(source: string, measureIndex: number, clef: ClefId | 'auto'): string {
  if (clef !== 'auto' && !CLEFS.includes(clef)) throw new Error('Choose treble, treble 8vb, treble 8va, bass, alto, tenor or percussion.');
  const document = parseDocument(source);
  const { part, id } = partId(document);
  if (!directMeasures(part)[measureIndex]) throw new Error('This measure cannot be found.');
  // A pitched part's notes have no drum to draw, so the percussion clef would only show them on one line.
  if (clef === 'percussion' && !drumPart(document, part)) throw new Error('The percussion clef is for drum parts: a pitched part has no drum to draw.');
  const all = readClefChanges(source);
  const others = all.filter(change => !(change.part === id && change.measure === measureIndex + 1));
  if (clef === 'auto' && others.length === all.length) return source;
  const changes = clef === 'auto' ? others : [...others, { part: id, measure: measureIndex + 1, clef }];
  writeField(document, changes.sort((left, right) => left.measure - right.measure));
  writeNotationClef(document, measureIndex, clef === 'auto' ? null : clef);
  return serializeDocument(document);
}

export type KeyInfo = {
  // The key written at this measure, if one is (the opening key always is).
  here: number | null;
  // The key signature in force at this measure, in sharps (negative for flats).
  effective: number;
};

const keyOf = (measure: Element): number | null => {
  const key = descendants(measure, 'key')[0];
  const fifths = key ? Number(text(child(key, 'fifths'))) : NaN;
  return Number.isInteger(fifths) ? fifths : null;
};

export function inspectMusicXmlKey(source: string, measureIndex: number): KeyInfo {
  const { part } = partId(readDocument(source));
  const measures = directMeasures(part);
  let effective = 0;
  measures.slice(0, measureIndex + 1).forEach(measure => { effective = keyOf(measure) ?? effective; });
  return { here: measureIndex < measures.length ? keyOf(measures[measureIndex]) : null, effective };
}

// A key signature change at a measure (it holds until the next); null takes
// the change out. The opening key is set in Score settings.
export function setMusicXmlKey(source: string, measureIndex: number, fifths: number | null): string {
  if (fifths !== null && (!Number.isInteger(fifths) || fifths < -7 || fifths > 7)) throw new Error('Choose a key signature from 7 flats to 7 sharps.');
  if (measureIndex === 0) throw new Error('The opening key signature is set in Score settings.');
  const document = parseDocument(source);
  const { part } = partId(document);
  const measure = directMeasures(part)[measureIndex];
  if (!measure) throw new Error('This measure cannot be found.');
  const key = descendants(measure, 'key')[0];
  if (fifths === null) {
    if (!key) return source;
    const attributes = key.parentNode as Element;
    attributes.removeChild(key);
    if (!children(attributes).length) attributes.parentNode?.removeChild(attributes);
    return serializeDocument(document);
  }
  if (key) setText(key, 'fifths', String(fifths));
  else {
    const attributes = openingAttributes(measure);
    const created = document.createElement('key');
    setText(created, 'fifths', String(fifths));
    // After the divisions, before everything else.
    attributes.insertBefore(created, children(attributes).find(item => item.localName !== 'divisions') ?? null);
  }
  return serializeDocument(document);
}
