// Lines are stored as points, never pixels: [x, y, w] with x and y in 0–1 and w
// the stroke's weight there (0–1: pen pressure, or slower = heavier for a mouse
// or finger). Anything that can produce strokes in this shape can be played:
// a hand drawing, or a traced picture (pictureTrace.js).
//
// Each lane is a band of the canvas. A stroke plays a lane in two ways:
//   cross  it passes the lane's centre line: the note plays as written.
//   graze  it dips into the band without reaching the centre: the note plays
//          higher when the stroke touches the top of the band, lower at the bottom.
// Every hit also carries:
//   w      loudness, from the stroke's weight there (and how deep a graze went)
//   hold   note length, as a multiple of the lane's: a steep stroke is short and
//          clipped, a flat one lets the note ring
//   shift  scale degrees up or down (grazes only)

let nextId = 1;

export const INKS = [
  { id: "plain", label: "Ink", hint: "Plays the notes as they are" },
  { id: "echo", label: "Echo", hint: "Every note repeats, fading" },
  { id: "shimmer", label: "Shimmer", hint: "Adds the note an octave above" },
];

const MAX_SHIFT = 4; // scale degrees a graze can move a note
const MIN_DEPTH = 0.12; // a graze lighter than this is ignored

// How long a crossing holds its notes, from the stroke's angle on screen:
// vertical → 0.6×, 45° → about 1.5×, nearly flat → 4×.
const holdOf = (dx, dy, aspect) => {
  const angle = Math.atan2(Math.abs(dx * aspect), Math.abs(dy)) / (Math.PI / 2); // 0 vertical … 1 flat
  return 0.6 + 3.4 * angle ** 1.6;
};

// Where does a line play each lane? Lines never move, so this runs once per
// line (and again when the kit, and so the number of lanes, changes).
export function findEvents(points, laneCount, aspect = 16 / 9) {
  const events = Array.from({ length: laneCount }, () => []);
  const half = 0.5 / laneCount;

  for (let lane = 0; lane < laneCount; lane++) {
    const centre = (lane + 0.5) / laneCount;

    // crossings of the centre line
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, y1, w1 = 0.6] = points[i];
      const [x2, y2, w2 = 0.6] = points[i + 1];
      if (y1 === y2) continue;
      // Half-open [lo, hi): a corner shared by two segments counts once.
      if (centre >= Math.min(y1, y2) && centre < Math.max(y1, y2)) {
        const t = (centre - y1) / (y2 - y1);
        events[lane].push({
          x: x1 + t * (x2 - x1),
          y: 0,
          w: 0.55 + 0.45 * (w1 + t * (w2 - w1)),
          hold: holdOf(x2 - x1, y2 - y1, aspect),
          shift: 0,
        });
      }
    }

    // grazes: runs of points inside the band that stay on one side of the centre
    let run = null;
    const close = () => {
      if (run && !run.crossed && run.best) {
        const [x, y, w = 0.6] = run.best;
        const offset = (y - centre) / half; // -1 top edge … +1 bottom edge
        const depth = 1 - Math.abs(offset);
        if (depth >= MIN_DEPTH) {
          const extent = (run.maxX - run.minX) * 16; // in steps
          events[lane].push({
            x,
            y: offset,
            w: (0.55 + 0.45 * w) * (0.45 + 0.55 * depth),
            hold: Math.min(4, Math.max(0.6, extent / 2)),
            shift: Math.round(-offset * MAX_SHIFT) || (offset < 0 ? 1 : -1),
          });
        }
      }
      run = null;
    };
    for (const point of points) {
      const [x, y] = point;
      if (Math.abs(y - centre) < half) {
        if (!run) run = { side: Math.sign(y - centre), crossed: false, best: null, minX: x, maxX: x };
        if (Math.sign(y - centre) !== run.side && y !== centre) run.crossed = true;
        if (!run.best || Math.abs(y - centre) < Math.abs(run.best[1] - centre)) run.best = point;
        run.minX = Math.min(run.minX, x);
        run.maxX = Math.max(run.maxX, x);
      } else {
        close();
      }
    }
    close();
  }
  return events;
}

export function makeLine(points, laneCount, { ink = "plain", source = "hand", aspect } = {}) {
  return { id: nextId++, points, ink, source, aspect, events: findEvents(points, laneCount, aspect) };
}

export const relayLines = (lines, laneCount) => lines.map((line) => ({ ...line, events: findEvents(line.points, laneCount, line.aspect) }));

export const countEvents = (lines) => lines.reduce((sum, line) => sum + line.events.reduce((n, list) => n + list.length, 0), 0);

const range = (count, fn) => Array.from({ length: count }, (_, i) => fn(i / (count - 1)));

// Preset shapes, in 0–1 coordinates. `aspect` is the canvas width / height, so a
// circle stays round on any screen. The weight swells and thins like a brush.
export const SHAPES = [
  { id: "straight", label: "Straight", make: () => range(24, (t) => [0.33 + 0.004 * Math.sin(t * 9), 0.02 + t * 0.96, 0.75 + 0.2 * Math.sin(t * Math.PI)]) },
  { id: "diagonal", label: "Diagonal", make: () => range(30, (t) => [0.1 + t * 0.52, 0.02 + t * 0.96, 0.5 + 0.4 * Math.sin(t * Math.PI)]) },
  { id: "zigzag", label: "Zigzag", make: () => range(11, (t) => [0.42 + (Math.round(t * 10) % 2 ? 0.09 : 0), 0.02 + t * 0.96, 0.7]) },
  {
    id: "wave", label: "Wave",
    make: () => range(120, (t) => { const x = 0.05 + t * 0.9; return [x, 0.5 + 0.2 * Math.sin(x * Math.PI * 6), 0.45 + 0.35 * Math.cos(x * Math.PI * 6)]; }),
  },
  {
    id: "circle", label: "Circle",
    make: (aspect = 16 / 9) => range(97, (t) => {
      const a = t * Math.PI * 2;
      return [0.62 + (0.32 / aspect) * Math.cos(a), 0.5 + 0.32 * Math.sin(a), 0.5 + 0.3 * Math.sin(a * 2)];
    }),
  },
];

export const shapeById = Object.fromEntries(SHAPES.map((shape) => [shape.id, shape]));
