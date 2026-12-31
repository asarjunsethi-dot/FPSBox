// The home screen: your character on a round stand in the arena. Drag to spin it.
// It borrows the real player model, and the game puts the model back by itself on the first frame of play.
const HOME = ({ sun, scene, camera, renderer, ink, paint, me, held: inHand, take, items, outfit, wear }) => {
  const $ = id => document.getElementById(id), ease = (rate, dt) => 1 - Math.exp(-rate * dt), FULL = Math.PI * 2;
  const SPOT = { x: 0, y: 0.14, z: 23.5 }, EYE = { y: 1.45, z: 29.4 }; // where the character stands, and where it is seen from
  const FRONT = -2.75, WHOLE = { turn: null, height: 0.92, zoom: 1 };
  const HAZE = [7, 36], haze = ink.shared.haze.value, CLEAR = haze.toArray(); // pale haze behind the character, so it stands out
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const stand = new THREE.Group(); stand.position.set(SPOT.x, 0, SPOT.z); scene.add(stand);
  const disc = (r, h, y, color) => { // a soft edged disc, with its pencil line
    const m = new THREE.Mesh(WORLD.merge([{ geo: new THREE.CylinderGeometry(r, r, h, 48).toNonIndexed(), color }]), paint), uv = m.geometry.attributes.uv, p = m.geometry.attributes.position, n = m.geometry.attributes.normal;
    for (let i = 0; i < p.count; i++) if (n.getY(i) > 0.5) uv.setXY(i, p.getX(i), p.getZ(i)); else uv.setXY(i, uv.getX(i) * 6 * r, p.getY(i));
    m.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48), ink.outline)); m.position.y = y; m.castShadow = m.receiveShadow = true; stand.add(m);
  };
  disc(0.92, 0.08, 0.04, LOOK.accent); disc(0.84, 0.14, 0.07, 0xffffff);

  // On this screen the whole shadow picture is spent on the character, which is seen up close.
  const WIDE = { at: sun.position.clone(), size: sun.shadow.camera.right };
  const light = near => {
    const s = near ? 7 : WIDE.size; sun.position.copy(WIDE.at); sun.target.position.set(0, 0, 0);
    if (near) { sun.position.x += SPOT.x; sun.position.z += SPOT.z; sun.target.position.set(SPOT.x, 0, SPOT.z); }
    sun.target.updateMatrixWorld(); Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s }); sun.shadow.camera.updateProjectionMatrix();
  };

  let angle = FRONT, speed = 0, goal = null, hold = null, view = WHOLE, height = WHOLE.height, zoom = 1, lift = null, odd = false;

  // ---- weapon rows, each with a picture taken from the real model
  const picture = parts => {
    const w = 276, h = 168, set = new THREE.Scene(), mesh = new THREE.Mesh(ink.blocks(parts), paint); mesh.add(new THREE.Mesh(mesh.geometry, ink.outline)); set.add(mesh);
    const box = new THREE.Box3().setFromObject(mesh), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 5, 1); set.add(sun, new THREE.HemisphereLight(0xffffff, 0x85878a, 1.7));
    const half = Math.max(size.z / 2 * 1.12, size.y / 2 * 1.25 * w / h), cam = new THREE.OrthographicCamera(-half, half, half * h / w, -half * h / w, 0.1, 10);
    cam.position.copy(mid).add(new THREE.Vector3(3, 1.1, 1)); cam.lookAt(mid);
    const target = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), data = new Uint8Array(w * h * 4), { res, thick } = ink.shared, was = [res.value.x, res.value.y, thick.value];
    const alpha = renderer.getClearAlpha(); ink.resize(w, h, 1); renderer.setClearAlpha(0); renderer.setRenderTarget(target); renderer.clear(); renderer.render(set, cam);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, data); renderer.setRenderTarget(null); renderer.setClearAlpha(alpha); ink.resize(...was); target.dispose(); mesh.geometry.dispose();
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.setAttribute("aria-hidden", "true");
    const g = c.getContext("2d"), img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // rows arrive bottom first, with alpha already multiplied in
      const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4, a = data[i + 3];
      for (let k = 0; k < 3; k++) img.data[o + k] = a ? Math.min(255, 255 * data[i + k] / a) : 0;
      img.data[o + 3] = a;
    }
    g.putImageData(img, 0, 0); return c;
  };
  const el = (tag, text = "", name = "") => { const e = document.createElement(tag); e.textContent = text; if (name) e.className = name; return e; };
  const cards = items.map((item, n) => {
    const b = el("button", "", "item"), stats = el("span", "", "stats"), state = el("em"); b.type = "button";
    stats.append(...Object.entries(item.stats).flatMap(([k, v]) => [el("span", k), el("i", v)])); b.append(picture(item.parts), el("b", item.name), el("span", item.about), stats, state); $("kit").append(b);
    b.addEventListener("click", () => { take(n); mine(); }); return { b, state };
  });
  const mine = () => cards.forEach((c, n) => { const on = n === inHand(); c.b.setAttribute("aria-pressed", on); c.state.textContent = on ? "In your hands" : ""; });
  const turnTo = to => { speed = 0; goal = angle + Math.atan2(Math.sin(to - angle), Math.cos(to - angle)); }; // the short way round

  // ---- the icons on the left: settings, shop and weapons are windows of their own, clothes lie beside the character
  const windows = [["gear", "settings"], ["to-shop", "shop"], ["to-kit", "weapons"]].map(([icon, id]) => {
    const w = $(id); $(icon).addEventListener("click", () => { mine(); w.showModal(); }); w.querySelector(".shut").addEventListener("click", () => w.close());
    let down = null; w.addEventListener("pointerdown", e => { down = e.target; }); w.addEventListener("click", e => { if (e.target === w && down === w && outside(w, e)) w.close(); }); return w; // a click beside the sheet closes it
  });
  const outside = (w, e) => { const r = w.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  const FACE = { turn: FRONT - 0.15, height: 1.08, zoom: 0.86 };
  function dressing(on, move = true) { $("wear").hidden = !on; $("to-wear").setAttribute("aria-expanded", on); view = on ? FACE : WHOLE; if (move) turnTo(view.turn ?? FRONT); }
  $("to-wear").addEventListener("click", () => dressing($("wear").hidden));

  // ---- clothes
  const css = n => "#" + n.toString(16).padStart(6, "0"), chosen = [];
  function choice(kind, title, options) {
    const row = document.createElement("div"), label = document.createElement("h3"), set = document.createElement("div"); row.className = "pick"; label.textContent = title; label.id = "wear-" + kind; set.setAttribute("role", "group"); set.setAttribute("aria-labelledby", label.id);
    set.append(...options.map((o, n) => { const b = document.createElement("button"); b.type = "button"; if (o.color) { b.className = "dot"; b.style.setProperty("--c", o.color); b.setAttribute("aria-label", o.name); b.title = o.name; } else b.textContent = o.name;
      b.addEventListener("click", () => { wear(kind, n); mark(); }); chosen.push(() => b.setAttribute("aria-pressed", outfit[kind] === n)); return b; }));
    row.append(label, set); $("wear").append(row);
  }
  const mark = () => chosen.forEach(f => f());
  choice("shirt", "Shirt", [{ name: "White. Others see you in a colour of their own", color: "#ffffff" }, ...["Blue", "Green", "Purple", "Yellow", "Pink", "Orange", "Red", "Teal"].map((name, i) => ({ name, color: css(LOOK.players[i]) }))]);
  choice("trousers", "Trousers", ["White", "Grey", "Navy", "Brown", "Olive"].map((name, i) => ({ name, color: css(LOOK.trousers[i]) })));
  choice("hat", "Hat", LOOK.hats); choice("face", "Face", LOOK.faces); mark();

  // ---- spinning
  const spin = $("spin");
  const touched = () => { goal = null; };
  spin.addEventListener("pointerdown", e => { if (e.button) return; hold = { id: e.pointerId, x: e.clientX, at: e.timeStamp }; speed = 0; goal = null; spin.setPointerCapture(e.pointerId); });
  spin.addEventListener("pointermove", e => {
    if (hold?.id !== e.pointerId) return;
    const d = (e.clientX - hold.x) * 0.011, t = Math.max(0.004, (e.timeStamp - hold.at) / 1000); if (!d) return;
    touched(); angle += d; speed += (d / t - speed) * 0.5; hold.x = e.clientX; hold.at = e.timeStamp;
  });
  const drop = e => { if (hold?.id !== e.pointerId) return; if (e.timeStamp - hold.at > 80 || still.matches) speed = 0; speed = Math.max(-14, Math.min(14, speed)); hold = null; };
  for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) spin.addEventListener(n, drop);
  spin.addEventListener("dblclick", () => dressing(false));
  spin.addEventListener("keydown", e => {
    const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.code]; if (!way && e.code !== "Home") return;
    e.preventDefault(); const from = goal ?? angle; touched(); speed = 0; goal = way ? from + way * Math.PI / 8 : from + Math.atan2(Math.sin(FRONT - from), Math.cos(FRONT - from));
  });

  // ---- drawing
  const pane = $("pane"), narrow = () => pane.offsetWidth > innerWidth * 0.9; // on narrow screens the pane lies along the bottom
  const footSize = () => Math.min(pane.offsetHeight, innerHeight * 0.62);
  function frame(dt) { // keep the character in the middle of the space the pane leaves free
    const w = innerWidth, h = innerHeight, tall = narrow(), top = tall ? 84 : 0, side = tall ? 0 : pane.offsetWidth, foot = tall ? footSize() : 0;
    lift = lift === null || still.matches ? foot : lift + (foot - lift) * ease(9, dt); if (Math.abs(foot - lift) < 0.5) lift = foot;
    const room = Math.max(h * 0.3, h - lift - top), half = Math.max(1.27 * zoom * h / room, 1.12 * h / (w - side)); // half the height in view, wide enough for the rifle
    camera.position.set(SPOT.x, EYE.y, EYE.z); camera.rotation.set(Math.atan2(height + SPOT.y - EYE.y, EYE.z - SPOT.z), 0, 0);
    camera.fov = 2 * Math.atan(half / (EYE.z - SPOT.z)) * 180 / Math.PI; camera.aspect = w / Math.max(1, h);
    camera.setViewOffset(w, h, side / 2, h / 2 - top - room / 2, w, h); // also updates the lens
  }
  const m = me.motion, rest = () => { m.clear(); Object.assign(m, { grounded: 1, wasGrounded: 1, sinceShot: 9, lastShot: 9, gun: inHand(), wasGun: inHand() }); };
  let due = 0;
  function pose() { // the same moves as in play, at ease
    m.posing = 1; m.gun = inHand(); m.facing = m.yaw = angle; m.aiming = 0; me.body.visible = true; stand.rotation.y = angle;
    if (still.matches) for (let i = 0; i < 90; i++) me.step(1 / 60, SPOT.x, SPOT.y, SPOT.z); else me.step(Math.min(0.05, due), SPOT.x, SPOT.y, SPOT.z);
    if (still.matches) m.time = 0; due = 0;
  }
  return {
    enter() {
      rest();
      stand.visible = true; light(true); haze.set(...HAZE); lift = null; angle = FRONT; speed = 0; goal = hold = null; dressing(false, false); mine(); height = view.height; zoom = 1;
    },
    leave() { rest(); stand.visible = false; light(false); haze.set(...CLEAR); hold = null; windows.forEach(w => w.close()); camera.clearViewOffset(); },
    // Returns true when the picture has changed.
    update(dt, forced) {
      if (!forced && windows.some(w => w.open)) return false; // rest behind an open window
      const before = angle, q = still.matches ? 1 : ease(9, dt);
      if (goal !== null) { angle += (goal - angle) * q; if (Math.abs(goal - angle) < 0.002) { angle = goal; goal = null; } }
      else if (!hold) { angle += speed * dt; speed *= 1 - ease(2.6, dt); if (Math.abs(speed) < 0.02) speed = 0; }
      const dh = view.height - height, dz = view.zoom - zoom; height += dh * q; zoom += dz * q; due += dt;
      const busy = angle !== before || Math.abs(dh) + Math.abs(dz) > 0.001 || (lift !== null && narrow() && Math.abs(lift - footSize()) > 0.5);
      odd = !odd; if (!busy && !forced && (still.matches || odd)) return false; // breathing needs only half the frames
      const shown = Math.round((((angle - FRONT) % FULL + FULL) % FULL) * 180 / Math.PI) % 360;
      if (spin.ariaValueNow !== String(shown)) spin.setAttribute("aria-valuenow", shown);
      pose(); frame(dt); return true;
    },
  };
};
