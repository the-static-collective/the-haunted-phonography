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
- You can change tempo, switch tunings, add bars up to 16, undo/redo
  changes, and play or loop the result.
- **Save tab** keeps the editable version. **Open tab** reads that file
  back. Work is in memory until you save. **Export MIDI** produces SMF
  Type 0 for an original-only tab, or Type 1 with named tracks once you
  add Answer or Haunted Drums. **Save receipt** records the
  tab, performance and MIDI hashes.

## Tune your instrument

Use Tuner to listen to one string or play a local reference pitch. See
[The Listening String](TAB-PHONOGRAPH-016.md) for microphone permissions,
supported tunings and verification.

## Let a riff answer back

Select a lick of up to two bars, with at least two note starts, and press
**Answer**. For a quick try, load the guitar demo and select its first bar
across all six strings. On ukulele, select the four strings instead.

**Original** and **Answer** are two editable tracks in the same song.
They share tempo and tuning, but each has its own notes and length.
You can write directly into Answer without generating a reply.
Use **Play** to hear both together (Answer has a softer sound); check
**Only this track** to hear just the grid you're looking at.

With **Answer**, a two-bar reply appears in faint ink on track 2, as
close after the selected phrase as it can fit without touching an
existing answer. It can play over notes on Original. It echoes your
timing and changes the top note at the ending. It's a deterministic
variation, not a claim to know the key or a real player's intent.

The preview plays on its own. Regular **Play**, **Save tab**, the receipt
and **Export MIDI** still ignore it. **Keep** adds it to Answer as one
undoable edit. **Discard** leaves both tracks untouched. Editing the
score or changing instruments clears a pending reply.

A two-track save reopens both parts in this version. Older tab files
open on Original; any previously kept notes stay where you wrote them.
The MIDI export names the tracks Original and Answer and gives them
separate channels, so a unison on one track can't cut off the other.

## Haunted Drums

Open **3 · Haunted Drums**. Click **Load Séance beat**, then **Play**.
It's a repeating two-bar pattern with a low kick, a noise snare, closed hat, falling
Grave Tom and an inharmonic Séance Bell with a little echo. The kit is
synthesized locally; it does not download or load samples.

- Tap a drum name to hear it without changing the song. Tap a grid cell
  to place or remove a hit. Drum cells are sixteenths, twice as fine as
  the tab. **+ Bar** extends the drum part without changing the riffs.
- The **Hit** menu sets the strength. On a focused cell, **1** toggles
  a ghost hit, **2** a normal hit, **3** an accent. **Shift** + click
  toggles a ghost hit. Arrow keys move; **Delete** removes a hit.
- **Only this track** solos the drums. Otherwise all parts share the same
  tempo and play together. **Clear drum hits** doesn't touch the riffs,
  and one Undo restores the drum part. Loading the beat only works on
  an empty drum grid. The preset starts at the full song length and an
  unedited Séance beat follows when you extend the riffs. Custom parts
  stay put unless you choose **Fill drums to end**. Older two-bar links
  still open unchanged; start a turn, then use **Fill drums to end**.
- **Save tab** keeps your hits and strengths. MIDI carries **Haunted Drums**
  as its own track on General MIDI percussion channel 10. A DAW can play
  or replace those drum hits, but the browser's custom synth sounds do
  not travel with a MIDI file. Answer uses melodic channels only.

## Ukulele

Choose **Instrument → Ukulele** for a four-string grid and a short
C–Am–F–G7 demo. The presets, listed from string 4 to string 1, are:

- **High G (gCEA)**: G4 C4 E4 A4. The G is above the C and E.
- **Low G (GCEA)**: G3 C4 E4 A4.
- **Baritone (DGBE)**: D3 G3 B3 E4.

Click **New tab** for a blank uke score in the current tuning. The
keyboard, selection, loop, save and MIDI tools are the same as on
guitar. **Keep pitches** rewrites notation when switching uke tunings
where it fits. Changing instruments is different: it switches between
separate drafts, with separate undo and clipboard histories. Save the
drafts you want to keep before closing the page. When you open a saved
tab, its instrument is selected automatically. Existing guitar files
still open as guitar.

