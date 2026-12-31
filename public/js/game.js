// the lettering has to be there before names are drawn; a slow line only waits two seconds for it
const LETTERS = Promise.race([Promise.all(["700 20px Sketch", "20px Hand"].map(f => document.fonts.load(f))), new Promise(ok => setTimeout(ok, 2000))]).catch(() => {});
Promise.all([CORE.start(), LETTERS]).then(() => {
const T = TUNING, $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- scene, all drawn in pencil: see ink.js
// Shadows were half the cost of every pixel. Four samples, blended, look nearly the same as the seventeen that come with the library.
{
  const c = THREE.ShaderChunk, a = c.shadowmap_pars_fragment.indexOf("#if defined( SHADOWMAP_TYPE_PCF )"), b = c.shadowmap_pars_fragment.indexOf("#elif defined( SHADOWMAP_TYPE_PCF_SOFT )");
  if (a > 0 && b > a) c.shadowmap_pars_fragment = c.shadowmap_pars_fragment.slice(0, a) + `#if defined( SHADOWMAP_TYPE_PCF )
      vec2 cell = shadowCoord.xy * shadowMapSize - 0.5, part = fract( cell ), one = 1.0 / shadowMapSize, at = ( floor( cell ) + 0.5 ) * one;
      shadow = mix( mix( texture2DCompare( shadowMap, at, shadowCoord.z ), texture2DCompare( shadowMap, at + vec2( one.x, 0.0 ), shadowCoord.z ), part.x ),
        mix( texture2DCompare( shadowMap, at + vec2( 0.0, one.y ), shadowCoord.z ), texture2DCompare( shadowMap, at + one, shadowCoord.z ), part.x ), part.y );
    ` + c.shadowmap_pars_fragment.slice(b);
}
const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true, powerPreference: "high-performance" });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const ink = INK(); ink.page(); scene.background = new THREE.Color(LOOK.paper);
scene.add(new THREE.HemisphereLight(0xffffff, 0x85878a, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(22, 40, 26); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 110 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04; scene.add(sun);
const camera = new THREE.PerspectiveCamera(T.camera.fov, 1, 0.05, 200);
camera.rotation.order = "YXZ";
WORLD.build(scene, ink);

const paint = ink.paint(), blocks = ink.blocks;
// Many copies drawn at once. Each copy keeps its own matrix and colour.
function copies(geo, material, count) {
  const m = new THREE.InstancedMesh(geo, material, count);
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m;
}
const pose = new THREE.Object3D(), tint = new THREE.Color();

// ---------------------------------------------------------------- player model: soft blocks in pencil, facing negative z
// Every joint is worked out in core/motion.blood. Here a body is one shape whose corners each follow a joint, so a person costs a single draw.
const RIFLE = [...LOOK.figure.rifle, ...LOOK.figure.clip], LIMB = ["thigh", "shin", "foot", "upper", "lower"], JOINTS = ["torso", "head", ...LIMB, ...LIMB, "rifle", "clip"], WORN = [0, 5, 10]; // rivals wear their colour on the chest and sleeves
const figure = (() => {
  const parts = [], joint = []; JOINTS.forEach((name, j) => LOOK.figure[name].forEach(b => { const p = ink.soft(b); parts.push(p); joint.push(...Array(p.geo.attributes.position.count).fill(j)); }));
  const g = WORLD.merge(parts); g.joint = joint; g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(joint.flatMap(j => [j, 0, 0, 0]), 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(joint.flatMap(() => [1, 0, 0, 0]), 4)); return g;
})();
const starShape = WORLD.merge([0, Math.PI / 2].map(a => ({ geo: new THREE.PlaneGeometry(0.42, 0.42).toNonIndexed().rotateY(a), color: 0 }))), starPaint = ink.star(), AT_MUZZLE = new THREE.Matrix4().makeTranslation(0, 0.02, -0.6);
function person(colored) {
  const body = new THREE.Group(), motion = CORE.body(); let shape = figure, skin = paint; Object.assign(motion, { grounded: 1, wasGrounded: 1, sinceShot: 9, lastShot: 9 });
  if (colored) { shape = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(figure.attributes)) shape.setAttribute(n, n === "color" ? a.clone() : a); shape.setIndex(figure.index); skin = paint.clone(); skin.onBeforeCompile = paint.onBeforeCompile; skin.customProgramCacheKey = paint.customProgramCacheKey; }
  const bones = new THREE.Skeleton(JOINTS.map(() => new THREE.Bone()), JOINTS.map(() => new THREE.Matrix4()));
  bones.update = () => { bones.boneMatrices.set(motion.joints()); if (bones.boneTexture) bones.boneTexture.needsUpdate = true; };
  for (const m of [new THREE.SkinnedMesh(shape, skin), new THREE.SkinnedMesh(shape, ink.outline)]) { m.bindMode = "detached"; m.bind(bones, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 2.2); m.castShadow = m.receiveShadow = m.material === skin; body.add(m); }
  const muzzle = new THREE.Object3D(); muzzle.matrixAutoUpdate = false; body.add(muzzle);
  const flash = new THREE.Mesh(starShape, starPaint); flash.visible = false; muzzle.add(flash);
  const color = new THREE.Color(), dye = hex => { color.setHex(hex); const c = shape.attributes.color; figure.joint.forEach((j, i) => { if (WORN.includes(j)) c.setXYZ(i, color.r, color.g, color.b); }); c.needsUpdate = true; };
  const step = (dt, x, y, z) => { // one frame: Blood moves the joints, this puts the body in its place
    motion.step(dt); body.position.set(x, y, z); body.rotation.y = motion.facing; muzzle.matrix.fromArray(motion.joints(), 12 * 16).multiply(AT_MUZZLE); muzzle.matrixWorldNeedsUpdate = true;
    const lit = motion.sinceShot < 0.045; if (lit && !flash.visible) { flash.rotation.z = Math.random() * 6; flash.scale.setScalar(0.8 + Math.random() * 0.5); } flash.visible = lit;
  };
  return { body, motion, muzzle, flash, step, dye, shirt: { color, emissive: skin.emissive } };
}
const me = person(false), { body, muzzle, flash } = me; scene.add(body);
const others = OTHERS({ scene, person, walk: walkOther, ink });

// ---------------------------------------------------------------- targets
const targetMesh = copies(blocks(LOOK.dummy), paint, CORE.targets.length), targetLine = copies(targetMesh.geometry, ink.outline, CORE.targets.length);
targetLine.instanceMatrix = targetMesh.instanceMatrix; // the outline moves with it
targetMesh.castShadow = targetMesh.receiveShadow = true;
const targets = CORE.targets.map((t, i) => {
  targetMesh.setColorAt(i, tint.setRGB(1, 1, 1));
  return { ...t, i, move: Object.assign(CORE.dummy(), { homeX: t.x, x: t.x, y: t.y, z: t.z, patrol: t.patrol, phase: i, grow: 1 }), health: T.target.health, dead: 0, flash: 0, lit: false, k: 1 };
});

// ---------------------------------------------------------------- state
// The player, view and rifle live in the Blood core's memory; these read and write it in place.
const player = Object.assign(CORE.player, { pos: CORE.link(V(), { x: "px", y: "py", z: "pz" }), vel: CORE.link(V(), { x: "vx", y: "vy", z: "vz" }), height: T.player.standHeight, grounded: true });
const look = Object.assign(CORE.look, { pitch: -0.05, side: 1, dist: T.camera.distance, shoulder: T.camera.shoulder, reach: T.camera.shoulder, fov: T.camera.fov, pivotY: T.camera.standPivot, speed: 1 });
const rifle = Object.assign(CORE.rifle, { ammo: T.rifle.magazine, sinceShot: 9 });
const score = CORE.score;
const input = { keys: new Set(), fire: false, aim: false, crouch: false };
let playing = false;
// Online: you decide what happened to you, everyone else reports theirs.
// Health, scores and rounds are counted in core/match.blood. Alone in an arena, you practise on the targets until someone comes.
const online = Object.assign(CORE.online, { on: false, wait: 0, arena: 0, paused: 0, retry: 0, told: false }), versus = () => online.on && others.list.length > 0;
const foes = () => versus() ? others.list : targets;

function respawn(s = versus() ? openSpawn() : SPAWNS[0]) {
  player.pos.set(s.x, s.y, s.z); player.vel.set(0, 0, 0);
  player.grounded = true; player.stepLag = 0; me.motion.facing = look.yaw = s.yaw; me.motion.gait = me.motion.pace = 0; look.pitch = -0.05; look.settle = look.settleYaw = look.kick = look.kickYaw = look.turn = look.tilt = 0; look.x = s.x; look.z = s.z;
}

// ---------------------------------------------------------------- movement and camera
// The rules are in core/game.blood. This passes on the keys and shows the result.
const NO_KEYS = new Set();
function move(dt) {
  const k = online.dead > 0 ? NO_KEYS : input.keys, on = (a, b) => k.has(a) || k.has(b) ? 1 : 0;
  CORE.set({ forward: on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown"), sideways: on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft"), want_sprint: on("ShiftLeft", "ShiftRight"),
    want_crouch: input.crouch, want_aim: input.aim, want_fire: input.fire && online.dead <= 0, solid_targets: !versus() });
  CORE.move(foes(), dt);
  if (player.pos.y < -20) respawn();
  camera.position.set(CORE.get("eye_x"), CORE.get("eye_y"), CORE.get("eye_z")); camera.rotation.set(look.pitch, look.yaw, 0);
  if (Math.abs(camera.fov - look.fov) > 0.01) { camera.fov = look.fov; camera.updateProjectionMatrix(); }
  body.visible = look.dist > 0.75;
}
const viewDir = (yaw, pitch, to) => to.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

