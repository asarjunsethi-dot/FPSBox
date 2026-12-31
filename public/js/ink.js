// The pencil. Everything on screen is drawn with this: paper, hatching that follows the light, and hand drawn outlines.
// What to draw, and in which colours, comes from core/look.blood.
const INK = (() => {
  const css = n => "#" + n.toString(16).padStart(6, "0"), rgb = n => new THREE.Vector3((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, off = a => (rnd() - 0.5) * 2 * a; // the same drawing every time
  const shared = { hatch: { value: null }, paper: { value: rgb(LOOK.paper) }, ink: { value: rgb(LOOK.ink) }, grid: { value: rgb(LOOK.grid) }, res: { value: new THREE.Vector2(1, 1) }, thick: { value: 1 }, haze: { value: new THREE.Vector2(45, 110) } };
  const canvas = (w, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; };

  // ---- one small picture holds the strokes: light hatching, cross hatching, dense hatching, and grain
  {
    const N = 256, D = Math.SQRT1_2, layers = [[1, 13, 3.2, 0.95], [-1, 13, 3.2, 0.95], [1, 8, 3.4, 0.9]].map(([way, gap, wide, dark]) => {
      const [c, g] = canvas(N); g.fillStyle = "#fff"; g.fillRect(0, 0, N, N); g.lineCap = "round";
      const rows = Math.round(N * D / gap), step = N / rows; // diagonal rows that meet at the edges of the tile
      for (let r = 0; r < rows; r++) for (let x = off(9); x < N; ) {
        const long = 70 + rnd() * 90, y = r * step + off(1.1), bend = off(1.3); g.strokeStyle = `rgba(0,0,0,${dark * (0.72 + rnd() * 0.28)})`; g.lineWidth = wide * (0.75 + rnd() * 0.4);
        for (const dx of [-N, 0, N]) for (const dy of [-2 * N, -N, 0, N]) { g.beginPath(); g.moveTo(x + dx, y + dy + x * way + (way < 0 ? N : 0)); g.quadraticCurveTo(x + dx + long / 2 + bend, y + dy + (x + long / 2) * way - bend + (way < 0 ? N : 0), x + dx + long, y + dy + (x + long) * way + (way < 0 ? N : 0)); g.stroke(); }
        x += long + 3 + rnd() * 5;
      }
      return g.getImageData(0, 0, N, N).data;
    });
    const all = new Uint8Array(N * N * 4), noise = Float32Array.from({ length: N * N }, rnd), at = (x, y) => noise[(y & N - 1) * N + (x & N - 1)];
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = i / N | 0; layers.forEach((l, k) => all[i * 4 + k] = 255 - l[i * 4]);
      all[i * 4 + 3] = 255 * (0.4 * at(x, y) + 0.3 * at(x >> 1, y >> 1) + 0.3 * at(x >> 2, y >> 2));
    }
    const t = new THREE.DataTexture(all, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapNearestFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    shared.hatch.value = t;
  }

  // ---- surfaces. The light decides how much is hatched. Strokes stay the same size on screen, near or far, and stick to the surface.
  function paint(grid = false, press = 1) { // press: how hard the pencil is pushed. Lighter on the arena, so people stand out.
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { hatch: shared.hatch, paper: shared.paper, ink: shared.ink, grid: shared.grid, thick: shared.thick, haze: shared.haze });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vInk;").replace("#include <project_vertex>", "#include <project_vertex>\nvInk = vec3(uv, -mvPosition.z);");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vInk; uniform sampler2D hatch; uniform vec3 paper, ink, grid; uniform float thick; uniform vec2 haze;")
        .replace("#include <color_fragment>", "#include <color_fragment>\nvec3 pencil = sqrt(min(diffuseColor.rgb, 1.0)); diffuseColor.rgb = vec3(1.0);")
        .replace("#include <envmap_fragment>", "").replace("#include <aomap_fragment>", "").replace("#include <opaque_fragment>", `
          float light = reflectedLight.directDiffuse.g + reflectedLight.indirectDiffuse.g;
          vec2 dx = dFdx(vInk.xy), dy = dFdy(vInk.xy);
          float level = -0.25 * log2(max(1e-16, dot(dx, dx) * dot(dy, dy))) - 7.0 + log2(thick), low = floor(level), size = exp2(low);
          vec4 h = vec4(0.0, 0.0, 0.0, 0.5); // sunlit paper needs no strokes, and only a narrow band needs two sizes of them: this keeps it quick
          if (light < 0.98) {
            float up = smoothstep(0.38, 0.62, level - low), blur = 1.0 - (level - low); vec2 at = vInk.xy * size;
            if (up < 1.0) h = textureLod(hatch, at, blur);
            if (up > 0.0) { vec4 fine = textureLod(hatch, at * 2.0, blur + 1.0); h = up < 1.0 ? mix(h, fine, up) : fine; }
          }
          float a = h.r * smoothstep(0.98, 0.66, light), b = h.g * smoothstep(0.6, 0.5, light), c = h.b * smoothstep(0.44, 0.34, light);
          float dark = (1.0 - (1.0 - a * 0.62) * (1.0 - b * 0.6) * (1.0 - c * 0.45)) * ${press.toFixed(2)};
          float hue = max(pencil.r, max(pencil.g, pencil.b)) - min(pencil.r, min(pencil.g, pencil.b));
          vec3 flat_ = paper * mix(vec3(1.0), pencil, 0.55 + 0.35 * h.a) * mix(1.0, 0.93, smoothstep(0.75, 0.4, light));
          vec3 lead = mix(ink, pencil * 0.42, smoothstep(0.1, 0.4, hue));
          ${grid ? `vec2 w = max(fwidth(vInk.xy), 1e-5), g = abs(fract(vInk.xy - 0.5) - 0.5), n = clamp((0.012 + w * 0.6 * thick - g) / w + 0.5, 0.0, 1.0) * clamp(0.024 / w + 0.25, 0.0, 1.0);
          flat_ = mix(flat_, grid, max(n.x, n.y) * 0.75 * smoothstep(0.5, 0.12, max(w.x, w.y)));` : ""}
          vec3 drawn = mix(flat_, lead, dark);
          drawn = mix(drawn, vec3(1.0, 0.42, 0.28), min(1.0, emissive.r * 5.0) * 0.6);
          gl_FragColor = vec4(mix(drawn, paper, smoothstep(haze.x, haze.y, vInk.z)), 1.0);`)
        .replace("#include <tonemapping_fragment>", "").replace("#include <colorspace_fragment>", "").replace("#include <fog_fragment>", "");
    };
    m.fog = false; m.customProgramCacheKey = () => "ink" + grid + press; return m;
  }

  // ---- the outline of a rounded shape: the shape again, a little larger, seen from behind
  const outline = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: shared, vertexShader: `
    #include <common>
    #include <skinning_pars_vertex>
    uniform vec2 res; uniform float thick; varying float vFar;
    void main() {
      vec3 transformed = position, objectNormal = normal;
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vec4 p = vec4(transformed, 1.0); vec3 n = objectNormal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vec4 m = modelViewMatrix * p; gl_Position = projectionMatrix * m; vFar = -m.z;
      vec2 way = (projectionMatrix * vec4(normalMatrix * n, 0.0)).xy; way /= max(length(way), 1e-5);
      float press = 0.8 + 0.45 * sin(dot(position, vec3(31.0, 23.0, 27.0))); // a hand never presses evenly
      gl_Position.xy += way * clamp(15.0 / gl_Position.w, 1.1, 3.4) * press * thick * 2.0 / res * gl_Position.w;
    }`, fragmentShader: `uniform vec3 ink, paper; uniform vec2 haze; varying float vFar;
    void main() { gl_FragColor = vec4(mix(ink, paper, smoothstep(haze.x, haze.y, vFar)), 1.0); }` });

  // ---- straight pencil lines for the arena. Each is a thin strip that always faces you, drawn twice and a little past its ends.
  const line = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: shared, vertexShader: `
    attribute vec3 other; attribute vec4 pen; uniform vec2 res; uniform float thick; varying vec3 vAt; varying float vFar, vPress;
    void main() { // pen: end (-1 or 1), side (-1 or 1), weight, chance
      vec4 e = modelViewMatrix * vec4(position, 1.0), o = modelViewMatrix * vec4(other, 1.0); float far = length(position - other), near = -0.06;
      if (e.z > near) e = mix(e, o, (e.z - near) / max(e.z - o.z, 1e-5)); if (o.z > near) o = mix(o, e, (o.z - near) / max(o.z - e.z, 1e-5));
      vFar = -e.z; vPress = pen.z; e.xyz *= 0.9985; o.xyz *= 0.9985; // a hair closer than the surface it lies on
      vec4 p = projectionMatrix * e, q = projectionMatrix * o; vec2 way = (p.xy / p.w - q.xy / q.w) * res; way = way / max(length(way), 1e-4); vec2 up = vec2(-way.y, way.x) * pen.x;
      float w = clamp(13.0 / p.w, 0.9, 2.6) * pen.z * thick, loose = clamp(16.0 / p.w, 0.0, 3.0) * thick;
      vec2 move = up * (pen.y * (w * 0.5 + 0.6) + (fract(pen.w * (pen.x > 0.0 ? 7.3 : 13.7)) - 0.5) * loose) + way * loose * (fract(pen.w * 29.0) * 2.4 - 0.4);
      p.xy += move * 2.0 / res * p.w; gl_Position = p; vAt = vec3((pen.x > 0.0 ? far : 0.0) + pen.w * 9.0, pen.y, pen.w);
    }`, fragmentShader: `uniform sampler2D hatch; uniform vec3 ink; uniform vec2 haze; varying vec3 vAt; varying float vFar, vPress;
    void main() {
      float grain = texture2D(hatch, vec2(vAt.x * 0.6, vAt.z + vAt.y * 0.02)).a, a = (1.0 - smoothstep(0.55, 1.0, abs(vAt.y))) * (0.55 + 0.6 * grain) * min(1.0, 0.35 + vPress * 0.6);
      gl_FragColor = vec4(ink, a * (1.0 - smoothstep(haze.x, haze.y, vFar)));
    }` });
  function lines(list) { // [x, y, z, x, y, z, weight]
    const n = list.length, pos = new Float32Array(n * 12), other = new Float32Array(n * 12), pen = new Float32Array(n * 16), index = new Uint32Array(n * 6);
    list.forEach((l, i) => {
      const chance = rnd();
      for (let v = 0; v < 4; v++) { const end = v >> 1, at = i * 12 + v * 3; for (let k = 0; k < 3; k++) { pos[at + k] = l[end * 3 + k]; other[at + k] = l[(1 - end) * 3 + k]; } pen.set([end ? 1 : -1, v & 1 ? 1 : -1, l[6], chance], i * 16 + v * 4); }
      index.set([0, 1, 2, 2, 1, 3].map(v => v + i * 4), i * 6);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("other", new THREE.BufferAttribute(other, 3)); g.setAttribute("pen", new THREE.BufferAttribute(pen, 4)); g.setIndex(new THREE.BufferAttribute(index, 1));
    const m = new THREE.Mesh(g, line); m.frustumCulled = false; return m;
  }

  // ---- soft blocks, as listed in core/look.blood, joined into one shape
  function soft(b) {
    const S = 5, half = [b.w / 2, b.h / 2, b.d / 2], r = Math.min(b.round, ...half), g = new THREE.BoxGeometry(1, 1, 1, S, S, S), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, a = [0, 0, 0], v = new THREE.Vector3();
    const place = [0, 0.42, 1];
    for (let i = 0; i < p.count; i++) {
      const flat = [n.getX(i), n.getY(i), n.getZ(i)].findIndex(q => Math.abs(q) > 0.5);
      for (let k = 0; k < 3; k++) { const s = Math.round((p.getComponent(i, k) + 0.5) * S), low = s <= 2; a[k] = low ? -half[k] + r * place[s] : half[k] - r * place[S - s]; }
      const c = a.map((q, k) => Math.max(-half[k] + r, Math.min(half[k] - r, q))); v.set(a[0] - c[0], a[1] - c[1], a[2] - c[2]).normalize();
      p.setXYZ(i, c[0] + v.x * r, c[1] + v.y * r, c[2] + v.z * r); n.setXYZ(i, v.x, v.y, v.z);
      uv.setXY(i, a[flat === 0 ? 2 : 0] + b.x, a[flat === 1 ? 2 : 1] + b.y);
    }
    return { geo: g.rotateY(b.turn).translate(b.x, b.y, b.z), color: b.pencil };
  }
  const blocks = list => WORLD.merge(list.map(soft));

  // ---- small drawings on see through paper
  const picture = (c, extra = {}) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return new THREE.ShaderMaterial({ side: THREE.DoubleSide, ...extra, uniforms: { map: { value: t } },
    vertexShader: `varying vec2 vAt; void main() { vAt = uv; vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * p; }`,
    fragmentShader: "uniform sampler2D map; varying vec2 vAt; void main() { vec4 c = texture2D(map, vAt); if (c.a < 0.35) discard; gl_FragColor = vec4(c.rgb, 1.0); }" }); };
  function star() { // the flash at the end of the rifle
    const [c, g] = canvas(128); g.translate(64, 64); g.lineJoin = "round";
    for (const [far, fill] of [[58, css(LOOK.accent)], [36, "#fff3c4"]]) { g.beginPath(); for (let i = 0; i < 18; i++) { const r = i % 2 ? far * 0.45 : far * (0.75 + rnd() * 0.25), a = i / 18 * Math.PI * 2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = css(LOOK.ink); g.lineWidth = 5; g.stroke(); }
    return picture(c);
  }
  function scribble() { // a bullet mark
    const [c, g] = canvas(64); g.strokeStyle = css(LOOK.ink); g.lineCap = "round"; g.lineWidth = 4; g.beginPath();
    for (let i = 0; i < 26; i++) { const a = i * 1.1, r = 3 + i * 0.42 + off(2); g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.stroke(); g.lineWidth = 3.5;
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + off(0.3), r = 19 + rnd() * 3, e = r + 5 + rnd() * 5; g.beginPath(); g.moveTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); g.lineTo(32 + Math.cos(a) * e, 32 + Math.sin(a) * e); g.stroke(); }
    return picture(c, { polygonOffset: true, polygonOffsetFactor: -2 });
  }

  // ---- the view past the walls: hills, houses, clouds and a sun, doodled on a ring of paper
  function horizon() {
    const W = 2048, H = 512, [c, g] = canvas(W, H); g.fillStyle = css(LOOK.paper); g.fillRect(0, 0, W, H); g.strokeStyle = css(LOOK.ink); g.lineCap = g.lineJoin = "round";
    const path = (pts, w, a, close) => { for (let k = 0; k < 2; k++) { g.globalAlpha = a; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x + off(1), y + off(1))); if (close) g.closePath(); g.stroke(); } };
    const hill = (base, tall, wave, a) => { const pts = []; for (let x = 0; x <= W; x += 8) pts.push([x, base - tall * (0.5 + 0.3 * Math.sin(x / W * 6.283 * wave) + 0.2 * Math.sin(x / W * 6.283 * (wave * 2 + 1) + 1))]);
      g.globalAlpha = 1; g.fillStyle = css(LOOK.paper); g.beginPath(); g.moveTo(0, H); pts.forEach(p => g.lineTo(...p)); g.lineTo(W, H); g.fill(); path(pts, 2, a);
      for (let i = 4; i < pts.length; i += 2) if (pts[i][1] > pts[i - 1][1]) path([[pts[i][0], pts[i][1] + 5], [pts[i][0] - 12, pts[i][1] + 20 + rnd() * 12]], 1.4, a * 0.6); };
    const cloud = (x, y, s) => { g.fillStyle = css(LOOK.paper); const pts = []; for (const [cx, cy, r, a, b] of [[-46, 0, 22, 1.6, 4.3], [-16, -20, 28, 3.6, 5.8], [24, -14, 24, 4.2, 6.6], [48, 3, 17, 4.9, 7.8]]) for (let t = a; t <= b; t += 0.25) pts.push([x + (cx + Math.cos(t) * r) * s, y + (cy + Math.sin(t) * r) * s]); path(pts, 2.2, 0.4, true); for (let i = 0; i < 6; i++) path([[x + (i * 13 - 30) * s, y + 4 * s], [x + (i * 13 - 40) * s, y + 17 * s]], 1.4, 0.22); };
    cloud(230, 120, 1.3); cloud(720, 190, 0.9); cloud(1180, 110, 1.5); cloud(1690, 170, 1.1);
    path(Array.from({ length: 25 }, (_, i) => [1440 + Math.cos(i / 24 * 6.283) * 34, 90 + Math.sin(i / 24 * 6.283) * 34]), 2.4, 0.45); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; path([[1440 + Math.cos(a) * 46, 90 + Math.sin(a) * 46], [1440 + Math.cos(a) * 64, 90 + Math.sin(a) * 64]], 2.2, 0.4); }
    for (const [x, y] of [[520, 110], [560, 130], [960, 170], [1900, 100]]) path([[x - 14, y - 6], [x - 6, y - 9], [x, y], [x + 6, y - 9], [x + 14, y - 6]], 2, 0.45);
    hill(400, 120, 3, 0.35);
    for (let x = 30; x < W; x += 60 + rnd() * 130) { const w = 30 + rnd() * 34, h = 40 + rnd() * 80, y = 440; g.globalAlpha = 1; g.fillStyle = css(LOOK.paper); g.fillRect(x, y - h, w, h); path([[x, y], [x, y - h], [x + w, y - h], [x + w, y]], 2, 0.4); if (h < 70) path([[x - 5, y - h], [x + w / 2, y - h - 22], [x + w + 5, y - h]], 2, 0.4); for (let i = 0; i < h / 22 - 1; i++) for (const k of [0.25, 0.65]) path([[x + w * k, y - h + 10 + i * 20], [x + w * k + 6, y - h + 10 + i * 20], [x + w * k + 6, y - h + 19 + i * 20], [x + w * k, y - h + 19 + i * 20]], 1.4, 0.35, true); }
    hill(470, 60, 5, 0.45); g.globalAlpha = 1;
    const m = picture(c); const t = m.uniforms.map.value; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; // always about the same size on screen
    m.vertexShader = m.vertexShader.replace("vAt = uv", "vAt = vec2(uv.x * 2.0, uv.y)"); m.side = THREE.BackSide; m.depthWrite = false;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 118, 48, 1, true), m); ring.position.y = 28; ring.matrixAutoUpdate = false; ring.updateMatrix(); ring.renderOrder = 1; // last, so nothing is painted twice
    return ring;
  }

  // the same strokes for the page: coloured pencil behind buttons and round the edge of the screen
  function page() {
    const N = 256, d = shared.hatch.value.image.data, fill = (n, a, b) => { const [c, g] = canvas(N), img = g.createImageData(N, N), k = rgb(n).multiplyScalar(255); for (let i = 0; i < N * N; i++) { const s = Math.max(d[i * 4 + 2], d[i * 4] * 0.8) / 255; img.data.set([k.x, k.y, k.z, 255 * Math.min(1, a + b * s * (0.6 + d[i * 4 + 3] / 400))], i * 4); } g.putImageData(img, 0, 0); return `url(${c.toDataURL()})`; };
    const root = document.documentElement.style; root.setProperty("--crayon", fill(LOOK.accent, 0.42, 0.5)); root.setProperty("--red", fill(0xd23c28, 0, 0.9)); root.setProperty("--shade", fill(LOOK.ink, 0, 0.2));
  }
  const resize = (w, h, scale) => { shared.res.value.set(w, h); shared.thick.value = scale; };
  // ---- a health bar that always faces you
  let rim = null;
  function meter() {
    if (!rim) {
      const [c, g] = canvas(256, 40); g.fillStyle = css(LOOK.paper); g.strokeStyle = css(LOOK.ink); g.lineWidth = 7; g.lineJoin = "round"; g.beginPath(); g.moveTo(5, 7); g.lineTo(251, 5); g.lineTo(250, 34); g.lineTo(6, 35); g.closePath(); g.fill(); g.stroke();
      rim = new THREE.CanvasTexture(c); rim.colorSpace = THREE.SRGBColorSpace;
    }
    const group = new THREE.Group(), look = { depthWrite: false, fog: false, toneMapped: false }, frame = new THREE.Sprite(new THREE.SpriteMaterial({ map: rim, ...look })), fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xd23c28, ...look })), W = 0.84;
    frame.scale.set(0.9, 0.14, 1); frame.renderOrder = 1; fill.renderOrder = 2; group.add(frame, fill);
    return { group, set(k) { k = Math.max(0, Math.min(1, k)); fill.visible = k > 0.005; fill.scale.set(W * Math.max(k, 0.005), 0.076, 1); fill.center.set(0.5 / Math.max(k, 0.005), 0.5); }, // the left end stays where it is
      size(far) { group.scale.setScalar(Math.max(1, Math.min(2.4, far / 13))); } };
  }

  return { css, shared, meter, soft, paint, outline, lines, blocks, star, scribble, horizon, page, resize };
});
