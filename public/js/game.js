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
Object.assign(sun.shadow.camera, { left: -66, right: 66, top: 66, bottom: -66, near: 1, far: 110 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04; scene.add(sun);
const camera = new THREE.PerspectiveCamera(T.camera.fov, 1, 0.05, 260);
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
const ARMS = LOOK.figure.arms, LIMB = ["thigh", "shin", "foot", "upper", "lower"], JOINTS = [...["torso", "head", ...LIMB, ...LIMB].map(n => LOOK.figure[n]), ...ARMS.flatMap(a => [a.body, a.clip, a.slide])], SHIRT = [0, 5, 10], LEGS = [2, 3, 7, 8];
const figure = (() => { // which: 0 always there, then weapons, hats and faces, each drawn only while worn. role: 1 takes the shirt colour, 2 the trousers.
  const parts = [], joint = [], which = [], role = [];
  const add = (list, j, tag, paint) => list.forEach(b => { const p = ink.soft(b), n = p.geo.attributes.position.count; parts.push(p); joint.push(...Array(n).fill(j)); which.push(...Array(n).fill(tag)); role.push(...Array(n).fill(paint(b))); });
  JOINTS.forEach((list, j) => add(list, j, j < 12 ? "" : "gun" + Math.floor((j - 12) / 3), () => SHIRT.includes(j) ? 1 : LEGS.includes(j) ? 2 : 0));
  for (const [kind, all] of [["hat", LOOK.hats], ["face", LOOK.faces]]) all.forEach((w, i) => add(w.parts, 1, kind + i, b => b.pencil === 0xffffff ? 1 : 0));
  const g = WORLD.merge(parts); g.role = role; g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(joint.flatMap(j => [j, 0, 0, 0]), 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(joint.flatMap(() => [1, 0, 0, 0]), 4));
  const at = Array.from(g.index.array), made = new Map(); g.wearing = (gun, hat, face) => { // the corners to draw for one outfit, worked out once
    const key = [gun, hat, face].join(); if (!made.has(key)) { const on = new Set(["", "gun" + gun, "hat" + hat, "face" + face]), keep = []; for (let i = 0; i < at.length; i += 3) if (on.has(which[at[i]])) keep.push(at[i], at[i + 1], at[i + 2]); made.set(key, new THREE.BufferAttribute(new Uint32Array(keep), 1)); } return made.get(key);
  };
  return g;
})();
const starShape = WORLD.merge([0, Math.PI / 2].map(a => ({ geo: new THREE.PlaneGeometry(0.42, 0.42).toNonIndexed().rotateY(a), color: 0 }))), starPaint = ink.star(), AT_MUZZLE = ARMS.map(a => new THREE.Matrix4().makeTranslation(0, 0.02, a.muzzle));
function person(colored) {
  const body = new THREE.Group(), motion = CORE.body(); let skin = paint; const colors = figure.attributes.color.clone(); Object.assign(motion, { grounded: 1, wasGrounded: 1, sinceShot: 9, lastShot: 9 });
  const shapes = ARMS.map((_, n) => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(figure.attributes)) g.setAttribute(n, n === "color" ? colors : a); return g.setIndex(figure.wearing(n, 0, 0)); });
  if (colored) { skin = paint.clone(); skin.onBeforeCompile = paint.onBeforeCompile; skin.customProgramCacheKey = paint.customProgramCacheKey; }
  const bones = new THREE.Skeleton(JOINTS.map(() => new THREE.Bone()), JOINTS.map(() => new THREE.Matrix4()));
  bones.update = () => { bones.boneMatrices.set(motion.joints()); if (bones.boneTexture) bones.boneTexture.needsUpdate = true; };
  const meshes = [skin, ink.outline].map(look => new THREE.SkinnedMesh(shapes[0], look)); for (const m of meshes) { m.bindMode = "detached"; m.bind(bones, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(V(0, 0.9, 0), 2.2); m.castShadow = m.receiveShadow = m.material === skin; body.add(m); }
  const muzzle = new THREE.Object3D(); muzzle.matrixAutoUpdate = false; body.add(muzzle);
  const flash = new THREE.Mesh(starShape, starPaint); flash.visible = false; muzzle.add(flash);
  const color = new THREE.Color(), legs = new THREE.Color(), out = { body, tall: 0 };
  out.wear = (o, spare) => { // spare: the shirt of someone who has not chosen one
    color.setHex(o.shirt ? LOOK.players[o.shirt - 1] : spare); legs.setHex(LOOK.trousers[o.trousers]);
    figure.role.forEach((r, i) => { if (r) { const c = r === 1 ? color : legs; colors.setXYZ(i, c.r, c.g, c.b); } }); colors.needsUpdate = true;
    shapes.forEach((g, n) => g.setIndex(figure.wearing(n, o.hat, o.face))); out.tall = Math.max(0, ...LOOK.hats[o.hat].parts.map(b => b.y + b.h / 2 - 0.32));
  };
  const step = (dt, x, y, z) => { // one frame: Blood moves the joints, this puts the body in its place
    motion.step(dt); if (meshes[0].geometry !== shapes[motion.gun]) for (const m of meshes) m.geometry = shapes[motion.gun]; body.position.set(x, y, z); body.rotation.y = motion.facing; muzzle.matrix.fromArray(motion.joints(), (12 + motion.gun * 3) * 16).multiply(AT_MUZZLE[motion.gun]); muzzle.matrixWorldNeedsUpdate = true;
    const lit = motion.sinceShot < 0.045; if (lit && !flash.visible) { flash.rotation.z = Math.random() * 6; flash.scale.setScalar((motion.gun ? 1.3 : 0.8) + Math.random() * 0.5); } flash.visible = lit;
  };
  return Object.assign(out, { motion, muzzle, flash, step, shirt: { color, emissive: skin.emissive } });
}
const me = person(false), { body, muzzle, flash } = me; scene.add(body);
// What you wear: four choices, sent along with every position in 13 spare bits.
const outfit = { shirt: 0, trousers: 0, hat: 0, face: 0 }, CHOICES = { shirt: LOOK.players.length + 1, trousers: LOOK.trousers.length, hat: LOOK.hats.length, face: LOOK.faces.length };
try { const o = JSON.parse(localStorage.getItem("shooter-outfit")) ?? {}; for (const k in outfit) if (Number.isInteger(o[k]) && o[k] >= 0 && o[k] < CHOICES[k]) outfit[k] = o[k]; } catch {}
const dress = () => me.wear(outfit, 0xffffff); dress();
function wear(kind, n) { outfit[kind] = n; dress(); try { localStorage.setItem("shooter-outfit", JSON.stringify(outfit)); } catch {} redraw = true; if (online.on) { sendState(); board(); } }
const others = OTHERS({ scene, person, walk: walkOther, ink });

// ---------------------------------------------------------------- targets
const targetMesh = copies(blocks(LOOK.dummy), paint, CORE.targets.length), targetLine = copies(targetMesh.geometry, ink.outline, CORE.targets.length);
targetLine.instanceMatrix = targetMesh.instanceMatrix; // the outline moves with it
targetMesh.castShadow = targetMesh.receiveShadow = true;
const targets = CORE.targets.map((t, i) => {
  targetMesh.setColorAt(i, tint.setRGB(1, 1, 1));
  return { ...t, i, move: Object.assign(CORE.dummy(), { homeX: t.x, x: t.x, y: t.y, z: t.z, patrol: t.patrol, phase: i, grow: 1 }), health: T.target.health, dead: 0, flash: 0, lit: false, k: 1, meter: ink.meter() };
});

for (const t of targets) { t.meter.group.visible = false; scene.add(t.meter.group); }

// ---------------------------------------------------------------- state
// The player, view and rifle live in the Blood core's memory; these read and write it in place.
const player = Object.assign(CORE.player, { pos: CORE.link(V(), { x: "px", y: "py", z: "pz" }), vel: CORE.link(V(), { x: "vx", y: "vy", z: "vz" }), height: T.player.standHeight, grounded: true });
const look = Object.assign(CORE.look, { pitch: -0.05, side: 1, dist: T.camera.distance, shoulder: T.camera.shoulder, reach: T.camera.shoulder, fov: T.camera.fov, pivotY: T.camera.standPivot, speed: 1, aimSpeed: 1 });
const rifle = CORE.rifle, held = () => T.guns[rifle.gun]; CORE.refill(); // the weapon in hand
CORE.online.health = T.versus.health;
const hud = HUD(camera);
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
  const wide = look.fov * (1 + look.punch / 70); if (Math.abs(camera.fov - wide) > 0.01) { camera.fov = wide; camera.updateProjectionMatrix(); }
  body.visible = look.dist > 0.75;
}
const viewDir = (yaw, pitch, to) => to.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

