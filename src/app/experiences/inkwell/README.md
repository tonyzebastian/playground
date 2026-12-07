# Inkwell

`/experiences/inkwell`: paint the playheads. (It started as Line Score.)

## The idea

A timeline normally plays music with one straight playhead sweeping across the layers. Inkwell flips that around:

- Each kit has 7–8 instrument layers (lanes) that slide left continuously, looping one bar of 16ths.
- You paint brush strokes on top. They stand still and act as playheads, in any shape, as many as you like.
- Wherever a stroke meets a lane, the notes passing under that point play, and drop their colour into the water.

| Shape | What you hear |
| --- | --- |
| Straight vertical stroke | The loop as written, every layer in sync |
| Diagonal | Each layer arrives at a different moment: a canon or echo |
| Zigzag | Syncopation: the layers land off the beat in a pattern |
| Wave or circle | A layer crossed more than once stutters or repeats |
| A lane no stroke touches | That instrument is silent (drawing as a mixer) |
| Many strokes | Polyrhythm and density; a scribble becomes texture |

### The whole stroke counts

Each lane is a band, not just a line. Where and how a stroke meets the band changes the note:

- **Through the centre line**: the note plays as written.
- **A graze** (dips into the band without reaching the centre): the note moves up the scale near the top of the band and down near the bottom, up to 4 degrees, and plays softer the lighter the touch. On drum lanes a graze bends the pitch.
- **Angle**: a steep stroke plays short, clipped notes; a flat one lets them ring (0.6× to 4× the lane's note length).
- **Weight**: a heavier stroke (pen pressure, or a slower mouse or finger) plays louder.
- **Ink**: chosen per stroke in the bottom bar. *Ink* plays as written, *Echo* repeats every note twice, fading, a dotted eighth apart, and *Shimmer* adds the note an octave above (a flam on drums).

`findEvents()` in `geometry.js` turns a stroke into these events, once per stroke.

## Pictures

The picture button (or dropping an image on the sheet) traces a picture into strokes and plays it (`pictureTrace.js`, all in the browser):

1. The picture is fitted into the sheet on a 260-pixel-wide grey grid.
2. A line drawing (mostly light, a little dark ink, judged by Otsu's threshold) keeps its dark pixels. Anything else is treated as a photo, and its edges are found (Sobel, thinned, with hysteresis, as in Canny).
3. Those are thinned to one-pixel skeletons (Zhang–Suen), followed into chains and simplified (Ramer–Douglas–Peucker).
4. The longest chains are kept. The *Detail* slider sets how many (about 10 to 80). Each point's weight comes from how dark, or how sharp, the picture is there.

A picture's strokes replace the previous picture's; hand-drawn strokes stay. The picture shows faintly under its strokes (toggle in the popover).

## Kits

Pick one in the top bar. Each sets its own tempo, key, mood, swing, room and palette; the default is Ambient for now.

| Kit | Lanes | Paper |
| --- | --- | --- |
| Ambient | Pulse (timpani), Cello, Strings, Piano, Harp, Glock, Bells | Cool cream, indigo and rose dyes |
| Lo-fi | Kick, Snare (brushes), Hats, Shaker, Bass (upright pizzicato), Rhodes, Piano; vinyl dust | Sepia |
| Club | Kick, Clap, Hats, Acid, Stab (supersaw), Pluck, Perc, all synthesised | Deep indigo; the dye glows |
| Organic | Conga, Bongos, Log drum, Shaker, Marimba, Kalimba, Pizzicato, Flute | Warm off-white, earth dyes |

Samples are CC0: mostly VSCO 2 Community Edition, plus a few Freesound hits (kalimba, lo-fi drums, vinyl). `public/sounds/inkwell/CREDITS.md` lists every source. Only the current kit's samples load (Ambient ≈ 3.3 MB, the others less).

## Layout

A white page with the sheet in the middle: a rounded canvas in the kit's paper colour, full width less a margin, with every lane 64px tall (56px on phones). The canvas is as tall as its lanes and shrinks only when the window can't fit it. One toolbar sits under it: the music on the left, the drawing tools on the right (it wraps onto two rows on narrow screens). Change `--lane-height` in `InkwellStudio.module.css`.

## Controls

Built from the shadcn primitives on Base UI in `components/ui` (Popover, Select, Slider, Switch, Tooltip) plus `Knob.jsx`, and kept deliberately small. Space plays or stops; ⌘Z undoes.

- **Toolbar, music side**: Play, kit, tempo (drag the BPM label or type), key, mood (scales by feel: Minor, Major, Jazzy minor, Dreamy, Dark, Bluesy, Folk; hidden on phones), and a Sound popover with Volume, Room, Echo and Swing knobs plus *Lock to the beat* (strokes play on the nearest 16th).
- **Toolbar, drawing side**: ink, preset shapes, picture, undo, clear.
- **Lane chips** down the left edge: click one for that instrument's Mute, Solo, pattern (three per lane) and four knobs: Level, Tone (filter), Space (reverb send) and Busy (thins the pattern from the weakest beats up).

Knobs turn by dragging up or right (Shift for fine moves) or with the arrow keys; double-click resets a lane knob. Everything else a lane needs (envelope, note length, drive, chorus…) is set per kit in `inkwellKits.js`. Picking a kit resets the music and every lane to that kit's own.

## The water

`fluid.js` is a WebGL2 fluid (stable fluids, laid out after Pavel Dobryakov's MIT WebGL-Fluid-Simulation). Everything on the sheet is drawn in it, in one GPU pass, so the strokes and notes share the water's softness and colour fringes instead of sitting on top as a diagram:

- **Strokes** are walls in the water and glass threads on its surface. The flow parts around them, so colour piles up and curls against a stroke and seeps slowly past it (walls are 82% solid). A thread has no colour of its own: it deepens the colour flowing under it (pale glass over bare paper), bends what is behind it, sways a little with the current, and Echo and Shimmer give it only a hint of blue or rose.
- **Notes aren't drawn**: only where they play. A clear bead (a small glass lens) sits on the thread wherever a stroke plays a lane, and swells and flashes its lane's colour each time a note plays there.
- **Hits** send a ripple through the water.
- **Each instrument splashes its own way** (`SPLASHES` and `splashOf()` in `FluidCanvas.jsx`):
  - drums *burst*: colour flung outward;
  - bells and glock make a *ring*;
  - plucked and struck notes fall as a *drop*;
  - bowed, blown and held sounds (cello, strings, flute, stab, Rhodes, acid) *smear*: they keep pouring colour for as long as the note sounds, carried left at the speed of the notes.

  So a flat stroke, which holds notes longer, leaves longer trails.
- Drawing stirs the water and trails a little of the stroke's ink, and a faint current keeps it moving between notes.

Light paper and dark paper paint the dye differently:

- On light paper the dye is *absorbance*: the picture is `paper × e^(−dye)`, like ink in water, so overlapping colours deepen toward black.
- On dark paper (Club) it is light: `paper + (1 − e^(−dye))`, an aura.

The display pass shifts the red and blue channels a little along the dye's slope, which gives every edge a thin chromatic fringe.

Where the tuning lives:

- Vorticity and dissipation are in `config` in `createFluid`.
- Splash sizes, forces and pour rates are in `drop()` and `SPLASHES` in `FluidCanvas.jsx`.
- The look of the droplets and threads is in the `display` and `DROP_FRAG` shaders.

Where WebGL2 can't render to float textures, the canvas falls back to flat 2D drawing with soft gradient blobs. Phones and the gallery card run a smaller simulation.

## Files

| File | Role |
| --- | --- |
| `inkwellKits.js` | Kits: lanes, instruments, patterns (drums as strings, melodies as scale degrees), palettes, defaults. `laneNotes()` turns a lane's pattern, density, swing, key and scale into notes; `midiAt(shift)` moves one along the scale |
| `inkwellState.js` | What the controls change and where they start: lane and sound knobs, moods, kit reset values, flattening them into lane params |
| `inkwellEngine.js` | Plain-JS audio engine: loads a kit's samples, builds a channel strip per lane, books hits ahead on the Web Audio clock, applies hold, shift and ink |
| `inkwellSynths.js` | The synthesised instruments: Club's drum machine and synths, Lo-fi's FM Rhodes |
| `geometry.js` | Strokes as points `[x, y, w]`; `findEvents()` per lane (crossings and grazes); inks; preset shapes |
| `pictureTrace.js` | Picture → strokes |
| `fluid.js` | The WebGL fluid, and everything drawn in it: stroke threads and walls, droplets, ripples |
| `FluidCanvas.jsx` | The sheet: feeds the fluid each frame (splashes, held-note flows, droplets, ripples), pointer drawing, the faint picture, and a 2D fallback. Uses `createFrameLoop` |
| `InkwellControls.jsx` | Top bar, bottom bar, lane chips and their popovers |
| `Knob.jsx` | The knob |
| `InkwellStudio.jsx` | The page: state, keys, picture drop |
| `InkwellPreview.jsx` | Silent self-playing sheet for the home gallery card |

Samples are rebuilt by `python3 scripts/inkwell/build_samples.py [instrument …]` (needs ffmpeg). It downloads, trims, normalises and encodes each source and rewrites `manifest.json` and `CREDITS.md`.

### Adding things

- **A pattern**: add a `pattern(id, label, notes)` to a lane in `inkwellKits.js`; it appears in that lane's popover. Keep labels short: three sit side by side.
- **A sampled instrument**: add it to `INSTRUMENTS` in the build script, run it for that id, then use `instrument: { sample: "<id>" }` on a lane.
- **A synth**: add a case to `buildSynth()` and use `instrument: { synth: "<kind>" }`.
- **A kit**: add an entry to `KITS` with its lanes, `space` and `palette` (`dark: true` makes the dye glow on dark paper).
- **An ink**: add it to `INKS` in `geometry.js`, its colour to `INK_COLORS` in `FluidCanvas.jsx`, and what it does in `book()` in the engine.

## Timing

`setInterval` and `requestAnimationFrame` are too uneven to play rhythm on. So:

1. Every 25 ms the engine books every hit due in the next 0.15 s at exact times on the Web Audio clock.
2. Each booked hit is pushed to `engine.hits` with its audio time. The canvas blooms it only once the audio clock passes that time, so sight and sound agree.
3. A tempo change re-anchors `t0`/`p0` so the sheet doesn't jump. During a kit switch nothing is booked until the new kit's notes arrive.
4. A lane never fires twice within 50 ms (`MIN_GAP`), so a busy picture stays music rather than a buzz.

The key formula: a note on step `s` sits at `x = ((s - position) mod 16) / 16`, so a crossing at `x = c / 16` is reached when `position = s - c` (plus whole loops). Strokes never move, so crossings are found once per stroke, never per frame.

## In development

`window.__inkwell` is the running engine (`status()`, `hits`, `position()`); `window.__inkwellFluid` is the fluid (`splat()`, `probe(x, y)` reads the velocity there).

## Prior art

Xenakis' UPIC (drawings into sound), IanniX (triggers, curves and cursors), Fugue Machine (several playheads over one roll), Chrome Music Lab's Kandinsky (store strokes as points), Electroplankton (the art-first tone).
