// Aiming with real mouse buttons, and the crosshair settings. node tests/aim.js
const { chromium } = require("playwright"), serve = require("./server"); let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; console.log(ok ? "pass" : "FAIL", name, info); };
(async () => {
  const s = await serve(0, { online: false }), b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage({ viewport: { width: 640, height: 400 } });
  p.on("pageerror", e => check("no page errors", false, e.message)); await p.goto(s.url); await p.waitForFunction(() => window.game); await p.evaluate(() => game.setPlaying(true)); await p.mouse.move(320, 200);
  // the same hand movement has to move the crosshair equally far over the screen, half way through the zoom too
  const moved = await p.evaluate(() => { const g = game, out = []; g.look.smooth = 0;
    for (const n of [0, 1, 2]) { g.takeGun(n); for (const frames of [0, 3, 8, 60]) { g.input.aim = false; for (let i = 0; i < 60; i++) g.update(1 / 60); g.input.aim = true; for (let i = 0; i < frames; i++) g.update(1 / 60);
      const before = g.look.yaw; document.dispatchEvent(new MouseEvent("mousemove", { movementX: 10 })); const turned = Math.abs(g.look.yaw - before) || Math.abs(g.look.turn); out.push(turned / Math.tan(g.look.fov * Math.PI / 360)); } } g.input.aim = false; return out; });
  check("aim speed is steady through every zoom", moved.every(x => x > 0 && Math.abs(x / moved[0] - 1) < 0.03), moved.map(x => (x / moved[0]).toFixed(3)).join(" "));
  const aiming = () => p.evaluate(() => game.input.aim), right = { button: "right" };
  await p.mouse.down(right); const held = await aiming(); await p.mouse.up(right); check("aim while held", held && !await aiming());
  await p.evaluate(() => document.getElementById("switch").click()); await p.mouse.down(right); await p.mouse.up(right); const one = await aiming(); await p.mouse.down(right); await p.mouse.up(right); check("aim with one click", one && !await aiming());
  await p.evaluate(() => { document.querySelectorAll("#colour button")[2].click(); const f = document.getElementById("size"); f.value = 1.5; f.dispatchEvent(new Event("input")); f.dispatchEvent(new Event("change")); });
  await p.reload(); await p.waitForFunction(() => window.game); check("settings are kept", await p.evaluate(() => { const r = document.documentElement.style; return r.getPropertyValue("--aim") === "#1f64b0" && r.getPropertyValue("--size") === "1.5" && document.getElementById("switch").checked; }));
  await b.close(); s.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message); process.exit(1); });
