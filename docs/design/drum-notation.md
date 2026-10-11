# Drum staff notation: plan

Status: **step 1 done (the map); the rest is proposal.** Agreed (2026-10-11) as its own project, to begin after the other notation follow-ups in `TODO.md` item 34. Decision 25 of `notation-editing.md` left drum parts as tab-only. This is the plan for changing that, for review before any code.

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
| 1 | `drums/percussion-map` | **Done.** `music/percussionMap.ts` places every General MIDI key (35–81) on a five-line staff with a notehead and stem direction, plus `keyAt` for the reverse lookup; nothing draws from it yet. The layout is a proposal (kick first space, snare third space, toms between, hi-hat x above the staff, cymbals on and above the top line) to be reviewed |
| 2 | `drums/render-staff` | The cloned percussion staff draws under the tab |
| 3 | `drums/select-and-mark` | Clicks on the drum staff select lanes; marks, dynamics and durations work |
| 4 | `drums/enter-and-move` | Click to add or remove a hit; move a hit to another drum |
| 5 | `drums/palette` | Percussion-specific noteheads (x, diamond, triangle) and sticking marks in the palette |

## Risks

- The clone must not leak into playback, tab export or counting (track and staff counts are used in several places).
- alphaTab draws percussion stems and beams its own way; the two staves may disagree on beaming for mixed rhythms.
- A drum part with more than the General MIDI range (custom lanes) needs a user-editable map, which is not in step 1.

## Open questions

- Show the drum staff by default, or only when the player turns it on (as with standard notation)? Recommendation: on by default for drum parts.
- Keep the tab under the drum staff? Recommendation: yes, it is what the editor edits.
