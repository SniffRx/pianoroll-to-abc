# Piano Roll to ABC

[Open the editor](https://sniffrx.github.io/pianoroll-to-abc/) · [Русский](README.ru.md)

Sketch a melody and copy its ABC notation. Paste ABC back in to see the notes, change them, and listen. No MIDI conversion detour, account, or server.

![The piano roll and ABC editor showing the same four-bar melody](docs/editor.png)

## What it does

- Draw, select, move, resize, and delete notes on a piano roll, with adjustable zoom and snap. Use a selection rectangle, Shift-click, or Ctrl/Cmd + A to edit groups.
- Snap sets both the grid step and ABC’s default note length (`L:`). Changing it rewrites note lengths in the new unit without changing the melody; supported `L:` values in imported ABC also update Snap.
- Convert in both directions as you edit, including chords, overlapping voices, rests, and ties across bar lines.
- Read key signatures, accidentals, triplets, and repeats from ABC. Repeats appear unfolded in the roll.
- Preview individual pitches, play or pause a melody, or loop it using a built-in synthesizer. Click the grid with Select or drag the bar ruler to seek; Stop returns to the beginning.
- Open ABC or MIDI files; copy or download ABC, and export MIDI.
- Undo and redo changes. Restore the last valid melody from this browser's local storage.
- Work with a mouse, touch, or keyboard. On narrow screens the ABC editor moves below the roll.

Your notes are processed locally. The application makes no API calls, loads no external fonts or sound banks, and includes no analytics. The hosting provider still receives ordinary page requests. Local storage is a convenience, not a backup: download ABC to keep a copy.

## Quick start

1. [Open the editor](https://sniffrx.github.io/pianoroll-to-abc/). A short original example is loaded on the first visit.
2. With the pencil selected, drag in an empty cell to create a note. The next click reuses the last drawn length, which is remembered on this device. Drag a note to move it, or its right edge to change its length.
3. Press Play, then Copy ABC. You can send that text to a collaborator, an ABC tool, or a language model.
4. Paste a different tune into the ABC panel to bring it into the roll. Invalid input leaves the last valid melody intact; use **Restore last valid ABC** to discard the invalid draft.

ABC edits are applied after a 500 ms pause. Imports, a new melody, and loading the example replace the current melody after confirmation; they can also be undone.

### Keyboard

Focus the piano roll with Tab or by clicking the grid.

| Key                  | Action                                     |
| -------------------- | ------------------------------------------ |
| Arrow keys           | Move the cursor, or move the selected note |
| Enter                | Add a note at the cursor                   |
| Shift + Left / Right | Shorten / lengthen the selected note       |
| Delete / Backspace   | Delete the selected note                   |
| Escape               | Clear selection                            |
| Space                | Play / pause                               |
| Ctrl/Cmd + Z         | Undo                                       |
| Ctrl/Cmd + Shift + Z | Redo                                       |

Text fields retain their normal editing shortcuts. Use Select to drag a rectangle around notes, or Shift-click to add or remove individual notes. Ctrl/Cmd + A selects all notes while the roll is focused. Dragging or resizing a selected note changes the group. With Pencil, hold the right mouse button and sweep across notes to erase them in one undoable action. Double-click and **Delete Notes** also remove notes.

## Music model and limits

This is a melody editor, not a DAW or a lossless ABC source formatter.

| Area           | Behavior                                                                                                                                                                                                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Timing         | Integer ticks, 96 per quarter note. Common binary subdivisions and triplets are exact. Finer or incompatible ABC subdivisions are rejected.                                                                                                                                |
| Tempo          | One constant tempo, 20–300 quarter notes per minute. Other ABC beat units are converted to quarter-note BPM.                                                                                                                                                               |
| Meter          | One constant meter. Denominators 2, 4, 8, and 16; numerators 1–32.                                                                                                                                                                                                         |
| Size           | Up to 4,096 notes, 128 overlapping export voices, and 1,024 quarter-note beats (256 bars of 4/4). ABC input is limited to 100 KB; files to 5 MB.                                                                                                                           |
| ABC source     | Kept as written until you edit the roll or score controls. Then it is regenerated in C with explicit accidentals, while keeping sounding pitches and note timing. Spelling, repeats, lyrics, annotations, articulation, and other source formatting are not round-tripped. |
| Overlaps       | Simultaneous notes of equal length become chords; independently overlapping notes become separate voices. Notes spanning a bar are tied.                                                                                                                                   |
| Triplet export | Uses exact rational lengths such as `C2/3`. Some staff renderers may warn that these cannot be engraved; the timeline remains exact.                                                                                                                                       |
| MIDI import    | Tracks merge into one roll. Onsets and lengths snap to 1/16 notes; minimum length is 1/16. Tempo/meter changes are rejected. Instrument programs, percussion semantics, controllers, sustain, and pitch-bend expression are not represented.                               |
| Playback       | A lightweight triangle-wave synth, not a sampled piano. Velocity is retained in MIDI, but ABC regeneration does not preserve performance dynamics.                                                                                                                         |
| Unsupported    | Multiple tunes at once, changes of key/tempo/meter within a tune, and microtonal pitches.                                                                                                                                                                                  |

Original ABC is preserved while you only read, copy, or download it. Download an imported source before editing the roll if its notation details matter.

## Run locally

Requires Node.js 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. For a static production build:

```sh
npm run build
```

Serve `dist/` with any static host. Assets use relative paths, so GitHub Pages subdirectories work without extra configuration. A secure context (HTTPS or localhost) is needed for clipboard access; a manual copy fallback is provided.

## Development

```sh
npm run check             # formatting, music tests, strict typecheck, build
npx playwright install chromium
npm run test:e2e          # browser interactions and automated accessibility checks
```

- [`src/music.ts`](src/music.ts): validated note model, ABC conversion, MIDI import/export. No UI or audio-context dependency.
- [`src/main.ts`](src/main.ts): editor interactions, history, local persistence, and file operations.
- [`src/audio.ts`](src/audio.ts): short look-ahead audio scheduler and playback cursor.
- [`src/style.css`](src/style.css): responsive interface, grid, and note styling.
- [`tests/`](tests/): conversion tests, all MIDI pitches, deterministic overlap patterns, tempo units, trailing rests, and validation boundaries.
- [`e2e/`](e2e/): pointer and keyboard editing, ABC errors, downloads, persistence, playback controls, mobile layout, and axe accessibility checks.

GitHub Actions runs the checks and Chromium tests for pushes and pull requests. A successful push to `main` deploys the same build to GitHub Pages. Browser automation checks behavior and detects common accessibility issues; it does not replace listening tests or assistive-technology testing.

See [CONTRIBUTING.md](CONTRIBUTING.md) for small, reproducible bug reports and changes.

## Credits and license

The idea came from Michael Barrows: a direct bridge between a piano roll and the compact music notation you can paste into a conversation.

- [abcjs](https://github.com/paulrosen/abcjs) parses ABC and resolves musical timing and pitches.
- [@tonejs/midi](https://github.com/Tonejs/Midi) and [midi-file](https://github.com/carter-thaxton/midi-file) handle Standard MIDI Files.
- [marmooo/midi2abc](https://github.com/marmooo/midi2abc) and [WindowsNT/pianoroll](https://github.com/WindowsNT/pianoroll) were references during research. Their code is not incorporated into this editor.

[MIT](LICENSE). Dependency licenses are listed in [THIRD_PARTY_NOTICES.md](public/third-party-notices.txt).
