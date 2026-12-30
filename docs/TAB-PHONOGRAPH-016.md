# Tab Phonograph 016 — The Listening String

The offline editor now has a **Tuner** button. Choose your instrument and
tuning as usual, open Tuner, select the string (or Chromatic), and tap
Start listening. Pluck one string. The readout reports the measured note,
frequency, and signed cents relative to the target. Close the dialog or
press Stop mic to release the microphone. Play target plays a short
reference tone with the microphone off.

This follows the actual open-string values, including alternate guitar
tunings, high-G and low-G ukulele, baritone, and loaded custom tunings.
The microphone estimate is restricted to 40–1500 Hz, one clear note at a
time; three agreeing windows are required for a stable reading.
Out-of-range custom strings can still use a reference tone. Silence,
unclear input and octave mismatches are not reported as in tune.

## Privacy and operation

No audio recording, storage, upload, or score mutation is added.
Microphone access is requested only after Start listening; closing,
hiding, or cancelling the dialog releases the input. Reference tones are
locally synthesized isolated pitches for calibration, not compositions.
The existing standalone packing script can build the offline page. If a
browser refuses microphone access for a file URL, serve the existing
editor locally on loopback:

```sh
python3 -m http.server 8321 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8321/tab/`. No external service is required.

## Source and verification

- Parent: `36970afa19733b5de84d81491add7bdd7babd70c` on
  `feat/tab-phonograph-001`.
- These eight code and test files are recovered byte-for-byte by applying
  the original archived patch. Patch SHA-256:
  `c64a161bfd96f183e9279cd2456e2984213425cd649908c4ed6c39e1502273df`.
- `src/clip-transcription.mjs` extracts the existing YIN-like continuous
  pitch candidate before MIDI rounding for reuse by the tuner. The
  clip's original pitch gate and segmentation remain in place.
- No new third-party source or runtime dependencies; the feature
  reuses the repository's native estimator and browser APIs.
- Independent recovery on Node v24.24.0: `npm test` passed 171/171
  (164 inherited tests plus seven tuner tests). Tested guitar and ukulele
  tuning order, low C and distinct G octaves, three sample rates,
  cents offsets, chromatic and string-target modes, silence, ambiguous
  harmonics, malformed input, permission refusal, late permission,
  mic release, and no change to tuning.
- The archived browser witness reported a 390px viewport, synthetic C2
  input at −25 cents, a −25 cent / 64.5 Hz readout, microphone release,
  no score mutation, distinct uke G octaves, permission-denied reference
  fallback, and zero external network requests. It is previous evidence,
  not an independently rerun browser test for this recovery.
- Actual guitar and handset accuracy/permissions remain field tests.

No recordings, personal data, generated binaries or private archives
are needed to inspect or test this change.
