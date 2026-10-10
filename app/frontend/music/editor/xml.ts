// DOM, pitch and parsing helpers shared by every editing command.
import { cloneSourceDocument, derived, readSourceDocument, rememberSourceDocument } from '../xml-cache';

export const children = (node: Element) => Array.from(node.childNodes).filter((child): child is Element => child.nodeType === 1);

export const child = (node: Element, name: string) => {
  const nodes = node.childNodes;
  for (let index = 0; index < nodes.length; index++) {
    const candidate = nodes[index];
    if (candidate.nodeType === 1 && (candidate as Element).localName === name) return candidate as Element;
  }
  return undefined;
};

// Elements named name in any namespace, in document order.
export const descendants = (node: Element | Document, name: string) => Array.from(node.getElementsByTagNameNS('*', name));

export const directMeasures = (part: Element) => children(part).filter(candidate => candidate.localName === 'measure');

export const text = (node: Element | undefined) => node?.textContent?.trim() ?? '';

// A shared, cached parse for read-only inspection. Never mutate its result.
export function readDocument(source: string) {
  const document = readSourceDocument(source);
  if (document.getElementsByTagName('parsererror').length || document.documentElement.localName !== 'score-partwise') {
    throw new Error('Invalid MusicXML.');
  }
  return document;
}

// A fresh copy to edit: a clone of the shared parse, which is much faster
// than parsing a long score again.
export function parseDocument(source: string) {
  return cloneSourceDocument(readDocument(source));
}

// A command's edited document as MusicXML. The document becomes the shared
// parse of the result (see rememberSourceDocument), so it must not be changed
// afterwards.
export function serializeDocument(document: Document) {
  document.normalize();
  const source = new XMLSerializer().serializeToString(document);
  rememberSourceDocument(source, document);
  return source;
}

// The part chosen for editing, kept in the score's identification.
export const EDITED_PART_FIELD = 'playtab-edited-part';

export function editedPartField(document: Document): Element | undefined {
  const miscellaneous = child(child(document.documentElement, 'identification') ?? document.documentElement, 'miscellaneous');
  return miscellaneous && children(miscellaneous).find(item => item.localName === 'miscellaneous-field' && item.getAttribute('name') === EDITED_PART_FIELD);
}

// A drum part plays on General MIDI channel 10; its tab lines are drums.
export function drumPart(document: Document, part: Element): boolean {
  const listed = children(child(document.documentElement, 'part-list') ?? document.documentElement)
    .find(item => item.localName === 'score-part' && item.getAttribute('id') === part.getAttribute('id'));
  return Boolean(listed && Array.from(listed.getElementsByTagName('midi-channel')).some(channel => channel.textContent?.trim() === '10'));
}

// Tablature parts (strings, or a drum part's lanes) can be edited.
export function editablePart(_document: Document, part: Element): boolean {
  return part.getElementsByTagName('staff-lines').length > 0;
}

// The edited part: the one chosen for editing, else the first whose staff
// has five lines (a score can hold other instruments' parts too), else the
// first editable part, else the first part. Parts are direct children of
// score-partwise; avoid walking every element.
export function scorePart(document: Document): Element | undefined {
  const parts = children(document.documentElement).filter(item => item.localName === 'part');
  const chosen = text(editedPartField(document));
  if (chosen) {
    const part = parts.find(item => item.getAttribute('id') === chosen);
    if (part && editablePart(document, part)) return part;
  }
  const fiveLines = (part: Element) => Array.from(part.getElementsByTagName('staff-lines')).some(lines => lines.textContent?.trim() === '5');
  // Unless chosen, a drum part is edited only when there is nothing else.
  const fretted = (part: Element) => editablePart(document, part) && !drumPart(document, part);
  return parts.find(part => fiveLines(part) && fretted(part)) ?? parts.find(fretted) ?? parts.find(part => editablePart(document, part)) ?? parts[0];
}

export const tabStaffCache = new WeakMap<Document, number>();

export function sourceTabStaff(document: Document): number {
  return derived(tabStaffCache, document, () => computeTabStaff(document));
}

// The edited part's tablature staff: the one given string tunings (a part
// can also have a standard-notation staff), else the one given staff lines.
export function computeTabStaff(document: Document): number {
  const part = scorePart(document);
  const details = part ? descendants(part, 'staff-details') : [];
  const tab = details.find(item => child(item, 'staff-tuning')) ?? details.find(item => child(item, 'staff-lines'));
  return Number(tab?.getAttribute('number') || '1');
}

export function midiToPitch(midi: number) {
  const names: [string, number][] = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
  const [step, alter] = names[((midi % 12) + 12) % 12];
  return { step, alter, octave: Math.floor(midi / 12) - 1 };
}

export function ensure(parent: Element, name: string) {
  const existing = child(parent, name);
  if (existing) return existing;
  const created = parent.ownerDocument!.createElement(name);
  parent.appendChild(created);
  return created;
}

export function setText(parent: Element, name: string, value: string) {
  ensure(parent, name).textContent = value;
}

export function removeChildren(parent: Element, name: string) {
  children(parent).filter(item => item.localName === name).forEach(item => parent.removeChild(item));
}

export function setPitch(note: Element, midi: number) {
  const pitch = ensure(note, 'pitch');
  const value = midiToPitch(midi);
  setText(pitch, 'step', value.step);
  if (value.alter) {
    const alter = child(pitch, 'alter') ?? pitch.ownerDocument!.createElement('alter');
    alter.textContent = String(value.alter);
    pitch.insertBefore(alter, child(pitch, 'octave') ?? null);
  } else removeChildren(pitch, 'alter');
  setText(pitch, 'octave', String(value.octave));
  // A forced accidental belonged to the pitch it was set on.
  removeChildren(note, 'accidental');
}

export const noteTechnical = (note: Element) => child(child(note, 'notations') ?? note, 'technical');

export const tabStringOf = (note: Element) => Number(text(child(noteTechnical(note) ?? note, 'string')));

export const tabFretOf = (note: Element) => Number(text(child(noteTechnical(note) ?? note, 'fret')));

export function ensureNotations(note: Element) {
  const existing = child(note, 'notations');
  if (existing) return existing;
  const created = note.ownerDocument!.createElement('notations');
  note.insertBefore(created, children(note).find(item => ['lyric', 'play', 'listen'].includes(item.localName)) ?? null);
  return created;
}

export function placeLyric(note: Element, lyric: Element, verse: number) {
  const later = children(note).find(item => item.localName === 'lyric' && Number(item.getAttribute('number') ?? '1') > verse)
    ?? children(note).find(item => ['play', 'listen'].includes(item.localName));
  note.insertBefore(lyric, later ?? null);
}

export const pitchMidi = (pitch: Element | undefined) => {
  if (!pitch) return null;
  const step = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[text(child(pitch, 'step'))];
  const octave = Number(text(child(pitch, 'octave')));
  const alter = Number(text(child(pitch, 'alter')) || '0');
  return step === undefined || !Number.isInteger(octave) || !Number.isInteger(alter) ? null : (octave + 1) * 12 + step + alter;
};

export const tuningMidi = (tuning: Element) => {
  const step = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[text(child(tuning, 'tuning-step'))];
  const octave = Number(text(child(tuning, 'tuning-octave')));
  const alter = Number(text(child(tuning, 'tuning-alter')) || '0');
  return step === undefined || !Number.isInteger(octave) || !Number.isInteger(alter) ? null : (octave + 1) * 12 + step + alter;
};

export function parseMeasure(xml: string) {
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length || parsed.documentElement.localName !== 'measure') throw new Error('The clipboard content is not a measure.');
  return parsed.documentElement;
}
