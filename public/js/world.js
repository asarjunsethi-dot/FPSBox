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
    const col = new Float32Array(total * 3); let k = 0;
    for (const p of parts) { const c = new THREE.Color(p.color); for (let i = 0; i < p.geo.attributes.position.count; i++) { col[k++] = c.r; col[k++] = c.g; col[k++] = c.b; } p.geo.dispose(); }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // ---- visuals: one grey material with a 1 metre grid so scale is readable
  function gridTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    for (let i = 0; i < 4; i++) {
      const px = (i % 2) * 128, py = (i >> 1) * 128;
      g.fillStyle = (i === 0 || i === 3) ? "#f4f4f4" : "#e6e6e6"; g.fillRect(px, py, 128, 128);
      g.strokeStyle = "#c4c4c4"; g.lineWidth = 2; g.strokeRect(px + 1, py + 1, 126, 126);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function build(scene) {
    const map = gridTexture(), solids = CORE.solids();
    const parts = solids.map((s, i) => {
      const w = s.x1 - s.x0, h = s.top - s.bottom, d = s.z1 - s.z0;
      const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + s.x, z = p.getZ(k) + s.z;
        if (s.climbs && p.getY(k) > 0) p.setY(k, CORE.topAt(i, x, z) - s.bottom - h / 2);
        const y = p.getY(k) + s.bottom + h / 2;
        // grid follows world position, two metres per tile
        if (Math.abs(n.getY(k)) > 0.5) uv.setXY(k, x / 2, z / 2);
        else if (Math.abs(n.getX(k)) > 0.5) uv.setXY(k, z / 2, y / 2);
        else uv.setXY(k, x / 2, y / 2);
      }
      if (s.climbs) geo.computeVertexNormals();
      geo.translate(s.x, s.bottom + h / 2, s.z);
      return { geo, color: i === 0 ? 0x8b8d90 : i < 5 ? 0x9b9da0 : 0xc3c5c8 };
    });
    // the whole level is two draws: the ground, and everything that casts a shadow
    const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    [parts.slice(0, 1), parts.slice(1)].forEach((list, i) => {
      const m = new THREE.Mesh(merge(list), mat);
      m.castShadow = i > 0; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false;
      scene.add(m);
    });
  }
  return { build, merge };
})();
