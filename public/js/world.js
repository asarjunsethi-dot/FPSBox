// Turns MAP into meshes and into solids the player can collide with.
const WORLD = (() => {
  const solids = [...MAP.boxes, ...MAP.ramps].map(([x, y, z, w, h, d, climbs]) => ({
    x, z, climbs, bottom: y, top: y + h,
    x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2,
  }));

  // Height of a solid's upper surface at a point. Points outside are clamped to its edge.
  function topAt(s, x, z) {
    if (!s.climbs) return s.top;
    const u = Math.min(1, Math.max(0, (x - s.x0) / (s.x1 - s.x0)));
    const v = Math.min(1, Math.max(0, (z - s.z0) / (s.z1 - s.z0)));
    const t = s.climbs === "n" ? 1 - v : s.climbs === "s" ? v : s.climbs === "e" ? u : 1 - u;
    return s.bottom + t * (s.top - s.bottom);
  }
  const overlaps = (s, x, z, r) => x + r > s.x0 && x - r < s.x1 && z + r > s.z0 && z - r < s.z1;

  // Is a body whose feet are at y stopped here? Anything lower than step can be walked onto.
  function blocked(x, y, z, r, height, step) {
    for (const s of solids)
      if (overlaps(s, x, z, r) && s.bottom < y + height - 1e-4 && topAt(s, x, z) > y + step + 1e-4) return true;
    return false;
  }

  // Highest surface under the body that it could be standing on.
  function groundAt(x, y, z, r, step) {
    let g = -Infinity;
    for (const s of solids) if (overlaps(s, x, z, r)) {
      const t = topAt(s, x, z);
      if (t <= y + step + 1e-4 && t > g) g = t;
    }
    return g;
  }
  // Lowest underside above the head.
  function ceilingAt(x, head, z, r) {
    let c = Infinity;
    for (const s of solids) if (overlaps(s, x, z, r) && s.bottom >= head - 1e-3 && s.bottom < c) c = s.bottom;
    return c;
  }

  // ---- rays: exact maths against boxes and ramps, no meshes involved and nothing allocated
  const hit = { distance: Infinity, nx: 0, ny: 0, nz: 0 };
  // Clip a ray to one box. Keeps the result in hit if it is nearer. Rays that start inside pass through.
  function rayBox(o, d, x0, y0, z0, x1, y1, z1, ramp) {
    let near = 0, far = hit.distance, nx = 0, ny = 0, nz = 0, entered = false;
    for (let a = 0; a < 3; a++) {
      const p = a === 0 ? o.x : a === 1 ? o.y : o.z, v = a === 0 ? d.x : a === 1 ? d.y : d.z;
      const lo = a === 0 ? x0 : a === 1 ? y0 : z0, hi = a === 0 ? x1 : a === 1 ? y1 : z1;
      if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return false; continue; }
      const tl = (lo - p) / v, th = (hi - p) / v, tin = Math.min(tl, th), tout = Math.max(tl, th);
      if (tin > near) { near = tin; entered = true; nx = ny = nz = 0; if (a === 0) nx = -Math.sign(v); else if (a === 1) ny = -Math.sign(v); else nz = -Math.sign(v); }
      if (tout < far) far = tout;
      if (near > far) return false;
    }
    if (ramp) { // also clip to the sloped top: points with n . p <= c are inside
      const h = y1 - y0, c = ramp;
      const sx = c === "e" ? -h / (x1 - x0) : c === "w" ? h / (x1 - x0) : 0, sz = c === "s" ? -h / (z1 - z0) : c === "n" ? h / (z1 - z0) : 0;
      const bx = c === "e" ? x0 : x1, bz = c === "s" ? z0 : z1; // the low edge
      const side = sx * (o.x - bx) + (o.y - y0) + sz * (o.z - bz), slope = sx * d.x + d.y + sz * d.z;
      if (Math.abs(slope) < 1e-9) { if (side > 0) return false; }
      else {
        const t = -side / slope;
        if (slope < 0) { if (t > near) { near = t; entered = true; const l = Math.hypot(sx, 1, sz); nx = sx / l; ny = 1 / l; nz = sz / l; } }
        else if (t < far) far = t;
        if (near > far) return false;
      }
    }
    if (!entered || near >= hit.distance) return false;
    hit.distance = near; hit.nx = nx; hit.ny = ny; hit.nz = nz;
    return true;
  }
  // Nearest solid along a ray. Returns the shared hit record; distance is Infinity for a miss.
  function castSolids(o, d, range) {
    hit.distance = range;
    let any = false;
    for (const s of solids) if (rayBox(o, d, s.x0, s.bottom, s.z0, s.x1, s.top, s.z1, s.climbs)) any = true;
    if (!any) hit.distance = Infinity;
    return hit;
  }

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
    const map = gridTexture();
    const parts = solids.map((s, i) => {
      const w = s.x1 - s.x0, h = s.top - s.bottom, d = s.z1 - s.z0;
      const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k) + s.x, z = p.getZ(k) + s.z;
        if (s.climbs && p.getY(k) > 0) p.setY(k, topAt(s, x, z) - s.bottom - h / 2);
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
  return { solids, topAt, blocked, groundAt, ceilingAt, build, castSolids, rayBox, hit, merge };
})();
