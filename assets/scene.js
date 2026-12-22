/*
  Home: one continuous drive, drawn live in WebGL2 (no libraries).

  Several ways of describing the same street are mixed, the way our research does:
  - raw points: real rays cast from the car's roof sensor (vertex shader)
  - Gaussian splats: points on buildings and trees swell and take a class colour
  - HD map: lane lines, road edges, crosswalks and lane connectors as vectors
  - 3D boxes with predicted motion for vehicles and people
  - occupancy: small translucent cells for vehicles, people and obstacles; the ground
    becomes thin tiles that follow the terrain. Trees and buildings stay as splats
  - planning: every frame the car scores a fan of candidate paths against the
    obstacles around it and follows the best one. It leans towards the pointer,
    and a click drops an obstacle that it has to go around.
  Most of the loop is city; a shorter part is unpaved terrain.
*/
(function () {
  const L = 384, CITY = 292, IC = [84, 196], V = 0.2, TILE = 0.5, SPEED = 8, NMAX = 72;
  const ROAD = 0, WALK = 1, BUILD = 2, TREE = 3, CAR = 4, PERSON = 5, MARK = 6, LINE = 7, ROCK = 8, DROP = 9, TERRAIN = 10;
  const BG = [0.055, 0.058, 0.42];
  const COLORS = [
    [0.24, 0.27, 0.78], [0.33, 0.37, 0.88], [0.44, 0.49, 0.96], [0.35, 0.80, 0.70], [1.00, 0.36, 0.22],
    [1.00, 0.84, 0.36], [0.86, 0.89, 1.00], [1, 1, 1], [0.66, 0.70, 1.00], [1.00, 0.84, 0.36],
  ];

  // ---------- terrain: flat city, then hills with a winding trail ----------
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mod = (z) => ((z % L) + L) % L;
  const wrap = (z) => mod(z + 40) - 40;
  const wild = (u) => ss(292, 306, u) * (1 - ss(362, 378, u));
  const trail = (u) => 3.5 + 2.4 * Math.sin((u - 300) * 0.075);
  const height = (x, u) => {
    const m = wild(u); if (m <= 0) return 0; const d = Math.abs(x - trail(u));
    return m * (0.13 * Math.sin(0.9 * x + 0.35 * u) + 0.12 * Math.sin(0.45 * u - 0.7 * x) + ss(3.6, 13, d) * (2.7 + 1.7 * Math.sin(0.11 * u + 0.3 * x) + 1.1 * Math.sin(0.23 * u - 0.21 * x)));
  };
  const crossing = (u) => Math.min(Math.abs(u - IC[0]), Math.abs(u - IC[1]));       // distance to the middle of the nearest cross street
  const rough = (x, u) => ss(2.4, 7.5, Math.abs(x - trail(u)) + 0.7 * Math.sin(1.3 * u + x));
  const GLSL_TERRAIN = `
  float sm(float a, float b, float x){ return smoothstep(a, b, x); }
  float wild(float u){ return sm(292., 306., u) * (1. - sm(362., 378., u)); }
  float trail(float u){ return 3.5 + 2.4 * sin((u - 300.) * .075); }
  float height(float x, float u){ float m = wild(u); if (m <= 0.) return 0.; float d = abs(x - trail(u));
    return m * (.13 * sin(.9 * x + .35 * u) + .12 * sin(.45 * u - .7 * x) + sm(3.6, 13., d) * (2.7 + 1.7 * sin(.11 * u + .3 * x) + 1.1 * sin(.23 * u - .21 * x))); }
  float crossing(float u){ return min(abs(u - 84.), abs(u - 196.)); }
  float rough(float x, float u){ return sm(2.4, 7.5, abs(x - trail(u)) + .7 * sin(1.3 * u + x)); }`;

  // ---------- what stands along the way ----------
  function layout() {
    const o = [];
    const add = (x, u, hx, hy, hz, c, y = 0, ball = 0, npc = null) => { const q = { x, u, hx, hy, hz, c, y, ball, npc, k: 1 }; o.push(q); return q; };
    [[12, 11, 9], [38, 12, 13], [62, 10, 7], [105, 9, 11], [128, 12, 8], [153, 11, 14], [176, 8, 9], [217, 9, 12], [240, 12, 8], [264, 10, 13], [284, 8, 9]].forEach(([u, hz, h], i) => add(18.6 + (i % 3) * 0.6, u, 6, h / 2, hz, BUILD));
    [[9, 9, 11], [32, 12, 8], [58, 12, 14], [107, 11, 9], [131, 11, 13], [156, 12, 7], [177, 7.5, 11], [218, 10, 9], [243, 13, 12], [270, 12, 8], [288, 4, 10]].forEach(([u, hz, h], i) => add(-18.9 - (i % 2) * 0.7, u, 6, h / 2, hz, BUILD));
    const trees = (x, list) => list.forEach((u, i) => { add(x, u, 0.18, 1.2, 0.18, TREE); const r = 1.6 + (i % 3) * 0.25; add(x, u, r, r * 0.95, r, TREE, 2.1 + (i % 2) * 0.4, 1); });
    trees(9.6, [22, 46, 66, 106, 126, 150, 174, 216, 238, 262, 284]); trees(-9.6, [16, 40, 64, 108, 132, 156, 178, 218, 242, 266]);
    for (const c of IC) for (const [x, du] of [[8.1, 12.4], [-8.1, -12.4]]) { add(x, c + du, 0.11, 2.9, 0.11, BUILD); add(x - Math.sign(x) * 1.5, c + du, 1.5, 0.09, 0.09, BUILD, 5.7); { const g = add(x - Math.sign(x) * 2.7, c + du, 0.5, 0.2, 0.16, PERSON, 5.2, 0.25); g.sig = true; } }
    [[-8, 306], [13, 311], [-6.5, 319], [15, 326], [-11, 332], [12.5, 339], [-7.5, 346], [14, 352], [-10, 358], [12, 364], [-7, 370]].forEach(([x, u], i) => {
      const y = height(x, u) - 0.2, r = 1.25 + (i % 3) * 0.2; add(x, u, 0.16, 0.8, 0.16, TREE, y); add(x, u, r, r * 1.75, r, TREE, y + 1.1, 1);
    });
    [[1.0, 316, 0.75], [-1.8, 324, 1.1], [7.4, 331, 1], [2.3, 341, 0.75], [-2.2, 348, 1.1], [6.8, 355, 1]].forEach(([dx, u, r]) => add(dx, u, r * 1.15, r * 0.8, r, ROCK, height(dx, u) - r * 0.35, 1));
    add(5.25, 140, 1.15, 1.45, 3.4, CAR, 0.35); add(5.25, 252, 1.15, 1.45, 3.4, CAR, 0.35);      // stopped trucks in our lane
    [[1.75, 62, 1], [1.75, 176, 1], [-1.75, 58, -1], [-5.25, 104, -1], [-1.75, 150, -1], [-5.25, 206, -1], [-1.75, 258, -1]].forEach(([x, u, d]) => {
      const npc = { u, v: d * SPEED, d, x }; add(x, u, 0.92, 0.42, 2.2, CAR, 0.3, 0, npc); const c = add(x, u, 0.78, 0.32, 1.15, CAR, 1.14, 0, npc); c.off = -0.15 * d; c.cab = true;
    });
    for (const c of IC) for (const d of [1, -1]) { add(d * 15, c + d * 3, 2.2, 0.42, 0.92, CAR, 0.3); add(d * 15.1, c + d * 3, 1.15, 0.32, 0.78, CAR, 1.14).cab = true; }   // waiting at the cross street
    [[8.3, 71], [8.8, 72], [-8.4, 97], [8.4, 183], [-8.6, 209], [8.0, 118], [-8.2, 134], [8.3, 232]].forEach(([x, u]) => add(x, u, 0.28, 0.85, 0.28, PERSON));
    return o;
  }

  // ---------- HD map of the city part, as vectors ----------
  // each vertex: x, y, u, sideways offset (x, u), colour, alpha
  function hdMap() {
    const out = [], EDGE = [0.36, 0.95, 0.80], LANE = [1, 1, 1], MID = [1, 0.84, 0.36], WALKC = [0.56, 0.78, 1];
    const q = (a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    const line = (pts, col, a, w = 0.06, y = 0.07) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, u0] = pts[i], [x1, u1] = pts[i + 1], l = Math.hypot(x1 - x0, u1 - u0) || 1, n = Math.max(1, Math.ceil(l / 4)), ox = -(u1 - u0) / l * w, ou = (x1 - x0) / l * w;
        for (let k = 0; k < n; k++) { const A = k / n, B = (k + 1) / n, p = (t, m) => [x0 + (x1 - x0) * t, y, u0 + (u1 - u0) * t, ox * m, ou * m, ...col, a]; q(p(A, -1), p(A, 1), p(B, 1), p(B, -1)); }
      }
    };
    const straight = (x, a, b, step = 7) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => [x, a + (b - a) * i / n]); };
    const fill = (x0, x1, u0, u1, col, a, y = 0.03) => { const n = Math.ceil((u1 - u0) / 5); for (let i = 0; i < n; i++) { const A = u0 + (u1 - u0) * i / n, B = u0 + (u1 - u0) * (i + 1) / n, v = (x, u) => [x, y, u, 0, 0, ...col, a]; q(v(x0, A), v(x0, B), v(x1, B), v(x1, A)); } };
    const ROADC = [0.22, 0.25, 0.86]; fill(-7, 7, 0, CITY, ROADC, 0.34);
    let from = 0; for (const c of [...IC, null]) {
      const to = c === null ? CITY : c - 11, stop = c === null ? CITY : c - 12.4;
      for (const m of [-1, 1]) {
        line(straight(7 * m, from, to), EDGE, 1, 0.085, 0.2); line(straight(3.5 * m, from + (from ? 1.4 : 0), stop), LANE, 0.85, 0.055);
        if (c === null) continue;
        fill(m < 0 ? -40 : 7, m < 0 ? -7 : 40, c - 6, c + 6, ROADC, 0.34);
        for (const w of [-1, 1]) {                                     // rounded corners, then the edge of the cross street
          const arc = Array.from({ length: 7 }, (_, i) => { const t = i / 6 * Math.PI / 2; return [m * (12 - 5 * Math.cos(t)), c + w * (11 - 5 * Math.sin(t))]; });
          line([...arc, ...[19, 26, 33, 40].map((x) => [m * x, c + w * 6])], EDGE, 1, 0.085, 0.2);
          const a = c + w * 7.7, b = c + w * 11, lo = Math.min(a, b), hi = Math.max(a, b);                 // crosswalks
          if (m > 0) { line([[-6.8, lo], [6.8, lo], [6.8, hi], [-6.8, hi], [-6.8, lo]], WALKC, 1, 0.06); for (let x = -6.3; x < 6.4; x += 1.26) fill(x, x + 0.63, lo + 0.25, hi - 0.25, [1, 1, 1], 0.42, 0.05); }
        }
        line([[m * 9.2, c - 5.8], [m * 12.2, c - 5.8], [m * 12.2, c + 5.8], [m * 9.2, c + 5.8], [m * 9.2, c - 5.8]], WALKC, 1, 0.06);
        for (let u = -5.3; u < 5.4; u += 1.26) fill(Math.min(m * 9.5, m * 11.9), Math.max(m * 9.5, m * 11.9), c + u, c + u + 0.63, [1, 1, 1], 0.42, 0.05);
        line([[m * 13.4, c], [m * 20, c], [m * 27, c], [m * 34, c], [m * 40, c]], MID, 0.9, 0.055);
      }
      line(straight(0, from + (from ? 1.4 : 0), stop), MID, 0.95, 0.06);
      if (c !== null) {
        line([[0.2, c - 12.4], [6.8, c - 12.4]], LANE, 1, 0.14); line([[-6.8, c + 12.4], [-0.2, c + 12.4]], LANE, 1, 0.14);
        const bez = (a, b, d) => Array.from({ length: 13 }, (_, i) => { const t = i / 12, k = 1 - t; return [k * k * a[0] + 2 * k * t * b[0] + t * t * d[0], k * k * a[1] + 2 * k * t * b[1] + t * t * d[1]]; });
        for (const m of [-1, 1]) {                                     // lane connectors through the junction
          for (const x of [1.75, 5.25]) line(straight(m * x, c - 12, c + 12, 4), WALKC, 0.4, 0.04);
          line(bez([m * 5.25, c - m * 12], [m * 5.25, c - m * 3], [m * 14, c - m * 3]), WALKC, 0.5, 0.04); line(bez([m * 1.75, c - m * 12], [m * 1.75, c + m * 3], [-m * 14, c + m * 3]), WALKC, 0.5, 0.04);
        }
        from = c + 11;
      }
    }
    return new Float32Array(out);
  }

  // ---------- small matrix helpers ----------
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function viewProj(eye, at, fov, asp) {
    const f = norm(sub(at, eye)), r = norm(cross([0, 1, 0], f)), u = cross(f, r);
    const t = 1 / Math.tan(fov / 2), n = 0.5, F = 220, A = (F + n) / (F - n), B = -2 * F * n / (F - n);
    const X = t / asp, V4 = [[r[0] * X, u[0] * t, f[0] * A, f[0]], [r[1] * X, u[1] * t, f[1] * A, f[1]], [r[2] * X, u[2] * t, f[2] * A, f[2]],
      [-dot(r, eye) * X, -dot(u, eye) * t, -dot(f, eye) * A + B, -dot(f, eye)]];
    return new Float32Array(V4.flat());
  }

  // ---------- shaders ----------
  const HEAD = `#version 300 es
  precision highp float;`;
  const pointsVS = HEAD + GLSL_TERRAIN + `
  uniform mat4 uVP; uniform vec4 uObj[${NMAX * 2}], uCur; uniform int uN; uniform vec3 uO, uCol[10], uEye; uniform vec2 uGrid; uniform float uS, uPx, uR, uRo, uSweep, uOff, uFix;
  out vec4 vC; out float vG;
  float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main(){
    float id = float(gl_VertexID), b = floor(id / uGrid.y), a = mod(id, uGrid.y), e = b / uGrid.x;
    float el = e < .45 ? mix(-.46, -.022, pow(e / .45, .62)) : mix(-.018, .72, pow((e - .45) / .55, 1.75));
    float az = ((a + h(vec2(b, 3.))) / uGrid.y - .5) * 4.9;
    vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    float t = 1e4, tc = 0.; int c = -1; bool keep = false; float rel = 0.; vec3 n = vec3(0., 1., 0.); float seed = h(vec2(a, b));
    if (d.y < 0.) { t = -uO.y / d.y; vec3 p = uO + d * t; if (abs(p.x) >= 7. && crossing(mod(p.z + uS, ${L}.)) > 6.) t = (.16 - uO.y) / d.y; }
    if (uOff > 0.) {                                 // walk the ray over the terrain
      float t0 = 2.5, g0 = 1.;
      for (int i = 0; i < 30; i++) {
        float t1 = t0 * 1.125; vec3 p = uO + d * t1; float g1 = p.y - height(p.x, mod(p.z + uS, ${L}.));
        if (g1 < 0.) { float tt = mix(t0, t1, g0 / (g0 - g1)); if (wild(mod(uO.z + d.z * tt + uS, ${L}.)) > 0.) t = tt; break; }
        t0 = t1; g0 = g1; if (t0 > 95.) break;
      }
      if (t > 5e3 && d.y < 0.) t = -uO.y / d.y;
    }
    if (t < 1e3) {
      vec3 p = uO + d * t; float u = mod(p.z + uS, ${L}.), ax = abs(p.x);
      if (wild(u) > .25 + .5 * seed) { c = 10; tc = rough(p.x, u); }
      else { float k = crossing(u); c = ax < 7. || k < 6. ? 0 : 1;
        if (c == 0 && (k > 12.6 && (abs(ax - 3.5) < .11 && mod(u, 8.) < 3.6 || ax < .16 || abs(ax - 6.75) < .1) || k > 7.7 && k < 11. && ax < 7. && fract(ax / 1.26) < .5)) c = 6; }
    }
    for (int i = 0; i < uN; i++) {
      vec4 A = uObj[i * 2], B = uObj[i * 2 + 1]; vec3 m = uO - A.xyz;
      if (B.w < .5) {
        vec3 inv = 1. / d, t0 = (-B.xyz - m) * inv, t1 = (B.xyz - m) * inv, lo = min(t0, t1), hi = max(t0, t1);
        float n0 = max(max(lo.x, lo.y), lo.z), f0 = min(min(hi.x, hi.y), hi.z);
        if (n0 < f0 && n0 > 0. && n0 < t) { t = n0; c = int(A.w); keep = B.w > .1; n = lo.x > lo.y && lo.x > lo.z ? vec3(1,0,0) : lo.y > lo.z ? vec3(0,1,0) : vec3(0,0,1); }
      } else if (B.w > 1.5) {                       // a traffic cone
        float z = B.y / .85, H = 2.1 * z, w = .082; vec3 q = m - vec3(0., H - B.y, 0.); float aa = dot(d.xz, d.xz) - w * d.y * d.y, bb = dot(q.xz, d.xz) - w * q.y * d.y, k = bb * bb - aa * (dot(q.xz, q.xz) - w * q.y * q.y);
        if (k > 0.) { float s = (-bb - sqrt(k)) / aa, y = q.y + d.y * s + H; if (s > 0. && s < t && y > 0. && y < 1.7 * z) { c = int(A.w); t = s; } }
      } else {
        vec3 q = m / B.xyz, r = d / B.xyz; float aa = dot(r, r), bb = dot(q, r), k = bb * bb - aa * (dot(q, q) - 1.);
        if (k > 0.) { float s = (-bb - sqrt(k)) / aa; if (s > 0. && s < t) { c = int(A.w); rel = (m.y + d.y * s) / B.y; t = s + (c == 3 ? seed * .9 : 0.); } }
      }
    }
    vec3 p = uO + d * (t + (seed - .5) * .06);
    float al = 1. - smoothstep(60., 92., t);
    if (c == 2) { vec2 w = n.x > .5 ? vec2(p.z + uS, p.y) : vec2(p.x, p.y); w = fract(w / vec2(2.6, 3.1)); if (w.x > .28 && w.x < .78 && w.y > .34 && w.y < .8) al *= step(.82, seed); }
    if (c == 3) al *= step(.25, seed);
    if (c < 0 || t > 93.) al = 0.;
    // fc: how far the scene is labelled; fo: how far it is also occupied blocks
    float dist = length(p.xz - uO.xz), cur = (uCur.z - length(p.xz - uCur.xy)) / 5.5 - (1. - uCur.w);
    float f = max((uR - dist) / 18., cur), fo = c == 0 || c == 1 || c == 6 ? cur : max((uRo + (c >= 10 ? 18. : 0.) - dist) / 13., cur);
    if (uFix > -8.) { f = uFix; fo = uFix; }
    if (c == 2 || c == 3 || keep) fo = -1.; if (c == 9) fo = 1.;
    float know = smoothstep(-1., .15, f);
    vec3 raw = c == 4 || c == 5 || c == 9 ? vec3(1.) : mix(vec3(.56,.63,1.), vec3(.97,.98,1.), clamp(p.y / 7. + (c == 6 ? .9 : c == 0 ? .05 : .2), 0., 1.));
    vec3 cls = c >= 10 ? mix(uCol[3], uCol[2], tc) : uCol[max(c, 0)] * (c == 0 ? 1.35 : 1.1);
    if (c == 6) cls = uCol[0] * 1.35;
    vec3 col = mix(raw, cls, know);
    float sw = fract((az / 4.9 + .5) - uSweep);
    al *= (c == 0 ? .8 : c == 1 ? .85 : 1.) * mix(.74, 1., sw * sw) * (1. - smoothstep(.2, .85, fo));
    vG = c == 2 || c == 3 ? know : 0.; al *= 1. - .42 * vG; if (c == 0 || c == 1 || c == 6) al *= 1. - .35 * know;
    if (c == 2) col *= .72 + .05 * min(p.y, 9.); if (c == 3 || c == 8) col *= .86 + .26 * rel;
    gl_Position = uVP * vec4(p, 1.);
    gl_PointSize = clamp(uPx * 74. / length(p - uEye), 1.5 * uPx, 3.6 * uPx) * (c == 4 || c == 5 || c == 9 ? 1.25 : 1.) * (1. + .55 * know + 2.3 * vG);
    if (al < .02) gl_Position = vec4(2., 2., 2., 1.);
    vC = vec4(col, al);
  }`;
  const pointsFS = HEAD + `in vec4 vC; in float vG; out vec4 o;
  void main(){ vec2 q = gl_PointCoord - .5; float r = dot(q, q); if (r > .25) discard; o = vec4(vC.rgb, vC.a * mix(1., exp(-r * 11.), vG)); }`;

  const mapVS = HEAD + `
  layout(location=0) in vec3 aP; layout(location=1) in vec2 aO; layout(location=2) in vec4 aC; uniform mat4 uVP; uniform vec3 uO; uniform float uS; out vec4 vC; out vec2 vP;
  void main(){ vec3 p = vec3(aP.x, aP.y, aP.z - uS); p.xz += aO * (1. + length(p.xz - uO.xz) * .04); vP = p.xz - uO.xz; vC = aC; gl_Position = uVP * vec4(p, 1.); if (p.z < -24. || p.z > 100.) gl_Position = vec4(2., 2., 2., 1.); }`;
  const mapFS = HEAD + `in vec4 vC; in vec2 vP; uniform float uRm; out vec4 o;
  void main(){ float d = length(vP); o = vec4(vC.rgb, vC.a * smoothstep(0., 12., uRm - d) * (1. - smoothstep(58., 92., d))); }`;

  const boxVS = HEAD + GLSL_TERRAIN + `
  layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 iP; layout(location=3) in vec4 iS;
  uniform mat4 uVP; uniform vec3 uCol[10], uO, uBg; uniform float uS; out vec3 vC; out vec2 vU; out vec2 vH; out float vF;
  void main(){
    bool line = iP.w > 6.5 && iP.w < 7.5, tile = iS.y < .001;
    vec3 p = iP.xyz + aP * iS.xyz, c = iP.w >= 10. ? mix(uCol[3], uCol[2] * .92, iP.w - 10.) : uCol[int(iP.w + .5)];
    float sh = aN.y > .5 ? 1.1 : abs(aN.x) > .5 ? .86 : .96;
    if (tile) {
      float u = mod(p.z + uS, 384.); p.y += height(p.x, u);
      vec3 n = normalize(vec3(height(p.x - .4, u) - height(p.x + .4, u), .8, height(p.x, u - .4) - height(p.x, u + .4))); sh = .72 + .42 * max(0., dot(n, normalize(vec3(-.55, .7, -.45))));
    }
    float far = smoothstep(48., 90., length(iP.xz - uO.xz));
    vC = line ? mix(vec3(1.), uBg, far) : mix(c * sh * iS.w, uBg, far);
    vU = abs(aN.y) > .5 ? aP.xz : abs(aN.x) > .5 ? aP.zy : aP.xy; vH = abs(aN.y) > .5 ? iS.xz : abs(aN.x) > .5 ? iS.zy : iS.xy;
    vF = line ? 1. : tile ? (iP.w >= 10. ? mix(.74, .46, iP.w - 10.) : .36) : .94;
    gl_Position = uVP * vec4(p, 1.);
  }`;
  const boxFS = HEAD + `in vec3 vC; in vec2 vU, vH; in float vF; out vec4 o;
  void main(){
    if (vF > .99) { o = vec4(vC, 1.); return; }
    vec2 e = (1. - abs(vU)) * vH, w = max(fwidth(e), 1e-5), k = e / w; float l = (1. - smoothstep(.35, 1.35, min(k.x, k.y))) * clamp(min(vH.x / w.x, vH.y / w.y) / 5., 0., 1.) * step(vF, .9);
    o = vec4(mix(vC, min(vC * 1.12 + .20, 1.), l), mix(vF, .98, l));
  }`;
  const meshVS = HEAD + `
  layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform mat4 uVP; uniform vec4 uM; uniform float uY; out vec4 vC;
  void main(){ vec3 p = vec3(aP.x * uM.z + aP.z * uM.w + uM.x, aP.y + uY, -aP.x * uM.w + aP.z * uM.z + uM.y); gl_Position = uVP * vec4(p, 1.); vC = aC; }`;
  const meshFS = HEAD + `in vec4 vC; out vec4 o; void main(){ o = vC; }`;

  // ---------- our own car, as a small lit mesh ----------
  function carMesh() {
    const out = [], light = norm([-0.45, 0.8, -0.4]);
    const tri = (a, b, c, col) => {
      const n = norm(cross(sub(b, a), sub(c, a))); const k = 0.62 + 0.42 * Math.max(0, dot(n, light));
      [a, b, c].forEach((p) => out.push(...p, ...col.map((v) => Math.min(1, v * k)), 1));
    };
    const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
    const W = [0.97, 0.98, 1], G = [0.10, 0.12, 0.40], R = [1, 0.30, 0.18], K = [0.05, 0.06, 0.24];
    // rings of the body from bottom to roof: [y, halfWidth, zBack, zFront]
    const rings = [[0.28, 0.86, -2.25, 2.25], [0.55, 0.95, -2.36, 2.38], [0.88, 0.94, -2.34, 2.2], [0.98, 0.88, -2.25, 1.55]];
    const pt = (r) => [[-r[1], r[0], r[2]], [r[1], r[0], r[2]], [r[1], r[0], r[3]], [-r[1], r[0], r[3]]];
    const loft = (A, B, cols) => { const p = pt(A), q = pt(B); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(p[i], q[i], q[j], p[j], cols[i]); } };
    for (let i = 0; i < 3; i++) loft(rings[i], rings[i + 1], [W, W, W, W]);
    const cap = (r, col) => { const p = pt(r); quad(p[0], p[3], p[2], p[1], col); };
    cap(rings[3], W);
    const belt = [0.98, 0.84, -1.95, 1.15], roof = [1.46, 0.66, -1.25, 0.35];
    loft(belt, roof, [G, G, G, G]); cap([1.465, 0.67, -1.28, 0.38], W);
    const bar = (x0, x1, y0, y1, z, col) => quad([x0, y0, z], [x0, y1, z], [x1, y1, z], [x1, y0, z], col);
    bar(-0.86, 0.86, 0.72, 0.80, -2.37, R);                      // tail light
    for (const x of [-0.93, 0.93]) for (const z of [-1.42, 1.42]) { // wheels
      const s = Math.sign(x); for (let i = 0; i < 14; i++) {
        const a = i / 14 * 6.283, b = (i + 1) / 14 * 6.283, r = 0.35, X = x + s * 0.05;
        const p = (t, xx) => [xx, 0.35 + r * Math.sin(t), z + r * Math.cos(t)];
        tri([X, 0.35, z], p(a, X), p(b, X), K); tri([X, 0.35, z], p(b, X), p(a, X), K);
        quad(p(a, X), p(a, X - s * 0.25), p(b, X - s * 0.25), p(b, X), K); quad(p(b, X), p(b, X - s * 0.25), p(a, X - s * 0.25), p(a, X), K);
      }
    }
    for (let i = 0; i < 16; i++) {                                // sensor on the roof
      const a = i / 16 * 6.283, b = (i + 1) / 16 * 6.283, r = 0.17, p = (t, y) => [r * Math.cos(t), y, -0.4 + r * Math.sin(t)];
      quad(p(b, 1.47), p(b, 1.72), p(a, 1.72), p(a, 1.47), G); tri(p(b, 1.72), [0, 1.74, -0.4], p(a, 1.72), W); tri(p(a, 1.72), [0, 1.74, -0.4], p(b, 1.72), W);
    }
    return new Float32Array(out);
  }

  // ---------- blocks ----------
  function ground(v) {
    const rows = Math.round(L / v), x0 = -22, cols = Math.round(50 / v), n = rows * cols, y = new Float32Array(n), c = new Float32Array(n), r = new Float32Array(n), w = new Uint8Array(rows);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const k = i * cols + j, x = x0 + (j + 0.5) * v, u = i * v, ax = Math.abs(x), m = wild(u); r[k] = Math.random(); if (m > 0) w[i] = 1;
      if (m > 0.25 + 0.5 * r[k] || (m > 0 && ax > 12.6)) c[k] = TERRAIN + rough(x, u) * 0.999;
      else if (ax > 12.6) { c[k] = -1; continue; }
      else { const j2 = crossing(u); c[k] = ax >= 7 && j2 > 6 ? WALK : (j2 > 12.6 && ((Math.abs(ax - 3.5) < v / 2 && u % 8 < 3.6) || ax < v / 2 + 0.01)) || (j2 > 7.7 && j2 < 11 && ax < 7 && ax / 1.26 % 1 < 0.5) ? MARK : ROAD; }
      y[k] = c[k] === WALK ? 0.2 : 0.05;
    }
    return { rows, cols, x0, y, c, r, w };
  }
  // cells of one object: a shape test at every cell centre, then only the outer shell is kept
  function solid(o) {
    const lng = o.hz >= o.hx, H = 2 * o.hy, hw = lng ? o.hx : o.hz, hl = lng ? o.hz : o.hx, near = (a, b, e) => Math.abs(a - b) < e;
    if (o.c === PERSON) return (x, y, z) => y > 1.42 ? Math.hypot(x, y - 1.56, z) < 0.17 : y > 0.78 ? Math.abs(x) < (y > 1.18 ? 0.27 : 0.17) && Math.abs(z) < 0.13 : near(Math.abs(x), 0.12, 0.05) && near(z, (x > 0 ? 1 : -1) * 0.2 * (0.78 - y), 0.09);
    if (o.c === DROP) return (x, y, z) => y < 0.2 ? Math.max(Math.abs(x), Math.abs(z)) < 0.72 : Math.hypot(x, z) < 0.6 * (1 - y / 2.1) + 0.02;      // a traffic cone
    if (o.ball) return (x, y, z) => Math.hypot(x / o.hx, (y - o.hy) / o.hy, z / o.hz) < 1;
    return (x, y, z) => {
      const w = Math.abs(lng ? x : z), l = Math.abs(lng ? z : x), f = y / H;
      if (y < 0) return w > hw - 0.42 && w < hw && near(l, hl * 0.62, 0.36);                                         // wheels
      if (o.cab) return w < hw - 0.16 * f && l < hl - 0.62 * f;                                                       // cabin with sloping screens
      return w < hw && l < hl && (w - hw + 0.4 < 0 || l - hl + 0.4 < 0 || Math.hypot(w - hw + 0.4, l - hl + 0.4) < 0.4);     // body with rounded corners
    };
  }
  function blocksOf(o, v0) {
    if (o.c === BUILD || o.c === TREE || o.sig) return new Float32Array(0);
    const v = o.c === PERSON ? v0 * 0.6 : v0, S = solid(o), out = [], car = o.c === CAR && !o.cab, R = (h) => Math.ceil(h / v - 0.01), nx = R(o.hx), nz = R(o.hz), ny = Math.ceil(2 * o.hy / v), lo = car ? -Math.round(0.3 / v) : 0;
    const at = (a, b, k) => b < ny && S(a * v, (b + 0.5) * v, k * v);
    for (let a = -nx; a <= nx; a++) for (let b = lo; b < ny; b++) for (let k = -nz; k <= nz; k++) {
      if (!at(a, b, k) || (at(a - 1, b, k) && at(a + 1, b, k) && at(a, b + 1, k) && at(a, b, k - 1) && at(a, b, k + 1) && at(a, b - 1, k))) continue;
      out.push(a * v, (b + 0.5) * v, k * v, Math.random());
    }
    const q = new Float32Array(out); q.v = v; return q;
  }

  function create(canvas, opt) {
    opt = Object.assign({ still: false, s: 40, small: false }   /* cam, know, path, dot, fan: only for making still images */, opt);
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: !!opt.still, powerPreference: 'high-performance' });
    if (!gl) return null;
    const vs = opt.small ? 0.28 : V, ts = opt.small ? 0.8 : TILE, objs = layout(), G = ground(ts), grid = opt.small ? [80, 740] : [122, 1240];
    objs.forEach((o) => { o.b = blocksOf(o, vs); });
    const npcs = [...new Set(objs.map((o) => o.npc).filter(Boolean))];

    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
    };
    let P, B, M, HD; try { HD = prog(mapVS, mapFS); P = prog(pointsVS, pointsFS); B = prog(boxVS, boxFS); M = prog(meshVS, meshFS); } catch (e) { console.warn(e); return null; }

    const empty = gl.createVertexArray(), cube = [];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      if ((ax === 1 && s < 0) || (ax === 2 && s > 0)) continue;       // never seen: underside and far side
      const u = (ax + 1) % 3, w = (ax + 2) % 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], n = [0, 0, 0]; p[ax] = s; p[u] = i; p[w] = j; n[ax] = s; cube.push(...p, ...n); }
    }
    const boxVAO = gl.createVertexArray(); gl.bindVertexArray(boxVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cube), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    const CAP = Math.ceil(104 / ts) * G.cols + objs.reduce((a, o) => a + o.b.length / 4, 0) + 2000;
    const inst = new Float32Array(CAP * 8), instBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
    for (const k of [2, 3]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, (k - 2) * 16); gl.vertexAttribDivisor(k, 1); }
    const meshVAO = (data, usage) => { const a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); return { a, b, n: data.byteLength / 28 }; };
    const car = meshVAO(carMesh(), gl.STATIC_DRAW), lines = meshVAO(new Float32Array(7), gl.DYNAMIC_DRAW); gl.bindVertexArray(null);

    const mapData = hdMap(), mapVAO = gl.createVertexArray(), mapN = mapData.length / 9; gl.bindVertexArray(mapVAO); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, mapData, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 2, 12], [2, 4, 20]].forEach(([k, n, o]) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, 36, o); }); gl.bindVertexArray(null);

    // ---------- state ----------
    let t = 0, s = opt.s, v = SPEED, q = 0, m = 0, pick = 0, shown = 0;            // q: offset from the reference line, m: its slope
    const K = 9, cand = Array.from({ length: K }, () => ({ q: 0, a: 1 })), drops = [], uObj = new Float32Array(NMAX * 8);
    const mouse = { on: false, nx: 0, ny: 0, a: 0, x: 4, z: 20, sx: 0, sy: 0 };
    let cam = null, dprCap = 2, slow = 0;
    const ref = (z) => { const u = mod(s + z), w = wild(u); return 5.25 + (trail(u) - 5.25) * w; };
    let reach = 21, stuck = 0;                                                          // metres needed to change lane at this speed
    const lat = (c, z) => { const k = Math.min(1, Math.max(0, z / reach)); return q + m * z * (1 - k) * (1 - k) + (c - q) * k * k * (3 - 2 * k); };
    const relZ = (o) => wrap((o.npc ? o.npc.u : o.u) - s) + (o.off || 0);

    function toGround(nx, ny) {
      if (!cam) return null; const d = norm([0, 1, 2].map((i) => cam.f[i] + cam.r[i] * nx * cam.t * cam.asp + cam.u[i] * ny * cam.t));
      let y = cam.ground, hit = null;
      for (let i = 0; i < 3; i++) { let k = d[1] < -0.01 ? (y - cam.eye[1]) / d[1] : 1e4; if (cam.eye[2] + d[2] * k > 60) k = (60 - cam.eye[2]) / d[2]; hit = [cam.eye[0] + d[0] * k, cam.eye[2] + d[2] * k]; y = height(hit[0], mod(hit[1] + s)); }
      return { x: Math.max(-24, Math.min(28, hit[0])), z: hit[1] };
    }

    function plan(dt) {
      // other cars keep their distance
      for (const n of npcs) {
        let gap = 99; const z = wrap(n.u - s);
        const see = (x, zz, hz) => { const g = (zz - z) * n.d - hz; if (g > 0 && g < gap && Math.abs(x - n.x) < 2) gap = g; };
        see(ref(0) + q, 0, 2.3); for (const o of npcs) if (o !== n) see(o.x, wrap(o.u - s), 2.3); for (const o of drops) see(o.x, wrap(o.u - s), 0.8);
        const want = n.d * Math.max(0, Math.min(SPEED, (gap - 5.5) * 0.8)); n.v += Math.max(-9 * dt, Math.min(9 * dt, want - n.v)); n.u += n.v * dt;
        if (n.u > CITY - 4) n.u = 2; if (n.u < 2) n.u = CITY - 4; n.k = ss(1, 9, n.u) * (1 - ss(CITY - 13, CITY - 4, n.u));
      }
      // candidate paths, scored
      const w = wild(mod(s + 14)), lo = -4.4 + (-3.0 + 4.4) * w, hi = 1.2 + (3.0 - 1.2) * w, obs = [];
      const push = (o, x, vz, hx, hz) => { const z = relZ(o); if (z > -4 && z < 52 && Math.abs(x - ref(z)) < 8) obs.push([x, z, vz, hx, hz]); };
      for (const o of objs) if ((o.c === CAR && !o.cab) || o.c === ROCK || (o.c === PERSON && !o.sig)) push(o, o.x, o.npc ? o.npc.v : 0, o.hx, o.hz);
      for (const o of drops) push(o, o.x, 0, o.hx, o.hz);
      reach = Math.max(7, Math.min(21, v * 2.7)); const room = Math.max(0.35, 1.1 - stuck * 0.3);
      let goal = 0; if (mouse.a > 0.3 && mouse.z > 3) goal = Math.max(lo, Math.min(hi, mouse.x - ref(mouse.z))) * mouse.a;
      const clash = (c) => {
        let soft = 0; for (let d = 1.5; d < 46; d += 1.6) {
          const x = ref(d) + lat(c, d), tt = d / Math.max(3, v);
          for (const o of obs) { const dz = Math.abs(d - (o[1] + o[2] * tt)); if (dz < o[4] + 2.5) { const g = Math.abs(x - o[0]) - o[3]; if (g < room) return [d, soft]; if (g < room + 0.8) soft += (room + 0.8 - g) * 2; } }
        } return [99, soft];
      };
      let best = 1e9, bi = 0;
      cand.forEach((c, i) => {
        c.q = lo + (hi - lo) * i / (K - 1); const [d, soft] = clash(c.q); c.free = d > 46;
        const cost = (c.free ? 0 : 500 - d * 8) + soft + 0.55 * (c.q - goal) ** 2 + 0.9 * Math.abs(c.q - pick) + 0.25 * Math.abs(c.q - q);
        if (cost < best) { best = cost; bi = i; } c.a += ((c.free ? 1 : 0.22) - c.a) * Math.min(1, dt * 7);
      });
      pick = cand[bi].q; shown += (pick - shown) * Math.min(1, dt * 5);
      const hit = clash(shown)[0], want = hit < 46 ? Math.min(SPEED, Math.sqrt(7 * Math.max(0, hit - 4.5))) : SPEED * (1 - 0.18 * w);
      v += Math.max(-9 * dt, Math.min(3 * dt, want - v)); v = Math.max(0, v);
      stuck = v < 0.6 ? stuck + dt : Math.max(0, stuck - dt * 0.5);
      if (stuck > 2.6) { const o = drops.filter((e) => wrap(e.u - s) > 0 && e.age < 11.6).sort((a, b) => wrap(a.u - s) - wrap(b.u - s))[0]; if (o) { o.age = 11.6; stuck = 1.6; } else v = Math.max(v, 1.4); }
      const cap = 0.38 + 0.25 * (1 - v / SPEED), slope = Math.max(-cap, Math.min(cap, (lat(shown, reach / 3) - q) / reach * 3 * 1.9)); m += (slope - m) * Math.min(1, dt * 5); q += m * v * dt; s += v * dt;
    }

    function step(dt) {
      t += dt; mouse.a += ((mouse.on ? 1 : 0) - mouse.a) * Math.min(1, dt * 4);
      mouse.sx += ((mouse.on ? mouse.nx : 0) - mouse.sx) * Math.min(1, dt * 2.6); mouse.sy += ((mouse.on ? mouse.ny : 0) - mouse.sy) * Math.min(1, dt * 2.6);
      if (mouse.on) { const g = toGround(mouse.nx, mouse.ny); if (g) { const k = Math.min(1, dt * 11); mouse.x += (g.x - mouse.x) * k; mouse.z += (g.z - mouse.z) * k; } }
      for (let i = drops.length - 1; i >= 0; i--) { const o = drops[i]; o.age += dt; if (o.age > 12 || wrap(o.u - s) < -16) drops.splice(i, 1); }
      plan(dt);
    }

    function resize() {
      const d = opt.dpr || Math.min(window.devicePixelRatio || 1, opt.small ? 1.75 : dprCap), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } return d;
    }

    const lift = (x, z) => {                                   // blocks rise under the pointer and ripple when something lands
        let y = 0; if (mouse.a > 0.02) { const e = (x - mouse.x) ** 2 + (z - mouse.z) ** 2; if (e < 40) y = 0.55 * mouse.a * Math.exp(-e / 7); }
        for (const o of drops) if (o.age < 2.2 && o.age > 0.28) { const a = o.age - 0.28, e = Math.hypot(x - o.x, z - wrap(o.u - s)) - 15 * a; if (e * e < 12) y += 0.75 * Math.exp(-e * e / 2.5 - a * 1.9); } return y;
      };
    function pathMesh() {
      const out = [], strip = (f, w, z0, z1, up, col, a0, flat) => {
        const N = flat ? 1 : 40; let prev; for (let i = 0; i <= N; i++) {
          const e = i / N, z = z0 + (z1 - z0) * e, x = f(z), dx = f(z + 0.2) - f(z - 0.2), l = Math.hypot(dx, 0.4), nx = 0.4 / l * w, nz = -dx / l * w, a = flat ? a0 : a0 * Math.min(1, e * 8) * (1 - e * e), u = mod(z + s), y = height(x, u) + up + 0.34 * wild(u) + (mouse.a > 0.02 || drops.length ? 0.8 * lift(x, z) : 0);
          const A = [x - nx, y, z - nz, ...col, a], C = [x + nx, y, z + nz, ...col, a]; if (prev) out.push(...prev[0], ...prev[1], ...C, ...prev[0], ...C, ...A); prev = [A, C];
        }
      };
      cand.forEach((c) => strip((z) => ref(z) + lat(c.q * (opt.fan || 1), z), opt.fan ? 0.1 : 0.055, 2.4, 44, 0.12, [0.86, 0.9, 1], opt.fan ? 1 : 0.8 * c.a));
      strip((z) => ref(z) + lat(shown, z), 0.92, 2.3, 50, 0.17, COLORS[4], 0.95);
      for (const n of npcs) { const z = wrap(n.u - s); if (z > -4 && z < 66 && n.k > 0.5 && Math.abs(n.v) > 1) for (let i = 0; i < 4; i++) { const a = z + n.d * (2.9 + i * 2.6); strip(() => n.x, 0.13, a, a + n.d * 1.7, 0.12, [1, 1, 1], 0.95 - i * 0.2, true); } }
      return new Float32Array(out);
    }

    function draw() {
      const d = resize(), W = canvas.width, H = canvas.height; if (!W || !H) return;
      const ex = ref(0) + q, u0 = mod(s), gy = height(ex, u0), asp = W / H, tall = asp < 0.8, yaw = Math.atan((ref(0.6) - ref(-0.6)) / 1.2 + m);
      const o = tall ? { d: 29, h: 11.5, a: 0.8, f: 0.98, x: 0.8 } : { d: 27, h: 8.2, a: 1.9, f: 0.76, x: -1.7 };
      const turn = mouse.sx * 0.24, px = ex * 0.55 + o.x, H0 = o.h - mouse.sy * -1 * 2.2, base = gy * 0.7;
      const C = opt.cam, eye = C ? [ex + C.eye[0], gy + C.eye[1], C.eye[2]] : [px - Math.sin(turn) * o.d, H0 + base, 8.5 - Math.cos(turn) * o.d], at = C ? [ex + C.at[0], gy + C.at[1], C.at[2]] : [px, o.a + base, 14], f = norm(sub(at, eye)), r = norm(cross([0, 1, 0], f));
      cam = { eye, f, r, u: cross(f, r), t: Math.tan(o.f / 2), asp, ground: gy };
      if (C) o.f = C.f; const VP = viewProj(eye, at, o.f, asp), O = [ex, gy + 2.1, -0.4];
      const beat = t * 0.27, R = opt.R !== undefined ? opt.R : 42 + 18 * Math.sin(beat + 1.1), Ro = opt.R !== undefined ? opt.R : 11 + 17 * Math.sin(beat + 0.5), Rm = 74, cx = mouse.x, cz = mouse.z, cr = 9, off = 1 - mouse.a;
      const fix = opt.know, near = (x, z) => (cr - Math.hypot(x - cx, z - cz)) / 5.5 - off;
      const know = (x, z) => fix !== undefined ? fix : Math.max((Ro - Math.hypot(x - ex, z + 0.4)) / 13, near(x, z));
      const soil = (x, z, c) => {                                 // ground: blocks under the pointer, around an impact, and off the road
        if (fix !== undefined) return fix; let f = near(x, z); if (c >= TERRAIN) f = Math.max(f, (Ro + 18 - Math.hypot(x - ex, z + 0.4)) / 13);
        for (const o of drops) if (o.age < 1.9 && o.age > 0.28) f = Math.max(f, (1 - Math.abs(Math.hypot(x - o.x, z - wrap(o.u - s)) - 15 * (o.age - 0.28)) / 3.4) * (1.9 - o.age)); return f;
      };

      gl.viewport(0, 0, W, H); gl.clearColor(...BG, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);

      // things in range
      let nObj = 0; const live = [];
      const put = (e, x, z, y, k) => { if (nObj >= NMAX) return; uObj.set([x, y + e.hy * k, z, e.c, e.hx * k, e.hy * k, e.hz * k, e.ball], nObj++ * 8); };
      for (const e of objs) { const z = relZ(e); if (z < -26 || z > 98) continue; const k = e.npc ? e.npc.k : 1; if (k < 0.02) continue; live.push([e, e.x, z, e.y, k]); put(e, e.x, z, e.y, k); }
      for (const e of drops) { const z = wrap(e.u - s), k = Math.min(1, e.age * 6, Math.max(0, (12 - e.age) * 2.5)), fall = Math.max(0, 1 - e.age / 0.32), y = e.y + fall * fall * 7; live.push([e, e.x, z, y, k]); put(e, e.x, z, y, Math.max(0.01, k)); }

      gl.depthMask(false); gl.useProgram(HD.p); gl.uniformMatrix4fv(HD.u('uVP'), false, VP); gl.uniform3fv(HD.u('uO'), O); gl.uniform1f(HD.u('uRm'), Rm); gl.bindVertexArray(mapVAO);
      for (const k of [-1, 0, 1]) if (u0 - k * L < CITY + 26 && u0 - k * L > -101) { gl.uniform1f(HD.u('uS'), u0 - k * L); gl.drawArrays(gl.TRIANGLES, 0, mapN); }
      gl.depthMask(true);

      gl.useProgram(M.p); gl.uniformMatrix4fv(M.u('uVP'), false, VP); gl.uniform4f(M.u('uM'), ex, 0, Math.cos(yaw), Math.sin(yaw)); gl.uniform1f(M.u('uY'), gy + 0.3 * wild(u0));
      gl.bindVertexArray(car.a); gl.drawArrays(gl.TRIANGLES, 0, car.n);

      // blocks
      let j = 0; 
      const block = (x, y, z, c, rnd, hv, whole) => {
        let g = whole ? 1 : know(x, z) * 1.5 - rnd * 0.75; if (g <= 0) return; if (g > 1) g = 1; g = g * g * (3 - 2 * g);
        inst[j++] = x; inst[j++] = y - (1 - g) * 0.3; inst[j++] = z; inst[j++] = c; inst[j++] = hv * g; inst[j++] = hv * g; inst[j++] = hv * g; inst[j++] = 0.97 + rnd * 0.06;
      };
      const i0 = Math.ceil((s - 13) / ts), i1 = Math.floor((s + 90) / ts), ht = ts * 0.47, busy = drops.some((o) => o.age < 1.9);
      for (let i = i0; i <= i1; i++) {
        const z = i * ts - s, row = ((i % G.rows) + G.rows) % G.rows, a = row * G.cols; if (!G.w[row] && !busy && fix === undefined && (mouse.a < 0.02 || Math.abs(z - cz) > cr + 1)) continue;
        for (let c = 0; c < G.cols; c++) {
          const k = a + c, x = G.x0 + (c + 0.5) * ts; if (G.c[k] < 0) continue; let g = soil(x, z, G.c[k]) * 1.5 - G.r[k] * 0.4; if (g <= 0) continue; if (g > 1) g = 1; g = g * g * (3 - 2 * g); const l = lift(x, z);
          inst[j++] = x; inst[j++] = G.y[k] + l * 0.8; inst[j++] = z; inst[j++] = G.c[k]; inst[j++] = ht * g; inst[j++] = 0; inst[j++] = ht * g; inst[j++] = 1 + l * 0.35;
        }
      }
      for (const [e, x, z, y, k] of live) { const b = e.b, whole = e.c === DROP; if (k < 0.5 || !b.length || (!whole && know(x, z) < -0.5)) continue; for (let i = 0; i < b.length; i += 4) { const zz = z + b[i + 2]; if (zz > -13) block(x + b[i], y + b[i + 1], zz, e.c, b[i + 3], b.v * .42, whole); } }

      // outlines: things the car has noticed but not yet resolved, and the spot under the pointer
      const bar = (x, y, z, a, b, c) => { inst[j++] = x; inst[j++] = y; inst[j++] = z; inst[j++] = LINE; inst[j++] = a; inst[j++] = b; inst[j++] = c; inst[j++] = 1; };
      const frame = (x, y, z, a, b, c, k) => { for (const p of [-1, 1]) for (const w of [-1, 1]) { bar(x, y + p * b, z + w * c, a, k, k); bar(x + p * a, y, z + w * c, k, b, k); bar(x + p * a, y + w * b, z, k, k, c); } };
      for (const [e, x, z, y, k] of live) {
        if ((e.c !== CAR && e.c !== PERSON) || e.cab || e.sig || z < -6 || z > 72) continue; const g = Math.min(1, Math.max(0, 1 - know(x, z) * 1.6)) * k; if (g < 0.03) continue;
        const b = e.npc ? 0.74 : e.hy + 0.1; frame(x, y + b - 0.12, z, (e.hx + 0.14) * g, b * g, (e.hz + 0.16) * g, 0.026 * (1 + z / 28));
      }
      if (mouse.a > 0.05 && canDrop(cx, cz)) { const y = height(cx, mod(cz + s)) + 0.12 + 0.3 * wild(mod(cz + s)) + 0.5 * mouse.a, k = 0.04 * (1 + cz / 40), a = 0.95 * mouse.a; bar(cx, y, cz - a, a, k, k); bar(cx, y, cz + a, a, k, k); bar(cx - a, y, cz, k, k, a); bar(cx + a, y, cz, k, k, a); }
      // cells: depth first, then colour, so only the nearest surface shows
      gl.useProgram(B.p); gl.uniformMatrix4fv(B.u('uVP'), false, VP); gl.uniform3fv(B.u('uCol'), COLORS.flat()); gl.uniform3fv(B.u('uO'), O); gl.uniform3fv(B.u('uBg'), BG); gl.uniform1f(B.u('uS'), u0);
      gl.bindVertexArray(boxVAO); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, j); 
      gl.depthMask(true); gl.colorMask(false, false, false, false); gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.length / 6, j / 8);
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.drawArraysInstanced(gl.TRIANGLES, 0, cube.length / 6, j / 8); gl.depthFunc(gl.LESS); gl.depthMask(false);

      // sensor points
      let offroad = 0; for (let z = -20; z < 96; z += 4) offroad = Math.max(offroad, wild(mod(s + z)));
      gl.depthMask(false); gl.useProgram(P.p); gl.uniformMatrix4fv(P.u('uVP'), false, VP); gl.uniform4fv(P.u('uObj'), uObj); gl.uniform1i(P.u('uN'), nObj); gl.uniform3fv(P.u('uO'), O); gl.uniform3fv(P.u('uEye'), eye); gl.uniform3fv(P.u('uCol'), COLORS.flat());
      gl.uniform2f(P.u('uGrid'), grid[0], grid[1]); gl.uniform1f(P.u('uS'), u0); gl.uniform1f(P.u('uPx'), d * (opt.dot || 1)); gl.uniform1f(P.u('uR'), R); gl.uniform1f(P.u('uRo'), Ro); gl.uniform4f(P.u('uCur'), cx, cz, cr, mouse.a); gl.uniform1f(P.u('uSweep'), (t * 0.45) % 1); gl.uniform1f(P.u('uOff'), offroad); gl.uniform1f(P.u('uFix'), fix !== undefined ? fix : -9);
      gl.bindVertexArray(empty); gl.drawArrays(gl.POINTS, 0, grid[0] * grid[1]);

      if (opt.path !== false) { const data = pathMesh(); gl.useProgram(M.p); gl.uniform4f(M.u('uM'), 0, 0, 1, 0); gl.uniform1f(M.u('uY'), 0);
      gl.bindVertexArray(lines.a); gl.bindBuffer(gl.ARRAY_BUFFER, lines.b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, data.length / 7); }
      gl.depthMask(true); gl.bindVertexArray(null);
    }

    const canDrop = (x, z) => { if (z < 5 || z > 58) return false; const u = mod(z + s), w = wild(u); return w > 0.5 ? Math.abs(x - trail(u)) < 6 : Math.abs(x) < 7; };
    let raf = 0, last = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop); const gap = now - last, dt = Math.min(0.05, gap / 1000 || 0); last = now;
      if (gap > 26 && gap < 200) { if (++slow > 50 && dprCap > 1) { dprCap = dprCap > 1.3 ? 1.25 : 1; grid[1] = Math.round(grid[1] * 0.8); slow = 0; } } else if (slow > 0) slow -= 0.5;
      step(dt); draw();
    };
    for (let i = 0; i < 40; i++) step(1 / 30);
    t = 0; if (opt.setup) opt.setup({ mouse, step, drop: (x, z) => drop(x, z) });
    function drop(x, z) {
      if (!canDrop(x, z)) return false; if (drops.length > 4) drops.shift();
      const u = mod(z + s), o = { x, u, hx: 0.85, hy: 0.85, hz: 0.85, c: DROP, y: height(x, u) + 0.1 * wild(u), ball: 2, age: 0 }; o.b = blocksOf(o, vs); drops.push(o); return true;
    }
    return {
      draw, step,
      play() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } },
      stop() { cancelAnimationFrame(raf); raf = 0; },
      get playing() { return !!raf; },
      point(nx, ny) { mouse.nx = nx; mouse.ny = ny; if (!mouse.on) { mouse.on = true; const g = toGround(nx, ny); if (g && mouse.a < 0.1) { mouse.x = g.x; mouse.z = g.z; } } const g = toGround(nx, ny); return !!g && canDrop(g.x, g.z); },
      leave() { mouse.on = false; },
      drop(nx, ny) { const g = toGround(nx, ny); return !!g && drop(g.x, g.z); },
      get state() { return { s, v, q, x: ref(0) + q, drops: drops.length, t }; },
    };
  }
  window.StreetScene = { create };
})();
