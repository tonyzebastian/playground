// The optical axis is fixed. Screen coordinates start at the bottom left.
// Radiance stays above white until after the lens samples the bright reflections.
export const screenVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

const noise = `
float hash(vec2 p) {
  vec3 p3 = fract(p.xyx * vec3(.1031,.1030,.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise2(vec2 p) {
  vec2 a = floor(p), b = fract(p);
  b = b*b*(3.-2.*b);
  return mix(mix(hash(a), hash(a+vec2(1,0)), b.x),
             mix(hash(a+vec2(0,1)), hash(a+1.), b.x), b.y);
}
`;

export const landscape = `
varying vec2 vUv;
uniform float time, haze, roughness, swell, glints;
uniform vec2 sun;
${noise}
float cloud(vec2 p) {
  float o = 0.;
  float a = .52;
  for(int i=0; i<6; i++) {
    o += a * noise2(p);
    p = mat2(1.77,1.13,-1.13,1.77)*p + 7.3;
    a *= .51;
  }
  return o;
}

vec3 sky(vec2 d, float y) {
  float r = length(d);
  vec3 c = mix(vec3(.74,.233,.067), vec3(.36,.285,.214), smoothstep(-.04,.36,y));
  c = mix(c,vec3(.165,.219,.26),smoothstep(.24,.7,y));
  c += vec3(.49,.28,.075)*exp(-r*5.2);
  // A long veil with a broken lower edge and heavier banks on either side.
  vec2 p = vec2(d.x*3.-time*.003, y*10.);
  float folds = cloud(p*.54+vec2(1.4,6.7));
  float mist = cloud(p+vec2(folds,folds*1.7));
  float bank = smoothstep(.27,.69,mist + .15*folds + .12*smoothstep(.1,.85,abs(d.x)));
  bank *= smoothstep(.025,.3,y) * (1.-smoothstep(.34,.69,y));
  float thin = smoothstep(.46,.68,cloud(p*vec2(2.,5.)+3.4)) * smoothstep(.02,.17,y);
  c = mix(c,vec3(.018,.026,.061)+.035*folds, clamp(bank*1.03+thin*.32,0.,.96));
  c += vec3(.49,.182,.028)*haze*exp(-r*5.);
  c += vec3(1.53,.77,.106)*exp(-r*13.) + vec3(1.,.71,.26)*exp(-r*26.);
  c += vec3(5.,3.7,1.65)*(1.-smoothstep(.032,.044,r));
  return c;
}

// Project a camera above the sea onto the water plane. Wavelengths and speeds
// follow Evening Sea's gravity waves. Fade unresolved frequencies into roughness.
vec3 ocean(float x, float drop) {
  float t = time*.52;
  float depth = 7./max(.009,drop);
  vec2 p = vec2(x*.39,1.)*depth;
  float dx = length(dFdy(p));
  float group = noise2(p*.087+vec2(.035*t,0.));
  p += vec2(.42,.25)*noise2(p*.32+.07*t);
  vec2 slope = vec2(0.);
  float k = .82;
  vec2 dir = vec2(.34,.94);
  float weight = 1.;
  for (int i=0;i<15;i++) {
    float keep = 1.-smoothstep(1.,4.,dx*k);
    vec2 w = normalize(vec2(dir.x*.68, abs(dir.y)+.16));
    float phase = dot(p,w)*k + sqrt(9.81*k)*t + float(i)*13.43;
    slope += w*weight*keep*cos(phase+.23*sin(phase));
    dir = mat2(-.736,.677,-.677,-.736)*dir;
    weight *= .914;
    k *= 1.24;
  }
  slope *= .022*swell*(.60+.82*group);
  float surface = slope.y + .105*(drop-(sun.y-.392));
  float flicker = noise2(p*vec2(3.2,1.5)+vec2(-.22,.8)*t);
  float shine = exp(-abs(surface)*24.);
  float reflection = exp(-x*x*6.);
  vec3 c = mix(vec3(.014,.031,.065),vec3(.103,.094,.123),shine*(.6+.34*flicker));
  c += vec3(.165,.056,.013)*reflection*shine;
  c = mix(c,vec3(.15,.12,.116)+vec3(.24,.084,.02)*reflection,
          min(.84,haze*.72*exp(-drop*16.)));
  // Horizontal facets that face the sun form a single broken path.
  float width = .022+drop*.33*roughness;
  float path = (x + slope.x*1.55)/width;
  float facet = (surface+.016*roughness*(flicker-.5)) / (.009+.007*roughness);
  float spark = exp(-.5*(path*path+facet*facet));
  c += glints*vec3(1.,.51,.114)*(.12*exp(-abs(path)*.73)+spark*(.11+13.*pow(flicker,4.)));
  return c;
}
void main() {
  vec2 d = (vUv-sun)*vec2(1.77778,1.);
  float y = vUv.y-.392;
  vec3 c;
  if (y >= 0.) c = sky(d,y);
  else c = ocean(d.x,-y);
  gl_FragColor = vec4(c,1.);
}
`;

