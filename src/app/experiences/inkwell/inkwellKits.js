// Everything musical and every palette lives here, so the engine and the canvas
// only deal with numbers.
//
// A kit is one ensemble: its lanes (one instrument each), tempo, key and scale,
// paper and inks. Each lane has a few patterns. Melodic notes are written as
// scale degrees, so changing the key or scale re-voices every pattern.

export const STEPS = 16; // one loop is a bar of 16ths, exactly one canvas width

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export const SCALES = {
  aeolian: { label: "Minor", steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  minorPentatonic: { label: "Minor pentatonic", steps: [0, 3, 5, 7, 10] },
  majorPentatonic: { label: "Major pentatonic", steps: [0, 2, 4, 7, 9] },
  ionian: { label: "Major", steps: [0, 2, 4, 5, 7, 9, 11] },
  lydian: { label: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  phrygian: { label: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
};

// Drum patterns are 16-character strings. Letters a–f pick which recording of
// the instrument plays (round robin); lowercase is normal, uppercase is an
// accent, g is a ghost note on the first recording, and . is a rest.
export function hits(pattern) {
  const out = [];
  [...pattern.replace(/\s/g, "")].forEach((ch, s) => {
    if (ch === "." || ch === "-") return;
    if (ch === "g") out.push({ s, r: 0, v: 0.4 });
    else {
      const r = ch.toLowerCase().charCodeAt(0) - 97;
      out.push({ s, r, v: ch === ch.toUpperCase() ? 1 : 0.8 });
    }
  });
  return out;
}

// Melodic notes: [step, degree or [degrees], velocity?].
export const tune = (list) => list.map(([s, d, v = 0.8]) => ({ s, d: Array.isArray(d) ? d : [d], v }));

const pattern = (id, label, notes) => ({ id, label, notes });

// The controls every lane has, with the values a lane starts from unless it
// says otherwise. Brightness is the filter cutoff on a 0–1 log scale.
export const LANE_DEFAULTS = {
  volume: -6, pan: 0, reverb: 0.2, delay: 0,
  filter: "lowpass", brightness: 1, resonance: 0.7, attack: 0.005, release: 0.6, length: 2, octave: 0, tune: 0,
  drive: 0, crush: 0, chorus: 0, wobble: 0,
  density: 1, probability: 1, humanize: 0.15,
};

export const KITS = [
  {
    id: "ambient",
    label: "Ambient",
    tempo: 70, key: "A", scale: "aeolian", swing: 0,
    space: { reverb: 0.55, size: 7, delay: 0.25, delayTime: "8n.", feedback: 0.45, dust: 0 },
    palette: {
      paper: "#f1ede3", dark: false, ink: "#1d2333", wash: 0.9,
      colors: ["#4b3f72", "#2f5d7c", "#5f8fa8", "#b0525a", "#c8963e", "#6f8f6a", "#8a6d9e"],
    },
    lanes: [
      {
        id: "pulse", name: "Pulse", instrument: { sample: "timpani" }, drum: true,
        defaults: { volume: -10, reverb: 0.45, length: 8, brightness: 0.62 },
        patterns: [
          pattern("heartbeat", "Heartbeat", hits("A..b....a.......")),
          pattern("slow", "Slow", hits("A.......b.......")),
          pattern("rolling", "Rolling", hits("A.....b.a..c..b.")),
        ],
      },
      {
        id: "cello", name: "Cello", instrument: { sample: "cello" }, octave: 2,
        defaults: { volume: -9, reverb: 0.4, attack: 0.25, release: 2.5, length: 8, brightness: 0.8 },
        patterns: [
          pattern("drone", "Drone", tune([[0, 0], [8, -2]])),
          pattern("walk", "Walk", tune([[0, 0], [4, 2], [8, -2], [12, -1]])),
          pattern("pedal", "Pedal", tune([[0, 0]])),
        ],
      },
      {
        id: "strings", name: "Strings", instrument: { sample: "strings" }, octave: 3,
        defaults: { volume: -13, reverb: 0.55, attack: 0.6, release: 3, length: 8, chorus: 0.15 },
        patterns: [
          pattern("swell", "Swell", tune([[0, [0, 2, 4]], [8, [-2, 0, 2]]])),
          pattern("turn", "Turn", tune([[0, [0, 2, 4]], [4, [-1, 1, 4]], [8, [-2, 0, 2]], [12, [-3, -1, 1]]])),
          pattern("high", "High", tune([[0, [4, 7, 9]], [8, [2, 5, 7]]])),
        ],
      },
      {
        id: "piano", name: "Piano", instrument: { sample: "piano" }, octave: 4,
        defaults: { volume: -8, reverb: 0.45, delay: 0.2, release: 1.6, length: 3, brightness: 0.72 },
        patterns: [
          pattern("arp", "Arpeggio", tune([[0, 0], [2, 2], [4, 4], [6, 7], [8, -2], [10, 0], [12, 2], [14, 4]])),
          pattern("sparse", "Sparse", tune([[0, 4], [3, 2], [6, 0], [11, 1], [14, -1]])),
          pattern("lullaby", "Lullaby", tune([[0, 7], [2, 6], [4, 4], [8, 5], [10, 4], [12, 2]])),
        ],
      },
      {
        id: "harp", name: "Harp", instrument: { sample: "harp" }, octave: 3,
        defaults: { volume: -12, pan: -0.25, reverb: 0.5, release: 1.4, length: 2, density: 0.7 },
        patterns: [
          pattern("rolling", "Rolling", tune([[0, 0], [1, 2], [2, 4], [3, 7], [4, 9], [5, 7], [6, 4], [7, 2], [8, -2], [9, 0], [10, 2], [11, 5], [12, 7], [13, 5], [14, 2], [15, 0]])),
          pattern("gentle", "Gentle", tune([[0, 0], [2, 4], [4, 7], [6, 4], [8, -2], [10, 2], [12, 5], [14, 2]])),
          pattern("rain", "Rain", tune([[1, 9], [4, 7], [5, 11], [9, 4], [10, 8], [13, 6]])),
        ],
      },
      {
        id: "glock", name: "Glock", instrument: { sample: "glock" }, octave: 5,
        defaults: { volume: -17, pan: 0.3, reverb: 0.6, delay: 0.35, release: 1.5, length: 3 },
        patterns: [
          pattern("stars", "Stars", tune([[2, 4], [7, 7], [11, 2], [14, 9]])),
          pattern("chime", "Chime", tune([[0, 0], [6, 4], [12, 2]])),
          pattern("twinkle", "Twinkle", tune([[0, 7], [3, 4], [5, 9], [8, 7], [10, 2], [13, 4]])),
        ],
      },
      {
        id: "bells", name: "Bells", instrument: { sample: "bells" }, drum: true,
        defaults: { volume: -15, pan: 0.15, reverb: 0.7, delay: 0.3, length: 8, release: 2 },
        patterns: [
          pattern("drift", "Drift", hits("a.......d.......")),
          pattern("breath", "Breath", hits("b...............")),
          pattern("shimmer", "Shimmer", hits("a...c...e...b...")),
        ],
      },
    ],
  },
  {
    id: "lofi",
    label: "Lo-fi",
    tempo: 82, key: "D", scale: "dorian", swing: 0.32,
    space: { reverb: 0.3, size: 2.4, delay: 0.15, delayTime: "8n", feedback: 0.3, dust: 0.5 },
    palette: {
      paper: "#ede1cb", dark: false, ink: "#2b1e15", wash: 0.85,
      colors: ["#7a3b26", "#a4583a", "#c48a3a", "#6f7a4a", "#3f6f6c", "#8c4f5c", "#4f4466"],
    },
    lanes: [
      {
        id: "kick", name: "Kick", instrument: { sample: "kick" }, drum: true,
        defaults: { volume: -5, reverb: 0.05, length: 4, brightness: 0.78, drive: 0.15 },
        patterns: [
          pattern("boombap", "Boom bap", hits("A......a..a.....")),
          pattern("lazy", "Lazy", hits("A.........b.....")),
          pattern("push", "Push", hits("A..b...a..a...b.")),
        ],
      },
      {
        id: "snare", name: "Snare", instrument: { sample: "brush" }, drum: true,
        defaults: { volume: -8, reverb: 0.2, length: 4, brightness: 0.8 },
        patterns: [
          pattern("backbeat", "Backbeat", hits("....A.......B...")),
          pattern("ghosts", "Ghost notes", hits("....A..g....B.g.")),
          pattern("rim", "Side stick", hits("....C.......C..c")),
        ],
      },
      {
        id: "hats", name: "Hats", instrument: { sample: "hat" }, drum: true,
        defaults: { volume: -17, pan: 0.2, reverb: 0.1, length: 2, brightness: 0.82, crush: 0.25 },
        patterns: [
          pattern("eighths", "Eighths", hits("a.b.a.c.a.b.a.d.")),
          pattern("sixteenths", "Sixteenths", hits("AgbgAgcgAgbgAgdg")),
          pattern("sparse", "Sparse", hits("..a...b...a...c.")),
        ],
      },
      {
        id: "shaker", name: "Shaker", instrument: { sample: "shaker" }, drum: true,
        defaults: { volume: -20, pan: -0.3, reverb: 0.15, length: 2 },
        patterns: [
          pattern("offbeat", "Offbeat", hits("..a...b...c...d.")),
          pattern("shuffle", "Shuffle", hits("a.ba.ca.da.ba.ca")),
          pattern("pulse", "Pulse", hits("a...b...c...d...")),
        ],
      },
      {
        id: "bass", name: "Bass", instrument: { sample: "upright" }, octave: 2,
        defaults: { volume: -6, reverb: 0.05, length: 3, release: 0.4, brightness: 0.7, drive: 0.1 },
        patterns: [
          pattern("walk", "Walk", tune([[0, 0], [3, 0], [6, 2], [8, 3], [11, 4], [14, 2]])),
          pattern("root", "Root", tune([[0, 0], [7, 0], [10, -3]])),
          pattern("bounce", "Bounce", tune([[0, 0], [2, 0], [5, 4], [8, 3], [10, 3], [13, 1]])),
        ],
      },
      {
        id: "keys", name: "Rhodes", instrument: { synth: "rhodes" }, octave: 3,
        defaults: { volume: -12, reverb: 0.3, length: 6, release: 1.2, brightness: 0.74, chorus: 0.3, wobble: 0.35 },
        patterns: [
          pattern("ninths", "Ninths", tune([[0, [0, 2, 4, 6, 8]], [8, [3, 5, 7, 9]]])),
          pattern("stabs", "Stabs", tune([[2, [0, 2, 4, 6]], [6, [0, 2, 4, 6]], [10, [3, 5, 7, 9]], [14, [3, 5, 7, 9]]])),
          pattern("soft", "Soft", tune([[0, [2, 4, 6, 8]], [8, [-1, 1, 3, 5]]])),
        ],
      },
      {
        id: "piano", name: "Piano", instrument: { sample: "piano" }, octave: 5,
        defaults: { volume: -13, pan: 0.15, reverb: 0.35, delay: 0.2, length: 2, release: 1, brightness: 0.6, wobble: 0.5, crush: 0.15 },
        patterns: [
          pattern("melody", "Melody", tune([[0, 4], [3, 2], [4, 1], [7, 0], [10, -1], [12, 0]])),
          pattern("answer", "Answer", tune([[8, 4], [10, 6], [12, 4], [14, 2]])),
          pattern("twinkle", "Twinkle", tune([[0, 7], [6, 4], [11, 6]])),
        ],
      },
    ],
  },
  {
    id: "club",
    label: "Club",
    tempo: 124, key: "F", scale: "aeolian", swing: 0,
    space: { reverb: 0.25, size: 3, delay: 0.25, delayTime: "8n.", feedback: 0.4, dust: 0 },
    palette: {
      paper: "#16173a", dark: true, ink: "#efe8ff", wash: 0.55,
      colors: ["#ff4f9a", "#ffb347", "#f6f27a", "#43e0c0", "#58a6ff", "#b48cff", "#ff7a59"],
    },
    lanes: [
      {
        id: "kick", name: "Kick", instrument: { synth: "kick" }, drum: true,
        defaults: { volume: -4, reverb: 0, length: 3, drive: 0.1 },
        patterns: [
          pattern("four", "Four on the floor", hits("A...A...A...A...")),
          pattern("broken", "Broken", hits("A.....a...A..a..")),
          pattern("half", "Half time", hits("A.......A.......")),
        ],
      },
      {
        id: "clap", name: "Clap", instrument: { synth: "clap" }, drum: true,
        defaults: { volume: -10, reverb: 0.3, length: 2 },
        patterns: [
          pattern("backbeat", "Backbeat", hits("....A.......A...")),
          pattern("late", "Late", hits("....A........a..")),
          pattern("roll", "Roll", hits("....A.......A.aa")),
        ],
      },
      {
        id: "hats", name: "Hats", instrument: { synth: "hats" }, drum: true,
        defaults: { volume: -16, pan: 0.15, reverb: 0.1, length: 1 },
        patterns: [
          pattern("offbeat", "Offbeat open", hits("..b...b...b...b.")),
          pattern("run", "Run", hits("aaBaaaBaaaBaaaBa")),
          pattern("groove", "Groove", hits("a.b.aab.a.b.aaba")),
        ],
      },
      {
        id: "acid", name: "Acid", instrument: { synth: "acid" }, octave: 2,
        defaults: { volume: -9, reverb: 0.05, delay: 0.15, length: 1, release: 0.1, brightness: 0.55, resonance: 9, drive: 0.25 },
        patterns: [
          pattern("squelch", "Squelch", tune([[0, 0, 1], [1, 0, 0.6], [3, 7, 0.9], [4, 0, 0.6], [6, 2, 1], [7, 0, 0.6], [8, 3, 0.9], [10, 0, 0.6], [11, 6, 1], [12, 0, 0.6], [14, 4, 0.9], [15, 2, 0.6]])),
          pattern("drive", "Drive", tune([[0, 0, 1], [2, 7, 0.7], [4, 0, 1], [6, 7, 0.7], [8, 0, 1], [10, 7, 0.7], [12, -2, 1], [14, 5, 0.7]])),
          pattern("sparse", "Sparse", tune([[0, 0, 1], [3, 0, 0.7], [10, 3, 1], [11, 2, 0.7]])),
        ],
      },
      {
        id: "stab", name: "Stab", instrument: { synth: "supersaw" }, octave: 4,
        defaults: { volume: -15, reverb: 0.35, delay: 0.3, length: 1, release: 0.4, brightness: 0.75 },
        patterns: [
          pattern("offbeat", "Offbeat", tune([[2, [0, 2, 4]], [6, [0, 2, 4]], [10, [-2, 0, 2]], [14, [-3, -1, 1]]])),
          pattern("hold", "Hold", tune([[0, [0, 2, 4, 6]], [8, [-2, 0, 2, 4]]])),
          pattern("answer", "Answer", tune([[3, [0, 2, 4]], [11, [-1, 1, 4]]])),
        ],
      },
      {
        id: "pluck", name: "Pluck", instrument: { synth: "pluck" }, octave: 5,
        defaults: { volume: -15, pan: -0.2, reverb: 0.3, delay: 0.4, length: 1, release: 0.4 },
        patterns: [
          pattern("arp", "Arpeggio", tune([[0, 0], [2, 4], [3, 7], [5, 4], [6, 2], [8, 0], [10, 4], [11, 9], [13, 7], [14, 4]])),
          pattern("call", "Call", tune([[0, 7], [3, 6], [6, 4], [10, 2]])),
          pattern("ripple", "Ripple", tune([[0, 0], [1, 2], [2, 4], [3, 7], [8, 0], [9, 2], [10, 4], [11, 9]])),
        ],
      },
      {
        id: "perc", name: "Perc", instrument: { synth: "perc" }, octave: 4,
        defaults: { volume: -14, pan: 0.35, reverb: 0.2, delay: 0.2, length: 1 },
        patterns: [
          pattern("rim", "Rim", tune([[3, 4], [6, 4], [11, 7], [14, 4]])),
          pattern("talk", "Talk", tune([[1, 0], [3, 2], [7, 4], [9, 2], [13, 7]])),
          pattern("tick", "Tick", tune([[5, 7], [13, 7]])),
        ],
      },
    ],
  },
  {
    id: "organic",
    label: "Organic",
    tempo: 100, key: "G", scale: "majorPentatonic", swing: 0.15,
    space: { reverb: 0.35, size: 3.5, delay: 0.15, delayTime: "8n.", feedback: 0.3, dust: 0 },
    palette: {
      paper: "#efe9da", dark: false, ink: "#22251c", wash: 0.9,
      colors: ["#a8462e", "#c97b3c", "#8c6a3a", "#9aa35a", "#d4a840", "#4e7a52", "#365f7a", "#7d4f6d"],
    },
    lanes: [
      {
        id: "conga", name: "Conga", instrument: { sample: "congas" }, drum: true,
        defaults: { volume: -6, pan: -0.15, reverb: 0.15, length: 4 },
        patterns: [
          pattern("tumbao", "Tumbao", hits("c..d..a.c..d.ab.")),
          pattern("pulse", "Pulse", hits("a.......b.......")),
          pattern("talk", "Talk", hits("a.c.d.c.a.cdd.c.")),
        ],
      },
      {
        id: "bongos", name: "Bongos", instrument: { sample: "bongos" }, drum: true,
        defaults: { volume: -11, pan: 0.25, reverb: 0.15, length: 3 },
        patterns: [
          pattern("martillo", "Martillo", hits("AcbdacbdAcbdacbd")),
          pattern("sparse", "Sparse", hits("..a...b...c..d..")),
          pattern("chatter", "Chatter", hits("a.ab.c.da.ab.cdc")),
        ],
      },
      {
        id: "log", name: "Log drum", instrument: { sample: "logdrum" }, drum: true,
        defaults: { volume: -10, pan: -0.3, reverb: 0.25, length: 3 },
        patterns: [
          pattern("wood", "Wood", hits("a..b..c.a..d..c.")),
          pattern("knock", "Knock", hits("....a.......b...")),
          pattern("walk", "Walk", hits("a.b.c.d.a.b.c.d.")),
        ],
      },
      {
        id: "shaker", name: "Shaker", instrument: { sample: "shaker" }, drum: true,
        defaults: { volume: -19, pan: 0.35, reverb: 0.15, length: 2 },
        patterns: [
          pattern("steady", "Steady", hits("Abcdabcdabcdabcd")),
          pattern("eighths", "Eighths", hits("a.b.c.d.a.b.c.d.")),
          pattern("offbeat", "Offbeat", hits("..a...b...c...d.")),
        ],
      },
      {
        id: "marimba", name: "Marimba", instrument: { sample: "marimba" }, octave: 3,
        defaults: { volume: -9, reverb: 0.25, length: 2, release: 0.8 },
        patterns: [
          pattern("ostinato", "Ostinato", tune([[0, 0], [2, 2], [3, 4], [5, 2], [6, 3], [8, 0], [10, 2], [11, 5], [13, 4], [14, 2]])),
          pattern("bounce", "Bounce", tune([[0, 0], [3, 5], [6, 3], [8, -1], [11, 4], [14, 2]])),
          pattern("low", "Low", tune([[0, -5], [6, -3], [8, -5], [12, -2]])),
        ],
      },
      {
        id: "kalimba", name: "Kalimba", instrument: { sample: "kalimba" }, octave: 4,
        defaults: { volume: -9, pan: 0.2, reverb: 0.35, delay: 0.2, length: 3, release: 1.2 },
        patterns: [
          pattern("song", "Song", tune([[0, 5], [2, 4], [4, 2], [6, 3], [8, 5], [11, 7], [14, 4]])),
          pattern("tines", "Tines", tune([[0, 0], [1, 5], [4, 2], [5, 7], [8, 4], [9, 9], [12, 3], [13, 8]])),
          pattern("lull", "Lull", tune([[0, 2], [6, 4], [10, 1]])),
        ],
      },
      {
        id: "pizz", name: "Pizzicato", instrument: { sample: "pizz" }, octave: 3,
        defaults: { volume: -12, pan: -0.25, reverb: 0.3, length: 1, release: 0.5 },
        patterns: [
          pattern("walk", "Walk", tune([[0, 0], [4, 2], [8, 3], [12, 4]])),
          pattern("steps", "Steps", tune([[0, 5], [2, 4], [4, 3], [6, 2], [8, 5], [10, 6], [12, 7], [14, 4]])),
          pattern("plink", "Plink", tune([[3, 7], [7, 5], [15, 9]])),
        ],
      },
      {
        id: "flute", name: "Flute", instrument: { sample: "flute" }, octave: 5,
        defaults: { volume: -14, reverb: 0.5, delay: 0.25, length: 4, attack: 0.08, release: 1.2, wobble: 0.1 },
        patterns: [
          pattern("call", "Call", tune([[0, 2], [4, 4], [6, 3], [12, 0]])),
          pattern("answer", "Answer", tune([[8, 4], [10, 3], [12, 1], [14, 0]])),
          pattern("float", "Float", tune([[0, 4]])),
        ],
      },
    ],
  },
];

export const kitById = Object.fromEntries(KITS.map((kit) => [kit.id, kit]));
export const DEFAULT_KIT = "ambient";

export const laneDefaults = (lane) => ({ ...LANE_DEFAULTS, pattern: lane.patterns[0].id, mute: false, solo: false, ...lane.defaults });

// A lane's centre line, as a fraction of the canvas height.
export const laneY = (index, count) => (index + 0.5) / count;

// Which notes a lane plays, after its pattern, density, swing, key and scale.
// Both the engine (pitches, steps) and the canvas (steps, contour) use this.
export function laneNotes(lane, params, music) {
  const chosen = lane.patterns.find((p) => p.id === params.pattern) ?? lane.patterns[0];
  const scale = SCALES[music.scale]?.steps ?? SCALES.aeolian.steps;
  const root = NOTE_NAMES.indexOf(music.key);
  const octave = (lane.octave ?? 4) + (params.octave ?? 0);
  const midiOf = (d) => {
    const n = scale.length;
    const wrap = ((d % n) + n) % n;
    return 12 * (octave + 1) + root + scale[wrap] + 12 * Math.floor(d / n) + (params.tune ?? 0);
  };
  const keep = (note, i) => {
    // Density thins the pattern from the weakest beats up, the same way every time.
    const weight = note.s % 4 === 0 ? 0 : note.s % 2 === 0 ? 0.35 : 0.65;
    const jitter = ((Math.sin((i + 1) * 12.9898 + lane.id.length * 78.233) * 43758.5453) % 1 + 1) % 1;
    return weight + jitter * 0.3 < params.density + 1e-6 || params.density >= 1;
  };
  return chosen.notes.filter(keep).map((note) => ({
    s: note.s + (note.s % 2 ? music.swing : 0),
    step: note.s,
    v: note.v,
    r: note.r ?? 0,
    midi: lane.drum ? null : note.d.map(midiOf),
    // a graze moves the note up or down the scale by `shift` degrees
    midiAt: lane.drum ? null : (shift) => note.d.map((d) => midiOf(d + shift)),
    contour: lane.drum ? 0 : note.d.reduce((a, b) => a + b, 0) / note.d.length,
    size: lane.drum ? 1 : Math.min(1.6, 0.9 + note.d.length * 0.15),
  }));
}
