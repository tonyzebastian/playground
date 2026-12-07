import { STEPS } from "./inkwellKits";
import { buildSynth } from "./inkwellSynths";

// The sound side of Inkwell, in plain JS (no React).
//
// The layers slide left. `position` counts how many steps they have moved.
// A note on step s sits at x = ((s - position) mod STEPS) / STEPS, so it reaches
// a crossing at x = c / STEPS when position = s - c (or that plus any whole loop).
// The engine turns every (crossing, note) pair into times on the audio clock.
//
// Each lane is a channel strip:
//   voice → filter → [drive] → [crush] → [chorus] → [wobble] → channel (volume, pan, mute) → master
//                                                                 ├→ reverb send
//                                                                 └→ delay send
// Effects in brackets are only built and wired in while their amount is above 0.

const LOOK_AHEAD = 0.15; // seconds of sound booked ahead
const TICK_MS = 25; // how often we book more
const MIN_GAP = 0.05; // one lane never fires twice within this (Fugue Machine's rule)
const SAMPLE_ROOT = "/sounds/inkwell/";
const FX_ORDER = ["drive", "crush", "chorus", "wobble"];

export const cutoffOf = (brightness) => 60 * 2 ** (brightness * 8.4); // 60 Hz … ~20 kHz

let manifestPromise = null;
const loadManifest = () => {
  manifestPromise ??= fetch(`${SAMPLE_ROOT}manifest.json`).then((r) => r.json());
  return manifestPromise;
};