// ---------------------------------------------------------------- shooting
const shotDir = V(), tip = V(), result = { hit: null, end: V(), obstructed: false }, struck = { point: V(), normal: V(), target: null, head: false };
function landing(list) { // read the answer to the last shot or trace
  const n = CORE.get("struck");
  result.end.set(CORE.get("end_x"), CORE.get("end_y"), CORE.get("end_z")); result.obstructed = !!CORE.get("obstructed");
  struck.point.copy(result.end); struck.normal.set(CORE.get("nx"), CORE.get("ny"), CORE.get("nz"));
  struck.target = n >= 0 ? list[n] : null; struck.head = !!CORE.get("head"); result.hit = n > -2 ? struck : null; return result;
}
function trace(line) { const list = foes(); CORE.trace(list, line); return landing(list); }
function updateRifle(dt) {
  if (online.dead > 0) rifle.click = 0;
  const list = foes(), before = rifle.reload; CORE.fire(list, dt);
  if (before > 0 && rifle.reload <= 0) sound.reloaded(); else if (before <= 0 && rifle.reload > 0) sound.reload();
  if (CORE.get("fired")) showShot(landing(list));
}
function reload() { if (CORE.reload()) sound.reload(); }
function showShot({ hit, end }) {
  CORE.match.fired();
  if (hit) {
    if (hit.target) damage(hit.target, hit.head); else leaveMark(hit);
    burst(hit.point, hit.normal, hit.target ? (hit.head ? RED : LOOK.accent) : LOOK.ink);
  }
  body.rotation.y = me.motion.facing = look.yaw; body.updateMatrixWorld(true); casing();
  drawTracer(muzzle.getWorldPosition(tip), end);
  sound.shot(rifle.ammo);
  if (versus()) { SHOT.setFloat32(1, end.x); SHOT.setFloat32(5, end.y); SHOT.setFloat32(9, end.z); SHOT.setUint8(13, hit ? 1 : 0); NET.direct(SHOT.buffer); }
}
const SHOT = new DataView(new ArrayBuffer(14)); SHOT.setUint8(0, 4);
function damage(t, isHead) {
  if (versus()) { // tell the player who was hit; they answer if it put them down
    if (!CORE.match.landed()) return;
    t.flash = 0.08; marker.life = 0.16; marker.kind = isHead ? "head" : "body"; sound.hit(isHead, false);
    NET.tell(t.peer, { k: "hit", h: isHead ? 1 : 0, r: online.round }); return;
  }
  t.flash = 0.08; t.move.struck = isHead ? 2 : 1; t.health = CORE.practiceHit(t.health, isHead);
  const down = t.health <= 0;
  if (down) { t.dead = T.target.respawnTime; }
  marker.life = down ? 0.35 : 0.16; marker.kind = down ? "down" : isHead ? "head" : "body";
  sound.hit(isHead, down);
}
const RED = 0xd23c28, marker = { life: 0, kind: "" };

