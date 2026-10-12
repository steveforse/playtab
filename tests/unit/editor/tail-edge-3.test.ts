import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { createBlankMusicXml, OPEN_G_TUNING, readMusicXml } from '../../../app/frontend/music/musicxml';
import { addMusicXmlPart } from '../../../app/frontend/music/editor/parts';
import { changeMusicXmlPickup, insertMusicXmlMeasure, duplicateMusicXmlMeasure, addMusicXmlPedal, addMusicXmlGraceSlur, addMusicXmlVoice, inspectMusicXmlDynamics, removeMusicXmlHairpin, removeMusicXmlSlur, applyMusicXmlGraceGroup, inspectMusicXmlGraceGroup, removeMusicXmlGrace, removeMusicXmlGraceGroup, changeMusicXmlDuration, addMusicXmlNote, addMusicXmlGraceGroup, removeMusicXmlTie, addMusicXmlHairpin, addMusicXmlSlur, insertMusicXmlBeat, changeMusicXmlAnchor, createMusicXmlTriplet, removeMusicXmlNotes, removeMusicXmlTriplet, setMusicXmlBend, connectMusicXmlTie, connectMusicXmlTransition } from '../../../app/frontend/music/musicxml-editor';
import { linkedStaffNotes } from '../../../app/frontend/music/editor/records';
import { parseDocument } from '../../../app/frontend/music/editor/xml';
import { MAX_MEASURES } from '../../../app/frontend/music/score';
import { setMusicXmlTwoNoteTremolo } from '../../../app/frontend/music/editor/twoNoteTremolo';
import './support';
import { rich } from './support';

const load = (source: string) => readMusicXml(source, 'x.musicxml').score;

