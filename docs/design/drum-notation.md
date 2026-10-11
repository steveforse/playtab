# Drum staff notation: plan

Status: **steps 1–5 done; the rest is proposal.** Agreed (2026-10-11) as its own project, to begin after the other notation follow-ups in `TODO.md` item 34. Decision 25 of `notation-editing.md` left drum parts as tab-only. This is the plan for changing that, for review before any code.

## The problem

A drum part is stored as tab-style notes: each lane is a "string" and each hit a "fret", with the General MIDI key in `app/frontend/music/drums.ts` naming the drum. alphaTab draws percussion notation only for a note that is *not* stringed and has a percussion articulation (`Note.isPercussion` requires `!isStringed && percussionArticulation >= 0`). A drum lane therefore cannot also be drawn on a percussion staff from the same note.

## Approach

Give the render model a second, cloned staff for a drum track:

1. **Percussion map** (`music/percussionMap.ts`, new): General MIDI key → staff line, notehead (normal, x, diamond, triangle) and stem direction, following the usual drum-set layout (kick on the bottom space, snare on the third space, hi-hat as an x above the staff, ride and crash cymbals as x on the top lines, toms between). The map is data, so the score can override it later.
2. **Render clone**: after `readMusicXml` builds the tab staff, add a percussion staff whose notes are copies with `percussionArticulation` set from the lane's key and `isStringed` false. The tab staff stays the source of truth for editing; the clone is read-only and rebuilt on every edit.
3. **Selection**: a click on the percussion staff resolves to the same beat and lane as the matching tab note (the clone keeps a back-reference to the lane), so everything already built (marks, dynamics, spanners, durations) works from either staff.
4. **Editing from the drum staff**: clicking a staff line or space adds or removes the hit for the drum mapped to that line; note input (letters) is not used here, the pitch drag is replaced by "move to another drum".
5. **Export**: MusicXML already carries `<unpitched>` for drums; check the export keeps the lane to key mapping so the staff reads back the same.

## Steps (each its own branch)

| # | Branch | Result |
|---|---|---|
| 1 | `drums/percussion-map` | **Done.** `music/percussionMap.ts` places every General MIDI key (35–81) on a five-line staff with a notehead and stem direction, plus `keyAt` for the reverse lookup. The positions are alphaTab's own (its Guitar Pro derived articulation table: line = 8 − staffLine), so a click on the staff will mean what is drawn; the less usual drums (congas, guiros) sit far out on ledger lines because alphaTab draws them there |
| 2 | `drums/render-staff` | **Done.** `music/percussionStaff.ts` derives a second, percussion staff for every drum part when a score is read (the lanes' hits as percussion notes, serialized through alphaTab's JSON converter, five lines, percussion clef), placed before the tab so the notation sits above it (the usual convention; alphaTab draws a track's staves in array order), silent in playback, shown only while Notation is on. Verified in the browser |
| 3 | `drums/select-and-mark` | **Done.** A click on a hit on the percussion staff selects the tab note it was derived from (`tabNoteOf`), a click elsewhere on it selects the beat, and the selection is outlined on both staves (`percussionTwins`). The percussion staff is skipped when navigating by keyboard. Marks set on the hit are drawn on the percussion staff because it is rebuilt from the tab. Verified in the browser |
| 4 | `drums/enter-and-move` | **Done.** A click on an empty spot of the percussion staff names the drum written at that line (among the part's lanes) and the inspector offers `Add <drum>`, as a click on a pitched staff offers a note; Delete removes a selected hit; dragging a hit up or down to another drum's line moves it to that drum's lane on the same beat, as one undo step. Verified in the browser. Drums that share a line (open and closed hi-hat, snare and side stick) are all offered: the inspector shows an `Add <drum>` button for each, the plain-headed drum first (`keysAt`) |
| 5 | `drums/palette` | **Mostly done.** The notehead commands (x, diamond, triangle, …) already reach the percussion staff, because the derived staff copies each hit's style: choosing X on a hit turns its whole-note head into the X whole-note head (browser-verified). Sticking marks are done: `Sticking: right hand (R)` and `left hand (L)` in the Notation palette (drum parts only) write the beat's anchored words, so R or L draws over the hit; the same hand again takes it off and the other hand replaces it (`music/editor/sticking.ts`, browser-verified). Not done: a larger drum-specific palette |

## Risks

- The clone must not leak into playback, tab export or counting (track and staff counts are used in several places).
- alphaTab draws percussion stems and beams its own way; the two staves may disagree on beaming for mixed rhythms.
- A drum part with more than the General MIDI range (custom lanes) needs a user-editable map, which is not in step 1.

## Open questions

- Show the drum staff by default, or only when the player turns it on (as with standard notation)? Recommendation: on by default for drum parts.
- Keep the tab under the drum staff? Recommendation: yes, it is what the editor edits.
- Put the percussion staff above the tab (the usual convention)? Done. It was first judged a broad, risky refactor because 45 places in `app/frontend` read the tab as `track.staves[0]`; trying it showed it was mechanical: a `tabStaffOf(track)` helper (the first staff that is not the derived percussion staff) now replaces every one of them, and the percussion staff is put first, so the tab keeps its bars and the editor still edits it. Selection numbering needed no change. Only eight tests that read `staves[0]` and expected the tab had to be updated, and the drum, parts, audition, range and notation browser specs pass.
