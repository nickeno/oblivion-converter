// Keeps the painted fire in the splash art alive. No made-up flames: the painting's own pixels climb slowly and
// shimmer in a heat haze, only where flames.webp says there is fire (red: flames, green: the light around them).
// fire.webp is the gate without the knight; he is a picture of his own above it (see packaging/make_art.py).
(() => {
  const cv = document.getElementById('fire');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const api = { set() {}, idle() {}, snap() {}, ok: false };
  window.Fire = api;
  const gl = cv && cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return;                       // the painting is still there, it just stands still

  const vs = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
  const fs = `
precision highp float;
uniform vec2 uPx;
uniform float uTime, uHeat;
uniform sampler2D tFire, tFlames;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.03 + 11.3; a *= .5; } return v; }
vec3 art(vec2 c){ return texture2D(tFire, c).rgb; }

void main(){
  vec2 c = vec2(gl_FragCoord.x, uPx.y - gl_FragCoord.y) / uPx;
  vec3 f = texture2D(tFlames, c).rgb;
  float a = smoothstep(.02, .2, f.g);
  if (a <= 0.) { gl_FragColor = vec4(0.); return; }
  float T = uTime;
  float loose = clamp(f.r + .3 * smoothstep(.15, .6, f.g), 0., 1.);

  vec2 q = c * vec2(7., 8.);
  vec2 haze = vec2(fbm(vec2(q.x, q.y + T * 1.1)), fbm(vec2(q.x + 5.2, q.y + T * 1.1 + 1.7))) - .44;
  haze *= vec2(.030, .022) * (.7 + .6 * uHeat);
  // the flames climb: two copies slide up, each fades out before it jumps back down
  float climb = .040 + .030 * uHeat;
  float t1 = fract(T * .42 + .35 * noise(c * 3.)), t2 = fract(t1 + .5);
  vec3 c1 = art(c + (haze + vec2(0., (t1 - .5) * climb)) * loose);
  vec3 c2 = art(c + (haze + vec2(0., (t2 - .5) * climb)) * loose);
  vec3 col = mix(c1, c2, smoothstep(.28, .72, abs(2. * t1 - 1.)));

  float flick = fbm(vec2(T * 1.6 + c.x * 2., c.y * 3. + T * 1.3)) - .44;
  float hot = max(0., uHeat - .3);
  // brighter without washing out: the dark strokes between the flames stay dark
  col *= 1. + f.r * (.34 * flick + .34 * hot * col.g * vec3(1., .35, 1.8));
  vec3 light = vec3(1., .26, .04) * f.g * (1. - .85 * f.r) * (.42 * hot + .10 * flick);
  gl_FragColor = vec4(clamp(col * a + max(light, 0.), 0., 1.), a);
}`;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn('fire off:', e); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const u = { px: U('uPx'), time: U('uTime'), heat: U('uHeat') };

  let missing = 2;                       // nothing is drawn before both pictures are in
  function texture(unit, name, src) {
    const img = new Image();
    img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.uniform1i(U(name), unit);
      missing--;
      draw();
    };
    img.src = src;
  }
  texture(0, 'tFire', 'assets/fire.webp');
  texture(1, 'tFlames', 'assets/flames.webp');

  const IDLE = .3;
  let cur = IDLE, tgt = IDLE, clock = 0, last = performance.now();
  // The fire needs about 60 pictures a second. Screens can ask for 240 or more, so frames in between
  // are skipped, and it runs at half speed while another window (a game) is in front.
  const GAP_FRONT = 1000 / 60 - 2, GAP_BEHIND = 1000 / 30 - 2;

  function draw() {
    if (missing || !cv.width || gl.isContextLost()) return;
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(u.px, cv.width, cv.height);
    gl.uniform1f(u.time, reduce ? 3 : clock);
    gl.uniform1f(u.heat, cur);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || now - last < (document.hasFocus() ? GAP_FRONT : GAP_BEHIND)) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    cur += (tgt - cur) * (1 - Math.exp(-dt * (tgt > cur ? 5 : 1.3)));      // catches fast, dies down slowly
    clock += dt * (.8 + .6 * cur);                                         // a hotter fire also moves faster
    draw();
  }
  // the graphics card can drop the picture (sleep, driver update): show the still painting instead
  cv.addEventListener('webglcontextlost', () => { cv.style.visibility = 'hidden'; });

  new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (w && h && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; draw(); }
  }).observe(cv);

  api.set = t => { tgt = t.heat; if (reduce) api.snap(); };
  api.idle = () => api.set({ heat: IDLE });
  api.snap = () => { cur = tgt; draw(); };       // jump straight to the target (for screenshots)
  api.ok = true;
  if (!reduce) requestAnimationFrame(frame);
})();