// ---------------------------------------------------------------- shooting
const shotDir = V(), tip = V(), result = { hit: null, end: V(), obstructed: false }, struck = { point: V(), normal: V(), target: null };
function landing(list) { // read the answer to the last shot or trace
  const n = CORE.get("struck");
  result.end.set(CORE.get("end_x"), CORE.get("end_y"), CORE.get("end_z")); result.obstructed = !!CORE.get("obstructed");
  struck.point.copy(result.end); struck.normal.set(CORE.get("nx"), CORE.get("ny"), CORE.get("nz"));
  struck.target = n >= 0 ? list[n] : null; result.hit = n > -2 ? struck : null; return result;
}
function trace(line) { const list = foes(); CORE.trace(list, line); return landing(list); }
function updateRifle(dt) {
  if (online.dead > 0) rifle.click = 0;
  const list = foes(), before = rifle.reload; CORE.fire(list, dt);
  if (before > 0 && rifle.reload <= 0) sound.reloaded(); else if (before <= 0 && rifle.reload > 0) sound.reload();
  if (CORE.get("fired")) showShot(list, CORE.landings());
}
function reload() { if (CORE.reload()) sound.reload(); }
function takeGun(n) {
  if (!CORE.changeGun(n)) return; input.fire = false; sound.swap(); listArms(); try { localStorage.setItem("shooter-gun", n); } catch {}
}
// One shot: a bullet, or all the pellets of a shotgun. What it did to each one it met is added up.
function showShot(list, landings) {
  CORE.match.fired(); const gun = rifle.gun, met = new Map();
  body.rotation.y = me.motion.facing = look.yaw; body.updateMatrixWorld(true); casing(); muzzle.getWorldPosition(tip);
  for (const l of landings) {
    struck.point.set(l.x, l.y, l.z); struck.normal.set(l.nx, l.ny, l.nz); const t = l.struck >= 0 ? list[l.struck] : null;
    if (t) { const m = met.get(t) ?? { zones: [0, 0, 0], far: l.far, top: 3, at: V() }; m.zones[l.zone]++; if (l.zone < m.top) { m.top = l.zone; m.at.copy(struck.point); } met.set(t, m); }
    else if (l.struck === -1) leaveMark(struck, landings.length > 1 ? 0.5 : 0.85);
    if (l.struck > -2) burst(struck.point, struck.normal, t ? (l.zone ? LOOK.accent : RED) : LOOK.ink, landings.length > 1 ? 2 : 6);
    drawTracer(tip, struck.point);
  }
  if (met.size && CORE.match.landed()) for (const [t, m] of met) damage(t, m, gun);
  sound.shot(gun, rifle.ammo);
  if (versus()) { // where each one ended, so the others see the same shot
    const v = new DataView(new ArrayBuffer(2 + landings.length * 13)); v.setUint8(0, 4); v.setUint8(1, gun);
    landings.forEach((l, i) => { const at = 2 + i * 13; v.setFloat32(at, l.x); v.setFloat32(at + 4, l.y); v.setFloat32(at + 8, l.z); v.setUint8(at + 12, l.struck > -2 ? 1 : 0); }); NET.direct(v.buffer);
  }
}
function damage(t, { zones, far, top, at }, gun) {
  const amount = CORE.damage(gun, zones, far), isHead = top === 0, kind = isHead ? "head" : "body";
  if (versus()) { // tell the player who was hit; they answer if it put them down
    if (t.safe) return hud.pop(at, "Safe", 3);
    t.flash = 0.08; marker.life = 0.16; marker.kind = kind; sound.hit(isHead, false); hud.pop(at, Math.round(amount), top); others.wound(t, amount);
    NET.tell(t.peer, { k: "hit", w: gun, z: zones, d: far, r: online.round }); return;
  }
  t.flash = 0.08; t.move.struck = isHead ? 2 : 1; t.health = CORE.practiceHit(t.health, amount); hud.pop(at, Math.round(amount), top);
  const down = t.health <= 0;
  if (down) { t.dead = T.target.respawnTime; hud.eliminated(YOU, { name: "a target" }, gun, isHead); hud.victory({ name: "a target" }); }
  marker.life = down ? 0.35 : 0.16; marker.kind = down ? "down" : kind;
  sound.hit(isHead, down);
}
const RED = 0xd23c28, marker = { life: 0, kind: "" };

