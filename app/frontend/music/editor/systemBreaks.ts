// A system break: the measure starts a new line of the score. In MusicXML that is
// <print new-system="yes"/> at the start of the measure; alphaTab's page layout (the paginated and
// vertical views) starts a new system there. The first measure always starts one.
import { children, directMeasures, parseDocument, readDocument, scorePart, serializeDocument } from './xml';

function measuresOf(document: Document) {
  const part = scorePart(document);
  if (!part) throw new Error('This score has no part to edit.');
  return directMeasures(part);
}

const printOf = (measure: Element) => children(measure).find(item => item.localName === 'print');

// Whether the measure is written to start a new system.
export function inspectMusicXmlSystemBreak(source: string, measureIndex: number): boolean {
  const measure = measuresOf(readDocument(source))[measureIndex];
  return Boolean(measure && printOf(measure)?.getAttribute('new-system') === 'yes');
}

// Starts a new system at the measure (zero-based), or takes the break away.
export function setMusicXmlSystemBreak(source: string, measureIndex: number, on: boolean): string {
  const document = parseDocument(source);
  const measure = measuresOf(document)[measureIndex];
  if (!measure) throw new Error('This measure cannot be found.');
  if (on && measureIndex === 0) throw new Error('The first measure always starts a system.');
  let print = printOf(measure);
  if (on) {
    if (!print) {
      print = document.createElement('print');
      // <print> comes first in a measure, before its attributes.
      measure.insertBefore(print, measure.firstChild);
    }
    print.setAttribute('new-system', 'yes');
  } else if (print) {
    print.removeAttribute('new-system');
    // A <print> that says nothing else goes with it.
    if (!print.attributes.length && !children(print).length) measure.removeChild(print);
  }
  return serializeDocument(document);
}
