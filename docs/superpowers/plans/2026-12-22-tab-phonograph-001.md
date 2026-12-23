# Tab Phonograph 001 implementation

1. Test the literal string/fret to pitch, time and duration rules, MIDI
   byte parity, overlapping unisons and invalid document rejection.
2. Keep the original Node Buffer API; expose the same encoder as browser bytes.
3. Build the editor and transport around the same resolved events. Exercise
   click/type/play/stop/save/open in Chromium, plus library-free offline use.
4. Verify the existing suite and preserve the feature on a review branch.