// tracers, sparks and bullet marks are recycled, never created mid game
const tracers = (() => {
  const geo = new THREE.BoxGeometry(0.022, 0.022, 1), mat = new THREE.MeshBasicMaterial({ color: LOOK.ink, transparent: true, opacity: 0.7 });
  return Array.from({ length: 12 }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return { m, from: V(), dir: V(), length: 0, travelled: 0 }; });
})();
let nextTracer = 0;
function drawTracer(a, b) {
  const t = tracers[nextTracer++ % tracers.length];
  t.from.copy(a); t.dir.copy(b).sub(a); t.length = t.dir.length(); t.dir.divideScalar(t.length || 1); t.travelled = 0;
  t.m.position.copy(a); t.m.lookAt(b); t.m.visible = t.length > 0.5;
}
function updateTracers(dt) {
  for (const t of tracers) if (t.m.visible) {
    t.travelled += T.rifle.tracerSpeed * dt;
    const front = Math.min(t.length, t.travelled), tail = Math.max(0, t.travelled - T.rifle.tracerLength);
    if (tail >= t.length) { t.m.visible = false; continue; }
    t.m.position.copy(t.from).addScaledVector(t.dir, (front + tail) / 2); t.m.scale.z = Math.max(0.01, front - tail);
  }
}
const marks = copies(new THREE.PlaneGeometry(0.2, 0.2), ink.scribble(), 60);
marks.count = 0; let nextMark = 0;
function leaveMark(hit) {
  pose.position.copy(hit.point).addScaledVector(hit.normal, 0.006); pose.scale.setScalar(1);
  pose.lookAt(tip.copy(pose.position).add(hit.normal)); pose.updateMatrix();
  const i = nextMark++ % 60; marks.setMatrixAt(i, pose.matrix); marks.count = Math.min(60, nextMark); marks.instanceMatrix.needsUpdate = true;
}
const SPARKS = 72, sparkMesh = copies(new THREE.BoxGeometry(0.02, 0.075, 0.02), new THREE.MeshBasicMaterial(), SPARKS);
const sparks = Array.from({ length: SPARKS }, (_, i) => { sparkMesh.setColorAt(i, tint.setRGB(1, 1, 1)); return { pos: V(), vel: V(), life: 0 }; });
sparkMesh.visible = false; let nextSpark = 0;
function burst(point, normal, color) {
  tint.setHex(color);
  for (let k = 0; k < 6; k++) {
    const i = nextSpark++ % SPARKS, s = sparks[i], j = () => (Math.random() - 0.5) * 3;
    s.pos.copy(point); s.vel.copy(normal).multiplyScalar(1.5 + Math.random() * 2); s.vel.x += j(); s.vel.y += j() + 1; s.vel.z += j();
    s.life = 0.2 + Math.random() * 0.15; sparkMesh.setColorAt(i, tint);
  }
  sparkMesh.instanceColor.needsUpdate = true; sparkMesh.visible = true;
}
// the empty case hops out of the rifle to the right
const out = V();
function casing() {
  const i = nextSpark++ % SPARKS, s = sparks[i], j = () => Math.random() - 0.5; out.setFromMatrixColumn(body.matrixWorld, 0); muzzle.localToWorld(s.pos.set(0.04, 0.06, 0.6));
  s.vel.copy(out).multiplyScalar(1.8 + j()); s.vel.y += 2.2 + j(); s.vel.z += j(); s.life = 0.42; sparkMesh.setColorAt(i, tint.setHex(LOOK.accent)); sparkMesh.instanceColor.needsUpdate = true; sparkMesh.visible = true;
}
function updateSparks(dt) {
  if (!sparkMesh.visible) return;
  let alive = false;
  sparks.forEach((s, i) => {
    if (s.life > 0) { s.life -= dt; s.vel.y -= 12 * dt; s.pos.addScaledVector(s.vel, dt); alive = true; }
    pose.position.copy(s.pos); pose.rotation.set(i * 1.7 + s.life * 14, 0, i * 2.3 + s.life * 9); pose.scale.setScalar(Math.min(1, Math.max(0, s.life) * 3.5)); // short pencil flecks pose.updateMatrix(); sparkMesh.setMatrixAt(i, pose.matrix);
  });
  sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.visible = alive;
}

