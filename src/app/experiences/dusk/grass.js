import { BufferGeometry, Float32BufferAttribute } from "three";

// Coordinates are on a 1600 × 900 film gate, measured from the lower left.
// Each group is projected at a different distance from the lens.
export const planes = ["distant", "middle", "sharp", "nearField"];

const stems = {
  sharp: [
    // Root x, tip x/y, sideways bow, head length, scale
    [445, 919, 642, -64, 229, 1.13],
    [445, 505, 688, -26, 195, 0.92],
    [605, 1160, 437, -65, 222, 0.99],
    [140, 368, 387, -14, 132, 0.7],
    [1300, 1630, 570, -56, 183, 0.85],
  ],
  middle: [
    [415, 772, 802, -18, 151, 0.77],
    [470, 699, 369, -20, 148, 0.92],
    [900, 1265, 567, -60, 292, 1.35],
    [897, 1452, 398, -120, 221, 1.05],
    [270, 297, 563, -59, 212, 1.1],
    [82, 452, 306, -35, 205, 1.18],
    [428, 174, 410, 67, 198, 0.99],
  ],
  distant: [
    [103, 481, 446, -40, 200, 1.8],
    [200, 175, 726, 63, 270, 2.1],
    [70, 283, 484, -15, 271, 1.75],
    [820, 1100, 380, -70, 155, 1.35],
    [1001, 1310, 640, -55, 341, 2.1],
    [1050, 1607, 626, -105, 305, 1.74],
    [1435, 1670, 785, -43, 330, 2.23],
    [432, 669, 349, -19, 186, 1.3],
  ],
  nearField: [
    [-150, 195, 1120, -45, 460, 5.3],
    [10, 318, 572, -96, 338, 3.7],
    [1240, 1747, 595, -137, 467, 3.1],
    [810, 1497, 290, -87, 263, 2.35],
  ],
};

const point = (p, angle, length) => [p[0] + Math.sin(angle) * length, p[1] + Math.cos(angle) * length];

