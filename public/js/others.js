// The other players: smooth movement from uneven messages, a body for each, and a name above it.
const OTHERS = ({ scene, person, walk, ink }) => {
  const FULL = TUNING.versus.health, list = [], spare = [], TURN = Math.PI * 2, wrap = a => a - TURN * Math.round(a / TURN);
  const COLORS = LOOK.players;
  // clothes as one number: shirt 4 bits, trousers, hat and face 3 bits each. Anything unknown counts as the plain one.
  const folded = o => o.shirt | o.trousers << 4 | o.hat << 7 | o.face << 10, known = (n, all) => n < all ? n : 0;
  function clothe(o, n) {
    if (o.outfit === n) return; o.outfit = n;
    o.p.wear({ shirt: known(n & 15, COLORS.length + 1), trousers: known(n >> 4 & 7, LOOK.trousers.length), hat: known(n >> 7 & 7, LOOK.hats.length), face: known(n >> 10 & 7, LOOK.faces.length) }, COLORS[o.slot]);
  }

  function tag(name) { // text drawn once into a small picture
    const c = document.createElement("canvas"); c.width = 256; c.height = 48; const g = c.getContext("2d");
    g.font = '30px Hand,"Segoe UI",sans-serif'; const w = Math.min(244, g.measureText(name).width + 28), x = 128 - w / 2;
    g.beginPath(); g.moveTo(x, 7); g.lineTo(x + w - 2, 4); g.lineTo(x + w, 42); g.lineTo(x + 3, 44); g.closePath(); g.fillStyle = ink.css(LOOK.paper); g.fill(); g.strokeStyle = g.fillStyle = ink.css(LOOK.ink); g.lineWidth = 2.5; g.lineJoin = "round"; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 128, 25, 228);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, fog: false })); s.material.map.colorSpace = THREE.SRGBColorSpace; s.scale.set(1.5, 0.28, 1); return s;
  }
  function add(peer) {
    const used = new Set(list.map(o => o.slot)), slot = [0, 1, 2, 3, 4].find(i => !used.has(i)) ?? 0;
    const p = spare.pop() ?? person(true); p.body.visible = false; scene.add(p.body);
    list.push({ id: peer.id, peer, slot, p, outfit: -1, meter: ink.meter(), guess: FULL, guessed: 0, gun: 0, safe: false, tag: null, tagName: "", samples: [], offset: null, jitter: 0, gap: 40, delay: 90, lastTime: 0, lastSeen: -1e9, x: 0, y: -50, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0, k: 1,
      health: FULL, downs: 0, deaths: 0, round: 0, away: true, dead: 1, fallen: false, crouched: false, aiming: false, grounded: true, reloading: false, sprinting: false, sinceShot: 9, flash: 0, heard: [] }); clothe(list.at(-1), 0); p.body.add(list.at(-1).meter.group);
  }
  function remove(peer) {
    const i = list.findIndex(o => o.id === peer.id); if (i < 0) return; const [o] = list.splice(i, 1);
    scene.remove(o.p.body); dropTag(o); o.p.body.remove(o.meter.group); o.meter.group.children.forEach(s => s.material.dispose()); spare.push(o.p);
  }
  const dropTag = o => { if (o.tag) { o.p.body.remove(o.tag); o.tag.material.map.dispose(); o.tag.material.dispose(); o.tag = null; } };
  const wound = (o, amount) => { o.guess = Math.max(0, Math.min(o.health, o.guess) - amount); o.guessed = performance.now() + 600; };
  const find = id => list.find(o => o.id === id);

  // ---- 28 bytes say where a player is
  const out = new DataView(new ArrayBuffer(28));
  function pack(s) {
    out.setUint8(0, 1); out.setUint8(1, (s.away && 1) | (s.dead && 2) | (s.crouched && 4) | (s.aiming && 8) | (s.grounded && 16) | (s.reloading && 32) | (s.sprinting && 64) | (s.safe && 128));
    out.setFloat32(2, s.x); out.setFloat32(6, s.y); out.setFloat32(10, s.z);
    out.setInt16(14, wrap(s.yaw) * 10000); out.setInt16(16, s.pitch * 10000);
    out.setUint8(18, Math.ceil(s.health)); out.setUint8(19, s.downs); out.setUint8(20, s.deaths); out.setUint8(21, s.round); const worn = folded(s.outfit); out.setUint8(22, s.gun | worn >> 8 << 2); out.setUint8(23, worn & 255);
    out.setUint32(24, performance.now()); return out.buffer;
  }
  function state(peer, v) {
    const o = find(peer.id); if (!o || v.byteLength !== 28) return;
    const now = performance.now(), t = v.getUint32(24), x = v.getFloat32(2), y = v.getFloat32(6), z = v.getFloat32(10);
    if (![t, x, y, z].every(Number.isFinite) || Math.abs(x) > 60 || Math.abs(z) > 60 || Math.abs(y) > 60) return;
    const last = o.samples[o.samples.length - 1]; if (last && t <= last.t && last.t - t < 10000) return; // arrived late: newer news is already here
    // The quickest message shows how far apart the two clocks are. How much the rest vary sets how far behind to draw.
    const d = now - t; if (o.offset === null || Math.abs(d - o.offset) > 5000) { o.offset = d; o.samples.length = 0; } else o.offset = d < o.offset ? d : o.offset + (d - o.offset) * 0.002;
    o.jitter += (Math.min(300, d - o.offset) - o.jitter) * 0.06;
    const f = v.getUint8(1), s = { t, x, y, z, yaw: v.getInt16(14) / 10000, pitch: v.getInt16(16) / 10000 };
    const back = o.away || o.fallen, away = !!(f & 1), dead = !!(f & 2);
    if ((back && !away && !dead) || (last && Math.hypot(x - last.x, z - last.z) > 6)) o.samples.length = 0; // came back somewhere else: appear there, do not glide
    if (last && o.samples.length && !dead) o.gap += (Math.min(700, t - last.t) - o.gap) * 0.08;
    if (!(dead && o.fallen)) o.samples.push(s); if (o.samples.length > 30) o.samples.shift();
    Object.assign(o, { away, fallen: dead, crouched: !!(f & 4), aiming: !!(f & 8), grounded: !!(f & 16), reloading: !!(f & 32), sprinting: !!(f & 64), safe: !!(f & 128), gun: Math.min(2, v.getUint8(22) & 3), health: v.getUint8(18), downs: v.getUint8(19), deaths: v.getUint8(20), round: v.getUint8(21), lastSeen: now }); clothe(o, v.getUint8(22) >> 2 << 8 | v.getUint8(23));
  }
  function update(dt, camera) {
    const now = performance.now();
    for (const o of list) {
      const shown = !o.away && now - o.lastSeen < 3000 && o.samples.length > 0;
      o.dead = shown && !o.fallen ? 0 : 1; o.p.body.visible = shown; if (!shown) continue; // dead means: shots pass through
      const want = Math.min(700, Math.max(45, o.gap * 1.4 + o.jitter * 2)); o.delay += (want - o.delay) * Math.min(1, dt * 2);
      const at = now - o.offset - o.delay, S = o.samples; let i = S.length - 1; while (i > 0 && S[i].t > at) i--;
      const a = S[i], b = S[i + 1], ox = o.x, oy = o.y, oz = o.z;
      if (b) {
        const q = Math.max(0, Math.min(1, (at - a.t) / (b.t - a.t)));
        o.x = a.x + (b.x - a.x) * q; o.y = a.y + (b.y - a.y) * q; o.z = a.z + (b.z - a.z) * q; o.yaw = a.yaw + wrap(b.yaw - a.yaw) * q; o.pitch = a.pitch + (b.pitch - a.pitch) * q;
        if (i > 2) S.splice(0, i - 2);
      } else { // nothing newer yet: carry on the same way for a moment
        const c = S[i - 1], ahead = Math.max(0, Math.min(120, at - a.t)), q = c && a.t - c.t < 400 ? ahead / (a.t - c.t) : 0;
        o.x = a.x + (c ? a.x - c.x : 0) * q; o.y = a.y; o.z = a.z + (c ? a.z - c.z : 0) * q; o.yaw = a.yaw; o.pitch = a.pitch;
      }
      if (dt > 0) { const e = Math.min(1, dt * 14), far = Math.hypot(o.x - ox, o.z - oz) > 2; o.vx += ((far ? 0 : (o.x - ox) / dt) - o.vx) * e; o.vz += ((far ? 0 : (o.z - oz) / dt) - o.vz) * e; o.vy += ((far || o.grounded ? 0 : (o.y - oy) / dt) - o.vy) * e; }
      o.k += ((o.crouched ? 1.15 / 1.8 : 1) - o.k) * Math.min(1, dt * 14); o.sinceShot += dt; o.flash = Math.max(0, o.flash - dt);
      walk(o, dt);
      const name = WORDS.tidy(o.peer.name); if (o.tagName !== name || !o.tag) { dropTag(o); o.tag = tag(o.tagName = name); o.p.body.add(o.tag); }
      // health above the head. A hit of yours shows at once, before their answer is back.
      const far = Math.hypot(o.x - camera.position.x, o.z - camera.position.z); if (now > o.guessed) o.guess = o.health;
      o.meter.group.visible = o.tag.visible = !o.fallen; o.meter.group.position.y = 0.17 + 1.8 * o.k + o.p.tall; o.meter.set(Math.min(o.health, o.guess) / FULL); o.meter.size(far); o.tag.scale.set(1.5, 0.28, 1).multiplyScalar(o.meter.group.scale.x); o.tag.position.y = o.meter.group.position.y + 0.21 * o.meter.group.scale.x;
    }
  }
  return { list, add, remove, find, wound, pack, state, update };
};