// tracers, sparks and bullet marks are recycled, never created mid game
const tracers = (() => {
  const geo = new THREE.BoxGeometry(0.022, 0.022, 1), mat = new THREE.MeshBasicMaterial({ color: LOOK.ink, transparent: true, opacity: 0.7 });
  return Array.from({ length: 36 }, () => { const m = new THREE.Mesh(geo, mat); m.visible = false; scene.add(m); return { m, from: V(), dir: V(), length: 0, travelled: 0 }; });
})();
let nextTracer = 0;
function drawTracer(a, b) {
  const t = tracers[nextTracer++ % tracers.length];
  t.from.copy(a); t.dir.copy(b).sub(a); t.length = t.dir.length(); t.dir.divideScalar(t.length || 1); t.travelled = 0;
  t.m.position.copy(a); t.m.lookAt(b); t.m.visible = t.length > 0.5;
}
function updateTracers(dt) {
  for (const t of tracers) if (t.m.visible) {
    t.travelled += T.shot.tracerSpeed * dt;
    const front = Math.min(t.length, t.travelled), tail = Math.max(0, t.travelled - T.shot.tracerLength);
    if (tail >= t.length) { t.m.visible = false; continue; }
    t.m.position.copy(t.from).addScaledVector(t.dir, (front + tail) / 2); t.m.scale.z = Math.max(0.01, front - tail);
  }
}
const MARKS = 90, marks = copies(new THREE.PlaneGeometry(0.2, 0.2), ink.scribble(), MARKS);
marks.count = 0; let nextMark = 0;
function leaveMark(hit, size = 1) {
  pose.position.copy(hit.point).addScaledVector(hit.normal, 0.006); pose.scale.setScalar(size);
  pose.lookAt(tip.copy(pose.position).add(hit.normal)); pose.updateMatrix();
  const i = nextMark++ % MARKS; marks.setMatrixAt(i, pose.matrix); marks.count = Math.min(MARKS, nextMark); marks.instanceMatrix.needsUpdate = true;
}
const SPARKS = 120, sparkMesh = copies(new THREE.BoxGeometry(0.02, 0.075, 0.02), new THREE.MeshBasicMaterial(), SPARKS);
const sparks = Array.from({ length: SPARKS }, (_, i) => { sparkMesh.setColorAt(i, tint.setRGB(1, 1, 1)); return { pos: V(), vel: V(), life: 0 }; });
sparkMesh.visible = false; let nextSpark = 0;
function burst(point, normal, color, many = 6) {
  tint.setHex(color);
  for (let k = 0; k < many; k++) {
    const i = nextSpark++ % SPARKS, s = sparks[i], j = () => (Math.random() - 0.5) * 3;
    s.pos.copy(point); s.vel.copy(normal).multiplyScalar(1.5 + Math.random() * 2); s.vel.x += j(); s.vel.y += j() + 1; s.vel.z += j();
    s.life = 0.2 + Math.random() * 0.15; sparkMesh.setColorAt(i, tint);
  }
  sparkMesh.instanceColor.needsUpdate = true; sparkMesh.visible = true;
}
// the empty case hops out of the rifle to the right
const out = V();
function casing() {
  const i = nextSpark++ % SPARKS, s = sparks[i], j = () => Math.random() - 0.5; out.setFromMatrixColumn(body.matrixWorld, 0); muzzle.localToWorld(s.pos.set(0.04, 0.06, -ARMS[rifle.gun].muzzle));
  s.vel.copy(out).multiplyScalar(1.8 + j()); s.vel.y += 2.2 + j(); s.vel.z += j(); s.life = 0.42; sparkMesh.setColorAt(i, tint.setHex(LOOK.accent)); sparkMesh.instanceColor.needsUpdate = true; sparkMesh.visible = true;
}
function updateSparks(dt) {
  if (!sparkMesh.visible) return;
  let alive = false;
  sparks.forEach((s, i) => {
    if (s.life > 0) { s.life -= dt; s.vel.y -= 12 * dt; s.pos.addScaledVector(s.vel, dt); alive = true; }
    pose.position.copy(s.pos); pose.rotation.set(i * 1.7 + s.life * 14, 0, i * 2.3 + s.life * 9); pose.scale.setScalar(Math.min(1, Math.max(0, s.life) * 3.5)); // short pencil flecks
    pose.updateMatrix(); sparkMesh.setMatrixAt(i, pose.matrix);
  });
  sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.visible = alive;
}

