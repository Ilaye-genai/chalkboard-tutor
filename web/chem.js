function chem(d) {
  const S = Stage(), group = new THREE.Group(); S.scene.add(group);
  const look = {H: [0xffffff, .28, 'Hydrogen'], C: [0x8a8a8a, .42, 'Carbon'], N: [0x6f8cff, .4, 'Nitrogen'],
    O: [0xff5a5a, .4, 'Oxygen'], F: [0x8cff8c, .36, 'Fluorine'], S: [0xffdd33, .5, 'Sulfur'],
    P: [0xff9933, .5, 'Phosphorus'], Cl: [0x33cc55, .5, 'Chlorine'], Br: [0xcc6650, .55, 'Bromine']};
  const atoms = d.atoms.map(a => {
    const [color, radius, name] = look[a.e] || [0xdd77ff, .5, a.e];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 24), new THREE.MeshStandardMaterial({color}));
    mesh.name = name + ' atom (' + a.e + ')'; group.add(mesh);
    const label = S.label(a.e, 0, 0, 0);
    label.on = true;
    return {mesh, a, label};
  });
  const up = new THREE.Vector3(0, 1, 0), tube = new THREE.CylinderGeometry(.08, .08, 1, 12);
  const make = (list, later) => list.flatMap(([i, j, order]) => Array.from({length: order}, (_, k) => {
    const mesh = new THREE.Mesh(tube, new THREE.MeshStandardMaterial({color: 0xcccccc, transparent: true}));
    group.add(mesh);
    return {mesh, i, j, later, side: (k - (order - 1) / 2) * .2, name: ['Single', 'Double', 'Triple'][order - 1] + ' bond'};
  }));
  const bonds = make(d.bonds, false).concat(d.after ? make(d.after, true) : []);
  const kinds = [...new Set(d.atoms.map(a => a.e))], free = [];  // loose atoms: one row per element
  if (d.after) kinds.forEach((e, row) => {
    const same = d.atoms.map((a, i) => a.e === e ? i : -1).filter(i => i >= 0);
    same.forEach((i, k) => free[i] = new THREE.Vector3((k % 10 - (Math.min(same.length, 10) - 1) / 2) * 1.2,
      ((kinds.length - 1) / 2 - row) * 1.6 - Math.floor(k / 10) * .8, 0));
  });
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
    for (const {mesh, label} of atoms) label.pos.copy(mesh.position).applyMatrix4(group.matrixWorld);
    for (const b of bonds) {
      const A = atoms[b.i].mesh.position, B = atoms[b.j].mesh.position, dir = B.clone().sub(A), length = dir.length();
      dir.normalize();
      const across = new THREE.Vector3().crossVectors(dir, Math.abs(dir.z) < .9 ? new THREE.Vector3(0, 0, 1) : up).normalize();
      b.mesh.position.copy(A).add(B).multiplyScalar(.5).addScaledVector(across, b.side);
      b.mesh.quaternion.setFromUnitVectors(up, dir); b.mesh.scale.y = length;
      const opacity = !d.after ? 1 : b.later ? (p - .92) / .08 : 1 - p / .08;  // break first, form last
      b.mesh.material.opacity = Math.max(0, Math.min(1, opacity));
      b.mesh.visible = opacity > .02; b.mesh.name = b.mesh.visible ? b.name : '';
    }
    if (d.after) caption(p <= 0 ? '1. Reactants' : p < .5 ? '2. Bonds break and atoms separate'
      : p === .5 ? '3. Free atoms: ' + counts : p < 1 ? '4. Atoms join into new molecules' : '5. Products');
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