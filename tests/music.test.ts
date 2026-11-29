import { describe, expect, it } from 'vitest';
import {
  EXAMPLE,
  MAX_TICKS,
  PPQ,
  barTicks,
  fromAbc,
  fromMidi,
  toAbc,
  toMidi,
  validateScore,
  type Note,
  type Score,
} from '../src/music';

const abc = (body: string, headers = '') =>
  `X:1\nT:Test\nM:4/4\nL:1/8\nQ:1/4=120\nK:C\n${headers}${body}`;
const note = (pitch: number, start: number, duration: number): Note => ({
  id: crypto.randomUUID(),
  pitch,
  start,
  duration,
  velocity: 0.8,
});
const score = (
  notes: Note[],
  end = Math.max(0, ...notes.map((n) => n.start + n.duration)),
): Score => ({ title: 'Round trip', bpm: 120, meter: '4/4', notes, end });
const events = (s: Score) =>
  s.notes
    .map(({ pitch, start, duration }) => ({ pitch, start, duration }))
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.duration - b.duration);

describe('ABC import', () => {
  it('reads the example without changing octave or tempo', () => {
    const s = fromAbc(EXAMPLE);
    expect(s.notes[0]).toMatchObject({ pitch: 60, start: 0, duration: PPQ });
    expect(s.bpm).toBe(120);
    expect(s.end).toBe(PPQ * 16);
  });
  it('resolves key signatures and bar-local accidentals', () => {
    const s = fromAbc(abc('F =F F | F2 |').replace('K:C', 'K:G'));
    expect(s.notes.map((n) => n.pitch)).toEqual([66, 65, 65, 66]);
  });
  it('keeps chord durations, rests and tied notes', () => {
    const s = fromAbc(abc('[CEG]2 z2 C4-|C4 z4|'));
    expect(s.notes).toHaveLength(4);
    expect(s.notes[3]).toMatchObject({ pitch: 60, start: 192, duration: 384 });
    expect(s.end).toBe(768);
  });
  it('unfolds repeats and preserves triplets', () => {
    const s = fromAbc(abc('|: (3CDE F2 :|'));
    expect(s.notes).toHaveLength(8);
    expect(s.notes.slice(0, 3).map((n) => n.duration)).toEqual([32, 32, 32]);
    expect(events(fromAbc(toAbc(s)))).toEqual(events(s));
  });
  it('does not invent notes from chord annotations', () => {
    expect(fromAbc(abc('"Am"A2 "G"G2|')).notes).toHaveLength(2);
  });
  it('preserves the duration of a rest-only tune', () => {
    const s = fromAbc(abc('z8 | z8 |]'));
    expect(s.notes).toHaveLength(0);
    expect(fromAbc(toAbc(s)).end).toBe(768);
  });
  it('normalizes dotted and eighth-note tempo marks to quarter-note BPM', () => {
    expect(fromAbc(abc('C2 D2 E2|').replace('M:4/4', 'M:6/8')).bpm).toBe(120);
    expect(fromAbc(abc('C2|').replace('Q:1/4=120', 'Q:1/8=120')).bpm).toBe(60);
    expect(fromAbc(abc('C2|').replace('Q:1/4=120', 'Q:3/8=90')).bpm).toBe(135);
  });
  it.each([
    'C D E',
    abc('C2 $garbage'),
    abc('C2 [Q:80] D2'),
    abc('^/C2'),
    `${abc('C2')}\nX:2\nK:C\nD2`,
  ])('rejects invalid or unsupported notation: %s', (source) => {
    expect(() => fromAbc(source)).toThrow();
  });
});

