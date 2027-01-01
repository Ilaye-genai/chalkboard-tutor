// A drawing sits inside the chat, so a vertical swipe or the mouse wheel should scroll the chat.
// In full screen (a tall frame) the drawing takes every gesture again.
const embedded = () => innerHeight <= 560;
function letThePageScroll(surface, zoomed = () => false) {
  const set = () => surface.style.touchAction = embedded() && !zoomed() ? 'pan-y' : 'none';
  set(); addEventListener('resize', set);
  let from = null;
  addEventListener('touchstart', e => from = [e.touches[0].clientX, e.touches[0].clientY], true);
  addEventListener('touchmove', e => { if (embedded() && !zoomed() && from && e.touches.length === 1 &&
    Math.abs(e.touches[0].clientY - from[1]) > Math.abs(e.touches[0].clientX - from[0])) e.stopPropagation(); }, true);
  addEventListener('wheel', e => { if (embedded() && !e.ctrlKey) e.stopPropagation(); }, true);
  return set;
}
function Panels() {
  // ---- the same fixed layout for every simulation: views top left, sliders bottom left, values top right
  const css = document.createElement('style');
  css.textContent = `:root{--bg:#06080d;--ink:#e8edf7;--accent:#4c8dff;color-scheme:dark}
    html,body{margin:0;background:var(--bg)!important;color:var(--ink)}
    .kui{position:fixed!important;z-index:7;display:flex;gap:6px;padding:7px;border-radius:10px;background:color-mix(in srgb,var(--bg) 88%,var(--ink))!important;color:var(--ink);font:13px system-ui}
    .kui *{margin:0!important;font:13px system-ui!important;color:var(--ink)!important}
    .kui button{all:unset;cursor:pointer!important;padding:2px 9px!important;border:1px solid var(--accent)!important;border-radius:6px!important}
    .kui input{width:130px!important;accent-color:var(--accent)} .kui label{display:flex!important;justify-content:space-between;align-items:center;gap:10px}
    .kui:empty{display:none!important}
    .kui button.kui-round{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0!important;border-radius:50%!important}
    #kui-toggle{bottom:4px;left:50%;transform:translateX(-50%);padding:0;background:none!important}
    #kui-toggle button{padding:4px 14px!important;border-radius:99px!important;background:color-mix(in srgb,var(--bg) 80%,var(--accent))!important;white-space:nowrap}
    .kui-shut #kui-sliders,.kui-shut #kui-values{display:none!important}
    #kui-bar{flex-wrap:wrap;max-width:calc(100% - 22px)}
    #kui-zoom{gap:4px;padding:4px;top:4px;right:8px}
    #kui-zoom button{width:30px;height:30px;padding:0!important;text-align:center;font-size:17px!important;border-color:color-mix(in srgb,var(--accent) 45%,transparent)!important}
    @media(max-width:600px){             /* phone: drawing on top, numbers and sliders underneath it */
      #kui-sliders{left:4px!important;right:4px;bottom:38px!important;gap:1px;padding:5px 8px}
      #kui-sliders input{height:18px}
      #kui-zoom{flex-direction:column;right:4px!important;top:calc(var(--bar) + 4px)!important}
      #kui-values{top:auto!important;left:4px;right:4px!important;bottom:var(--sliders)!important;max-width:none!important;flex-direction:row!important;flex-wrap:wrap;column-gap:14px;max-height:26vh;overflow:auto}
      body>svg,#stage{top:var(--bar)!important;height:calc(100% - var(--bar) - var(--dock))!important}}`;
  document.head.append(css);
  const panel = (id, place) => { const p = document.createElement('div'); p.id = id; p.className = 'kui'; p.style.cssText = place; document.body.append(p); return p; };
  const bar = panel('kui-bar', 'top:4px;left:4px'), sliders = panel('kui-sliders', 'bottom:40px;left:8px;flex-direction:column'),
    values = panel('kui-values', 'top:52px;right:8px;flex-direction:column;max-width:34%');
  const measure = () => { const s = sliders.offsetHeight, v = values.offsetHeight, root = document.documentElement.style;
    root.setProperty('--sliders', s + 42 + 'px'); root.setProperty('--dock', s + v + 48 + 'px');
    root.setProperty('--bar', bar.offsetHeight + 8 + 'px'); };
  const watch = new ResizeObserver(() => requestAnimationFrame(measure)); watch.observe(bar); watch.observe(sliders); watch.observe(values);
  const fold = panel('kui-toggle', ''), flip = document.createElement('button'); fold.append(flip);
  const shut = yes => { document.documentElement.classList.toggle('kui-shut', yes);
    flip.textContent = yes ? '\u25B2 Show controls and results' : '\u25BC Hide controls and results';
    flip.setAttribute('aria-expanded', !yes); requestAnimationFrame(measure); };
  flip.onclick = () => shut(!document.documentElement.classList.contains('kui-shut'));
  shut(innerWidth <= 600);                       // on a phone the drawing comes first
  const idOf = name => name.toLowerCase().replace(/\W+/g, '-'), defaults = [];
  function button(name, fn) {
    const b = document.createElement('button'); b.id = idOf(name); b.textContent = name;
    if (name === 'Reset') { b.title = 'Back to the starting values'; b.setAttribute('aria-label', b.title);
      b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg><span style="display:none">Reset</span>';
      b.className = 'kui-round'; }
    b.onclick = () => fn(b); bar.append(b); return b;
  }
  function slider(name, min, max, start, fn = () => {}, step = (max - min) / 100, resets = true) {
    const row = document.createElement('label'), input = document.createElement('input'), shown = document.createElement('span');
    Object.assign(input, {type: 'range', id: idOf(name), min, max, step}); input.value = start; shown.textContent = start;
    input.addEventListener('input', () => { shown.textContent = input.value; fn(+input.value); });
    row.append(name, input, shown); sliders.append(row); if (resets) defaults.push([input, start]); return input;
  }
  function value(name, text = '') {
    const row = document.createElement('label'), key = document.createElement('span'), now = document.createElement('span');
    key.textContent = name; now.textContent = text; row.append(key, now); values.append(row);
    return v => now.textContent = v;
  }

  const restore = () => { for (const [i, v] of defaults) { i.value = v; i.dispatchEvent(new Event('input')); }
    dispatchEvent(new Event('kit-reset')); };
  function zoomer(closer, further, all) {      // + and - beside the drawing
    const box = panel('kui-zoom', '');
    for (const [name, title, fn] of [['+', 'Zoom in', closer], ['\u2212', 'Zoom out', further], ['\u2922', 'Fit the whole drawing', all]]) {
      const b = document.createElement('button'); b.textContent = name; b.title = title; b.setAttribute('aria-label', title); b.onclick = fn; box.append(b); }
  }
  return {button, slider, value, restore, zoomer};
}
function Stage() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(Math.max(devicePixelRatio, 2)); window.stageScene = scene; window.stageCamera = camera;
  const el = document.getElementById('stage') || document.createElement('div');
  el.id = 'stage'; el.style.cssText = 'position:fixed;inset:0;overflow:hidden'; document.body.append(el);
  const canvas = renderer.domElement; el.append(canvas); letThePageScroll(canvas);
  camera.position.set(6, 4, 9);
  const controls = new THREE.OrbitControls(camera, canvas);
  const sun = new THREE.DirectionalLight(0xffffff, 0.8); sun.position.set(5, 10, 7);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.6));
  let run = true, speed = 1, tick = () => {}, last = null, t = 0, fitted = false, told = false;
  const helpers = [], samplers = [], movers = [];
  let wanted = 0;
  function keepUp(dt) {                  // stay close to the moving things; the user's turn and zoom are kept
    const all = new THREE.Box3(), one = new THREE.Box3();
    movers.forEach(m => all.union(one.setFromObject(m)));
    const mid = all.getCenter(new THREE.Vector3()), far = Math.max(7, all.getSize(new THREE.Vector3()).length() * 1.5) / Math.min(1, camera.aspect);
    const off = camera.position.clone().sub(controls.target), ease = wanted ? Math.min(1, dt * 4) : 1, next = wanted + (far - wanted) * ease;
    wanted ? off.multiplyScalar(next / wanted) : off.setLength(next); wanted = next;
    controls.target.lerp(mid, ease); camera.position.copy(controls.target).add(off);
    camera.near = .1; camera.far = 1000; camera.updateProjectionMatrix();
  }
  const safely = (fn, ...args) => { try { fn(...args); } catch (e) { if (!told) { told = true; setTimeout(() => { throw e; }); } } };

  const {button, slider, value, restore, zoomer} = Panels();
  const dolly = f => camera.position.sub(controls.target).multiplyScalar(f).add(controls.target);
  zoomer(() => dolly(0.8), () => dolly(1.25), () => fit());

  // ---- fill the frame: measure everything that moves, then place the camera
  function fit() {
    const all = new THREE.Box3(), one = new THREE.Box3();
    for (const s of [0, 1, 2, 3, 4, 6, 8]) { safely(tick, s, 0); samplers.forEach(f => safely(f, s / 8)); scene.updateMatrixWorld(true);
      scene.traverseVisible(o => { if (o.userData.backdrop) return; if (o.isMesh || o.isLine || o.isPoints) all.union(one.setFromObject(o)); }); }
    safely(tick, t, 0); samplers.forEach(f => safely(f, null));
    if (all.isEmpty()) return;
    const mid = all.getCenter(new THREE.Vector3()), dir = camera.position.clone().sub(controls.target).normalize();
    let far = all.getSize(new THREE.Vector3()).length() * 2 || 10;
    const put = () => { camera.position.copy(mid).addScaledVector(dir, far); camera.lookAt(mid); camera.updateMatrixWorld(); };
    for (let i = 0; i < 6; i++) {
      put(); let most = 0;
      for (const x of [all.min.x, all.max.x]) for (const y of [all.min.y, all.max.y]) for (const z of [all.min.z, all.max.z]) {
        const p = new THREE.Vector3(x, y, z).project(camera); const floor = scene.children.some(o => o.userData.backdrop);   // a floor scene can fill more of the frame
        most = Math.max(most, Math.abs(p.x) / (floor ? .86 : .58), Math.abs(p.y) / (floor ? .7 : .72)); }
      far *= most;
    }
    wanted = 0; put(); controls.target.copy(mid); camera.near = far / 100; camera.far = far * 20; camera.updateProjectionMatrix();
  }
  button('Pause', b => { run = !run; b.textContent = run ? 'Pause' : 'Play'; if (run) dispatchEvent(new Event('kit-play')); });
  const view = (x, y, z) => () => { camera.position.set(x, y, z).add(controls.target); fit(); };
  button('Front', view(0, 0, 1)); button('Side', view(1, 0, 0)); button('Top', view(0, 1, 0.001)); button('3D', view(6, 4, 9));
  button('Reset', () => { t = 0; restore(); fit(); });
  slider('Speed', 0.1, 2, 1, v => speed = v, 0.1);

  function label(text, x, y, z) {       // label("Piston", mesh) or label("text", x, y, z)
    const object = x?.isObject3D ? x : null, box = new THREE.Box3();
    const l = {pos: new THREE.Vector3(object ? 0 : x, y || 0, z || 0), value: String(text), on: false,
      set: s => l.value = String(s), text: () => l.value,
      at: () => {
        if (object) { if (!object.visible) return null; box.setFromObject(object).getCenter(l.pos); }
        const p = l.pos.clone().project(camera), r = canvas.getBoundingClientRect();
        return p.z > 1 ? null : [r.x + (p.x + 1) * r.width / 2, r.y + (1 - p.y) * r.height / 2];
      }};
    (window.tags ||= []).push(l); return l;
  }
  function angle(text, corner, a, b, radius = 1) {   // labelled arc between two arms
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color: 0x7dd3fc}));
    const l = label(text, 0, 0, 0); l.near = true; const c = new THREE.Vector3(...corner); scene.add(line);
    function set(a, b, words) {
      const u = new THREE.Vector3(...a).sub(c).normalize(), v = new THREE.Vector3(...b).sub(c).normalize();
      const axis = new THREE.Vector3().crossVectors(u, v).normalize(), total = u.angleTo(v);
      const points = Array.from({length: 33}, (_, i) => u.clone().applyAxisAngle(axis, total * i / 32).multiplyScalar(radius).add(c));
      line.geometry.setFromPoints(points); l.pos.copy(points[16]); if (words) l.set(words);
    }
    set(a, b); return {line, set};
  }
  function frame(now) {
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05) * speed; last = now;
    const w = el.clientWidth, h = el.clientHeight, size = renderer.getSize(new THREE.Vector2());
    if (w && h && (size.x !== w || size.y !== h)) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); fitted = false; }
    if (!fitted && w && h) { fitted = true;
      scene.traverse(o => { if (o.type === 'GridHelper' || /^(ground|floor|grid)/i.test(o.name)) o.visible = false; }); fit(); }
    if (run) { t += dt; safely(tick, t, dt); helpers.forEach(h => safely(h, dt)); }
    if (movers.length) keepUp(dt || .016);
    controls.update(); renderer.render(scene, camera); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {scene, camera, controls, label, angle, slider, value, button, animate: fn => tick = fn, every: fn => helpers.push(fn), sample: fn => samplers.push(fn), follow: m => movers.push(m)};
}

