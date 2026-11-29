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
    <div class="title-row"><div><h1>Write a melody. Copy the ABC.</h1><p>Paste ABC to edit and play it in the piano roll.</p></div><button id="help" aria-expanded="false" aria-controls="help-panel">How to use</button></div>
    <aside id="help-panel" class="help-panel" hidden>
      <p><strong>Pencil:</strong> drag on an empty cell to draw. Drag a note to move it; drag its right edge to resize. Double-click or right-click a note to delete it. Touch: select a note, then use Delete note.</p>
      <p><strong>Keyboard:</strong> focus the roll. Arrow keys move the cursor or selected note; Shift + left/right changes note length. Enter adds a note. Delete removes it. Space plays. Ctrl/Cmd + Z undoes; Ctrl/Cmd + Shift + Z redoes. Escape clears selection.</p>
      <p><strong>ABC:</strong> changes apply after a short pause. Invalid text keeps your last playable melody. Editing the roll rewrites notation in C with explicit accidentals; pitches are preserved. Repeats unfold. MIDI imports snap to 1/16. Constant tempo and meter; up to 4,096 notes.</p>
    </aside>
    <section class="workspace" aria-label="Music editor">
      <section class="roll-panel" aria-labelledby="roll-heading">
        <div class="panel-heading"><h2 id="roll-heading">Piano roll</h2><span id="note-count"></span></div>
        <div class="toolbar">
          <div class="control-group"><button id="play" class="icon-button play-button" aria-label="Play (Space)">${icon('play')}</button><button id="loop" class="icon-button" aria-label="Loop playback" aria-pressed="false">${icon('loop')}</button></div>
          <label class="inline-label">BPM <input id="bpm" type="number" min="20" max="300" step="1" aria-label="Tempo in BPM" /></label>
          <label class="sr-only" for="meter">Time signature</label><select id="meter" aria-label="Time signature"><option>4/4</option><option>3/4</option><option>6/8</option><option>2/4</option><option>5/4</option><option>7/8</option></select>
          <div class="control-group tools" aria-label="Editing tool"><button id="select" class="icon-button" aria-label="Select tool" aria-pressed="false">${icon('select')}</button><button id="draw" class="icon-button" aria-label="Pencil tool" aria-pressed="true">${icon('pencil')}</button></div>
          <label class="inline-label">Snap <select id="snap" aria-label="Snap"><option value="96">1/4</option><option value="48">1/8</option><option value="24" selected>1/16</option><option value="12">1/32</option><option value="32">1/8 triplet</option></select></label>
          <div class="control-group history"><button id="undo" class="icon-button" aria-label="Undo">${icon('undo')}</button><button id="redo" class="icon-button" aria-label="Redo">${icon('redo')}</button></div>
        </div>
        <div class="roll-scroll" id="roll-scroll"><div id="roll" class="roll" tabindex="0" role="application" aria-label="Piano roll. Arrow keys navigate, Enter adds a note, Delete removes a note." aria-describedby="roll-hint"><div class="corner">Pitch</div><div id="ruler" class="ruler"></div><div id="keys" class="keys"></div><div id="grid" class="grid"><div id="notes"></div><div id="cursor" class="cursor" aria-hidden="true"></div><div id="playhead" class="playhead" hidden></div></div></div></div>
        <div class="roll-bottom"><span id="roll-hint">Drag to draw · Drag an edge to resize</span><div><button id="delete-note" disabled>Delete note</button><label class="inline-label zoom-label">Zoom <input id="zoom" type="range" min="32" max="96" value="56" aria-label="Horizontal zoom" /></label></div></div>
        <div class="selection-bar" id="selection-status" aria-live="polite">No note selected</div>
      </section>
      <section class="abc-panel" aria-labelledby="abc-heading">
        <div class="panel-heading"><h2 id="abc-heading">ABC notation</h2><span id="sync-state">In sync</span></div>
        <div class="abc-actions"><button id="copy">Copy ABC</button><button id="download-abc">Download .abc</button></div>
        <label class="sr-only" for="abc">ABC notation editor</label><textarea id="abc" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="abc-status"></textarea>
        <div class="abc-status" id="abc-status" role="status">Edit either side. The other follows.</div><button id="revert" class="revert" hidden>Restore last valid ABC</button>
        <div class="abc-footer"><span>Plain text. Ready to share.</span><a href="https://abcnotation.com/wiki/abc:standard:v2.1" target="_blank" rel="noreferrer">ABC reference</a></div>
      </section>
    </section>
    <div class="file-bar"><label class="title-label">Title <input id="title" maxlength="160" /></label><div class="file-actions"><button id="open">Open ABC / MIDI</button><button id="download-midi">Export MIDI</button><button id="example">Load example</button><button id="new">New melody</button></div><input id="file" type="file" accept=".abc,.txt,.mid,.midi" hidden /></div>
    <footer><span id="save-state" role="status">Saved on this device</span><span>No account. No uploads. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licenses</a></span></footer>
    <div id="toast" role="status" class="toast" hidden></div>
  </main>`;

type Snapshot = { score: Score; abc: string };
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
let state: Snapshot = { score: fromAbc(initial), abc: initial };
let past: Snapshot[] = [],
  future: Snapshot[] = [];
let selected: string | null = null;
let tool: 'draw' | 'select' = 'draw';
let snap = 24,
  beatWidth = 56,
  lowPitch = 48,
  highPitch = 84;
let cursor = { pitch: 60, start: 0 };
let invalid = false,
  pending = false;
let abcTimer: ReturnType<typeof setTimeout> | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let playing = false,
  looping = false;
const player = new Player();
const abc = $<HTMLTextAreaElement>('#abc');
const grid = $('#grid');
const rowHeight = 24;

function toast(text: string) {
  $('#toast').textContent = text;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
  }, 3500);
}
function stop() {
  player.stop();
  playing = false;
  $('#play').innerHTML = icon('play');
  $('#play').setAttribute('aria-label', 'Play (Space)');
  $('#playhead').hidden = true;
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
  $('#abc-status').textContent = error || 'Edit either side. The other follows.';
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
function commit(score: Score, source = toAbc(score)) {
  stop();
  past.push(structuredClone(state));
  if (past.length > 100) past.shift();
  future = [];
  state = { score, abc: source };
  selected = score.notes.some((n) => n.id === selected) ? selected : null;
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
  selected = null;
  syncStatus();
  persist();
  render();
}
function renderNotes(notes = state.score.notes) {
  const container = $('#notes');
  container.replaceChildren();
  for (const note of notes) {
    const el = document.createElement('div');
    el.className = `note${note.id === selected ? ' selected' : ''}`;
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
  const note = notes.find((n) => n.id === selected);
  $('#selection-status').textContent = note
    ? `${noteName(note.pitch)} · Beat ${+(note.start / PPQ + 1).toFixed(3)} · Length ${+(note.duration / PPQ).toFixed(3)} beats`
    : `Cursor: ${noteName(cursor.pitch)} · Beat ${+(cursor.start / PPQ + 1).toFixed(3)}. Enter adds a note.`;
  $<HTMLButtonElement>('#delete-note').disabled = !note;
  $('#cursor').style.left = `${(cursor.start / PPQ) * beatWidth}px`;
  $('#cursor').style.top = `${(highPitch - cursor.pitch) * rowHeight}px`;
  $('#cursor').style.width = `${(snap / PPQ) * beatWidth}px`;
}
function render() {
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
    key.addEventListener('click', () => {
      void player.preview(pitch).catch(() => toast('Audio unavailable in this browser.'));
    });
    $('#keys').append(key);
  }
  renderNotes();
}

type Drag = {
  pointer: number;
  mode: 'draw' | 'move' | 'resize';
  note: Note;
  origin: { pitch: number; start: number };
  draft: Score;
  moved: boolean;
  previousSelection: string | null;
};
let drag: Drag | null = null;
function position(event: PointerEvent) {
  const rect = grid.getBoundingClientRect();
  return {
    start: Math.max(
      0,
      Math.min(
        MAX_TICKS - snap,
        Math.floor((((event.clientX - rect.left) / beatWidth) * PPQ) / snap) * snap,
      ),
    ),
    pitch: Math.max(
      lowPitch,
      Math.min(highPitch, highPitch - Math.floor((event.clientY - rect.top) / rowHeight)),
    ),
  };
}
grid.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !editable()) return;
  const target = (event.target as HTMLElement).closest<HTMLElement>('.note');
  const pos = position(event);
  cursor = pos;
  const previousSelection = selected;
  if (!target && tool === 'select') {
    selected = null;
    renderNotes();
    $('#roll').focus({ preventScroll: true });
    return;
  }
  const draft = structuredClone(state.score);
  let note = draft.notes.find((n) => n.id === target?.dataset.id);
  let mode: Drag['mode'] = (event.target as HTMLElement).dataset.resize ? 'resize' : 'move';
  if (!note) {
    if (draft.notes.length >= MAX_NOTES) {
      toast('The score has reached 4,096 notes.');
      return;
    }
    note = { id: crypto.randomUUID(), ...pos, duration: snap, velocity: 0.75 };
    draft.notes.push(note);
    mode = 'draw';
  }
  selected = note.id;
  drag = {
    pointer: event.pointerId,
    mode,
    note: structuredClone(note),
    origin: pos,
    draft,
    moved: false,
    previousSelection,
  };
  grid.setPointerCapture(event.pointerId);
  $('#roll').focus({ preventScroll: true });
  renderNotes(draft.notes);
  event.preventDefault();
});
grid.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointer) return;
  const pos = position(event),
    note = drag.draft.notes.find((n) => n.id === selected);
  if (!note) return;
  if (drag.mode === 'move') {
    note.start = Math.max(
      0,
      Math.min(MAX_TICKS - note.duration, drag.note.start + pos.start - drag.origin.start),
    );
    note.pitch = Math.max(0, Math.min(127, drag.note.pitch + pos.pitch - drag.origin.pitch));
  } else
    note.duration = Math.max(snap, Math.min(MAX_TICKS - note.start, pos.start - note.start + snap));
  drag.moved = true;
  renderNotes(drag.draft.notes);
});
grid.addEventListener('pointerup', (event) => {
  if (!drag || event.pointerId !== drag.pointer) return;
  const finished = drag;
  drag = null;
  grid.releasePointerCapture(event.pointerId);
  if (finished.mode === 'draw' || finished.moved) {
    finished.draft.end = Math.max(
      finished.draft.end,
      ...finished.draft.notes.map((n) => n.start + n.duration),
    );
    try {
      commit(finished.draft);
    } catch (error) {
      toast(message(error));
      render();
    }
  }
});
grid.addEventListener('pointercancel', () => {
  if (drag) selected = drag.previousSelection;
  drag = null;
  renderNotes();
});
function deleteSelected() {
  if (selected)
    edit((score) => {
      score.notes = score.notes.filter((n) => n.id !== selected);
    });
}
grid.addEventListener('contextmenu', (event) => {
  const note = (event.target as HTMLElement).closest<HTMLElement>('.note');
  if (note) {
    event.preventDefault();
    selected = note.dataset.id ?? null;
    deleteSelected();
  }
});
grid.addEventListener('dblclick', (event) => {
  const note = (event.target as HTMLElement).closest<HTMLElement>('.note');
  if (note) {
    selected = note.dataset.id ?? null;
    deleteSelected();
  }
});

abc.addEventListener('input', () => {
  stop();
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
  snap = Number($<HTMLSelectElement>('#snap').value);
  render();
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
    stop();
    return;
  }
  if (!editable()) return;
  playing = true;
  $('#play').innerHTML = icon('stop');
  $('#play').setAttribute('aria-label', 'Stop (Space)');
  try {
    await player.play(
      state.score,
      () => looping,
      (tick) => {
        if (tick === null) stop();
        else {
          $('#playhead').hidden = false;
          $('#playhead').style.left = `${(tick / PPQ) * beatWidth}px`;
        }
      },
    );
  } catch {
    stop();
    toast('Audio unavailable in this browser.');
  }
}
$('#play').addEventListener('click', () => {
  void togglePlay();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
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
    commit(score, isMidi ? toAbc(score) : source);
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
  if (event.key === 'Escape') {
    selected = null;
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
        duration: Math.min(snap, MAX_TICKS - cursor.start),
        velocity: 0.75,
      };
      score.notes.push(note);
      selected = note.id;
    });
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const dx = event.key === 'ArrowLeft' ? -snap : event.key === 'ArrowRight' ? snap : 0;
  const dy = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0;
  if (selected)
    edit((score) => {
      const note = score.notes.find((n) => n.id === selected);
      if (!note) return;
      if (event.shiftKey && dx)
        note.duration = Math.max(1, Math.min(MAX_TICKS - note.start, note.duration + dx));
      else {
        note.start = Math.max(0, Math.min(MAX_TICKS - note.duration, note.start + dx));
        note.pitch = Math.max(0, Math.min(127, note.pitch + dy));
      }
      cursor = { pitch: note.pitch, start: note.start };
    });
  else {
    cursor.start = Math.max(0, Math.min(MAX_TICKS - snap, cursor.start + dx));
    cursor.pitch = Math.max(lowPitch, Math.min(highPitch, cursor.pitch + dy));
    renderNotes();
  }
});

function centerRoll() {
  $('#roll-scroll').scrollTop = Math.max(0, (highPitch - 77) * rowHeight);
}
render();
centerRoll();
if (storageWarning) $('#save-state').textContent = storageWarning;
