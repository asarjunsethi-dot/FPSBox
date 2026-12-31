// Real browsers play each other. node tests/online.js [relay]   "relay" blocks direct lines, so everything goes through the server.
const { chromium } = require("playwright"), serve = require("./server"), path = require("path"), relay = process.argv[2] === "relay";
const shots = path.join(__dirname, "..", "docs", "screenshots"); let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; console.log(ok ? "pass" : "FAIL", name, info); };
(async () => {
  const s = await serve(0, { delay: relay ? 40 : 0 }), browsers = [];
  const open = async (name, url, size = { width: 480, height: 300 }) => {
    const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=WebRtcHideLocalIpsWithMdns"] }); browsers.push(b);
    const p = await b.newPage({ viewport: size }); await p.route("**fonts.g**", r => r.abort());
    p.on("pageerror", e => check(name + " page error", false, e.message));
    if (relay) await p.addInitScript(() => { window.RTCPeerConnection = class { constructor() { throw new Error("blocked"); } }; });
    await p.goto(url); await p.waitForFunction(() => window.game); await p.evaluate(() => game.quality.locked = true); await p.fill("#name", name); await p.press("#name", "Tab"); return p;
  };
  const a = await open("Ada", s.url, relay ? undefined : { width: 1280, height: 720 });
  check("home says what Play does", /whoever is online/.test(await a.textContent("#room")));
  await a.click("#play"); await a.waitForFunction(() => NET.live); check("alone: practice targets", await a.evaluate(() => game.online.on && !game.versus() && game.foes().length === 12));
  const b = await open("<b>Bob</b>", s.url, relay ? undefined : { width: 960, height: 540 });
  await b.click("#play");
  const both = [a, b];
  for (const p of both) await p.waitForFunction(() => game.others.list.length === 1 && !game.others.list[0].away && game.others.list[0].samples.length, null, { timeout: 20000 });
  check("they meet without a link", !/room/.test(a.url()) && await a.evaluate(() => game.versus()));
  if (!relay) for (const p of both) await p.waitForFunction(() => [...NET.peers.values()].every(q => q.direct), null, { timeout: 15000 });
  check(relay ? "relayed" : "direct line", (await a.evaluate(() => [...NET.peers.values()][0].direct)) === !relay);
  await a.waitForTimeout(relay ? 6000 : 2500);
  check("ping known", (await a.evaluate(() => [...NET.peers.values()][0].ping)) > 0, (await a.evaluate(() => [...NET.peers.values()][0].ping.toFixed(1))) + " ms");
  check("name is text, not markup", await a.evaluate(() => !document.querySelector("#board b") && document.getElementById("board").textContent.includes("<b>Bob")));
  await b.evaluate(() => NET.rename("Bob")); await a.waitForFunction(() => game.others.list[0].peer.name === "Bob"); check("name can change", true);
  check("targets hidden", await a.evaluate(() => game.trace(new THREE.Vector3(0, 0, -1)) && game.targets.length > 0 && document.getElementById("accbox").hidden));

  // movement seen on the other side: smooth, and in the right place
  const put = (p, x, z, yaw) => p.evaluate(([x, z, yaw]) => { const g = game; g.player.pos.set(x, 0, z); g.player.vel.set(0, 0, 0); g.look.yaw = yaw; g.look.pitch = 0; g.online.safe = 0; }, [x, z, yaw]);
  await put(b, -28, 20, Math.PI / 2 * 0); await put(a, -10, 25, 0); await a.waitForTimeout(relay ? 1500 : 700);
  const track = a.evaluate(() => new Promise(ok => { const o = game.others.list[0], T = []; const t0 = performance.now(); (function f() { T.push([performance.now() - t0, o.z]); performance.now() - t0 < 2500 ? requestAnimationFrame(f) : ok(T); })(); }));
  await b.evaluate(() => game.input.keys.add("KeyW")); const T = await track; await b.evaluate(() => game.input.keys.clear()); await a.waitForTimeout(relay ? 1500 : 600);
  const jumps = T.slice(1).map((v, i) => Math.abs(v[1] - T[i][1]) / Math.max(8, v[0] - T[i][0]) * 1000), top = Math.max(...jumps); let backwards = 0; T.slice(1).forEach((v, i) => { if (v[1] - T[i][1] > 0.12) backwards++; });
  check("glides without jumps", top < 16 && backwards === 0, `top speed drawn ${top.toFixed(1)} m/s, real 4.6; steps back ${backwards}`);
  const [real, seen] = [await b.evaluate(() => game.player.pos.z), await a.evaluate(() => game.others.list[0].z)]; check("ends in the same place", Math.abs(real - seen) < 0.05, `${real.toFixed(2)} and ${seen.toFixed(2)}`);

  // how a rival moves is seen too: changing the magazine, and crouching with bent knees
  const joint = (n, k) => a.evaluate(([n, k]) => game.others.list[0].p.motion.joints()[n * 16 + k], [n, k]), tall = await joint(1, 13);
  await b.evaluate(() => { game.rifle.ammo = 3; game.rifle.reload = TUNING.rifle.reloadTime; game.input.crouch = true; });
  await a.waitForFunction(() => { const o = game.others.list[0]; return o.reloading && o.p.motion.reloadT > 0.1; }, null, { timeout: 8000 }).then(() => check("a rival's reload is seen", true), () => check("a rival's reload is seen", false));
  await a.waitForTimeout(relay ? 1500 : 700); const low = await joint(1, 13); check("a rival crouches", tall - low > 0.4, `head joint from ${tall.toFixed(2)} to ${low.toFixed(2)} m`); await b.evaluate(() => { game.input.crouch = false; });

  // Ada shoots Bob with the real rifle
  await put(b, -10, 12, Math.PI); await a.waitForTimeout(relay ? 2000 : 800);
  const aim = () => a.evaluate(() => { const g = game, o = g.others.list[0], c = TUNING.camera; g.input.aim = true; const px = g.player.pos.x + c.aimShoulder, dx = o.x - px, dz = o.z - g.player.pos.z; g.look.yaw = Math.atan2(-dx, -dz); g.look.pitch = Math.atan2(1.15 - 1.62, Math.hypot(dx, dz)); });
  await aim(); await a.waitForTimeout(900); await aim(); await a.waitForTimeout(300);
  if (!relay) await a.screenshot({ path: shots + "/online-play.png" });
  await a.evaluate(() => { const g = game, end = setInterval(() => { if (g.online.downs) { g.input.fire = false; clearInterval(end); } }, 5); g.input.fire = true; });
  await a.waitForFunction(() => game.online.downs === 1, null, { timeout: 15000 }); await a.evaluate(() => game.input.fire = false);
  check("Bob is down", await b.evaluate(() => game.online.deaths === 1 && game.online.dead > 0)); check("Bob is told by whom", (await b.textContent("#tip")).includes("Ada put you down"));
  if (!relay) { await b.waitForTimeout(300); await b.screenshot({ path: shots + "/online-down.png" }); }
  await b.waitForFunction(() => game.online.dead <= 0 && game.online.health === 100, null, { timeout: 15000 }); check("Bob is back", true);
  // paused: gone from the field, then back
  await b.evaluate(() => game.setPlaying(false)); await a.waitForFunction(() => game.others.list[0].away); check("paused player leaves the field", await a.evaluate(() => game.others.list[0].dead === 1));
  await b.evaluate(() => game.setPlaying(true)); await a.waitForFunction(() => !game.others.list[0].away);

  // a third player joins late, and the round ends
  const c = await open("Cy", s.url); await c.click("#play"); await a.waitForFunction(() => game.others.list.length === 2); await c.waitForFunction(() => game.others.list.length === 2, null, { timeout: 20000 });
  await c.waitForTimeout(2500); check("late player sees the score", await c.evaluate(() => game.others.list.some(o => o.peer.name === "Ada" && o.downs === 1)));
  await a.evaluate(() => { game.online.downs = 14; }); await b.evaluate(() => NET.tellAll({ k: "down", by: [...NET.peers.values()].find(p => p.name === "Ada").id, h: 0 }));
  await c.waitForFunction(() => game.online.rest > 0, null, { timeout: 8000 }); check("everyone hears who won", (await c.textContent("#tip")).includes("Ada wins"));
  for (const p of [a, b, c]) await p.waitForFunction(() => game.online.round === 1 && game.online.downs === 0, null, { timeout: 15000 }); check("next round starts for all", true);
  check("one log entry, without names", s.stats.logs.length === 1 && s.stats.logs[0].p_results.length === 3 && !/Ada|Bob|Cy/.test(JSON.stringify(s.stats.logs)), JSON.stringify(s.stats.logs[0]));
  if (!relay) { // how much does a room of three use of the server once the lines are up?
    await a.waitForFunction(() => [...NET.peers.values()].every(q => q.direct)); await c.waitForFunction(() => [...NET.peers.values()].every(q => q.direct)); const m = s.stats.messages; await a.waitForTimeout(4000); check("server is quiet during play", s.stats.messages - m < 5, (s.stats.messages - m) + " messages in 4 seconds");
  } else { const m = s.stats.messages; await a.waitForTimeout(4000); check("relay stays under the free limit", (s.stats.messages - m) / 4 < 100, ((s.stats.messages - m) / 4).toFixed(0) + " messages a second"); }
  await c.close({ runBeforeUnload: true }); await a.waitForFunction(() => game.others.list.length === 1, null, { timeout: 25000 }); check("leaving is noticed", true);
  await a.evaluate(() => { document.exitPointerLock(); game.setPlaying(false); }); await a.waitForTimeout(400); if (!relay) await a.screenshot({ path: shots + "/online-room.png" });
  await a.evaluate(() => { game.online.paused = performance.now() - 61000; }); await a.waitForFunction(() => !game.online.on, null, { timeout: 8000 }); check("away too long gives up the place", /Press Play/.test(await a.textContent("#note")));
  await b.waitForFunction(() => !game.versus(), null, { timeout: 8000 }); check("last one left practises again", await b.evaluate(() => game.foes().length === 12 && game.online.on));
  for (const x of browsers) await x.close(); s.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message.split("\n").slice(0, 4).join(" ")); process.exit(1); });
