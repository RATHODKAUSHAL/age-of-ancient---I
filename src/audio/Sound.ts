import type { AnimalKind } from '../sim/defs';
import { type Setting, readSetting, writeSetting } from '../storage';
import { Music, TRACKS, TRACK_SETTING, type TrackName } from './Music';

export type Effect = 'chop' | 'pick' | 'dig' | 'rustle' | 'hammer' | 'throw' | 'clash' | 'fall' | 'click' | 'place' | 'good' | 'bad' | 'info' | 'horn' | 'traders' | 'coins' | 'thunder' | 'drum' | 'clap' | 'splash' | 'fire';

/** Where a sound comes from: -1 left to 1 right, and 0 far to 1 near. */
export interface Place {
  pan: number;
  near: number;
}
const HERE: Place = { pan: 0, near: 1 };
const KEY: Setting = 'sound';
/** Seconds that must pass before the same sound may play again, so a crowd does not turn into noise. */
const GAP: Partial<Record<Effect, number>> = { chop: 0.09, pick: 0.09, dig: 0.12, rustle: 0.15, hammer: 0.09, throw: 0.1, clash: 0.08, drum: 0.1, clap: 0.12, splash: 0.2, fire: 0.18 };

export type Channel = 'effects' | 'music';
const DEFAULT_VOLUME: Record<Channel, number> = { effects: 0.8, music: 0.5 };
export const savedVolume = (channel: Channel) => {
  const text = readSetting(channel);
  const value = Number(text);
  return text !== null && value >= 0 && value <= 1 ? value : DEFAULT_VOLUME[channel];
};

/** All sound is made in code with WebAudio. Browsers only allow it after the player's first click or key. */
export class Sound {
  muted = readSetting(KEY) === 'off';
  readonly volumes: Record<Channel, number> = { effects: savedVolume('effects'), music: savedVolume('music') };
  track: TrackName = (Object.keys(TRACKS) as TrackName[]).find((t) => t === readSetting(TRACK_SETTING)) ?? 'morning';
  private context: AudioContext | null = null;
  private channels!: Record<Channel, GainNode>;
  private music: Music | null = null;
  private river!: GainNode;
  private rain!: GainNode;
  private noise!: AudioBuffer;
  private played = new Map<Effect, number>();
  private nextBird = 4;

  /** Call from an input handler. */
  wake() {
    if (this.muted) return;
    if (this.context) {
      // It is refused when the sound is closed before the browser has let it start.
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return;
    }
    const c = new AudioContext();
    this.context = c;
    const limiter = c.createDynamicsCompressor();
    limiter.connect(c.destination);
    const channel = (name: Channel) => {
      const gain = c.createGain();
      gain.gain.value = this.volumes[name] * 0.65;
      gain.connect(limiter);
      return gain;
    };
    this.channels = { effects: channel('effects'), music: channel('music') };
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // The river: soft rushing water that swells slowly.
    const water = c.createBufferSource();
    water.buffer = this.noise;
    water.loop = true;
    water.playbackRate.value = 0.6;
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 520;
    const swell = c.createOscillator();
    swell.frequency.value = 0.13;
    const depth = c.createGain();
    depth.gain.value = 170;
    swell.connect(depth).connect(low.frequency);
    this.river = c.createGain();
    this.river.gain.value = 0;
    water.connect(low).connect(this.river).connect(this.channels.effects);
    water.start();
    // Rain: the same noise, but bright and even.
    const drops = c.createBufferSource();
    drops.buffer = this.noise;
    drops.loop = true;
    const high = c.createBiquadFilter();
    high.type = 'bandpass';
    high.frequency.value = 2600;
    high.Q.value = 0.4;
    this.rain = c.createGain();
    this.rain.gain.value = 0;
    drops.connect(high).connect(this.rain).connect(this.channels.effects);
    drops.start();
    swell.start();
    this.music = new Music(c, this.channels.music, this.noise);
    this.music.play(this.track);
  }

  setVolume(channel: Channel, value: number) {
    this.volumes[channel] = value;
    writeSetting(channel, String(value));
    if (this.context) this.channels[channel].gain.setTargetAtTime(value * 0.65, this.context.currentTime, 0.05);
  }

