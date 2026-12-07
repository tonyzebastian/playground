// A small WebGL2 fluid: dye carried by a swirling velocity field (Jos Stam's
// stable fluids, laid out after Pavel Dobryakov's WebGL-Fluid-Simulation, MIT).
// Everything on the sheet is drawn here, in the water, so it all shares one look:
//
//   dye       notes splat colour into it; drawing stirs it
//   strokes   solid obstacles the water flows around, drawn as glass threads that
//             bend the colour behind them and tint it with their ink
//   droplets  the notes: little lenses of their lane's colour that magnify the
//             water as they slide, plus clear beads where a stroke plays a lane
//   ripples   a hit sends a ring through the water
//
// On light paper the dye is absorbance, not colour: the picture is
// paper × e^(−dye), like ink in water, so a blue and a red drop overlap into
// near-black with coloured rims. On dark paper the dye glows: paper + (1 − e^(−dye)).
// The display pass also splits the dye's channels a little along its slope,
// which gives every edge a thin chromatic fringe.
//
// createFluid returns null where WebGL2 can't render to float textures.

const MAX_RIPPLES = 16;

const VERT = `
precision highp float;
attribute vec2 aPosition;
varying vec2 vUv, vL, vR, vT, vB;
uniform vec2 texelSize;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const HEAD = "precision highp float; precision highp sampler2D; varying vec2 vUv, vL, vR, vT, vB;";

// Light paper absorbs, dark paper glows. Shared by the display and the droplets.
const PAINT = `
  uniform vec3 paper; uniform float dark;
  vec3 paint (vec3 dye) { return dark > 0.5 ? paper + (1.0 - exp(-dye)) : paper * exp(-dye); }
  vec3 absorb (vec3 c) { return -log(max(c, vec3(0.04))); }