## Copy, paste, and clear a group of notes

- **Drag** across a chord or riff, or click the first cell and use
  **Shift + click** or **Shift + arrows** to select a rectangle.
- **Ctrl/⌘ + click** toggles individual cells. **Ctrl/⌘ + A** selects the
  whole grid when the cursor is on it. On touch, tap a starting cell,
  check **Select range**, and tap the other corner.
- Use **Copy**, then click the top-left destination and use **Paste**.
  **Ctrl/⌘ + C / V** work on the grid too. The clipboard lives inside
  this open editor; it is not shared across tabs or apps.
- Paste preserves relative string positions, rhythm and note lengths.
  Notes overwrite occupied destination cells, but gaps do not erase
  anything. A paste that would put a note off the strings or past the
  bars is refused without changing the score.
- **Clear** or **Delete** removes only selected notes. Paste and Clear
  each undo in one step. A copied shape uses the current tuning when
  pasted; **Keep pitches** is the separate tuning-switch action.

## Same riff, different tuning

The tuning names run from the **lowest** string to the highest. The
three C presets sit alongside Standard, Drop D and DADGAD:

- **CGCEGC:** C2 G2 C3 E3 G3 C4
- **CGCEGD:** C2 G2 C3 E3 G3 D4
- **CGCGCE:** C2 G2 C3 G3 C4 E4

Pick another tuning with **Keep pitches** checked (the default). The tab
rewrites its string and fret positions to preserve the same pitches,
onsets and audible note lengths, even when notes overlap. It prefers
nearby positions and keeping a note on its string when that fits. This
is a proposed fingering; it does not check hand stretches or promise the
most comfortable voicing. **Undo** gets the original fingering back.

For example, the open high C in CGCEGC becomes fret 5 on the G string
in CGCEGD. If notes cannot fit within frets 0–24 on separate strings, the
editor leaves the tab unchanged instead of moving any note by an octave
or silently shortening it. If a very dense passage hits the search
limit, it also leaves the tab unchanged and says why.

Uncheck **Keep pitches** to keep the fret numbers literally while
retuning. That's the mode where the pitches may change.

## What the engine knows

Pitch is the tuning's open pitch plus the written fret. The literal
resolution keeps the tab's coordinate on the note. A tuning change can
rewrite that coordinate as a new fingering, not a claim about an original
performance. Separate MIDI channels preserve simultaneous unisons on
different strings. MIDI and the Web Audio preview consume the same
resolved pitch, onset and duration. The preview is a simple plucked
synth, not a sampled guitar. The existing source-analysis and mutation
pipeline is unchanged.

When going the other direction, a MIDI pitch may have multiple possible
fingerings. The core can list them, but it doesn't pick one or offer a
MIDI-import screen. TabIt/TBT import, freeform ghost editing before
keeping, articulations and separate instruments in the same song are
outside this release. No legacy installer is needed.

## Build the offline copy

Use Node 22+ and an installed esbuild binary (the tested version was
`0.28.2`). From the repository:

```sh
node scripts/pack-tab.mjs Tab-Phonograph-015.html /path/to/esbuild
npm test
```

Open the generated HTML directly; it needs no server or assets. The saved
HTML has a policy that blocks network requests. The build refuses to
overwrite an existing file.

## Pass the Riff

**Make turn link** packages the saved-in-the-grid version of Original,
Answer and Haunted Drums. Play it in any recent browser, then choose
**Start my turn** to edit a separate copy. After changing the music, make
a **return link**. The received link remains the old version. Paste a
return link into Tab Phonograph and open it in a new tab, or save the
returned score as an editable `.tab.json` file.

**Make listening link** opens in a playback-only view without editing
controls. This is a view mode, not access control: anyone the link
reaches can read the notes in it. Links are not revocable. There is no
account, inbox, server-side song storage, public song directory, or
automatic merge. A return carries a fingerprint of its immediate parent
song for orientation, not proof of the sender's identity. For songs too
large for the link, share a tab file instead.

**Copy link** confirms when the browser reports a copy. If clipboard
access is blocked, use **Select link**, then your device's Copy command.

