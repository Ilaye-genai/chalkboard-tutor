// Runs inside every simulation: lets the tutor see it and operate it
(() => {
  const tidy = s => (s || '').replace(/\s+/g, ' ').trim();
  const controls = () => [...document.querySelectorAll('input,select,button')].map((el, i) => { el.id ||= 'c' + i; return el; });
  function state() {
    const text = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode;
      if (!/script|style|button/i.test(n.parentNode.nodeName) && tidy(n.textContent)) text.push(tidy(n.textContent)); }
    const parts = new Set([...document.querySelectorAll('[data-part],[data-label]')].map(e => e.getAttribute(e.hasAttribute('data-part') ? 'data-part' : 'data-label')));
    window.stageScene?.traverse(o => o.name && parts.add(o.name));
    return {controls: controls().map(e => ({id: e.id, value: e.type === 'checkbox' ? e.checked : e.value,
      label: tidy(e.labels?.[0]?.textContent || e.textContent || e.title)})),
      parts: [...parts].slice(0, 30), text: text.join(' | ').slice(0, 900)};
  }
  function glow(name) {
    document.querySelectorAll('[data-part],[data-label]').forEach(e => { if (!e.getAttribute(e.hasAttribute('data-part') ? 'data-part' : 'data-label').toLowerCase().includes(name)) return;
      e.style.filter = 'drop-shadow(0 0 8px var(--accent))'; setTimeout(() => e.style.filter = '', 4000); });
    window.stageScene?.traverse(o => { const m = o.material; if (!m?.emissive || !o.name.toLowerCase().includes(name)) return;
      m.emissive.setHex(0x997700); setTimeout(() => m.emissive.setHex(0), 4000); });
  }
  function act(line) {
    const [verb, ...rest] = line.split(' ');
    if (verb === 'highlight') return glow(rest.join(' ').toLowerCase());
    const all = controls();
    const el = all.find(e => e.id === rest[0]) || all.find(e => tidy(e.textContent).toLowerCase() === rest.join(' ').toLowerCase());
    if (!el) return;
    if (verb === 'click') el.click();
    if (verb === 'set') { el.value = rest.slice(1).join(' ');
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, {bubbles: true})); }
  }
  // ---- neat writing: m/s^2 shows a small raised 2, v_0 a small lowered 0, wherever it is on the drawing
  const small = (from, to) => Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));
  const raised = small('0123456789+-−n', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻ⁿ'), lowered = small('0123456789aeoxhklmnpstij', '₀₁₂₃₄₅₆₇₈₉ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼ');
  const swap = (s, map) => [...s].every(c => map[c]) ? [...s].map(c => map[c]).join('') : null;
  const neat = s => s
    .replace(/\^\{([-+−]?\d+|n)\}|\^\(([-+−]?\d+)\)|\^([-+−]?\d+|n(?![A-Za-z]))/g, (all, a, b, c) => swap(a || b || c, raised) ?? all)
    .replace(/(?<=(?:^|[^A-Za-z])[A-Za-zΑ-ω])_(?:\{(\w{1,4})\}|([A-Za-z0-9])(?![A-Za-z0-9_]))/g, (all, a, b) => swap(a || b, lowered) ?? (a || b));
  function polish(node) {
    if (node.nodeType === 3) { if (/SCRIPT|STYLE/i.test(node.parentNode?.nodeName)) return;
      const better = neat(node.nodeValue); if (better !== node.nodeValue) node.nodeValue = better; }
    else if (!/SCRIPT|STYLE/i.test(node.nodeName)) node.childNodes.forEach(polish);
  }
  new MutationObserver(changes => changes.forEach(c => c.type === 'characterData' ? polish(c.target) : c.addedNodes.forEach(polish)))
    .observe(document.documentElement, {childList: true, subtree: true, characterData: true});
  polish(document.documentElement);

  // ---- labels: names sit at the sides, joined to their part by a long pointer line ----
  const tags = window.tags ||= [], zoom = () => +document.documentElement.style.zoom || 1;
  let layer, lines, showing = true;
  function setUp() {
    layer = document.createElement('div'); layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5';
    lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lines.id = 'leaders';
    lines.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'; layer.append(lines);
    const toggle = document.createElement('button'); toggle.textContent = 'Labels';
    toggle.style.cssText = 'position:fixed;top:4px;right:4px;z-index:6'; toggle.onclick = () => showing = !showing;
    document.body.append(layer);
    const bar = document.getElementById('kui-bar');
    if (bar) { toggle.style.cssText = ''; bar.append(toggle); } else document.body.append(toggle);
  }
  function makeBox(t) {          // a label: drag it anywhere; tap it to ask about the part
    t.box = document.createElement('div'); layer.append(t.box);
    t.box.style.cssText = 'position:absolute;font:13px system-ui;line-height:1.3;pointer-events:auto;cursor:grab;touch-action:none;user-select:none;white-space:nowrap';
    let from = null, moved = false;
    t.box.addEventListener('pointerdown', e => { e.stopPropagation(); from = [e.clientX, e.clientY, t.x, t.y]; moved = false; t.box.setPointerCapture(e.pointerId); });
    t.box.addEventListener('pointermove', e => {
      if (!from || !t.p) return;
      const dx = (e.clientX - from[0]) / zoom(), dy = (e.clientY - from[1]) / zoom();
      if (Math.hypot(dx, dy) > 5) moved = true;
      if (moved) t.drag = [from[2] + dx - t.p[0], from[3] + dy - t.p[1]];     // remembered relative to its part, so it follows
    });
    t.box.addEventListener('pointerup', () => { if (from && !moved) parent.postMessage({part: t.text()}, '*'); from = null; });
    t.box.addEventListener('pointercancel', () => from = null);
  }
  addEventListener('kit-reset', () => tags.forEach(t => delete t.drag));
  function arrange() {
    requestAnimationFrame(arrange);
    if (!document.body) return;
    document.querySelectorAll('[data-label]').forEach(e => {
      const svg = e.ownerSVGElement;
      if (svg && !svg.shrunk && innerWidth > 600) { svg.shrunk = true; const r = svg.getBoundingClientRect();   // make room at both sides
        if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
        for (const [p, v] of [['display', 'block'], ['width', '60%'], ['height', 'auto'], ['margin-left', '20%']]) svg.style.setProperty(p, v, 'important'); }
      if (e.tagged) return; e.tagged = true;
      tags.push({text: () => e.getAttribute('data-label'), at: () => { const r = e.getBoundingClientRect();
        return e.isConnected && (r.width || r.height) ? [r.x + r.width / 2, r.y + r.height / 2] : null; }});
    });
    if (!tags.length) return;
    if (!layer) setUp();
    const z = zoom(), width = innerWidth / z, height = innerHeight / z, gutter = width * .2;
    for (const t of tags) {
      if (!t.box) makeBox(t);
      const p = showing && t.at(); t.box.hidden = !p; if (!p) continue;
      const at = [p[0] / z, p[1] / z];
      if (at[0] < 0 || at[0] > width || at[1] < 0 || at[1] > height) { t.box.hidden = true; continue; }   // zoomed out of sight
      if (t.p && Math.hypot(at[0] - t.p[0], at[1] - t.p[1]) > 1) t.moving = true;
      t.p = at; t.box.textContent = t.text();
      if (t.on && !t.drag) { Object.assign(t.box.style, {color: '#000', textShadow: '0 0 3px #fff', background: 'none', border: '0', padding: '0'});
        t.x = t.p[0] - t.box.offsetWidth / 2; t.y = t.p[1] - t.box.offsetHeight / 2; continue; }
      Object.assign(t.box.style, {color: 'var(--ink)', textShadow: 'none', background: 'color-mix(in srgb,var(--bg) 85%,transparent)',
        border: '1px solid color-mix(in srgb,var(--accent) 60%,transparent)', borderRadius: '8px', padding: '2px 7px'});
      t.beside = t.near || t.moving || t.text().length <= 3 || width <= 600;
    }
    const live = tags.filter(t => !t.box.hidden && (!t.on || t.drag)), taken = [];
    const keepOff = el => { const r = el?.getBoundingClientRect(); if (r?.width) taken.push([r.x / z, r.y / z, r.width / z, r.height / z]); };
    for (const id of ['kui-bar', 'kui-sliders', 'kui-values', 'kui-zoom']) keepOff(document.getElementById(id));
    document.querySelectorAll('body>svg text').forEach(keepOff);          // axis numbers and measurements
    for (const t of live) taken.push([t.p[0] - 8, t.p[1] - 8, 16, 16]);   // and the parts themselves
    const free = (x, y, w, h) => x >= 2 && y >= 2 && x + w <= width - 2 && y + h <= height - 2 &&
      !taken.some(r => x < r[0] + r[2] + 4 && x + w + 4 > r[0] && y < r[1] + r[3] + 4 && y + h + 4 > r[1]);
    let drawn = '';
    const join = t => drawn += `<polyline points="${t.path.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1" opacity="0.75"/>`
      + `<circle cx="${t.p[0]}" cy="${t.p[1]}" r="2.5" fill="var(--accent)"/>`;
    const lead = t => {          // pointer line from the part to the nearest edge of its label
      const bw = t.box.offsetWidth, bh = t.box.offsetHeight;
      t.path = [t.p, [Math.max(t.x, Math.min(t.p[0], t.x + bw)), Math.max(t.y, Math.min(t.p[1], t.y + bh))]]; join(t);
    };
    for (const t of live.filter(t => t.drag)) {       // placed by the student: stays where it was put
      const bw = t.box.offsetWidth, bh = t.box.offsetHeight;
      t.x = Math.max(2, Math.min(width - bw - 2, t.p[0] + t.drag[0])); t.y = Math.max(2, Math.min(height - bh - 2, t.p[1] + t.drag[1]));
      taken.push([t.x, t.y, bw, bh]); lead(t);
    }
    const still = live.filter(t => !t.drag && !t.beside).sort((m, n) => m.p[1] - n.p[1]);
    const left = Math.min(...still.map(t => t.p[0])), right = Math.max(...still.map(t => t.p[0]));
    for (const t of still) {
      t.box.style.maxWidth = gutter + 'px';
      const bw = t.box.offsetWidth || 60, bh = t.box.offsetHeight || 22, side = t.p[0] < width / 2 ? 0 : 1;
      const x = side ? Math.min(width - bw - 6, right + 90) : Math.max(6, left - 90 - bw);
      let y = Math.max(44, t.p[1] - bh / 2 - 30);
      while (!free(x, y, bw, bh) && y < height - 2 * bh) y += bh + 10;
      if (!t.home || Math.hypot(x - t.home[0], y - t.home[1]) > 30) t.home = [x, y];
      [t.x, t.y] = t.home; taken.push([t.x, t.y, bw, bh]);
      const edge = side ? t.x : t.x + bw, mid = t.y + bh / 2;
      t.path = [t.p, [edge + (side ? -20 : 20), mid], [edge, mid]]; join(t);
    }
    for (const t of live.filter(t => !t.drag && t.beside)) {      // fan out: try further and further from the part
      const bw = t.box.offsetWidth || 30, bh = t.box.offsetHeight || 22, [px, py] = t.p, spots = [];
      for (const d of [30, 52, 78, 110]) spots.push([d * .7, -d * .7 - bh], [-d * .7 - bw, -d * .7 - bh], [d * .7, d * .7],
        [-d * .7 - bw, d * .7], [-bw / 2, -d - bh], [-bw / 2, d], [d, -bh / 2], [-d - bw, -bh / 2]);
      const fits = ([dx, dy]) => free(px + dx, py + dy, bw, bh);
      if (!(spots[t.spot] && fits(spots[t.spot]))) t.spot = Math.max(0, spots.findIndex(fits));
      const [dx, dy] = spots[t.spot];
      t.x = Math.max(2, Math.min(width - bw - 2, px + dx)); t.y = Math.max(2, Math.min(height - bh - 2, py + dy));
      taken.push([t.x, t.y, bw, bh]); lead(t);
    }
    lines.innerHTML = drawn;
    for (const t of tags) if (!t.box.hidden) { t.box.style.left = t.x + 'px'; t.box.style.top = t.y + 'px'; }
  }
  requestAnimationFrame(arrange);
  // ---- screenshot, labels included, so the tutor can check where each one points ----
  async function shot() {
    let picture = document.querySelector('canvas'), source = picture;
    if (!picture) {
      const area = e => e.getBoundingClientRect().width * e.getBoundingClientRect().height;
      source = [...document.querySelectorAll('svg:not(#leaders)')].sort((a, b) => area(b) - area(a))[0];
      if (!source) return null;
      const copy = source.cloneNode(true), made = copy.querySelectorAll('*'), box = source.getBoundingClientRect();
      source.querySelectorAll('*').forEach((el, i) => { const s = getComputedStyle(el);
        for (const p of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-size', 'font-family', 'text-anchor', 'opacity'])
          made[i].style.setProperty(p, s.getPropertyValue(p)); });
      copy.removeAttribute('style'); copy.setAttribute('width', box.width); copy.setAttribute('height', box.height);
      picture = await new Promise(done => { const img = new Image(); img.onload = () => done(img); img.onerror = () => done(null);
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)); });
      if (!picture) return null;
    }
    const c = document.createElement('canvas'), box = source.getBoundingClientRect(), css = getComputedStyle(document.documentElement);
    c.width = innerWidth; c.height = innerHeight;
    const g = c.getContext('2d'); g.fillStyle = css.getPropertyValue('--bg') || '#000'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(picture, box.x, box.y, box.width, box.height); g.scale(zoom(), zoom()); g.font = '14px sans-serif';
    for (const t of tags) { if (!t.box || t.box.hidden) continue;
      g.strokeStyle = g.fillStyle = css.getPropertyValue('--accent') || '#fd7';
      if (!t.on && t.path) { g.beginPath(); t.path.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }
      g.fillStyle = t.on ? '#000' : css.getPropertyValue('--ink') || '#eee'; g.fillText(t.text(), t.x + 4, t.y + 15);
    }
    return c.toDataURL('image/png');
  }
  // ---- "Colour": click any object, then pick a new colour for it ----
  function paint() {
    let on = false, menu = null;
    const bar = document.getElementById('kui-bar'); if (!bar) return;
    const button = document.createElement('button'); button.textContent = 'Colour'; bar.append(button);
    const close = () => { menu?.remove(); menu = null; };
    button.onclick = () => { on = !on; close(); button.textContent = on ? 'Done' : 'Colour'; document.body.style.cursor = on ? 'crosshair' : ''; };
    function pickShape(x, y) {          // lines are thin, so also look a few pixels around the click
      for (const r of [0, 4, 8]) for (let a = 0; a < 8; a++) {
        const el = document.elementFromPoint(x + r * Math.cos(a * Math.PI / 4), y + r * Math.sin(a * Math.PI / 4));
        if (!el?.ownerSVGElement || el.closest('#leaders')) continue;
        const whole = el.closest('g[data-part]') || el;          // a measurement changes as one piece
        const shapes = whole.tagName === 'g' ? [...whole.children] : [whole];
        return colour => shapes.forEach(s => { const now = getComputedStyle(s);
          if (now.fill !== 'none') s.style.fill = colour;
          if (s.tagName !== 'text' && now.stroke !== 'none') s.style.stroke = colour; });
      }
    }
    function pickSolid(x, y) {
      const canvas = document.querySelector('canvas'), camera = window.stageCamera, scene = window.stageScene;
      if (!canvas || !camera || !scene) return;
      const box = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
      ray.params.Line.threshold = 0.1;
      ray.setFromCamera({x: (x - box.x) / box.width * 2 - 1, y: 1 - (y - box.y) / box.height * 2}, camera);
      const hit = ray.intersectObjects(scene.children, true).find(h => h.object.visible && h.object.material?.color);
      if (!hit) return;
      const object = hit.object; object.material = object.material.clone();   // do not recolour others sharing it
      return colour => object.material.color.set(colour);
    }
    function open(x, y, apply) {
      close(); menu = document.createElement('div'); menu.id = 'paint';
      menu.style.cssText = 'position:fixed;z-index:9;display:flex;gap:6px;padding:8px;border-radius:10px;border:1px solid var(--accent);background:var(--bg)';
      for (const colour of ['#ffffff', '#111111', '#4c8dff', '#ffd93d', '#4ade80', '#38bdf8', '#f472b6', '#ff5252']) {
        const spot = document.createElement('div'); spot.onclick = () => apply(colour);
        spot.style.cssText = 'width:22px;height:22px;border-radius:50%;cursor:pointer;border:1px solid #888;background:' + colour; menu.append(spot);
      }
      const own = document.createElement('input'); own.type = 'color'; own.title = 'Any colour';
      own.style.cssText = 'width:28px;height:24px;border:0;padding:0;background:none'; own.oninput = () => apply(own.value); menu.append(own);
      document.body.append(menu);
      menu.style.left = Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4)) + 'px';
      menu.style.top = Math.max(4, Math.min(y + 12, innerHeight - menu.offsetHeight - 4)) + 'px';
    }
    addEventListener('click', e => {
      if (!on || e.target.closest?.('.kui, #paint')) return;
      e.stopPropagation(); e.preventDefault();          // do not flip switches or ask about labels while colouring
      const apply = pickShape(e.clientX, e.clientY) || pickSolid(e.clientX, e.clientY);
      apply ? open(e.clientX, e.clientY, apply) : close();
    }, true);
  }
  addEventListener('load', paint);
  addEventListener('message', async e => {
    if (e.data.want === 'state') parent.postMessage({state: state()}, '*');
    if (e.data.want === 'shot') parent.postMessage({shot: await shot()}, '*');
    if (e.data.act) act(e.data.act);
  });
})();