function Flat() {   // 2D drawing in world units with y pointing UP; same controls and labels as 3D
  const {button, slider, value, restore, zoomer} = Panels(), NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };
  const svg = make('svg', {}, document.body); svg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
  const zoom = {k: 1, x: 0, y: 0};         // the viewer's own zoom and pan, on top of the fitted view
  let base = null;                         // the fitted view box
  const touching = letThePageScroll(svg, () => zoom.k > 1.01);
  const world = make('g', {transform: 'scale(1,-1)'}, svg), redraws = [], words = [];
  let run = true, speed = 1, t = 0, last = null, fitted = false, tick = () => {};
  let drawn = 1, stale = false;            // drawn: 0..1 while the picture draws itself, before it moves
  const INTRO = 2;                         // seconds
  const small = () => innerWidth <= 600;   // phone: smaller lettering and margins
  const unit = () => { const v = svg.viewBox.baseVal; return v && v.width && svg.clientWidth ? Math.max(v.width / svg.clientWidth, v.height / svg.clientHeight) : 0.05; };
  const d = points => points.length ? 'M' + points.map(p => p.join(' ')).join(' L') : '';
  const part = points => {                 // the first `drawn` fraction of a polyline, by length
    if (drawn >= 1) return points;
    const sizes = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = drawn * sizes.reduce((a, b) => a + b, 0); const out = points.slice(0, 1);
    for (let i = 0; i < sizes.length && left > 0; i++) {
      const a = points[i], b = points[i + 1], f = sizes[i] ? Math.min(1, left / sizes[i]) : 1;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); left -= sizes[i];
    }
    return out;
  };
  const redraw = () => redraws.forEach(draw => draw());
  const path = (color, width, name) => { const e = make('path', {fill: 'none', stroke: color, 'stroke-width': width,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke'}, world);
    if (name) e.setAttribute('data-part', name); return e; };
  function line(points, color = 'var(--ink)', width = 2, name) {
    const el = path(color, width, name); let now = points;
    const draw = () => el.setAttribute('d', d(part(now)));
    draw(); redraws.push(draw); return {el, set: p => { now = p; draw(); }};
  }
  function dash(points, color = 'var(--ink)', name) {          // guide line: heights, ranges, normals
    const made = line(points, color, 1.5, name);
    made.el.setAttribute('stroke-dasharray', '6 6'); made.el.setAttribute('opacity', 0.7); return made;
  }
  function dot(x, y, color = 'var(--accent)', radius = 7, name) {        // radius in screen pixels
    const el = path(color, radius * 2, name); let now = [x, y];
    const draw = () => { el.setAttribute('d', `M${now[0]} ${now[1]} h0`); el.style.display = drawn < 1 ? 'none' : ''; };
    draw(); redraws.push(draw); return {el, set: (x, y) => { now = [x, y]; draw(); }};
  }
  function draggable(el, move) {           // press on a name and pull it somewhere clearer
    let from = null;
    el.style.cursor = 'grab'; el.style.pointerEvents = 'all';
    el.addEventListener('touchstart', e => e.preventDefault(), {passive: false});
    el.addEventListener('pointerdown', e => { e.stopPropagation(); from = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => { if (!from) return; e.stopPropagation();
      move(e.clientX - from[0], e.clientY - from[1]); from = [e.clientX, e.clientY]; });
    for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => from = null);
  }
  function arrow(x1, y1, x2, y2, color = 'var(--accent)', name) {
    const el = path(color, 2.5, name); let now = [x1, y1, x2, y2];
    const draw = () => { const [a, b, c, e] = now, q = Math.atan2(e - b, c - a), n = Math.min(11 * unit(), Math.hypot(c - a, e - b) * 0.4);
      const wing = s => [c - n * Math.cos(q + s), e - n * Math.sin(q + s)];
      el.setAttribute('d', d(part([[a, b], [c, e], wing(.45), [c, e], wing(-.45)]))); };
    draw(); redraws.push(draw); return {el, set: (...v) => { now = v; draw(); }};
  }
  function text(words_, x, y, anchor = 'middle', dx = 0, dy = 0) {   // upright text, fixed size on screen
    const el = make('text', {fill: 'var(--ink)', 'text-anchor': anchor, 'font-family': 'system-ui'}, world);
    el.textContent = words_;
    const draw = () => { const u = unit(); el.setAttribute('font-size', (small() ? 11 : 13) * u);
      el.setAttribute('transform', `translate(${x + dx * u} ${y - dy * u}) scale(1,-1)`); };
    draw(); words.push(draw); return el;
  }
  // a measurement: end ticks, a double-headed line and its name. offset is in screen pixels;
  // positive puts it to the left of the direction of travel from (x1,y1) to (x2,y2)
  function dimension(name, x1, y1, x2, y2, offset = -40, part_ = name.split('=')[0].trim()) {
    const group = make('g', {'data-part': part_}, world); let now = [x1, y1, x2, y2], words_ = name, moved = [0, 0];   // how far its name was dragged
    const lines = [0, 1, 2].map(i => { const e = path('var(--accent)', i ? 1.5 : 2.5); group.append(e); return e; });
    const el = make('text', {fill: 'var(--accent)', stroke: 'var(--bg)', 'stroke-width': 5, 'paint-order': 'stroke',
      'vector-effect': 'non-scaling-stroke', 'font-family': 'system-ui', 'font-weight': 600}, group);
    const draw = () => {
      const [a, b, c, e] = now, long = Math.hypot(c - a, e - b), u = unit();
      group.style.display = long ? '' : 'none'; if (!long) return;
      const ux = (c - a) / long, uy = (e - b) / long, nx = -uy, ny = ux, off = offset * u, side = Math.sign(offset) || 1;
      const p = [a + nx * off, b + ny * off], q = [c + nx * off, e + ny * off], n = Math.min(10 * u, long * 0.3);
      const head = (at, dir) => [-1, 1].map(s => [at[0] + dir * n * ux + s * n * 0.5 * nx, at[1] + dir * n * uy + s * n * 0.5 * ny]);
      const [h1, h2] = head(p, 1), [h3, h4] = head(q, -1);
      lines[0].setAttribute('d', d(part([h1, p, h2, p, q, h3, q, h4])));
      [[a, b], [c, e]].forEach(([x, y], i) => lines[i + 1].setAttribute('d',
        d(part([[x + nx * 4 * u * side, y + ny * 4 * u * side], [x + nx * (off + 8 * u * side), y + ny * (off + 8 * u * side)]]))));
      const level = Math.abs(uy) < 0.7, gap = (level ? 16 : 10) * u * side;     // text goes on the outer side
      el.textContent = words_; el.style.display = drawn < 1 ? 'none' : '';
      el.setAttribute('text-anchor', level ? 'middle' : nx * side > 0 ? 'start' : 'end');
      el.setAttribute('font-size', (small() ? 12 : 15) * u);
      el.setAttribute('transform', `translate(${(p[0] + q[0]) / 2 + nx * gap + moved[0] * u} ${(p[1] + q[1]) / 2 + ny * gap - 5 * u - moved[1] * u}) scale(1,-1)`);
    };
    draw(); words.push(draw); redraws.push(draw);
    draggable(el, (dx, dy) => { moved = [moved[0] + dx, moved[1] + dy]; draw(); });
    addEventListener('kit-reset', () => { moved = [0, 0]; draw(); });
    return {el: group, set: (a, b, c, e, text_) => { now = [a, b, c, e]; if (text_) words_ = text_; draw(); }};
  }
  const nice = span => { const raw = span / 6, ten = 10 ** Math.floor(Math.log10(raw));
    return ten * [1, 2, 5, 10].find(k => k * ten >= raw); };
  function axes({x = [0, 10], y = [0, 10], xName = 'x (m)', yName = 'y (m)'} = {}) {   // coordinate axes with numbers
    const step = nice(Math.max(x[1] - x[0], y[1] - y[0]));   // same step on both, since the scale is the same
    const show = v => String(+v.toFixed(6));
    arrow(x[0], 0, x[1], 0, 'var(--ink)'); arrow(0, y[0], 0, y[1], 'var(--ink)');
    for (let i = Math.ceil(x[0] / step); i * step <= x[1] - step * 0.3; i++) {
      const v = i * step; if (!i) continue;
      const mark = line([[v, 0], [v, 0]], 'var(--ink)', 1.5); redraws.push(() => mark.set([[v, 0], [v, -5 * unit()]]));
      text(show(v), v, 0, 'middle', 0, 20);
    }
    for (let i = Math.ceil(y[0] / step); i * step <= y[1] - step * 0.3; i++) {
      const v = i * step; if (!i) continue;
      const mark = line([[0, v], [0, v]], 'var(--ink)', 1.5); redraws.push(() => mark.set([[0, v], [-5 * unit(), v]]));
      text(show(v), 0, v, 'end', -9, 4);
    }
    text('0', 0, 0, 'end', -7, 18);
    text(xName, x[1], 0, 'start', 8, 4); text(yName, 0, y[1], 'middle', 0, -10);
  }
  function label(text_, x, y) {          // label("Ball", handle) or label("text", x, y)
    const item = x?.el, l = {value: String(text_), on: false, set: s => l.value = String(s), text: () => l.value,
      at: () => { if (drawn < 1) return null;
        const m = (item || world).getScreenCTM?.(); if (!m || item?.style.display === 'none') return null;
        const p = item ? item.getPointAtLength(item.getTotalLength() / 2) : {x, y};
        return [m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f]; }};
    (window.tags ||= []).push(l); return l;
  }
  function angle(text_, cx, cy, from, to, r) {        // degrees, anticlockwise from the +x axis
    const arc = line([[cx, cy]], 'var(--accent)', 2), l = label(text_, cx, cy); l.near = true;
    const spot = deg => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
    function set(from, to, words_) {
      arc.set(Array.from({length: 25}, (_, i) => spot(from + (to - from) * i / 24)));
      const [x, y] = spot((from + to) / 2); if (words_) l.set(words_);
      l.at = () => { const m = drawn < 1 ? null : world.getScreenCTM?.();
        return m ? [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] : null; };
    }
    set(from, to); return {el: arc.el, set};
  }
  function view() {                        // the fitted view box, seen through the viewer's zoom and pan
    if (!base) return;
    const w = base.w / zoom.k, h = base.h / zoom.k;
    svg.setAttribute('viewBox', `${base.x + base.w / 2 + zoom.x - w / 2} ${base.y + base.h / 2 + zoom.y - h / 2} ${w} ${h}`);
  }
  const resize = () => { redraw(); words.forEach(draw => draw()); };
  function zoomAt(f, cx, cy) {             // zoom about a point of the screen (default: the middle)
    const m = svg.getScreenCTM(); if (!base || !m) return;
    const r = svg.getBoundingClientRect(), p = new DOMPoint(cx ?? r.x + r.width / 2, cy ?? r.y + r.height / 2).matrixTransform(m.inverse());
    const next = Math.max(0.5, Math.min(8, zoom.k * f)), keep = zoom.k / next;
    const mx = base.x + base.w / 2, my = base.y + base.h / 2;
    zoom.x = p.x + (mx + zoom.x - p.x) * keep - mx; zoom.y = p.y + (my + zoom.y - p.y) * keep - my;
    zoom.k = next; view(); resize(); touching();
  }
  function pan(dx, dy) { const u = unit(); zoom.x -= dx * u; zoom.y -= dy * u; view(); resize(); }
  const unzoom = () => { Object.assign(zoom, {k: 1, x: 0, y: 0}); view(); resize(); touching(); };
  function fit() {                        // fill the frame, including everywhere things move
    const was = drawn; drawn = 1;
    for (let pass = 0; pass < 3; pass++) {   // text size depends on the zoom, so settle it
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const s of [0, 1, 2, 3, 4, 6, 8]) { tick(s, 0); redraw(); words.forEach(draw => draw()); const b = world.getBBox();
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); }
      const wide = x1 - x0 || 1, tall = y1 - y0 || 1;
      const side = small() ? .04 : .12, over = small() ? .1 : .2;
      base = {x: x0 - wide * side, y: -y1 - tall * over, w: wide * (1 + 2 * side), h: tall * (1 + 2 * over)};
      view();
    }
    drawn = was; tick(t, 0); redraw(); words.forEach(draw => draw());
  }
  // ---- wheel, one-finger drag and two-finger pinch
  svg.onwheel = e => { if (embedded() && !e.ctrlKey) return; e.preventDefault(); zoomAt(e.deltaY > 0 ? 0.9 : 1.1, e.clientX, e.clientY); };
  const fingers = new Map();
  svg.addEventListener('pointerdown', e => fingers.set(e.pointerId, [e.clientX, e.clientY]));
  svg.addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId); if (!was || !e.buttons) return;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (other) {
      const before = Math.hypot(was[0] - other[0], was[1] - other[1]), after = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
      pan((e.clientX - was[0]) / 2, (e.clientY - was[1]) / 2);
      if (before > 10) zoomAt(after / before, (e.clientX + other[0]) / 2, (e.clientY + other[1]) / 2);
    } else if (e.pointerType === 'mouse' || !embedded() || zoom.k > 1.01) pan(e.clientX - was[0], e.clientY - was[1]);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) svg.addEventListener(type, e => fingers.delete(e.pointerId));
  for (const type of ['touchstart', 'touchmove']) svg.addEventListener(type, e => { if (e.touches.length > 1) e.preventDefault(); }, {passive: false});
  zoomer(() => zoomAt(1.35), () => zoomAt(1 / 1.35), unzoom);
  new ResizeObserver(() => requestAnimationFrame(() => stale = true)).observe(svg);      // screen turned, or the sliders took more room
  button('Pause', b => { run = !run; b.textContent = run ? 'Pause' : 'Play'; });
  button('Reset', () => { t = 0; restore(); unzoom(); fit(); drawn = 0; redraw(); });
  slider('Speed', 0.1, 2, 1, v => speed = v, 0.1);
  function frame(now) {
    const real = last === null ? 0 : Math.min((now - last) / 1000, 0.05), dt = real * speed; last = now;
    if ((!fitted || stale) && svg.clientWidth) { const first = !fitted; fitted = true; stale = false; fit();
      if (first) { drawn = 0; redraw(); } }
    if (fitted && run) {
      if (drawn < 1) { drawn = Math.min(1, drawn + real / INTRO); redraw(); }
      else { t += dt; tick(t, dt); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return {svg, world, line, dash, dot, arrow, dimension, axes, text, angle, label, slider, value, button, fit, animate: fn => tick = fn};
}
// ---- motion engine: exact physics, ready-made objects and a timeline, for a Stage()
function Motion(S, {length = 10, from = 0} = {}) {   // the metres of travel that are on show
  const k = 12 / length, X = m => (m - from - length / 2) * k, G = 9.81;
  const paint = c => new THREE.MeshStandardMaterial({color: c, roughness: .6});
  const mesh = (shape, color, parent = S.scene) => { const m = new THREE.Mesh(shape, paint(color)); parent.add(m); return m; };
  const box = (w, h, d, color, x, y, z, parent) => { const m = mesh(new THREE.BoxGeometry(w, h, d), color, parent); m.position.set(x, y, z); return m; };

  // ---------- the world. (Meshes must not be named ground, floor or grid: the stage hides those.)
  function ground({every = length / 2} = {}) {     // a floor reaching far past the action, with a metre grid
    const far = 60, back = o => { o.userData.backdrop = true; S.scene.add(o); return o; };  // the camera ignores it
    const cell = [.1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500].find(c => c * k >= .8) || 1000, step = cell * k;
    // one square of the grid, painted once and repeated across the floor
    const tile = document.createElement('canvas'), g = tile.getContext('2d'); tile.width = tile.height = 128;
    g.fillStyle = '#0a142b'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#3a62ab'; g.lineWidth = 5; g.strokeRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(tile); map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2 * far / step, 2 * far / step); map.anisotropy = 8;
    map.offset.set((-far - X(from)) / step, 0); map.offset.x -= Math.floor(map.offset.x);   // lines fall on whole metres
    map.offset.y = (-far / step) - Math.floor(-far / step);
    const floor = back(new THREE.Mesh(new THREE.PlaneGeometry(2 * far, 2 * far), new THREE.MeshBasicMaterial({map})));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.03;
    for (let m = from; m <= from + length + 1e-9; m += every) {
      box(.05, .02, 4, 0x4c8dff, X(m), 0, 0); S.label(+m.toFixed(2) + ' m', X(m), .05, 2.3);
    }
    S.label('1 square = ' + cell + ' m', X(from + length / 2), .05, 3.6);
  }
  function marker(name, m) {
    const post = box(.08, 1.4, .08, 0x9cc2ff, X(m), .7, -1.2); S.label(name, X(m), 1.7, -1.2);
    return {set: n => post.position.x = X(n)};
  }
  function trail(color = 0x7dd3fc) {      // give it a function of time, it draws the path so far
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color})); S.scene.add(line);
    return {draw: (at, t) => { line.geometry.dispose(); line.geometry = new THREE.BufferGeometry().setFromPoints(
      Array.from({length: 61}, (_, i) => { const [x, z = 0] = [].concat(at(t * i / 60)); return new THREE.Vector3(X(x), .03, z * k); })); }};
  }

  // a measurement: a line with end ticks and words. x and z are metres, y is height in scene units
  function dimension(text, a, b) {
    const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color: 0xe8edf7}));
    const tag = S.label(text, 0, 0, 0); S.scene.add(line);
    function set(a, b, words) {
      const p = new THREE.Vector3(X(a[0]), a[1], a[2] * k), q = new THREE.Vector3(X(b[0]), b[1], b[2] * k);
      const way = q.clone().sub(p), tick = Math.abs(way.y) > Math.abs(way.x) ? new THREE.Vector3(.15, 0, 0) : new THREE.Vector3(0, .15, 0);
      line.geometry.dispose(); line.geometry = new THREE.BufferGeometry().setFromPoints(
        [p, q, p.clone().sub(tick), p.clone().add(tick), q.clone().sub(tick), q.clone().add(tick)]);
      tag.pos.copy(p).add(q).multiplyScalar(.5); if (words) tag.set(words);
    }
    set(a, b); return {set};
  }

  // ---------- objects. set(x, z) takes metres
  function ball({radius = .5, color = 0x8ab6ff} = {}) {
    const m = mesh(new THREE.SphereGeometry(1, 32, 20), color);
    S.follow(m); const o = {mesh: m, set: (x, z = 0) => { m.position.set(X(x), m.scale.y, z * k); },
      size: r => { m.scale.setScalar(Math.max(r * k, .15)); }};
    o.size(radius); o.set(from); return o;
  }
  function block({color = 0x1f468c, size = 1} = {}) {
    const m = box(size * 1.4, size, size, color, 0, size / 2, 0);
    S.follow(m); return {mesh: m, set: (x, z = 0) => m.position.set(X(x), size / 2, z * k)};
  }
  function bicycle({color = 0x4c8dff} = {}) {   // enlarged so it can be seen; wheel size follows radius
    const g = new THREE.Group(), frame = new THREE.Group(); S.scene.add(g); g.add(frame);
    const wheel = () => { const w = new THREE.Group(); g.add(w);
      mesh(new THREE.TorusGeometry(1, .09, 10, 40), 0xe8edf7, w);
      for (let i = 0; i < 4; i++) box(2, .04, .04, 0x8fa3c8, 0, 0, 0, w).rotation.z = i * Math.PI / 4;
      return w; };
    const wheels = [wheel(), wheel()];
    const bar = (a, b) => { const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], 0);
      const m = mesh(new THREE.CylinderGeometry(.06, .06, v.length(), 8), color, frame);
      m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); };
    // frame joints: rear hub, pedals, seat, handlebar post, front hub
    const R = [-1.2, 0], P = [-.1, 0], Q = [-.45, .95], H = [.75, .95], F = [1.2, 0];
    [[R, P], [R, Q], [P, Q], [P, H], [Q, H], [H, F]].forEach(([a, b]) => bar(a, b));
    bar(H, [.65, 1.35]); bar(Q, [-.52, 1.15]); box(.4, .09, .2, 0x222a3a, -.52, 1.18, 0, frame);
    let r = 1;
    S.follow(g);
    return {mesh: g,
      radiusLine() { const x = from + length / 2 + (g.position.x + Math.max(1.2, r * 1.15)) / k; return [[x, 0, 1], [x, r, 1]]; },   // front wheel, for dimension()
      size(radius) { r = radius * 2.5; wheels.forEach((w, i) => { w.scale.setScalar(r); w.position.set((i ? 1 : -1) * Math.max(1.2, r * 1.15), r, 0); });
        frame.position.y = r; frame.scale.x = Math.max(1, r * 1.15 / 1.2); },
      set(x, turned = 0, z = 0) { g.position.set(X(x), 0, z * k); wheels.forEach(w => w.rotation.z = -turned); }};
  }

  // ---------- physics
  // straight line from x0 with speed u and acceleration a; braking stops at rest, never reverses
  const line = ({x0 = 0, u = 0, a = 0}) => t => {
    const s = a * u < 0 ? Math.min(t, -u / a) : t;
    return {x: x0 + u * s + a * s * s / 2, v: u + a * s};
  };
  const slope = (deg, mu = 0) => { const q = deg * Math.PI / 180; return G * Math.max(0, Math.sin(q) - mu * Math.cos(q)); };
  // a freely moving body on the flat, slowed by friction mu
  const glide = (p, v, mu) => t => {
    const speed = Math.hypot(...v), slow = mu * G, s = slow ? Math.min(t, speed / slow) : t;
    const d = speed * s - slow * s * s / 2, now = speed - slow * s;
    return {p: speed ? [p[0] + v[0] / speed * d, p[1] + v[1] / speed * d] : [...p],
      v: speed ? [v[0] / speed * now, v[1] / speed * now] : [0, 0]};
  };
  // two balls (metres, kg, m/s as [x, z]); e = 1 elastic, e = 0 perfectly inelastic along the hit line
  function collide({m1, m2, r1, r2, p1, v1, p2, v2 = [0, 0], e = 1, mu = 0, limit = 20}) {
    const a = glide(p1, v1, mu), b = glide(p2, v2, mu);
    const gap = t => { const A = a(t).p, B = b(t).p; return Math.hypot(B[0] - A[0], B[1] - A[1]) - r1 - r2; };
    let hit = null;
    for (let t = 0; t < limit; t += .002) if (gap(t + .002) <= 0) {
      let lo = t, hi = t + .002;
      for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; gap(mid) > 0 ? lo = mid : hi = mid; }
      hit = hi; break;
    }
    if (hit === null) return {time: null, at: t => ({a: a(t), b: b(t)}), after: null};
    const A = a(hit), B = b(hit), d = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]);
    const n = [(B.p[0] - A.p[0]) / d, (B.p[1] - A.p[1]) / d];
    const closing = (A.v[0] - B.v[0]) * n[0] + (A.v[1] - B.v[1]) * n[1], J = (1 + e) * closing / (1 / m1 + 1 / m2);
    const u1 = [A.v[0] - J / m1 * n[0], A.v[1] - J / m1 * n[1]], u2 = [B.v[0] + J / m2 * n[0], B.v[1] + J / m2 * n[1]];
    const c = glide(A.p, u1, mu), f = glide(B.p, u2, mu);
    return {time: hit, after: {v1: u1, v2: u2}, at: t => t < hit ? {a: a(t), b: b(t)} : {a: c(t - hit), b: f(t - hit)}};
  }

  // ---------- the timeline: plays, can be dragged, and stops at key moments
  function timeline({duration, events = () => [], draw}) {
    let clock = 0, playing = true, rest = 0;
    const out = S.value('Time'), note = S.value('Moment');
    const show = () => { draw(clock); out(clock.toFixed(2) + ' s');
      bar.value = clock / duration(); bar.nextSibling.textContent = bar.value;
      const past = events().filter(e => e.t <= clock + 1e-6).pop(); note(past ? past.name : ''); };
    const bar = S.slider('Timeline', 0, 1, 0, f => { playing = false; go.textContent = 'Continue'; clock = f * duration(); show(); }, .001, false);
    const go = S.button('Stop here', () => { playing = !playing; if (clock >= duration()) clock = 0;
      go.textContent = playing ? 'Stop here' : 'Continue'; });
    addEventListener('kit-reset', () => { clock = 0; playing = true; go.textContent = 'Stop here'; show(); });
    addEventListener('kit-play', () => { if (!playing) { if (clock >= duration()) clock = 0; playing = true; go.textContent = 'Stop here'; } });
    function play(dt) {                             // called by the stage on every frame
      if (!playing) return;
      if (clock >= duration()) { rest += dt; if (rest > 1.5) { clock = 0; rest = 0; } return show(); }
      const next = Math.min(clock + dt, duration()), stop = events().find(e => e.pause && e.t > clock && e.t <= next);
      clock = stop ? stop.t : next;
      if (stop) { playing = false; go.textContent = 'Continue'; }
      show();
    }
    S.every(play); S.sample(f => draw(f === null ? clock : f * duration())); setTimeout(show);
    return {
      restart() { clock = 0; playing = true; rest = 0; go.textContent = 'Stop here'; show(); },
      update() {}      // kept so that older drawings still work
    };
  }
  return {ground, dimension, marker, trail, ball, block, bicycle, line, slope, collide, timeline, X, k};
}