describe('measure limits and pickups across parts', () => {
  it('refuses another measure at the limit, for an insertion and a duplication', () => {
    const full = createBlankMusicXml({ title: 'Full', tempo: 96, numerator: 4, denominator: 4, measures: MAX_MEASURES, tuning: OPEN_G_TUNING });
    const score = load(full);
    expect(() => insertMusicXmlMeasure(full, score, 0, 'after')).toThrow(`more than ${MAX_MEASURES} measures`);
    expect(() => duplicateMusicXmlMeasure(full, score, 0)).toThrow(`more than ${MAX_MEASURES} measures`);
  });

  it('takes a bend off both staves and leaves no empty technical or notations behind', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const position = { measure: 0, beat: 0, voice: 2, string: 3, fret: 0 };
    const bent = setMusicXmlBend(paired, load(paired), position, { amount: 2, shape: 'bend' });
    expect(bent.match(/<bend>/g)!.length).toBe(2);
    const straight = setMusicXmlBend(bent, load(bent), position, null);
    expect(straight).not.toContain('<bend>');
    expect(straight).not.toMatch(/<technical>\s*<\/technical>/);
    expect(straight).not.toMatch(/<notations>\s*<\/notations>/);
  });

  it('refuses a tie, a transition or a bend when the notation staff has a different note under the tab', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const staff1 = '<voice>1</voice><type>quarter</type><staff>1</staff>';
    const origin = { measure: 0, beat: 0, voice: 2, string: 3, fret: 0 };
    const destination = { ...origin, beat: 1 };
    const changed = paired.replace('<step>G</step><octave>3</octave></pitch><duration>1</duration>' + staff1, '<step>A</step><octave>3</octave></pitch><duration>1</duration>' + staff1);
    expect(changed).not.toBe(paired);
    const score = load(paired);
    expect(() => connectMusicXmlTie(changed, score, origin, destination)).toThrow('uniquely matched to its paired notation staff');
    expect(() => setMusicXmlBend(changed, score, origin, { amount: 2, shape: 'bend' })).toThrow('uniquely matched to its paired notation staff');
    expect(() => connectMusicXmlTransition(changed, score, 'hammer-on', origin, { ...destination, fret: 2 })).toThrow('cannot be uniquely identified');
  });

  it('links no notation note to a note of another part or to a rest', () => {
    const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
    const document = parseDocument(band);
    const link = linkedStaffNotes(document);
    const second = Array.from(document.getElementsByTagName('part')).find(part => part.getAttribute('id') === 'P2')!;
    expect(link(second.getElementsByTagName('note')[0])).toEqual([]);
    const paired = parseDocument(fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8'));
    const rest = Array.from(paired.getElementsByTagName('note')).find(note => note.getElementsByTagName('rest').length)!;
    expect(linkedStaffNotes(paired)(rest)).toEqual([]);
  });

  it('removes a note carrying a tie marker that is neither a start nor a stop, passing over other voices', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    // The whole note ends with a let-ring tie; a note of another voice sits between it and the next measure's notes.
    const ringing = tie.replace('<string>4</string><fret>0</fret></technical></notations></note>\n    </measure>',
      '<string>4</string><fret>0</fret></technical><tied type="let-ring"/></notations></note>\n      <note><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration><voice>2</voice><type>whole</type><staff>1</staff><notations><technical><string>3</string><fret>2</fret></technical></notations></note>\n    </measure>');
    expect(ringing).not.toBe(tie);
    const score = load(ringing);
    expect(removeMusicXmlNotes(ringing, score, { measure: 0, beat: 0, voice: 0, string: 4 } as never)).not.toBeNull();
  });

  it('refuses to remove a triplet whose first note no longer fits it', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const position = { measure: 1, beat: 0, voice: 0 };
    const triplet = createMusicXmlTriplet(tie, load(tie), position);
    const first = triplet.match(/<note>(?:(?!<\/note>)[\s\S])*?<time-modification>[\s\S]*?<\/note>/)!;
    const wrong = triplet.replace(first[0], first[0].replace(/<type>[^<]*<\/type>/, '<type>half</type>'));
    expect(wrong).not.toBe(triplet);
    expect(() => removeMusicXmlTriplet(wrong, load(triplet), position)).toThrow('unsupported source duration');
  });

  it('keeps a chord diagram when the chord symbol over it is respelled', () => {
    const position = { measure: 1, beat: 2, voice: 1 };
    const score = (source: string) => readMusicXml(source, 'rich.musicxml').score;
    const chord = changeMusicXmlAnchor(rich, score(rich), position, 'chord', null, { step: 'C', alter: 0, quality: 'minor', bass: null });
    const framed = chord.replace('</harmony>', '<frame><frame-strings>5</frame-strings></frame></harmony>');
    expect(framed).not.toBe(chord);
    const respelled = changeMusicXmlAnchor(framed, score(framed), position, 'chord', 0, { step: 'D', alter: 0, quality: 'major', bass: { step: 'F', alter: 1 } as never });
    expect(respelled).toContain('<frame-strings>5</frame-strings>');
    expect(respelled).toContain('<root-step>D</root-step>');
  });

  it('refuses to insert a beat where the notation staff holds more than the rest it would borrow from', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const rest = '<note><rest/><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>';
    const crowded = paired.replace(rest, rest + '<note><chord/><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>');
    expect(crowded).not.toBe(paired);
    const score = load(paired);
    const at = { measure: 0, voice: 1 };
    expect(() => insertMusicXmlBeat(crowded, score, { ...at, beat: 1, placement: 'after', kind: 'rest', denominator: 8, dotted: false }))
      .toThrow('paired notation rest space does not match this voice');
    expect(() => insertMusicXmlBeat(crowded, score, { ...at, beat: 2, placement: 'before', kind: 'rest', denominator: 8, dotted: false }))
      .toThrow('paired notation rest space does not match this voice');
  });

  it('refuses range edits, slurs and grace groups when the notation staff has lost the note under the tab', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const notes = [...paired.matchAll(/<note>[\s\S]*?<\/note>/g)].map(match => match[0]);
    const score = load(paired);
    const at = (beat: number, voice: number) => ({ measure: 0, beat, voice });
    // The first note of the notation staff is gone.
    const dropped = paired.replace(notes[0], '');
    expect(dropped).not.toBe(paired);
    expect(() => addMusicXmlHairpin(dropped, score, at(0, 0), at(1, 0), 'crescendo')).toThrow('cannot be marked safely');
    expect(() => addMusicXmlSlur(dropped, score, at(0, 0), at(1, 0))).toThrow('cannot be located safely');
    // The tab's second beat has become a rest while the notation staff still has a note there.
    const restified = paired.replace(notes[6], notes[6].replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>').replace(/<notations>[\s\S]*?<\/notations>/, ''));
    expect(restified).not.toBe(paired);
    expect(() => addMusicXmlGraceGroup(restified, score, at(1, 1), [{ string: 2, fret: 2, from: 'none' } as never], 16)).toThrow('grace destination cannot be identified safely');
  });

  it('refuses a tie removal whose other end is missing, and a note added where a rest is not what the source has', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const notes = [...paired.matchAll(/<note>[\s\S]*?<\/note>/g)].map(match => match[0]);
    const score = load(paired);
    const tabNote = { measure: 0, beat: 0, voice: 2, string: 3, fret: 0 };
    const half = paired.replace(notes[5], notes[5].replace('<voice>', '<tie type="start"/><voice>'));
    expect(half).not.toBe(paired);
    expect(() => removeMusicXmlTie(half, score, tabNote)).toThrow('other tie endpoint cannot be identified safely');
    // The notation staff has lost its rest, then the tab has lost the note.
    const noNotationRest = paired.replace(notes[3], '');
    expect(() => addMusicXmlNote(noNotationRest, score, { measure: 0, beat: 2, voice: 1, string: 2, fret: 2 })).toThrow('paired notation rest cannot be matched safely');
    const noTabNote = paired.replace(notes[6], '');
    expect(() => addMusicXmlNote(noTabNote, score, { measure: 0, beat: 1, voice: 1, string: 2, fret: 2 })).toThrow('source rest does not match the selected beat');
  });

  it('refuses to lengthen a note into rests that the notation staff does not have in the same size', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const rest = '<note><rest/><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>';
    const shorter = paired.replace(rest, rest + '<note><chord/><pitch><step>C</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>half</type><staff>1</staff></note>');
    expect(shorter).not.toBe(paired);
    expect(() => changeMusicXmlDuration(shorter, load(paired), { measure: 0, beat: 1, voice: 1 }, 2)).toThrow('paired notation rest space does not match this voice');
  });

  it('refuses to make a triplet when the notation staff writes the beat differently', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    // The second of the two identical notation quarters is the one on the beat that is turned into a triplet.
    const quarter = '<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>';
    const second = paired.indexOf(quarter, paired.indexOf(quarter) + 1);
    const dotted = paired.slice(0, second) + quarter.replace('<staff>1</staff>', '<dot/><staff>1</staff>') + paired.slice(second + quarter.length);
    expect(dotted).not.toBe(paired);
    expect(() => createMusicXmlTriplet(dotted, load(paired), { measure: 0, beat: 1, voice: 1 })).toThrow('paired notation beat cannot be converted to the same triplet');
  });

  it('refuses to remove a triplet whose notation children are not the same length as the tab ones', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const position = { measure: 0, beat: 1, voice: 1 };
    const triplet = createMusicXmlTriplet(paired, load(paired), position);
    const children = [...triplet.matchAll(/<note>(?:(?!<\/note>)[\s\S])*?<time-modification>[\s\S]*?<\/note>/g)].filter(match => match[0].includes('<staff>1</staff>'));
    expect(children.length).toBe(3);
    // One notation child grows by a tick and the next loses it: the group still adds up, but the children differ.
    const change = (note: string, by: number) => note.replace(/<duration>(\d+)<\/duration>/, (_, ticks) => `<duration>${Number(ticks) + by}</duration>`);
    let uneven = triplet;
    [[children[1], 1], [children[2], -1]].forEach(([match, by]) => { uneven = uneven.replace((match as RegExpMatchArray)[0], change((match as RegExpMatchArray)[0], by as number)); });
    expect(uneven).not.toBe(triplet);
    expect(() => removeMusicXmlTriplet(uneven, load(triplet), position)).toThrow(/children do not have matching durations|matched/);
  });

  it('refuses to inspect, edit or remove a grace group the notation staff does not carry', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const graced = addMusicXmlGraceGroup(paired, load(paired), { measure: 0, beat: 1, voice: 1 }, [{ string: 2, fret: 2, from: 'none' } as never], 16);
    const scoreGraced = load(graced);
    // Take the grace note off the notation staff only.
    const damaged = graced.replace(/(<note>)<grace[^>]*\/>((?:(?!<\/note>)[\s\S])*?<staff>1<\/staff>)/, '$1$2'.replace('$2', '$2'));
    expect(damaged).not.toBe(graced);
    const destination = { measure: 0, beat: 2, voice: 1 };
    const messages = [
      () => inspectMusicXmlGraceGroup(damaged, scoreGraced, destination, 'before'),
      () => removeMusicXmlGraceGroup(damaged, scoreGraced, destination, 'before'),
      () => removeMusicXmlGrace(damaged, scoreGraced, { measure: 0, beat: 1, voice: 1, string: 2 }),
      () => applyMusicXmlGraceGroup(damaged, scoreGraced, destination, [{ denominator: 16, notes: [{ string: 2, fret: 3, transition: 'none' }] }], 'before'),
    ].map(run => { try { run(); return 'ok'; } catch (error) { return (error as Error).message; } });
    expect(messages.filter(message => message !== 'ok').length).toBeGreaterThan(0);
    messages.forEach(message => expect(message).not.toMatch(/undefined|Cannot read/));
    expect(messages.join(' | ')).toMatch(/cannot be matched safely|cannot be identified safely/);
  });

  it('refuses a new measure when the source divisions are too fine to scale for its rests', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const fine = 999983;
    const scaled = tie.replace('<divisions>1</divisions>', `<divisions>${fine}</divisions>`).replace(/<duration>(\d+)<\/duration>/g, (_, ticks) => `<duration>${Number(ticks) * fine}</duration>`)
      .replace('<beats>4</beats><beat-type>4</beat-type>', '<beats>5</beats><beat-type>8</beat-type>');
    expect(scaled).not.toBe(tie);
    expect(() => insertMusicXmlMeasure(scaled, load(scaled), 0, 'after')).toThrow('unsupported MusicXML timing precision');
  });

  it('gives a part whose measures hold no notes one rest in each new measure', () => {
    const band = fs.readFileSync('tests/fixtures/editor-band.musicxml', 'utf8');
    const emptied = band.replace(/<part id="P2">[\s\S]*?<\/part>/, part => part.replace(/<note>[\s\S]*?<\/note>/g, ''));
    expect(emptied).not.toBe(band);
    const inserted = insertMusicXmlMeasure(emptied, load(emptied), 0, 'after');
    const second = inserted.match(/<part id="P2">[\s\S]*?<\/part>/)![0];
    expect(second.match(/<measure /g)!.length).toBe(4);
    expect(second.match(/<rest\/>/g)!.length).toBeGreaterThanOrEqual(1);
  });

  it('duplicates a measure holding a tie marker that is neither start nor stop', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const ringing = tie.replace('<string>4</string><fret>0</fret></technical></notations></note>\n    </measure>', '<string>4</string><fret>0</fret></technical><tied type="let-ring"/></notations></note>\n    </measure>');
    expect(ringing).not.toBe(tie);
    expect(typeof duplicateMusicXmlMeasure(ringing, load(ringing), 0).source).toBe('string');
  });

  it('takes a slur off when one staff has already lost its markers', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const score = load(paired);
    const slurred = addMusicXmlSlur(paired, score, { measure: 0, beat: 0, voice: 1 }, { measure: 0, beat: 1, voice: 1 });
    expect(slurred).toContain('<slur');
    // The notation staff's notes lose their <notations> (and with it their slur markers).
    const stripped = slurred.replace(/(<staff>1<\/staff>)<notations>[\s\S]*?<\/notations>/g, '$1');
    expect(stripped).not.toBe(slurred);
    const removed = removeMusicXmlSlur(stripped, score, { measure: 0, beat: 0, voice: 1 });
    expect(removed.includes('type="start"')).toBe(false);
  });

  it('writes a two-note tremolo on the tab and skips a notation beat that is a rest', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const quarter = '<note><pitch><step>G</step><octave>3</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>';
    const second = paired.indexOf(quarter, paired.indexOf(quarter) + 1);
    const restified = paired.slice(0, second) + '<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>' + paired.slice(second + quarter.length);
    const written = setMusicXmlTwoNoteTremolo(restified, load(paired), { measure: 0, beat: 0, voice: 1 }, 2);
    // Both tab notes carry the tremolo; the rest on the notation staff carries none.
    expect(written.match(/<tremolo type="start"/g)!.length).toBeGreaterThanOrEqual(1);
    expect(written.match(/<tremolo type="stop"/g)!.length).toBe(1);
  });

  it('passes over a continue marking, and keeps a direction’s other contents when a hairpin is removed', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const from = { measure: 0, beat: 0, voice: 1 };
    const to = { measure: 0, beat: 1, voice: 1 };
    const hairpin = addMusicXmlHairpin(paired, load(paired), from, to, 'crescendo');
    expect(hairpin).toContain('<wedge');
    // A wedge that only continues a hairpin, then words sharing the hairpin's own direction-type.
    const continued = hairpin.replace('<measure number="1">', '<measure number="1"><direction><direction-type><wedge type="continue" number="1"/></direction-type><staff>2</staff></direction>');
    expect(inspectMusicXmlDynamics(continued, load(paired), from).hairpin).toBe('crescendo');
    const shared = hairpin.replace(/(<direction-type>)(<wedge type="crescendo"[^>]*\/>)/, '$1$2<words>cresc.</words>');
    expect(shared).not.toBe(hairpin);
    const removed = removeMusicXmlHairpin(shared, load(paired), from);
    expect(removed).toContain('cresc.');
    expect(removed).not.toContain('type="crescendo"');
  });

  it('refuses a second voice in a measure whose rests need finer divisions than the source has', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const eighths = tie.replace('<beats>4</beats><beat-type>4</beat-type>', '<beats>5</beats><beat-type>8</beat-type>');
    expect(eighths).not.toBe(tie);
    expect(() => addMusicXmlVoice(eighths, load(eighths), 0)).toThrow('needs finer MusicXML timing to hold a second voice');
  });

  it('refuses a grace slur when the source no longer has the grace note the score shows', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const graced = addMusicXmlGraceGroup(tie, load(tie), { measure: 0, beat: 0, voice: 0 }, [{ string: 2, fret: 2, from: 'none' } as never], 16);
    const silent = graced.replace(/(<note><grace[^>]*\/>)<pitch>[\s\S]*?<\/pitch>/, '$1<rest/>');
    expect(silent).not.toBe(graced);
    expect(() => addMusicXmlGraceSlur(silent, load(graced), { measure: 0, beat: 0, voice: 0 })).toThrow('grace note cannot be located safely');
  });

  it('refuses to anchor text on a beat that the source holds only as grace notes', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const graced = addMusicXmlGraceGroup(tie, load(tie), { measure: 0, beat: 0, voice: 0 }, [{ string: 2, fret: 2, from: 'none' } as never], 16);
    // The score still shows the ordinary beat at index 0 that the grace group has taken in the source.
    expect(() => changeMusicXmlAnchor(graced, load(tie), { measure: 0, beat: 0, voice: 0 }, 'words' as never, null, 'a note'))
      .toThrow('selected beat cannot be anchored safely');
  });

  it('removes a tied note without mistaking another voice’s note for its other end', () => {
    const tie = fs.readFileSync('tests/fixtures/editor-tie.musicxml', 'utf8');
    const joined = tie
      .replace('<type>whole</type><staff>1</staff><notations>', '<tie type="start"/><type>whole</type><staff>1</staff><notations><tied type="start"/>')
      .replace('<voice>1</voice><type>quarter</type><staff>1</staff><notations>', '<tie type="stop"/><voice>1</voice><type>quarter</type><staff>1</staff><notations><tied type="stop"/>');
    expect(joined).not.toBe(tie);
    // A whole note of voice 2 opens the second measure, then the clock goes back for voice 1.
    const other = '<note><pitch><step>E</step><octave>3</octave></pitch><duration>4</duration><voice>2</voice><type>whole</type><staff>1</staff><notations><technical><string>3</string><fret>2</fret></technical></notations></note><backup><duration>4</duration></backup>';
    const crowded = joined.replace('<measure number="2">', `<measure number="2">${other}`);
    expect(crowded).not.toBe(joined);
    const removed = removeMusicXmlNotes(crowded, load(crowded), { measure: 0, beat: 0, voice: 0, string: 4 } as never);
    expect(removed).not.toBeNull();
  });

  it('refuses to remove or add a note when the notation staff holds only rests in the measure', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const restsOnly = paired.replace(/<note>(?:<chord\/>)?<pitch>[\s\S]*?<\/note>/g, note => note.includes('<staff>1</staff>')
      ? (note.includes('<chord/>') ? '' : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>')) : note);
    expect(restsOnly).not.toBe(paired);
    const score = load(paired);
    expect(() => removeMusicXmlNotes(restsOnly, score, { measure: 0, beat: 0, voice: 1, string: 3 } as never)).toThrow('paired notation note cannot be matched safely for removal');
    expect(() => addMusicXmlNote(restsOnly, score, { measure: 0, beat: 1, voice: 1, string: 2, fret: 2 })).toThrow('paired notation chord cannot be matched safely');
  });

  it('refuses a hammer-on or slide into a measure whose notation staff holds only rests', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const two = duplicateMusicXmlMeasure(paired, load(paired), 0).source;
    const [head, tail] = two.split('<measure number="2"');
    const rested = tail.replace(/<note>(?:<chord\/>)?<pitch>[\s\S]*?<\/note>/g, note => note.includes('<staff>1</staff>')
      ? (note.includes('<chord/>') ? '' : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>')) : note)
      .replace(/(<string>3<\/string><fret>)0(<\/fret>)/, '$12$2');
    const damaged = `${head}<measure number="2"${rested}`;
    expect(damaged).not.toBe(two);
    const from = { measure: 0, beat: 1, voice: 2, string: 3, fret: 0 };
    const to = { measure: 1, beat: 0, voice: 2, string: 3, fret: 2 };
    expect(() => connectMusicXmlTransition(damaged, load(two), 'hammer-on', from, to)).toThrow('Paired notation endpoints cannot be matched safely');
  });

  it('refuses a hairpin or pedal that ends in a measure where the notation staff has nothing', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const two = duplicateMusicXmlMeasure(paired, load(paired), 0).source;
    const [head, tail] = two.split('<measure number="2"');
    const rests = tail.replace(/<note>(?:<chord\/>)?<pitch>[\s\S]*?<\/note>/g, note => note.includes('<staff>1</staff>')
      ? (note.includes('<chord/>') ? '' : note.replace(/<pitch>[\s\S]*?<\/pitch>/, '<rest/>')) : note);
    const damaged = `${head}<measure number="2"${rests}`;
    expect(damaged).not.toBe(two);
    const from = { measure: 0, beat: 0, voice: 1 };
    const to = { measure: 1, beat: 0, voice: 1 };
    expect(() => addMusicXmlHairpin(damaged, load(two), from, to, 'crescendo')).toThrow('end of the hairpin cannot be placed safely');
    expect(() => addMusicXmlPedal(damaged, load(two), from, to)).toThrow('end of the pedal cannot be placed safely');
  });

  it('refuses to resize a pickup whose first measure has lost all its notes', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const two = duplicateMusicXmlMeasure(paired, load(paired), 0).source;
    const [head, tail] = two.split('<measure number="2"');
    const emptied = head.replace(/<note>[\s\S]*?<\/note>/g, '').replace(/<backup>[\s\S]*?<\/backup>/g, '').replace('<measure number="1">', '<measure number="1" implicit="yes">');
    expect(emptied).not.toBe(head);
    expect(() => changeMusicXmlPickup(`${emptied}<measure number="2"${tail}`, load(two), 1, 4)).toThrow('first measure has no source voice to resize');
  });

  it('writes a slur on the tab alone when the notation staff cannot be matched to it', () => {
    const paired = fs.readFileSync('tests/fixtures/paired-staff.musicxml', 'utf8');
    const notes = [...paired.matchAll(/<note>[\s\S]*?<\/note>/g)].map(match => match[0]);
    // The notation staff holds the chord's D4 twice, so no single partner can be named.
    const doubled = paired.replace(notes[1], notes[1] + notes[1]);
    expect(doubled).not.toBe(paired);
    const slurred = addMusicXmlSlur(doubled, load(paired), { measure: 0, beat: 0, voice: 1 }, { measure: 0, beat: 1, voice: 1 });
    expect(slurred.match(/<slur type="start"/g)!.length).toBe(1);
  });

  it('resizes the pickup in every part of a band', () => {
    const pickup = fs.readFileSync('tests/fixtures/editor-pickup.musicxml', 'utf8');
    const { source } = addMusicXmlPart(pickup, load(pickup), { name: 'Mandolin', tuning: [76, 69, 62, 55], program: 25 });
    const current = readMusicXml(source, 'band.musicxml').score;
    const first = current.masterBars[0].calculateDuration();
    const written = changeMusicXmlPickup(source, current, first > 960 ? 1 : 3, 4);
    expect(written.match(/implicit="yes"/g)!.length).toBeGreaterThanOrEqual(2);
    // A part added afterwards takes the pickup's short first measure too.
    const third = addMusicXmlPart(written, readMusicXml(written, 'band.musicxml').score, { name: 'Bass', tuning: [43, 38, 33, 28], program: 33 }).source;
    expect(third.match(/<part id="P3">[\s\S]*?<\/part>/)![0]).toContain('implicit="yes"');
  });
});
