// The bridge to the rules, which are written in Blood (see core/) and arrive as core.wasm.
let TUNING, LOOK; // how the game feels and how it looks, filled in from core/tuning.blood and core/look.blood
const CORE = (() => {
  let e, S, M, F, W, H, bodyAt, dummyAt, landAt, state, landed, score, trust, foes, solids, count, at, marks; const FOES = 32, SOLID = 9, FOE = 5, LAND = 9, PELLETS = 10, RIVALS = 5, GUNS = 3, TEXT = 65536;
  const views = () => { if (S?.buffer !== e.memory.buffer) { S = new Float64Array(e.memory.buffer, state, 128); M = new Float64Array(e.memory.buffer, score, 64); F = new Float64Array(e.memory.buffer, foes, FOES * FOE); W = new Float64Array(e.memory.buffer); H = new Float32Array(e.memory.buffer); } };
  const room = n => { const p = e.blood_alloc(n, 16) >>> 0; if (!p) throw new Error("not enough memory"); return p; };
  const camel = v => Array.isArray(v) ? v.map(camel) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/_(.)/g, (_, c) => c.toUpperCase()), camel(x)])) : v;

  // Makes plain looking properties that read and write the core's memory. Names in yes hold true or false.
  function link(object, names, yes = [], match = false) {
    for (const [name, field] of Object.entries(names)) {
      const i = (match ? marks : at)[field], bool = yes.includes(name); if (i === undefined) throw new Error("no field " + field);
      Object.defineProperty(object, name, { enumerable: true, get: match ? (bool ? () => M[i] !== 0 : () => M[i]) : bool ? () => S[i] !== 0 : () => S[i], set: match ? v => { M[i] = v; } : v => { S[i] = v; } });
    }
    return object;
  }
  // Something that moves: named fields in the core's memory, and the joints that core/motion.blood works out from them.
  function mover(names, run, joints) {
    const size = Object.keys(names).length, p = room(size * 8), out = room(joints * 64), o = {}; views();
    for (const [name, i] of Object.entries(names)) Object.defineProperty(o, Object.keys(camel({ [name]: 0 }))[0], { enumerable: true, get: () => W[p / 8 + i], set: v => { W[p / 8 + i] = v; } });
    o.clear = () => W.fill(0, p / 8, p / 8 + size); o.step = dt => { run()(p, dt, out, joints * 16); views(); }; o.joints = () => H.subarray(out / 4, out / 4 + joints * 16); o.clear(); return o;
  }
  const bring = list => { let n = 0; for (const t of list.slice(0, FOES)) { F[n++] = t.x; F[n++] = t.y; F[n++] = t.z; F[n++] = t.dead ? 1 : 0; F[n++] = t.k; } return n / FOE; };

  const core = {
    body: () => mover(bodyAt, () => e.core_body, 21), dummy: () => mover(dummyAt, () => e.core_dummy, 1),
    link, get: name => S[at[name]], set: o => { for (const k in o) S[at[k]] = o[k]; },
    async start() {
      const file = await fetch("core.wasm"); if (!file.ok) throw new Error("core.wasm did not arrive");
      e = (await WebAssembly.instantiate(await file.arrayBuffer())).instance.exports; e.__wasm_call_ctors?.();
      state = room(1024); score = room(512); trust = room(RIVALS * GUNS * 8); landed = room(PELLETS * LAND * 8); foes = room(FOES * FOE * 8); count = e.core_solid_count(); solids = room(count * SOLID * 8);
      new Float64Array(e.memory.buffer, solids, count * SOLID).fill(0); e.core_build(solids, count);
      // number every field, ask for the facts, and each name comes back with its place
      new Float64Array(e.memory.buffer, state, 128).forEach((_, i, a) => a[i] = i); new Float64Array(e.memory.buffer, score, 64).forEach((_, i, a) => a[i] = i);
      const sample = room(1024), text = room(TEXT), number = (p, n) => new Float64Array(e.memory.buffer, p, n).forEach((_, i, a) => a[i] = i); number(sample, 128); const n = e.core_facts(state, sample, score, sample, sample, text, TEXT); if (!n) throw new Error("the core gave no facts");
      const facts = JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, text, n))); e.blood_free(text, TEXT);
      e.blood_free(sample, 1024); at = facts.state; marks = facts.score; bodyAt = facts.body; dummyAt = facts.dummy; landAt = Object.entries(facts.landing); TUNING = camel(facts.tuning); core.targets = facts.targets; core.spawns = facts.spawns; LOOK = facts.look; views(); S.fill(0); M.fill(0); new Float64Array(e.memory.buffer, trust, RIVALS * GUNS).fill(0);
      core.player = link({}, { grounded: "grounded", height: "height", crouched: "crouched", coyote: "coyote", jumpWait: "jump_wait", sprinting: "sprinting", stepLag: "step_lag" }, ["grounded", "crouched", "sprinting"]);
      core.look = link({}, { yaw: "yaw", pitch: "pitch", side: "side", aim: "aim", dist: "dist", shoulder: "shoulder", fov: "fov", pivotY: "pivot_y", settle: "settle", settleYaw: "settle_yaw", kick: "kick", kickYaw: "kick_yaw", smooth: "smooth", turn: "turn", tilt: "tilt", x: "follow_x", z: "follow_z", reach: "reach", punch: "punch" });
      core.rifle = link({}, { gun: "gun", ammo: "ammo", cooldown: "cooldown", reload: "reload", bloom: "bloom", sinceShot: "since_shot", burst: "burst", click: "click" });
      core.online = link({}, { health: "health", dead: "dead", safe: "safe", calm: "calm", downs: "downs", deaths: "deaths", round: "round", fresh: "fresh", rest: "rest" }, ["fresh"], true);
      core.score = link({}, { shots: "shots", hits: "hits", downs: "targets_down" }, [], true);
    },
    move(list, dt) { e.core_move(solids, count, foes, bring(list), state, dt); views(); },
    fire(list, dt) { e.core_rifle(solids, count, foes, bring(list), state, dt, Math.random(), Math.random(), landed, PELLETS); views(); },
    // where each bullet or pellet of the last shot ended
    landings: () => Array.from({ length: core.get("fired") }, (_, i) => Object.fromEntries(landAt.map(([name, k]) => [name, W[landed / 8 + i * LAND + k]]))),
    changeGun: to => !!e.core_change_gun(state, to), refill: () => e.core_refill(state),
    damage: (gun, [head, body, legs], far) => e.core_blow(gun, head, body, legs, far),
    trace(list, d) { e.core_trace(solids, count, foes, bring(list), state, d.x, d.y, d.z); views(); },
    reload() { const before = core.rifle.reload; e.core_reload(state); return core.rifle.reload > before; },
    // health, scoring and rounds, see core/match.blood for what each answers
    match: Object.fromEntries(["enter", "resume", "scored", "lost", "follow", "fired", "landed"].map(n => [n, (...a) => e["core_match_" + n](score, ...a)]).concat([
      ["live", (playing, dt) => e.core_match_live(score, trust, RIVALS * GUNS, playing, dt)], ["hurt", (slot, gun, [head, body, legs], far) => e.core_match_hurt(score, trust, RIVALS * GUNS, slot, gun, head, body, legs, far)]])),
    practiceHit: (health, damage) => e.core_practice_hit(score, health, damage),
    spread: () => e.core_spread(state),
    blocked: (x, y, z, r, height, step) => !!e.core_blocked(solids, count, x, y, z, r, height, step),
    topAt: (i, x, z) => e.core_top(solids + i * SOLID * 8, x, z),
    solids: () => Array.from({ length: count }, (_, i) => { const [x, z, climbs, bottom, top, x0, x1, z0, z1] = new Float64Array(e.memory.buffer, solids + i * SOLID * 8, SOLID); return { x, z, climbs, bottom, top, x0, x1, z0, z1 }; }),
  };
  return core;
})();