  setTrack(track: TrackName) {
    this.track = track;
    writeSetting(TRACK_SETTING, track);
    this.music?.play(track);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    writeSetting(KEY, muted ? 'off' : 'on');
    if (muted) void this.context?.suspend();
    else this.wake();
  }

  dispose() {
    void this.context?.close();
    this.context = null;
  }

  /** How much river is in view, how hard it rains and how dark it is, all from 0 to 1. */
  ambience(dt: number, water: number, rain = 0, night = 0) {
    if (!this.ready) return;
    if (this.volumes.music > 0) this.music!.update();
    this.river.gain.setTargetAtTime(water * 0.2, this.context!.currentTime, 0.6);
    this.rain.gain.setTargetAtTime(rain * 0.16, this.context!.currentTime, 0.8);
    this.nextBird -= dt;
    if (this.nextBird > 0) return;
    if (rain > 0.3) {
      this.nextBird = 3;
      return;
    }
    if (night > 0.6) {
      // Crickets.
      this.nextBird = 1.2 + Math.random() * 2.5;
      const place = { pan: Math.random() * 1.6 - 0.8, near: 0.15 + Math.random() * 0.2 };
      const pitch = 4100 + Math.random() * 500;
      for (let i = 0; i < 5; i++) this.tone('sine', pitch, pitch, 0.045, 0.05, place, i * 0.07);
      return;
    }
    this.nextBird = 3 + Math.random() * 9;
    const place = { pan: Math.random() * 1.6 - 0.8, near: 0.25 + Math.random() * 0.3 };
    const pitch = 2100 + Math.random() * 1500;
    const notes = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < notes; i++) this.tone('sine', pitch * (1 + Math.random() * 0.15), pitch * 1.25, 0.09, 0.09, place, i * 0.13);
  }

  play(effect: Effect, place: Place = HERE) {
    if (!this.ready || place.near <= 0.02) return;
    const now = this.context!.currentTime;
    if (now - (this.played.get(effect) ?? -1) < (GAP[effect] ?? 0)) return;
    this.played.set(effect, now);
    const wobble = 0.9 + Math.random() * 0.2;
    switch (effect) {
      case 'chop':
        this.tone('triangle', 210 * wobble, 90, 0.11, 0.5, place);
        this.burst('bandpass', 1500 * wobble, 0.06, 0.55, place);
        break;
      case 'pick':
        this.tone('square', 1900 * wobble, 1700, 0.05, 0.07, place);
        this.tone('sine', 3100 * wobble, 3000, 0.16, 0.08, place);
        this.burst('highpass', 2400, 0.05, 0.3, place);
        break;
      case 'dig':
        this.burst('lowpass', 850 * wobble, 0.16, 0.5, place);
        break;
      case 'rustle':
        this.burst('bandpass', 3800 * wobble, 0.13, 0.22, place);
        break;
      case 'hammer':
        this.tone('triangle', 340 * wobble, 170, 0.07, 0.5, place);
        this.burst('bandpass', 2300, 0.03, 0.4, place);
        break;
      case 'throw':
        this.burst('bandpass', 1100 * wobble, 0.18, 0.4, place, 0, 2600);
        break;
      case 'clash':
        this.tone('square', 1250 * wobble, 1100, 0.09, 0.08, place);
        this.burst('highpass', 1800, 0.07, 0.35, place);
        break;
      case 'fall':
        // A creak while it leans, then the crash.
        for (let i = 0; i < 6; i++) this.tone('sawtooth', 130 + i * 22, 105 + i * 18, 0.09, 0.1, place, i * 0.14);
        this.burst('lowpass', 900, 0.6, 1, place, 0.95);
        this.burst('bandpass', 3000, 0.5, 0.35, place, 0.9);
        this.tone('sine', 85, 38, 0.4, 0.9, place, 0.98);
        break;
      case 'click':
        this.tone('sine', 620, 480, 0.05, 0.16, place);
        break;
      case 'place':
        this.tone('sine', 170, 70, 0.16, 0.6, place);
        this.burst('lowpass', 700, 0.12, 0.4, place);
        break;
      case 'good':
        [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.32, 0.17, place, i * 0.11));
        break;
      case 'bad':
        [0, 0.24].forEach((at) => this.tone('sine', 150, 62, 0.3, 0.75, place, at));
        break;
      case 'info':
        this.tone('triangle', 587, 587, 0.35, 0.15, place);
        break;
      case 'horn':
        for (const [f, at, length] of [[147, 0, 0.6], [220, 0.6, 1.3]]) {
          this.tone('sawtooth', f * 0.97, f, length, 0.2, place, at);
          this.tone('square', f * 0.98, f * 1.005, length, 0.09, place, at);
        }
        break;
      case 'coins':
        [2600, 3150, 2900].forEach((f, i) => this.tone('sine', f, f * 0.99, 0.16, 0.1, place, i * 0.06));
        break;
      case 'thunder':
        this.burst('lowpass', 420, 0.5, 0.9, place, 0.5);
        this.burst('lowpass', 190, 2.6, 1.6, place, 0.7, 60);
        break;
      case 'drum':
        this.tone('sine', 175 * wobble, 78, 0.22, 0.75, place);
        this.burst('lowpass', 700, 0.05, 0.3, place);
        break;
      case 'clap':
        this.burst('bandpass', 1500 * wobble, 0.05, 0.3, place);
        break;
      case 'splash':
        this.burst('bandpass', 1300 * wobble, 0.35, 0.4, place, 0, 500);
        break;
      case 'fire':
        // Crackling wood over a deep rush of flames.
        this.burst('lowpass', 420, 0.45, 0.3, place);
        for (let i = 0; i < 3; i++) this.burst('highpass', 2200 + Math.random() * 2000, 0.02, 0.4, place, Math.random() * 0.4);
        break;
      case 'traders':
        for (let i = 0; i < 7; i++) this.tone('sine', 1500 + (i % 3) * 420, 1480 + (i % 3) * 420, 0.3, 0.11, place, i * 0.12);
        break;
    }
  }

  voice(kind: AnimalKind, place: Place = HERE) {
    if (!this.ready || place.near <= 0.02) return;
    if (kind === 'goat') for (let i = 0; i < 6; i++) this.tone('sawtooth', 430, 390, 0.07, 0.11, place, i * 0.075);
    else if (kind === 'pig') for (let i = 0; i < 3; i++) this.tone('sawtooth', 120, 75, 0.1, 0.25, place, i * 0.17);
    else if (kind === 'elephant') {
      this.tone('sawtooth', 340, 760, 0.35, 0.16, place);
      this.tone('sawtooth', 760, 420, 0.6, 0.16, place, 0.33);
    } else if (kind === 'fish' || kind === 'bigFish') {
      this.burst('bandpass', 900, 0.16, 0.35, place);
      this.burst('lowpass', 500, 0.3, 0.3, place);
    } else if (kind === 'crocodile') {
      this.tone('sawtooth', 62, 40, 1.1, 0.4, place);
      this.burst('lowpass', 260, 1, 0.8, place);
    } else {
      this.tone('sawtooth', kind === 'lion' ? 125 : 155, 52, 0.95, 0.35, place);
      this.burst('lowpass', 420, 0.9, 0.7, place);
    }
  }

  private get ready() {
    return !this.muted && this.context?.state === 'running';
  }

  /** A gain that starts at `loudness`, fades to silence, and is placed left or right. */
  private envelope(loudness: number, length: number, { pan, near }: Place, at: number): GainNode {
    const c = this.context!;
    const gain = c.createGain();
    const start = c.currentTime + at;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, loudness * near), start + Math.min(0.012, length / 4));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    const panner = c.createStereoPanner();
    panner.pan.value = pan;
    gain.connect(panner).connect(this.channels.effects);
    return gain;
  }

  private tone(type: OscillatorType, from: number, to: number, length: number, loudness: number, place: Place, delay = 0) {
    const c = this.context!;
    const start = c.currentTime + delay;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    osc.frequency.exponentialRampToValueAtTime(to, start + length);
    osc.connect(this.envelope(loudness, length, place, delay));
    osc.start(start);
    osc.stop(start + length + 0.02);
  }

  private burst(type: BiquadFilterType, frequency: number, length: number, loudness: number, place: Place, delay = 0, sweepTo = frequency) {
    const c = this.context!;
    const start = c.currentTime + delay;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, start);
    filter.frequency.linearRampToValueAtTime(sweepTo, start + length);
    source.connect(filter).connect(this.envelope(loudness, length, place, delay));
    source.start(start, Math.random());
    source.stop(start + length + 0.02);
  }
}