The same application runs at the HTTPS origin used for sharing and in
the standalone offline HTML. To point an offline build at that origin,
pass it as an optional third argument to `scripts/pack-tab.mjs`.

## Haunt with native RING

On Original, select exactly four consecutive notes (no simultaneous
notes or gaps). For a quick try, select the first four columns of the
guitar demo across all six strings, then click **Haunt · RING**.
Hear the transposed phrase in ghost ink on Answer, and Keep or Discard
as with the other reply. The Variation number is a deterministic seed;
different numbers can produce the same displacement. The first pass
uses RING's no-history displacement route. Memory-driven rhythm and
dynamic changes are not yet attached to the tab grid.

Node and browser use the same RING and mutation instruction programs.
The only difference is the standard SHA-256 provider; the old exact
fixture trace hashes (with and without memory) remain unchanged.
The original tab is authored material, not audio-derived evidence.
The proposed notes keep the pitch intervals and durations of the
selected phrase. If no permitted displacement fits the current tuning
or the reply cannot fit, nothing is inserted.

**Save RING trace** downloads the latest proposal's score, selected
material, seed, native trace and suggested fingering. Kept notes carry
the trace reference in the tab and web links; the full trace is a
separate file, not bundled in a riff link. A proposal trace is not an
acceptance receipt. Save it separately if you want to replay the
decision later. Existing riff links still work in this version.

## Rehearsal Room 011

Open **Rehearsal Room** below Pass the Riff. Start a room from the current
editor, then share its starting turn fragment and the same editor file
with two writers. Both paste that fragment into the existing “Got a riff
link back?” field, open their independent turn, change the music, and
make a return link. The room accepts exactly two distinct returns whose
declared parent is the frozen starting score. A link's name is a label,
not a verified identity. A returned score is never silently installed in
the editor.

Hear the original or either take, or edit a separate copy. The first
reunion uses conservative whole-track three-way comparison: when only
one take changes a track, use that change; identical changes are used
once. If two takes change a track differently, choose A, B or the starting
track before hearing the reunion. No hidden last-writer-wins rule.
Different tempo, instrument or tuning requires a later reconciliation
capability and stops this merge. Hearing never adopts; Keep explicitly
loads the new score into the editor (Undo restores the previous draft).
No protected-rest enforcement, authenticated transport, or simultaneous
editing is claimed in this slice.

Save room & history downloads the full portable JSON: frozen starting
riff, the two sibling takes, optional kept reunion with both parent IDs
and selected tracks, MIDI/performance receipt, and native Band Runtime
witness events. Reopen validates all musical content IDs, recomputes the
reunion/receipt and cold-replays the witness. The room is unsigned and
local; it establishes internal consistency, not authorship, delivery,
license or publication rights. Each prior score remains playable and
editable as a copy. Save again before leaving; there is no autosave.

