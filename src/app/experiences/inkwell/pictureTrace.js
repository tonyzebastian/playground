// Turn a picture into strokes the sheet can play: the same [x, y, w] points a
// hand drawing makes, so nothing on the sound side knows the difference.
//
// 1. Fit the picture into the sheet (contain) on a small grey grid.
// 2. Find its lines:
//    - a line drawing (mostly light, a little dark ink) → the dark pixels;
//    - anything else (a photo) → its edges (Sobel, thinned to one pixel,
//      kept where strong, like Canny).
// 3. Thin those to one-pixel skeletons (Zhang–Suen) and follow them into chains.
// 4. Simplify each chain, keep the longest ones, and give every point a weight
//    from how dark (or how sharp) the picture is there.

const GRID = 260; // working width in pixels; plenty for strokes, fast to trace

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't a picture this browser can open.")); };
    image.src = url;
  });
}

// Where the picture sits on a sheet of this aspect, in 0–1 units (contain, centred).
export function fitPicture(image, aspect) {
  const ratio = image.naturalWidth / image.naturalHeight;
  const pad = 0.06;
  let w = 1 - pad * 2;
  let h = (w * aspect) / ratio;
  if (h > 1 - pad * 2) { h = 1 - pad * 2; w = (h * ratio) / aspect; }
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

function greyscale(image, aspect) {
  const width = GRID;
  const height = Math.max(8, Math.round(GRID / aspect));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff";
  g.fillRect(0, 0, width, height);
  const fit = fitPicture(image, aspect);
  g.drawImage(image, fit.x * width, fit.y * height, fit.w * width, fit.h * height);
  const { data } = g.getImageData(0, 0, width, height);
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) {
    const a = data[i * 4 + 3] / 255; // transparent pixels read as white paper
    lum[i] = 1 - a + a * (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }
  return { lum, width, height, fit };
}

function blur(src, width, height) {
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const k = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
          sum += src[yy * width + xx] * k;
          n += k;
        }
      }
      out[y * width + x] = sum / n;
    }
  }
  return out;
}

// Otsu's threshold: the grey level that best splits ink from paper.
function otsu(lum) {
  const bins = new Array(64).fill(0);
  lum.forEach((v) => { bins[Math.min(63, Math.floor(v * 64))]++; });
  const total = lum.length;
  let sumAll = 0;
  bins.forEach((c, i) => { sumAll += i * c; });
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let threshold = 32;
  for (let i = 0; i < 64; i++) {
    wB += bins[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * bins[i];
    const between = wB * wF * (sumB / wB - (sumAll - sumB) / wF) ** 2;
    if (between > best) { best = between; threshold = i; }
  }
  return (threshold + 0.5) / 64;
}

function edges(lum, width, height) {
  const mag = new Float32Array(lum.length);
  const dir = new Uint8Array(lum.length);
  const at = (x, y) => lum[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      mag[y * width + x] = Math.hypot(gx, gy);
      const angle = ((Math.atan2(gy, gx) * 180) / Math.PI + 180) % 180;
      dir[y * width + x] = angle < 22.5 || angle >= 157.5 ? 0 : angle < 67.5 ? 1 : angle < 112.5 ? 2 : 3;
    }
  }
  // keep only the ridge of each edge (non-maximum suppression)
  const thin = new Float32Array(lum.length);
  const steps = [[1, 0], [1, 1], [0, 1], [-1, 1]];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const [dx, dy] = steps[dir[i]];
      if (mag[i] >= mag[i + dy * width + dx] && mag[i] >= mag[i - dy * width - dx]) thin[i] = mag[i];
    }
  }
  // strong edges, plus weaker ones joined to them (hysteresis)
  const sorted = Array.from(thin).filter((v) => v > 0).sort((a, b) => a - b);
  const high = Math.max(0.15, sorted[Math.floor(sorted.length * 0.86)] ?? 0.3);
  const low = high * 0.45;
  const mask = new Uint8Array(lum.length);
  const stack = [];
  thin.forEach((v, i) => { if (v >= high) { mask[i] = 1; stack.push(i); } });
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
        const j = yy * width + xx;
        if (!mask[j] && thin[j] >= low) { mask[j] = 1; stack.push(j); }
      }
    }
  }
  const strength = new Float32Array(lum.length);
  thin.forEach((v, i) => { strength[i] = Math.min(1, v / (high * 1.6)); });
  return { mask, strength };
}