function updateTargets(dt) {
  if (targetMesh.visible === versus()) targetMesh.visible = targetLine.visible = !versus();
  if (versus()) return;
  for (const t of targets) {
    if (t.dead) {
      t.dead -= dt;
      // hold a respawn while the player stands on the spot
      if (t.dead <= 0) { if (Math.hypot(player.pos.x - t.x, player.pos.z - t.z) > 1) { t.dead = 0; t.health = T.target.health; } else t.dead = 0.1; }
    }
    t.move.dead = t.dead ? 1 : 0; t.move.step(dt); t.x = t.move.x; targetMesh.instanceMatrix.array.set(t.move.joints(), t.i * 16); // it rocks, hops and topples; its hit boxes stay upright
    t.flash = Math.max(0, t.flash - dt);
    const lit = t.flash > 0;
    if (lit !== t.lit) { t.lit = lit; targetMesh.setColorAt(t.i, lit ? tint.setRGB(1.8, 3, 5) : tint.setRGB(1, 1, 1)); targetMesh.instanceColor.needsUpdate = true; }
  }
  targetMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- body animation: core/motion.blood is told what a body does, and moves it
function animate(dt) {
  const p = player, m = me.motion; m.vx = p.vel.x; m.vy = p.vel.y; m.vz = p.vel.z; m.yaw = look.yaw; m.pitch = look.pitch; m.grounded = p.grounded ? 1 : 0;
  m.squat = (T.camera.standPivot - look.pivotY) / (T.camera.standPivot - T.camera.crouchPivot); m.sprinting = p.sprinting ? 1 : 0;
  m.aiming = input.aim ? 1 : 0; m.firing = input.fire ? 1 : 0; m.sinceShot = rifle.sinceShot; m.reloading = rifle.reload > 0 ? 1 : 0; m.dead = online.dead > 0 ? 1 : 0; m.hurt = sting > 0 ? 1 : 0; sting -= dt;
  me.step(dt, p.pos.x, p.pos.y + p.stepLag, p.pos.z);
}
let sting = 0;
// The same for the other players, from what they report.
function walkOther(o, dt) {
  const m = o.p.motion; m.vx = o.vx; m.vy = o.vy; m.vz = o.vz; m.yaw = o.yaw; m.pitch = o.pitch; m.grounded = o.grounded ? 1 : 0; m.squat = clamp((1 - o.k) / (1 - T.player.crouchHeight / T.player.standHeight), 0, 1);
  m.sprinting = o.sprinting ? 1 : 0; m.aiming = o.aiming ? 1 : 0; m.sinceShot = o.sinceShot; m.reloading = o.reloading ? 1 : 0; m.dead = o.fallen ? 1 : 0; m.hurt = o.flash > 0 ? 1 : 0;
  o.p.step(dt, o.x, o.y, o.z); o.p.shirt.emissive.setHex(o.flash > 0 ? 0x884422 : 0);
}

// ---------------------------------------------------------------- sound, synthesised so there are no files
const sound = (() => {
  let ctx, noise, muted = false;
  const start = () => {
    try {
      ctx ??= new AudioContext(); ctx.resume();
      if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    } catch { ctx = null; }
  };
  const out = (vol, len, at = 0) => { const g = ctx.createGain(), t = ctx.currentTime + at; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); g.connect(ctx.destination); return g; };
  const beep = (freq, vol, len, at = 0) => { if (!ctx || muted) return; const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = freq; o.connect(out(vol, len, at)); o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + len); };
  return {
    start, set(on) { muted = !on; },
    // a sharp crack over a low thump, never quite the same twice, turning thinner as the magazine runs out
    shot(left, loud = 1) {
      if (!ctx || muted || loud < 0.02) return;
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = 0.94 + Math.random() * 0.12;
      s.buffer = noise; s.playbackRate.value = v; f.type = "lowpass"; f.frequency.setValueAtTime(5200 * v, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(500, ctx.currentTime + 0.13);
      s.connect(f); f.connect(out(0.3 * loud, 0.15)); s.start(); s.stop(ctx.currentTime + 0.16); beep(92 * v, 0.3 * loud, 0.1);
      if (left < 6) beep(1900 - left * 60, 0.05, 0.03);
    },
    hit(isHead, down) { beep(isHead ? 1500 : 950, 0.14, 0.07); if (down) { beep(700, 0.16, 0.09, 0.05); beep(1050, 0.16, 0.14, 0.11); } },
    hurt() { beep(150, 0.3, 0.12); }, fall() { beep(220, 0.3, 0.25); beep(130, 0.3, 0.4, 0.12); },
    reload() { beep(300, 0.08, 0.05); beep(240, 0.08, 0.05, 0.35); }, reloaded() { beep(420, 0.1, 0.06); },
  };
})();

