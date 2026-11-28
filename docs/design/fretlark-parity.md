# Fretlark parity plan

Survey of [Fretlark](https://github.com/jscr3ator/Fretlark) (MIT, browser guitar-tab editor on alphaTab 1.8.4, the same version as ours) at its `main` of 2026-11-26, against Playtab at `837dab0` (#441). This is the backlog for TODO 43. Each slice below is one branch and one PR, merged after `tmp/gates.sh` and a criterion-by-criterion check of its "Done when" list.

Fretlark renders, imports and exports through alphaTab exactly as we do. It ships alphaTab as committed files in `public/editor/vendor/` (no npm dependency, no build step) with a 270-line patch described in its `PATCHES.md`. The patch is MPL-2.0 like alphaTab; the rest of Fretlark is MIT. Port ideas and behaviour, not code: copying any MIT file needs its copyright notice kept, and anything taken from their alphaTab patch stays MPL-2.0 inside our own patch file.

What Playtab has that Fretlark does not: TEF2/TEF3 import and export, PDF and scanned-tab recognition, editing that preserves the imported MusicXML, Guitar Pro 1/2 `.gtp` import, banjo fifth-string handling, and our own playback articulation patches. Nothing below may regress those.

## Slices

Ordered by value for cost. Small alphaTab fixes come first, then playback and practice, export, library and sharing, accounts, and hosting.

### alphaTab fixes

- [ ] **FL-01. `loadedMidiInfo` recursion** — `fix/alphatab-loaded-midi-info`
  - Stock `AlphaSynthWebWorkerApi.loadedMidiInfo` returns itself (`alphaTab.core.mjs:33778` in 1.8.4). `AlphaSynthWrapper.midiLoaded` reads it on registration, so `midiLoaded.on()` overflows the stack whenever the worker synth already exists. `Player.tsx` registers `midiLoaded.on()` and has only avoided this by timing.
  - Done when: the getter returns `_loadedMidiInfo` in our patch, and a test registers `midiLoaded` after the worker player exists.

- [ ] **FL-02. Long effect bands in horizontal layout** — `fix/alphatab-horizontal-chunks`
  - Bars joined by an effect line (let ring, palm mute, vibrato) share one partial in `HorizontalScreenLayout`, so a long run becomes one canvas past browser limits (Firefox 32767 px). Let ring over many bars is common in banjo tab, and our continuous view with horizontal scroll uses this layout.
  - First reproduce with a synthetic long let-ring fixture in the continuous horizontal view. If it fails, split partials wider than about 8000 device px into chunks, each painting the partial at an offset so effect lines stay continuous.
  - Done when: the fixture renders completely in Chromium and Firefox Playwright runs, with the effect line unbroken across chunk edges.

- [ ] **FL-03. Guitar Pro per-bar volume and pan** — `fix/gp-mix-automation`
  - Stock 1.8.4 plays `Volume`/`Pan` automations but `GpifParser` drops them on import. Check what our GP converter (`guitarPro.ts`) receives and whether MusicXML `<sound volume pan>` carries it through to playback and TEF export.
  - Done when: a synthetic GP7 file with mid-song volume and pan changes imports, plays with those changes, and reports any loss on TEF export.

### Playback and practice

- [ ] **FL-04. Count-in** — `feature/count-in`
  - A count-in before playback starts, using the score's tempo and time signature at the start position.
  - Include Fretlark's two count-in fixes: a seek during the count-in ends it first (stock measures the new position against the count-in clock), and a missing or zero tempo falls back to the first tempo, then 120 BPM in 4/4 (stock counts forever).
  - Done when: count-in plays at the right tempo from bar 1 and mid-score, a seek or pause during it behaves, and tests cover a zero-tempo synth.

- [ ] **FL-05. Hi-fi playback** — `feature/hifi-playback`
  - Fretlark sets alphaTab to `PlayerMode.EnabledExternalMedia`. alphaTab still builds the MIDI and drives the cursor and loop, and an adapter (`hifi-player.js`) plays the MIDI through SpessaSynth with the GeneralUser GS sound font, falling back to alphaTab's synth without AudioWorklet.
  - Our synth patches (hammer-on/pull-off legato, articulation-only note-ons, mix volume, fifth-string playback) live in alphaTab's TinySoundFont. Hi-fi output must reproduce them or be optional; decide which before starting.
  - Done when: A/B playback of the synthetic banjo fixtures keeps every articulation we already play, speed, loop, mute/solo and seek work, and the fallback path still passes the existing playback tests.

- [ ] **FL-06. Backing track and sync points** — `feature/backing-track`
  - Import an audio recording, show its waveform, and align it to the score. Fretlark keeps the bytes in alphaTab's `score.backingTrack` and the alignment as `SyncPoint` automations (one audio offset per bar, linear between), which round-trip through GP files. The Guitar Pro 8 survey lists this as an open gap.
  - Needs a storage decision first: the audio is per-song user content, too large for the score JSON.
  - Done when: a recording can be added, aligned at two or more bars, played in sync with the cursor at any speed, saved, and reopened.

- [ ] **FL-07. Hand-position guide** — `feature/hand-position`
  - Fretlark plans where the index finger sits for each group of notes, looking at neighbouring notes so the hand stays put across a run (`hand-position.js`), and shows it on the fretboard during playback. Authored fingerings win over the plan.
  - Adapt to banjo: the fifth string and open-string rolls must not move the hand.
  - Done when: the guide follows playback on our fingerboard view, keeps authored fingerings, and has unit tests for runs, chords and fifth-string notes.

### Import and export

- [ ] **FL-08. MIDI import** — `feature/midi-import`
  - Fretlark quantizes MIDI, assigns strings and frets, writes alphaTex, and loads that through alphaTab (`midi-import.js`, about 36 KB with 20 synthetic MIDI fixtures). It handles drums, humanized timing, tempo changes and sustain.
  - Ours should produce MusicXML for the editor and place notes for banjo tunings, including the fifth string.
  - Done when: synthetic MIDI fixtures (scale, chords, humanized, cross-bar, tempo change, drums) import with warnings that say strings and frets were guessed.

- [ ] **FL-09. Audio (WAV) export** — `feature/wav-export`
  - Render the score offline to WAV with the current mix and sound bank. Playtab exports MIDI but not audio.
  - Done when: the exported file matches the selected parts, mute/solo and sound bank, with a progress indicator and cancel.

- [ ] **FL-10. Video export** — `feature/video-export`
  - Fretlark renders the scrolling score with its audio into a video file in the browser (`video-export.js`, `video-mux.js`, a conversion worker). Depends on FL-09 for the audio and on FL-02 for long horizontal canvases.
  - Done when: a short synthetic score exports a playable video whose cursor stays in sync with the audio.

### Editor

- [ ] **FL-11. Command palette** — `feature/command-palette`
  - Ctrl/⌘+E opens a searchable list of every editor command with its shortcut. Build it from our existing command registry (`editorCommands.tsx`, `keymap.ts`) so it cannot drift from the menus.
  - Done when: every registered command can be found and run from the palette, disabled commands show why, and keyboard-only use works.

- [ ] **FL-12. Drum pad** — `feature/drum-pad`
  - An on-screen pad for entering percussion hits on a drum part. We already have drum staves and lanes; this adds fast entry.
  - Done when: each lane in the part's percussion map can be entered from the pad, with audition and undo.

### Library and sharing

- [ ] **FL-13. Share links** — `feature/share-links`
  - A song can have share links that open a read-only player without an account. Per link, the owner chooses which tracks, which notation, and whether printing and downloads are allowed, and can revoke the link. Fretlark also counts views by hashed IP.
  - Done when: links can be created, limited, revoked and opened signed out; a revoked or restricted link cannot reach the hidden content through the API; Brakeman passes.

- [ ] **FL-14. Setlists** — `feature/setlists`
  - Ordered collections of songs with drag-to-reorder, opened in sequence in the player, and shareable like songs once FL-13 exists.
  - Done when: setlists can be created, reordered, played in order, and deleted without touching the songs.

- [ ] **FL-15. Album art** — `feature/album-art`
  - Fretlark looks up cover art for songs to show in the library. Decide the source first: an external lookup sends song titles to a third party, so it must be opt-in, and an upload-only version is the safe first step.
  - Done when: a song can show art in the library and player, with a placeholder otherwise.

- [ ] **FL-16. Device-only songs** — `feature/local-songs`
  - Songs that stay in the browser and are never uploaded, for users without an account or for private material.
  - Done when: a song can be opened, edited and saved locally signed out, moved to the account library on request, and survives a reload.

### Accounts and administration

- [ ] **FL-17. Two-factor login and recovery keys** — `feature/two-factor`
  - Optional TOTP with an encrypted secret, plus one-time recovery keys.
  - Done when: enrol, sign in, recovery, and disable all work and are covered by Rails tests; Brakeman and bundler-audit pass.

- [ ] **FL-18. Email verification** — `feature/email-verification`
  - Verify the account's email address before it can be used for password reset or sharing notices.
  - Done when: new and changed addresses need confirmation, with expiring tokens.

- [ ] **FL-19. Owner tools and moderation** — `feature/owner-tools`
  - An owner account that can list, suspend and delete users, set storage limits, and review reports on shared songs. Fretlark adds song reports and account violations once songs are public. Do this after FL-13.
  - Done when: owner-only routes are enforced server-side and covered by tests.

- [ ] **FL-20. Teacher accounts and lessons** — `feature/lessons` (decide scope first)
  - Fretlark lets a teacher assemble lessons from songs and see student views. Decide whether Playtab wants this before designing it.

### Hosting

- [ ] **FL-21. Self-hosting guide and production image** — `feature/self-hosting`
  - A documented one-command production setup (Docker Compose with a data volume and reverse-proxy notes), separate from the dev `compose.yml`. Cloudflare Workers is out of scope because Playtab is a Rails app.
  - Done when: a fresh host can follow the guide to a running instance with a first owner account.

- [ ] **FL-22. Scheduled backups** — `feature/backups`
  - Daily backups of the database and stored files to a configurable target, with a restore script.
  - Done when: a backup can be restored into an empty instance and the library matches.

- [ ] **FL-23. Mobile app** — (decide)
  - Fretlark has a native Android app (Kotlin and Compose). Playtab already ships a PWA manifest and service worker; decide whether a native app adds enough over the PWA.

## Not adopted

- Cloudflare Workers and D1/R2 deployment (Rails app).
- alphaTex import: not a banjo-community format. Fretlark's ASCII tab export is covered by our plaintext export.
- Fretlark's `AlphaSynthAudioWorkletOutput` play/pause fix: our patch already has an equivalent.