// Zhang–Suen thinning: peel a shape down to its one-pixel skeleton.
function thinMask(mask, width, height) {
  const P = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : mask[y * width + x]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove = [];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!mask[y * width + x]) continue;
          const n = [P(x, y - 1), P(x + 1, y - 1), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1), P(x - 1, y + 1), P(x - 1, y), P(x - 1, y - 1)];
          const b = n.reduce((a, v) => a + v, 0);
          if (b < 2 || b > 6) continue;
          let a = 0;
          for (let k = 0; k < 8; k++) if (!n[k] && n[(k + 1) % 8]) a++;
          if (a !== 1) continue;
          if (pass === 0 ? n[0] * n[2] * n[4] || n[2] * n[4] * n[6] : n[0] * n[2] * n[6] || n[0] * n[4] * n[6]) continue;
          remove.push(y * width + x);
        }
      }
      remove.forEach((i) => { mask[i] = 0; });
      if (remove.length) changed = true;
    }
  }
  return mask;
}

const NEIGHBOURS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// Follow the skeleton into chains of pixels, starting from loose ends first.
function chains(mask, width, height) {
  const seen = new Uint8Array(mask.length);
  const degree = (x, y) => NEIGHBOURS.reduce((n, [dx, dy]) => {
    const xx = x + dx;
    const yy = y + dy;
    return n + (xx >= 0 && yy >= 0 && xx < width && yy < height && mask[yy * width + xx] ? 1 : 0);
  }, 0);
  const follow = (start) => {
    const out = [];
    let i = start;
    let heading = null;
    while (i !== -1) {
      seen[i] = 1;
      const x = i % width;
      const y = (i - x) / width;
      out.push([x, y]);
      let next = -1;
      let bestTurn = 9;
      NEIGHBOURS.forEach(([dx, dy], k) => {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= width || yy >= height) return;
        const j = yy * width + xx;
        if (!mask[j] || seen[j]) return;
        // prefer carrying straight on
        const turn = heading === null ? 0 : Math.min(Math.abs(k - heading), 8 - Math.abs(k - heading));
        if (turn < bestTurn) { bestTurn = turn; next = j; heading = k; }
      });
      i = next;
    }
    return out;
  };
  const list = [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || seen[i]) continue;
      const x = i % width;
      if (pass === 0 && degree(x, (i - x) / width) !== 1) continue; // ends first, then loops
      list.push(follow(i));
    }
  }
  return list;
}

// Ramer–Douglas–Peucker: drop points that sit on a straight run.
function simplify(points, epsilon) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  let far = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
    if (d > far) { far = d; index = i; }
  }
  if (far <= epsilon) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1), epsilon).slice(0, -1), ...simplify(points.slice(index), epsilon)];
}

// detail 0–1: how many strokes to keep (a few bold lines … a busy sketch).
export function tracePicture(image, aspect, detail = 0.5) {
  const { lum, width, height, fit } = greyscale(image, aspect);
  const threshold = otsu(lum);
  const darkShare = lum.reduce((n, v) => n + (v < threshold ? 1 : 0), 0) / lum.length;
  const drawing = darkShare < 0.18 && threshold > 0.35;

  let mask;
  let weightAt;
  if (drawing) {
    mask = new Uint8Array(lum.length);
    lum.forEach((v, i) => { mask[i] = v < threshold ? 1 : 0; });
    weightAt = (i) => Math.min(1, Math.max(0.2, (threshold - lum[i]) / threshold + 0.35));
  } else {
    const found = edges(blur(blur(lum, width, height), width, height), width, height);
    mask = found.mask;
    weightAt = (i) => 0.25 + 0.75 * found.strength[i];
  }
  // the picture's own border against the padding isn't a line in the picture
  const inset = 3;
  const x0 = fit.x * width + inset;
  const x1 = (fit.x + fit.w) * width - inset;
  const y0 = fit.y * height + inset;
  const y1 = (fit.y + fit.h) * height - inset;
  for (let i = 0; i < mask.length; i++) {
    const x = i % width;
    const y = (i - x) / width;
    if (x < x0 || x > x1 || y < y0 || y > y1) mask[i] = 0;
  }
  thinMask(mask, width, height);

  const keep = Math.round(10 + detail * 70);
  const minLength = Math.round(14 - detail * 8);
  const strokes = chains(mask, width, height)
    .filter((chain) => chain.length >= minLength)
    .sort((a, b) => b.length - a.length)
    .slice(0, keep)
    .map((chain) => simplify(chain, 0.8).map(([x, y]) => [x / width, y / height, weightAt(y * width + x)]))
    .filter((points) => points.length > 1);
  return { kind: drawing ? "drawing" : "photo", strokes };
}