// ---------------------------------------------------------------- on screen readouts
// The page is only touched when a value really changes.
const ui = Object.fromEntries(["ammo", "mag", "downs", "acc", "cross", "marker", "blocked", "gun", "life", "health", "what", "hurt"].map(id => [id, $(id)])), shown = {};
const changed = (key, value) => shown[key] !== value && (shown[key] = value, true);
const put = (id, text) => { if (changed(id, text)) ui[id].textContent = text; };
const flag = (id, name, on) => { if (changed(id + name, on)) ui[id].classList.toggle(name, on); };
const spot = V();
function drawHud(dt) {
  const loading = rifle.reload > 0;
  put("ammo", loading ? "Reloading" : String(rifle.ammo)); put("mag", loading ? "" : "/ " + T.rifle.magazine);
  if (versus()) { put("health", String(Math.ceil(online.health))); flag("life", "low", online.health <= 35); flag("hurt", "on", online.dead > 0 || online.calm < 0.25); }
  put("downs", String(versus() ? online.downs : score.downs)); put("acc", score.shots ? Math.round(100 * score.hits / score.shots) + "%" : "0%");
  flag("gun", "low", !loading && rifle.ammo <= 6);
  const px = Math.tan(CORE.spread()) / Math.tan(camera.fov * Math.PI / 360) * innerHeight / 2, gap = clamp(px, 3, 90).toFixed(1) + "px";
  if (changed("gap", gap)) ui.cross.style.setProperty("--gap", gap);
  const t = trace(viewDir(look.yaw, look.pitch, shotDir));
  flag("cross", "off", player.sprinting); flag("cross", "on", !!t.hit?.target);
  let show = t.obstructed;
  if (show) {
    spot.copy(t.end).project(camera); show = spot.z <= 1;
    const at = `translate(${((spot.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - spot.y) / 2 * innerHeight).toFixed(1)}px) rotate(45deg)`;
    if (show && changed("at", at)) ui.blocked.style.transform = at;
  }
  if (changed("show", show)) ui.blocked.hidden = !show;
  marker.life -= dt;
  if (changed("kind", marker.life > 0 ? marker.kind : "")) ui.marker.className = shown.kind;
  if (marker.life > 0) ui.marker.style.transform = `rotate(45deg) scale(${(0.8 + marker.life * 2.5).toFixed(2)})`; // pops on every hit
}