`;

// Walls: a cell inside a stroke is solid.
// Walls: a cell inside a stroke is mostly solid. Not entirely: a little water
// seeps through, so colour piles up against a stroke and bleeds past it slowly
// instead of being cut off in a hard edge.
const SOLID = "uniform sampler2D uObstacle; float solid (vec2 uv) { return 0.82 * smoothstep(0.2, 0.7, texture2D(uObstacle, uv).r); }";

const FRAG = {
  copy: `${HEAD} uniform sampler2D uTexture; void main () { gl_FragColor = texture2D(uTexture, vUv); }`,
  scale: `${HEAD} uniform sampler2D uTexture; uniform float value; void main () { gl_FragColor = value * texture2D(uTexture, vUv); }`,
  // A splat: a soft round blob, or a ring (ring > 0), pushing one way or outward (radial).
  splat: `${HEAD}
    uniform sampler2D uTarget; uniform float aspectRatio, radius, ring, radial; uniform vec3 color; uniform vec2 point;
    void main () {
      vec2 p = vUv - point; p.x *= aspectRatio;
      float d = length(p);
      float w = ring > 0.0 ? exp(-pow(d - ring, 2.0) / radius) : exp(-d * d / radius);
      vec3 push = radial > 0.0 ? vec3(normalize(p + 1e-6) * radial, 0.0) : color;
      gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + w * push, 1.0);
    }`,
  advection: `${HEAD}
    uniform sampler2D uVelocity, uSource; uniform vec2 texelSize; uniform float dt, dissipation;
    void main () {
      vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
      gl_FragColor = texture2D(uSource, coord) / (1.0 + dissipation * dt);
    }`,
  divergence: `${HEAD} ${SOLID}
    uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).x, R = texture2D(uVelocity, vR).x;
      float T = texture2D(uVelocity, vT).y, B = texture2D(uVelocity, vB).y;
      vec2 C = texture2D(uVelocity, vUv).xy;
      if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x;
      if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
      L *= 1.0 - solid(vL); R *= 1.0 - solid(vR); T *= 1.0 - solid(vT); B *= 1.0 - solid(vB);
      gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
    }`,
  curl: `${HEAD}
    uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).y, R = texture2D(uVelocity, vR).y;
      float T = texture2D(uVelocity, vT).x, B = texture2D(uVelocity, vB).x;
      gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
    }`,
  vorticity: `${HEAD}
    uniform sampler2D uVelocity, uCurl; uniform float curl, dt;
    void main () {
      float L = texture2D(uCurl, vL).x, R = texture2D(uCurl, vR).x;
      float T = texture2D(uCurl, vT).x, B = texture2D(uCurl, vB).x, C = texture2D(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 0.0001;
      force *= curl * C; force.y *= -1.0;
      vec2 velocity = texture2D(uVelocity, vUv).xy + force * dt;
      gl_FragColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);
    }`,
  pressure: `${HEAD} ${SOLID}
    uniform sampler2D uPressure, uDivergence;
    void main () {
      float C = texture2D(uPressure, vUv).x;
      float L = mix(texture2D(uPressure, vL).x, C, solid(vL)), R = mix(texture2D(uPressure, vR).x, C, solid(vR));
      float T = mix(texture2D(uPressure, vT).x, C, solid(vT)), B = mix(texture2D(uPressure, vB).x, C, solid(vB));
      float div = texture2D(uDivergence, vUv).x;
      gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
    }`,
  gradient: `${HEAD} ${SOLID}
    uniform sampler2D uPressure, uVelocity;
    void main () {
      float C = texture2D(uPressure, vUv).x;
      float L = mix(texture2D(uPressure, vL).x, C, solid(vL)), R = mix(texture2D(uPressure, vR).x, C, solid(vR));
      float T = mix(texture2D(uPressure, vT).x, C, solid(vT)), B = mix(texture2D(uPressure, vB).x, C, solid(vB));
      vec2 velocity = (texture2D(uVelocity, vUv).xy - vec2(R - L, T - B)) * (1.0 - solid(vUv));
      gl_FragColor = vec4(velocity, 0.0, 1.0);
    }`,
  display: `${HEAD} ${PAINT}
    uniform sampler2D uDye, uStrokes, uVelocity; uniform vec2 dyeTexel, pixel; uniform float fringe, aspect, time;
    uniform vec4 uRipples[${MAX_RIPPLES}]; // x, y, age (s), strength
    float hash (vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float amount (vec2 uv) { return dot(texture2D(uDye, uv).rgb, vec3(1.0)); }
    void main () {
      // ripples bend where we look into the water
      vec2 warp = vec2(0.0);
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        vec4 r = uRipples[i];
        if (r.w <= 0.0) continue;
        vec2 d = (vUv - r.xy) * vec2(aspect, 1.0);
        float dist = length(d);
        float front = 0.02 + r.z * 0.22;
        float band = exp(-pow((dist - front) * 55.0, 2.0)) * sin((dist - front) * 160.0);
        warp += d / (dist + 1e-4) / vec2(aspect, 1.0) * band * r.w * exp(-r.z * 2.6) * 0.004;
      }
      // strokes: glass threads in the water. The current sways them a little
      // (where we read the thread is pushed by the flow), and they bend the
      // colour behind them like a lens.
      vec2 flow = texture2D(uVelocity, vUv).xy;
      vec2 sway = flow * pixel * 0.025 + vec2(sin(time * 1.1 + vUv.y * 38.0), cos(time * 0.9 + vUv.x * 31.0)) * pixel * 0.7;
      vec2 tuv = vUv - sway + warp;
      vec4 thread = texture2D(uStrokes, tuv);
      vec2 px = pixel * 1.5;
      float tl = texture2D(uStrokes, tuv - vec2(px.x, 0.0)).a, tr = texture2D(uStrokes, tuv + vec2(px.x, 0.0)).a;
      float tb = texture2D(uStrokes, tuv - vec2(0.0, px.y)).a, tt = texture2D(uStrokes, tuv + vec2(0.0, px.y)).a;
      vec2 slope = vec2(tr - tl, tt - tb);
      float a = thread.a;
      vec2 uv = vUv + warp - slope * pixel * 7.0;

      float l = amount(uv - vec2(dyeTexel.x, 0.0)), r = amount(uv + vec2(dyeTexel.x, 0.0));
      float b = amount(uv - vec2(0.0, dyeTexel.y)), t = amount(uv + vec2(0.0, dyeTexel.y));
      vec2 grad = vec2(r - l, t - b);
      vec2 o = grad / (length(grad) + 0.4) * dyeTexel * fringe;
      vec3 dye = vec3(texture2D(uDye, uv + o).r, texture2D(uDye, uv).g, texture2D(uDye, uv - o).b);
      // inside a thread the water's own colour runs deeper: over rose water the
      // thread is deep rose, over bare paper a pale glass line
      dye *= 1.0 + a * 1.4;
      vec3 col = paint(dye);

      // a light touch of the stroke's ink, a darker rim where the glass curves
      // away, and a light catching its upper edge
      float rim = clamp(length(slope) * 1.6, 0.0, 1.0);
      col = dark > 0.5 ? col + thread.rgb * a * 0.22 : col * exp(-absorb(thread.rgb) * a * 0.4);
      col *= 1.0 - rim * (dark > 0.5 ? 0.06 : 0.08);
      col += max(0.0, dot(slope, vec2(-0.5, 0.85))) * 0.45;

      col += (hash(gl_FragCoord.xy) - 0.5) / 255.0 * 2.0; // dither away banding
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// Droplets are points: a dome over a soft shadow, refracting the dye beneath.
const DROP_VERT = `
precision highp float;
attribute vec2 aPos; attribute float aSize, aAlpha, aGlass; attribute vec3 aColor;
varying vec2 vCenter; varying float vSize, vAlpha, vGlass; varying vec3 vColor;
void main () {
  vCenter = aPos; vSize = aSize; vAlpha = aAlpha; vGlass = aGlass; vColor = aColor;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = aSize;
}`;

const DROP_FRAG = `
precision highp float; precision highp sampler2D;
uniform sampler2D uDye; uniform vec2 viewport;
${PAINT}
varying vec2 vCenter; varying float vSize, vAlpha, vGlass; varying vec3 vColor;
void main () {
  vec2 p = gl_PointCoord * 2.0 - 1.0; p.y = -p.y;
  p /= 0.78; // the dome fills 78% of the point; the rest is its shadow
  float r = length(p);
  vec2 shadowAt = p - vec2(0.08, -0.16);
  float shadow = smoothstep(1.25, 0.85, length(shadowAt)) * (1.0 - smoothstep(0.92, 1.0, r));
  if (r > 1.0) {
    if (shadow <= 0.0) discard;
    gl_FragColor = vec4(dark > 0.5 ? vec3(0.0) : paper * 0.55, shadow * 0.22 * vAlpha);
    return;
  }
  float z = sqrt(1.0 - r * r);
  vec2 radiusUv = vec2(vSize * 0.39) / viewport;
  vec3 dye = texture2D(uDye, vCenter - p * radiusUv * 0.45).rgb; // a water drop magnifies, flipped
  vec3 col = paint(dye);
  col = dark > 0.5 ? col + vColor * vGlass * 0.6 : col * exp(-absorb(vColor) * vGlass * 0.75);
  col *= mix(1.0, 0.7, pow(1.0 - z, 2.0)); // darker rim
  float spec = pow(max(0.0, dot(normalize(vec3(p, z)), normalize(vec3(-0.45, 0.55, 0.7)))), 28.0);
  col += spec * 0.7 + pow(1.0 - z, 3.0) * 0.08;
  gl_FragColor = vec4(col, smoothstep(1.0, 0.9, r) * vAlpha);
}`;

export function createFluid(canvas, { lite = false } = {}) {
  const gl = canvas.getContext("webgl2", { alpha: false, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;
  gl.getExtension("OES_texture_float_linear");

  const SIM = lite ? 64 : 128;
  const DYE = lite ? 384 : 768;
  const ITERATIONS = lite ? 10 : 20;
  const config = { curl: 3, velocityDissipation: 1.1, dyeDissipation: 0.3, pressure: 0.8 };

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const link = (vert, frag, attributes) => {
    const program = gl.createProgram();
    gl.attachShader(program, vert);
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, frag));
    attributes.forEach((name, i) => gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name.replace(/\[0\]$/, "")] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  };
  const vert = compile(gl.VERTEX_SHADER, VERT);
  const programs = Object.fromEntries(Object.entries(FRAG).map(([name, source]) => [name, link(vert, source, ["aPosition"])]));
  const DROP_ATTRS = ["aPos", "aSize", "aAlpha", "aColor", "aGlass"];
  programs.drops = link(compile(gl.VERTEX_SHADER, DROP_VERT), DROP_FRAG, DROP_ATTRS);

  // the full-screen quad lives in the default vertex array
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);

  // droplets: x, y, size, alpha, r, g, b, glass per point, in their own vertex array
  const DROP_FLOATS = 8;
  const dropVao = gl.createVertexArray();
  const dropBuffer = gl.createBuffer();
  gl.bindVertexArray(dropVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
  [[0, 2, 0], [1, 1, 2], [2, 1, 3], [3, 3, 4], [4, 1, 7]].forEach(([loc, size, offset]) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, DROP_FLOATS * 4, offset * 4);
  });
  gl.bindVertexArray(null);

  const blit = (target) => {
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  };

  const FORMATS = {
    rgba: [gl.RGBA16F, gl.RGBA],
    rg: [gl.RG16F, gl.RG],
    r: [gl.R16F, gl.RED],
  };
  const createTarget = (width, height, format) => {
    const [internal, layout] = FORMATS[format];
    gl.activeTexture(gl.TEXTURE0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, layout, gl.HALF_FLOAT, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return {
      texture, fbo, width, height,
      texel: [1 / width, 1 / height],
      attach(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); return unit; },
      dispose() { gl.deleteTexture(texture); gl.deleteFramebuffer(fbo); },
    };
  };
  const createDouble = (width, height, format) => {
    let read = createTarget(width, height, format);
    let write = createTarget(width, height, format);
    return {
      width, height, texel: read.texel,
      get read() { return read; },
      get write() { return write; },
      swap() { [read, write] = [write, read]; },
      dispose() { read.dispose(); write.dispose(); },
    };
  };

  // Textures painted on the CPU from a 2D canvas: the stroke threads (colour +
  // coverage, at screen resolution) and the walls (at simulation resolution).
  const canvasTexture = (format) => {
    const texture = gl.createTexture();
    const paintCanvas = document.createElement("canvas");
    paintCanvas.width = 1;
    paintCanvas.height = 1;
    const upload = () => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      if (format === "r") gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, paintCanvas);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paintCanvas);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    };
    upload();
    return {
      canvas: paintCanvas,
      upload,
      attach(unit) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); return unit; },
      dispose() { gl.deleteTexture(texture); },
    };
  };
  const threads = canvasTexture("rgba");
  const soft = document.createElement("canvas");
  const walls = canvasTexture("r");

  const shader = (name) => { const p = programs[name]; gl.useProgram(p.program); return p.uniforms; };

  // Resolution with `size` pixels along the short side.
  const sizeFor = (size) => {
    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    const long = Math.round(size * Math.max(aspect, 1 / aspect));
    return aspect >= 1 ? [long, size] : [size, long];
  };

  let dye = null;
  let velocity = null;
  let divergence = null;
  let curl = null;
  let pressure = null;
  let strokes = [];

  const resample = (old, width, height, format) => {
    const next = createDouble(width, height, format);
    if (old) {
      const u = shader("copy");
      gl.uniform1i(u.uTexture, old.read.attach(0));
      blit(next.write);
      next.swap();
      old.dispose();
    }
    return next;
  };

  const build = () => {
    const [sw, sh] = sizeFor(SIM);
    const [dw, dh] = sizeFor(DYE);
    if (dye?.width === dw && dye?.height === dh) return;
    dye = resample(dye, dw, dh, "rgba");
    velocity = resample(velocity, sw, sh, "rg");
    [divergence, curl].forEach((t) => t?.dispose());
    pressure?.dispose();
    divergence = createTarget(sw, sh, "r");
    curl = createTarget(sw, sh, "r");
    pressure = createDouble(sw, sh, "r");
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

  // Paint the strokes into both textures. Each stroke: { points, color: "#rrggbb", alpha, width }.
  // `width` is in screen pixels at weight 1; walls are always at least ~1.5 cells thick,
  // so the water can't slip through a thin line.
  const paintStrokes = () => {
    if (!dye) return;
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const scale = W / Math.max(1, canvas.clientWidth || W);
    const tc = threads.canvas;
    if (tc.width !== W || tc.height !== H) { tc.width = W; tc.height = H; }
    const t = tc.getContext("2d");
    t.clearRect(0, 0, W, H);
    t.lineCap = "round";
    t.lineJoin = "round";
    const wc = walls.canvas;
    if (wc.width !== velocity.width || wc.height !== velocity.height) { wc.width = velocity.width; wc.height = velocity.height; }
    const w = wc.getContext("2d");
    w.fillStyle = "#000";
    w.fillRect(0, 0, wc.width, wc.height);
    w.strokeStyle = "#fff";
    w.lineCap = "round";
    w.lineJoin = "round";
    w.lineWidth = 1.6;
    for (const stroke of strokes) {
      const pts = smooth(stroke.points);
      t.strokeStyle = stroke.color;
      t.globalAlpha = stroke.alpha ?? 1;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, y1, w1 = 0.6] = pts[i];
        const [x2, y2, w2 = 0.6] = pts[i + 1];
        t.lineWidth = (1.3 + ((w1 + w2) / 2) * 1.6) * (stroke.width ?? 1) * scale;
        t.beginPath();
        t.moveTo(x1 * W, y1 * H);
        t.lineTo(x2 * W, y2 * H);
        t.stroke();
      }
      if (stroke.solid !== false) {
        w.beginPath();
        pts.forEach(([x, y], i) => (i ? w.lineTo(x * wc.width, y * wc.height) : w.moveTo(x * wc.width, y * wc.height)));
        w.stroke();
      }
    }
    t.globalAlpha = 1;
    // soft edges, blurred once for the whole layer: a thread of water, not a drawn line
    soft.width = W;
    soft.height = H;
    const sg = soft.getContext("2d");
    sg.filter = `blur(${0.5 * scale}px)`;
    sg.drawImage(tc, 0, 0);
    t.clearRect(0, 0, W, H);
    t.drawImage(soft, 0, 0);
    threads.upload();
    walls.upload();
  };

  const resize = (width, height) => {
    if (canvas.width === width && canvas.height === height && dye) return;
    canvas.width = width;
    canvas.height = height;
    build();
    paintStrokes();
  };

  // x, y in 0–1 from the top left; dx, dy a push in sim pixels per second;
  // color is absorbance (light paper) or glow (dark paper); radius in 0–1 of the height.
  // shape: { ring: radius of a ring instead of a blob, radial: push outward this hard }
  const splat = (x, y, dx, dy, color, radius, shape = {}) => {
    if (!dye) return;
    const aspect = canvas.width / canvas.height;
    const r = radius * radius;
    let u = shader("splat");
    gl.uniform1i(u.uTarget, velocity.read.attach(0));
    gl.uniform1f(u.aspectRatio, aspect);
    gl.uniform2f(u.point, x, 1 - y);
    gl.uniform3f(u.color, dx, -dy, 0);
    gl.uniform1f(u.radius, r * 1.6);
    gl.uniform1f(u.ring, shape.ring ?? 0);
    gl.uniform1f(u.radial, shape.radial ?? 0);
    blit(velocity.write);
    velocity.swap();
    if (!color) return;
    u = shader("splat");
    gl.uniform1i(u.uTarget, dye.read.attach(0));
    gl.uniform3f(u.color, color[0], color[1], color[2]);
    gl.uniform1f(u.radius, shape.ring ? r * 0.25 : r);
    gl.uniform1f(u.radial, 0);
    blit(dye.write);
    dye.swap();
  };

  const step = (dt) => {
    if (!dye) return;
    gl.disable(gl.BLEND);
    const set = (u) => gl.uniform2f(u.texelSize, velocity.texel[0], velocity.texel[1]);
    const withWalls = (u, unit) => gl.uniform1i(u.uObstacle, walls.attach(unit));

    let u = shader("curl"); set(u);
    gl.uniform1i(u.uVelocity, velocity.read.attach(0));
    blit(curl);

    u = shader("vorticity"); set(u);
    gl.uniform1i(u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(u.uCurl, curl.attach(1));
    gl.uniform1f(u.curl, config.curl);
    gl.uniform1f(u.dt, dt);
    blit(velocity.write);
    velocity.swap();

    u = shader("divergence"); set(u);
    gl.uniform1i(u.uVelocity, velocity.read.attach(0));
    withWalls(u, 1);
    blit(divergence);

    u = shader("scale");
    gl.uniform1i(u.uTexture, pressure.read.attach(0));
    gl.uniform1f(u.value, config.pressure);
    blit(pressure.write);
    pressure.swap();

    u = shader("pressure"); set(u);
    gl.uniform1i(u.uDivergence, divergence.attach(0));
    withWalls(u, 2);
    for (let i = 0; i < ITERATIONS; i++) {
      gl.uniform1i(u.uPressure, pressure.read.attach(1));
      blit(pressure.write);
      pressure.swap();
    }

    u = shader("gradient"); set(u);
    gl.uniform1i(u.uPressure, pressure.read.attach(0));
    gl.uniform1i(u.uVelocity, velocity.read.attach(1));
    withWalls(u, 2);
    blit(velocity.write);
    velocity.swap();

    u = shader("advection"); set(u);
    gl.uniform1i(u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(u.uSource, velocity.read.attach(0));
    gl.uniform1f(u.dt, dt);
    gl.uniform1f(u.dissipation, config.velocityDissipation);
    blit(velocity.write);
    velocity.swap();

    gl.uniform1i(u.uVelocity, velocity.read.attach(0));
    gl.uniform1i(u.uSource, dye.read.attach(1));
    gl.uniform1f(u.dissipation, config.dyeDissipation);
    blit(dye.write);
    dye.swap();
  };

  const rippleData = new Float32Array(MAX_RIPPLES * 4);
  let dropData = new Float32Array(256 * DROP_FLOATS);

  // ripples: [{ x, y, age, strength }] (x, y from the top left)
  // drops: { data: Float32Array of DROP_FLOATS per drop, count } with x, y from the top
  // left and size in CSS pixels of diameter
  const render = (paper, dark, { ripples = [], drops = null } = {}) => {
    if (!dye) return;
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    rippleData.fill(0);
    ripples.slice(-MAX_RIPPLES).forEach((r, i) => rippleData.set([r.x, 1 - r.y, r.age, r.strength], i * 4));

    let u = shader("display");
    gl.uniform2f(u.texelSize, 1 / W, 1 / H);
    gl.uniform1i(u.uDye, dye.read.attach(0));
    gl.uniform1i(u.uStrokes, threads.attach(1));
    gl.uniform1i(u.uVelocity, velocity.read.attach(2));
    gl.uniform1f(u.time, (performance.now() / 1000) % 1000);
    gl.uniform2f(u.dyeTexel, dye.texel[0] * 1.5, dye.texel[1] * 1.5);
    gl.uniform2f(u.pixel, 1 / W, 1 / H);
    gl.uniform1f(u.aspect, W / H);
    gl.uniform3f(u.paper, paper[0], paper[1], paper[2]);
    gl.uniform1f(u.dark, dark ? 1 : 0);
    gl.uniform1f(u.fringe, 2.5);
    gl.uniform4fv(u.uRipples, rippleData);
    blit(null);

    if (!drops?.count) return;
    const scale = W / Math.max(1, canvas.clientWidth || W);
    if (dropData.length < drops.count * DROP_FLOATS) dropData = new Float32Array(drops.count * DROP_FLOATS * 2);
    for (let i = 0; i < drops.count; i++) {
      const o = i * DROP_FLOATS;
      dropData.set(drops.data.subarray(o, o + DROP_FLOATS), o);
      dropData[o + 1] = 1 - drops.data[o + 1];
      dropData[o + 2] = drops.data[o + 2] * scale / 0.78; // room for the shadow
    }
    u = shader("drops");
    gl.uniform1i(u.uDye, dye.read.attach(0));
    gl.uniform2f(u.viewport, W, H);
    gl.uniform3f(u.paper, paper[0], paper[1], paper[2]);
    gl.uniform1f(u.dark, dark ? 1 : 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(dropVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, dropData.subarray(0, drops.count * DROP_FLOATS), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, drops.count);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  };

  // Fade everything out quickly (a kit change or a clear).
  const clear = () => {
    if (!dye) return;
    const u = shader("scale");
    for (const target of [dye, velocity]) {
      gl.uniform1i(u.uTexture, target.read.attach(0));
      gl.uniform1f(u.value, 0);
      blit(target.write);
      target.swap();
    }
  };

  // development: sample the velocity field (sim pixels per second) around a point
  const probe = (x, y) => {
    const out = new Float32Array(4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, velocity.read.fbo);
    gl.readPixels(Math.floor(x * velocity.width), Math.floor((1 - y) * velocity.height), 1, 1, gl.RGBA, gl.FLOAT, out);
    return [out[0], out[1], gl.getError()];
  };

  return {
    probe,
    resize,
    splat,
    step,
    render,
    clear,
    config,
    DROP_FLOATS,
    simWidth: () => velocity?.width ?? SIM,
    setStrokes(list) { strokes = list; paintStrokes(); },
    dispose() {
      [dye, velocity, pressure].forEach((t) => t?.dispose());
      [divergence, curl].forEach((t) => t?.dispose());
      threads.dispose();
      walls.dispose();
      gl.deleteBuffer(dropBuffer);
      gl.deleteVertexArray(dropVao);
      // The context itself is kept: the canvas may be handed to a new fluid
      // (React mounts effects twice in development), and a lost one can't come back.
      Object.values(programs).forEach((p) => gl.deleteProgram(p.program));
    },
  };
}
