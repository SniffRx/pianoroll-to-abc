import { PPQ, type Score, type Note } from './music';

export class Player {
  private context?: AudioContext;
  private voices = new Set<OscillatorNode>();
  private timer?: ReturnType<typeof setInterval>;
  private frame?: number;
  private generation = 0;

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

  async play(score: Score, loop: () => boolean, onTick: (tick: number | null) => void) {
    this.stop();
    const generation = this.generation;
    this.context ??= new AudioContext();
    await this.context.resume();
    if (generation !== this.generation) return;
    const context = this.context;
    const secondsPerTick = 60 / score.bpm / PPQ;
    const duration = Math.max(score.end, PPQ) * secondsPerTick;
    const notes = [...score.notes].sort((a, b) => a.start - b.start);
    let origin = context.currentTime + 0.05;
    let index = 0;
    const schedule = () => {
      while (
        index < notes.length &&
        origin + notes[index].start * secondsPerTick < context.currentTime + 0.15
      ) {
        const n = notes[index++];
        this.sound(
          context,
          n,
          Math.max(context.currentTime, origin + n.start * secondsPerTick),
          n.duration * secondsPerTick,
        );
      }
    };
    const draw = () => {
      const elapsed = context.currentTime - origin;
      if (elapsed >= duration) {
        if (loop()) {
          origin += duration;
          index = 0;
          schedule();
        } else {
          this.stop();
          onTick(null);
          return;
        }
      }
      onTick(Math.max(0, (context.currentTime - origin) / secondsPerTick));
      this.frame = requestAnimationFrame(draw);
    };
    schedule();
    this.timer = setInterval(schedule, 30);
    this.frame = requestAnimationFrame(draw);
  }

  stop() {
    this.generation++;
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