// ---------------------------------------------------------------- input
// Mouse movement is stored, then played out over the next few frames. None of it is lost.
const lookBy = (dx, dy) => {
  const k = T.camera.sensitivity * look.speed * (1 + (T.camera.aimSensitivityScale - 1) * look.aim);
  look.turn -= dx * k; look.tilt -= dy * k;
};
const letGo = () => { input.keys.clear(); input.fire = input.aim = false; rifle.click = look.turn = look.tilt = 0; };
function setPlaying(on) {
  playing = on; letGo();
  $("menu").hidden = on; $("hud").hidden = !on;
  if (on) home.leave(); else home.enter();
  online.paused = performance.now(); if (on && !online.on && $("note").textContent) { say($("note").textContent, 5); online.told = true; }
  if (versus()) { if (on) { CORE.match.resume(); respawn(); } } if (online.on) sendState();
  if (!on) { $("play").textContent = versus() ? "Back to the match" : "Resume"; match.on = false; say(""); tellRate(); }
}
// How fast the last run was drawn: a slow computer makes the view trail the mouse whatever the settings are.
const rate = { frames: 0, time: 0 };
function tellRate() {
  if (rate.frames > 60) {
    const fps = Math.round(rate.frames / rate.time);
    $("note").textContent = `Last run: ${fps} frames a second.` + (fps < 50 ? " That is slow enough to feel as lag. Close other tabs, or make this window smaller." : "");
  }
  rate.frames = rate.time = 0;
}
let everLocked = false, freeMouse = false;
const lockFailed = () => {
  if (everLocked) { $("note").textContent = "The browser needs a moment before it can take the mouse again. Click Resume once more."; return; }
  freeMouse = true; setPlaying(true); if (matchNext) startMatch(); // some embedded views refuse mouse lock: play without it
};
let matchNext = false;
function begin(matching) {
  matchNext = matching; $("settings").close(); sound.start(); $("note").textContent = ""; document.activeElement?.blur();
  if (freeMouse) { setPlaying(true); if (matching) startMatch(); return; }
  // Ordinary movement feels like the desktop. Raw input skips the computer's own acceleration, where the browser offers it.
  const plain = () => { try { const q = $("view").requestPointerLock(); q?.catch?.(lockFailed); } catch { lockFailed(); } };
  if (!raw.checked) return plain();
  try { const q = $("view").requestPointerLock({ unadjustedMovement: true }); q?.catch?.(e => e?.name === "NotSupportedError" ? plain() : lockFailed()); } catch { plain(); }
}
$("play").addEventListener("click", () => { goOnline(); begin(false); });
$("match").addEventListener("click", () => begin(true));
document.addEventListener("pointerlockchange", () => {
  const on = document.pointerLockElement === $("view"); if (on) everLocked = true; setPlaying(on);
  if (on && matchNext) startMatch(); matchNext = false;
});
document.addEventListener("mousemove", e => { if (!playing) return;
  if (match.on) { match.x += e.movementX; match.low = Math.min(match.low, match.x); match.high = Math.max(match.high, match.x); }
  else lookBy(e.movementX, e.movementY);
});
document.addEventListener("mousedown", e => { if (!playing) return; if (match.on) { e.preventDefault(); if (e.button === 0) endMatch(); return; } if (e.button === 0) { input.fire = true; rifle.click = T.rifle.clickBuffer; } if (e.button === 2) input.aim = true; e.preventDefault(); });
document.addEventListener("mouseup", e => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
document.addEventListener("contextmenu", e => { if (playing) e.preventDefault(); });
document.addEventListener("keydown", e => {
  if (!playing) return;
  if (e.code === "Escape" && freeMouse) return setPlaying(false);
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^(Key[A-Z]|Arrow|Space|Shift)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  input.keys.add(e.code);
  if (e.code === "Space") { if (player.crouched) input.crouch = false; else player.jumpWait = T.player.jumpBuffer; }
  if (/^(Minus|NumpadSubtract)$/.test(e.code)) say("Mouse speed " + setSpeed(look.speed - 0.1), 1.5);
  if (/^(Equal|NumpadAdd)$/.test(e.code)) say("Mouse speed " + setSpeed(look.speed + 0.1), 1.5);
  if (e.code === "KeyC") input.crouch = !input.crouch;
  if (e.code.startsWith("Shift")) input.crouch = false;
  if (e.code === "KeyQ") look.side *= -1;
  if (e.code === "KeyR") reload();
  if (e.code === "KeyM") { hear.checked = !hear.checked; setSound(); say(hear.checked ? "Sound on" : "Sound off", 1.5); }
  if (e.code === "KeyT" && !versus()) respawn();
});
document.addEventListener("keyup", e => input.keys.delete(e.code));
addEventListener("blur", () => { if (freeMouse && playing) setPlaying(false); else letGo(); });
// The recommended values are the ones written in the page. These names are new so that older saved values do not hide them.
const sliders = [["sens", "shooter-mouse-3", v => look.speed = v], ["smooth", "shooter-smoothing-4", v => look.smooth = v]].map(([id, key, use]) => {
  const field = $(id), read = () => { use(Number(field.value)); $(id + "val").textContent = Number(field.value); }, save = () => { try { localStorage.setItem(key, field.value); } catch {} };
  try { const s = localStorage.getItem(key); if (s !== null) field.value = s; } catch {}
  read(); field.addEventListener("input", read); field.addEventListener("change", save);
  return value => { field.value = value ?? field.defaultValue; read(); save(); };
});
const raw = $("raw");
try { raw.checked = localStorage.getItem("shooter-raw") === "1"; } catch {}
const saveRaw = () => { try { localStorage.setItem("shooter-raw", raw.checked ? "1" : "0"); } catch {} };
raw.addEventListener("change", saveRaw);
$("best").addEventListener("click", () => { sliders.forEach(set => set()); raw.checked = false; saveRaw(); });

const hear = $("sound"), setSound = () => { sound.set(hear.checked); try { localStorage.setItem("shooter-sound", hear.checked ? "1" : "0"); } catch {} };
try { hear.checked = localStorage.getItem("shooter-sound") !== "0"; } catch {}
sound.set(hear.checked); hear.addEventListener("change", setSound);

// a short message over the game
let tipTimer = 0;
function say(text, seconds) { clearTimeout(tipTimer); $("tip").textContent = text; $("tip").hidden = !text; if (seconds) tipTimer = setTimeout(() => $("tip").hidden = true, seconds * 1000); }
const setSpeed = v => { sliders[0](clamp(v, 0.2, 4)); return look.speed.toFixed(2); };

// Matching: one comfortable swipe of the mouse becomes half a turn, whatever mouse it is.
const match = { on: false, x: 0, low: 0, high: 0 };
const ASK = "Slide your mouse from left to right once, as far as is comfortable. Then click.";
function startMatch() { Object.assign(match, { on: true, x: 0, low: 0, high: 0 }); say(ASK); }
function endMatch() {
  const swipe = match.high - match.low;
  if (swipe < 150) { Object.assign(match, { x: 0, low: 0, high: 0 }); say("That was too short to measure. " + ASK); return; }
  match.on = false;
  say(`Mouse matched. Speed is ${setSpeed(Math.PI / (swipe * T.camera.sensitivity))}. Press - or = to fine tune.`, 5);
}

// ---------------------------------------------------------------- online play
const FIRST_TO = T.versus.firstTo, ARENAS = 30, SEND = 1 / 30;
const SPAWNS = [[0, 25, 0], [-26, 22, -0.6], [26, 24, 0.6], [-27, -4, -1.57], [27, 2, 1.57], [-24, -26, -2.4], [25, -27, 2.4], [0, -28, 3.14], [13, -27, 3.14]].map(([x, z, yaw]) => ({ x, y: 0, z, yaw }));
function openSpawn() { // the spot furthest from everybody else
  let best = SPAWNS[0], most = -1;
  for (const s of SPAWNS) {
    let d = 60; for (const o of others.list) if (!o.away) d = Math.min(d, Math.hypot(o.x - s.x, o.z - s.z));
    d += Math.random() * 6; if (d > most) { most = d; best = s; }
  }
  return best;
}
const sendState = () => { if (online.on) NET.state(others.pack({ away: !playing, dead: online.dead > 0, crouched: player.crouched, aiming: input.aim, grounded: player.grounded, reloading: rifle.reload > 0, sprinting: player.sprinting, x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: look.yaw, pitch: look.pitch, health: online.health, downs: online.downs, deaths: online.deaths, round: online.round })); };
const nameOf = id => id === NET.me ? "You" : others.find(id)?.peer.name ?? "Someone";
function hurt(from, isHead) {
  const o = others.find(from), now = playing && o ? CORE.match.hurt(o.slot, isHead) : 0; if (!now) return;
  sound.hurt(); sting = 0.1; if (now < 2) return;
  player.jumpWait = 0; sound.fall(); say(`${nameOf(from)} put you down`, 2.8);
  NET.tellAll({ k: "down", by: from, h: isHead ? 1 : 0 }); sendState();
}
function onEvent(peer, e) {
  if (e.k === "hit") { if (e.r === online.round) hurt(peer.id, !!e.h); }
  else if (e.k === "down") {
    if (e.by !== NET.me) return say(`${nameOf(e.by)} put ${peer.name} down`, 2);
    const now = CORE.match.scored(); if (!now) return;
    marker.life = 0.35; marker.kind = "down"; sound.hit(!!e.h, true); say(`You put ${peer.name} down`, 2);
    if (now === 2) {
      const results = [{ downs: online.downs, deaths: online.deaths }, ...others.list.map(o => ({ downs: Math.min(o.downs, FIRST_TO - 1), deaths: o.deaths }))].map((p, i) => ({ name: "Player " + (i + 1), ...p })); // the log is public, so names stay out
      NET.tellAll({ k: "win", r: online.round }); NET.log(online.round, results); finish("You win the round");
    }
  } else if (e.k === "win" && CORE.match.lost(Number(e.r))) finish(`${peer.name} wins the round`);
  board(true);
}
function finish(text) { say(text + `. Next one starts in ${T.versus.restTime} seconds.`, 4.8); }
function freshStart() { rifle.ammo = T.rifle.magazine; rifle.reload = 0; if (playing) respawn(); board(true); }
function onState(peer, v) {
  others.state(peer, v); const o = others.find(peer.id); if (o && CORE.match.follow(o.round)) freshStart();
}
const tipOf = new THREE.Vector3(), flat = V(0, 1, 0);
function onShot(peer, v) {
  const o = others.find(peer.id); if (!o || o.dead || v.byteLength !== 14) return;
  spot.set(v.getFloat32(1), v.getFloat32(5), v.getFloat32(9)); if (![spot.x, spot.y, spot.z].every(Number.isFinite)) return;
  o.sinceShot = 0; if (!playing) return;
  o.p.body.updateMatrixWorld(true); drawTracer(o.p.muzzle.getWorldPosition(tipOf), spot); if (v.getUint8(13)) burst(spot, flat, LOOK.ink);
  sound.shot(30, 0.8 / (1 + Math.hypot(o.x - player.pos.x, o.z - player.pos.z) / 9));
}
function updateOnline(dt) {
  const o = online; if (CORE.match.live(playing, dt)) freshStart();
  others.update(dt);
  if (playing && (o.wait -= dt) <= 0) { o.wait = o.wait < -SEND ? SEND : o.wait + SEND; sendState(); }
}
// The list of players, top right. Names come from other people, so they only ever go in as text.
let boardText = "";
function board() {
  if (!versus()) { boardText = ""; return roomText(); }
  const rows = [{ name: NET.name + " (you)", downs: online.downs, ping: "" }, ...others.list.map(o => ({ name: o.peer.name, downs: o.downs, ping: o.peer.ping ? Math.round(o.peer.ping) + " ms" : "", color: "#" + o.p.shirt.color.getHexString() }))].sort((a, b) => b.downs - a.downs);
  const now = JSON.stringify(rows); if (now === boardText) return; boardText = now;
  $("board").replaceChildren(...rows.flatMap(r => [r.name, r.downs, r.ping].map((t, i) => { const c = document.createElement("span"); c.textContent = t; if (!i && r.color) c.style.borderColor = r.color; return c; })));
  roomText();
}
function roomText() {
  const n = others.list.length + 1; $("room").textContent = online.on ? (n > 1 ? `${n} players in this arena. First to ${FIRST_TO} wins.` : "Nobody else is here yet. Practise until someone joins.")
    : "Play joins whoever is online." + (NET.relay.on ? "" : " Players there can see your internet address.");
}
const nameField = $("name");
try { nameField.value = localStorage.getItem("shooter-name") ?? ""; } catch {}
nameField.addEventListener("change", () => { nameField.value = nameField.value.trim() && NET.clean(nameField.value); try { localStorage.setItem("shooter-name", nameField.value); } catch {} if (online.on) { NET.rename(nameField.value); board(); } });
function showOnline() {
  const v = versus(); $("friends").hidden = !NET.available(); $("life").hidden = $("board").hidden = !v; $("accbox").hidden = v; $("what").textContent = v ? "Players down" : "Targets down"; board();
}
// Arenas fill up in order, so people meet instead of each waiting alone. A full one sends you on to the next.
async function goOnline(arena = 1) {
  if (!NET.available() || online.on) return;
  online.on = true; online.arena = arena; online.paused = performance.now(); clearTimeout(online.retry); CORE.match.enter(1);
  const met = p => {
    others.add(p); if (others.list.length === 1) { CORE.match.resume(); freshStart(); showOnline(); }
    if (playing) say(p.name + " is here", 2); board(); sendState();
  };
  const left = p => {
    others.remove(p); if (!online.on) return;
    if (playing) say(others.list.length ? p.name + " left" : p.name + " left. Practise until someone joins.", 3);
    if (!others.list.length) { CORE.match.enter(0); showOnline(); if (!playing) redraw = true; } board();
  };
  const tick = () => { board(); if (!playing) { sendState(); if (performance.now() - online.paused > T.versus.idleLimit * 1000) offline("You were away for a while, so your place went to someone else. Press Play to join again."); } };
  const full = () => { online.on = false; if (arena < ARENAS) goOnline(arena + 1); else offline("Every arena is full. Practise for now."); };
  try { await NET.join("arena" + arena, nameField.value, { joined: met, left, state: onState, shot: onShot, event: onEvent, tick, full, failed: offline }); if (online.on) online.told = false; roomText(); }
  catch (e) { offline("Could not reach other players. Practise for now."); }
}
function offline(why = "") {
  online.on = false; NET.leave(); online.dead = 0; showOnline(); redraw = true;
  if (!playing) $("note").textContent = why; else if (!online.told) say(why, 5);
  online.told = playing; clearTimeout(online.retry); online.retry = setTimeout(() => { if (playing) goOnline(); }, 15000); // keep trying, without repeating the message
}

let redraw = true; // a paused game draws once, then rests
// Resolution drops a level when frames run slow, and comes back when there is room.
const QUALITY = { levels: [1, 0.85, 0.7, 0.55], maxPixelRatio: 1.5, slowFrame: 1 / 52, fastFrame: 1 / 58 };
const quality = { level: 0, from: 0, before: 0, frames: 0, time: 0, calm: 0, raises: 0, locked: false };
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY.maxPixelRatio) * QUALITY.levels[quality.level]); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix(); redraw = true;
  const c = $("view"); ink.resize(c.width, c.height, Math.max(0.7, c.height / 900));
}
addEventListener("resize", resize);
const setLevel = n => { quality.level = n; resize(); };
// Judge the last 45 frames. Slow: lower the resolution. If the lowest level is no faster, the graphics
// chip was not the limit (a 30 Hz screen, say), so go back to full sharpness and leave it there.
function watchQuality(gapTime) {
  const q = quality, c = QUALITY, last = c.levels.length - 1;
  if (q.locked || gapTime > 0.25) return;
  q.time += gapTime; if (++q.frames < 45) return;
  const mean = q.time / q.frames; q.frames = q.time = 0;
  if (mean > c.slowFrame) {
    q.calm = 0;
    if (q.level === 0) q.before = mean;
    if (q.level < last) setLevel(q.level + 1);
    else if (mean > q.before * 0.9) { q.locked = true; setLevel(0); }
  } else if (mean < c.fastFrame && q.level > 0 && q.raises < 2 && ++q.calm >= 8) { q.calm = 0; q.raises++; setLevel(q.level - 1); }
}

