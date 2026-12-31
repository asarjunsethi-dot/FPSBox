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
  await a.click("#play"); await a.waitForFunction(() => NET.live); check("alone: practice targets", await a.evaluate(() => game.online.on && !game.versus() && game.foes().length === 16));
  const b = await open("<b>Bob</b>", s.url, relay ? undefined : { width: 960, height: 540 });
  await b.click("#play");
  const both = [a, b];
  for (const p of both) await p.waitForFunction(() => game.others.list.length === 1 && !game.others.list[0].away && game.others.list[0].samples.length, null, { timeout: 20000 });
  check("they meet without a link", !/room/.test(a.url()) && await a.evaluate(() => game.versus()));
  if (!relay) for (const p of both) await p.waitForFunction(() => [...NET.peers.values()].every(q => q.direct), null, { timeout: 15000 });
  check(relay ? "relayed" : "direct line", (await a.evaluate(() => [...NET.peers.values()][0].direct)) === !relay);
  await a.waitForTimeout(relay ? 6000 : 2500);
  check("ping known", (await a.evaluate(() => [...NET.peers.values()][0].ping)) > 0, (await a.evaluate(() => [...NET.peers.values()][0].ping.toFixed(1))) + " ms");
  check("name is text, not markup", await a.evaluate(() => !document.querySelector("#board b b") && document.getElementById("board").textContent.includes("<b>Bob")));
  await b.evaluate(() => NET.rename("Bob")); await a.waitForFunction(() => game.others.list[0].peer.name === "Bob"); check("name can change", true);
  check("targets hidden", await a.evaluate(() => game.trace(new THREE.Vector3(0, 0, -1)) && game.targets.length > 0 && !game.targets[0].meter.group.visible));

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
  await b.evaluate(() => { game.rifle.ammo = 3; game.rifle.reload = TUNING.guns[0].reloadTime; game.input.crouch = true; });
  await a.waitForFunction(() => { const o = game.others.list[0]; return o.reloading && o.p.motion.reloadT > 0.1; }, null, { timeout: 8000 }).then(() => check("a rival's reload is seen", true), () => check("a rival's reload is seen", false));
  await a.waitForTimeout(relay ? 1500 : 700); const low = await joint(1, 13); check("a rival crouches", tall - low > 0.4, `head joint from ${tall.toFixed(2)} to ${low.toFixed(2)} m`); await b.evaluate(() => { game.input.crouch = false; });

  // writing to each other, for real: Enter, type, Enter. The keys typed must not move the player.
  await a.bringToFront(); await a.keyboard.press("Enter"); const stood = await a.evaluate(() => game.player.pos.z); await a.keyboard.type("www <i>hi</i>"); await a.keyboard.press("Enter");
  await b.waitForFunction(() => document.getElementById("chat").textContent.includes("Ada www <i>hi</i>"), null, { timeout: 8000 }).then(() => check("a message arrives, as text", true), () => check("a message arrives, as text", false));
  check("writing does not move you", await a.evaluate(z => Math.abs(game.player.pos.z - z) < 0.05 && !game.hud.typing(), stood) && await b.evaluate(() => ![...document.querySelectorAll("#chat i")].some(e => e.textContent === "hi")));
  await a.evaluate(() => { for (let i = 0; i < 20; i++) NET.tellAll({ k: "chat", t: "flood" + i }); }); await b.waitForTimeout(relay ? 1500 : 500); check("floods are cut short", await b.evaluate(() => [...document.querySelectorAll("#chat p")].filter(p => /flood/.test(p.textContent)).length <= 4));
  for (const p of both) await p.evaluate(() => document.getElementById("chat").replaceChildren()); await a.evaluate(() => { game.hud.said({ name: "You", self: true }, "Hello Bob"); NET.tellAll({ k: "chat", t: "Hello Bob" }); }); // tidy for the pictures
  // bad language and mute
  const say = (page, t) => page.evaluate(t => NET.tellAll({ k: "chat", t }), t), read = page => page.evaluate(() => document.getElementById("chat").textContent), rude = Buffer.from("ZnVjaw==", "base64").toString();
  await a.waitForTimeout(6200); await say(b, "you " + rude + " nice"); await a.waitForFunction(() => /nice/.test(document.getElementById("chat").textContent), null, { timeout: 8000 }).catch(() => {}); check("bad language is hidden", (await read(a)).includes("you **** nice"), await read(a));
  const type = async t => { await a.bringToFront(); await a.waitForTimeout(750); await a.keyboard.press("Enter"); await a.keyboard.type(t); await a.keyboard.press("Enter"); };
  await type("/mute bob"); check("mute by name", /Bob is muted/.test(await read(a)) && !/mute/.test(await read(b)), await read(a)); await say(b, "silence1"); await a.waitForTimeout(relay ? 1500 : 600); check("a muted player is not heard", !/silence1/.test(await read(a)));
  check("the settings list who is here", await a.evaluate(() => document.querySelector("#people b").textContent === "Bob" && document.querySelector("#people button").textContent === "Unmute"));
  await a.evaluate(() => document.querySelector("#people button").click()); await say(b, "hello2"); check("and can unmute", await a.waitForFunction(() => /hello2/.test(document.getElementById("chat").textContent), null, { timeout: 8000 }).then(() => true, () => false));
  for (const p of both) await p.evaluate(() => { const c = document.getElementById("chat"); c.replaceChildren(); }); await a.evaluate(() => { game.hud.said({ name: "You", self: true }, "Hello Bob"); });
  // clothes travel along with every position
  await b.evaluate(() => { game.wear("shirt", 8); game.wear("trousers", 4); game.wear("hat", 3); game.wear("face", 3); }); await a.waitForTimeout(relay ? 1200 : 500);
  check("clothes are seen by others", await a.evaluate(() => { const o = game.others.list[0]; return o.outfit === (8 | 4 << 4 | 3 << 7 | 3 << 10) && o.p.shirt.color.getHex() === LOOK.players[7] && o.p.tall > 0.1 && o.gun === 0; }));
  await b.evaluate(() => { game.wear("shirt", 1); game.wear("trousers", 0); game.wear("hat", 1); game.wear("face", 0); }); await a.waitForTimeout(300);
  check("scores are folded, Tab opens them", await a.evaluate(() => document.getElementById("table").hidden)); await a.keyboard.press("Tab"); check("scores open", await a.evaluate(() => !document.getElementById("table").hidden && /Bob/.test(document.getElementById("board").textContent)));

  // Ada shoots Bob with the real rifle
  const TUNING_HEALTH = await a.evaluate(() => TUNING.versus.health);
  await put(b, -10, 12, Math.PI); await a.waitForTimeout(relay ? 2000 : 800);
  const aim = () => a.evaluate(() => { const g = game, o = g.others.list[0], c = TUNING.guns[g.rifle.gun]; g.input.aim = true; const px = g.player.pos.x + c.aimShoulder, dx = o.x - px, dz = o.z - g.player.pos.z; g.look.yaw = Math.atan2(-dx, -dz); g.look.pitch = Math.atan2(1.15 - 1.62, Math.hypot(dx, dz)); });
  await aim(); await a.waitForTimeout(900); await aim(); await a.waitForTimeout(300);
  if (!relay) await a.screenshot({ path: shots + "/online-play.png" });
  // one shot with each weapon first: the damage both sides work out is the same, and Bob's bar follows
  for (const [n, name] of [[2, "sniper"], [1, "shotgun"]]) {
    await b.evaluate(() => { game.online.health = TUNING.versus.health; game.online.safe = 0; }); await a.evaluate(n => { game.takeGun(n); document.getElementById("hits").querySelectorAll("span").forEach(e => { e.textContent = ""; }); }, n); await a.waitForTimeout(relay ? 1600 : 1100); await aim(); await a.waitForTimeout(250); await aim();
    await a.evaluate(() => { game.input.fire = true; }); await a.waitForFunction(() => game.rifle.sinceShot < 0.4); await a.evaluate(() => { game.input.fire = false; });
    await a.waitForTimeout(relay ? 1400 : 700); const said = await a.evaluate(() => [...document.querySelectorAll("#hits span")].reduce((t, e) => t + Number(e.textContent), 0)), lost = TUNING_HEALTH - await b.evaluate(() => game.online.health), bar = await a.evaluate(() => game.others.list[0].health);
    check(`${name}: same damage on both sides`, said > 20 && Math.abs(said - lost) < 1.01 && Math.abs(TUNING_HEALTH - lost - bar) <= 1, `shown ${said}, lost ${lost.toFixed(1)}, bar ${bar}`); check(`${name}: seen in the rival's hands`, await b.evaluate(n => game.others.list[0].gun === n, n));
  }
  check("shows where the hit came from", await b.evaluate(() => { const g = game, o = g.others.list[0], want = Math.atan2(o.x - g.player.pos.x, g.player.pos.z - o.z) + g.look.yaw, got = Number(/rotate\((.*)rad/.exec(document.getElementById("from").style.transform)?.[1]); return Math.abs(Math.sin((want - got) / 2)) < 0.05; }));
  await b.evaluate(() => { game.online.health = TUNING.versus.health; }); await a.evaluate(() => game.takeGun(0)); await a.waitForTimeout(600); await aim(); await a.waitForTimeout(relay ? 900 : 300); await aim();
  await a.evaluate(() => { const g = game, end = setInterval(() => { if (g.online.downs) { g.input.fire = false; clearInterval(end); } }, 5); g.input.fire = true; });
  await a.waitForFunction(() => game.online.downs === 1, null, { timeout: 15000 }); await a.evaluate(() => game.input.fire = false);
  check("Bob is down", await b.evaluate(() => game.online.deaths === 1 && game.online.dead > 0)); check("Bob is told by whom", (await b.textContent("#tip")).includes("Ada eliminated you"));
  for (const [p, line] of [[a, "You eliminated Bob Rifle"], [b, "Ada eliminated you Rifle"]]) check("elimination is listed", await p.waitForFunction(t => document.getElementById("feed").textContent.includes(t), line, { timeout: 6000 }).then(() => true, () => false), await p.textContent("#feed"));
  check("names and weapon have their own colours", await a.evaluate(() => { const c = e => getComputedStyle(e), p = document.querySelector("#feed p:last-child"), [you, bob] = p.querySelectorAll(".who"), w = p.querySelector("[class^=gun]"); return new Set([c(you).color, c(bob).color, c(p).color]).size === 3 && c(w).backgroundColor !== "rgba(0, 0, 0, 0)"; }));
  if (!relay) { await b.waitForTimeout(300); await b.screenshot({ path: shots + "/online-down.png" }); }
  await b.waitForFunction(() => game.online.dead <= 0 && game.online.health === TUNING.versus.health, null, { timeout: 15000 }); check("Bob is back", true);
  // paused: gone from the field, then back
  await b.evaluate(() => game.setPlaying(false)); await a.waitForFunction(() => game.others.list[0].away); check("paused player leaves the field", await a.evaluate(() => game.others.list[0].dead === 1));
  await b.evaluate(() => game.setPlaying(true)); await a.waitForFunction(() => !game.others.list[0].away);

  if (!relay) { // the line between them breaks: nobody notices more than a moment on the server, and a new line comes up
    check("a closing line raises no error", await a.evaluate(() => { const [q] = NET.peers.values(); q.sure.close(); q.fast.close(); try { NET.tell(q, { k: "none" }); NET.tellAll({ k: "none" }); NET.direct(new ArrayBuffer(28)); NET.state(new ArrayBuffer(28)); return true; } catch (e) { return e.message; } }) === true);
    check("a broken line is made anew", await a.waitForFunction(() => { const [q] = NET.peers.values(); return q?.direct; }, null, { timeout: 25000 }).then(() => true, () => false));
  }

  // a third player joins late, and the round ends
  const c = await open("Cy", s.url); await c.click("#play"); await a.waitForFunction(() => game.others.list.length === 2); await c.waitForFunction(() => game.others.list.length === 2, null, { timeout: 20000 });
  await c.waitForTimeout(2500); check("late player sees the score", await c.evaluate(() => game.others.list.some(o => o.peer.name === "Ada" && o.downs === 1)));
  await a.evaluate(() => { game.online.downs = 14; }); await b.evaluate(() => NET.tellAll({ k: "down", by: [...NET.peers.values()].find(p => p.name === "Ada").id, h: 0 }));
  await c.waitForFunction(() => game.online.rest > 0, null, { timeout: 8000 }); check("everyone hears who won", (await c.textContent("#tip")).includes("Ada wins"));
  for (const p of [a, b, c]) await p.waitForFunction(() => game.online.round === 1 && game.online.downs === 0, null, { timeout: 30000 }); check("next round starts for all", true);
  check("one log entry, without names", s.stats.logs.length === 1 && s.stats.logs[0].p_results.length === 3 && !/Ada|Bob|Cy/.test(JSON.stringify(s.stats.logs)), JSON.stringify(s.stats.logs[0]));
  if (!relay) { // how much does a room of three use of the server once the lines are up?
    await a.waitForFunction(() => [...NET.peers.values()].every(q => q.direct)); await c.waitForFunction(() => [...NET.peers.values()].every(q => q.direct)); const m = s.stats.messages; await a.waitForTimeout(4000); check("server is quiet during play", s.stats.messages - m < 5, (s.stats.messages - m) + " messages in 4 seconds");
  } else { const m = s.stats.messages; await a.waitForTimeout(4000); check("relay stays under the free limit", (s.stats.messages - m) / 4 < 100, ((s.stats.messages - m) / 4).toFixed(0) + " messages a second"); }
  await c.close({ runBeforeUnload: true }); await a.waitForFunction(() => game.others.list.length === 1, null, { timeout: 25000 }); check("leaving is noticed", true);
  await a.evaluate(() => { document.exitPointerLock(); game.setPlaying(false); }); await a.waitForTimeout(400); if (!relay) await a.screenshot({ path: shots + "/online-room.png" });
  await a.evaluate(() => { game.online.paused = performance.now() - 61000; }); await a.waitForFunction(() => !game.online.on, null, { timeout: 8000 }); check("away too long gives up the place", /Press Play/.test(await a.textContent("#note")));
  await b.waitForFunction(() => !game.versus(), null, { timeout: 8000 }); check("last one left practises again", await b.evaluate(() => game.foes().length === 16 && game.online.on));
  for (const x of browsers) await x.close(); s.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message.split("\n").slice(0, 4).join(" ")); process.exit(1); });
