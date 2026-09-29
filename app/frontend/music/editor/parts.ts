// A score can hold other instruments' parts after the banjo (a TablEdit band
// arrangement). The editor edits only the banjo part; these helpers keep
// the other parts' measures in step when a measure is added, removed,
// resized or given repeats, and name them when they cannot follow.
import { child, children, directMeasures, scorePart, text } from './xml';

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
