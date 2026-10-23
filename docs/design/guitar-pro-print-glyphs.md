# Guitar Pro 5 print glyphs in the PDF text layer

Guitar Pro 5 prints (llPDFLib, Quartz, Ghostscript) draw notation with glyphs
of the font "Guitar Pro 5". The PDF text layer carries each glyph as one
character, so a glyph is read from its character code, its font size and its
position. Codes are decimal character codes. Sizes are font sizes in points.
Identifications were made by cropping occurrences at 300 DPI from the
66 notation-staff GP prints (tmp/pdf-pairs/bh-gp) and reading the crops.

| code | char | size | meaning | evidence |
|---|---|---|---|---|
| 66 | B | 23 | filled notehead (quarter, eighth, sixteenth); the value comes from the stem, beams and flags | 13,783 runs, 48 files |
| 65 | A | 23 | hollow notehead (half), chords of hollow heads | crops, 7 files |
| 61 | = | 23 | whole notehead (hollow, no stem) | crop, 8 files |
| 80 | P | 20 | quarter rest | 12922 bar 1 (three rests) |
| 81 | Q | 20 | small grace notehead with a slash (acciaccatura); confirmed on 12922 bar 2 (a slashed head, not a rest) | crops, 32 files |
| 82 | R | 20 | small grace notehead with a slash (variant); not yet told apart from Q | crops, 5 files |
| 68 | D | 16 | sharp sign | crops, 42 files |
| 70 | F | 16 | natural sign (reading from the crop; not checked against a truth) | crop, 27 files |
| 76 | L | 19 | ambiguous: a notehead with a hooked flag and ledger strokes (sits on the stem of a bar-2 eighth), or a tie arc in other crops | 12922 bar 2 crops, 34 files |
| 72 | H | 19 | small grace notehead with a slash, with a flag-like hook (ambiguous) | crop, 22 files |
| 69 | E | 16 | small arch, a tie or slur fragment (ambiguous) | crop, 2 files |
| 63 | ? | 26 | bend arrow with a "1/2" label (a tab technique, not rhythm) | crops, 5 files |
| 58 | : | 18 | time signature (colon-like part of the stacked digits) | #431 |
| 52 | 4 | 18 | time signature digit | #431 |
| 48-57 | 0-9 | 8 | fingering and tab fret digits | 48 files |

Not identified (rare or unchecked): M (77, size 19), k (107) and l (108, size 20),
> (62, size 23), 2 (50, size 18), Z (90, size 11), header decorations n-r (size 34),
c (99, size 9), h (104, size 11, a tempo note).

Use: a notation bar may time a tab bar only when its noteheads (B, A, =) and
rests (P) fill the bar exactly, with flags as one beam level each. Grace
noteheads (Q, R, H) and the tie or slur arcs (L, E) carry no duration of their
own.

Open (time-boxed round, 12922 bar 2): no glyph was found for the eighth rests
between the flagged eighths. Flags on the notation staff are curve paths
(not in the text layer): the path tracer shows only stems (stroked 0.75 pt
verticals) and paired stroked horizontals (beam levels) in that band.
