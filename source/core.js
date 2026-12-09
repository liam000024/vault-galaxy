/* Vault Galaxy: notes as stars around a black hole. One file, no dependencies. */
(function (global) {
'use strict';

const TAU = Math.PI * 2, RS = 22, DISK_IN = 2.6 * RS, DISK_OUT = 8.5 * RS, FOV = 0.87, HOME_DIST = 1500, MAX_GROUPS = 10, DAY = 864e5;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const THEMES = {
  Gargantua: { star: [255, 248, 235], link: [190, 200, 230], accent: '#f2b36b', diskA: '#fff1d6', diskB: '#e0772e' },
  Ice: { star: [215, 235, 255], link: [140, 190, 255], accent: '#7db7ff', diskA: '#e8f6ff', diskB: '#3f7fe0' },
  Ember: { star: [255, 225, 205], link: [255, 150, 120], accent: '#ff7a4d', diskA: '#ffe2b8', diskB: '#d8331f' },
  Aurora: { star: [215, 255, 235], link: [120, 230, 190], accent: '#5fe0a8', diskA: '#eafff4', diskB: '#1fa97a' },
  Violet: { star: [238, 225, 255], link: [185, 150, 255], accent: '#b08cff', diskA: '#f6ecff', diskB: '#7a3fe0' },
};

// ---------- analysis: pure functions, covered by selftest.mjs ----------

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pretty = s => /^\d{4}-\d\d$/.test(s) ? s : s.replace(/^\d+[\s._-]+/, '').replace(/[-_]+/g, ' ').trim();
const month = ms => new Date(ms || 0).toISOString().slice(0, 7);

function readTags(text) {
  const tags = new Set();
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const m = fm && /^tags:[ \t]*(.*(?:\r?\n[ \t]+-.*)*)/m.exec(fm[1]);
  if (m) for (const t of m[1].replace(/^\s*-\s*/gm, ',').split(/[,\[\]\s"']+/)) if (t) tags.add(t.replace(/^#/, '').toLowerCase());
  const body = text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\n]*`/g, ' ');
  // hex colours such as #fff look like tags, so they are left out
  for (const t of body.matchAll(/(?:^|[\s(])#([A-Za-z][\w/-]*)/g)) if (!/^[0-9a-f]{3,8}$/i.test(t[1])) tags.add(t[1].toLowerCase());
  return tags;
}

function analyze(files) {
  const nodes = files.map((f, id) => {
    const parts = f.path.split('/'), file = parts.pop(), text = f.text || '', md = /\.(md|markdown)$/i.test(file);
    // only notes have headings, tags and links of their own; any other file is a page with its name and whatever text could be read
    return { id, path: f.path, name: file.replace(/\.(md|markdown)$/i, ''), dir: parts.join('/'), key: parts.slice(0, 2).join('/'),
      mtime: f.mtime || 0, text, lower: (f.path + '\n' + text).toLowerCase(), chat: !!f.chat, md, pic: !!f.pic, removable: !!f.removable,
      sections: md ? (text.match(f.chat ? /^\*\*(You|Assistant):\*\*/gm : /^#{1,6}\s/gm) || []).length : 0, tags: md && !f.chat ? readTags(text) : new Set(), deg: 0, nb: [] };
  });
  const byName = new Map();
  for (const n of nodes) { const k = n.name.toLowerCase(); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(n); }

  // a link is a [[wikilink]], a Markdown link to a .md file, or a `file.md` mention
  const links = [], seen = new Set(), re = /\[\[([^\]|#\n]+)|\]\(([^)#\s]+?\.md)|`([^`\s]+?\.md)`/g;
  for (const n of nodes) {
    if (n.chat || !n.md) continue;
    for (const m of n.text.matchAll(re)) {
      let raw = m[1] || m[2] || m[3];
      try { raw = decodeURIComponent(raw); } catch (e) { /* keep the raw text */ }
      const want = raw.replace(/\.md$/i, '').trim().toLowerCase(), hits = byName.get(want.split('/').pop());
      if (!hits) continue;
      // a link that names its folder goes to that exact page. A bare name stays in its own folder or group;
      // when several pages elsewhere share that name there is no telling which is meant, so no link is drawn
      const t = hits.find(h => (h.dir + '/' + h.name).toLowerCase() === want) || hits.find(h => h.dir === n.dir) || hits.find(h => h.key === n.key) || (hits.length === 1 ? hits[0] : null);
      if (!t || t === n) continue;
      const k = n.id < t.id ? n.id + ':' + t.id : t.id + ':' + n.id;
      if (seen.has(k)) continue;
      seen.add(k); links.push([n.id, t.id]); n.deg++; t.deg++; n.nb.push(t.id); t.nb.push(n.id);
    }
  }

  // groups: folders up to two levels deep; a flat folder falls back to each note's first tag
  const flat = nodes.every(n => n.key === (nodes[0] || {}).key);
  const tagged = nodes.filter(n => n.tags.size).length;
  const keyOf = flat && tagged * 2 >= nodes.length && tagged ? n => (n.tags.size ? '#' + [...n.tags][0] : '') : n => n.key;
  const buckets = new Map();
  for (const n of nodes) { const k = keyOf(n); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(n); }
  const sorted = [...buckets].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const groups = sorted.slice(0, MAX_GROUPS).map(([key, items]) => ({ key, items, label: pretty(key.split('/').pop()) || 'Loose notes' }));
  const rest = sorted.slice(MAX_GROUPS).flatMap(e => e[1]);
  if (rest.length) groups.push({ key: '\u0000other', items: rest, label: 'Other' });

  // layout: groups sit on a sunflower spiral around the hole, notes scatter inside their group
  groups.forEach((g, gi) => {
    const ang = gi * 2.39996 + 0.5, gr = rng(hash(g.key));
    g.spread = 40 + 17 * Math.sqrt(g.items.length);
    // start just outside the disk and step outward until this group is clear of the ones already placed
    let rad = DISK_OUT + 50 + g.spread;
    while (groups.slice(0, gi).some(p => Math.hypot(Math.cos(ang) * rad - p.c[0], Math.sin(ang) * rad - p.c[2]) < (g.spread + p.spread) * 0.85)) rad += 20;
    g.c = [Math.cos(ang) * rad, (gr() - 0.5) * 50, Math.sin(ang) * rad];
    const dirs = new Set(g.items.map(n => n.dir));
    for (const n of g.items) {
      let c = g.c, s = g.spread;
      if (dirs.size > 1) { // subfolders become smaller knots inside the group
        const d = rng(hash(n.dir)), a = d() * TAU, m = g.spread * 0.8 * Math.sqrt(d());
        c = [g.c[0] + Math.cos(a) * m, g.c[1] + (d() - 0.5) * 30, g.c[2] + Math.sin(a) * m]; s = g.spread * 0.6;
      }
      const r = rng(hash(n.path)), d = s * Math.cbrt(r()), th = r() * TAU, ph = Math.acos(2 * r() - 1);
      n.p = [c[0] + d * Math.sin(ph) * Math.cos(th), c[1] + d * Math.cos(ph) * 0.4, c[2] + d * Math.sin(ph) * Math.sin(th)];
      n.g = g;
    }
  });

  const tags = new Map();
  for (const n of nodes) for (const t of n.tags) { if (!tags.has(t)) tags.set(t, []); tags.get(t).push(n); }
  return { nodes, links, groups, tags };
}

// ChatGPT exports use `mapping`, Claude exports use `chat_messages`; each chat becomes one note
function parseChats(json) {
  const out = [], used = new Set();
  const add = (title, created, updated, text) => {
    let path = 'Chats/' + month(created) + '/' + String(title || 'Untitled chat').replace(/[\/\\]/g, ' ').slice(0, 80);
    for (let i = 2; used.has(path); i++) path = path.replace(/( \(\d+\))?$/, ' (' + i + ')');
    used.add(path); out.push({ path: path + '.md', mtime: updated || created || 0, text, chat: true });
  };
  for (const c of Array.isArray(json) ? json : []) {
    if (c && c.mapping) {
      const msgs = Object.values(c.mapping).map(x => x && x.message).filter(m => m && m.author && m.author.role !== 'system' && m.content && Array.isArray(m.content.parts))
        .sort((a, b) => (a.create_time || 0) - (b.create_time || 0));
      const text = msgs.map(m => '**' + (m.author.role === 'user' ? 'You' : 'Assistant') + ':** ' + m.content.parts.filter(p => typeof p === 'string').join('\n')).filter(t => t.length > 20).join('\n\n');
      add(c.title, (c.create_time || 0) * 1000, (c.update_time || c.create_time || 0) * 1000, text);
    } else if (c && Array.isArray(c.chat_messages)) {
      const text = c.chat_messages.map(m => '**' + (m.sender === 'human' ? 'You' : 'Assistant') + ':** ' + (m.text || (m.content || []).map(p => p.text || '').join('\n'))).join('\n\n');
      add(c.name, Date.parse(c.created_at) || 0, Date.parse(c.updated_at || c.created_at) || 0, text);
    }
  }
  return out;
}

// minimum spanning tree, so the notes sharing a tag read as one figure
function constellation(items) {
  items = items.slice(0, 400);
  const tree = items.slice(0, 1), rest = items.slice(1), edges = [];
  while (rest.length) {
    let best = Infinity, bi = 0, from = null;
    for (const a of tree) for (let i = 0; i < rest.length; i++) {
      const b = rest[i], d = (a.p[0] - b.p[0]) ** 2 + (a.p[1] - b.p[1]) ** 2 + (a.p[2] - b.p[2]) ** 2;
      if (d < best) { best = d; bi = i; from = a; }
    }
    edges.push([from, rest[bi]]); tree.push(rest.splice(bi, 1)[0]);
  }
  return edges;
}

// ---------- the black hole: light paths are bent step by step in a fragment shader ----------

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform vec3 uCam; uniform mat3 uBasis; uniform float uF, uTime, uRs, uIn, uOut; uniform vec3 uA, uB;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y); }
vec3 sky(vec3 d){
  vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))); vec3 c = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 g = uv * (k == 0 ? 55.0 : 120.0); vec2 id = floor(g) + float(k) * 17.0; vec2 f = fract(g) - 0.5;
    vec2 o = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
    c += step(0.93, hash(id)) * smoothstep(0.10, 0.0, length(f - o)) * (0.25 + 0.75 * hash(id + 9.3)) * (k == 0 ? 0.9 : 0.45);
  }
  return c;
}
vec4 disk(vec3 hp, vec3 v){
  float rr = length(hp.xz), u = (rr - uIn) / (uOut - uIn);
  if (u < 0.0 || u > 1.0) return vec4(0.0);
  float bands = 0.55 + 0.45 * noise(vec2(rr / uRs * 4.0, 1.7));
  float w = uTime * 0.5 / (0.35 + u * 2.0); mat2 R = mat2(cos(w), -sin(w), sin(w), cos(w));
  float swirl = 0.6 + 0.4 * noise(R * hp.xz / uRs * 1.3);
  float bright = pow(1.0 - u, 2.2) * 2.6 + 0.12;
  float dop = pow(1.0 + 0.55 * dot(normalize(vec3(-hp.z, 0.0, hp.x)), -normalize(v)), 3.0);
  float edge = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.55, u);
  return vec4(mix(uB, uA, pow(1.0 - u, 1.5)) * bright * bands * swirl * dop, edge * clamp(0.35 + bright * 0.5, 0.0, 0.92));
}
void main(){
  vec3 rd = normalize(uBasis * vec3(gl_FragCoord.xy - 0.5 * uRes, uF));
  vec3 col = vec3(0.0), dir = rd; float T = 1.0, shadow = 1.0;
  float tca = -dot(uCam, rd), b = length(uCam + rd * tca);
  if (tca > 0.0 && b < uRs * 16.0) {
    vec3 x = uCam + rd * max(0.0, tca - uRs * 20.0), v = rd, hv = cross(x, v); float h2 = dot(hv, hv);
    for (int i = 0; i < 140; i++) {
      float r = length(x);
      if (r < uRs) { T = 0.0; shadow = 0.0; break; }
      vec3 xn = x + v * clamp(r * 0.1, uRs * 0.04, uRs * 1.5);
      if (x.y * xn.y < 0.0) { vec4 d = disk(mix(x, xn, x.y / (x.y - xn.y)), v); col += T * d.rgb * d.a; T *= 1.0 - d.a; }
      v += -1.5 * uRs * h2 * xn / pow(length(xn), 5.0) * length(xn - x);
      x = xn;
      if ((r > uRs * 22.0 && dot(x, v) > 0.0) || T < 0.02) break;
    }
    dir = normalize(v);
  }
  col += T * sky(dir);
  col += mix(uB, uA, 0.4) * exp(-b / (uRs * 4.5)) * step(0.0, tca) * 0.22 * shadow;
  col = 1.0 - exp(-col * 1.6);
  gl_FragColor = vec4(pow(col, vec3(0.9)), 1.0);
}`;

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

function initHole(canvas) {
  let gl = null;
  try { gl = canvas.getContext('webgl', { alpha: false, antialias: false }); } catch (e) { /* no WebGL */ }
  if (!gl) return null;
  const prog = gl.createProgram();
  try {
    for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) { console.warn('Vault Galaxy: black hole shader unavailable, drawing the flat fallback.', e); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'), U = n => gl.getUniformLocation(prog, n);
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(U('uRs'), RS); gl.uniform1f(U('uIn'), DISK_IN); gl.uniform1f(U('uOut'), DISK_OUT);
  return u => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U('uRes'), canvas.width, canvas.height); gl.uniform3fv(U('uCam'), u.cam);
    gl.uniformMatrix3fv(U('uBasis'), false, u.basis); gl.uniform1f(U('uF'), u.f); gl.uniform1f(U('uTime'), u.time);
    gl.uniform3fv(U('uA'), hex(u.a)); gl.uniform3fv(U('uB'), hex(u.b));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

// ---------- the view ----------

const plain = s => s.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, (m, t) => t.split('/').pop()).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^(\s*)[-*+]\s+/, '$1\u2022 ')
  .replace(/^\s*\|\s*/, '').replace(/\s*\|\s*$/, '').replace(/\s*\|\s*/g, '  \u00b7  ');

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const fmtDay = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000); if (m < 2) return 'just now'; if (m < 60) return m + ' minutes ago';
  const h = Math.round(m / 60); if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24); return d + (d === 1 ? ' day ago' : ' days ago');
}
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

function mount(host, opt) {
  opt = opt || {};
  const doc = host.ownerDocument, win = doc.defaultView, KEY = 'vault-galaxy';
  const reduced = win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = { theme: 'Gargantua', diskA: '', diskB: '', owner: opt.owner || '', idleMin: 5, lastVisit: 0 };
  try { Object.assign(S, JSON.parse(win.localStorage.getItem(KEY) || '{}')); } catch (e) { /* first run or storage blocked */ }
  const save = () => { try { win.localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage blocked */ } };
  const prevVisit = S.lastVisit; S.lastVisit = Date.now(); save();
  const theme = () => THEMES[S.theme] || THEMES.Gargantua;

  function el(tag, attrs, ...kids) {
    const e = doc.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k]; if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c);
    return e;
  }
  const fill = (parent, ...kids) => parent.replaceChildren(...kids.flat(Infinity).filter(c => c != null && c !== false));
  const btn = (label, onclick, attrs) => el('button', Object.assign({ type: 'button', onclick }, attrs), label);

  // --- DOM skeleton ---
  const glc = el('canvas', { class: 'vg-gl' }), cv = el('canvas', { class: 'vg-2d' }), ctx = cv.getContext('2d');
  const labels = el('div', { class: 'vg-labels' }), tip = el('div', { class: 'vg-tip', hidden: true });
  const brand = el('div', { class: 'vg-brand' }), back = btn('← All groups', () => goHome(), { class: 'vg-pill vg-back', hidden: true });
  const tagChip = btn('', () => setTag(null), { class: 'vg-pill vg-tagchip', hidden: true });
  const greet = el('section', { class: 'vg-greet' }), reader = el('aside', { class: 'vg-reader', hidden: true });
  const home = el('div', { class: 'vg-home', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Home', hidden: true });
  const settings = el('div', { class: 'vg-settings', role: 'dialog', 'aria-label': 'Settings', hidden: true });
  const caption = el('div', { class: 'vg-caption', hidden: true }), toastEl = el('div', { class: 'vg-toast', role: 'status', hidden: true });
  const drop = el('div', { class: 'vg-drop', hidden: true });
  // command-deck readouts in the bottom corners; decoration only, so screen readers skip them
  const hudL = el('pre'), hudR = el('pre'), hud = el('div', { class: 'vg-hud', 'aria-hidden': 'true' }, hudL, hudR);
  const spinBtn = btn('❙❙', () => { spin = !spin; spinBtn.textContent = spin ? '❙❙' : '▶'; }, { 'aria-label': 'Pause or resume rotation' });
  const top = el('div', { class: 'vg-top' },
    el('div', { class: 'vg-left' }, brand, back, tagChip),
    btn('Home', () => openHome(), { class: 'vg-pill vg-homebtn' }),
    el('div', { class: 'vg-right' },
      opt.onAdd && btn('+ Add files', () => opt.onAdd(), { class: 'vg-pill' }),
      btn('Pages', () => openHome(true, true), { class: 'vg-pill' }),
      btn('Tour', () => (tour ? stopTour() : startTour()), { class: 'vg-pill' }),
      btn('⚙', () => toggleSettings(), { class: 'vg-pill', 'aria-label': 'Settings' })));
  const ctl = el('div', { class: 'vg-ctl' },
    btn('−', () => { goal.dist = clamp(goal.dist * 1.3, 60, 2600); }, { 'aria-label': 'Zoom out' }),
    btn('+', () => { goal.dist = clamp(goal.dist / 1.3, 60, 2600); }, { 'aria-label': 'Zoom in' }),
    btn('⟲', () => goHome(), { 'aria-label': 'Reset view' }), spinBtn,
    btn('☾', () => startSaver(), { 'aria-label': 'Start screensaver' }));
  const root = el('div', { class: 'vg' + (opt.embedded ? ' vg-embedded' : ''), tabindex: '-1' },
    glc, cv, labels, hud, top, greet, tip, ctl, caption, reader, home, settings, drop, toastEl);
  host.append(root);

  // --- state ---
  const drawHole = initHole(glc);
  let data = analyze([]), W = 0, H = 0, f = 1, sprite = null;
  const cam = { yaw: 0.6, pitch: 0.42, dist: HOME_DIST, t: [0, 0, 0] }, goal = { pitch: 0.42, dist: HOME_DIST, t: [0, 0, 0] };
  let C = [0, 0, 0], RT = [1, 0, 0], UP = [0, 1, 0], FW = [0, 0, -1];
  let hover = null, sel = null, focusG = null, activeTag = null, tagEdges = [], spin = true, drag = null, tour = null, saver = false;
  let lastInput = Date.now(), saverAt = 0, last = 0, raf = 0, dead = false, holeS = null, toastTimer = 0;
  let warp = 0, hudAt = 0, frames = 0, bootEnd = null, pics = [];

  const dustRng = rng(7), dust = [];
  for (let i = 0; i < 800; i++) {
    const r = DISK_OUT + 30 + 640 * Math.sqrt(dustRng()), a = (i % 2) * Math.PI + r * 0.006 + (dustRng() - 0.5) * 1.6;
    dust.push([Math.cos(a) * r, (dustRng() - 0.5) * 40, Math.sin(a) * r, 0.1 + dustRng() * 0.35]);
  }
  const arcs = [600, 720, 830, 930, 1010].map((r, i) => ({ r, a: i * 1.9, span: 0.5 + (i % 3) * 0.25, speed: 0.05 / (1 + i * 0.4) }));

  function makeSprite() {
    const s = theme().star; sprite = el('canvas'); sprite.width = sprite.height = 64;
    const c = sprite.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32), rgb = s.join(',');
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.16, 'rgba(' + rgb + ',.9)');
    g.addColorStop(0.45, 'rgba(' + rgb + ',.16)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    root.style.setProperty('--vg-accent', theme().accent);
  }
  makeSprite();

  function resize() {
    W = root.clientWidth; H = root.clientHeight; if (!W || !H) return;
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    glc.width = W; glc.height = H; // the shader runs at 1x: it is the costly part and a soft glow hides the difference
  }
  const ro = new win.ResizeObserver(resize); ro.observe(root); resize();

  function project(p) {
    const x = p[0] - C[0], y = p[1] - C[1], z = p[2] - C[2], d = x * FW[0] + y * FW[1] + z * FW[2];
    if (d < 8) return null;
    const k = f / d;
    return [W / 2 + (x * RT[0] + y * RT[1] + z * RT[2]) * k, H / 2 - (x * UP[0] + y * UP[1] + z * UP[2]) * k, k, d];
  }
  const lit = n => (activeTag ? n.tags.has(activeTag) : focusG ? n.g === focusG : true);

  // --- drawing ---
  function frame(now) {
    if (dead) return;
    raf = win.requestAnimationFrame(frame);
    if (!W || !H || doc.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000), time = now / 1000; last = now;
    if (!saver && S.idleMin > 0 && data.nodes.length && home.hidden && Date.now() - lastInput > S.idleMin * 60000) startSaver();
    if (saver) { cam.yaw += dt * 0.05; goal.pitch = 0.35 + 0.22 * Math.sin(time * 0.05); goal.dist = HOME_DIST * (0.72 + 0.25 * Math.sin(time * 0.031)); goal.t = [0, 0, 0]; }
    else if (spin && !drag && !reduced && reader.hidden) cam.yaw += dt * 0.03;
    if (tour && now > tour.next) tourStep(now);
    const k = reduced ? 1 : 1 - Math.exp(-dt * 2.6);
    // how hard the camera is flying, 0 to 1: it smears the stars into streaks and widens the view for a moment
    const rush = reduced || !dt ? 0 : (Math.abs(goal.dist - cam.dist) + Math.hypot(goal.t[0] - cam.t[0], goal.t[1] - cam.t[1], goal.t[2] - cam.t[2])) * k / dt;
    warp += (clamp((rush - 300) / 1800, 0, 1) - warp) * Math.min(1, dt * 6);
    cam.dist += (goal.dist - cam.dist) * k; cam.pitch += (goal.pitch - cam.pitch) * k;
    for (let i = 0; i < 3; i++) cam.t[i] += (goal.t[i] - cam.t[i]) * k;

    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    C = [cam.t[0] + cam.dist * cp * Math.sin(cam.yaw), cam.t[1] + cam.dist * sp, cam.t[2] + cam.dist * cp * Math.cos(cam.yaw)];
    FW = norm([cam.t[0] - C[0], cam.t[1] - C[1], cam.t[2] - C[2]]); RT = norm(cross(FW, [0, 1, 0])); UP = cross(RT, FW);
    f = (H / 2) / Math.tan((FOV + 0.22 * warp) / 2);

    if (drawHole) drawHole({ cam: C, basis: [...RT, ...UP, ...FW], f, time, a: S.diskA || theme().diskA, b: S.diskB || theme().diskB });
    ctx.clearRect(0, 0, W, H);
    holeS = project([0, 0, 0]);
    const shadowR = holeS ? 2.6 * RS * holeS[2] : 0;
    if (!drawHole && holeS) { // flat fallback when WebGL is missing
      ctx.strokeStyle = S.diskA || theme().diskA; ctx.lineWidth = shadowR * 0.25; ctx.beginPath(); ctx.arc(holeS[0], holeS[1], shadowR * 1.15, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(holeS[0], holeS[1], shadowR, 0, TAU); ctx.fill();
    }
    const hidden = s => holeS && s[3] > holeS[3] && Math.hypot(s[0] - holeS[0], s[1] - holeS[1]) < shadowR;
    const star = theme().star.join(','), link = theme().link.join(',');

    // while flying, every point of light is drawn with a tail pointing away from the middle of the view
    const streak = warp > 0.03 ? s => { ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] + (s[0] - W / 2) * 0.24 * warp, s[1] + (s[1] - H / 2) * 0.24 * warp); } : null;
    ctx.fillStyle = ctx.strokeStyle = 'rgb(' + star + ')'; ctx.lineWidth = 1; ctx.beginPath();
    for (const d of dust) { const s = project(d); if (s && !hidden(s)) { ctx.globalAlpha = d[3]; ctx.fillRect(s[0], s[1], 1.3, 1.3); if (streak) streak(s); } }
    ctx.globalAlpha = 0.3 * warp; if (streak) ctx.stroke();
    ctx.globalAlpha = 1;

    for (const a of arcs) { // decorative orbit trails
      const head = a.a + time * a.speed; let prev = null;
      for (let i = 0; i <= 24; i++) {
        const ang = head - a.span * (1 - i / 24), s = project([Math.cos(ang) * a.r, 0, Math.sin(ang) * a.r]);
        if (s && prev) { ctx.strokeStyle = 'rgba(255,255,255,' + (0.05 + 0.5 * (i / 24)) + ')'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(s[0], s[1]); ctx.stroke(); }
        if (s && i === 24) ctx.drawImage(sprite, s[0] - 7, s[1] - 7, 14, 14);
        prev = s;
      }
    }

    for (const n of data.nodes) { n.s = project(n.p); if (n.s && hidden(n.s)) n.s = null; }
    const filtered = !!(activeTag || focusG);
    ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(' + link + ',' + (filtered ? 0.06 : 0.15) + ')'; ctx.beginPath();
    for (const l of data.links) { const A = data.nodes[l[0]].s, B = data.nodes[l[1]].s; if (A && B) { ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); } }
    ctx.stroke();
    if (!reduced) { // a point of light runs along each link, so the map reads as live; at most 1500 of them
      ctx.fillStyle = 'rgb(' + link + ')';
      for (let i = 0, step = Math.ceil(data.links.length / 1500) || 1; i < data.links.length; i += step) {
        const A = data.nodes[data.links[i][0]].s, B = data.nodes[data.links[i][1]].s; if (!A || !B) continue;
        const u = (time * 0.22 + i * 0.618) % 1;
        ctx.globalAlpha = (filtered ? 0.3 : 0.85) * Math.sin(u * Math.PI); ctx.fillRect(A[0] + (B[0] - A[0]) * u - 1, A[1] + (B[1] - A[1]) * u - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    const hot = hover || sel;
    if (hot && hot.s) {
      ctx.lineWidth = 1.2; ctx.strokeStyle = theme().accent; ctx.globalAlpha = 0.8; ctx.beginPath();
      for (const id of hot.nb) { const B = data.nodes[id].s; if (B) { ctx.moveTo(hot.s[0], hot.s[1]); ctx.lineTo(B[0], B[1]); } }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (tagEdges.length) {
      ctx.lineWidth = 1.4; ctx.strokeStyle = theme().accent; ctx.shadowColor = theme().accent; ctx.shadowBlur = 8; ctx.beginPath();
      for (const e of tagEdges) if (e[0].s && e[1].s) { ctx.moveTo(e[0].s[0], e[0].s[1]); ctx.lineTo(e[1].s[0], e[1].s[1]); }
      ctx.stroke(); ctx.shadowBlur = 0;
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const n of data.nodes) {
      const s = n.s; if (!s) continue;
      const on = lit(n), size = (4 + 2.4 * Math.sqrt(n.deg)) * clamp(s[2] * 1.6, 0.5, 1.7) * (n === hot ? 1.7 : 1) * (filtered && on ? 1.25 : 1);
      n.r = size; ctx.globalAlpha = on ? clamp(1.25 - s[3] / 2600, 0.45, 1) : 0.13;
      ctx.drawImage(sprite, s[0] - size, s[1] - size, size * 2, size * 2);
    }
    if (streak) { ctx.globalAlpha = 0.55 * warp; ctx.strokeStyle = 'rgb(' + star + ')'; ctx.lineWidth = 1.2; ctx.beginPath(); for (const n of data.nodes) if (n.s) streak(n.s); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.font = '11px -apple-system, "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#e9e6e1';
    const placed = [], shown = new Set(); pics = [];
    // page names and pictures stay out from under the greeting, which has no backdrop of its own
    const gRight = saver || !greet.offsetWidth ? 0 : greet.offsetLeft + greet.offsetWidth + 8, gTop = greet.offsetTop - 6, gBottom = greet.offsetTop + greet.offsetHeight + 12;
    const nearby = data.nodes.filter(n => n.s && n.s[2] > 1.2 && lit(n)).sort((a, b) => a.s[3] - b.s[3]).slice(0, 80), fade = n => clamp((n.s[2] - 1.2) / 0.8, 0, 1);
    ctx.strokeStyle = theme().accent; ctx.lineWidth = 1;
    // a picture shows itself above its star once the camera is close, in place of its name; where two would overlap the open one wins, then the nearest
    if (opt.fileUrl) for (const n of [sel, hover, ...nearby]) if (n && n.pic && !shown.has(n) && nearby.includes(n)) {
      if (!n.img) { n.img = new win.Image(); n.img.src = opt.fileUrl(n.path, 192); }
      const iw = n.img.naturalWidth, ih = n.img.naturalHeight, sw = Math.min(iw, ih * 1.8), h = clamp(n.s[2] * 22, 24, 110), w = h * sw / (ih || 1);
      const px = n.s[0] - w / 2, py = n.s[1] - n.r * 0.5 - h - 6;
      if (!iw || (px < gRight && py + h > gTop && py < gBottom) || pics.some(b => px < b[0] + b[2] + 4 && b[0] < px + w + 4 && py < b[1] + b[3] + 4 && b[1] < py + h + 4)) continue;
      pics.push([px, py, w, h, n]); shown.add(n); ctx.globalAlpha = fade(n); ctx.lineWidth = n === hover || n === sel ? 2.5 : 1;
      ctx.drawImage(n.img, (iw - sw) / 2, 0, sw, ih, px, py, w, h); ctx.strokeRect(px - 0.5, py - 0.5, w + 1, h + 1);
    }
    for (const n of nearby) {
      if (shown.has(n)) continue;
      const x = n.s[0] + n.r * 0.45 + 5, y = n.s[1] + 4, w = ctx.measureText(n.name).width;
      if (x < gRight && y > gTop && y < gBottom) continue;
      if (placed.some(b => Math.abs(b[1] - y) < 13 && x < b[0] + b[2] + 6 && b[0] < x + w + 6) || pics.some(b => x < b[0] + b[2] + 4 && b[0] < x + w + 4 && y - 11 < b[1] + b[3] && b[1] < y + 4)) continue;
      placed.push([x, y, w]); ctx.globalAlpha = fade(n) * 0.85; ctx.fillText(n.name, x, y);
    }
    // target lock: a turning ring on the open page, a lighter one on the page under the pointer
    ctx.lineWidth = 1.4;
    for (const n of [sel, hover !== sel && hover]) if (n && n.s) {
      const r = Math.max(11, n.r * 0.85), rot = reduced ? 0 : time * (n === sel ? 0.9 : -1.6);
      ctx.globalAlpha = n === sel ? 0.95 : 0.6;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(n.s[0], n.s[1], r, rot + i * TAU / 4 + 0.3, rot + (i + 1) * TAU / 4 - 0.3); ctx.stroke(); }
      ctx.beginPath();
      for (let i = 0; i < 4; i++) { const c = Math.cos(i * TAU / 4), s = Math.sin(i * TAU / 4); ctx.moveTo(n.s[0] + c * (r + 4), n.s[1] + s * (r + 4)); ctx.lineTo(n.s[0] + c * (r + 9), n.s[1] + s * (r + 9)); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const boxes = []; // a label that would cover one already placed waits until the view turns; the focused group goes first
    for (const g of focusG ? [focusG, ...data.groups.filter(x => x !== focusG)] : data.groups) {
      if (!g.el) continue;
      const s = project([g.c[0], g.c[1] + g.spread * 0.55, g.c[2]]);
      const show = s && s[0] > -80 && s[0] < W + 80 && s[1] > 30 && s[1] < H && !(holeS && s[3] > holeS[3] && Math.hypot(s[0] - holeS[0], s[1] - holeS[1]) < shadowR * 1.6)
        && !boxes.some(b => Math.abs(b[0] - s[0]) < (b[2] + g.w) / 2 && Math.abs(b[1] - s[1]) < g.h);
      if (show) boxes.push([s[0], s[1], g.w]);
      g.el.style.display = show ? '' : 'none';
      if (show) { g.el.style.transform = 'translate(-50%,-100%) translate(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px)'; g.el.style.opacity = focusG && focusG !== g ? 0.25 : activeTag ? 0.4 : 1; }
    }

    frames++;
    if (now - hudAt > 250) { // readouts change four times a second: fast enough to look live, cheap enough to ignore
      const fps = hudAt ? Math.round(frames * 1000 / (now - hudAt)) : 0, deg = v => String(Math.round(((v * 57.2958) % 360 + 360) % 360)).padStart(3, '0');
      const sector = Math.hypot(cam.t[0], cam.t[1], cam.t[2]) < 60 ? null : data.groups.reduce((b, g) => { const d = Math.hypot(g.c[0] - cam.t[0], g.c[1] - cam.t[1], g.c[2] - cam.t[2]); return d < b[0] ? [d, g] : b; }, [Infinity, null])[1];
      hudAt = now; frames = 0;
      hudL.textContent = 'RANGE    ' + Math.round(cam.dist) + '\nHEADING  ' + deg(cam.yaw) + '° / +' + String(Math.round(cam.pitch * 57.2958)).padStart(2, '0') + '°\nSECTOR   ' + (sector ? sector.label.toUpperCase() : 'CORE');
      hudR.textContent = (saver ? 'STANDBY' : warp > 0.3 ? 'IN TRANSIT' : 'SYS ONLINE') + '  ' + new Date().toTimeString().slice(0, 8) + '\n' + data.nodes.length + ' OBJECTS · ' + data.links.length + ' LINKS\nLOCK  ' + (hot ? hot.name.toUpperCase().slice(0, 32) : '———') + '\n' + (fps || '--') + ' FPS';
    }
  }

  // --- navigation ---
  function goHome() { focusG = null; goal.t = [0, 0, 0]; goal.dist = HOME_DIST; goal.pitch = 0.42; back.hidden = true; }
  function flyGroup(g) { focusG = g; goal.t = g.c.slice(); goal.dist = clamp(g.spread * 5.2, 240, 900); back.hidden = false; }
  function flyNote(n) { goal.t = n.p.slice(); goal.dist = 170; if (focusG && focusG !== n.g) focusG = null; back.hidden = false; }
  function setTag(tag) {
    activeTag = tag; tagEdges = tag ? constellation(data.tags.get(tag) || []) : [];
    tagChip.hidden = !tag; tagChip.textContent = tag ? '✦ #' + tag + '  ×' : '';
    if (tag) { closeHome(); goHome(); }
  }
  function pick(n, e) {
    if (opt.onOpen) return opt.onOpen(n.path, !!(e && (e.metaKey || e.ctrlKey)));
    sel = n; openReader(n);
  }
  function goto(n) { closeHome(); flyNote(n); pick(n); }

  // --- reader ---
  function openReader(n) {
    const body = el('div', { class: 'vg-md' }); let code = null;
    if (n.pic && opt.fileUrl) body.append(el('img', { class: 'vg-pic', src: opt.fileUrl(n.path), alt: n.name }));
    else if (!n.md) body.append(n.text ? el('pre', null, n.text) : el('p', { class: 'vg-dim' }, 'This file has no text to show.'));
    else for (const line of n.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').split(/\r?\n/)) {
      if (/^```/.test(line)) { code = code ? null : body.appendChild(el('pre')); continue; }
      if (code) { code.append(line + '\n'); continue; }
      const h = /^(#{1,6})\s+(.*)/.exec(line);
      if (h) body.append(el('h' + Math.min(6, h[1].length + 1), null, plain(h[2]))); else if (line.trim() && !/^[\s|:-]*-[\s|:-]*$/.test(line)) body.append(el('p', null, plain(line)));
    }
    const acts = [
      opt.obsidian && !n.chat && btn('Open in Obsidian', () => { win.location.href = 'obsidian://open?vault=' + encodeURIComponent(opt.vaultName) + '&file=' + encodeURIComponent(n.path); }, { class: 'vg-pill' }),
      // only a copy the user added can be taken off the map; the host decides which pages those are and moves the copy to the Trash
      opt.onRemove && n.removable && btn('Remove from map', () => opt.onRemove(n.path), { class: 'vg-pill vg-danger' })].filter(Boolean);
    fill(reader,
      el('header', null,
        el('div', null, el('h2', null, n.name), el('p', { class: 'vg-dim' }, n.g.label + ' · ' + plural(n.deg, 'link') + ' · ' + fmtDay(n.mtime))),
        btn('×', () => closeReader(), { 'aria-label': 'Close note', class: 'vg-x' })),
      acts.length ? el('div', { class: 'vg-actions' }, acts) : null,
      n.nb.length ? el('div', { class: 'vg-chips' }, n.nb.slice(0, 12).map(id => btn(data.nodes[id].name, () => goto(data.nodes[id]), { class: 'vg-chip' }))) : null,
      body);
    reader.hidden = false; reader.scrollTop = 0;
  }
  function closeReader() { reader.hidden = true; sel = null; }

  // --- greeting ---
  function renderGreet() {
    const h = new Date().getHours(), part = h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
    const changed = prevVisit ? data.nodes.filter(n => n.mtime > prevVisit).length : 0;
    const recent = [...data.nodes].sort((a, b) => b.mtime - a.mtime).slice(0, 3);
    fill(greet, 
      el('h1', null, part + (S.owner ? ', ' + S.owner : '') + '.'),
      el('p', { class: 'vg-dim' }, prevVisit ? 'Since you were last here · ' + ago(prevVisit) : 'First visit'),
      el('p', null, !prevVisit ? plural(data.nodes.length, 'page') + ' mapped.' : changed ? plural(changed, 'page') + ' changed since then.' : 'Everything is where you left it.'),
      recent.length ? el('h3', null, 'Recently updated') : null,
      recent.map(n => btn([el('span', { class: 'vg-date' }, fmtDay(n.mtime)), n.name], () => goto(n), { class: 'vg-row' })));
    fill(brand, el('b', null, opt.vaultName || 'Vault Galaxy'), el('span', null, plural(data.nodes.length, 'page') + ' · ' + plural(data.nodes.reduce((s, n) => s + n.sections, 0), 'idea')));
  }

  // --- home dashboard and search ---
  function bars(rows, color, onpick) {
    const max = Math.max(1, ...rows.map(r => r[1]));
    return rows.map(r => btn([el('span', { class: 'vg-barlabel' }, el('span', null, r[0]), el('b', null, String(r[1]))),
      el('span', { class: 'vg-bar', style: 'width:' + Math.max(2, (r[1] / max) * 100) + '%;background:' + color })], () => onpick(r[2]), { class: 'vg-barrow' }));
  }
  function renderHome(focusSearch, pages) {
    const N = data.nodes, now = Date.now(), week = N.filter(n => n.mtime > now - 7 * DAY).length;
    const days = Array.from({ length: 30 }, (_, i) => { const end = now - (29 - i) * DAY; return [end, N.filter(n => n.mtime <= end && n.mtime > end - DAY).length]; });
    const dmax = Math.max(1, ...days.map(d => d[1]));
    const results = el('div', { class: 'vg-results', hidden: true }), grid = el('div', { class: 'vg-grid' });
    const input = el('input', { type: 'search', placeholder: 'Search every page…  or type #tag to draw a constellation', 'aria-label': 'Search notes', oninput: () => search(), onkeydown: e => { if (e.key === 'Enter' && results.firstChild) results.firstChild.click(); } });
    function search() {
      const q = input.value.trim().toLowerCase();
      results.hidden = q.length < 2 && !pages; grid.hidden = !results.hidden; if (results.hidden) return;
      let rows;
      if (q[0] === '#') rows = [...data.tags].filter(t => t[0].includes(q.slice(1))).sort((a, b) => b[1].length - a[1].length).slice(0, 30)
        .map(t => btn([el('b', null, '✦ #' + t[0]), el('span', { class: 'vg-dim' }, plural(t[1].length, 'page'))], () => setTag(t[0]), { class: 'vg-result' }));
      else rows = N.filter(n => n.lower.includes(q)).sort((a, b) => (q.length < 2 ? (a.g.label + a.name < b.g.label + b.name ? -1 : 1) : (b.name.toLowerCase().includes(q) - a.name.toLowerCase().includes(q)) || b.deg - a.deg)).slice(0, q.length < 2 ? 2000 : 40).map(n => {
        const i = q.length < 2 ? -1 : n.text.toLowerCase().indexOf(q), snip = i < 0 ? '' : n.text.slice(Math.max(0, i - 50), i + 90).replace(/\s+/g, ' ');
        return btn([el('b', null, n.name), el('span', { class: 'vg-dim' }, n.g.label), snip && el('span', { class: 'vg-snip' }, '…' + snip + '…')], () => goto(n), { class: 'vg-result' });
      });
      fill(results, ...(rows.length ? rows : [el('p', { class: 'vg-dim' }, 'Nothing matches “' + input.value.trim() + '”.')]));
    }
    const card = (n, label, sub, color) => el('div', { class: 'vg-card', style: 'border-color:' + color }, el('b', null, String(n)), el('span', null, label), el('small', null, sub));
    const panel = (title, sub, ...kids) => el('section', { class: 'vg-panel' }, el('h3', null, title), el('p', { class: 'vg-dim' }, sub), kids);
    const topTags = [...data.tags].sort((a, b) => b[1].length - a[1].length).slice(0, 18);
    grid.append(
      el('div', { class: 'vg-cards' },
        card(N.length, 'Pages', 'in ' + plural(data.groups.length, 'group'), '#e8853a'),
        card(N.reduce((s, n) => s + n.sections, 0), 'Ideas', 'sections across all pages', '#3ecf8e'),
        card(data.links.length, 'Links', 'between pages', '#4c8dff'),
        card(week, 'Updated this week', 'pages changed in 7 days', '#9b6dff')),
      el('div', { class: 'vg-cols' },
        panel('Pages updated', 'Per day, last 30 days',
          el('div', { class: 'vg-days' }, days.map(d => el('span', { title: fmtDay(d[0]) + ': ' + d[1], style: 'height:' + Math.max(d[1] ? 4 : 1, (d[1] / dmax) * 100) + '%' }))),
          el('div', { class: 'vg-axis' }, el('span', null, fmtDay(days[0][0])), el('span', null, fmtDay(days[15][0])), el('span', null, fmtDay(days[29][0])))),
        panel('Ideas by group', 'Sections per group · select one to fly there',
          bars(data.groups.map(g => [g.label, g.items.reduce((s, n) => s + n.sections, 0), g]).sort((a, b) => b[1] - a[1]).slice(0, 7), '#3ecf8e', g => { closeHome(); flyGroup(g); })),
        panel('Most connected pages', 'Links to other pages · select one to open',
          bars([...N].sort((a, b) => b.deg - a.deg).slice(0, 7).filter(n => n.deg).map(n => [n.name, n.deg, n]), '#4c8dff', goto))),
      el('div', { class: 'vg-cols vg-two' },
        panel('Recent activity', 'Latest changes', [...N].sort((a, b) => b.mtime - a.mtime).slice(0, 6).map(n => btn([el('b', null, n.name), el('span', { class: 'vg-dim' }, fmtDay(n.mtime) + ' · ' + n.g.label)], () => goto(n), { class: 'vg-result' }))),
        panel('Tag constellations', topTags.length ? 'Select a tag to draw it on the map' : 'No #tags found in these notes yet',
          el('div', { class: 'vg-chips' }, topTags.map(t => btn('#' + t[0] + ' · ' + t[1].length, () => setTag(t[0]), { class: 'vg-chip' }))))));
    fill(home, el('div', { class: 'vg-sheet' },
      el('header', null, el('h2', null, 'Home'), el('span', { class: 'vg-datechip' }, new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })), btn('×', () => closeHome(), { 'aria-label': 'Close Home', class: 'vg-x' })),
      input, results, grid));
    home.hidden = false;
    if (pages) search();
    if (focusSearch) input.focus();
  }
  function openHome(focusSearch, pages) { stopTour(); settings.hidden = true; renderHome(focusSearch, pages); }
  function closeHome() { home.hidden = true; }

  // --- settings ---
  function toggleSettings() {
    if (!settings.hidden) { settings.hidden = true; return; }
    const colour = (key, label) => el('label', null, label, el('input', { type: 'color', value: S[key] || theme()[key], oninput: e => { S[key] = e.target.value; save(); } }));
    fill(settings, 
      el('h3', null, 'Theme'),
      el('div', { class: 'vg-chips' }, Object.keys(THEMES).map(name => btn(name, () => { S.theme = name; S.diskA = S.diskB = ''; save(); makeSprite(); settings.hidden = true; toggleSettings(); }, { class: 'vg-chip' + (S.theme === name ? ' vg-on' : '') }))),
      el('h3', null, 'Disk colours'),
      el('div', { class: 'vg-colours' }, colour('diskA', 'Inner'), colour('diskB', 'Outer')),
      el('h3', null, 'Your name'),
      el('input', { type: 'text', value: S.owner, placeholder: 'Shown in the greeting', 'aria-label': 'Your name', oninput: e => { S.owner = e.target.value.trim(); save(); renderGreet(); } }),
      el('h3', null, 'Screensaver'),
      el('div', { class: 'vg-chips' }, [[0, 'Off'], [1, '1 min'], [5, '5 min'], [10, '10 min']].map(o => btn(o[1], () => { S.idleMin = o[0]; save(); settings.hidden = true; toggleSettings(); }, { class: 'vg-chip' + (S.idleMin === o[0] ? ' vg-on' : '') }))),
      opt.allowImport && btn('Open another folder or chat export', () => { settings.hidden = true; showDrop(true); }, { class: 'vg-pill vg-wide' }));
    settings.hidden = false;
  }

  // --- tour and screensaver ---
  function startTour() {
    const stops = [...data.groups.map(g => ({ g })), ...[...data.nodes].sort((a, b) => b.deg - a.deg).slice(0, 5).filter(n => n.deg).map(n => ({ n }))];
    if (!stops.length) return;
    closeHome(); closeReader(); settings.hidden = true; tour = { stops, i: -1, next: 0 }; root.classList.add('vg-touring');
  }
  function tourStep(now) {
    if (++tour.i >= tour.stops.length) return stopTour();
    const s = tour.stops[tour.i];
    if (s.g) { flyGroup(s.g); fill(caption, el('b', null, s.g.label), el('span', null, plural(s.g.items.length, 'page'))); }
    else { flyNote(s.n); fill(caption, el('b', null, s.n.name), el('span', null, s.n.g.label + ' · ' + plural(s.n.deg, 'link'))); }
    caption.hidden = false; tour.next = now + 6500;
  }
  function stopTour() { if (!tour) return; tour = null; caption.hidden = true; root.classList.remove('vg-touring'); goHome(); }
  function startSaver() { stopTour(); closeHome(); closeReader(); settings.hidden = true; setTag(null); focusG = null; back.hidden = true; saver = true; saverAt = Date.now(); root.classList.add('vg-saver'); }
  function stopSaver() { saver = false; root.classList.remove('vg-saver'); goHome(); }

  // --- import (standalone page only) ---
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; win.clearTimeout(toastTimer); toastTimer = win.setTimeout(() => { toastEl.hidden = true; }, 6000); }
  function showDrop(on) {
    if (!opt.allowImport) return;
    if (on) {
      const folder = el('input', { type: 'file', webkitdirectory: true, multiple: true, hidden: true, onchange: e => importFiles([...e.target.files].map(file => ({ path: file.webkitRelativePath || file.name, file }))) });
      const file = el('input', { type: 'file', accept: '.json', hidden: true, onchange: e => importFiles([...e.target.files].map(x => ({ path: x.name, file: x }))) });
      fill(drop, el('div', { class: 'vg-dropbox' },
        el('h2', null, 'Drop a notes folder here'),
        el('p', { class: 'vg-dim' }, 'Any folder of Markdown or plain-text notes works, including an Obsidian vault. A ChatGPT or Claude export works too: drop its conversations.json.'),
        el('p', { class: 'vg-dim' }, 'Everything stays on this computer. Nothing is uploaded.'),
        el('div', { class: 'vg-actions' }, btn('Choose a folder', () => folder.click(), { class: 'vg-pill' }), btn('Choose a chat export', () => file.click(), { class: 'vg-pill' }),
          data.nodes.length ? btn('Cancel', () => showDrop(false), { class: 'vg-pill' }) : null), folder, file));
    }
    drop.hidden = !on;
  }
  async function readDrop(dt) {
    const out = [];
    async function walk(e, base) {
      if (e.name[0] === '.' || e.name === 'node_modules') return;
      if (e.isFile) { if (/\.(md|markdown|txt|json)$/i.test(e.name)) out.push({ path: base + e.name, file: await new Promise((res, rej) => e.file(res, rej)) }); return; }
      const rd = e.createReader();
      for (;;) { const batch = await new Promise((res, rej) => rd.readEntries(res, rej)); if (!batch.length) break; for (const c of batch) await walk(c, base + e.name + '/'); }
    }
    for (const e of [...dt.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean)) await walk(e, '');
    return out;
  }
  async function importFiles(list) {
    const tops = new Set(list.map(x => x.path.split('/')[0])), strip = tops.size === 1 && list.every(x => x.path.includes('/')), name = strip ? [...tops][0] : '';
    const out = [];
    for (const x of list) {
      const path = strip ? x.path.slice(name.length + 1) : x.path;
      if (/\.json$/i.test(path)) { try { out.push(...parseChats(JSON.parse(await x.file.text()))); } catch (e) { /* not a chat export */ } }
      else if (/\.(md|markdown|txt)$/i.test(path)) out.push({ path, mtime: x.file.lastModified, text: await x.file.text() });
    }
    if (!out.length) return toast('No notes (.md or .txt) or chat exports were found in that.');
    opt.vaultName = name || (out[0].chat ? 'My chats' : 'My notes'); opt.obsidian = false;
    setData(out); showDrop(false);
  }

  // --- input ---
  const on = (target, type, fn, o) => { target.addEventListener(type, fn, o); return () => target.removeEventListener(type, fn, o); };
  const offs = [
    on(root, 'pointermove', () => { lastInput = Date.now(); if (saver && Date.now() - saverAt > 1500) stopSaver(); }),
    on(root, 'pointerdown', () => { lastInput = Date.now(); if (saver) stopSaver(); }, true),
    on(cv, 'pointerdown', e => { if (tour) stopTour(); drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); settings.hidden = true; }),
    on(cv, 'pointermove', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
        cam.yaw -= dx * 0.005; goal.pitch = cam.pitch = clamp(cam.pitch + dy * 0.004, 0.06, 1.45); return;
      }
      let best = (pics.find(b => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]) || [])[4] || null, bd = Infinity; // a picture is as good a target as its star
      if (!best) for (const n of data.nodes) if (n.s) { const d = Math.hypot(n.s[0] - x, n.s[1] - y); if (d < Math.max(12, (n.r || 0) * 0.7) && d < bd) { bd = d; best = n; } }
      const onHole = !best && holeS && Math.hypot(holeS[0] - x, holeS[1] - y) < 2.6 * RS * holeS[2];
      cv.style.cursor = best || onHole ? 'pointer' : 'grab';
      // filled once per page, not on every move, so a picture's preview is not fetched again and again
      if (best && best !== hover) fill(tip, best.pic && opt.fileUrl && el('img', { src: opt.fileUrl(best.path, 320), alt: '' }), el('b', null, best.name), el('span', null, best.g.label));
      hover = best; tip.hidden = !best;
      if (best) tip.style.transform = 'translate(' + Math.max(8, Math.min(x + 14, W - tip.offsetWidth - 8)) + 'px,' + Math.max(8, Math.min(y + 14, H - tip.offsetHeight - 8)) + 'px)';
    }),
    on(cv, 'pointerup', e => {
      const d = drag; drag = null; if (!d || d.moved > 5) return;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (hover) pick(hover, e); else if (holeS && Math.hypot(holeS[0] - x, holeS[1] - y) < 2.6 * RS * holeS[2]) openHome();
    }),
    on(cv, 'pointerleave', () => { hover = null; tip.hidden = true; }),
    on(cv, 'wheel', e => { e.preventDefault(); lastInput = Date.now(); goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 60, 2600); }, { passive: false }),
    on(home, 'pointerdown', e => { if (e.target === home) closeHome(); }),
    on(doc, 'keydown', e => {
      if (!root.isConnected || (opt.embedded && !root.contains(doc.activeElement))) return;
      lastInput = Date.now();
      if (bootEnd) return bootEnd();
      if (saver) return stopSaver();
      if (e.key === 'Escape') { if (!settings.hidden) settings.hidden = true; else if (!home.hidden) closeHome(); else if (!reader.hidden) closeReader(); else if (tour) stopTour(); else if (activeTag) setTag(null); else goHome(); }
      else if (!opt.embedded && (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); openHome(true); }
    }),
    on(root, 'dragover', e => { if (opt.allowImport) { e.preventDefault(); showDrop(true); } }),
    on(root, 'drop', async e => { if (!opt.allowImport) return; e.preventDefault(); try { await importFiles(await readDrop(e.dataTransfer)); } catch (err) { toast('That could not be read: ' + err.message); } }),
  ];

  function setData(files, quiet) {
    const first = !data.nodes.length;
    data = analyze(files || []);
    hover = sel = focusG = null; setTag(null); closeReader(); back.hidden = true; if (first) goHome();
    fill(labels);
    for (const g of data.groups) if (g.items.length >= 4 || data.groups.length <= 4) {
      const ideas = g.items.reduce((s, n) => s + n.sections, 0); // a group with no ideas, such as a folder of pictures, shows its page count
      g.el = btn([el('b', null, g.label), el('span', null, ideas ? plural(ideas, 'idea') : plural(g.items.length, 'page'))], () => flyGroup(g), { class: 'vg-label' });
      labels.append(g.el); g.w = g.el.offsetWidth; g.h = g.el.offsetHeight; g.el.style.display = 'none';
    }
    renderGreet();
    if (!home.hidden) renderHome();
    root.classList.toggle('vg-empty', !data.nodes.length);
    if (!data.nodes.length) showDrop(true);
    if (!data.nodes.length && !opt.allowImport && !quiet) toast(opt.emptyMessage || 'No notes found.');
    if (first && data.nodes.length && !reduced) bootUp();
  }

  // --- boot: what was loaded, typed out once per launch, then the camera drops in from far above ---
  function bootUp() {
    try { if (win.sessionStorage.getItem(KEY + '-boot')) return; win.sessionStorage.setItem(KEY + '-boot', '1'); } catch (e) { return; /* storage blocked: no way to tell a launch from a reload, so no intro */ }
    const row = (a, b) => '> ' + (a + ' ').padEnd(24, '.') + ' ' + b;
    const text = ['VAULT GALAXY // ' + (opt.vaultName || 'notes').toUpperCase(), '', row('mounting vault', 'ok'), row('pages indexed', data.nodes.length),
      row('ideas extracted', data.nodes.reduce((s, n) => s + n.sections, 0)), row('links resolved', data.links.length), row('clusters charted', data.groups.length),
      row('singularity', 'stable'), '', 'WELCOME BACK' + (S.owner ? ', ' + S.owner.toUpperCase() : '') + '.'].join('\n');
    const pre = el('pre'), box = el('div', { class: 'vg-boot', onclick: () => bootEnd && bootEnd() }, pre); let i = 0;
    root.append(box);
    const timer = win.setInterval(() => {
      i += 2; pre.textContent = text.slice(0, i) + '▌';
      if (i >= text.length) { win.clearInterval(timer); win.setTimeout(() => bootEnd && bootEnd(), 800); }
    }, 16);
    // a click or a key ends it early
    bootEnd = () => { bootEnd = null; win.clearInterval(timer); cam.dist = HOME_DIST * 3; cam.pitch = 1.25; box.classList.add('vg-out'); win.setTimeout(() => box.remove(), 900); };
  }
  setData([], true);
  raf = win.requestAnimationFrame(frame);

  return {
    setData, toast,
    // the Mac app calls this after files were added: fly to the first one and open it
    reveal(paths) {
      const n = data.nodes.find(n => n.path === paths[0]);
      if (n) goto(n);
      toast(n ? plural(paths.length, 'file') + ' added to the map.' : 'Added, but there is nothing new to show on the map.');
    },
    destroy() { dead = true; win.cancelAnimationFrame(raf); ro.disconnect(); offs.forEach(off => off()); root.remove(); },
  };
}

global.VaultGalaxy = { mount, analyze, parseChats, constellation, readTags, plain };
})(typeof window !== 'undefined' ? window : globalThis);
