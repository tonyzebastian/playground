// The instruments that are built in code rather than sampled: the Club kit's
// drum machine and synths, and the Lo-fi Rhodes. Each returns
//   { output, trigger(note, time, duration, velocity, params), setEnvelope(attack, release), releaseAll(), dispose() }
// `note.midi` holds pitches for melodic lanes; drum lanes read `note.r` (which
// sound) and the lane's tune / octave.

const shift = (p, note) => 2 ** ((p.tune + (note?.bend ?? 0) + p.octave * 12) / 12); // bend: a graze moves a drum's pitch

export function buildSynth(Tone, kind) {
  const freqs = (note) => (note.midi ?? [60]).map((m) => Tone.Frequency(m, "midi").toFrequency());
  const output = new Tone.Gain(1);
  const nodes = [output];
  const add = (node) => { nodes.push(node); return node; };
  const base = { output, dispose: () => nodes.forEach((n) => n.dispose()) };

  switch (kind) {
    case "kick": {
      // A 909-style kick: a pitch-swept sine body plus a short noise click.
      const body = add(new Tone.MembraneSynth({ pitchDecay: 0.045, octaves: 6, oscillator: { type: "sine" }, envelope: { attack: 0.001, decay: 0.42, sustain: 0, release: 0.1 } })).connect(output);
      const clickFilter = add(new Tone.Filter(3800, "bandpass")).connect(output);
      const click = add(new Tone.NoiseSynth({ volume: -14, envelope: { attack: 0.001, decay: 0.012, sustain: 0 } })).connect(clickFilter);
      return {
        ...base,
        trigger(note, time, duration, velocity, p) {
          body.triggerAttackRelease(46 * shift(p, note), duration, time, velocity);
          click.triggerAttackRelease(0.01, time, velocity);
        },
        setEnvelope(attack, release) { body.envelope.decay = 0.15 + release * 0.6; },
      };
    }
    case "clap": {
      // Three quick noise bursts and a tail, through a band-pass: the classic hand clap.
      const filter = add(new Tone.Filter({ frequency: 1300, type: "bandpass", Q: 1.2 })).connect(output);
      const noise = add(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.18, sustain: 0 } })).connect(filter);
      const burst = add(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.012, sustain: 0 } })).connect(filter);
      return {
        ...base,
        trigger(note, time, duration, velocity, p) {
          filter.frequency.setValueAtTime(1300 * shift(p, note), time);
          for (let i = 0; i < 3; i++) burst.triggerAttackRelease(0.01, time + i * 0.011, velocity * (0.7 + i * 0.1));
          noise.triggerAttackRelease(0.02, time + 0.033, velocity);
        },
        setEnvelope(attack, release) { noise.envelope.decay = 0.06 + release * 0.3; },
      };
    }
    case "hats": {
      // Metallic hats: a = closed, b = open.
      const hp = add(new Tone.Filter(7000, "highpass")).connect(output);
      const closed = add(new Tone.MetalSynth({ harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1.5, envelope: { attack: 0.001, decay: 0.05, release: 0.01 }, volume: -8 })).connect(hp);
      const open = add(new Tone.MetalSynth({ harmonicity: 5.1, modulationIndex: 32, resonance: 5000, octaves: 1.5, envelope: { attack: 0.001, decay: 0.32, release: 0.1 }, volume: -10 })).connect(hp);
      return {
        ...base,
        trigger(note, time, duration, velocity, p) {
          const voice = note.r === 1 ? open : closed;
          voice.triggerAttackRelease(220 * shift(p, note), duration, time, velocity);
        },
        setEnvelope(attack, release) {
          closed.envelope.decay = 0.02 + release * 0.08;
          open.envelope.decay = 0.12 + release * 0.4;
        },
      };
    }
    case "acid": {
      // A 303-style line: one resonant saw, the filter swept harder on accents.
      const synth = add(new Tone.MonoSynth({
        oscillator: { type: "sawtooth" },
        filter: { Q: 6, type: "lowpass", rolloff: -24 },
        envelope: { attack: 0.004, decay: 0.2, sustain: 0.35, release: 0.08 },
        filterEnvelope: { attack: 0.003, decay: 0.18, sustain: 0.08, release: 0.15, baseFrequency: 140, octaves: 3.6 },
      })).connect(output);
      return {
        ...base,
        trigger(note, time, duration, velocity) {
          synth.filterEnvelope.octaves = 2.4 + velocity * 2.2;
          synth.triggerAttackRelease(freqs(note)[0], duration, time, velocity);
        },
        setEnvelope(attack, release) { synth.envelope.attack = attack; synth.envelope.release = release; },
        releaseAll() { synth.triggerRelease(); },
      };
    }
    case "supersaw": {
      const synth = add(new Tone.PolySynth(Tone.Synth, {
        maxPolyphony: 24,
        oscillator: { type: "fatsawtooth", count: 5, spread: 32 },
        envelope: { attack: 0.004, decay: 0.25, sustain: 0.25, release: 0.4 },
        volume: -10,
      })).connect(output);
      return {
        ...base,
        trigger(note, time, duration, velocity) { synth.triggerAttackRelease(freqs(note), duration, time, velocity); },
        setEnvelope(attack, release) { synth.set({ envelope: { attack, release } }); },
        releaseAll() { synth.releaseAll(); },
      };
    }
    case "pluck": {
      const synth = add(new Tone.PolySynth(Tone.FMSynth, {
        maxPolyphony: 24,
        harmonicity: 2,
        modulationIndex: 3.5,
        oscillator: { type: "sine" },
        envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.4 },
        modulation: { type: "triangle" },
        modulationEnvelope: { attack: 0.001, decay: 0.12, sustain: 0, release: 0.1 },
        volume: -4,
      })).connect(output);
      return {
        ...base,
        trigger(note, time, duration, velocity) { synth.triggerAttackRelease(freqs(note), duration, time, velocity); },
        setEnvelope(attack, release) { synth.set({ envelope: { attack, release } }); },
        releaseAll() { synth.releaseAll(); },
      };
    }
    case "perc": {
      // Tuned wood and rim knocks.
      const synth = add(new Tone.PolySynth(Tone.MembraneSynth, {
        maxPolyphony: 24,
        pitchDecay: 0.008,
        octaves: 1.5,
        envelope: { attack: 0.001, decay: 0.14, sustain: 0, release: 0.05 },
        volume: -4,
      })).connect(output);
      return {
        ...base,
        trigger(note, time, duration, velocity) { synth.triggerAttackRelease(freqs(note), duration, time, velocity); },
        setEnvelope(attack, release) { synth.set({ envelope: { decay: 0.05 + release * 0.3 } }); },
        releaseAll() { synth.releaseAll(); },
      };
    }
    case "rhodes": {
      // An FM electric piano: a warm 1:1 body, a short bright tine on top, and
      // a slow stereo tremolo, like the speaker of a suitcase Rhodes.
      const tremolo = add(new Tone.Tremolo({ frequency: 3.2, depth: 0.35, spread: 160 }).start()).connect(output);
      const body = add(new Tone.PolySynth(Tone.FMSynth, {
        maxPolyphony: 24,
        harmonicity: 1,
        modulationIndex: 2.2,
        oscillator: { type: "sine" },
        envelope: { attack: 0.003, decay: 1.8, sustain: 0.25, release: 1.2 },
        modulation: { type: "sine" },
        modulationEnvelope: { attack: 0.002, decay: 0.6, sustain: 0.15, release: 0.6 },
        volume: -6,
      })).connect(tremolo);
      const tine = add(new Tone.PolySynth(Tone.FMSynth, {
        maxPolyphony: 24,
        harmonicity: 7,
        modulationIndex: 1.2,
        envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.2 },
        modulationEnvelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.1 },
        volume: -24,
      })).connect(tremolo);
      return {
        ...base,
        trigger(note, time, duration, velocity) {
          const f = freqs(note);
          body.triggerAttackRelease(f, duration, time, velocity);
          tine.triggerAttackRelease(f, 0.1, time, velocity);
        },
        setEnvelope(attack, release) { body.set({ envelope: { attack, release } }); },
        releaseAll() { body.releaseAll(); tine.releaseAll(); },
      };
    }
    default:
      throw new Error(`Unknown synth: ${kind}`);
  }
}