function updateTargets(dt) {
  if (targetMesh.visible === versus()) targetMesh.visible = targetLine.visible = !versus();
  if (versus()) { for (const t of targets) t.meter.group.visible = false; return; }
  for (const t of targets) {
    if (t.dead) {
      t.dead -= dt;
      // hold a respawn while the player stands on the spot
      if (t.dead <= 0) { if (Math.hypot(player.pos.x - t.x, player.pos.z - t.z) > 1) { t.dead = 0; t.health = T.target.health; } else t.dead = 0.1; }
    }
    t.move.dead = t.dead ? 1 : 0; t.move.step(dt); t.x = t.move.x; targetMesh.instanceMatrix.array.set(t.move.joints(), t.i * 16); // it rocks, hops and topples; its hit boxes stay upright
    const hurtNow = !t.dead && t.health < T.target.health; if (hurtNow) { t.meter.group.position.set(t.x, t.y + 1.98, t.z); t.meter.set(t.health / T.target.health); t.meter.size(Math.hypot(t.x - camera.position.x, t.z - camera.position.z)); } t.meter.group.visible = hurtNow;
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
  m.aiming = input.aim ? 1 : 0; m.firing = input.fire ? 1 : 0; m.gun = rifle.gun; m.sinceShot = rifle.sinceShot; m.reloading = rifle.reload > 0 ? 1 : 0; m.dead = online.dead > 0 ? 1 : 0; m.hurt = sting > 0 ? 1 : 0; sting -= dt;
  me.step(dt, p.pos.x, p.pos.y + p.stepLag, p.pos.z);
}
let sting = 0;
// The same for the other players, from what they report.
function walkOther(o, dt) {
  const m = o.p.motion; m.vx = o.vx; m.vy = o.vy; m.vz = o.vz; m.yaw = o.yaw; m.pitch = o.pitch; m.grounded = o.grounded ? 1 : 0; m.squat = clamp((1 - o.k) / (1 - T.player.crouchHeight / T.player.standHeight), 0, 1);
  m.sprinting = o.sprinting ? 1 : 0; m.aiming = o.aiming ? 1 : 0; m.gun = o.gun; m.sinceShot = o.sinceShot; m.reloading = o.reloading ? 1 : 0; m.dead = o.fallen ? 1 : 0; m.hurt = o.flash > 0 ? 1 : 0;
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
    // a sharp crack over a low thump, never quite the same twice; the rifle turns thinner as the magazine runs out
    shot(gun, left, loud = 1) {
      if (!ctx || muted || loud < 0.02) return;
      const [bright, long, low, vol] = [[5200, 0.13, 92, 0.3], [3000, 0.24, 62, 0.42], [7200, 0.29, 74, 0.4]][gun];
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = 0.94 + Math.random() * 0.12;
      s.buffer = noise; s.playbackRate.value = v; f.type = "lowpass"; f.frequency.setValueAtTime(bright * v, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + long);
      s.connect(f); f.connect(out(vol * loud, long + 0.02)); s.start(); s.stop(ctx.currentTime + long + 0.03); beep(low * v, 0.3 * loud, long * 0.8);
      if (gun === 0 && left < 6) beep(1900 - left * 60, 0.05, 0.03);
      if (gun) { const at = gun === 1 ? 0.16 : 0.42; beep(260, 0.07 * loud, 0.05, at); beep(340, 0.07 * loud, 0.05, at + 0.17); }
    },
    swap() { beep(280, 0.07, 0.05); beep(380, 0.07, 0.05, 0.12); }, chat() { beep(760, 0.05, 0.05); },
    hit(isHead, down) { beep(isHead ? 1500 : 950, 0.14, 0.07); if (down) { beep(700, 0.16, 0.09, 0.05); beep(1050, 0.16, 0.14, 0.11); } },
    hurt() { beep(150, 0.3, 0.12); }, fall() { beep(220, 0.3, 0.25); beep(130, 0.3, 0.4, 0.12); },
    reload() { beep(300, 0.08, 0.05); beep(240, 0.08, 0.05, 0.35); }, reloaded() { beep(420, 0.1, 0.06); },
  };
})();