export const lens = `
varying vec2 vUv;
uniform sampler2D scene, distant, middle, sharp, nearField;
uniform float focus, aperture, exposure, grain, warmth, time;
uniform vec2 sun;
${noise}

// A disk of overlapping mip samples approximates a circular aperture.
// Use each plane's own blur so grass never bleeds into the sea behind it.
vec4 disk(sampler2D tex, float radius) {
  vec2 size = vec2(textureSize(tex,0));
  float pixels = radius*size.y;
  if (pixels < .45) return textureLod(tex,vUv,0.);
  float level = max(0.,log2(pixels*.48));
  vec2 stepUV = vec2(radius*.5625,radius);
  vec4 c = textureLod(tex,vUv,level);
  vec2 v = vec2(.74,0.);
  for (int i=0;i<6;i++) {
    c += textureLod(tex,vUv+v*stepUV,level);
    v = mat2(.5,.8660254,-.8660254,.5)*v;
  }
  return c/7.;
}
float blur(float metres) {
  return abs(1./focus-1./metres)*aperture*.036;
}
vec3 film(vec3 v) {
  return clamp((v*(2.51*v+.03))/(v*(2.43*v+.59)+.14),0.,1.);
}
void main() {
  vec3 b = disk(scene,blur(120.)*.61).rgb;
  vec2 offset = (vUv-sun)*vec2(1.77778,1.);
  float light = exp(-length(offset)*9.);
  vec3 halo = vec3(.088,.023,.003)*light;
  // Premultiplied coverage from the four distinct stem distances.
  vec4 back = disk(distant,blur(4.8));
  vec4 mid = disk(middle,blur(2.45));
  vec4 pin = disk(sharp,blur(2.));
  vec4 front = disk(nearField,blur(.68));
  vec3 c = b*(1.-back.a)+back.rgb;
  c = c*(1.-mid.a)+mid.rgb;
  // Roll off the solar core before resolving subpixel silhouettes.
  // Otherwise a fraction of an uncovered pixel washes out a whole seed.
  vec3 under = min(c,vec3(1.45,1.03,.58));
  float coverage = 1.-pow(max(0.,1.-pin.a),1.75);
  c = mix(mix(c,under,smoothstep(0.,.42,pin.a)),pin.rgb/max(.001,pin.a),coverage);
  c = c*(1.-front.a)+front.rgb;
  c += halo*(.34+smoothstep(.03,.6,b.r)*.66);
  c *= exposure * mix(vec3(.73,.96,1.6),vec3(1.),warmth);
  vec3 col = pow(film(c*.86),vec3(.45455));
  col = col*.97+vec3(.036,.036,.067);
  vec2 uv = vUv-.5;
  col *= 1.-.57*dot(uv,uv);
  vec2 px = gl_FragCoord.xy;
  col += (hash(px+mod(floor(time*18.),97.))+hash(px*1.31)-1.)*grain*.04;
  gl_FragColor = vec4(col,1.);
}
`;