export function makeGrass(plane) {
  let seed = 61287 + planes.indexOf(plane) * 719;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const positions = [],
    motion = [],
    indices = [];
  let root, phase, threshold;

  // Connected strips sampled along quadratic stems. Seeds swell into pointed
  // husks, then taper into awns finer than a pixel.
  function strip(a, control, b, base, tip, steps, spindle = false) {
    const start = positions.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        s = 1 - t;
      const x = s * s * a[0] + 2 * s * t * control[0] + t * t * b[0];
      const y = s * s * a[1] + 2 * s * t * control[1] + t * t * b[1];
      const dx = s * (control[0] - a[0]) + t * (b[0] - control[0]);
      const dy = s * (control[1] - a[1]) + t * (b[1] - control[1]);
      const w =
        (spindle ? base * Math.pow(Math.sin(t * Math.PI), 0.74) * (1.3 - 0.6 * t) : s * base + t * tip) /
        Math.max(0.01, Math.hypot(dx, dy));
      for (const side of [-1, 1]) {
        positions.push(x + dy * w * side, y - dx * w * side, side);
        motion.push(root, phase, threshold, spindle ? t : 0);
      }
      if (i) {
        const k = start + i * 2;
        indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }

  function seedHead(origin, angle, size) {
    const count = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < count; i++) {
      const sign = i % 2 ? -1 : 1;
      const theta = angle + sign * (0.12 + rand() * 0.58);
      const base = point(origin, angle, i * 3.6 * size);
      if (i)
        strip(
          point(origin, angle, (i - 1) * 3.6 * size),
          point(origin, angle, (i - 0.5) * 3.6 * size),
          base,
          0.5 * size,
          0.38 * size,
          1,
        );
      const length = (9 + rand() * 11) * size;
      const end = point(base, theta, length);
      strip(
        base,
        point(base, theta + sign * 0.21, length * 0.58),
        end,
        (1.1 + rand() * 1.5) * size,
        0,
        5,
        true,
      );
      if (rand() > 0.25)
        strip(
          end,
          point(end, theta, 4 * size),
          point(end, theta - sign * 0.09, (6 + rand() * 12) * size),
          0.38 * size,
          0.06 * size,
          2,
        );
    }
  }

  function grow([x, tx, ty, bow, len, size], order) {
    root = x;
    phase = rand() * 6.28;
    threshold = order;
    const start = [x, -110],
      tip = [tx, ty],
      ctrl = [(x + tx) / 2 + bow, (ty - 110) * 0.5];
    const length = Math.hypot(tx - x, ty + 110);
    const angle = Math.atan2(tx - ctrl[0], ty - ctrl[1]);
    strip(start, ctrl, tip, 3.4 * size, 0.62 * size, 26);
    for (let i = 0; i < 10; i++) {
      const t = (i + rand() * 0.7) / 10;
      const f = 1 - ((1 - t) * len) / length;
      const joint = [x + (tx - x) * f + 2 * f * (1 - f) * bow, -110 + (ty + 110) * f];
      const sign = i % 2 ? -1 : 1;
      const theta = angle + sign * (0.37 + rand() * 0.94);
      const reach = len * (0.07 + 0.19 * rand()) * (1 - 0.62 * t);
      const mid = point(joint, theta, reach * 0.6);
      const end = point(mid, theta * 0.48 + angle * 0.52, reach * 0.56);
      strip(joint, mid, end, 0.88 * size, 0.5 * size, 6);
      seedHead(end, theta * 0.58 + angle * 0.42, size * (0.65 + rand() * 0.45));
      if (i < 6) {
        const junction = [(joint[0] + 2 * mid[0] + end[0]) * 0.25, (joint[1] + 2 * mid[1] + end[1]) * 0.25];
        const fork = point(junction, theta + sign * 0.52, reach * 0.45);
        strip(junction, point(junction, theta, reach * 0.2), fork, 0.45 * size, 0.27 * size, 3);
        seedHead(fork, theta + sign * 0.46, size * 0.72);
      }
    }
    seedHead(tip, angle, size * 0.8);
  }
  stems[plane].forEach((spec, i) => grow(spec, (i + 0.25) / stems[plane].length));
  // Tufted banks at the edges. Leave a low opening below the reflection.
  const near = plane === "nearField";
  const count = near ? 320 : plane === "sharp" ? 38 : 102;
  for (let i = 0; i < count; i++) {
    root = rand() * 2000 - 200;
    phase = rand() * 6.28;
    threshold = rand() * 1.5;
    const edge = Math.abs(root / 800 - 1);
    const h =
      (166 + edge * edge * 350 + 57 * Math.sin(0.006 * root) + 40 * Math.cos(0.012 * root)) *
      (0.38 + rand() * 0.74);
    const lean = (rand() - 0.33) * 410;
    strip(
      [root, -92],
      [root + lean * 0.19, h * (0.61 + rand() * 0.52)],
      [root + lean, h],
      near ? 11 + rand() * 42 : 2 + rand() * 4,
      0.13,
      10,
    );
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("motion", new Float32BufferAttribute(motion, 4));
  geometry.setIndex(indices);
  return geometry;
}

export const stemVertex = `
attribute vec4 motion;
uniform float time, wind, flutter, density;
varying vec3 vStem;

// Sample the same breeze at neighbouring stems. Randomise the events, never
// individual frames, so pausing and changing the playback speed stay smooth.
float windHash(float n) {
  float x = fract((n+31.7)*.1031);
  x *= x+33.33;
  return fract(x*(x+x));
}
float drift(float t) {
  float i = floor(t);
  return mix(windHash(i),windHash(i+1.),smoothstep(0.,1.,fract(t)))*2.-1.;
}

void main() {
  vec2 p = position.xy;
  vec2 root = vec2(motion.x,-110.);
  float phase = motion.y;
  float h = (p.y+110.)/850.;
  float flex = .5+.5*cos(phase);
  float t = time - root.x*.00135 - h*(.18+.26*flex) - .16*sin(phase);

  // The leading edge arrives faster than the grass straightens. Both ends
  // of each interval are calm, even when successive gusts differ in length.
  float eventId = floor(t/11.);
  float age = mod(t,11.) - (.55+3.1*windHash(eventId));
  float rise = 1.45+.85*windHash(eventId+14.)+.25*flex;
  float fall = 2.6+1.15*windHash(eventId+37.)+.55*flex;
  float push = smoothstep(0.,rise,age)*(1.-smoothstep(rise,rise+fall,age));
  float gust = push*(.56+.54*windHash(eventId+71.));

  // Slow wander between gusts. Small eddies ruffle the tips as the wind
  // picks up, then the stems ease back a little past their resting pose.
  float bend = .018*drift(t*.27+8.) + .009*drift(t*.47+phase*3.);
  bend += gust*(.078+.015*drift(t*1.35+phase*.31));
  bend -= .009*push*sin(3.8*(age-rise)-flex);
  float flutterTime = 1.55*t+phase+3.4*(eventId+smoothstep(0.,rise+fall,age));
  bend += flutter*h*(.0009+.0045*gust)*sin(flutterTime+p.x*.008);
  float a = wind*h*bend*(.72+.46*flex);
  p = root+mat2(cos(a),-sin(a),sin(a),cos(a))*(p-root);
  vec2 uv = p/vec2(1600.,900.);
  vStem = vec3(uv,position.z*.5+.5+motion.w*.15);
  gl_Position = motion.z > density ? vec4(2.,2.,0.,1.) : vec4(uv*2.-1.,0.,1.);
}
`;

export const stemFragment = `
varying vec3 vStem;
uniform vec2 sun;
void main() {
  float rim = exp(-length((vStem.xy-sun)*vec2(1.778,1.))*8.);
  vec3 base = vec3(.003,.003,.008);
  vec3 transmission = vec3(.135,.044,.008)*rim*pow(vStem.z,4.);
  gl_FragColor = vec4(base+transmission,1.);
}
`;