// ---------------------------------------------------------------- on screen readouts
// The page is only touched when a value really changes.
const ui = Object.fromEntries(["ammo", "mag", "weapon", "downs", "cross", "marker", "blocked", "gun", "life", "level", "health", "hurt", "scope", "word"].map(id => [id, $(id)])), shown = {};
const changed = (key, value) => shown[key] !== value && (shown[key] = value, true);
const put = (id, text) => { if (changed(id, text)) ui[id].textContent = text; };
const flag = (id, name, on) => { if (changed(id + name, on)) ui[id].classList.toggle(name, on); };
const spot = V();
function drawHud(dt) {
  const loading = rifle.reload > 0;
  put("weapon", ARMS[rifle.gun].name); put("ammo", loading ? "Reloading" : String(rifle.ammo)); put("mag", loading ? "" : "/ " + held().magazine);
  const left = Math.max(0, online.health); put("health", String(Math.ceil(left))); flag("life", "low", left <= T.versus.health * 0.3);
  if (changed("bar", Math.round(left))) ui.level.style.transform = `scaleX(${left / T.versus.health})`;
  flag("hurt", "on", versus() && (online.dead > 0 || online.calm < 0.25));
  const kills = versus() ? online.downs : score.downs; put("downs", String(kills)); put("word", kills === 1 ? "kill" : "kills");
  flag("gun", "low", !loading && rifle.ammo <= held().magazine * 0.2);
  const scoped = rifle.gun === 2 && look.aim > 0.8 && online.dead <= 0; flag("scope", "on", scoped); flag("cross", "away", scoped);
  const px = Math.tan(CORE.spread()) / Math.tan(camera.fov * Math.PI / 360) * innerHeight / 2, gap = clamp(px, 4, 150).toFixed(1) + "px";
  if (changed("gap", gap)) ui.cross.style.setProperty("--gap", gap);
  const t = trace(viewDir(look.yaw, look.pitch, shotDir));
  for (const [n, name] of ["rifle", "shotgun", "sniper"].entries()) flag("cross", name, rifle.gun === n);
  flag("cross", "off", player.sprinting); flag("cross", "on", !!t.hit?.target); flag("scope", "hot", !!t.hit?.target);
  // the ring fills while you wait: reloading, or the next shot of a slow weapon
  hud.progress(loading ? 1 - rifle.reload / held().reloadTime : rifle.gun && rifle.cooldown > 0 ? 1 - rifle.cooldown * held().shotsPerSecond : 0);
  hud.aim(dt, player.pos.x, player.pos.z, look.yaw);
  let show = t.obstructed;
  if (show) {
    spot.copy(t.end).project(camera); show = spot.z <= 1;
    const at = `translate(${((spot.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - spot.y) / 2 * innerHeight).toFixed(1)}px) rotate(45deg)`;
    if (show && changed("at", at)) ui.blocked.style.transform = at;
  }
  if (changed("show", show)) ui.blocked.hidden = !show;
  hud.update(dt); marker.life -= dt;
  if (changed("kind", marker.life > 0 ? marker.kind : "")) ui.marker.className = shown.kind;
  if (marker.life > 0) ui.marker.style.transform = `rotate(45deg) scale(${(0.8 + marker.life * 2.5).toFixed(2)})`; // pops on every hit
}

