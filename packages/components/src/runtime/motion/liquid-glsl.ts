export const GLSL_COMMON = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uScale;
uniform vec2 uOrigin;
uniform float uTime;
uniform vec3 uInk, uInkText, uStrong, uShine, uRim, uLimeA, uLimeB, uOnLime, uSuccess, uOutline, uOutlineText, uPage;
out vec4 frag;

vec2 point() { return vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uScale + uOrigin; }
float cover(float d) { return clamp(.5 - d * uScale, 0., 1.); }
void over(inout vec4 base, vec3 rgb, float a) { base = vec4(rgb * a, a) + base * (1. - a); }
float capsule(vec2 p, float x0, float x1, float cy, float r) {
  float a = x0 + r, b = max(x1 - r, a);
  return length(vec2(p.x - clamp(p.x, a, b), p.y - cy)) - r;
}
float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return max(a, b) + h * h * k * .25;
}
float wobble(float x, float x0, float x1, float a, float b) {
  float u = clamp((x - (x0 + x1) * .5) / max((x1 - x0) * .5, 1.), -1., 1.);
  return a * cos(3.14159 * u) + b * sin(3.14159 * u);
}
float tongue(float x, float base, float len, float r, float pull, float dir) {
  float u = (x - base) * dir / max(len, 1.);
  if (u <= 0.) return r;
  if (u >= 1.) return -(u - 1.) * len;
  float round_ = sqrt(1. - u * u);
  float tip = clamp((u - .76) / .24, 0., 1.);
  float drawn = mix(1., .36, smoothstep(0., .8, u)) * sqrt(1. - tip * tip);
  return r * mix(round_, drawn, pull);
}
float bridge(vec2 p, float a, float b, float cy, float r, float q, float wave, float notch, float drop) {
  float gap = max(b - a, 1.);
  float pull = smoothstep(0., .16, q);
  float lenA = mix(r, gap * .66, smoothstep(0., .5, q));
  float lenB = mix(0., gap * .62, smoothstep(.04, .5, q));
  float hA = tongue(p.x, a, lenA, r, pull, 1.);
  float rB = r * drop * smoothstep(0., .14, q);
  float hB = tongue(p.x, b, max(lenB, 1.), rB, smoothstep(0., .2, q), -1.);
  if (p.x > b) hB = sqrt(max(rB * rB - (p.x - b) * (p.x - b), 0.));
  float h = smax(hA, hB, 14. + 24. * smoothstep(.22, .42, q));
  float u = clamp((p.x - a) / gap, 0., 1.);
  float waist = r * mix(.12, .9, smoothstep(.3, .8, q));
  float hour = r - (r - waist) * pow(sin(3.14159 * u), 2.);
  if (p.x > b) hour = sqrt(max(r * r - (p.x - b) * (p.x - b), 0.));
  h = mix(h, hour, smoothstep(.26, .4, q));
  float settled = r - notch * sin(3.14159 * clamp((p.x - a) / gap, 0., 1.));
  if (p.x > b) settled = sqrt(max(r * r - (p.x - b) * (p.x - b), 0.));
  h = mix(h, settled, smoothstep(.55, 1., q));
  h = min(h, r);
  return (abs(p.y - cy) - h - wave * smoothstep(0., 12., h) + 1.5 * (1. - smoothstep(0., 2., h))) * .82;
}
`;

export const GLSL_NOTE = `
uniform vec3 uNoteState;
uniform float uNoteHalf;
uniform float uDrop;
uniform float uSplit;
uniform vec2 uNoteAt;

float squircleBox(vec2 p, vec2 half_, float r) {
  vec2 q = abs(p) - half_ + r, m = max(q, 0.);
  return pow(pow(m.x, 4.) + pow(m.y, 4.), .25) + min(max(q.x, q.y), 0.) - r;
}
float noteMelt(float a, float b, float k) { return -smax(-a, -b, k); }
vec2 noteHalfSize(float grow) { return vec2(mix(9., uNoteHalf, grow) + uNoteState.z, mix(9., 22.5, grow) - uNoteState.z * .5); }
float noteCentre() { return mix(24., -50., uNoteState.x); }
vec2 noteDrop() { return vec2(0., mix(noteCentre() + noteHalfSize(1.).y - 2., 14., uDrop)); }

float noteShape(vec2 p) {
  float rise = uNoteState.x, grow = smoothstep(.50, .92, rise), ny = noteCentre();
  vec2 half_ = noteHalfSize(grow);
  float squash = exp(-pow((rise - .50) / .065, 2.));
  half_ *= vec2(1. + .16 * squash, 1. - .12 * squash);
  float d = squircleBox(p - vec2(0., ny), half_, mix(half_.y, 20., grow));
  float top = ny + half_.y;
  float waist = mix(9., -2., smoothstep(.16, .34, rise));
  float ends = mix(14., 0., smoothstep(.24, .36, rise));
  float u = clamp((p.y - top) / max(10. - top, 1.), 0., 1.);
  float neck = max(abs(p.x) - mix(waist, ends, pow(abs(u * 2. - 1.), 2.2)), max(top - 4. - p.y, p.y - 16.));
  if (top < 10. && ends > .5) d = noteMelt(d, neck, 3.5);
  if (uDrop > 0. && uDrop < 1.) {
    vec2 o = p - noteDrop();
    float a = atan(o.y, o.x);
    float drop = length(o) - 5.5 * (1. + .1 * cos(2. * a + uTime * 2.4) + .06 * cos(3. * a - uTime * 1.9));
    drop = max(drop, p.y - 10.);
    d = noteMelt(d, drop, 3.8);
  }
  return d;
}
void drawNote(inout vec4 c, vec2 p, float words) {
  if (uNoteState.x <= .001) return;
  vec2 q = p - uNoteAt;
  float d = noteShape(q);
  over(c, uInk, cover(d));
  over(c, uRim, cover(d) * (1. - cover(noteShape(q - vec2(0., 1.9)))) * .85);
  over(c, p.x < uSplit ? uSuccess : uStrong, words * uNoteState.y * cover(d));
}
float noteLinked(float x) {
  return smoothstep(.12, .3, uNoteState.x) * (1. - smoothstep(.86, .96, uNoteState.x)) * (1. - smoothstep(20., 40., abs(x - uNoteAt.x)));
}
`;

export const GLSL_TOP_LIGHT = `
float topLight(float here, float above) { return cover(here) * (1. - cover(above)); }
`;
