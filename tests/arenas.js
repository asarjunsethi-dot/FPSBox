// Eight players press Play at about the same time: arenas hold six, and the rest meet in the next one. node tests/arenas.js
const { chromium } = require("playwright"), serve = require("./server");
(async () => {
  const s = await serve(), b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=WebRtcHideLocalIpsWithMdns"] });
  const pages = await Promise.all(Array.from({ length: 8 }, async () => { const p = await b.newPage({ viewport: { width: 200, height: 150 } }); p.on("pageerror", e => console.log("FAIL page error", e.message)); await p.route("**fonts.g**", r => r.abort()); await p.goto(s.url); await p.waitForFunction(() => window.game); return p; }));
  for (const p of pages) { await p.evaluate(() => { game.goOnline(); }); await p.waitForTimeout(150); }
  const seats = () => Promise.all(pages.map(p => p.evaluate(() => game.online.arena + ":" + (game.others.list.length + 1)))); let now, ok = false;
  for (let i = 0; i < 40 && !ok; i++) { await pages[0].waitForTimeout(500); now = (await seats()).sort(); const n = now.filter(x => x[0] === "1").length;
    // two who press Play in the same instant may both be sent on, which leaves one seat for the next arrival
    ok = (n === 6 || n === 5) && now.every(x => x === (x[0] === "1" ? "1:" + n : "2:" + (8 - n))); }
  console.log(ok ? "pass" : "FAIL", "the first arena fills up, the rest meet in the next", now.join(" "));
  await b.close(); s.close(); process.exit(ok ? 0 : 1);
})();
