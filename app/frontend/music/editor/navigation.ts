// Navigation marks on a measure: segno and coda signs, To Coda, Fine, D.C. and
// D.S. alphaTab draws the signs and the words, and plays the jumps. A sign is
// a direction at the start of the measure; a jump is a measure-level <sound>
// (the form Playtab's TEF import writes). A D.C. or D.S. is read as "al Coda"
// or "al Fine" when the score has a To Coda or a Fine.
import { children, descendants, directMeasures, parseDocument, readDocument, scorePart, serializeDocument } from './xml';

export const NAVIGATION = ['segno', 'coda', 'to-coda', 'fine', 'dacapo', 'dalsegno'] as const;
export type NavigationMark = (typeof NAVIGATION)[number];

// The attribute of a measure-level <sound> that makes each jump.
const SOUNDS: Record<Exclude<NavigationMark, 'segno' | 'coda'>, [string, string]> = {
  'to-coda': ['tocoda', 'coda'], fine: ['fine', 'yes'], dacapo: ['dacapo', 'yes'], dalsegno: ['dalsegno', 'segno'],
};

function measureOf(document: Document, measureIndex: number) {
  const part = scorePart(document);
  const measure = part && directMeasures(part)[measureIndex];
  if (!measure) throw new Error('This measure cannot be found.');
  return measure;
}

// Sound elements that belong to the measure itself (not inside a direction).
const soundsOf = (measure: Element) => children(measure).filter(item => item.localName === 'sound');

function signOf(measure: Element, sign: 'segno' | 'coda') {
  return children(measure).filter(item => item.localName === 'direction' && descendants(item, sign).length > 0);
}

function present(measure: Element, mark: NavigationMark): Element[] {
  if (mark === 'segno' || mark === 'coda') return signOf(measure, mark);
  const [attribute] = SOUNDS[mark];
  return soundsOf(measure).filter(sound => sound.hasAttribute(attribute));
}

// The marks a measure carries.
export function inspectMusicXmlNavigation(source: string, measureIndex: number): NavigationMark[] {
  const measure = measureOf(readDocument(source), measureIndex);
  return NAVIGATION.filter(mark => present(measure, mark).length > 0);
}

function add(document: Document, measure: Element, mark: NavigationMark) {
  if (mark === 'segno' || mark === 'coda') {
    const direction = document.createElement('direction');
    direction.setAttribute('placement', 'above');
    const type = document.createElement('direction-type');
    type.appendChild(document.createElement(mark));
    direction.appendChild(type);
    const sound = document.createElement('sound');
    sound.setAttribute(mark, mark);
    direction.appendChild(sound);
    // At the start of the measure, before its first note or direction.
    measure.insertBefore(direction, children(measure).find(item => ['note', 'backup', 'forward', 'harmony', 'direction'].includes(item.localName)) ?? null);
    return;
  }
  const [attribute, value] = SOUNDS[mark];
  const sound = document.createElement('sound');
  sound.setAttribute(attribute, value);
  // At the end of the measure, before its closing barline.
  measure.insertBefore(sound, children(measure).find(item => item.localName === 'barline' && item.getAttribute('location') === 'right') ?? null);
}

function remove(element: Element) {
  const parent = element.parentNode as Element;
  parent.removeChild(element);
}

// Plays the jumps the way alphaTab's playback does (see MidiPlaybackController)
// and says whether it comes to an end. A Coda placed before the D.C. or D.S.
// that leads to it, or in the same measure, sends playback round forever, and
// this would freeze the page generating the audio.
export function jumpsEnd(marks: ReadonlySet<NavigationMark>[]): boolean {
  const has = (mark: NavigationMark) => marks.some(set => set.has(mark));
  // A D.C. or D.S. is "al Coda" when the score has a To Coda, else "al Fine" when it has a Fine.
  const form = has('to-coda') ? 2 : has('fine') ? 4 : 1;
  const find = (mark: NavigationMark, from: number, backwardsFirst: boolean) => {
    const forwards = () => { for (let at = from; at < marks.length; at++) if (marks[at].has(mark)) return at; return -1; };
    const backwards = () => { for (let at = from; at >= 0; at--) if (marks[at].has(mark)) return at; return -1; };
    const first = backwardsFirst ? backwards() : forwards();
    return first !== -1 ? first : backwardsFirst ? forwards() : backwards();
  };
  let index = 0;
  let state = 0;
  for (let steps = 0; steps < marks.length * 6 + 60; steps++) {
    if (index >= marks.length) return true;
    const here = marks[index];
    if (state === 0 && here.has('dacapo')) { index = 0; state = form; continue; }
    if (state === 0 && here.has('dalsegno')) {
      const segno = find('segno', index, true);
      if (segno !== -1) { index = segno; state = form; continue; }
    }
    if (state === 2 && here.has('to-coda')) {
      const coda = find('coda', index, false);
      if (coda === -1) index++; else { index = coda; state = 0; }
      continue;
    }
    if (state === 4 && here.has('fine')) return true;
    index++;
  }
  return false;
}

// Puts a mark on a measure, or takes it off. The signs go once per measure.
export function setMusicXmlNavigation(source: string, measureIndex: number, mark: NavigationMark, on: boolean): string {
  if (!NAVIGATION.includes(mark)) throw new Error('Choose segno, coda, To Coda, Fine, D.C. or D.S.');
  const document = parseDocument(source);
  const measure = measureOf(document, measureIndex);
  const found = present(measure, mark);
  if (on === (found.length > 0)) return source;
  if (on) {
    add(document, measure, mark);
    const marks = directMeasures(scorePart(document)!).map(item => new Set(NAVIGATION.filter(each => present(item, each).length > 0)));
    if (!jumpsEnd(marks)) {
      throw new Error('Playback would go round in circles with that mark. A Coda sign belongs after the D.C. or D.S. measure that leads to it, and in a measure of its own.');
    }
  } else found.forEach(element => {
    // A jump's <sound> may carry other attributes (a tempo); only the mark's goes.
    if (element.localName === 'sound' && element.attributes.length > 1) element.removeAttribute(SOUNDS[mark as keyof typeof SOUNDS][0]);
    else remove(element);
  });
  return serializeDocument(document);
}
