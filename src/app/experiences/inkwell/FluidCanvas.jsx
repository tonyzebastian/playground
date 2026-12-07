"use client";

import { useEffect, useRef } from "react";
import { createFrameLoop } from "@/lib/frame-loop";
import { STEPS } from "./inkwellKits";
import { findEvents } from "./geometry";
import { createFluid } from "./fluid";
import { fitPicture } from "./pictureTrace";

// The sheet. Two canvases:
//   fluid    WebGL dye in water: every note that plays drops its lane's colour
//            in where the stroke met the lane, and drawing stirs the water
//   overlay  crisp 2D on top: lane bands, the notes sliding left, your strokes
//            and the points where they play
// Time comes from the audio engine, or from its own silent clock when
// `preview` is set (the gallery card).

const NONE = new Set();
const PULSE = 0.35; // seconds a bead stays swollen after it plays
const PREVIEW_BPM = 70;
const STIR_EVERY = 0.9; // seconds between the gentle idle currents
// How each instrument meets the water. `sustain` is how much colour a held note
// keeps pouring out (per second, before velocity) for as long as it sounds.
const SPLASHES = {
  burst: { sustain: 0, ripple: 1 }, // drums: a hit flings colour outward
  ring: { sustain: 0, ripple: 0.8 }, // bells: a ring that spreads
  drop: { sustain: 0.2, ripple: 0.6 }, // plucked and struck notes: one round drop
  smear: { sustain: 1.1, ripple: 0.35 }, // bowed, blown and held: a stream that trails left
};
const RINGS = new Set(["bells", "glock"]);
const SMEARS = new Set(["cello", "strings", "flute", "supersaw", "rhodes", "acid"]);
export const splashOf = (lane) => {
  const id = lane.instrument.sample ?? lane.instrument.synth;
  if (RINGS.has(id)) return "ring";
  if (SMEARS.has(id)) return "smear";
  if (lane.drum || id === "perc") return "burst";
  return "drop";
};
const MAX_FLOWS = 12; // held notes pouring at once
const DROP_FLOATS = 8;


const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const rgba = (hex, a) => {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
};

// Stroke colours by ink. Echo is a cobalt, Shimmer a rose; on dark paper, lighter.
export const INK_COLORS = {
  light: { echo: "#2f49ff", shimmer: "#ff3d6e" },
  dark: { echo: "#8aa6ff", shimmer: "#ff86ad" },
};
export const inkColor = (ink, palette) => (ink === "plain" ? palette.ink : INK_COLORS[palette.dark ? "dark" : "light"][ink]);

// What a colour adds to the water: absorbance on light paper (it darkens toward
// the colour), light itself on dark paper.
const dyeOf = (hex, dark, amount) => {
  const c = hexRgb(hex);
  return dark ? c.map((v) => v * amount) : c.map((v) => -Math.log(Math.max(v, 0.04)) * amount);
};

// Chaikin's corner cutting, so a stroke drawn from sparse points still reads smooth.
const smooth = (points) => {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1, w1 = 0.6] = points[i];
    const [x2, y2, w2 = 0.6] = points[i + 1];
    out.push([x1 * 0.75 + x2 * 0.25, y1 * 0.75 + y2 * 0.25, w1 * 0.75 + w2 * 0.25]);
    out.push([x1 * 0.25 + x2 * 0.75, y1 * 0.25 + y2 * 0.75, w1 * 0.25 + w2 * 0.75]);
  }
  out.push(points[points.length - 1]);
  return out;
};

