import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Player } from '../src/audio';
import { type Score } from '../src/music';
import { groupDelta, segmentIntersectsRect } from '../src/interactions';

const score: Score = {
  title: 'Transport',
  bpm: 120,
  meter: '4/4',
  end: 384,
  notes: [
    { id: 'held', pitch: 60, start: 0, duration: 192, velocity: 0.8 },
    { id: 'later', pitch: 67, start: 288, duration: 96, velocity: 0.8 },
  ],
};

describe('group edits and swept erasing', () => {
  it('clamps a whole group without changing intervals or spacing', () => {
    const delta = groupDelta(
      [{ ...score.notes[0], pitch: 0, start: 12 }, score.notes[1]],
      -96,
      -12,
    );
    expect(delta.start).toBe(-12);
    expect(delta.pitch).toBeCloseTo(0);
  });
  it('finds a crossed note even when neither pointer event lands on it', () => {
    const rect = { x: 20, y: 10, width: 30, height: 20 };
    expect(segmentIntersectsRect({ x: 0, y: 0 }, { x: 80, y: 40 }, rect)).toBe(true);
    expect(segmentIntersectsRect({ x: 80, y: 40 }, { x: 0, y: 0 }, rect)).toBe(true);
    expect(segmentIntersectsRect({ x: 0, y: 31 }, { x: 80, y: 31 }, rect)).toBe(false);
    expect(segmentIntersectsRect({ x: 30, y: 20 }, { x: 30, y: 20 }, rect)).toBe(true);
  });
});

describe('transport', () => {
  let clock: { currentTime: number };
  let starts: ReturnType<typeof vi.fn>[];
  let stops: ReturnType<typeof vi.fn>[];
  let frames: FrameRequestCallback[];
  beforeEach(() => {
    vi.useFakeTimers();
    starts = [];
    stops = [];
    frames = [];
    clock = { currentTime: 10 };
    class FakeContext {
      get currentTime() {
        return clock.currentTime;
      }
      destination = {};
      resume = async () => {};
      createOscillator() {
        const start = vi.fn(),
          stop = vi.fn();
        starts.push(start);
        stops.push(stop);
        return {
          frequency: { value: 0 },
          connect: (gain: unknown) => gain,
          disconnect: vi.fn(),
          start,
          stop,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        };
      }
    }
    vi.stubGlobal('AudioContext', FakeContext);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('pauses at the audio clock position and resumes a held note from that beat', async () => {
    const player = new Player();
    await player.play(score, () => false, vi.fn(), 96);
    expect(player.position()).toBe(96);
    expect(starts).toHaveLength(1);
    expect(starts[0]).toHaveBeenCalledWith(10.05);
    clock.currentTime = 10.3;
    const position = player.pause();
    expect(position).toBeCloseTo(144);
    expect(stops[0]).toHaveBeenCalledTimes(2);
    await player.play(score, () => false, vi.fn(), position);
    expect(starts).toHaveLength(2);
    expect(starts[1].mock.calls[0][0]).toBeCloseTo(10.35);
    expect(stops[1].mock.calls[0][0] - starts[1].mock.calls[0][0]).toBeCloseTo(0.27);
    player.stop();
  });
  it('ends playback and reports completion exactly once', async () => {
    const player = new Player(),
      tick = vi.fn();
    await player.play(score, () => false, tick);
    clock.currentTime = 13;
    frames[0](0);
    expect(tick).toHaveBeenCalledExactlyOnceWith(null);
    expect(player.position()).toBe(0);
  });
  it('loops from the beginning after starting partway through a tune', async () => {
    const player = new Player(),
      tick = vi.fn();
    await player.play(score, () => true, tick, 288);
    clock.currentTime = 10.6;
    frames[0](0);
    expect(tick).toHaveBeenLastCalledWith(expect.closeTo(9.6));
    expect(starts).toHaveLength(2);
    player.stop();
  });
});
