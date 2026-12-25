import type { Setting } from '../storage';

/**
 * New tunes for the four sounds the finds hint at: clay flute, harp, drum and rattle.
 * No Harappan melody has survived, so everything here is invented, and made up as it plays.
 */
export const TRACKS = {
  morning: { name: 'River morning', beat: 0.62, scale: [0, 2, 4, 7, 9], root: 293.7, flute: 0.5, harp: 0.55, drum: [], rattle: [] },
  market: { name: 'Market day', beat: 0.3, scale: [0, 2, 5, 7, 10], root: 329.6, flute: 0.42, harp: 0.6, drum: [0, 3, 4, 6], rattle: [2, 5, 7] },
  evening: { name: 'Evening lamps', beat: 0.78, scale: [0, 1, 5, 7, 8], root: 220, flute: 0.6, harp: 0.35, drum: [0], rattle: [] },
} satisfies Record<string, { name: string; beat: number; scale: number[]; root: number; flute: number; harp: number; drum: number[]; rattle: number[] }>;
export type TrackName = keyof typeof TRACKS;
export const TRACK_SETTING: Setting = 'track';

/** How far ahead notes are planned, in seconds, so a slow frame does not break the rhythm. */
const AHEAD = 0.6;

export class Music {
  track: TrackName = 'morning';
  private next = 0;
  private count = 0;
  private flute = 2;
  private harp = 0;
  /** Beats until the flute breathes. */
  private phrase = 8;

  constructor(
    private context: AudioContext,
    private out: AudioNode,
    private noise: AudioBuffer,
  ) {}

  play(track: TrackName) {
    this.track = track;
    this.count = 0;
  }

  update() {
    const now = this.context.currentTime;
    if (this.next < now) this.next = now + 0.1;
    while (this.next < now + AHEAD) {
      this.beat(this.next);
      this.next += TRACKS[this.track].beat;
      this.count++;
    }
  }

  private note(step: number): number {
    const { scale, root } = TRACKS[this.track];
    const octave = Math.floor(step / scale.length);
    return root * 2 ** (octave + scale[step - octave * scale.length] / 12);
  }

  private beat(at: number) {
    const t = TRACKS[this.track];
    const place = this.count % 8;
    if ((t.drum as number[]).includes(place)) this.drum(at, place === 0 ? 1 : 0.6);
    if ((t.rattle as number[]).includes(place)) this.rattle(at);
    if (place % 4 === 0 || Math.random() < t.harp * 0.6) {
      this.harp = place === 0 ? 0 : Math.max(-3, Math.min(5, this.harp + Math.floor(Math.random() * 5) - 2));
      this.pluck(at, this.note(this.harp) / 2, 0.16);
      if (place === 0) this.pluck(at + 0.03, this.note(this.harp + 2) / 2, 0.1);
    }
    // The flute sings in phrases, with rests in between.
    this.phrase--;
    if (this.phrase < -5) this.phrase = 6 + Math.floor(Math.random() * 7);
    if (this.phrase > 0 && Math.random() < t.flute) {
      this.flute = Math.max(0, Math.min(8, this.flute + Math.floor(Math.random() * 5) - 2));
      this.blow(at, this.note(this.flute), t.beat * (1 + Math.floor(Math.random() * 3)));
    } else if (this.phrase === 0) this.blow(at, this.note(this.flute >= 5 ? 5 : 0), t.beat * 4);
  }

  private envelope(at: number, attack: number, length: number, loudness: number): GainNode {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(loudness, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(this.out);
    return gain;
  }

  private tone(type: OscillatorType, frequency: number, at: number, length: number, to: AudioNode): OscillatorNode {
    const osc = this.context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    osc.connect(to);
    osc.start(at);
    osc.stop(at + length + 0.05);
    return osc;
  }

  private blow(at: number, frequency: number, length: number) {
    const gain = this.envelope(at, 0.09, length + 0.25, 0.13);
    const osc = this.tone('triangle', frequency, at, length + 0.25, gain);
    const wobble = this.context.createGain();
    wobble.gain.setValueAtTime(0, at);
    wobble.gain.linearRampToValueAtTime(frequency * 0.007, at + length * 0.7);
    wobble.connect(osc.frequency);
    this.tone('sine', 5.2, at, length + 0.25, wobble);
    this.hiss(at, length * 0.8, 'bandpass', frequency * 2, 0.02, 0.05);
  }

  private pluck(at: number, frequency: number, loudness: number) {
    this.tone('triangle', frequency, at, 1.5, this.envelope(at, 0.004, 1.5, loudness));
    this.tone('sine', frequency * 2.01, at, 0.5, this.envelope(at, 0.004, 0.5, loudness * 0.4));
  }

  private drum(at: number, force: number) {
    const osc = this.tone('sine', 120, at, 0.35, this.envelope(at, 0.004, 0.35, 0.34 * force));
    osc.frequency.exponentialRampToValueAtTime(58, at + 0.16);
    this.hiss(at, 0.04, 'lowpass', 900, 0.1 * force, 0.002);
  }

  private rattle(at: number) {
    this.hiss(at, 0.07, 'highpass', 5200, 0.05, 0.01);
  }

  private hiss(at: number, length: number, type: BiquadFilterType, frequency: number, loudness: number, attack: number) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    source.connect(filter).connect(this.envelope(at, attack, length + attack, loudness));
    source.start(at, Math.random());
    source.stop(at + length + attack + 0.05);
  }
}
