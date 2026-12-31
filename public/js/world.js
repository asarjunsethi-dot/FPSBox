// Draws the arena. The pieces, and all collision and ray maths, come from the Blood core.
const WORLD = (() => {
  // Joins boxes into one geometry with baked colours, so many pieces cost a single draw call.
  function merge(parts) {
    const names = { position: 3, normal: 3, uv: 2 }, geo = new THREE.BufferGeometry(), total = parts.reduce((n, p) => n + p.geo.attributes.position.count, 0);
    for (const [name, size] of Object.entries(names)) {
      const all = new Float32Array(total * size); let at = 0;
      for (const p of parts) { all.set(p.geo.attributes[name].array, at); at += p.geo.attributes[name].array.length; }
      geo.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    if (parts.every(p => p.geo.index)) { // shapes that share corners keep sharing them
      const index = []; let from = 0; for (const p of parts) { for (const i of p.geo.index.array) index.push(i + from); from += p.geo.attributes.position.count; } geo.setIndex(index);
    }
    const col = new Float32Array(total * 3); let k = 0;
    for (const p of parts) { const c = new THREE.Color(p.color); for (let i = 0; i < p.geo.attributes.position.count; i++) { col[k++] = c.r; col[k++] = c.g; col[k++] = c.b; } p.geo.dispose(); }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // ---- which marks go on a piece, by what it is made of (see core/look.blood)
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function sketch(s, kind, top) {
    const out = [], { x0, x1, z0, z1, bottom: y0 } = s, E = 0.004;
    const add = (a, b, w = 1) => { if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.02) out.push([...a, ...b, w]); };
    const edge = (a, b) => { add(a, b, 1); add(b, a, 0.7); }; // twice, as a hand would
    const C = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x, top(x, z), z]);
    C.forEach((c, i) => { const n = C[(i + 1) % 4]; edge(c, n); edge([c[0], y0, c[2]], [n[0], y0, n[2]]); edge(c, [c[0], y0, c[2]]); });
    if (s.climbs) { for (let k = 1; k < 8; k++) { const z = z0 + (z1 - z0) * k / 8, x = x0 + (x1 - x0) * k / 8; if (s.climbs < 3) add([x0, top(x0, z) + E, z], [x1, top(x1, z) + E, z], 0.5); else add([x, top(x, z0) + E, z0], [x, top(x, z1) + E, z1], 0.5); } return out; }
    if ((x1 - x0) * (z1 - z0) > 15) for (let x = Math.ceil(x0 + 0.5); x < x1; x++) add([x, s.top + E, z0], [x, s.top + E, z1], 0.45); // floorboards upstairs
    const h = s.top - y0, sides = [[x1 - x0, (u, v) => [x0 + u, y0 + v, z1 + E]], [x1 - x0, (u, v) => [x0 + u, y0 + v, z0 - E]], [z1 - z0, (u, v) => [x1 + E, y0 + v, z0 + u]], [z1 - z0, (u, v) => [x0 - E, y0 + v, z0 + u]]];
    for (const [w, at] of sides) {
      const mark = (u, v, u2, v2, k = 0.6) => add(at(u, v), at(u2, v2), k);
      if (kind === 1) { for (let u = 2; u < w; u += 2) mark(u, 0, u, h, 0.55); mark(0, h * 0.72, w, h * 0.72, 0.6); mark(0, h * 0.24, w, h * 0.24, 0.6); }
      if (kind === 2 && w > 0.9 && h > 0.5) for (let n = Math.ceil(Math.min(14, w * h / 2.6)); n--; ) { // a few bricks, not all of them
        const v = 0.12 + Math.floor(rnd() * (h - 0.3) / 0.18) * 0.18, u = 0.1 + rnd() * Math.max(0, w - 0.75), l = 0.3 + rnd() * 0.1; if (v + 0.16 > h || u + l > w) continue;
        mark(u, v, u + l, v, 0.55); mark(u + l, v, u + l, v + 0.16, 0.55); mark(u, v + 0.16, u + l, v + 0.16, 0.55); if (rnd() > 0.4) mark(u, v, u, v + 0.16, 0.55);
      }
      if (kind === 3) { for (let u = 0.3; u < w - 0.1; u += 0.3) mark(u, 0.16, u, h - 0.16, 0.5); mark(0, 0.14, w, 0.14, 0.7); mark(0, h - 0.14, w, h - 0.14, 0.7); if (w < 3) { mark(w / 2 + 0.04, 0.14, w / 2 + 0.04, h - 0.14, 1); mark(w / 2 + 0.18, 0.9, w / 2 + 0.18, 1.5, 1.2); } }
      if (kind === 4) { const b = 0.14; mark(b, b, w - b, b); mark(w - b, b, w - b, h - b); mark(w - b, h - b, b, h - b); mark(b, h - b, b, b); mark(b, b, w - b, h - b, 0.8); mark(b + 0.1, b, w - b, h - b - 0.1, 0.6); }
    }
    return out;
  }
  function build(scene, ink) {
    const solids = CORE.solids(), strokes = [];
    const parts = solids.map((s, i) => {
      const w = s.x1 - s.x0, h = s.top - s.bottom, d = s.z1 - s.z0;
      const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + s.x, z = p.getZ(k) + s.z;
        if (s.climbs && p.getY(k) > 0) p.setY(k, CORE.topAt(i, x, z) - s.bottom - h / 2);
        const y = p.getY(k) + s.bottom + h / 2;
        // strokes follow the position in the arena, in metres
        if (Math.abs(n.getY(k)) > 0.5) uv.setXY(k, x, z);
        else if (Math.abs(n.getX(k)) > 0.5) uv.setXY(k, z, y);
        else uv.setXY(k, x, y);
      }
      if (s.climbs) geo.computeVertexNormals();
      geo.translate(s.x, s.bottom + h / 2, s.z);
      if (i) strokes.push(...sketch(s, LOOK.arena[i], (x, z) => CORE.topAt(i, x, z)));
      return { geo, color: LOOK.arena[i] === 3 ? 0xe4e6e8 : LOOK.arena[i] === 4 ? 0xefe3cf : 0xffffff };
    });
    // the whole level is three draws: the ground, everything that casts a shadow, and the pencil lines
    [parts.slice(0, 1), parts.slice(1)].forEach((list, i) => {
      const m = new THREE.Mesh(merge(list), ink.paint(!i, 0.62));
      m.castShadow = i > 0; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false;
      scene.add(m);
    });
    scene.add(ink.lines(strokes), ink.horizon());
  }
  return { build, merge };
})();
