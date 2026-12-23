# Tab Phonograph 001

Pick a string. Type a fret. Hear it. This is an authoring surface inside
Haunted Phonography, not an import or audio-analysis tool.

## Play

Open the standalone HTML in Chrome or Edge, or run this from the repository:

```sh
python3 -m http.server 8321 --bind 127.0.0.1
```

Open `http://127.0.0.1:8321/tab/`. Press **Play** to hear the bundled riff.
Use **New tab** for a blank two-bar grid. Each cell is an eighth-note step;
notes in the same column on different strings play together.

- Click a cell or move with the arrow keys. Type a fret from **0–24**.
  The first digit **1** or **2** waits briefly for a second digit. A movement
  commits the pending digit. **Escape** cancels it.
- **Space** goes to the next step. **Enter** auditions the selected note.
  **Backspace** or **Delete** erases it. On touch, tap a cell and use **Fret → Set**.
- Use **Length** for the selected fret or the next one you enter. A new
  note on the same string ends the previous one; notes can also end at
  the score boundary. The authored duration stays in the tab file.
- You can change tempo, choose Standard, Drop D or DADGAD, add bars up
  to 16, undo/redo changes, and play or loop the result.
- **Save tab** keeps the editable version. **Open tab** reads that file
  back. Work is in memory until you save. **Export MIDI** uses the existing
  SMF Type 0 engine. **Save receipt** records the tab, performance and
  MIDI hashes for this version.

## What the engine knows

The human wrote the string and fret. Pitch is the tuning's open pitch
plus that fret, and the literal resolution keeps that provenance on
the note. Six distinct MIDI channels preserve simultaneous unisons
on separate strings. MIDI and the Web Audio preview consume the same
resolved pitch, onset and duration. The preview is a simple plucked
synth, not a sampled guitar. The existing source-analysis and mutation
pipeline is unchanged.

When going the other direction, a MIDI pitch may have multiple possible
fingerings. The core can list them, but it doesn't pick one or offer a
MIDI-import screen. TabIt/TBT import, ghost notes, riffs that answer back,
articulations and multiple guitar tracks are outside this release. No
legacy installer is needed.

## Build the offline copy

Use Node 22+ and an installed esbuild binary (the tested version was
`0.28.2`). From the repository:

```sh
node scripts/pack-tab.mjs Tab-Phonograph-001.html /path/to/esbuild
npm test
```

Open the generated HTML directly; it needs no server or assets. The saved
HTML has a policy that blocks network requests. The build refuses to
overwrite an existing file.