// ---------------------------------------------------------------- loop
function update(dt) {
  if (online.on) updateOnline(dt);
  move(dt); updateTargets(dt); updateRifle(dt); animate(dt); updateTracers(dt); updateSparks(dt);
  camera.updateMatrixWorld();
  drawHud(dt);
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const gapTime = (now - last) / 1000, dt = clamp(gapTime, 0, 0.05); last = now;
  if (playing) { update(dt); watchQuality(gapTime); if (gapTime < 0.25) { rate.frames++; rate.time += gapTime; } redraw = true; }
  else { if (online.on) updateOnline(dt); if (home.update(dt, redraw)) redraw = true; }
  if (redraw) { redraw = false; renderer.render(scene, camera); }
}
// Draw every effect once now, so the first shot does not stall while the graphics chip prepares it.
function warmUp() {
  const hidden = [flash, sparkMesh, ...tracers.map(t => t.m)]; marks.count = 1;
  hidden.forEach(o => o.visible = true); renderer.render(scene, camera); hidden.forEach(o => o.visible = false); marks.count = 0;
}
const r0 = T.rifle;
const home = HOME({ sun, scene, camera, renderer, ink, paint, me, items: [
  { name: "Rifle", parts: RIFLE, state: () => `${rifle.ammo} of ${r0.magazine} rounds`, about: `${r0.bodyDamage} damage, ${r0.headDamage} to the head. ${r0.shotsPerSecond} shots a second. Reloads in ${r0.reloadTime} seconds.`, turn: -1.95, height: 1.1, zoom: 0.78 },
] });
if (NET.available() && NET.relay.on) NET.findRelay(); // ask early, so Play does not wait for it
respawn(); resize(); updateTargets(0); warmUp(); home.enter();
$("play").disabled = $("match").disabled = false; $("play").textContent = "Play"; showOnline();
requestAnimationFrame(frame);
window.game = { player, look, rifle, score, targets, input, update, respawn, renderer, setPlaying, quality, trace, lookBy, camera, home, body, online, others, SPAWNS, goOnline, versus, foes }; // handle for testing in the console
try { sessionStorage.removeItem("shooter-again"); } catch {}
}).catch(e => {
  // Opened in the seconds while an update goes live, old and new files can mix. One reload cures that.
  let again = false; try { again = !sessionStorage.getItem("shooter-again"); sessionStorage.setItem("shooter-again", "1"); } catch {}
  setTimeout(() => { if (again) location.reload(); else throw e; }, again ? 1500 : 0);
});
