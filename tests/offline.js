// The online service is down when Play is pressed, then comes back. node tests/offline.js
const { chromium } = require("playwright"), serve = require("./server");
(async () => {
  const s = await serve(), b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage(); let ok = true;
  const check = (name, good) => { ok &&= good; console.log(good ? "pass" : "FAIL", name); };
  p.on("pageerror", e => check("page error " + e.message, false)); await p.route("**fonts.g**", r => r.abort());
  await p.addInitScript(() => { const Real = WebSocket; window.WebSocket = class extends Real { constructor(u, q) { super(window.back ? u : "ws://localhost:1", q); } }; });
  await p.goto(s.url); await p.waitForFunction(() => window.game); await p.click("#play");
  await p.waitForFunction(() => /Practise/.test(document.getElementById("tip").textContent) && !document.getElementById("tip").hidden, null, { timeout: 15000 }).then(() => check("the player is told", true), () => check("the player is told", false));
  check("practice goes on", await p.evaluate(() => game.foes().length === 12 && !document.getElementById("hud").hidden));
  await p.evaluate(() => { window.back = true; }); await p.waitForFunction(() => NET.live, null, { timeout: 30000 }).then(() => check("it joins once the service is back", true), () => check("it joins once the service is back", false));
  await b.close(); s.close(); process.exit(ok ? 0 : 1);
})();