// ---------------------------------------------------------------- input
// Mouse movement is stored, then played out over the next few frames. None of it is lost.
const lookBy = (dx, dy) => {
  // zoomed in, the same hand movement moves the crosshair equally far across the screen, at every moment of the zoom
  const zoom = Math.min(1, Math.tan(look.fov * Math.PI / 360) / Math.tan(T.camera.fov * Math.PI / 360)), k = T.camera.sensitivity * look.speed * zoom * (1 + (look.aimSpeed - 1) * look.aim);
  look.turn -= dx * k; look.tilt -= dy * k;
};
const letGo = () => { input.keys.clear(); input.fire = input.aim = false; rifle.click = look.turn = look.tilt = 0; };
function setPlaying(on) {
  playing = on; letGo(); hud.close(); if (on) listArms();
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
document.addEventListener("mousedown", e => { if (!playing) return; if (match.on) { e.preventDefault(); if (e.button === 0) endMatch(); return; } if (e.button === 0) { input.fire = true; rifle.click = T.shot.clickBuffer; } if (e.button === 2) input.aim = $("switch").checked ? !input.aim : true; e.preventDefault(); });
document.addEventListener("mouseup", e => { if (e.button === 0) input.fire = false; if (e.button === 2 && !$("switch").checked) input.aim = false; });
document.addEventListener("contextmenu", e => { if (playing) e.preventDefault(); });
document.addEventListener("keydown", e => {
  if (!playing) return;
  if (e.code === "Escape" && freeMouse) return setPlaying(false);
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^(Key[A-Z]|Arrow|Space|Shift|Tab|Enter)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === "Enter" || e.code === "NumpadEnter") { letGo(); return hud.write(); }
  if (e.code === "Tab") return hud.toggle();
  const slot = ["1", "2", "3"].indexOf(e.key); if (slot >= 0) takeGun(slot);
  input.keys.add(e.code);
  if (e.code === "Space") { if (player.crouched) input.crouch = false; else player.jumpWait = T.player.jumpBuffer; }
  if (/^(Minus|NumpadSubtract)$/.test(e.code)) say("Mouse speed " + setSpeed(look.speed - 0.1), 1.5);
  if (/^(Equal|NumpadAdd)$/.test(e.code)) say("Mouse speed " + setSpeed(look.speed + 0.1), 1.5);
  if (e.code === "KeyC") input.crouch = !input.crouch;
  if (e.code.startsWith("Shift")) { input.crouch = false; if ($("switch").checked) input.aim = false; }
  if (e.code === "KeyQ") look.side *= -1;
  if (e.code === "KeyR") reload();
  if (e.code === "KeyM") { hear.checked = !hear.checked; setSound(); say(hear.checked ? "Sound on" : "Sound off", 1.5); }
  if (e.code === "KeyT" && !versus()) respawn();
});
document.addEventListener("wheel", e => { if (playing && !match.on && Math.abs(e.deltaY) > 3 && e.timeStamp - turned > 180) { turned = e.timeStamp; takeGun((rifle.gun + (e.deltaY > 0 ? 1 : 2)) % 3); } }, { passive: true }); let turned = 0;
document.addEventListener("keyup", e => input.keys.delete(e.code));
addEventListener("blur", () => { if (freeMouse && playing) setPlaying(false); else letGo(); });
// The recommended values are the ones written in the page. These names are new so that older saved values do not hide them.
const sliders = [["sens", "shooter-mouse-3", v => look.speed = v], ["smooth", "shooter-smoothing-4", v => look.smooth = v], ["aimspeed", "shooter-aim-speed", v => look.aimSpeed = v], ["size", "shooter-cross-size", v => document.documentElement.style.setProperty("--size", v)]].map(([id, key, use]) => {
  const field = $(id), read = () => { use(Number(field.value)); $(id + "val").textContent = Number(field.value); }, save = () => { try { localStorage.setItem(key, field.value); } catch {} };
  try { const s = localStorage.getItem(key); if (s !== null) field.value = s; } catch {}
  read(); field.addEventListener("input", read); field.addEventListener("change", save);
  return value => { field.value = value ?? field.defaultValue; read(); save(); };
});
const raw = $("raw");
try { raw.checked = localStorage.getItem("shooter-raw") === "1"; } catch {}
const saveRaw = () => { try { localStorage.setItem("shooter-raw", raw.checked ? "1" : "0"); } catch {} };
raw.addEventListener("change", saveRaw);
const hold = $("switch"); try { hold.checked = localStorage.getItem("shooter-aim-switch") === "1"; } catch {}
hold.addEventListener("change", () => { input.aim = false; try { localStorage.setItem("shooter-aim-switch", hold.checked ? "1" : "0"); } catch {} });
$("best").addEventListener("click", () => { sliders.forEach(set => set()); raw.checked = false; saveRaw(); });

const hear = $("sound"), setSound = () => { sound.set(hear.checked); try { localStorage.setItem("shooter-sound", hear.checked ? "1" : "0"); } catch {} };
try { hear.checked = localStorage.getItem("shooter-sound") !== "0"; } catch {}
sound.set(hear.checked); hear.addEventListener("change", setSound);

