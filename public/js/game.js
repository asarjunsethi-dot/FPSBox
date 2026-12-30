CORE.start().then(() => {
const T = TUNING, $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- scene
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
scene.background = new THREE.Color(0xd3d6d9); scene.fog = new THREE.Fog(0xd3d6d9, 45, 110);
scene.add(new THREE.HemisphereLight(0xffffff, 0x85878a, 1.7));
const sun = new THREE.DirectionalLight(0xffffff, 2.1);
sun.position.set(22, 40, 26); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 110 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04; scene.add(sun);
const camera = new THREE.PerspectiveCamera(T.camera.fov, 1, 0.05, 200);
camera.rotation.order = "YXZ";
WORLD.build(scene);

// One mesh from several boxes: [width, height, depth, x, y, z, colour, turn]
const boxes = list => WORLD.merge(list.map(([w, h, d, x, y, z, color, turn = 0]) =>
  ({ geo: new THREE.BoxGeometry(w, h, d).toNonIndexed().rotateY(turn).translate(x, y, z), color })));
const paint = new THREE.MeshLambertMaterial({ vertexColors: true });
// Many copies drawn at once. Each copy keeps its own matrix and colour.
function copies(geo, material, count) {
  const m = new THREE.InstancedMesh(geo, material, count);
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m;
}
const pose = new THREE.Object3D(), tint = new THREE.Color();

// ---------------------------------------------------------------- player model: grey boxes, facing negative z
const suit = 0x55585c, skin = 0x84878b, dark = 0x26282a;
const RIFLE = [[0.07, 0.12, 0.6, 0, 0, 0, dark], [0.05, 0.05, 0.3, 0, 0.02, -0.42, dark], [0.05, 0.2, 0.1, 0, -0.14, -0.05, dark]];
const shapes = {}; // every body shares the same few shapes
function person(colored) {
  const shirt = colored ? paint.clone() : paint, body = new THREE.Group(); body.rotation.order = "YXZ";
  const part = (parent, name, list, mat = paint) => { const m = new THREE.Mesh(shapes[name] ??= boxes(list), mat); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const legs = [-0.13, 0.13].map(x => {
    const l = new THREE.Group(); l.position.set(x, 0.85, 0); body.add(l);
    part(l, "leg", [[0.2, 0.85, 0.24, 0, -0.425, 0, suit]]); return l;
  });
  const torso = new THREE.Group(); torso.position.y = 0.85; body.add(torso);
  part(torso, colored ? "shirt" : "torso", [[0.5, 0.6, 0.28, 0, 0.3, 0, colored ? 0xffffff : skin]], shirt);
  const head = part(torso, "head", [[0.27, 0.28, 0.27, 0, 0, 0, skin]]); head.position.y = 0.77;
  const arms = new THREE.Group(); arms.position.set(0, 0.52, 0); torso.add(arms);
  part(arms, "arms", [[0.13, 0.13, 0.5, 0.27, -0.06, -0.2, suit], [0.13, 0.13, 0.6, -0.1, -0.06, -0.3, suit, -0.75]]);
  const gun = new THREE.Group(); gun.position.set(0.22, 0.04, -0.4); arms.add(gun); part(gun, "gun", RIFLE);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, -0.6); gun.add(muzzle);
  const flash = new THREE.Mesh(shapes.flash ??= new THREE.OctahedronGeometry(0.11), shapes.glow ??= new THREE.MeshBasicMaterial({ color: 0xfff1c9 }));
  flash.visible = false; muzzle.add(flash);
  return { body, legs, torso, head, arms, gun, muzzle, flash, shirt };
}
const { body, legs, torso, head, arms, gun, muzzle, flash } = person(false); scene.add(body);
const others = OTHERS({ scene, person, walk: walkOther });

// ---------------------------------------------------------------- targets
const targetMesh = copies(boxes([[0.36, 0.85, 0.26, 0, 0.425, 0, 0xd9622b], [0.56, 0.6, 0.3, 0, 1.15, 0, 0xd9622b], [0.28, 0.3, 0.28, 0, 1.62, 0, 0xf0a27e]]),
  new THREE.MeshLambertMaterial({ vertexColors: true }), CORE.targets.length);
targetMesh.castShadow = targetMesh.receiveShadow = true;
const targets = CORE.targets.map((t, i) => {
  targetMesh.setColorAt(i, tint.setRGB(1, 1, 1));
  return { ...t, i, homeX: t.x, health: T.target.health, dead: 0, flash: 0, lit: false, tilt: 0, flinch: 0, phase: i, k: 1 };
});

// ---------------------------------------------------------------- state
// The player, view and rifle live in the Blood core's memory; these read and write it in place.
const player = Object.assign(CORE.player, { pos: CORE.link(V(), { x: "px", y: "py", z: "pz" }), vel: CORE.link(V(), { x: "vx", y: "vy", z: "vz" }), height: T.player.standHeight, grounded: true, stride: 0, facing: 0 });
const look = Object.assign(CORE.look, { pitch: -0.05, side: 1, dist: T.camera.distance, shoulder: T.camera.shoulder, reach: T.camera.shoulder, fov: T.camera.fov, pivotY: T.camera.standPivot, speed: 1 });
const rifle = Object.assign(CORE.rifle, { ammo: T.rifle.magazine, sinceShot: 9 });
const score = { downs: 0, shots: 0, hits: 0 };
const input = { keys: new Set(), fire: false, aim: false, crouch: false };
let playing = false;
// Online: you decide what happened to you, everyone else reports theirs.
const online = { on: false, health: 100, dead: 0, safe: 0, calm: 9, deaths: 0, downs: 0, round: 0, fresh: true, rest: 0, by: "", wait: 0, hits: new Map() };
const foes = () => online.on ? others.list : targets;

function respawn(s = online.on ? openSpawn() : SPAWNS[0]) {
  player.pos.set(s.x, s.y, s.z); player.vel.set(0, 0, 0);
  player.grounded = true; player.stepLag = 0; player.facing = look.yaw = s.yaw; look.pitch = -0.05; look.settle = look.settleYaw = look.kick = look.kickYaw = look.turn = look.tilt = 0; look.x = s.x; look.z = s.z;
}

// ---------------------------------------------------------------- movement and camera
// The rules are in core/game.blood. This passes on the keys and shows the result.
const NO_KEYS = new Set();
function move(dt) {
  const k = online.dead > 0 ? NO_KEYS : input.keys, on = (a, b) => k.has(a) || k.has(b) ? 1 : 0;
  CORE.set({ forward: on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown"), sideways: on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft"), want_sprint: on("ShiftLeft", "ShiftRight"),
    want_crouch: input.crouch, want_aim: input.aim, want_fire: input.fire && online.dead <= 0, solid_targets: !online.on });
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
  score.shots++;
  if (hit) {
    if (hit.target) damage(hit.target, hit.head); else leaveMark(hit);
    burst(hit.point, hit.normal, hit.target ? (hit.head ? 0xffd34d : 0xe8712f) : 0xf2efe6);
  }
  body.rotation.y = player.facing = look.yaw; body.updateMatrixWorld(true);
  drawTracer(muzzle.getWorldPosition(tip), end);
  sound.shot(rifle.ammo);
  if (online.on) { online.safe = 0; SHOT.setFloat32(1, end.x); SHOT.setFloat32(5, end.y); SHOT.setFloat32(9, end.z); SHOT.setUint8(13, hit ? 1 : 0); NET.direct(SHOT.buffer); }
}
const SHOT = new DataView(new ArrayBuffer(14)); SHOT.setUint8(0, 4);
function damage(t, isHead) {
  if (online.on) { // tell the player who was hit; they answer if it put them down
    if (online.rest > 0) return;
    score.hits++; t.flash = 0.08; marker.life = 0.16; marker.kind = isHead ? "head" : "body"; sound.hit(isHead, false);
    NET.tell(t.peer, { k: "hit", h: isHead ? 1 : 0, r: online.round }); return;
  }
  score.hits++; t.flash = 0.08; t.flinch = isHead ? 0.22 : 0.12; t.health -= isHead ? T.rifle.headDamage : T.rifle.bodyDamage;
  const down = t.health <= 0;
  if (down) { t.dead = T.target.respawnTime; score.downs++; }
  marker.life = down ? 0.35 : 0.16; marker.kind = down ? "down" : isHead ? "head" : "body";
  sound.hit(isHead, down);
}
const marker = { life: 0, kind: "" };

// tracers, sparks and bullet marks are recycled, never created mid game
const tracers = (() => {
  const geo = new THREE.BoxGeometry(0.03, 0.03, 1), mat = new THREE.MeshBasicMaterial({ color: 0xfff4d6, transparent: true, opacity: 0.85 });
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
const marks = copies(new THREE.CircleGeometry(0.05, 10), new THREE.MeshBasicMaterial({ color: 0x1d1e20, polygonOffset: true, polygonOffsetFactor: -2 }), 60);
marks.count = 0; let nextMark = 0;
function leaveMark(hit) {
  pose.position.copy(hit.point).addScaledVector(hit.normal, 0.006); pose.scale.setScalar(1);
  pose.lookAt(tip.copy(pose.position).add(hit.normal)); pose.updateMatrix();
  const i = nextMark++ % 60; marks.setMatrixAt(i, pose.matrix); marks.count = Math.min(60, nextMark); marks.instanceMatrix.needsUpdate = true;
}
const SPARKS = 72, sparkMesh = copies(new THREE.BoxGeometry(0.035, 0.035, 0.035), new THREE.MeshBasicMaterial(), SPARKS);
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
function updateSparks(dt) {
  if (!sparkMesh.visible) return;
  let alive = false; pose.rotation.set(0, 0, 0);
  sparks.forEach((s, i) => {
    if (s.life > 0) { s.life -= dt; s.vel.y -= 12 * dt; s.pos.addScaledVector(s.vel, dt); alive = true; }
    pose.position.copy(s.pos); pose.scale.setScalar(Math.max(0, s.life) * 3.5); pose.updateMatrix(); sparkMesh.setMatrixAt(i, pose.matrix);
  });
  sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.visible = alive;
}

function updateTargets(dt) {
  if (targetMesh.visible === online.on) targetMesh.visible = !online.on;
  if (online.on) return;
  pose.scale.setScalar(1);
  for (const t of targets) {
    if (t.dead) {
      t.dead -= dt; t.tilt += (-Math.PI / 2 - t.tilt) * ease(12, dt);
      // hold a respawn while the player stands on the spot
      const clear = Math.hypot(player.pos.x - t.x, player.pos.z - t.z) > 1;
      if (t.dead <= 0) { if (clear) { t.dead = 0; t.health = T.target.health; t.tilt = t.flinch = 0; } else t.dead = 0.1; }
    } else if (t.patrol) { t.phase += dt * 1.8 / t.patrol; t.x = t.homeX + Math.sin(t.phase) * t.patrol; }
    t.flinch *= 1 - ease(14, dt); // a hit rocks the target back; its hit boxes stay upright
    pose.position.set(t.x, t.y, t.z); pose.rotation.set(t.tilt - (t.dead ? 0 : t.flinch), 0, 0); pose.updateMatrix(); targetMesh.setMatrixAt(t.i, pose.matrix);
    t.flash = Math.max(0, t.flash - dt);
    const lit = t.flash > 0;
    if (lit !== t.lit) { t.lit = lit; targetMesh.setColorAt(t.i, lit ? tint.setRGB(1.8, 3, 5) : tint.setRGB(1, 1, 1)); targetMesh.instanceColor.needsUpdate = true; }
  }
  targetMesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------- body animation
function animate(dt) {
  const p = player, speed = Math.hypot(p.vel.x, p.vel.z), ready = input.aim || input.fire || rifle.sinceShot < 0.8;
  const want = ready || speed < 0.3 ? (ready ? look.yaw : p.facing) : Math.atan2(-p.vel.x, -p.vel.z);
  const lie = online.dead > 0 ? -Math.PI / 2 : 0; body.rotation.x += (lie - body.rotation.x) * ease(12, dt);
  let turn = (want - p.facing) % (Math.PI * 2);
  if (turn > Math.PI) turn -= Math.PI * 2; if (turn < -Math.PI) turn += Math.PI * 2;
  p.facing += turn * ease(ready ? 25 : 12, dt);
  body.position.set(p.pos.x, p.pos.y + p.stepLag, p.pos.z); body.rotation.y = p.facing;

  const squat = (T.camera.standPivot - look.pivotY) / (T.camera.standPivot - T.camera.crouchPivot);
  const hip = 0.85 - 0.45 * squat;
  p.stride += speed * dt * 2.1;
  const swing = p.grounded ? Math.sin(p.stride) * Math.min(0.75, speed * 0.13) : 0.35;
  const along = Math.cos(Math.atan2(-p.vel.x, -p.vel.z) - p.facing) < -0.3 ? -1 : 1;
  legs.forEach((l, i) => { l.position.y = hip; l.scale.y = hip / 0.85; l.rotation.x = swing * (i ? -1 : 1) * along; });
  torso.position.y = hip + (p.grounded ? Math.abs(Math.cos(p.stride)) * Math.min(0.04, speed * 0.008) : 0);
  torso.rotation.x = -(p.sprinting ? 0.22 : squat * 0.2);
  const rl = rifle.reload > 0 ? Math.sin(Math.PI * (1 - rifle.reload / T.rifle.reloadTime)) : 0;
  const armsTo = ready ? look.pitch - torso.rotation.x : -0.35;
  arms.rotation.x += (armsTo - rl * 0.6 - arms.rotation.x) * ease(20, dt);
  gun.rotation.z = rl * 0.7; gun.position.z = -0.4 + Math.max(0, 0.06 - rifle.sinceShot) * 0.9;
  head.rotation.x = ready ? clamp(look.pitch, -0.6, 0.6) : 0;
  flash.visible = rifle.sinceShot < 0.04; flash.rotation.z = p.stride + rifle.ammo;
}

// The same walk for the other players, driven by what they report.
function walkOther(o, dt) {
  const { body, legs, torso, arms, head, gun, flash, shirt } = o.p, speed = Math.hypot(o.vx, o.vz);
  o.facing += Math.atan2(Math.sin(o.yaw - o.facing), Math.cos(o.yaw - o.facing)) * ease(20, dt);
  body.position.set(o.x, o.y, o.z); body.rotation.y = o.facing; body.rotation.x += ((o.fallen ? -Math.PI / 2 : 0) - body.rotation.x) * ease(12, dt);
  const squat = clamp((1 - o.k) / (1 - T.player.crouchHeight / T.player.standHeight), 0, 1), hip = 0.85 - 0.45 * squat;
  o.stride += speed * dt * 2.1;
  const swing = o.grounded ? Math.sin(o.stride) * Math.min(0.75, speed * 0.13) : 0.35, along = Math.cos(Math.atan2(-o.vx, -o.vz) - o.facing) < -0.3 ? -1 : 1;
  legs.forEach((l, i) => { l.position.y = hip; l.scale.y = hip / 0.85; l.rotation.x = swing * (i ? -1 : 1) * along; });
  torso.position.y = hip + (o.grounded ? Math.abs(Math.cos(o.stride)) * Math.min(0.04, speed * 0.008) : 0); torso.rotation.x = -squat * 0.2;
  arms.rotation.x = o.pitch - torso.rotation.x; head.rotation.x = clamp(o.pitch, -0.6, 0.6);
  gun.position.z = -0.4 + Math.max(0, 0.06 - o.sinceShot) * 0.9; flash.visible = o.sinceShot < 0.04;
  shirt.emissive.setHex(o.flash > 0 ? 0x884422 : 0);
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
  if (online.on) { put("health", String(Math.ceil(online.health))); flag("life", "low", online.health <= 35); flag("hurt", "on", online.dead > 0 || online.calm < 0.25); }
  put("downs", String(online.on ? online.downs : score.downs)); put("acc", score.shots ? Math.round(100 * score.hits / score.shots) + "%" : "0%");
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
  if (online.on) { if (on) { online.dead = 0; online.health = 100; online.safe = 2; respawn(); } sendState(); }
  if (!on) { $("play").textContent = NET.room ? "Back to the round" : "Resume"; match.on = false; say(""); tellRate(); }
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
$("play").addEventListener("click", () => { if (invited && !online.on) goOnline(invited); begin(false); });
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
  if (e.code === "KeyT" && !online.on) respawn();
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
const FIRST_TO = 15, SEND = 1 / 30;
const SPAWNS = [[0, 25, 0], [-26, 22, -0.6], [26, 24, 0.6], [-27, -4, -1.57], [27, 2, 1.57], [-24, -26, -2.4], [25, -27, 2.4], [0, -28, 3.14], [13, -27, 3.14]].map(([x, z, yaw]) => ({ x, y: 0, z, yaw }));
function openSpawn() { // the spot furthest from everybody else
  let best = SPAWNS[0], most = -1;
  for (const s of SPAWNS) {
    let d = 60; for (const o of others.list) if (!o.away) d = Math.min(d, Math.hypot(o.x - s.x, o.z - s.z));
    d += Math.random() * 6; if (d > most) { most = d; best = s; }
  }
  return best;
}
const sendState = () => { if (online.on) NET.state(others.pack({ away: !playing, dead: online.dead > 0, crouched: player.crouched, aiming: input.aim, grounded: player.grounded, x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw: look.yaw, pitch: look.pitch, health: online.health, downs: online.downs, deaths: online.deaths, round: online.round })); };
const nameOf = id => id === NET.me ? "You" : others.find(id)?.peer.name ?? "Someone";
function hurt(from, isHead) {
  const o = online; if (!playing || o.dead > 0 || o.safe > 0 || o.rest > 0) return;
  // nobody can hit faster than the rifle fires
  const now = performance.now(), old = (o.hits.get(from) ?? []).filter(t => now - t < 1000); if (old.length > T.rifle.shotsPerSecond + 2) return; old.push(now); o.hits.set(from, old);
  o.health -= isHead ? T.rifle.headDamage : T.rifle.bodyDamage; o.calm = 0; sound.hurt();
  if (o.health > 0) return;
  o.health = 0; o.dead = 3; o.deaths++; player.jumpWait = 0; sound.fall(); say(`${nameOf(from)} put you down`, 2.8);
  NET.tellAll({ k: "down", by: from, h: isHead ? 1 : 0 }); sendState();
}
function onEvent(peer, e) {
  if (e.k === "hit") { if (e.r === online.round) hurt(peer.id, !!e.h); }
  else if (e.k === "down") {
    if (e.by !== NET.me) return say(`${nameOf(e.by)} put ${peer.name} down`, 2);
    if (online.rest > 0) return;
    online.downs++; marker.life = 0.35; marker.kind = "down"; sound.hit(!!e.h, true); say(`You put ${peer.name} down`, 2);
    if (online.downs >= FIRST_TO) {
      const results = [{ downs: online.downs, deaths: online.deaths }, ...others.list.map(o => ({ downs: Math.min(o.downs, FIRST_TO - 1), deaths: o.deaths }))].map((p, i) => ({ name: "Player " + (i + 1), ...p })); // the log is public, so names stay out;
      NET.tellAll({ k: "win", r: online.round }); NET.log(online.round, results); finish("You win the round");
    }
  } else if (e.k === "win" && e.r === online.round && online.rest <= 0) finish(`${peer.name} wins the round`);
  board(true);
}
function finish(text) { online.rest = 5; say(text + ". Next one starts in 5 seconds.", 4.8); }
function newRound(n) { Object.assign(online, { round: n & 255, rest: 0, downs: 0, deaths: 0, health: 100, dead: 0, safe: 2 }); rifle.ammo = T.rifle.magazine; rifle.reload = 0; if (playing) respawn(); board(true); }
function onState(peer, v) {
  others.state(peer, v); const o = others.find(peer.id); if (!o || o.round === online.round) { online.fresh = false; return; }
  const ahead = (o.round - online.round) & 255;
  if (online.fresh || (ahead < 128 && online.rest <= 0)) { online.fresh = false; newRound(o.round); }
}
const tipOf = new THREE.Vector3(), flat = V(0, 1, 0);
function onShot(peer, v) {
  const o = others.find(peer.id); if (!o || o.dead || v.byteLength !== 14) return;
  spot.set(v.getFloat32(1), v.getFloat32(5), v.getFloat32(9)); if (![spot.x, spot.y, spot.z].every(Number.isFinite)) return;
  o.sinceShot = 0; if (!playing) return;
  o.p.body.updateMatrixWorld(true); drawTracer(o.p.muzzle.getWorldPosition(tipOf), spot); if (v.getUint8(13)) burst(spot, flat, 0xf2efe6);
  sound.shot(30, 0.8 / (1 + Math.hypot(o.x - player.pos.x, o.z - player.pos.z) / 9));
}
function updateOnline(dt) {
  const o = online; o.safe -= dt; o.calm += dt;
  if (o.rest > 0 && (o.rest -= dt) <= 0) newRound(o.round + 1);
  if (playing) {
    if (o.dead > 0) { if ((o.dead -= dt) <= 0) { o.dead = 0; o.health = 100; o.safe = 1.5; rifle.ammo = T.rifle.magazine; rifle.reload = 0; body.rotation.x = 0; respawn(); } }
    else if (o.calm > 5 && o.health < 100) o.health = Math.min(100, o.health + 20 * dt);
  }
  others.update(dt);
  if (playing && (o.wait -= dt) <= 0) { o.wait = o.wait < -SEND ? SEND : o.wait + SEND; sendState(); }
}
// The list of players, top right. Names come from other people, so they only ever go in as text.
let boardText = "";
function board() {
  if (!online.on) return;
  const rows = [{ name: NET.name + " (you)", downs: online.downs, ping: "" }, ...others.list.map(o => ({ name: o.peer.name, downs: o.downs, ping: o.peer.ping ? Math.round(o.peer.ping) + " ms" : "", color: "#" + o.p.shirt.color.getHexString() }))].sort((a, b) => b.downs - a.downs);
  const now = JSON.stringify(rows); if (now === boardText) return; boardText = now;
  $("board").replaceChildren(...rows.flatMap(r => [r.name, r.downs, r.ping].map((t, i) => { const c = document.createElement("span"); c.textContent = t; if (!i && r.color) c.style.borderColor = r.color; return c; })));
  roomText();
}
function roomText() {
  const n = others.list.length + 1; $("room").textContent = online.on ? `${n} ${n === 1 ? "player" : "players"} here. ${n === 1 ? "Send the link to a friend." : `First to ${FIRST_TO} wins.`}` : "";
}
let invited = NET.available() ? (/^[a-z0-9]{4,12}$/.exec(new URLSearchParams(location.search).get("room")?.toLowerCase() ?? "")?.[0] ?? "") : "";
const nameField = $("name");
try { nameField.value = localStorage.getItem("shooter-name") ?? ""; } catch {}
nameField.addEventListener("change", () => { nameField.value = nameField.value.trim() && NET.clean(nameField.value); try { localStorage.setItem("shooter-name", nameField.value); } catch {} if (online.on) { NET.rename(nameField.value); board(); } });
function showOnline() {
  $("friends").hidden = !NET.available(); $("make").hidden = online.on || !!invited; $("share").hidden = !online.on;
  $("life").hidden = $("board").hidden = !online.on; $("accbox").hidden = online.on; $("what").textContent = online.on ? "Players down" : "Targets down";
  if (!$("play").disabled && !playing) $("play").textContent = online.on ? "Play" : invited ? "Join the room" : "Play"; roomText();
}
async function goOnline(code) {
  if (online.on) return; $("make").disabled = true; $("room").textContent = "Connecting";
  Object.assign(online, { on: true, health: 100, dead: 0, safe: 2, deaths: 0, downs: 0, round: 0, fresh: true, rest: 0 }); online.hits.clear();
  const url = new URL(location.href); url.searchParams.set("room", code); history.replaceState(null, "", url);
  showOnline(); $("room").textContent = "Connecting";
  try {
    await NET.join(code, nameField.value, { joined: p => { others.add(p); board(); sendState(); }, left: p => { others.remove(p); online.hits.delete(p.id); if (online.on) say(p.name + " left", 2); board(); }, state: onState, shot: onShot, event: onEvent, tick: () => { board(); if (!playing) sendState(); }, failed: offline });
    if (online.on) { invited = code; board(); roomText(); }
  } catch (e) { offline(e.message); }
  $("make").disabled = false;
}
function offline(why = "") {
  NET.leave(); online.on = false; online.dead = 0; invited = ""; boardText = ""; const url = new URL(location.href); url.searchParams.delete("room"); history.replaceState(null, "", url);
  if (playing) { respawn(); if (why) say(why, 5); } $("note").textContent = why; showOnline(); $("make").disabled = false; redraw = true;
}
$("make").addEventListener("click", () => goOnline(NET.random(6)));
$("leave").addEventListener("click", () => offline());
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(location.href); $("copy").textContent = "Copied"; } catch { $("note").textContent = "Copy this link: " + location.href; }
  setTimeout(() => $("copy").textContent = "Copy link", 2000);
});

let redraw = true; // a paused game draws once, then rests
// Resolution drops a level when frames run slow, and comes back when there is room.
const QUALITY = { levels: [1, 0.85, 0.7, 0.55], maxPixelRatio: 1.5, slowFrame: 1 / 52, fastFrame: 1 / 58 };
const quality = { level: 0, from: 0, before: 0, frames: 0, time: 0, calm: 0, raises: 0, locked: false };
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY.maxPixelRatio) * QUALITY.levels[quality.level]); renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix(); redraw = true;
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
const home = HOME({ sun, scene, camera, renderer, boxes, paint, body, legs, torso, arms, gun, head, flash, items: [
  { name: "Rifle", parts: RIFLE, state: () => `${rifle.ammo} of ${r0.magazine} rounds`, about: `${r0.bodyDamage} damage, ${r0.headDamage} to the head. ${r0.shotsPerSecond} shots a second. Reloads in ${r0.reloadTime} seconds.`, turn: -1.95, height: 1.1, zoom: 0.78 },
] });
respawn(); resize(); updateTargets(0); warmUp(); home.enter();
$("play").disabled = $("match").disabled = false; $("play").textContent = "Play"; showOnline();
requestAnimationFrame(frame);
window.game = { player, look, rifle, score, targets, input, update, respawn, renderer, setPlaying, quality, trace, lookBy, camera, home, body, online, others, SPAWNS }; // handle for testing in the console
}).catch(e => setTimeout(() => { throw e; }));
