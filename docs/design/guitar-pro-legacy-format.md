# Guitar Pro 1 and 2 files (.gtp)

Guitar Pro 1.0x and 2.2x files are older than the GP3 layout that alphaTab reads, so
`app/frontend/music/guitarProLegacy.ts` decodes them itself. The layout below follows
TuxGuitar's `GP1InputStream` and `GP2InputStream` (the GP1 reader also covers version 1.0
to 1.02, which TuxGuitar lists as its own versions), checked against the files: there is
no official specification.

Conventions: integers are 32-bit little-endian; "byte" is unsigned unless stated; a
*sized text* is a total-size byte T (text length + 1), a length byte L, then T - 1 bytes of
which the first L are the text; a *short text* is a length byte L, then L bytes.

## Versions

| Header (30-byte field after a length byte) | Tracks | Strings per track | Notes |
| --- | --- | --- | --- |
| `FICHIER GUITARE PRO v1`, `v1.01`, `v1.02` | 1 | 6 fixed (v1.0, v1.01); a count from v1.02 | track record is the program only; chords are sized text |
| `FICHIER GUITARE PRO v1.03`, `v1.04` | 8 | count, then pitches | track records carry name and mixer; chords are structured from v1.04 |
| `FICHIER GUITAR PRO v2.20`, `v2.21` | 8 | count, then pitches | beats carry a second flags byte, dynamics, and grace notes |

The header is one length byte, then 30 bytes of version text.

## Layout

1. Header as above.
2. Three sized texts: title, author, copyright.
3. `int` tempo (beats per minute), `int` triplet feel (1 = eighth triplets).
4. `int` key signature (v1.03+ and v2; fifths, signed).
5. Per track: `int` string count (v1.02+ and v2), then one `int` per string: the MIDI pitch,
   string 1 first. String 1 is the first pitch in the list.
6. `int` measure count.
7. Per track: `int` program. From v1.03 and in v2 also: `int` fret count, sized text name,
   byte solo flag, `int` volume, balance, chorus, reverb, and `int` offset: the capo, in frets
   (TuxGuitar's MusicXML writer writes it as `<capo>`; sibling MIDI files sound the written
   pitch plus the offset).
8. From v1.03 and in v2: 10 bytes, unused.
9. Measures. Each measure:
   - byte numerator, byte denominator; 6 bytes, unused.
   - For each track: 2 bytes, unused; byte beat count (above 127 means 0); 9 bytes, unused.
   - 2 bytes, unused.
   - byte flags: 0x01 repeat open; 0x02 repeat close, followed by a byte (repeat count);
     0x04 alternative endings, followed by a byte (the endings mask, from earlier bars of the
     same repeat).
   - The beats of each track, track by track, in measure order.
10. Beats. Each beat:
    - `int`, unused.
    - signed byte duration: -2 whole, -1 half, 0 quarter, 1 eighth, 2 sixteenth, 3 thirty-second, 4 sixty-fourth.
    - byte flags: 0x01 text (short text follows); 0x02 chord; 0x04 beat effect; 0x08 rest (no notes); 0x10 dotted; 0x20 tuplet (1 byte follows, read as a triplet); 0x40 tied (repeats the notes of the beat before it, and has no notes).
    - v2 only: a second flags byte: 0x01 stroke (2 bytes follow); 0x02 mix change (below).
    - Mix change: byte flags, then 0x20 tempo (`int` and a byte), 0x10 (2 bytes), 0x08 (2 bytes), 0x04 (2 bytes), 0x02 (2 bytes), 0x01 (1 byte).
    - Beat effect: byte kind. 1, 2 vibrato; 3 bend (8 bytes); 4 fade in; 5 tapping; 6 slapping; 7 popping; 8 natural harmonic; 9 artificial harmonic.
    - Chord: v1.0 to v1.03 is one sized text (the name, no diagram). v1.04 and v2 is a short text name, 1 unused byte, `int` x; if x < 12, 32 unused bytes; `int` first fret; if the first fret is not 0, six `int` frets, one per string.
    - Text (if flagged): short text.
    - Notes, unless the beat is tied or a rest: byte string mask (bit 5 is the first string of a six-string track; string = count - bit), byte effect mask, and in v2 a byte grace mask. Then for bits 5 to 0 that are set: byte fret (100 or more is a dead note), and in v2 a byte dynamic (1 to 7, pianissimo to fortissimo); if the effect bit is set, byte kind: 1, 2 hammer-on or pull-off; 3, 4 slide; 5, 6 bend (8 bytes); 7 has no bytes and no known meaning. In v2, a grace bit for the string means 3 unused bytes follow.

