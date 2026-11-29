import { groupDelta, segmentIntersectsRect } from './interactions';
import './style.css';
import {
  EXAMPLE,
  MAX_NOTES,
  MAX_TICKS,
  PPQ,
  barTicks,
  fromAbc,
  fromMidi,
  noteName,
  toAbc,
  toMidi,
  type Note,
  type Score,
} from './music';
import { Player } from './audio';

const $ = <T extends HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing interface element: ${selector}`);
  return element;
};
const icons = {
  play: '<path d="m8 5 11 7-11 7Z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  pencil: '<path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14Z"/>',
  select: '<path d="m5 3 14 10-7 1-4 7Z"/>',
  undo: '<path d="M8 4 3 9l5 5M3 9h10a7 7 0 0 1 0 14"/>',
  redo: '<path d="m16 4 5 5-5 5m5-5H11a7 7 0 0 0 0 14"/>',
  loop: '<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>',
};
const icon = (name: keyof typeof icons) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;

$('#app').innerHTML = `
  <header class="header">
    <a class="brand" href="./" aria-label="Piano Roll to ABC home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>Piano Roll <span class="brand-to">to</span> ABC</a>
    <div class="header-right"><span class="local-label">Music stays in your browser</span><a href="https://github.com/SniffRx/pianoroll-to-abc" target="_blank" rel="noreferrer">GitHub</a></div>
  </header>
  <main>
    <div class="title-row"><div><h1>Write a melody. Copy the ABC.</h1><p>Paste ABC to edit and play it in the piano roll.</p></div></div>
    <div class="score-heading"><label class="title-label">Title <input id="title" maxlength="160" /></label><button id="help" aria-expanded="false" aria-controls="help-panel">How to Use</button></div>
    <aside id="help-panel" class="help-panel" hidden>
      <p><strong>Select:</strong> drag a rectangle around notes, or Shift-click to add or remove notes. Drag any selected note to move the group. Click an empty cell or drag the bar ruler to place the playback cursor. Pause keeps its position; Stop returns it to the beginning.</p>
      <p><strong>Pencil:</strong> drag on an empty cell to draw. The last drawn length is remembered for the next click. Drag a note to move it; drag its right edge to resize. Double-click a note to delete it. With Pencil selected, hold the right mouse button and sweep across notes to erase them. Touch: select notes, then use Delete Notes.</p>
      <p><strong>Keyboard:</strong> focus the roll. Arrow keys move the cursor or selected note; Shift + left/right changes note length. Enter adds a note. Delete removes it. Space plays or pauses. Ctrl/Cmd + A selects all notes. Ctrl/Cmd + Z undoes; Ctrl/Cmd + Shift + Z redoes. Escape clears selection.</p>
      <p><strong>ABC:</strong> changes apply after a short pause. Invalid text keeps your last playable melody. Editing the roll rewrites notation in C with explicit accidentals; pitches are preserved. Repeats unfold. Snap also sets the ABC default note length (L:), without changing existing note timing. MIDI imports snap to 1/16. Constant tempo and meter; up to 4,096 notes.</p>
    </aside>
    <section class="workspace" aria-label="Music editor">
      <section class="roll-panel" aria-labelledby="roll-heading">
        <div class="panel-heading"><h2 id="roll-heading">Piano Roll</h2><span id="note-count"></span></div>
        <div class="toolbar">
          <div class="control-group"><button id="play" class="icon-button play-button" aria-label="Play (Space)">${icon('play')}</button><button id="stop" class="icon-button" aria-label="Stop">${icon('stop')}</button><button id="loop" class="icon-button" aria-label="Loop Playback" aria-pressed="false">${icon('loop')}</button></div>
          <label class="inline-label">BPM <input id="bpm" type="number" min="20" max="300" step="1" aria-label="Tempo in BPM" /></label>
          <label class="sr-only" for="meter">Time signature</label><select id="meter" aria-label="Time Signature"><option>4/4</option><option>3/4</option><option>6/8</option><option>2/4</option><option>5/4</option><option>7/8</option></select>
          <div class="control-group tools" aria-label="Editing tool"><button id="select" class="icon-button" aria-label="Select Tool" aria-pressed="false">${icon('select')}</button><button id="draw" class="icon-button" aria-label="Pencil Tool" aria-pressed="true">${icon('pencil')}</button></div>
          <label class="inline-label">Snap <select id="snap" aria-label="Snap"><option value="96">1/4</option><option value="48">1/8</option><option value="24" selected>1/16</option><option value="12">1/32</option><option value="32">1/8 triplet</option></select></label>
          <div class="control-group history"><button id="undo" class="icon-button" aria-label="Undo">${icon('undo')}</button><button id="redo" class="icon-button" aria-label="Redo">${icon('redo')}</button></div>
        </div>
        <div class="roll-scroll" id="roll-scroll"><div id="roll" class="roll" tabindex="0" role="application" aria-label="Piano roll. Arrow keys navigate, Enter adds a note, Delete removes a note." aria-describedby="roll-instructions"><div class="corner">Pitch</div><div id="ruler" class="ruler" tabindex="0" role="slider" aria-label="Playback Position" aria-valuemin="0" aria-valuemax="1024" aria-valuenow="0"></div><div id="keys" class="keys"></div><div id="grid" class="grid"><div id="notes"></div><div id="cursor" class="cursor" aria-hidden="true"></div><div id="playhead" class="playhead"></div><div id="marquee" class="marquee" hidden></div><div id="deletions" aria-hidden="true"></div></div></div></div>
        <p id="roll-instructions" class="sr-only">Drag to draw. Use Select to select notes or place the playback cursor. Arrow keys navigate, Enter adds notes, and Delete removes selected notes.</p><div class="roll-bottom"><div><button id="delete-note" disabled>Delete Notes</button><label class="inline-label zoom-label">Zoom <input id="zoom" type="range" min="32" max="96" value="56" aria-label="Horizontal zoom" /></label></div></div>
        <div class="selection-bar sr-only" id="selection-status" aria-live="polite">No note selected</div>
      </section>
      <section class="abc-panel" aria-labelledby="abc-heading">
        <div class="panel-heading"><h2 id="abc-heading">ABC Notation</h2><span id="sync-state">In sync</span></div>
        <div class="abc-actions"><button id="copy">Copy ABC</button><button id="download-abc">Download .abc</button></div>
        <label class="sr-only" for="abc">ABC notation editor</label><textarea id="abc" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="abc-status"></textarea>
        <div class="abc-status" id="abc-status" role="status" hidden></div><button id="revert" class="revert" hidden>Restore Last Valid ABC</button>
        <div class="abc-footer"><a href="https://abcnotation.com/wiki/abc:standard:v2.1" target="_blank" rel="noreferrer">ABC Reference</a></div>
      </section>
    </section>
    <div class="file-bar"><div class="file-actions"><button id="open">Open ABC / MIDI</button><button id="download-midi">Export MIDI</button><button id="example">Load Example</button><button id="new">New Melody</button></div><input id="file" type="file" accept=".abc,.txt,.mid,.midi" hidden /></div>
    <footer><span id="save-state" role="status">Saved on this device</span><span>No account. No uploads. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licenses</a></span></footer>
    <div id="toast" role="status" class="toast" hidden></div>
  </main>`;

type Snapshot = { score: Score; abc: string; snap: number };
function snapForSource(source: string, fallback: number) {
  const unit = /^L:\s*(\d+)\s*\/\s*(\d+)/m.exec(source);
  const ticks = unit ? (PPQ * 4 * Number(unit[1])) / Number(unit[2]) : fallback;
  return [96, 48, 24, 12, 32].includes(ticks) ? ticks : fallback;
}
const STORAGE_KEY = 'pianoroll-to-abc:v1';
let initial = EXAMPLE;
let storageWarning = '';
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    fromAbc(saved);
    initial = saved;
  }
} catch {
  storageWarning = 'Saved melody could not be restored. Storage may be unavailable.';
}
let state: Snapshot = { score: fromAbc(initial), abc: initial, snap: snapForSource(initial, 24) };
let past: Snapshot[] = [],
  future: Snapshot[] = [];
let selected = new Set<string>();
let tool: 'draw' | 'select' = 'draw';
let snap = state.snap,
  beatWidth = 56,
  lowPitch = 48,
  highPitch = 84;
let cursor = { pitch: 60, start: 0 };
let invalid = false,
  pending = false;
let abcTimer: ReturnType<typeof setTimeout> | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let transportTick = 0;
const manualPitches = new Set<number>();
let playing = false,
  looping = false;
const player = new Player();
const abc = $<HTMLTextAreaElement>('#abc');
const grid = $('#grid');
const rowHeight = 24;
const LENGTH_KEY = 'pianoroll-to-abc:note-length:v1';
let drawLength = snap;
try {
  const savedLength = Number(localStorage.getItem(LENGTH_KEY));
  if (Number.isInteger(savedLength) && savedLength > 0 && savedLength <= MAX_TICKS)
    drawLength = savedLength;
} catch {
  /* Local storage is optional. */
}

function toast(text: string) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
  }, 3500);
}
function updateKeys(tick?: number) {
  const active = new Set(manualPitches);
  if (tick !== undefined)
    for (const note of state.score.notes) {
      if (note.start <= tick && note.start + note.duration > tick) active.add(note.pitch);
    }
  for (const key of document.querySelectorAll<HTMLElement>('.key')) {
    key.classList.toggle('pressed', active.has(Number(key.dataset.pitch)));
  }
}
function showTransport() {
  $('#playhead').style.left = `${(transportTick / PPQ) * beatWidth}px`;
  $('#ruler').setAttribute('aria-valuenow', String(+(transportTick / PPQ).toFixed(3)));
  $('#ruler').setAttribute('aria-valuetext', `Beat ${+(transportTick / PPQ + 1).toFixed(3)}`);
}
function pause() {
  if (playing) transportTick = player.pause();
  playing = false;
  $('#play').innerHTML = icon('play');
  $('#play').setAttribute('aria-label', 'Play (Space)');
  updateKeys();
  showTransport();
}
function stop() {
  player.stop();
  playing = false;
  transportTick = 0;
  $('#play').innerHTML = icon('play');
  $('#play').setAttribute('aria-label', 'Play (Space)');
  updateKeys();
  showTransport();
}
function seek(tick: number) {
  pause();
  transportTick = Math.max(0, Math.min(MAX_TICKS, tick));
  cursor.start = Math.min(MAX_TICKS - snap, transportTick);
  showTransport();
}
const abcMirror = document.createElement('div');
abcMirror.className = 'abc-measure';
abcMirror.setAttribute('aria-hidden', 'true');
document.body.append(abcMirror);
function highlightAbcLines() {
  const start = abc.selectionStart,
    end = abc.selectionEnd;
  const lineStart = start === 0 ? 0 : abc.value.lastIndexOf('\n', start - 1) + 1;
  const selectionEnd = end > start && abc.value[end - 1] === '\n' ? end - 1 : end;
  const nextBreak = abc.value.indexOf('\n', selectionEnd);
  const lineEnd = nextBreak < 0 ? abc.value.length : nextBreak;
  const style = getComputedStyle(abc),
    line = parseFloat(style.lineHeight);
  Object.assign(abcMirror.style, {
    width: `${abc.clientWidth}px`,
    font: style.font,
    lineHeight: style.lineHeight,
    padding: style.padding,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
  });
  const markers = Array.from({ length: 3 }, () => {
    const el = document.createElement('span');
    el.textContent = '\u200b';
    return el;
  });
  abcMirror.replaceChildren(
    markers[0],
    abc.value.slice(0, lineStart),
    markers[1],
    abc.value.slice(lineStart, lineEnd),
    markers[2],
  );
  const top =
    parseFloat(style.paddingTop) +
    markers[1].getBoundingClientRect().top -
    markers[0].getBoundingClientRect().top -
    abc.scrollTop;
  const height =
    markers[2].getBoundingClientRect().top - markers[1].getBoundingClientRect().top + line;
  abc.style.setProperty('--line-top', `${top}px`);
  abc.style.setProperty('--line-height', `${height}px`);
}
function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, state.abc);
    $('#save-state').textContent = 'Saved on this device';
  } catch {
    $('#save-state').textContent = 'Storage unavailable — download ABC to keep your work';
  }
}
function syncStatus(error = '') {
  invalid = !!error;
  pending = false;
  abc.setAttribute('aria-invalid', String(invalid));
  $('#sync-state').textContent = invalid ? 'Check ABC' : 'In sync';
  $('#sync-state').classList.toggle('error', invalid);
  $('#abc-status').textContent = error;
  $('#abc-status').hidden = !error;
  $('#abc-status').classList.toggle('error', invalid);
  $('#revert').hidden = !invalid;
}
function editable(): boolean {
  if (invalid || pending) {
    toast('Finish or restore the ABC before editing the roll.');
    return false;
  }
  return true;
}
function commit(score: Score, source = toAbc(score, snap)) {
  stop();
  past.push(structuredClone(state));
  if (past.length > 100) past.shift();
  future = [];
  snap = snapForSource(source, snap);
  state = { score, abc: source, snap };
  selected = new Set(score.notes.filter((n) => selected.has(n.id)).map((n) => n.id));
  syncStatus();
  persist();
  render();
}
function edit(change: (score: Score) => void) {
  if (!editable()) return;
  const score = structuredClone(state.score);
  change(score);
  score.end = Math.max(score.end, ...score.notes.map((n) => n.start + n.duration));
  try {
    commit(score);
  } catch (error) {
    toast(message(error));
    render();
  }
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Could not read this music. Check the file and try again.';
}
function history(direction: 'undo' | 'redo') {
  if (!editable()) return;
  const from = direction === 'undo' ? past : future,
    to = direction === 'undo' ? future : past;
  const next = from.pop();
  if (!next) return;
  stop();
  to.push(structuredClone(state));
  state = next;
  snap = next.snap;
  selected.clear();
  syncStatus();
  persist();
  render();
}
function renderNotes(notes = state.score.notes) {
  const container = $('#notes');
  container.replaceChildren();
  for (const note of notes) {
    const el = document.createElement('div');
    el.className = `note${selected.has(note.id) ? ' selected' : ''}`;
    el.dataset.id = note.id;
    el.style.left = `${(note.start / PPQ) * beatWidth + 1}px`;
    el.style.top = `${(highPitch - note.pitch) * rowHeight + 2}px`;
    el.style.width = `${Math.max(5, (note.duration / PPQ) * beatWidth - 2)}px`;
    el.title = `${noteName(note.pitch)} · beat ${(note.start / PPQ + 1).toFixed(2)} · ${+(note.duration / PPQ).toFixed(3)} beats`;
    const label = document.createElement('span');
    label.textContent = noteName(note.pitch);
    el.append(label);
    const handle = document.createElement('span');
    handle.className = 'resize';
    handle.dataset.resize = 'true';
    el.append(handle);
    container.append(el);
  }
  const chosen = notes.filter((n) => selected.has(n.id));
  const note = chosen[0];
  $('#selection-status').textContent =
    chosen.length > 1
      ? String(chosen.length) + ' notes selected'
      : note
        ? `${noteName(note.pitch)} · Beat ${+(note.start / PPQ + 1).toFixed(3)} · Length ${+(note.duration / PPQ).toFixed(3)} beats`
        : `Cursor: ${noteName(cursor.pitch)} · Beat ${+(cursor.start / PPQ + 1).toFixed(3)}. Enter adds a note.`;
  $<HTMLButtonElement>('#delete-note').disabled = !chosen.length;
  $('#cursor').style.left = `${(cursor.start / PPQ) * beatWidth}px`;
  $('#cursor').style.top = `${(highPitch - cursor.pitch) * rowHeight}px`;
  $('#cursor').style.width = `${(snap / PPQ) * beatWidth}px`;
}
function render() {
  $<HTMLSelectElement>('#snap').value = String(snap);
  if (!invalid && !pending && abc.value !== state.abc) abc.value = state.abc;
  $<HTMLInputElement>('#bpm').value = String(state.score.bpm);
  const meter = $<HTMLSelectElement>('#meter');
  if (!Array.from(meter.options).some((o) => o.value === state.score.meter))
    meter.add(new Option(state.score.meter, state.score.meter));
  meter.value = state.score.meter;
  $<HTMLInputElement>('#title').value = state.score.title;
  $<HTMLButtonElement>('#undo').disabled = !past.length;
  $<HTMLButtonElement>('#redo').disabled = !future.length;
  $('#note-count').textContent =
    `${state.score.notes.length} ${state.score.notes.length === 1 ? 'note' : 'notes'}`;
  lowPitch = Math.min(48, ...state.score.notes.map((n) => n.pitch));
  highPitch = Math.max(84, ...state.score.notes.map((n) => n.pitch));
  const bar = barTicks(state.score.meter);
  const bars = Math.max(4, Math.ceil(state.score.end / bar) + 1);
  const width = ((bars * bar) / PPQ) * beatWidth;
  $('#roll').style.setProperty('--beat', `${beatWidth}px`);
  $('#roll').style.setProperty('--snap', `${(snap / PPQ) * beatWidth}px`);
  $('#roll').style.setProperty('--bar', `${(bar / PPQ) * beatWidth}px`);
  $('#roll').style.setProperty('--grid-width', `${width}px`);
  grid.style.height = `${(highPitch - lowPitch + 1) * rowHeight}px`;
  grid.classList.toggle('select-tool', tool === 'select');
  $('#ruler').replaceChildren();
  for (let i = 0; i < bars; i++) {
    const el = document.createElement('span');
    el.textContent = String(i + 1);
    el.style.width = `${(bar / PPQ) * beatWidth}px`;
    $('#ruler').append(el);
  }
  $('#keys').replaceChildren();
  for (let pitch = highPitch; pitch >= lowPitch; pitch--) {
    const key = document.createElement('button');
    key.className = `key${[1, 3, 6, 8, 10].includes(pitch % 12) ? ' black' : ''}${pitch % 12 === 0 ? ' octave' : ''}`;
    key.textContent = noteName(pitch);
    key.setAttribute('aria-label', `Preview ${noteName(pitch)}`);
    key.dataset.pitch = String(pitch);
    const release = () => {
      manualPitches.delete(pitch);
      updateKeys(playing ? transportTick : undefined);
    };
    const press = () => {
      manualPitches.add(pitch);
      updateKeys(playing ? transportTick : undefined);
      void player.preview(pitch).catch(() => toast('Audio unavailable in this browser.'));
    };
    key.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      key.setPointerCapture(event.pointerId);
      press();
    });
    key.addEventListener('pointerup', release);
    key.addEventListener('pointercancel', release);
    key.addEventListener('lostpointercapture', release);
    key.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) press();
      }
    });
    key.addEventListener('keyup', (event) => {
      if (event.key === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        release();
      }
    });
    key.addEventListener('blur', release);
    $('#keys').append(key);
  }
  renderNotes();
  showTransport();
  updateKeys(playing ? transportTick : undefined);
  highlightAbcLines();
}

type Point = { x: number; y: number };
type Drag = {
  pointer: number;
  mode: 'draw' | 'move' | 'resize' | 'marquee' | 'erase';
  origin: { pitch: number; start: number };
  point: Point;
  last: Point;
  draft: Score;
  originals: Note[];
  moved: boolean;
  previousSelection: Set<string>;
  baseSelection: Set<string>;
};
let drag: Drag | null = null;
function point(event: PointerEvent): Point {
  const rect = grid.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}
function position(event: PointerEvent) {
  const p = point(event);
  return {
    start: Math.max(
      0,
      Math.min(MAX_TICKS - snap, Math.floor(((p.x / beatWidth) * PPQ) / snap) * snap),
    ),
    pitch: Math.max(lowPitch, Math.min(highPitch, highPitch - Math.floor(p.y / rowHeight))),
  };
}
function noteRect(note: Note) {
  return {
    x: (note.start / PPQ) * beatWidth + 1,
    y: (highPitch - note.pitch) * rowHeight + 2,
    width: Math.max(5, (note.duration / PPQ) * beatWidth - 2),
    height: 20,
  };
}
function animateDeletion(note: Note) {
  const rect = noteRect(note),
    outline = document.createElement('div');
  outline.className = 'deletion-outline';
  Object.assign(outline.style, {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  $('#deletions').append(outline);
  outline.addEventListener('animationend', () => outline.remove(), { once: true });
  setTimeout(() => outline.remove(), 550);
}
function eraseBetween(from: Point, to: Point) {
  if (!drag) return;
  const removed = drag.draft.notes.filter((n) => segmentIntersectsRect(from, to, noteRect(n)));
  if (!removed.length) return;
  const ids = new Set(removed.map((n) => n.id));
  removed.forEach(animateDeletion);
  drag.draft.notes = drag.draft.notes.filter((n) => !ids.has(n.id));
  for (const id of ids) selected.delete(id);
  drag.moved = true;
  renderNotes(drag.draft.notes);
}
function edgeAt(target: HTMLElement, x: number) {
  return (
    x >= target.getBoundingClientRect().right - Math.min(9, target.getBoundingClientRect().width)
  );
}
let hoveredNote: HTMLElement | null = null;
function updateNoteHover(event: PointerEvent) {
  if (drag) return;
  hoveredNote?.classList.remove('resize-hover');
  hoveredNote =
    document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.note') ?? null;
  hoveredNote?.classList.toggle('resize-hover', edgeAt(hoveredNote, event.clientX));
}
grid.addEventListener('pointerover', updateNoteHover);
grid.addEventListener('pointerleave', () => {
  hoveredNote?.classList.remove('resize-hover');
  hoveredNote = null;
});
function endGesture() {
  if (!drag) return;
  const pointer = drag.pointer;
  drag = null;
  if (grid.hasPointerCapture(pointer)) grid.releasePointerCapture(pointer);
  delete document.body.dataset.gesture;
  $('#marquee').hidden = true;
}
grid.addEventListener('pointerdown', (event) => {
  if (drag || (event.button !== 0 && !(event.button === 2 && tool === 'draw')) || !editable())
    return;
  const target = (event.target as HTMLElement).closest<HTMLElement>('.note');
  const pos = position(event),
    p = point(event),
    previousSelection = new Set(selected);
  cursor = pos;
  const draft = structuredClone(state.score);
  let mode: Drag['mode'];
  if (event.button === 2) mode = 'erase';
  else if (!target && tool === 'select') {
    mode = 'marquee';
    seek(pos.start);
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey) selected.clear();
  } else if (target) {
    const id = target.dataset.id;
    if (!id) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      if (selected.has(id)) {
        selected.delete(id);
        renderNotes();
        return;
      }
      selected.add(id);
    } else if (!selected.has(id)) selected = new Set([id]);
    mode = edgeAt(target, event.clientX) ? 'resize' : 'move';
  } else {
    if (draft.notes.length >= MAX_NOTES) {
      toast('The score has reached 4,096 notes.');
      return;
    }
    const note = {
      id: crypto.randomUUID(),
      ...pos,
      duration: Math.min(drawLength, MAX_TICKS - pos.start),
      velocity: 0.75,
    };
    draft.notes.push(note);
    selected = new Set([note.id]);
    mode = 'draw';
  }
  pause();
  drag = {
    pointer: event.pointerId,
    mode,
    origin: pos,
    point: p,
    last: p,
    draft,
    originals: structuredClone(draft.notes.filter((n) => selected.has(n.id))),
    moved: false,
    previousSelection,
    baseSelection: new Set(selected),
  };
  document.body.dataset.gesture = mode;
  grid.setPointerCapture(event.pointerId);
  $('#roll').focus({ preventScroll: true });
  if (mode === 'erase') eraseBetween(p, p);
  renderNotes(draft.notes);
  event.preventDefault();
});
grid.addEventListener('pointermove', (event) => {
  if (!drag) {
    updateNoteHover(event);
    return;
  }
  if (event.pointerId !== drag.pointer) return;
  if (drag.mode === 'erase' && !(event.buttons & 2)) {
    finishGesture();
    updateNoteHover(event);
    return;
  }
  const pos = position(event),
    p = point(event);
  if (drag.mode === 'erase') {
    eraseBetween(drag.last, p);
    drag.last = p;
    return;
  }
  if (drag.mode === 'marquee') {
    if (Math.hypot(p.x - drag.point.x, p.y - drag.point.y) < 3 && !drag.moved) return;
    drag.moved = true;
    const x = Math.min(p.x, drag.point.x),
      y = Math.min(p.y, drag.point.y),
      width = Math.abs(p.x - drag.point.x),
      height = Math.abs(p.y - drag.point.y);
    Object.assign($('#marquee').style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    $('#marquee').hidden = false;
    selected = new Set(drag.baseSelection);
    for (const note of drag.draft.notes) {
      const r = noteRect(note);
      if (r.x < x + width && r.x + r.width > x && r.y < y + height && r.y + r.height > y)
        selected.add(note.id);
    }
  } else {
    const dx = pos.start - drag.origin.start,
      dy = pos.pitch - drag.origin.pitch;
    const delta = groupDelta(drag.originals, dx, dy);
    const lengthDelta = Math.max(
      Math.min(snap, ...drag.originals.map((n) => n.duration)) -
        Math.min(...drag.originals.map((n) => n.duration)),
      Math.min(dx, ...drag.originals.map((n) => MAX_TICKS - n.start - n.duration)),
    );
    for (const original of drag.originals) {
      const note = drag.draft.notes.find((n) => n.id === original.id);
      if (!note) continue;
      if (drag.mode === 'move') {
        note.start = original.start + delta.start;
        note.pitch = original.pitch + delta.pitch;
      } else if (drag.mode === 'resize') note.duration = original.duration + lengthDelta;
      else if (dx || drag.moved)
        note.duration = Math.max(
          snap,
          Math.min(MAX_TICKS - note.start, pos.start - note.start + snap),
        );
    }
    if (dx || (drag.mode !== 'draw' && dy)) drag.moved = true;
  }
  renderNotes(drag.draft.notes);
});
function finishGesture() {
  if (!drag) return;
  const finished = drag;
  endGesture();
  if (finished.mode !== 'marquee' && (finished.mode === 'draw' || finished.moved)) {
    finished.draft.end = Math.max(
      finished.draft.end,
      ...finished.draft.notes.map((n) => n.start + n.duration),
    );
    try {
      commit(finished.draft);
      if (finished.mode === 'draw' && finished.moved) {
        const note = finished.draft.notes.find((n) => n.id === finished.originals[0]?.id);
        if (note) {
          drawLength = note.duration;
          try {
            localStorage.setItem(LENGTH_KEY, String(drawLength));
          } catch {
            /* The melody save reports unavailable storage. */
          }
        }
      }
    } catch (error) {
      toast(message(error));
      render();
    }
  } else renderNotes();
}
grid.addEventListener('pointerup', (event) => {
  if (!drag || event.pointerId !== drag.pointer) return;
  finishGesture();
  updateNoteHover(event);
});
window.addEventListener('pointerup', (event) => {
  if (drag?.mode === 'erase' && drag.pointer === event.pointerId) finishGesture();
});
function cancelGesture() {
  if (!drag) return;
  // Erasing is destructive feedback already shown to the user; capture loss ends the stroke.
  if (drag.mode === 'erase') {
    finishGesture();
    return;
  }
  selected = drag.previousSelection;
  endGesture();
  renderNotes();
}
grid.addEventListener('pointercancel', cancelGesture);
grid.addEventListener('lostpointercapture', cancelGesture);
window.addEventListener('blur', () => {
  cancelGesture();
  pause();
  manualPitches.clear();
  updateKeys();
});
function deleteSelected() {
  if (!selected.size || !editable()) return;
  state.score.notes.filter((n) => selected.has(n.id)).forEach(animateDeletion);
  edit((score) => {
    score.notes = score.notes.filter((n) => !selected.has(n.id));
  });
}
grid.addEventListener('contextmenu', (event) => {
  if (tool === 'draw') {
    event.preventDefault();
    return;
  }
  const note = (event.target as HTMLElement).closest<HTMLElement>('.note');
  if (note?.dataset.id) {
    event.preventDefault();
    selected = new Set([note.dataset.id]);
    deleteSelected();
  }
});
grid.addEventListener('dblclick', (event) => {
  const note = (event.target as HTMLElement).closest<HTMLElement>('.note');
  if (note?.dataset.id) {
    selected = new Set([note.dataset.id]);
    deleteSelected();
  }
});
const ruler = $('#ruler');
let seeking: number | null = null;
function seekRuler(event: PointerEvent) {
  const tick =
    Math.floor((((event.clientX - ruler.getBoundingClientRect().left) / beatWidth) * PPQ) / snap) *
    snap;
  seek(tick);
  renderNotes();
}
ruler.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  seeking = event.pointerId;
  ruler.setPointerCapture(event.pointerId);
  seekRuler(event);
  event.preventDefault();
});
ruler.addEventListener('pointermove', (event) => {
  if (seeking === event.pointerId) seekRuler(event);
});
ruler.addEventListener('pointerup', () => {
  seeking = null;
});
ruler.addEventListener('pointercancel', () => {
  seeking = null;
});
ruler.addEventListener('keydown', (event) => {
  if (
    event.key === 'ArrowLeft' ||
    event.key === 'ArrowRight' ||
    event.key === 'Home' ||
    event.key === 'End'
  ) {
    event.preventDefault();
    event.stopPropagation();
    seek(
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? state.score.end
          : transportTick + (event.key === 'ArrowLeft' ? -snap : snap),
    );
    renderNotes();
  }
});

abc.addEventListener('input', () => {
  stop();
  highlightAbcLines();
  clearTimeout(abcTimer);
  pending = true;
  $('#sync-state').textContent = 'Reading…';
  abcTimer = setTimeout(() => {
    try {
      const source = abc.value;
      const score = fromAbc(source);
      commit(score, source);
    } catch (error) {
      syncStatus(message(error));
    }
  }, 500);
});
$('#revert').addEventListener('click', () => {
  clearTimeout(abcTimer);
  abc.value = state.abc;
  syncStatus();
  highlightAbcLines();
});
$('#undo').addEventListener('click', () => history('undo'));
$('#redo').addEventListener('click', () => history('redo'));
$('#delete-note').addEventListener('click', deleteSelected);
$('#bpm').addEventListener('change', () =>
  edit((score) => {
    score.bpm = Number($<HTMLInputElement>('#bpm').value);
  }),
);
$('#meter').addEventListener('change', () =>
  edit((score) => {
    score.meter = $<HTMLSelectElement>('#meter').value;
  }),
);
$('#title').addEventListener('change', () =>
  edit((score) => {
    score.title = $<HTMLInputElement>('#title').value;
  }),
);
$('#snap').addEventListener('change', () => {
  if (!editable()) {
    $<HTMLSelectElement>('#snap').value = String(snap);
    return;
  }
  const nextSnap = Number($<HTMLSelectElement>('#snap').value);
  try {
    commit(structuredClone(state.score), toAbc(state.score, nextSnap));
  } catch (error) {
    toast(message(error));
    render();
  }
});
$('#zoom').addEventListener('input', () => {
  beatWidth = Number($<HTMLInputElement>('#zoom').value);
  render();
});
for (const mode of ['select', 'draw'] as const)
  $('#' + mode).addEventListener('click', () => {
    tool = mode;
    $('#select').setAttribute('aria-pressed', String(mode === 'select'));
    $('#draw').setAttribute('aria-pressed', String(mode === 'draw'));
    grid.classList.toggle('select-tool', mode === 'select');
  });
$('#loop').addEventListener('click', () => {
  looping = !looping;
  $('#loop').setAttribute('aria-pressed', String(looping));
});
async function togglePlay() {
  if (playing) {
    pause();
    return;
  }
  if (!editable()) return;
  if (transportTick >= Math.max(state.score.end, PPQ)) transportTick = 0;
  playing = true;
  $('#play').innerHTML = icon('pause');
  $('#play').setAttribute('aria-label', 'Pause (Space)');
  try {
    await player.play(
      state.score,
      () => looping,
      (tick) => {
        if (tick === null) stop();
        else {
          transportTick = tick;
          showTransport();
          updateKeys(tick);
        }
      },
      transportTick,
    );
  } catch {
    stop();
    toast('Audio unavailable in this browser.');
  }
}
$('#play').addEventListener('click', () => {
  void togglePlay();
});
$('#stop').addEventListener('click', stop);
for (const name of ['click', 'keyup', 'select', 'scroll', 'focus', 'input'] as const)
  abc.addEventListener(name, highlightAbcLines);
document.addEventListener('selectionchange', () => {
  if (document.activeElement === abc) highlightAbcLines();
});
window.addEventListener('resize', highlightAbcLines);
new ResizeObserver(highlightAbcLines).observe(abc);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('pagehide', stop);

function download(data: BlobPart, type: string, extension: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download =
    (state.score.title.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 100) || 'melody') + extension;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('#copy').addEventListener('click', () => {
  void navigator.clipboard
    .writeText(abc.value)
    .then(() => toast('ABC copied'))
    .catch(() => {
      abc.focus();
      abc.select();
      toast('Press Ctrl/Cmd + C to copy the selected ABC.');
    });
});
$('#download-abc').addEventListener('click', () =>
  download(abc.value, 'text/vnd.abc;charset=utf-8', '.abc'),
);
$('#download-midi').addEventListener('click', () => {
  if (editable()) {
    try {
      const bytes = toMidi(state.score);
      download(new Uint8Array(bytes).buffer, 'audio/midi', '.mid');
    } catch (error) {
      toast(message(error));
    }
  }
});
$('#open').addEventListener('click', () => $<HTMLInputElement>('#file').click());
$('#file').addEventListener('change', async () => {
  const input = $<HTMLInputElement>('#file'),
    file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw new Error('Choose a file smaller than 5 MB.');
    const isMidi = /\.midi?$/i.test(file.name);
    const source = isMidi ? '' : await file.text();
    const score = isMidi ? fromMidi(await file.arrayBuffer()) : fromAbc(source);
    if (!confirmReplace()) return;
    clearTimeout(abcTimer);
    commit(score, isMidi ? toAbc(score, snap) : source);
    toast(isMidi ? 'MIDI imported. Note timing snapped to 1/16.' : 'ABC opened');
    centerRoll();
  } catch (error) {
    toast(message(error));
  } finally {
    input.value = '';
  }
});
function confirmReplace() {
  return window.confirm('Replace the current melody? You can undo this action.');
}
$('#example').addEventListener('click', () => {
  if (confirmReplace()) {
    clearTimeout(abcTimer);
    commit(fromAbc(EXAMPLE), EXAMPLE);
    centerRoll();
  }
});
$('#new').addEventListener('click', () => {
  if (confirmReplace()) {
    clearTimeout(abcTimer);
    commit({ title: 'Untitled melody', bpm: 120, meter: '4/4', notes: [], end: 0 });
  }
});
$('#help').addEventListener('click', () => {
  const panel = $('#help-panel');
  panel.hidden = !panel.hidden;
  $('#help').setAttribute('aria-expanded', String(!panel.hidden));
});

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented) return;
  const target = event.target as HTMLElement;
  if (target.matches('input,textarea,select') || target.isContentEditable) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    history(event.shiftKey ? 'redo' : 'undo');
    return;
  }
  if (event.code === 'Space' && !target.closest('button,a')) {
    event.preventDefault();
    void togglePlay();
    return;
  }
  if (!target.closest('#roll')) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
    event.preventDefault();
    selected = new Set(state.score.notes.map((n) => n.id));
    renderNotes();
    return;
  }
  if (event.key === 'Escape') {
    selected.clear();
    renderNotes();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    deleteSelected();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    if (state.score.notes.length >= MAX_NOTES) {
      toast('The score has reached 4,096 notes.');
      return;
    }
    edit((score) => {
      const note = {
        id: crypto.randomUUID(),
        ...cursor,
        duration: Math.min(drawLength, MAX_TICKS - cursor.start),
        velocity: 0.75,
      };
      score.notes.push(note);
      selected = new Set([note.id]);
    });
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const dx = event.key === 'ArrowLeft' ? -snap : event.key === 'ArrowRight' ? snap : 0;
  const dy = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
  if (selected.size)
    edit((score) => {
      const notes = score.notes.filter((n) => selected.has(n.id));
      const bounds = groupDelta(notes, event.shiftKey ? 0 : dx, dy);
      const resize = Math.max(
        1 - Math.min(...notes.map((n) => n.duration)),
        Math.min(dx, ...notes.map((n) => MAX_TICKS - n.start - n.duration)),
      );
      for (const note of notes) {
        if (event.shiftKey && dx) note.duration += resize;
        else {
          note.start += bounds.start;
          note.pitch += bounds.pitch;
        }
      }
      if (notes[0]) cursor = { pitch: notes[0].pitch, start: notes[0].start };
    });
  else {
    cursor.start = Math.max(0, Math.min(MAX_TICKS - snap, cursor.start + dx));
    cursor.pitch = Math.max(lowPitch, Math.min(highPitch, cursor.pitch + dy));
    if (dx) seek(cursor.start);
    renderNotes();
  }
});

function centerRoll() {
  $('#roll-scroll').scrollTop = Math.max(0, (highPitch - 77) * rowHeight);
}
render();
abc.setSelectionRange(0, 0);
highlightAbcLines();
centerRoll();
if (storageWarning) $('#save-state').textContent = storageWarning;
