// The style of a measure's closing barline: single, double, final, dashed, dotted or heavy, as the
// <bar-style> of the measure's right <barline>. alphaTab reads and draws the style. A barline that
// carries a repeat sign belongs to the repeat, which is edited as a repeat.
import { child, children, directMeasures, parseDocument, readDocument, scorePart, serializeDocument, text } from './xml';
import { repeatBarline } from './repeats';

// MusicXML's name for each style; `regular` is the default and writes nothing.
export const BARLINES = { regular: null, double: 'light-light', final: 'light-heavy', dashed: 'dashed', dotted: 'dotted', heavy: 'heavy' } as const;
export type BarlineStyle = keyof typeof BARLINES;
export const BARLINE_STYLES = Object.keys(BARLINES) as BarlineStyle[];

function measuresOf(document: Document) {
  const part = scorePart(document);
  if (!part) throw new Error('This score has no part to edit.');
  return directMeasures(part);
}

const rightBarline = (measure: Element) => children(measure).find(item => item.localName === 'barline' && (item.getAttribute('location') ?? 'right') === 'right');

// The style the measure's closing barline is written in.
export function inspectMusicXmlBarline(source: string, measureIndex: number): BarlineStyle {
  const measures = measuresOf(readDocument(source));
  // alphaTab always draws a final barline at the score's end, regardless of
  // the source measure's explicit style.
  if (measureIndex === measures.length - 1 && measures.length > 0) return 'final';
  const measure = measures[measureIndex];
  const written = measure && rightBarline(measure) && text(child(rightBarline(measure)!, 'bar-style'));
  return BARLINE_STYLES.find(style => BARLINES[style] === written) ?? 'regular';
}

// Gives each measure (zero-based) the closing barline style. A measure that ends in a repeat sign
// keeps it: remove the repeat first.
export function setMusicXmlBarlines(source: string, measureIndices: number[], style: BarlineStyle): string {
  if (!(style in BARLINES)) throw new Error('Choose a barline from the list.');
  if (!measureIndices.length) throw new Error('Select a measure first.');
  const document = parseDocument(source);
  const measures = measuresOf(document);
  const selected = [...new Set(measureIndices)];
  for (const index of selected) if (!measures[index]) throw new Error('This measure cannot be found.');
  const editable = selected.filter(index => index < measures.length - 1);
  if (!editable.length) throw new Error('The final measure always uses a final barline.');
  for (const index of editable) {
    const measure = measures[index];
    const existing = rightBarline(measure);
    if (existing && child(existing, 'repeat')) throw new Error(`Measure ${index + 1} ends with a repeat sign; remove the repeat before changing its barline.`);
    const value = BARLINES[style];
    if (value === null) {
      if (existing) {
        children(existing).filter(item => item.localName === 'bar-style').forEach(item => existing.removeChild(item));
        if (!children(existing).length) measure.removeChild(existing);
      }
      continue;
    }
    const barline = repeatBarline(document, measure, 'right');
    const bar = child(barline, 'bar-style') ?? (() => {
      const created = document.createElement('bar-style');
      // bar-style is the first thing in a <barline>.
      barline.insertBefore(created, barline.firstChild);
      return created;
    })();
    bar.textContent = value;
  }
  return serializeDocument(document);
}
