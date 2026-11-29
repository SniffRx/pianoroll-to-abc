import { PPQ, type Score, type Note } from './music';

export class Player {
  private context?: AudioContext;
  private voices = new Set<OscillatorNode>();
  private timer?: ReturnType<typeof setInterval>;
  private frame?: number;
  private generation = 0;
  private origin = 0;
  private secondsPerTick = 1;
  private end = 0;
  private running = false;
  private minTick = 0;

  private sound(context: AudioContext, note: Note, at: number, seconds: number) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 440 * 2 ** ((note.pitch - 69) / 12);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(note.velocity * 0.07, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, at + Math.max(0.03, seconds));
    osc.connect(gain).connect(context.destination);
    this.voices.add(osc);
    osc.onended = () => {
      this.voices.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + Math.max(0.04, seconds) + 0.02);
  }

  async preview(pitch: number) {
    this.context ??= new AudioContext();
    await this.context.resume();
    this.sound(
      this.context,
      { id: '', pitch, start: 0, duration: 24, velocity: 0.75 },
      this.context.currentTime,
      0.22,
    );
  }

  async play(
    score: Score,
    loop: () => boolean,
    onTick: (tick: number | null) => void,
    startTick = 0,
  ) {
    this.stop();
    const generation = this.generation;
    this.end = Math.max(score.end, PPQ);
    this.minTick = Math.max(0, Math.min(startTick, this.end));
    this.context ??= new AudioContext();
    await this.context.resume();
    if (generation !== this.generation) return;
    const context = this.context;
    this.secondsPerTick = 60 / score.bpm / PPQ;
    const start = this.minTick;
    const duration = this.end * this.secondsPerTick;
    const notes = [...score.notes].sort((a, b) => a.start - b.start);
    this.origin = context.currentTime + 0.05 - start * this.secondsPerTick;
    this.running = true;
    let index = 0;
    let scheduledFrom = start;
    const schedule = () => {
      while (
        index < notes.length &&
        this.origin + notes[index].start * this.secondsPerTick < context.currentTime + 0.15
      ) {
        const note = notes[index++];
        if (note.start + note.duration <= scheduledFrom) continue;
        const at = Math.max(
          context.currentTime,
          this.origin + Math.max(scheduledFrom, note.start) * this.secondsPerTick,
        );
        const remaining = this.origin + (note.start + note.duration) * this.secondsPerTick - at;
        if (remaining > 0) this.sound(context, note, at, remaining);
      }
    };
    const draw = () => {
      if (context.currentTime - this.origin >= duration) {
        if (loop()) {
          this.origin += duration;
          index = 0;
          scheduledFrom = 0;
          this.minTick = 0;
          schedule();
        } else {
          this.stop();
          onTick(null);
          return;
        }
      }
      onTick(this.position());
      this.frame = requestAnimationFrame(draw);
    };
    schedule();
    this.timer = setInterval(schedule, 30);
    this.frame = requestAnimationFrame(draw);
  }

  position() {
    return this.running && this.context
      ? Math.max(
          this.minTick,
          Math.min(this.end, (this.context.currentTime - this.origin) / this.secondsPerTick),
        )
      : this.minTick;
  }

  pause() {
    const tick = this.position();
    this.stop();
    return tick;
  }

  stop() {
    this.generation++;
    this.running = false;
    this.minTick = 0;
    clearInterval(this.timer);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    for (const voice of this.voices) {
      try {
        voice.stop();
      } catch {
        /* Already ended. */
      }
    }
    this.voices.clear();
  }
}
