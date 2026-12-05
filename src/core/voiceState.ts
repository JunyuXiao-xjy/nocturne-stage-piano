import { type EventBus, type NoteEvent } from './events';
import { MAX_MIDI, MIN_MIDI } from './keyboardMap';
export interface VoiceSink {
  attack(event: NoteEvent): void;
  release(midi: number): void;
  panic(): void;
}
/** Maintains pedal state independently of graphics and of the concrete sampler. */
export class VoiceState {
  readonly held = new Set<number>();
  readonly deferred = new Set<number>();
  sustain = false;
  private readonly off: (() => void)[];
  constructor(bus: EventBus, private sink: VoiceSink) {
    this.off = [
      bus.on('noteOn', event => this.noteOn(event)),
      bus.on('noteOff', event => this.noteOff(event.midi)),
      bus.on('sustain', down => this.setSustain(down)),
      bus.on('panic', () => this.panic()),
      bus.on('noteCut', event => this.forceRelease(event.midi)),
    ];
  }
  noteOn(event: NoteEvent): void {
    if (!Number.isInteger(event.midi) || event.midi < MIN_MIDI || event.midi > MAX_MIDI || this.held.has(event.midi)) return;
    if (this.deferred.delete(event.midi)) this.sink.release(event.midi);
    this.held.add(event.midi);
    this.sink.attack(event);
  }
  noteOff(midi: number): void {
    if (!Number.isInteger(midi) || midi < MIN_MIDI || midi > MAX_MIDI || !this.held.delete(midi)) return;
    if (this.sustain) this.deferred.add(midi);
    else this.sink.release(midi);
  }
  setSustain(down: boolean): void {
    this.sustain = down;
    if (!down) {
      for (const midi of this.deferred) this.sink.release(midi);
      this.deferred.clear();
    }
  }
  forceRelease(midi: number): void {
    if (!this.held.delete(midi) && !this.deferred.delete(midi)) return;
    this.sink.release(midi);
  }

  panic(): void {
    this.held.clear();
    this.deferred.clear();
    this.sustain = false;
    this.sink.panic();
  }
  dispose(): void { this.off.forEach(off => off()); this.panic(); }
}
