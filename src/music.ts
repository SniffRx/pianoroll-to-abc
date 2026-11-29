import abcjs from 'abcjs';
import { Midi } from '@tonejs/midi';
import { parseMidi, writeMidi } from 'midi-file';

export const PPQ = 96;
export const MAX_TICKS = PPQ * 4 * 256;
export const MAX_NOTES = 4096;
export type Note = { id: string; pitch: number; start: number; duration: number; velocity: number };
export type Score = { title: string; bpm: number; meter: string; notes: Note[]; end: number };

export function noteName(pitch: number): string {
  return `${['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

export function barTicks(meter: string): number {
  const match = /^(\d+)\/(2|4|8|16)$/.exec(meter);
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 32)
    throw new Error('Use a time signature such as 4/4, 3/4 or 6/8.');
  return (Number(match[1]) * PPQ * 4) / Number(match[2]);
}

export function validateScore(value: unknown): Score {
  if (!value || typeof value !== 'object') throw new Error('This is not a saved score.');
  const s = value as Record<string, unknown>;
  if (typeof s.title !== 'string' || s.title.length > 160 || /[\r\n]/.test(s.title))
    throw new Error('The title must be one line, up to 160 characters.');
  if (typeof s.bpm !== 'number' || !Number.isFinite(s.bpm) || s.bpm < 20 || s.bpm > 300)
    throw new Error('Tempo must be between 20 and 300 BPM.');
  if (typeof s.meter !== 'string') throw new Error('Missing time signature.');
  barTicks(s.meter);
  if (typeof s.end !== 'number' || !Number.isInteger(s.end) || s.end < 0 || s.end > MAX_TICKS)
    throw new Error('Scores can be up to 256 bars of 4/4.');
  if (!Array.isArray(s.notes) || s.notes.length > MAX_NOTES)
    throw new Error(`Scores can contain up to ${MAX_NOTES} notes.`);
  const ids = new Set<string>();
  for (const n of s.notes) {
    if (
      !n ||
      typeof n !== 'object' ||
      typeof n.id !== 'string' ||
      ids.has(n.id) ||
      !Number.isInteger(n.pitch) ||
      n.pitch < 0 ||
      n.pitch > 127 ||
      !Number.isInteger(n.start) ||
      n.start < 0 ||
      !Number.isInteger(n.duration) ||
      n.duration < 1 ||
      n.start + n.duration > s.end ||
      typeof n.velocity !== 'number' ||
      !Number.isFinite(n.velocity) ||
      n.velocity <= 0 ||
      n.velocity > 1
    )
      throw new Error('A note has an invalid pitch, time, velocity or identifier.');
    ids.add(n.id);
  }
  return s as Score;
}

export function fromAbc(source: string): Score {
  if (source.length > 100_000) throw new Error('ABC input must be smaller than 100 KB.');
  if (!/^K\s*:/m.test(source))
    throw new Error('Add a key header, for example K:C, before the notes.');
  if ((source.match(/^X\s*:/gm) ?? []).length > 1) throw new Error('Paste one tune at a time.');
  if (
    /\[\s*[QMK]:/.test(source) ||
    (source.match(/^Q\s*:/gm) ?? []).length > 1 ||
    (source.match(/^M\s*:/gm) ?? []).length > 1 ||
    (source.match(/^K\s*:/gm) ?? []).length > 1
  )
    throw new Error(
      'Changes of tempo, meter or key inside a tune are not supported. Split the tune into sections.',
    );
  if (/[\^_](?:\d|\/)/.test(source))
    throw new Error('Microtonal accidentals cannot be represented in this piano roll.');
  const tune = abcjs.parseOnly(source)[0];
  if (!tune) throw new Error('No tune found.');
  // ABC permits rational lengths which abcjs cannot engrave, but can play exactly.
  const warnings = tune.warnings?.filter((w) => !w.includes('Duration not representable:'));
  if (warnings?.length) throw new Error(warnings[0].replace(/<[^>]*>/g, ''));
  // abcjs reports natural beats (dotted quarters in 6/8); our timeline uses quarters.
  const quarterBpm = Math.round(tune.getBpm() * tune.getBeatLength() * 4);
  const audio = tune.setUpAudio({ chordsOff: true, qpm: quarterBpm });
  const notes: Note[] = [];
  for (const track of audio.tracks) {
    for (const item of track) {
      if (item.cmd !== 'note') continue;
      const start = item.start * PPQ * 4,
        duration = item.duration * PPQ * 4;
      if (
        Math.abs(start - Math.round(start)) > 0.01 ||
        Math.abs(duration - Math.round(duration)) > 0.01
      )
        throw new Error(
          'This rhythm needs finer timing than 1/96 of a beat. Simplify the subdivision before importing.',
        );
      notes.push({
        id: crypto.randomUUID(),
        pitch: item.pitch,
        start: Math.round(start),
        duration: Math.max(1, Math.round(duration)),
        velocity: Math.max(1, Math.min(127, item.volume)) / 127,
      });
    }
  }
  const meter = tune.getMeterFraction();
  return validateScore({
    title: tune.metaText.title || 'Untitled melody',
    bpm: Math.round(audio.tempo),
    meter: `${meter.num}/${meter.den}`,
    notes,
    end: Math.max(
      Math.round(audio.totalDuration * PPQ * 4),
      ...notes.map((n) => n.start + n.duration),
      0,
    ),
  });
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}
function length(ticks: number, unit: number): string {
  const divisor = gcd(ticks, unit);
  const n = ticks / divisor,
    d = unit / divisor;
  return d === 1 ? (n === 1 ? '' : String(n)) : `${n === 1 ? '' : n}/${d}`;
}
function abcPitch(pitch: number): string {
  const names = ['=C', '^C', '=D', '^D', '=E', '=F', '^F', '=G', '^G', '=A', '^A', '=B'];
  const octave = Math.floor(pitch / 12) - 6;
  const name = names[pitch % 12];
  return octave >= 0 ? name.toLowerCase() + "'".repeat(octave) : name + ','.repeat(-octave - 1);
}

// Prefer conventional dotted lengths. Rational lengths preserve triplet ticks
// without abcjs's single-note tuplet multiplier leaking into following notes.
const durations = Array.from({ length: 11 }, (_, i) => 1536 / 2 ** i)
  .flatMap((base) => [1, 1.5, 1.75, 1.875].map((dot) => base * dot))
  .filter((d) => Number.isInteger(d) && d >= 1)
  .sort((a, b) => b - a);

/** Partition overlaps into ABC voices; group identical onsets and lengths as chords. */
export function toAbc(input: Score, unit = PPQ / 2): string {
  if (!Number.isInteger(unit) || unit < 1 || unit > PPQ * 4)
    throw new Error('ABC note unit must be between one tick and a whole note.');
  const score = validateScore(input);
  const bar = barTicks(score.meter);
  const groups = new Map<string, Note[]>();
  for (const note of [...score.notes].sort(
    (a, b) => a.start - b.start || b.duration - a.duration || a.pitch - b.pitch,
  )) {
    const key = `${note.start}:${note.duration}`;
    groups.set(key, [...(groups.get(key) ?? []), note]);
  }
  const voices: Note[][][] = [];
  for (const group of groups.values()) {
    let voice = voices.find((v) => {
      const last = v.at(-1)?.[0];
      return !last || last.start + last.duration <= group[0].start;
    });
    if (!voice) {
      voice = [];
      voices.push(voice);
    }
    voice.push(group);
  }
  if (voices.length > 128) throw new Error('This score needs more than 128 overlapping voices.');
  if (!voices.length) voices.push([]);
  const unitDivisor = gcd(unit, PPQ * 4);
  const header = `X:1\nT:${score.title || 'Untitled melody'}\nM:${score.meter}\nL:${unit / unitDivisor}/${(PPQ * 4) / unitDivisor}\nQ:1/4=${score.bpm}\nK:C`;
  const bodies = voices.map((voice, index) => {
    const tokens: string[] = [];
    let cursor = 0;
    const emit = (pitches: number[], duration: number) => {
      let left = duration;
      while (left > 0) {
        const available = Math.min(left, bar - (cursor % bar));
        const chunk =
          available % 3 ? available : (durations.find((d) => d <= available) ?? available);
        const pitch =
          pitches.length > 1
            ? `[${pitches.map(abcPitch).join('')}]`
            : pitches.length
              ? abcPitch(pitches[0])
              : 'z';
        tokens.push(pitch + length(chunk, unit) + (pitches.length && left > chunk ? '-' : ''));
        cursor += chunk;
        left -= chunk;
        if (cursor % bar === 0) tokens.push('|');
      }
    };
    for (const group of voice) {
      if (group[0].start > cursor) emit([], group[0].start - cursor);
      emit(
        group.map((n) => n.pitch),
        group[0].duration,
      );
    }
    if (cursor < score.end) emit([], score.end - cursor);
    return `${voices.length > 1 ? `V:${index + 1}\n` : ''}${tokens.join(' ')} |]`;
  });
  const result = `${header}\n${bodies.join('\n')}\n`;
  if (result.length > 100_000)
    throw new Error(
      'This arrangement produces more than 100 KB of ABC. Shorten it or reduce the overlapping voices.',
    );
  return result;
}

export function toMidi(score: Score): Uint8Array {
  validateScore(score);
  const midi = new Midi();
  midi.header.name = score.title;
  midi.header.setTempo(score.bpm);
  midi.header.timeSignatures.push({
    ticks: 0,
    timeSignature: score.meter.split('/').map(Number),
    measures: 0,
  });
  const track = midi.addTrack();
  track.name = score.title;
  for (const note of score.notes)
    track.addNote({
      midi: note.pitch,
      ticks: (note.start * midi.header.ppq) / PPQ,
      durationTicks: (note.duration * midi.header.ppq) / PPQ,
      velocity: note.velocity,
    });
  // @tonejs/midi ignores endOfTrackTicks when encoding, so retain trailing rests
  // in the standard MIDI end-of-track event rather than adding a fake note.
  const data = parseMidi(midi.toArray());
  const end = (score.end * midi.header.ppq) / PPQ;
  for (const events of data.tracks) {
    const elapsed = events.reduce((time, event) => time + event.deltaTime, 0);
    const last = events.at(-1);
    if (last?.type === 'endOfTrack') last.deltaTime += Math.max(0, end - elapsed);
  }
  return new Uint8Array(writeMidi(data));
}

export function fromMidi(data: ArrayBuffer): Score {
  if (data.byteLength > 5_000_000) throw new Error('MIDI files must be smaller than 5 MB.');
  const midi = new Midi(data);
  if (midi.header.tempos.length > 1 || midi.header.timeSignatures.length > 1)
    throw new Error(
      'MIDI tempo or meter changes are not supported. Export a section with a constant tempo and meter.',
    );
  const snap = (ticks: number) => Math.round(((ticks / midi.header.ppq) * PPQ) / 24) * 24;
  const notes = midi.tracks.flatMap((t) =>
    t.notes.map((n) => ({
      id: crypto.randomUUID(),
      pitch: n.midi,
      start: snap(n.ticks),
      duration: Math.max(24, snap(n.durationTicks)),
      velocity: n.velocity || 0.7,
    })),
  );
  return validateScore({
    title: (midi.name || 'Imported MIDI').slice(0, 160).replace(/[\r\n]/g, ' '),
    bpm: Math.round(midi.header.tempos[0]?.bpm || 120),
    meter: (midi.header.timeSignatures[0]?.timeSignature || [4, 4]).join('/'),
    notes,
    end: Math.max(
      0,
      ...notes.map((n) => n.start + n.duration),
      ...midi.tracks.map((t) => snap(t.endOfTrackTicks ?? 0)),
    ),
  });
}

export const EXAMPLE =
  'X:1\nT:First idea\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\nC2 E2 G3 E | D2 F2 A2 G2 | E2 G2 c3 B | A2 G2 E2 C2 |]\n';