export function createInkwellEngine() {
  let Tone = null;
  let context = null;
  let master = null;
  let kit = null;
  let lanes = []; // built lane strips, in kit order
  let loadId = 0;
  const listeners = new Set();
  let status = "idle"; // idle | loading | ready

  let playing = false;
  let bpm = 90;
  let snap = false;
  let lines = [];
  let silent = new Set();
  let notesByLane = [];
  let notesKit = null; // which kit the notes were worked out for

  // position = p0 + (time - t0) * stepsPerSecond, re-anchored on play and tempo changes
  let t0 = 0;
  let p0 = 0;
  let pausedAt = 0;
  let bookedTo = 0;
  let timer = 0;
  let lastHit = [];
  let later = []; // repeats waiting to fall inside the look-ahead

  // Hits the canvas paints. Each has a time on the audio clock, so a bloom
  // appears exactly when its sound does, not when it was booked.
  const hits = [];

  const stepsPerSecond = () => (bpm / 60) * 4;
  const clock = () => (context ? context.currentTime : 0);
  const positionAt = (time) => p0 + (time - t0) * stepsPerSecond();
  const timeAt = (position) => t0 + (position - p0) / stepsPerSecond();
  const setStatus = (value) => {
    status = value;
    listeners.forEach((fn) => fn(value));
  };

  async function ensureTone() {
    if (Tone) return;
    Tone = await import("tone");
    context = Tone.getContext();
    context.lookAhead = 0;
    const limiter = new Tone.Limiter(-1).toDestination();
    const volume = new Tone.Volume(0).connect(limiter);
    const reverb = new Tone.Reverb({ decay: 4, preDelay: 0.02, wet: 1 }).connect(volume);
    const delayTone = new Tone.Filter(3200, "lowpass").connect(volume);
    const delay = new Tone.FeedbackDelay({ delayTime: "8n.", feedback: 0.35, wet: 1 }).connect(delayTone);
    const reverbIn = new Tone.Gain(0.5).connect(reverb);
    const delayIn = new Tone.Gain(0.3).connect(delay);
    const vinyl = new Tone.Player({ loop: true, fadeIn: 0.5, fadeOut: 0.5 });
    const vinylGain = new Tone.Gain(0).connect(volume);
    vinyl.connect(vinylGain);
    master = { limiter, volume, reverb, delay, delayTone, reverbIn, delayIn, vinyl, vinylGain, size: 4, dust: 0 };
  }

  // ---- lanes -------------------------------------------------------------

  function makeEffect(name) {
    switch (name) {
      case "drive": return new Tone.Distortion({ distortion: 0.3, oversample: "2x", wet: 1 });
      case "crush": return new Tone.BitCrusher({ bits: 8, wet: 1 });
      case "chorus": return new Tone.Chorus({ frequency: 0.8, delayTime: 3.5, depth: 0.6, spread: 160, wet: 0.5 }).start();
      case "wobble": return new Tone.Vibrato({ frequency: 0.7, depth: 0.1, wet: 1 });
      default: return null;
    }
  }

  function tuneEffect(name, node, amount) {
    if (name === "drive") node.distortion = 0.1 + amount * 0.85;
    if (name === "crush") node.bits.value = Math.round(12 - amount * 9);
    if (name === "chorus") { node.wet.value = amount * 0.8; node.depth = 0.3 + amount * 0.6; }
    if (name === "wobble") { node.depth.value = amount * 0.35; node.frequency.value = 0.4 + amount * 2.6; }
  }

  // Re-wire a lane's chain when an effect turns on or off.
  function wire(strip) {
    const chain = [strip.filter, ...FX_ORDER.filter((name) => strip.fx[name]).map((name) => strip.fx[name]), strip.channel];
    strip.filter.disconnect();
    FX_ORDER.forEach((name) => strip.fx[name]?.disconnect());
    for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1]);
  }

  function buildStrip(lane, buffers) {
    const filter = new Tone.Filter({ frequency: 20000, type: "lowpass", Q: 0.7, rolloff: -12 });
    const channel = new Tone.Channel({ volume: -6, pan: 0 }).connect(master.volume);
    const reverbSend = new Tone.Gain(0).connect(master.reverbIn);
    const delaySend = new Tone.Gain(0).connect(master.delayIn);
    channel.connect(reverbSend);
    channel.connect(delaySend);
    filter.connect(channel);

    const strip = { lane, filter, channel, reverbSend, delaySend, fx: {}, params: {}, rr: 0, lastAt: 0 };
    const { sample, synth } = lane.instrument;

    if (synth) {
      strip.voice = buildSynth(Tone, synth);
      strip.voice.output.connect(filter);
    } else if (buffers.kind === "pitched") {
      const sampler = new Tone.Sampler({ urls: buffers.map, attack: 0.005, release: 0.6, curve: "exponential" });
      sampler.connect(filter);
      strip.voice = {
        output: sampler,
        trigger(note, time, duration, velocity, p) {
          sampler.attack = p.attack;
          sampler.release = p.release;
          if (!note.midi) return;
          const freqs = note.midi.map((m) => Tone.Frequency(m, "midi").toFrequency());
          sampler.triggerAttackRelease(freqs, duration, time, velocity);
        },
        releaseAll: () => sampler.releaseAll(),
        dispose: () => sampler.dispose(),
      };
    } else {
      // One-shots: each hit is its own buffer source, so they can overlap freely.
      const list = buffers.list;
      strip.voice = {
        output: filter,
        trigger(note, time, duration, velocity, p) {
          const buffer = list[note.r % list.length] ?? list[strip.rr++ % list.length];
          const source = new Tone.ToneBufferSource({
            url: buffer,
            playbackRate: 2 ** ((p.tune + (note.bend ?? 0) + p.octave * 12) / 12),
            fadeIn: p.attack,
            fadeOut: Math.min(p.release, duration),
            curve: "exponential",
          }).connect(filter);
          source.onended = () => source.dispose();
          source.start(time, 0, duration + p.release, velocity);
        },
        dispose() {},
      };
    }
    return strip;
  }

  function applyParams(strip, p) {
    const old = strip.params;
    const ramp = 0.05;
    if (p.volume !== old.volume) strip.channel.volume.rampTo(p.volume, ramp);
    if (p.pan !== old.pan) strip.channel.pan.rampTo(p.pan, ramp);
    if (p.reverb !== old.reverb) strip.reverbSend.gain.rampTo(p.reverb, ramp);
    if (p.delay !== old.delay) strip.delaySend.gain.rampTo(p.delay, ramp);
    if (p.filter !== old.filter) strip.filter.type = p.filter;
    if (p.brightness !== old.brightness || p.filter !== old.filter) {
      const hz = p.filter === "highpass" ? cutoffOf(p.brightness) / 12 : cutoffOf(p.brightness);
      strip.filter.frequency.rampTo(Math.min(20000, hz), ramp);
    }
    if (p.resonance !== old.resonance) strip.filter.Q.rampTo(p.resonance, ramp);
    if ((p.attack !== old.attack || p.release !== old.release) && strip.voice.setEnvelope) strip.voice.setEnvelope(p.attack, p.release);

    let rewire = false;
    for (const name of FX_ORDER) {
      const amount = p[name] ?? 0;
      if (amount > 0 && !strip.fx[name]) { strip.fx[name] = makeEffect(name); rewire = true; }
      if (amount <= 0 && strip.fx[name]) {
        const node = strip.fx[name];
        delete strip.fx[name];
        rewire = true;
        wire(strip);
        setTimeout(() => node.dispose(), 100);
      }
      if (amount > 0 && amount !== old[name]) tuneEffect(name, strip.fx[name], amount);
    }
    if (rewire) wire(strip);
    strip.params = { ...p };
  }

  async function loadBuffers(lane, manifest) {
    const { sample } = lane.instrument;
    if (!sample) return null;
    const entry = manifest[sample];
    if (entry.kind === "pitched") {
      const map = {};
      await Promise.all(Object.entries(entry.files).map(async ([note, file]) => {
        map[note] = await new Tone.ToneAudioBuffer().load(SAMPLE_ROOT + file);
      }));
      return { kind: "pitched", map };
    }
    const list = await Promise.all(entry.files.map((file) => new Tone.ToneAudioBuffer().load(SAMPLE_ROOT + file)));
    return { kind: "hits", list };
  }

  // Load a kit: fetch only its samples, then swap the lanes over in one go.
  async function setKit(next, paramsByLane) {
    const id = ++loadId;
    setStatus("loading");
    await ensureTone();
    const manifest = await loadManifest();
    const buffers = await Promise.all(next.lanes.map((lane) => loadBuffers(lane, manifest)));
    if (!master.vinyl.loaded) await master.vinyl.load(`${SAMPLE_ROOT}${manifest.vinyl.files[0]}`);
    if (id !== loadId) return; // a newer kit was picked meanwhile

    const old = lanes;
    lanes = next.lanes.map((lane, i) => {
      const strip = buildStrip(lane, buffers[i] ?? {});
      applyParams(strip, paramsByLane[i]);
      return strip;
    });
    kit = next;
    lastHit = lanes.map(() => 0);
    later = [];
    hits.length = 0;
    setTimeout(() => old.forEach(disposeStrip), 1500); // let their tails ring out
    old.forEach((strip) => strip.channel.volume.rampTo(-60, 1));
    setStatus("ready");
  }

  function disposeStrip(strip) {
    strip.voice?.dispose();
    [strip.filter, strip.channel, strip.reverbSend, strip.delaySend, ...Object.values(strip.fx)].forEach((n) => n.dispose());
  }

  // ---- scheduling --------------------------------------------------------

  // Look-ahead scheduling: setInterval is too jittery to play notes on, so it only
  // books them; the audio clock plays them exactly on time.
  function book() {
    if (!playing || !lanes.length) return;
    if (notesKit !== kit?.id) { bookedTo = positionAt(clock() + LOOK_AHEAD); return; } // mid kit switch
    const now = clock();
    const from = bookedTo;
    const to = positionAt(now + LOOK_AHEAD);
    if (to <= from) return;
    const step = 60 / bpm / 4;

    const due = [];
    lanes.forEach((strip, li) => {
      if (silent.has(strip.lane.id)) return;
      const notes = notesByLane[li] ?? [];
      for (const line of lines) {
        for (const event of line.events[li] ?? []) {
          const c = snap ? Math.round(event.x * STEPS) : event.x * STEPS; // where it plays, in steps
          for (const note of notes) {
            const base = note.s - c;
            for (let p = base + Math.ceil((from - base) / STEPS) * STEPS; p < to; p += STEPS) {
              due.push({ li, position: p, note, event, ink: line.ink, x: c / STEPS });
            }
          }
        }
      }
    });

    due.sort((a, b) => a.position - b.position);
    // Everything to play this tick, sounded in time order at the end. Repeats
    // (echo, flams) wait in `later` until they fall inside the look-ahead, so a
    // voice is never asked to play earlier than something it already has booked
    // (Tone's one-voice synths refuse that).
    const ready = [];
    for (const hit of due) {
      const strip = lanes[hit.li];
      const p = strip.params;
      const { event, note } = hit;
      if (Math.random() > p.probability) continue;
      const jitter = (Math.random() - 0.5) * p.humanize * 0.03;
      const time = Math.max(now + 0.005, timeAt(hit.position) + jitter);
      if (time - lastHit[hit.li] < MIN_GAP) continue;
      lastHit[hit.li] = time;
      const velocity = Math.min(1, note.v * event.w * (1 - p.humanize * 0.25 * Math.random()));
      const duration = Math.max(0.03, p.length * step * event.hold);
      // a graze moves a melodic note along the scale, and bends a drum's pitch
      const played = event.shift ? { ...note, midi: note.midiAt?.(event.shift) ?? null, bend: event.shift * 1.5 } : note;
      const seen = { lane: hit.li, x: hit.x, y: event.y, s: note.step, ink: hit.ink };
      const act = (n, at, v, shown = true) => ({ strip, li: hit.li, note: n, time: at, velocity: v, duration, p, seen: shown ? seen : null });
      ready.push(act(played, time, velocity));
      if (hit.ink === "shimmer") {
        // the same note an octave up (a quick flam for drums)
        if (played.midi) ready.push(act({ ...played, midi: played.midi.map((m) => m + 12) }, time, velocity * 0.45, false));
        else later.push(act({ ...played, bend: (played.bend ?? 0) + 7 }, time + 0.028, velocity * 0.5));
      } else if (hit.ink === "echo") {
        // two repeats a dotted eighth apart, fading
        later.push(act(played, time + step * 3, velocity * 0.45), act(played, time + step * 6, velocity * 0.2));
      }
    }
    const horizon = now + LOOK_AHEAD;
    for (let i = later.length - 1; i >= 0; i--) {
      if (later[i].time < horizon) ready.push(...later.splice(i, 1));
    }
    ready.sort((a, b) => a.time - b.time);
    for (const a of ready) {
      if (lanes[a.li] !== a.strip || silent.has(a.strip.lane.id)) continue; // kit changed or lane muted since
      const at = Math.max(a.time, a.strip.lastAt + 0.002, now + 0.005);
      a.strip.lastAt = at;
      a.strip.voice.trigger(a.note, at, a.duration, a.velocity, a.p);
      if (a.seen) hits.push({ ...a.seen, v: a.velocity, time: at, dur: a.duration });
    }
    bookedTo = to;
  }

  async function play() {
    if (playing) return;
    await ensureTone();
    await Tone.start(); // browsers only allow sound after a tap
    t0 = clock() + 0.05;
    p0 = pausedAt;
    bookedTo = p0;
    lastHit.fill(0);
    playing = true;
    timer = setInterval(book, TICK_MS);
    if (master.vinyl.loaded && master.vinyl.state !== "started") master.vinyl.start();
  }

  function stop() {
    if (!playing) return;
    pausedAt = positionAt(clock());
    playing = false;
    clearInterval(timer);
    timer = 0;
    later = [];
    hits.length = 0;
    lanes.forEach((strip) => strip.voice.releaseAll?.());
    if (master.vinyl.state === "started") master.vinyl.stop("+0.3");
  }

  return {
    play,
    stop,
    hits,
    setKit,
    now: clock,
    isPlaying: () => playing,
    status: () => status,
    onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    tempo: () => bpm,
    position: () => (playing ? Math.max(p0, positionAt(clock())) : pausedAt),
    setTempo(value) {
      if (value === bpm) return;
      if (playing) {
        const now = clock();
        p0 = positionAt(now);
        t0 = now;
      }
      bpm = value;
    },
    setSnap(value) { snap = value; },
    setLines(value) { lines = value; },
    setSilent(value) {
      silent = value;
      lanes.forEach((strip) => { strip.channel.mute = value.has(strip.lane.id); });
    },
    setNotes(value, kitId) { notesByLane = value; notesKit = kitId; },
    setLaneParams(list) {
      if (!kit) return;
      lanes.forEach((strip, i) => list[i] && applyParams(strip, list[i]));
    },
    setSpace(space) {
      if (!master) return;
      master.reverbIn.gain.rampTo(space.reverb, 0.1);
      master.delayIn.gain.rampTo(space.delay, 0.1);
      master.delay.feedback.rampTo(space.feedback, 0.1);
      if (master.delay.delayTime.value !== Tone.Time(space.delayTime).toSeconds()) master.delay.delayTime.rampTo(space.delayTime, 0.2);
      if (master.size !== space.size) { master.size = space.size; master.reverb.decay = space.size; }
      master.vinylGain.gain.rampTo(space.dust * 0.5, 0.2);
      master.volume.volume.rampTo(space.volume, 0.1);
    },
    dispose() {
      stop();
      loadId++;
      lanes.forEach(disposeStrip);
      lanes = [];
      if (master) Object.values(master).forEach((node) => node?.dispose?.());
    },
  };
}