Bend amount: the amount byte `a` gives semitones = max(a / 8 - 26, 1), as TuxGuitar reads it.
The amount has not been checked against recordings.

## Mapping to the score

- Tracks: one alphaTab track per file track that has beats in some bar. A track with no beats is not imported.
- The track offset is the staff's capo (a negative offset is 0).
- Each file measure becomes an alphaTab master bar; each track gets a bar with one voice (rests fill a bar the track leaves empty).
- Durations: the signed byte maps to the note value, with dots and the 3:2 tuplet.
- Tuning is stored lowest string first in alphaTab, as alphaTab's own importers do.
- Repeats, endings, key (when it is -7 to 7), tempo at the start and tempo changes (v2 mix changes) map to master bars.
- Chords keep their name; a diagram is kept when the file has a first fret, and only as a five-string diagram, as in the existing importer.
- Dynamics: v2 dynamic bytes 1 to 7 set the beat's dynamic; v1 files have none, and keep alphaTab's default.
- Ties copy the previous beat's notes and mark them tied.
- The MusicXML writer in `guitarPro.ts` writes the score, so warnings and dialect match the other Guitar Pro formats.

## Measurements (private corpus, not committed)

The corpus is the Banjo Hangout set in the user's Downloads: 68 `.gtp` files (53 version 1.04, 14 version 2.21, and one file that is a zip container, so a Guitar Pro 6 or later file with a `.gtp` name; it goes to alphaTab).

- Parsing: all 67 Guitar Pro 1 and 2 files decode to the end of the file (exactly 4 zero bytes are left, in every file), and the beats of every bar sum to the bar length (19,448 bars checked).
- Sibling MIDI: 57 files have a `.mid` beside them. Comparing (onset in quarter notes, sounding pitch) with MIDI, after adding each track's offset, gives a notes-weighted match of 0.82 across tracks. 87 of 160 tracks (with at least 20 unique notes) match at 95% or better. Most of the rest are files where the MIDI is a different arrangement from the tab (rhythms differ bar by bar), so the MIDI is a lower bound on accuracy, not the truth.

## What is not imported

- Fade-ins, slap and pop marks (the writer does not show them), unknown note effects (kind 7), grace notes, and notes on strings a track does not have.
- Copyright text (the MusicXML writer has no credit for it), mixer settings, solo, volume, pan, and effects.
- Tremolo bar, pick strokes and crescendos are not in these files' layout.

## Independent check (TuxGuitar 2.1.0)

TuxGuitar 2.1.0 (release jar, run headless through its own `GP1InputStream` and `GP2InputStream`)
reads all 67 Guitar Pro 1 and 2 files. Its notes match this decoder on every non-tied note:
82,999 of 82,999 (bar, tick, string, fret). To run it, the beat class needed a fix: TuxGuitar's
`setStart` clears the precise start, which its own `autoCompleteSilences` then dereferences.

Byte-level check: each beat's leading 4-byte `int` is its duration in ticks at 480 per quarter
(240 is an eighth, 480 a quarter, 1920 a whole), dots and tuplets included. It matches the decoded
duration byte, dot and tuplet flags on all 80,366 beats, so the duration codes are right.

## Open items

- Bend amounts follow TuxGuitar's formula; check against a recording.
- Note effect kind 7 (49 notes in 4 files) is not identified. 18 are on fret 12 (the harmonic position), often with a harmonic beat effect; 27 are on fret 0. TuxGuitar reads no bytes for it, and this decoder does the same. A harmonic reading is likely but not confirmed.
- Some tab files disagree with their sibling MIDI in rhythm. The five worst (Rotation, Floped-Eared Mule, Risin' Shine, Le Royaume Invisible, Dueling Banjos) have internally consistent bars that both decoders agree on; the first mismatched bar differs in the MIDI itself (for example, Dueling Banjos bar 2 starts with a sixteenth rest and a sixteenth-note 57 that the MIDI omits). These look like arrangement differences between the tab and its MIDI, not decoding errors.