The source reuse is deliberately small: Groove Rooms' branch isolation
and Groove Post's declared-parent/return boundary inspire the UI. The
actual Band Runtime EventStore performs witness storage and replay;
we use its capture/handoff/return shapes, not its whole DAW/runtime.
`src/vendor/band-event-store.mjs` is the type-erased ES module of
[Band Runtime src/store.ts](https://github.com/the-static-collective/band-runtime/blob/f2c889df90905eda533fe6d978cd1a52c788a33e/src/store.ts)
(ISC, pinned commit f2c889df90905eda533fe6d978cd1a52c788a33e).
Reproduce with esbuild 0.28.2, `--format=esm --platform=neutral --target=es2023`
and the file's header as `--banner:js`. No runtime dependency or service.

First specimen: 12-note guitar demo; sibling A adds an Answer note;
sibling B adds the 33-hit Séance pattern. Preview leaves the current
editor unchanged; the kept score resolves all 46 events to three MIDI
tracks, and the saved room restores from a fresh process. Tests also
cover divergent same-track choices, wrong parent, duplicates,
incompatible setup, and altered room/witness/receipt. This is not yet
an authenticated shared-room service; no backend or website publishing
is required for the offline specimen.

## Take it to the Stage 012

For the current riff, open the Stage panel and choose **Use current
editor riff**. For a room, Keep reunion and then **Take it to the Stage**.
The source is a frozen, verified score. Check which players will be
there; the native Static Live compiler turns the unstaffed roles into
fallback stems, without rewriting the score or silently changing its
receipt. The exported Stage ZIP is ordinary files, so it works offline.

- `BACKING.wav` is the sample-by-sample sum of the selected fallback
  stems only. When all players are present it is deliberately silent.
- `CLICK-PRIVATE.wav` is a separate accented quarter-note click.
  Start it together with backing at sample zero; no count-in. Route it
  only to headphones/in-ears, not the audience.
- `stems/` contains isolated parts for rehearsal and rearrangement.
  Do not also play them on top of the combined backing mix.
- `song.mid` and `tab.json` preserve the full kept score, including live
  parts. The stage package does not contain private sibling takes; save
  the Rehearsal Room separately to preserve its history.
- `packet.json`, `configuration.json`, `projection.json`, `setlist.md`,
  `routing.md`, and `START-HERE.txt` retain the stage plan and directions.
- `crossing.json` records the real Tab receipt and room ancestry (when
  applicable) plus the native projection hashes. `manifest.json` hashes
  the exported bytes. The package is unsigned and locally rendered.

Every WAV is aligned mono 44,100 Hz PCM16. The simple offline renderer
uses resolved MIDI pitches/timing, synthetic plucks and percussion; it
is not a sampled guitar/drum kit and does not exactly reproduce the
editor's Web Audio timbre. Hear backing notes auditions the selected
events in the editor synth, without click. MIDI does not carry that
sound. Export neither connects equipment nor starts OBS, records, or
publishes. Confirm sound levels and separate click routing on the rig.

Source reuse: `src/vendor/static-live-compiler.mjs` and
`src/vendor/static-live-stage-aids.mjs` are the **unchanged** pure modules
from Static Live commit
[38e67b2930cea09c3e01a05447a6e92a67c2468f](https://github.com/the-static-collective/static-live/tree/38e67b2930cea09c3e01a05447a6e92a67c2468f)
(`src/compiler.js`, `src/render-stage-aids.js`). The new adapter verifies
the actual Tab receipt instead of disguising it as the older canonical
source-observation Phonograph receipt. Static Live's original
`phonograph-intake.js` remains unchanged. Its existing CLI can compile
the new packet and configuration directly.

Proof: native Static Live CLI reproduced projection JSON and routing
and setlist Markdown byte-for-byte from both exported configurations.
The native Living Hymnal stage-audio checker (field-kit-002 pin
`daf88b5658e6cd346dfcdef63222ec4d48affb08`) verified all enabled WAV files
and separate click had 211,680 matching frames at 44,100 Hz. The staged
drummer-present mix contains exactly the two pitched stems; full
backing adds the unchanged drum stem; all-live has silence; no click
is mixed into backing. Tests reject altered source, receipt, room
history, and unsupported player roles. This is file readiness, not a
hardware soundcheck.

## 013: three new carpcraters

### Instrument Foundry

The separate Foundry surface is a single-voice eighth-note editor.
Choose a human-readable position (harmonica hole/blow/draw/bend, kazoo
hummed pitch, bass string/fret) and advance through the timeline.
The declarative cartridge maps each position to MIDI 0–127; there are
no executable cartridge fields. Add a new instrument with a name and
one `label,MIDI pitch` line per position, or open a bounded JSON
cartridge. Save instrument scores and their cartridges independently,
plus the actual MIDI or a receipt. Preview is the same guide synth as
the tab editor, not instrument-specific samples.

The C Richter preset follows the standard
[HOHNER diatonic tuning chart](https://hohner.de/fileadmin/documents/instruments/harmonicas/2025_tuning_chart.pdf)
and includes conventional discrete semitone bends between the reed
pitches; it does not attempt microtonal bend contours or overblows.
Kazoo's C4–C6 is a convenient editable guide range, not a physical
limitation; the bass preset is standard EADG, one note at a time.
This is not MIDI hardware input yet.

**Propose notation** translates a melody to a different cartridge
without changing pitch, duration or rhythm. When several positions
make the same pitch, the first cartridge position is an explicit
proposal with alternatives shown. A missing position refuses rather
than transposes. **Use notation** adopts the translated copy; the
original instrument draft remains separate. Browser proof: C harp
4 blow / 4 draw → kazoo C5 / D5, byte-identical MIDI.

### Haunted Bandmate

Choose a short, local 44.1 kHz 16-bit PCM WAV and ask for a response.
Both mono and stereo are supported; mono is duplicated into canonical
stereo without changing its samples and both hashes are recorded.
The original Field Answer program measures signal contour and
generates a bounded musical proposal. It does not transcribe pitches,
listen to a live microphone, or infer what instrument was played.
Hear the same resolved proposal through the editor's guide synth;
export its native audition WAV, actual MIDI, or receipt.

Node and browser now run the same Field Answer generator core and
the existing HAUNT capsule validation/identity rules. The prior native
result, receipt and rendered WAV/MIDI hashes are unchanged. **Keep as
memory** creates a content-addressed HAUNT influence-only invitation,
not a claim that the response is source evidence. Save/open that
capsule to influence the next proposal's seed. It changes the path
without asserting that the system learned the source melody. Proof:
on the same 4.8-second synthetic backing recording, seed variation 1
returned pitches 53,51,53,51; after retaining the capsule and repeating
it returned 55,57,59,61, with unchanged source evidence. Nothing is
uploaded. This is an isolated musical answer, not automatic insertion
into a tab score or microphone capture.

### Song Grove

Plant the current tab score as a root. Select any existing arrangement,
Hear it, or Edit a copy. **Grow child from current editor** freezes the
current editor under the explicitly selected parent. Re-select a parent
to grow parallel siblings. The arrangement ID hashes the parent, label
and musical score ID separately, so equal musical contents can be
meaningful in different lineages. A returning Pass the Riff fragment
can grow a child only when its declared parent score hash matches the
selected arrangement. No authenticated sender is claimed.

Save the bounded (64-node) family as JSON; cold open rechecks source
hashes, identities and topology. Every stored score can be heard or
edited as a copy. This slice preserves alternate existing tab
arrangements, not a new meter engine or arbitrary automatic merge.
No backend, publication, or live participant presence.

Browser round trip: build and translate a harp melody, create custom
bells, feed a WAV to native Field Answer, Keep and repeat its HAUNT
memory, then grow two different branches from one root and cold-open
one sibling. Verified offline on four surfaces, no network.

## 014: Record a Clip

Open **Record a Clip**. Press **Record clip** and approve the browser's
microphone permission, then Stop recording (automatic stop around 30
seconds). Or choose an existing audio file. Recording only begins on
that explicit action, uses audio only, and stops all microphone tracks
when completed. The browser chooses a supported recording format;
this is not guaranteed to be WAV or lossless. The local audio player
lets you hear the original. If microphone or decoding support is
unavailable, choosing an already recorded audio file can still preserve
its bytes. Nothing is uploaded. The standalone document permits only
local Blob media in addition to its existing inline code and styles.

Two independent doors, neither changes the original bytes:

* **Preserve clip ZIP** contains the precise captured file and SHA-256
  custody receipt, including the browser-declared MIME type, length and
  source kind. Save original audio downloads just those bytes. No
  recording date, person, pitch interpretation or signature is inferred.
  The ZIP can be extracted anywhere; reopening the audio works without
  the receipt or MIDI.
* **Translate to MIDI** decodes audio locally to PCM, normally at
  16 kHz. It proposes a sustained single-note melody (55–1200 Hz) using
  a bounded YIN-like periodicity calculation, amplitude gate and
  fundamental-energy criterion. Stereo uses the more energetic
  channel, not an invented stereo-to-melody mix. It rejects silent,
  ambiguous or too-short segments; a single uncertain window between
  identical stable estimates may be bridged and is counted. It does
  not claim accurate polyphony, attacks, bends, percussion, absolute
  meter or inferred tempo. Its fixed 60 BPM / 480 PPQ grid approximates
  real elapsed note times rather than quantizing to musical beats.
  The note review table exposes proposed pitch, timing and detector
  agreement (not calibrated certainty). Edit MIDI pitch or uncheck
  notes, audition, then export the reviewed MIDI and separate receipt.
  The receipt retains original audio identity, all proposals, explicit
  human edits and output hashes; it is not a proof of original notes.

The record/import bound is 24 MiB; local transcription is limited to
30 seconds. Original clip remains available even if translation fails.
Preservation is byte-for-byte, not browser remix or losslessness of
the original recording format. Save before closing; nothing is
automatically persisted or broadcast.

Proof: a synthetic 3-note recording (C4, E4, G4) was imported and
estimated as MIDI 60,64,67. Review changed E4 to F4 and excluded the
last note; the reviewed MIDI had 60,65, while the two preserved ZIPs
before and after analysis matched exactly. Browser automated test used
a fake microphone fed the same local WAV, captured a real browser
recording, stopped all microphone tracks, saved the exact captured
bytes and decoded them for MIDI. This confirms the browser pipeline,
not microphone hardware quality or accuracy on human recordings.

## 015: Universal Music Door

Use **Open MIDI file**, or Record a Clip → Translate to MIDI → review
the notes → **Send to Music Door**. This passes the actual native MIDI
bytes, not an imagined tab or a new answer. The bounded SMF parser
reads Type 0 and Type 1 metrical files, including running status,
note-on/velocity-zero endings, tempo, and per-track/channel note lanes.
Choose one lane to import. Constant-tempo MIDI is supported here;
tempo maps, pitch bend, sustain and channel note-control effects,
unpaired/ambiguous same-pitch overlaps, and GM percussion-as-melody
are refused instead of silently flattening them. Note numbers and
ticks are file evidence; device voices and other synth/controller
effects are not interpreted. The raw MIDI remains available byte-for-byte.

The selected lane is proposed as guitar (current tuning if guitar),
ukulele (current tuning if uke), C Richter harmonica, kazoo, or bass.
Guitar and uke use bounded deterministic string/fret placement that
keeps simultaneous notes on distinct available strings. The cartridge
editor is monophonic, so overlapping notes it cannot represent are
refused. Alternate positions, original note numbers/velocities/ticks,
explicit chosen grid tempo and the signed endpoint timing differences
are in the notation receipt. The source must fit the existing
16-bar/eighth-note grid and maximum duration per note. Quantization
is an explicit review step: the interface shows the worst endpoint
movement and whether timing was exact. Editor playback uses its
normal fixed velocity 80, not the original performance dynamics.
No sounding pitch is silently transposed. Positions are suggested
rather than observed fingering; the adopted notes carry the source
MIDI SHA-256 as ancestry, not a guarantee against later human edits.

**Open editable notation** adopts the proposed Original guitar/uke
(Undo restores the previous Original), or opens the cartridge score
in Instrument Foundry. **Add as extra song track** attaches that
cartridge score to the main song without erasing the guitar, Answer
or drums, and opens a Foundry draft for further editing. Attach the
draft again to replace that extra track explicitly. One extra
monophonic instrument is supported, on MIDI channel 16 (zero-based
15), isolated from the existing melodic and GM drum channels.
Its tempo must match the main song; use editor tempo or choose
the desired shared tempo before importing. Editing tempo in the
main editor updates the extra instrument's shared clock. Play all,
Save tab, Export MIDI, Song Grove, and the Stage package all preserve
the extra track. Use the Extra instrument button to reopen its draft.
The added v3 full-song JSON is backward compatible with reading
old v1/v2 files; compact links cannot yet encode extra instruments
or imported-position provenance, and explicitly ask for the complete
song file instead of dropping it. The two-take room's extra-track
merge is not yet supported.

Browser specimen: recorded synthetic bass-range WAV (E2, G2, A2) →
reviewed MIDI 40/43/45 → bass instrument positions → attached to the
guitar song. Guitar editing and native Answer remained available,
Séance drums covered the extended song, full multi-track MIDI and
song JSON reopened cold with the bass part intact. Exported Stage
ZIP with the drummer selected live retains backing guitar, Answer,
and bass, plus private click. The original Static Live compiler and
WAV preflight were exercised with the actual resulting files. This
is audio-file conversion and local file exchange, not live microphone
pitch streaming, arbitrary DAW automation or publication.
