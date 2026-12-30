function chem(d) {
  // H2SO4 is written with small 2 and 4; the big numbers in front of a formula stay as they are
  d.title = d.title.replace(/(?<=[A-Za-z)\]])\d+/g, n => [...n].map(k => '₀₁₂₃₄₅₆₇₈₉'[k]).join(''));
  const S = Stage(), group = new THREE.Group(); S.scene.add(group);
  const look = {H: [0xffffff, .28, 'Hydrogen'], C: [0x8a8a8a, .42, 'Carbon'], N: [0x6f8cff, .4, 'Nitrogen'],
    O: [0xff5a5a, .4, 'Oxygen'], F: [0x8cff8c, .36, 'Fluorine'], S: [0xffdd33, .5, 'Sulfur'],
    P: [0xff9933, .5, 'Phosphorus'], Cl: [0x33cc55, .5, 'Chlorine'], Br: [0xcc6650, .55, 'Bromine'],
    I: [0x9955cc, .6, 'Iodine'], Li: [0xcc80ff, .4, 'Lithium'], Na: [0xab5cf2, .55, 'Sodium'], K: [0x8f40d4, .65, 'Potassium'],
    Mg: [0x8ab800, .5, 'Magnesium'], Ca: [0x3dcc3d, .6, 'Calcium'], Ba: [0x00aa55, .65, 'Barium'], Al: [0xbfa6a6, .5, 'Aluminium'],
    Zn: [0x7d80b0, .5, 'Zinc'], Fe: [0xe06633, .5, 'Iron'], Cu: [0xc88033, .5, 'Copper'], Ag: [0xdddddd, .55, 'Silver'],
    Pb: [0x575961, .6, 'Lead']};
  const ion = (e, q) => !q ? e : e + (Math.abs(q) > 1 ? '⁰¹²³⁴⁵⁶⁷⁸⁹'[Math.abs(q)] : '') + (q > 0 ? '⁺' : '⁻');  // Na⁺, Ca²⁺, Cl⁻
  const atoms = d.atoms.map(a => {
    const [color, radius, name] = look[a.e] || [0xdd77ff, .5, a.e];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshStandardMaterial({color}));
    mesh.name = name + ' atom (' + a.e + ')'; group.add(mesh);
    const label = S.label(ion(a.e, a.q), 0, 0, 0);
    label.on = true;
    return {mesh, a, label};
  });
  const up = new THREE.Vector3(0, 1, 0), tube = new THREE.CylinderGeometry(.08, .08, 1, 12);
  const make = (list, later) => list.flatMap(([i, j, order, keep]) => Array.from({length: order}, (_, k) => {
    const mesh = new THREE.Mesh(tube, new THREE.MeshStandardMaterial({color: 0xcccccc, transparent: true}));
    group.add(mesh);
    return {mesh, i, j, later, keep, side: (k - (order - 1) / 2) * .2, name: ['Single', 'Double', 'Triple'][order - 1] + ' bond'};
  }));
  const bonds = make(d.bonds, false).concat(d.after ? make(d.after, true) : []);
  const kinds = [...new Set(d.atoms.map(a => a.e))], free = [];
  if (d.after) {
    const units = new Map();           // a single atom, or a whole group such as SO4
    d.atoms.forEach((a, i) => { const id = a.g ?? 'a' + i; units.set(id, (units.get(id) || []).concat(i)); });
    const rows = new Map();
    for (const list of units.values()) {
      const name = list.map(i => d.atoms[i].e).sort().join('');
      rows.set(name, (rows.get(name) || []).concat([list]));
    }
    let y = 0;
    const placed = [];
    for (const row of rows.values()) {
      for (let s = 0; s < row.length; s += 6) {
        const line = row.slice(s, s + 6).map(list => {
          const at = list.map(i => new THREE.Vector3(...d.atoms[i].from)), box = new THREE.Box3().setFromPoints(at);
          return {list, at, mid: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3())};
        });
        const width = line.reduce((w, u) => w + u.size.x + 1.2, 0), tall = Math.max(...line.map(u => u.size.y));
        let x = -width / 2;
        y -= tall / 2;
        for (const u of line) {
          const centre = new THREE.Vector3(x + (u.size.x + 1.2) / 2, y, 0);
          u.list.forEach((i, k) => placed.push([i, u.at[k].sub(u.mid).add(centre)]));
          x += u.size.x + 1.2;
        }
        y -= tall / 2 + 1.5;
      }
    }
    placed.forEach(([i, p]) => { p.y -= (y + 1.5) / 2; free[i] = p; });
  }
  const reach = d.atoms.flatMap((a, i) => [a.from, a.to || a.from, free[i] ? free[i].toArray() : a.from]).map(p => 2 * Math.hypot(...p));
  const far = Math.max(3, ...reach) * 1.5;
  if (d.after) S.camera.position.set(0, 0, far); else S.camera.position.setLength(far);
  const counts = kinds.map(e => e + ' ' + d.atoms.filter(a => a.e === e).length).join(', ');
  const caption = S.value(d.after ? 'Step' : 'Molecule', d.after ? '' : d.title);
  if (d.after) S.value('Balance', d.title);
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  function place(p) {
    atoms.forEach(({mesh, a}, i) => {
      if (!a.to) mesh.position.fromArray(a.from);
      else if (p < .5) mesh.position.fromArray(a.from).lerp(free[i], ease((p - .08) / .42));
      else mesh.position.copy(free[i]).lerp(new THREE.Vector3(...a.to), ease((p - .5) / .42));
    });
    group.updateMatrixWorld();
    for (const {mesh, label, a} of atoms) {
      label.pos.copy(mesh.position).applyMatrix4(group.matrixWorld);
      if (d.after) label.set(ion(a.e, p < .5 ? a.q : p > .5 ? a.q2 : 0));   // charges hidden while loose
    }
    for (const b of bonds) {
      const A = atoms[b.i].mesh.position, B = atoms[b.j].mesh.position, dir = B.clone().sub(A), length = dir.length();
      dir.normalize();
      const across = new THREE.Vector3().crossVectors(dir, Math.abs(dir.z) < .9 ? new THREE.Vector3(0, 0, 1) : up).normalize();
      b.mesh.position.copy(A).add(B).multiplyScalar(.5).addScaledVector(across, b.side);
      b.mesh.quaternion.setFromUnitVectors(up, dir); b.mesh.scale.y = length;
      const opacity = !d.after ? 1 : b.later ? (p - .92) / .08 : b.keep ? 1 - (p - .92) / .08 : 1 - p / .08;  // break first, form last
      b.mesh.material.opacity = Math.max(0, Math.min(1, opacity));
      b.mesh.visible = opacity > .02; b.mesh.name = b.mesh.visible ? b.name : '';
    }
    if (d.after) caption(p <= 0 ? '1. Reactants' : p < .5 ? '2. Bonds break and atoms separate'
      : p === .5 ? '3. Separated: ' + counts : p < 1 ? '4. Atoms join into new molecules' : '5. Products');
  }
  let manual = null, slider = null;
  if (d.after) {
    slider = S.slider('Step through', 0, 1, 0, v => { manual = v; place(v); }, 0.01, false);
    S.button('Auto play', () => manual = null);
  }
  place(0);
  S.animate((t, dt) => {
    let p = 0;
    if (d.after) {
      const x = t % 14;
      p = manual ?? (x < 2 ? 0 : x < 5 ? (x - 2) / 6 : x < 7 ? .5 : x < 10 ? .5 + (x - 7) / 6 : 1);
      slider.value = p;
    } else group.rotation.y += dt * .4;
    place(p);
  });
}