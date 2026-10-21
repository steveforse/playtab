#!/usr/bin/env node
// Dumps the banjo track of a Guitar Pro file as JSON, the ground truth for
// PDF pairs. Uses alphaTab's importer, so it runs on the host (no DOM).
//
// Usage: node script/gp_notes.mjs IN.gp5 OUT.json
//        node script/gp_notes.mjs --manifest DIR/manifest.json
//          (writes DIR/<id>.truth.json for every entry with a Guitar Pro truth)
//
// Run from a checkout that has node_modules. Output per track:
//   tuning: MIDI pitches, top tablature line first
//   measures: [{number (1-based, unexpanded), timeSignature [num, den]}]
//   notes: [{measure, string (1 = top line), fret, start "ticks/960" from the
//            measure start, dead, ghost, tie}]
// alphaTab's Note.string counts from the lowest string; it is converted here.

import fs from "node:fs";
import path from "node:path";
import * as alphaTab from "@coderline/alphatab";

const QUARTER_TICKS = 960; // alphaTab Beat.start units per quarter note
const FRETTED_BANJO_STRINGS = 5;

function loadScore(file) {
  const bytes = new Uint8Array(fs.readFileSync(file));
  return alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, new alphaTab.Settings());
}

// The banjo track: a 5-string fretted track, else the first fretted track.
function pickTrack(score) {
  const fretted = score.tracks.filter((track) => !track.isPercussion && track.staves[0].tuning.length > 0);
  return fretted.find((track) => track.staves[0].tuning.length === FRETTED_BANJO_STRINGS) ?? fretted[0];
}

function truthFor(file) {
  const score = loadScore(file);
  const track = pickTrack(score);
  if (!track) throw new Error("no fretted track");
  const staff = track.staves[0];
  const stringCount = staff.tuning.length;
  const notes = [];
  staff.bars.forEach((bar, index) => {
    for (const voice of bar.voices) {
      for (const beat of voice.beats) {
        if (beat.graceType) continue;
        // playbackStart is in ticks from the start of this bar (beat.start is unset).
        const offset = beat.playbackStart;
        for (const note of beat.notes) {
          notes.push({
            measure: index + 1,
            string: stringCount - note.string + 1,
            fret: note.fret,
            start: `${offset}/${QUARTER_TICKS}`,
            dead: note.isDead,
            ghost: note.isGhost,
            tie: note.isTieDestination
          });
        }
      }
    }
  });
  return {
    title: score.title,
    track: track.name,
    tuning: [...staff.tuning],
    measures: score.masterBars.map((masterBar, index) => ({
      number: index + 1,
      timeSignature: [masterBar.timeSignatureNumerator, masterBar.timeSignatureDenominator]
    })),
    notes
  };
}

function main(argv) {
  const manifestIndex = argv.indexOf("--manifest");
  if (manifestIndex >= 0) {
    const manifestPath = argv[manifestIndex + 1];
    const dir = path.dirname(manifestPath);
    const entries = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const entry of entries) {
      if (!/\.(gp3|gp4|gp5|gpx|gtp)$/i.test(entry.truth ?? "")) continue;
      const out = path.join(dir, `${entry.id}.truth.json`);
      try {
        fs.writeFileSync(out, `${JSON.stringify(truthFor(path.join(dir, entry.truth)))}\n`);
      } catch (error) {
        console.error(`entry ${entry.id}: ${error.message}`);
      }
    }
    return;
  }
  const [input, output] = argv;
  if (!input || !output) {
    console.error("usage: node script/gp_notes.mjs IN OUT.json | --manifest MANIFEST.json");
    process.exit(2);
  }
  fs.writeFileSync(output, `${JSON.stringify(truthFor(input), null, 1)}\n`);
}

main(process.argv.slice(2));
process.exit(0);
