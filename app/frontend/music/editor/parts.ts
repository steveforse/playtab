// A score can hold other instruments' parts after the banjo (a TablEdit band
// arrangement). The editor edits only the banjo part; these helpers keep
// the other parts' measures in step when a measure is added, removed,
// resized or given repeats, and name them when they cannot follow.
import { child, children, descendants, directMeasures, parseDocument, scorePart, text } from './xml';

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

// With several five-string parts (lead and backup banjo), the one edited
// is the first. Moving another to the front makes it the banjo part; the
// TablEdit instrument order kept for TEF export follows the parts.
export function makeMainBanjoPart(source: string, partId: string): string {
  const document = parseDocument(source);
  const root = document.documentElement;
  const parts = children(root).filter(item => item.localName === 'part');
  const target = parts.find(item => item.getAttribute('id') === partId);
  if (!target) throw new Error('That part is no longer in the score.');
  if (!Array.from(target.getElementsByTagName('staff-lines')).some(lines => lines.textContent?.trim() === '5')) {
    throw new Error('Only a five-string banjo part can be the part you edit.');
  }
  if (target === parts[0]) return source;
  // A 5th-string capo apart from the capo is kept for the banjo part only;
  // it would carry over to the other banjo.
  if (descendants(root, 'miscellaneous-field').some(field => field.getAttribute('name') === 'playtab-fifth-string-capo')) {
    throw new Error('The banjo part has its own 5th-string capo setting, which Playtab keeps for one banjo part only, so another part cannot be made the one you edit.');
  }
  const order = descendants(root, 'miscellaneous-field').find(field => field.getAttribute('name') === 'playtab-tef-instrument-order');
  const indices = order?.textContent?.split(',').map(Number);
  if (order && indices?.length === parts.length) {
    const from = parts.indexOf(target);
    order.textContent = [indices[from], ...indices.filter((_, index) => index !== from)].join(',');
  }
  const list = child(root, 'part-list');
  const listed = list && children(list).find(item => item.localName === 'score-part' && item.getAttribute('id') === partId);
  const firstListed = list && children(list).find(item => item.localName === 'score-part');
  if (list && listed && firstListed && listed !== firstListed) list.insertBefore(listed, firstListed);
  root.insertBefore(target, parts[0]);
  return new XMLSerializer().serializeToString(document);
}