export default function FluidCanvas({
  engine = null,
  kit,
  lines,
  notes,
  silent = NONE,
  ink = "plain",
  picture = null,
  onAddLine,
  preview = false,
  label = "Inkwell sheet",
}) {
  const glRef = useRef(null);
  const overlayRef = useRef(null);
  const live = useRef({ lines, notes, silent, ink, picture, onAddLine, kit, draft: null, stir: [] });
  const flags = useRef({ clear: false, strokes: true });

  useEffect(() => {
    const prev = live.current;
    if (prev.kit !== kit || (lines.length === 0 && prev.lines.length > 0)) flags.current.clear = true;
    if (prev.lines !== lines || prev.kit !== kit) flags.current.strokes = true;
    live.current = { ...prev, lines, notes, silent, ink, picture, onAddLine, kit };
  }, [lines, notes, silent, ink, picture, onAddLine, kit]);

  useEffect(() => {
    const overlay = overlayRef.current;
    const g = overlay.getContext("2d");
    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 700;
    const lite = coarse || preview;
    let fluid = null;
    try {
      fluid = createFluid(glRef.current, { lite });
    } catch (error) {
      console.warn("Inkwell: no fluid, drawing without it", error);
    }
    if (process.env.NODE_ENV === "development" && !preview) window.__inkwellFluid = fluid;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let stirClock = 0;
    const blobs = []; // the fallback when there's no WebGL fluid
    const ripples = [];
    const pulses = []; // recent hits, so the bead that played can swell
    const flows = []; // held notes still pouring colour
    let drops = new Float32Array(256 * DROP_FLOATS);
    const seen = new WeakSet();

    const resize = () => {
      const rect = overlay.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, lite ? 1.5 : 2);
      W = rect.width;
      H = rect.height;
      overlay.width = Math.round(W * dpr);
      overlay.height = Math.round(H * dpr);
      // the water is soft; the threads and droplets drawn in it want a little more
      const sharp = Math.min(dpr, lite ? 1 : 1.5);
      fluid?.resize(Math.max(1, Math.round(W * sharp)), Math.max(1, Math.round(H * sharp)));
      flags.current.strokes = true;
    };
    const observer = new ResizeObserver(resize);
    observer.observe(overlay);
    resize();

    // A note played: its colour meets the water where the stroke met the lane,
    // in the instrument's own way (SPLASHES), and a ring runs out from it.
    const drop = (hit, count, now) => {
      const { kit: k } = live.current;
      const pal = k.palette;
      const lane = k.lanes[hit.lane];
      const color = pal.colors[hit.lane % pal.colors.length];
      const v = hit.v ?? 0.8;
      const y = (hit.lane + 0.5 + (hit.y ?? 0) * 0.5) / count;
      const size = (0.3 / count) * (0.6 + 0.6 * v);
      if (!fluid) {
        blobs.push({ x: hit.x * W, y: y * H, r: size * H * 2.2, color, born: performance.now() / 1000 });
        return;
      }
      const dye = (amount) => dyeOf(color, pal.dark, (pal.dark ? 0.8 : 1.2) * amount * v);
      const kind = lane ? splashOf(lane) : "drop";
      const left = (force) => {
        const angle = Math.PI + (Math.random() - 0.5) * 1.2;
        return [Math.cos(angle) * force, Math.sin(angle) * force];
      };
      if (kind === "burst") {
        fluid.splat(hit.x, y, 0, 0, dye(1.1), size * 0.7, { radial: 120 + 240 * v });
      } else if (kind === "ring") {
        fluid.splat(hit.x, y, 0, 0, dye(1.5), size * 0.5, { ring: size * 1.2, radial: 50 + 60 * v });
      } else if (kind === "smear") {
        fluid.splat(hit.x, y, ...left(40 + 60 * v), dye(0.6), size * 0.8);
      } else {
        fluid.splat(hit.x, y, ...left(50 + 110 * v), dye(1), size);
      }
      pulses.push({ lane: hit.lane, x: hit.x, time: now, v: 0.5 + 0.5 * v });
      ripples.push({ x: hit.x, y, born: now, strength: SPLASHES[kind].ripple * (0.5 + 0.5 * v) });
      if (ripples.length > 16) ripples.shift();
      const sustain = SPLASHES[kind].sustain;
      if (sustain > 0 && (hit.dur ?? 0) > 0.25) {
        flows.push({ x: hit.x, y, color, start: hit.time, end: hit.time + hit.dur, amount: sustain * v, size: size * 0.55 });
        if (flows.length > (lite ? MAX_FLOWS / 3 : MAX_FLOWS)) flows.shift();
      }
    };

    // The strokes, as the fluid paints them: threads in their ink, walls in the water.
    const syncStrokes = () => {
      const { lines: drawn, draft, kit: k, ink: inkId } = live.current;
      const pal = k.palette;
      // plain threads are clear glass with a faint cool tint; Echo and Shimmer keep a hint of their colour
      const tint = (id) => (id === "plain" ? (pal.dark ? "#c9d2ff" : "#a7b0c0") : inkColor(id, pal));
      const list = drawn.map((line) => ({
        points: line.points,
        color: tint(line.ink),
        alpha: line.source === "picture" ? 0.6 : 0.95,
        width: line.source === "picture" ? 0.6 : 1,
      }));
      if (draft && draft.length > 1) list.push({ points: draft, color: tint(inkId), alpha: 0.95, width: 1 });
      fluid.setStrokes(list);
      flags.current.strokes = false;
    };

    // Droplets: every note as a little lens of its lane's colour, and a clear
    // bead wherever a stroke plays a lane.
    // Beads: a clear drop wherever a stroke plays a lane. The notes themselves
    // aren't drawn; a bead swells and flashes its lane's colour when one plays.
    const buildDrops = (now) => {
      const { lines: drawn, notes: laneNotes, silent: off, draft, kit: k } = live.current;
      const count = laneNotes.length;
      const pal = k.palette;
      for (let i = pulses.length - 1; i >= 0; i--) if (now - pulses[i].time > PULSE || now < pulses[i].time - 1) pulses.splice(i, 1);
      let n = 0;
      const push = (x, y, size, alpha, hex, glass) => {
        if ((n + 1) * DROP_FLOATS > drops.length) {
          const bigger = new Float32Array(drops.length * 2);
          bigger.set(drops);
          drops = bigger;
        }
        const [r, gr, b] = hexRgb(hex);
        drops.set([x, y, size, alpha, r, gr, b, glass], n * DROP_FLOATS);
        n++;
      };
      const marks = draft && draft.length > 1 ? [...drawn, { events: findEvents(draft, count, W / H) }] : drawn;
      for (const line of marks) {
        line.events.forEach((list, lane) => {
          const muted = off.has(k.lanes[lane]?.id);
          for (const event of list) {
            let pulse = 0;
            for (const p of pulses) {
              if (p.lane === lane && Math.abs(p.x - event.x) < 0.02) pulse = Math.max(pulse, (1 - (now - p.time) / PULSE) * p.v);
            }
            const size = (event.shift ? 5 : 6.5) * (1 + 1.1 * pulse) * (preview ? 0.7 : 1);
            push(event.x, (lane + 0.5 + event.y * 0.5) / count, size, muted ? 0.4 : 0.9, pal.colors[lane % pal.colors.length], pulse * 0.9);
          }
        });
      }
      return { data: drops, count: n };
    };

    let tempo = PREVIEW_BPM;
    const draw = (position, now, hits, dt) => {
      const { lines: drawn, notes: laneNotes, silent: off, draft, kit: k, picture: pic, stir } = live.current;
      const count = laneNotes.length;
      if (!count || !W) return;
      const pal = k.palette;
      const colors = pal.colors;

      if (flags.current.clear) { fluid?.clear(); blobs.length = 0; flags.current.clear = false; }

      // new hits, once the audio clock reaches them; old ones are dropped
      let kept = 0;
      for (const hit of hits) {
        if (now - hit.time > 1.2) continue;
        hits[kept++] = hit;
        if (hit.time > now) continue;
        if (!seen.has(hit)) { seen.add(hit); drop(hit, count, now); }
      }
      hits.length = kept;

      if (fluid) {
        // the drawing hand stirs the water
        for (const s of stir.splice(0)) fluid.splat(s.x, s.y, s.dx, s.dy, s.color, s.r);
        // and a faint current keeps it alive between notes
        stirClock += dt;
        if (stirClock > STIR_EVERY) {
          stirClock = 0;
          const a = Math.random() * Math.PI * 2;
          fluid.splat(Math.random(), Math.random(), Math.cos(a) * 25, Math.sin(a) * 25, null, 0.2);
        }
        // held notes keep pouring, carried left with the notes
        const flow = ((tempo / 15) / STEPS) * fluid.simWidth();
        for (let i = flows.length - 1; i >= 0; i--) {
          const f = flows[i];
          if (now > f.end || f.end - now > 30) { flows.splice(i, 1); continue; }
          if (now < f.start) continue;
          const left = (1 - (now - f.start) / (f.end - f.start)) ** 0.6;
          fluid.splat(f.x, f.y, -flow, 0, dyeOf(f.color, pal.dark, (pal.dark ? 0.6 : 1) * f.amount * left * dt), f.size);
        }
        if (flags.current.strokes) syncStrokes();
        fluid.step(dt);
        for (let i = ripples.length - 1; i >= 0; i--) if (now - ripples[i].born > 1.6 || now < ripples[i].born - 1) ripples.splice(i, 1);
        fluid.render(hexRgb(pal.paper), pal.dark, {
          ripples: ripples.map((r) => ({ x: r.x, y: r.y, age: now - r.born, strength: r.strength })),
          drops: buildDrops(now),
        });
      }

      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, overlay.width, overlay.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!fluid) {
        g.fillStyle = pal.paper;
        g.fillRect(0, 0, W, H);
        const t = performance.now() / 1000;
        for (let i = blobs.length - 1; i >= 0; i--) {
          const b = blobs[i];
          const age = (t - b.born) / 3;
          if (age > 1) { blobs.splice(i, 1); continue; }
          const r = b.r * (0.6 + age);
          const grad = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
          grad.addColorStop(0, rgba(b.color, 0.35 * (1 - age)));
          grad.addColorStop(1, rgba(b.color, 0));
          g.fillStyle = grad;
          g.fillRect(b.x - r, b.y - r, r * 2, r * 2);
        }
      }

      // the traced picture, faintly, under its strokes
      if (pic?.image && pic.show) {
        const fit = fitPicture(pic.image, W / H);
        // multiply drops the picture's white paper; on dark paper it's inverted and screened
        g.globalCompositeOperation = pal.dark ? "screen" : "multiply";
        g.filter = pal.dark ? "grayscale(1) invert(1)" : "grayscale(1)";
        g.globalAlpha = pal.dark ? 0.18 : 0.22;
        g.drawImage(pic.image, fit.x * W, fit.y * H, fit.w * W, fit.h * H);
        g.globalAlpha = 1;
        g.filter = "none";
        g.globalCompositeOperation = "source-over";
      }

      if (fluid) return; // everything else is drawn in the water; below is the fallback

      const laneH = H / count;

      // lane bands: a hairline between lanes, and a dotted centre line
      if (!preview) {
        g.lineWidth = 1;
        for (let lane = 1; lane < count; lane++) {
          g.strokeStyle = rgba(pal.ink, 0.06);
          g.beginPath();
          g.moveTo(0, Math.round(lane * laneH) + 0.5);
          g.lineTo(W, Math.round(lane * laneH) + 0.5);
          g.stroke();
        }
      }
      // strokes
      const strokeLine = (points, inkId, source) => {
        const pts = smooth(points);
        g.strokeStyle = inkColor(inkId, pal);
        g.globalAlpha = source === "picture" ? 0.55 : 0.9;
        g.lineCap = "round";
        g.lineJoin = "round";
        for (let i = 0; i < pts.length - 1; i++) {
          const [x1, y1, w1 = 0.6] = pts[i];
          const [x2, y2, w2 = 0.6] = pts[i + 1];
          g.lineWidth = (source === "picture" ? 0.6 : 1) + ((w1 + w2) / 2) * (source === "picture" ? 1 : 2.2);
          g.beginPath();
          g.moveTo(x1 * W, y1 * H);
          g.lineTo(x2 * W, y2 * H);
          g.stroke();
        }
        g.globalAlpha = 1;
      };
      for (const line of drawn) strokeLine(line.points, line.ink, line.source);
      if (draft && draft.length > 1) strokeLine(draft, live.current.ink, "hand");

      // where each stroke plays a lane: a small ring in the lane's colour
      // (grazes sit off the centre line, where they touched)
      const marks = draft && draft.length > 1 ? [...drawn, { events: findEvents(draft, count, W / H) }] : drawn;
      if (!preview) {
        for (const line of marks) {
          line.events.forEach((list, lane) => {
            const muted = off.has(k.lanes[lane]?.id);
            for (const event of list) {
              const cx = event.x * W;
              const cy = (lane + 0.5 + event.y * 0.5) * laneH;
              g.beginPath();
              g.arc(cx, cy, event.shift ? 2.6 : 3.4, 0, Math.PI * 2);
              g.fillStyle = pal.paper;
              g.fill();
              g.lineWidth = 1.5;
              g.strokeStyle = muted ? rgba(pal.ink, 0.25) : colors[lane % colors.length];
              g.stroke();
            }
          });
        }
      }
    };

    // The preview keeps its own clock and finds its hits by checking which
    // notes passed a playing point since the last frame (no sound, no booking ahead).
    const own = { time: 0, position: 0, hits: [] };
    const previewTick = (dt) => {
      const from = own.position;
      own.time += dt;
      own.position += dt * (PREVIEW_BPM / 60) * 4;
      const to = own.position;
      live.current.notes.forEach((list, li) => {
        for (const line of live.current.lines) {
          for (const event of line.events[li] ?? []) {
            for (const note of list) {
              const base = note.s - event.x * STEPS;
              const p = base + Math.ceil((from - base) / STEPS) * STEPS;
              if (p > from && p <= to) own.hits.push({ lane: li, x: event.x, y: event.y, s: note.step, v: note.v * event.w, time: own.time });
            }
          }
        }
      });
    };

    const stop = createFrameLoop(overlay, (dt) => {
      if (preview) {
        previewTick(dt);
        draw(own.position, own.time, own.hits, dt);
      } else if (engine) {
        tempo = engine.tempo();
        draw(engine.position(), engine.now(), engine.hits, dt);
      } else {
        draw(0, 0, own.hits, dt);
      }
    });

    return () => {
      stop();
      observer.disconnect();
      fluid?.dispose();
    };
  }, [engine, preview]);

  // Pointer events cover mouse, pen and touch in one API. A pen gives real
  // pressure; for a mouse or finger, slower movement means a heavier stroke.
  const last = useRef(null);
  const toPoint = (event) => {
    const rect = overlayRef.current.getBoundingClientRect();
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const x = clamp((event.clientX - rect.left) / rect.width);
    const y = clamp((event.clientY - rect.top) / rect.height);
    let w = 0.6;
    if (event.pointerType === "pen" && event.pressure > 0) w = event.pressure;
    else if (last.current) {
      const dt = Math.max(1, event.timeStamp - last.current.t);
      const speed = Math.hypot(event.clientX - last.current.x, event.clientY - last.current.y) / dt; // px per ms
      w = Math.max(0.15, Math.min(1, 1.05 - speed * 0.45));
      w = last.current.w * 0.7 + w * 0.3; // smooth it
    }
    last.current = { x: event.clientX, y: event.clientY, t: event.timeStamp, w, px: x, py: y };
    return [x, y, w];
  };

  // Drawing stirs the water and trails a little of the stroke's ink.
  const stir = (point, prev, dt) => {
    const { kit: k, ink: inkId } = live.current;
    const pal = k.palette;
    const scale = 1 / Math.max(0.008, dt);
    const rect = overlayRef.current.getBoundingClientRect();
    live.current.stir.push({
      x: point[0],
      y: point[1],
      dx: (point[0] - prev[0]) * rect.width * scale * 0.18,
      dy: (point[1] - prev[1]) * rect.height * scale * 0.18,
      color: dyeOf(inkColor(inkId, pal), pal.dark, pal.dark ? 0.12 : 0.18),
      r: 0.012,
    });
  };

  const handlers = preview ? {} : {
    onPointerDown: (event) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      last.current = null;
      live.current.draft = [toPoint(event)];
    },
    onPointerMove: (event) => {
      const draft = live.current.draft;
      if (!draft) return;
      const rect = overlayRef.current.getBoundingClientRect();
      const before = last.current;
      const point = toPoint(event);
      const prev = draft[draft.length - 1];
      // skip tiny jitters so the stroke stays smooth
      if (Math.hypot((point[0] - prev[0]) * rect.width, (point[1] - prev[1]) * rect.height) > 3) {
        draft.push(point);
        flags.current.strokes = true;
        stir(point, prev, before ? (event.timeStamp - before.t) / 1000 : 0.016);
      }
    },
    onPointerUp: () => {
      const draft = live.current.draft;
      live.current.draft = null;
      flags.current.strokes = true;
      if (draft && draft.length > 1) live.current.onAddLine?.(draft);
    },
    onPointerCancel: () => { live.current.draft = null; },
  };

  return (
    <>
      <canvas ref={glRef} aria-hidden className="absolute inset-0 h-full w-full" />
      <canvas
        ref={overlayRef}
        role="img"
        aria-label={label}
        className="absolute inset-0 h-full w-full"
        style={{ touchAction: preview ? "auto" : "none", cursor: preview ? "inherit" : "crosshair" }}
        {...handlers}
      />
    </>
  );
}
