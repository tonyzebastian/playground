// What you can change, and where it starts. Kept to what a listener would reach
// for: each lane has a pattern, mute / solo and four knobs; the sheet has tempo,
// key, mood and four knobs. Everything else a lane needs (envelope, length,
// effects) comes from the kit's own defaults in inkwellKits.js.

import { laneDefaults } from "./inkwellKits";

const percent = (v) => `${Math.round(v * 100)}%`;
const decibels = (v) => (v <= -30 ? "Off" : `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`);

export const LANE_KNOBS = [
  { id: "volume", label: "Level", min: -30, max: 6, step: 0.5, format: decibels },
  { id: "brightness", label: "Tone", min: 0.2, max: 1, step: 0.01, format: (v) => (v < 0.45 ? "Dark" : v > 0.85 ? "Bright" : "Warm") },
  { id: "reverb", label: "Space", min: 0, max: 1, step: 0.01, format: percent },
  { id: "density", label: "Busy", min: 0, max: 1, step: 0.01, format: (v) => (v >= 1 ? "All notes" : percent(v)) },
];

export const SOUND_KNOBS = [
  { id: "volume", label: "Volume", min: -30, max: 6, step: 0.5, format: decibels },
  { id: "reverb", label: "Room", min: 0, max: 1, step: 0.01, format: percent },
  { id: "delay", label: "Echo", min: 0, max: 1, step: 0.01, format: percent },
  { id: "swing", label: "Swing", min: 0, max: 0.6, step: 0.01, format: (v) => (v < 0.02 ? "Straight" : percent(v / 0.6)) },
];

// Scales by how they feel.
export const MOODS = [
  { value: "aeolian", label: "Minor" },
  { value: "ionian", label: "Major" },
  { value: "dorian", label: "Jazzy minor" },
  { value: "lydian", label: "Dreamy" },
  { value: "phrygian", label: "Dark" },
  { value: "minorPentatonic", label: "Bluesy" },
  { value: "majorPentatonic", label: "Folk" },
];

const pick = (d) => ({ volume: d.volume, brightness: d.brightness, reverb: d.reverb, density: d.density, pattern: d.pattern, mute: false, solo: false });

export const kitLanes = (kit) => kit.lanes.map((lane) => pick(laneDefaults(lane)));

export const kitGlobals = (kit) => ({
  tempo: kit.tempo,
  key: kit.key,
  scale: kit.scale,
  swing: kit.swing,
  snap: false,
  volume: 0,
  reverb: kit.space.reverb,
  delay: kit.space.delay,
});

// One flat params object per lane, for the engine.
export const laneParams = (kit, lanes) => kit.lanes.map((lane, i) => ({ ...laneDefaults(lane), ...lanes[i] }));

// The master bus: the kit's room, with the knobs on top.
export const spaceOf = (kit, globals) => ({ ...kit.space, reverb: globals.reverb, delay: globals.delay, volume: globals.volume });