// a short message over the game
let tipTimer = 0, armsTimer = 0;
function listArms() { // which weapons there are, for a moment
  $("arms").replaceChildren(...ARMS.map((a, i) => { const c = document.createElement(i === rifle.gun ? "b" : "span"); c.textContent = `${i + 1} ${a.name}`; return c; }));
  $("arms").classList.add("on"); clearTimeout(armsTimer); armsTimer = setTimeout(() => $("arms").classList.remove("on"), 3500);
}
function say(text, seconds) { clearTimeout(tipTimer); $("tip").replaceChildren(...[text].flat()); $("tip").hidden = !text; if (seconds) tipTimer = setTimeout(() => $("tip").hidden = true, seconds * 1000); }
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
const SPAWNS = CORE.spawns.map(({ x, z }) => ({ x, y: 0, z, yaw: Math.atan2(x, z) })); // facing the middle
function openSpawn() { // the spot furthest from everybody else
  let best = SPAWNS[0], most = -1;
  for (const s of SPAWNS) {
    let d = 50; for (const o of others.list) if (!o.away) d = Math.min(d, Math.hypot(o.x - s.x, o.z - s.z));
    d += Math.random() * 6; if (d > most) { most = d; best = s; }
  }
  return best;
}
const sendState = () => { if (online.on) NET.state(others.pack({ away: !playing, dead: online.dead > 0, crouched: player.crouched, aiming: input.aim, grounded: player.grounded, reloading: rifle.reload > 0, sprinting: player.sprinting, safe: online.safe > 0, gun: rifle.gun, outfit, x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: look.yaw, pitch: look.pitch, health: online.health, downs: online.downs, deaths: online.deaths, round: online.round })); };
const YOU = { name: "You", self: true, color: "#b03c08" }, personOf = id => { if (id === NET.me) return YOU; const o = others.find(id); return o ? { name: o.peer.name, color: colorOf(o) } : { name: "Someone" }; };
const colorOf = o => "#" + o.p.shirt.color.getHexString();
function hurt(from, e) {
  const o = others.find(from), zones = Array.isArray(e.z) ? [0, 1, 2].map(i => Number(e.z[i])) : null, now = playing && o && zones ? CORE.match.hurt(o.slot, Number(e.w), zones, Number(e.d)) : 0; if (!now) return;
  sound.hurt(); sting = 0.1; hud.shotFrom(o); if (now < 2) return;
  const isHead = zones[0] > 0; player.jumpWait = 0; if ($("switch").checked) input.aim = false; sound.fall(); say([hud.who(personOf(from)), " eliminated you"], 2.8); hud.eliminated(personOf(from), YOU, Number(e.w), isHead);
  NET.tellAll({ k: "down", by: from, w: Number(e.w), h: isHead ? 1 : 0 }); sendState();
}
function onEvent(peer, e) {
  if (e.k === "hit") { if (e.r === online.round) hurt(peer.id, e); }
  else if (e.k === "chat") {
    const o = others.find(peer.id), text = NET.clean(e.t, 120, ""), now = performance.now(); if (!o || !text || !hud.chat || hud.muted.has(peer.id)) return;
    o.heard = o.heard.filter(t => now - t < 6000); if (o.heard.length >= 4) return; o.heard.push(now); hud.said(personOf(peer.id), text); sound.chat(); return; // four messages in six seconds is plenty
  }
  else if (e.k === "down") {
    hud.eliminated(personOf(e.by), personOf(peer.id), Number(e.w), !!e.h);
    if (e.by !== NET.me) return;
    const now = CORE.match.scored(); if (!now) return;
    marker.life = 0.35; marker.kind = "down"; sound.hit(!!e.h, true); hud.victory(personOf(peer.id));
    if (now === 2) {
      const results = [{ downs: online.downs, deaths: online.deaths }, ...others.list.map(o => ({ downs: Math.min(o.downs, FIRST_TO - 1), deaths: o.deaths }))].map((p, i) => ({ name: "Player " + (i + 1), ...p })); // the log is public, so names stay out
      NET.tellAll({ k: "win", r: online.round }); NET.log(online.round, results); finish("You win the round");
    }
  } else if (e.k === "win" && CORE.match.lost(Number(e.r))) finish(`${WORDS.tidy(peer.name)} wins the round`);
  board();
}
// "/mute name" and "/unmute name", for when there is no time to pause
function muteByName(text) {
  const [, un, name] = /^\/(un)?mute\s*(.*)$/i.exec(text), low = name.toLowerCase(), all = others.list.map(o => o.peer), named = n => all.find(p => n(p.name.toLowerCase()) || n(WORDS.tidy(p.name).toLowerCase()));
  const p = low && (named(n => n === low) ?? named(n => n.startsWith(low)));
  if (!p) return hud.note(name ? `Nobody here is called ${name}.` : "Write /mute and a name.");
  hud.mute(p.id, !un); hud.note(`${p.name} is ${un ? "no longer " : ""}muted.`); board();
}
hud.onSend(text => { if (/^\/(un)?mute(\s|$)/i.test(text)) return muteByName(text); hud.said(YOU, text); if (versus()) NET.tellAll({ k: "chat", t: text }); else hud.note("Nobody else is here to read that."); });
function finish(text) { say(text + `. Next one starts in ${T.versus.restTime} seconds.`, 4.8); }
function freshStart() { CORE.refill(); if (playing) respawn(); board(); }
function onState(peer, v) {
  others.state(peer, v); const o = others.find(peer.id); if (o && CORE.match.follow(o.round)) freshStart();
}
const tipOf = new THREE.Vector3(), flat = V(0, 1, 0);
function onShot(peer, v) {
  const o = others.find(peer.id), n = (v.byteLength - 2) / 13; if (!o || o.dead || !Number.isInteger(n) || n < 1 || n > 10) return;
  o.gun = Math.min(2, v.getUint8(1)); o.sinceShot = 0; if (!playing) return;
  o.p.body.updateMatrixWorld(true); o.p.muzzle.getWorldPosition(tipOf);
  for (let i = 0; i < n; i++) {
    const at = 2 + i * 13; spot.set(v.getFloat32(at), v.getFloat32(at + 4), v.getFloat32(at + 8)); if (![spot.x, spot.y, spot.z].every(Number.isFinite)) continue;
    drawTracer(tipOf, spot); if (v.getUint8(at + 12)) burst(spot, flat, LOOK.ink, n > 1 ? 2 : 6);
  }
  sound.shot(o.gun, 30, (o.gun ? 1 : 0.8) / (1 + Math.hypot(o.x - player.pos.x, o.z - player.pos.z) / (o.gun === 2 ? 16 : 9)));
}
function updateOnline(dt) {
  const o = online; if (CORE.match.live(playing, dt)) freshStart();
  others.update(dt, camera);
  if (playing && (o.wait -= dt) <= 0) { o.wait = o.wait < -SEND ? SEND : o.wait + SEND; sendState(); }
}
// The scores, top right, folded away until you press Tab.
function board() {
  const mine = { name: versus() ? NET.name + " (you)" : "You", color: YOU.color, downs: versus() ? online.downs : score.downs, deaths: online.deaths, ping: "" };
  if (!versus()) hud.scores([mine], score.shots ? `${Math.round(100 * score.hits / score.shots)}% of your shots hit` : "");
  else hud.scores([mine, ...others.list.map(o => ({ name: o.peer.name, color: colorOf(o), downs: o.downs, deaths: o.deaths, ping: o.peer.ping ? Math.round(o.peer.ping) + " ms" : "" }))].sort((a, b) => b.downs - a.downs), `First to ${FIRST_TO} wins`);
  hud.people(others.list.map(o => ({ id: o.id, name: o.peer.name, color: colorOf(o) }))); roomText();
}
function roomText() {
  const n = others.list.length + 1; $("room").textContent = online.on ? (n > 1 ? `${n} players in this arena. First to ${FIRST_TO} wins.` : "Nobody else is here yet. Practise until someone joins.")
    : "Play joins whoever is online." + (NET.relay.on ? "" : " Players there can see your internet address.");
}
const nameField = $("name");
try { nameField.value = localStorage.getItem("shooter-name") ?? ""; } catch {}
nameField.addEventListener("change", () => { nameField.value = nameField.value.trim() && NET.clean(nameField.value); try { localStorage.setItem("shooter-name", nameField.value); } catch {} if (online.on) { NET.rename(nameField.value); board(); } });
function showOnline() {
  $("friends").hidden = !NET.available(); board();
}
// Arenas fill up in order, so people meet instead of each waiting alone. A full one sends you on to the next.
// Players only meet others with the same rules: raise the number in "v3arena" whenever the map, health, weapons or messages change.
async function goOnline(arena = 1) {
  if (!NET.available() || online.on) return;
  online.on = true; online.arena = arena; online.paused = performance.now(); clearTimeout(online.retry); CORE.match.enter(1);
  const met = p => {
    others.add(p); if (others.list.length === 1) { CORE.match.resume(); freshStart(); showOnline(); }
    hud.note(personOf(p.id), " joined"); board(); sendState();
  };
  const left = p => {
    const who = personOf(p.id); others.remove(p); if (!online.on) return;
    hud.note(who, " left");
    if (!others.list.length) { CORE.match.enter(0); showOnline(); if (!playing) redraw = true; } board();
  };
  const tick = () => { board(); if (!playing) { sendState(); if (performance.now() - online.paused > T.versus.idleLimit * 1000) offline("You were away for a while, so your place went to someone else. Press Play to join again."); } };
  const full = () => { online.on = false; if (arena < ARENAS) goOnline(arena + 1); else offline("Every arena is full. Practise for now."); };
  try { await NET.join("v3arena" + arena, nameField.value, { joined: met, left, state: onState, shot: onShot, event: onEvent, tick, full, failed: offline }); if (online.on) online.told = false; roomText(); }
  catch (e) { offline("Could not reach other players. Practise for now."); }
}
function offline(why = "") {
  online.on = false; NET.leave(); online.dead = 0; online.health = T.versus.health; showOnline(); redraw = true;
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
  drawHud(dt); if (!versus() && (tally -= dt) < 0) { tally = 0.5; board(); }
}
let tally = 0;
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
try { CORE.changeGun(Number(localStorage.getItem("shooter-gun") ?? 0)); CORE.refill(); } catch {}
const home = HOME({ sun, scene, camera, renderer, ink, paint, me, held: () => rifle.gun, take: takeGun, items: ARMS.map((a, i) => {
  const g = T.guns[i], each = v => g.pellets > 1 ? `${g.pellets} × ${v}` : String(v);
  return { name: a.name, about: a.about, parts: [...a.body, ...a.clip, ...a.slide], stats: { Head: each(g.head), Body: each(g.body), Legs: each(g.legs), "Shots a second": g.shotsPerSecond, Rounds: g.magazine, Reload: g.reloadTime + " s", "Full damage": g.near > 100 ? "Any distance" : `Up to ${g.near} m` } };
}), outfit, wear });
if (NET.available() && NET.relay.on) NET.findRelay(); // ask early, so Play does not wait for it
respawn(); resize(); updateTargets(0); warmUp(); home.enter();
$("play").disabled = $("match").disabled = false; $("play").textContent = "Play"; showOnline();
requestAnimationFrame(frame);
window.game = { player, look, rifle, score, targets, input, update, respawn, renderer, setPlaying, quality, trace, lookBy, camera, home, body, online, others, SPAWNS, goOnline, versus, foes, hud, takeGun, showShot, outfit, wear }; // handle for testing in the console
try { sessionStorage.removeItem("shooter-again"); } catch {}
}).catch(e => {
  // Opened in the seconds while an update goes live, old and new files can mix. One reload cures that.
  let again = false; try { again = !sessionStorage.getItem("shooter-again"); sessionStorage.setItem("shooter-again", "1"); } catch {}
  setTimeout(() => { if (again) location.reload(); else throw e; }, again ? 1500 : 0);
});
