// Measure repeats: a measure written as a "%" sign that repeats the one before it. In MusicXML that
// is a <measure-repeat type="start"> in the measure's attributes and a <measure-repeat type="stop">
// in the measure after the run; alphaTab clears the marked bar, draws the sign and plays the
// previous bar. The marked measure keeps its notes in the source, so turning the repeat off
// brings them back untouched.
import { children, directMeasures, parseDocument, readDocument, scorePart, serializeDocument } from './xml';

const repeatsOf = (measure: Element): Element[] => children(measure).filter(item => item.localName === 'attributes')
  .flatMap(attributes => children(attributes).filter(item => item.localName === 'measure-style').flatMap(style => children(style).filter(item => item.localName === 'measure-repeat')));

const isStart = (repeat: Element) => repeat.getAttribute('type') === 'start';

function measuresOf(document: Document) {
  const part = scorePart(document);
  if (!part) throw new Error('This score has no part to edit.');
  return directMeasures(part);
}

// Whether the measure is written as a repeat of the one before it.
export function inspectMusicXmlMeasureRepeat(source: string, measureIndex: number): boolean {
  const measure = measuresOf(readDocument(source))[measureIndex];
  return Boolean(measure && repeatsOf(measure).some(isStart));
}

function removeRepeat(repeat: Element) {
  const style = repeat.parentNode as Element;
  style.removeChild(repeat);
  if (children(style).length) return;
  const attributes = style.parentNode as Element;
  attributes.removeChild(style);
  if (!children(attributes).length) attributes.parentNode?.removeChild(attributes);
}

function addRepeat(document: Document, measure: Element, type: 'start' | 'stop') {
  let attributes = children(measure).find(item => item.localName === 'attributes');
  if (!attributes) {
    attributes = document.createElement('attributes');
    measure.insertBefore(attributes, measure.firstChild);
  }
  let style = children(attributes).find(item => item.localName === 'measure-style');
  if (!style) {
    style = document.createElement('measure-style');
    // measure-style comes last in <attributes>.
    attributes.appendChild(style);
  }
  const repeat = document.createElement('measure-repeat');
  repeat.setAttribute('type', type);
  if (type === 'start') {
    repeat.setAttribute('slashes', '1');
    repeat.textContent = '1';
  }
  style.appendChild(repeat);
}

// Turns the repeat on or off for each measure given (zero-based). The first measure has nothing
// before it to repeat.
export function setMusicXmlMeasureRepeat(source: string, measureIndices: number[], on: boolean): string {
  if (!measureIndices.length) throw new Error('Select a measure first.');
  const document = parseDocument(source);
  const measures = measuresOf(document);
  for (const index of measureIndices) {
    const measure = measures[index];
    if (!measure) throw new Error('This measure cannot be found.');
    if (on && index === 0) throw new Error('The first measure has no measure before it to repeat.');
    const starts = repeatsOf(measure).filter(isStart);
    if (on && !starts.length) addRepeat(document, measure, 'start');
    if (!on) starts.forEach(removeRepeat);
  }
  // Each run of repeats ends with a stop in the measure after it; stops left behind by an edit go.
  measures.forEach(measure => repeatsOf(measure).filter(repeat => !isStart(repeat)).forEach(removeRepeat));
  measures.forEach((measure, index) => {
    const after = measures[index + 1];
    if (repeatsOf(measure).some(isStart) && after && !repeatsOf(after).some(isStart)) addRepeat(document, after, 'stop');
  });
  return serializeDocument(document);
}
