// Feel (straight, swung or dotted eighths) that changes at a measure. Score
// settings owns the opening feel in measure 1; a change here lasts until the
// next one, as alphaTab plays it.
import { directMeasures, parseDocument, readDocument, scorePart } from './xml';
import { measureHasFeel, readFeel, writeFeel, type Feel } from './settings';

export type FeelInfo = { feel: Feel; inherited: Feel; local: boolean; opening: boolean };

function measuresOf(document: Document, measureIndex: number) {
  const part = scorePart(document);
  const measures = part ? directMeasures(part) : [];
  if (!measures[measureIndex]) throw new Error('The selected measure cannot be identified safely.');
  return measures;
}

function feelBefore(measures: Element[], measureIndex: number): Feel {
  for (let index = measureIndex - 1; index >= 0; index--) if (measureHasFeel(measures[index])) return readFeel(measures[index]);
  return 'straight';
}

export function inspectMusicXmlFeel(source: string, measureIndex: number): FeelInfo {
  const measures = measuresOf(readDocument(source), measureIndex);
  const inherited = feelBefore(measures, measureIndex);
  const local = measureHasFeel(measures[measureIndex]);
  return { feel: local ? readFeel(measures[measureIndex]) : inherited, inherited, local, opening: measureIndex === 0 };
}

// Sets the feel from this measure on (null removes the change). A feel the
// measure would inherit anyway is not written.
export function setMusicXmlFeel(source: string, measureIndex: number, feel: Feel | null): string {
  if (measureIndex === 0) throw new Error('Set the opening feel in Score settings.');
  const document = parseDocument(source);
  const measures = measuresOf(document, measureIndex);
  const inherited = feelBefore(measures, measureIndex);
  writeFeel(document, measures[measureIndex], feel === null || feel === inherited ? null : feel);
  return new XMLSerializer().serializeToString(document);
}