describe('ABC export', () => {
  it('round trips every MIDI pitch including octave boundaries', () => {
    const s = score(Array.from({ length: 128 }, (_, pitch) => note(pitch, pitch * 24, 24)));
    expect(events(fromAbc(toAbc(s)))).toEqual(events(s));
  });
  it('round trips overlapping notes, chords, repeated accidentals and ties across bars', () => {
    const s = score(
      [
        note(60, 0, 768),
        note(64, 24, 72),
        note(67, 24, 72),
        note(61, 96, 48),
        note(60, 144, 48),
        note(61, 192, 48),
      ],
      960,
    );
    const output = toAbc(s);
    expect(output).toContain('V:2');
    expect(output).toContain('[');
    expect(output).toContain('-');
    expect(events(fromAbc(output))).toEqual(events(s));
    expect(fromAbc(output).end).toBe(s.end);
  });
  it.each(['2/4', '3/4', '6/8', '5/4', '7/8'])('preserves %s meter', (meter) => {
    const s = { ...score([note(60, 12, 600)], 768), meter };
    const restored = fromAbc(toAbc(s));
    expect(restored.meter).toBe(meter);
    expect(restored.bpm).toBe(s.bpm);
    expect(events(restored)).toEqual(events(s));
  });
  it('round trips deterministic overlapping patterns', () => {
    let seed = 42;
    const random = (max: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed % max;
    };
    for (let pattern = 0; pattern < 20; pattern++) {
      const notes = Array.from({ length: 30 }, () =>
        note(48 + random(36), random(64) * 12, (random(16) + 1) * 12),
      );
      const s = score(notes);
      expect(events(fromAbc(toAbc(s)))).toEqual(events(s));
    }
  });
  it('exports an empty melody', () => {
    expect(fromAbc(toAbc(score([]))).notes).toEqual([]);
  });
});

describe('MIDI interchange', () => {
  it('keeps pitches, tempo, meter and grid-aligned note times', () => {
    const s = { ...score([note(60, 0, 96), note(67, 48, 192)]), meter: '3/4', bpm: 137 };
    const restored = fromMidi(new Uint8Array(toMidi(s)).buffer);
    expect(events(restored)).toEqual(events(s));
    expect(restored.bpm).toBe(137);
    expect(restored.meter).toBe('3/4');
  });
  it('rejects malformed MIDI', () => {
    expect(() => fromMidi(new ArrayBuffer(4))).toThrow();
  });
  it('preserves trailing silence in MIDI', () => {
    const s = score([note(60, 0, 96)], 768);
    expect(fromMidi(new Uint8Array(toMidi(s)).buffer).end).toBe(768);
  });
});

describe('trust boundaries', () => {
  it.each([
    null,
    {},
    { ...score([]), bpm: NaN },
    { ...score([]), title: 'Bad\nK:G' },
    { ...score([]), meter: '0/4' },
    { ...score([]), end: MAX_TICKS + 1 },
    score([note(128, 0, 24)]),
    score([note(60, 0, -1)]),
  ])('rejects invalid score data', (value) => {
    expect(() => validateScore(value)).toThrow();
  });
  it('rejects duplicate IDs', () => {
    const n = note(60, 0, 24);
    expect(() => validateScore(score([n, n]))).toThrow();
  });
  it('computes compound meter using quarter-note ticks', () => {
    expect(barTicks('6/8')).toBe(288);
  });
});

describe('ABC default note length', () => {
  it.each([
    [96, '1/4'],
    [48, '1/8'],
    [24, '1/16'],
    [12, '1/32'],
    [32, '1/12'],
  ])('exports unit %s without changing the melody', (unit, fraction) => {
    const original = score([note(60, 0, 96), note(64, 32, 64), note(67, 384, 192)], 768);
    const text = toAbc(original, Number(unit));
    expect(text).toContain('L:' + fraction + '\n');
    const restored = fromAbc(text);
    expect(events(restored)).toEqual(events(original));
    expect(restored.end).toBe(original.end);
  });
});

it.each([0, -1, NaN, 385])('rejects invalid ABC note unit %s', (unit) => {
  expect(() => toAbc(score([]), unit)).toThrow();
});
