// The home screen and its windows, at five sizes, with real clicks. node tests/home.js [folder for pictures]
const { chromium } = require("playwright"), serve = require("./server"), out = process.argv[2]; let bad = 0;
const check = (name, ok, info = "") => { if (!ok) bad++; console.log(ok ? "pass" : "FAIL", name, info); };
(async () => {
  const s = await serve(0), b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  await Promise.all([[1920, 1080], [1280, 720], [1024, 600], [844, 390], [390, 844]].map(async ([w, h]) => {
    const p = await b.newPage({ viewport: { width: w, height: h } }), at = `${w} by ${h}:`, wrong = []; p.on("pageerror", e => wrong.push(e.message));
    await p.goto(s.url); await p.waitForFunction(() => window.game); const open = id => p.evaluate(id => document.getElementById(id).open, id), shot = n => out && p.waitForTimeout(500).then(() => p.screenshot({ path: `${out}/${w}-${n}.png` }));
    const fits = () => p.evaluate(() => { // nothing sideways, and every button can be reached
      const root = document.querySelector("dialog[open]") ?? document.getElementById("menu"), over = [document.documentElement, ...root.querySelectorAll("*"), root].filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflowX !== "visible").map(e => e.id || e.className || e.tagName);
      const lost = [...root.querySelectorAll("button,input")].filter(e => e.offsetParent && !e.closest("[hidden]")).filter(e => { e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(hit && (e === hit || e.contains(hit) || hit.contains(e))); }).map(e => e.id || e.textContent.slice(0, 20)); return [...over, ...lost]; });
    const seen = await p.evaluate(() => { const r = document.getElementById("play").getBoundingClientRect(); return r.bottom <= innerHeight + 1; }); await shot("home"); const lost = await fits();
    check(at, seen && !lost.length, "home " + lost);
    for (const [icon, id] of [["#gear", "settings"], ["#to-shop", "shop"], ["#to-kit", "weapons"]]) {
      await p.click(icon); const was = await open(id); await shot(id); const lost = await fits(); if (id === "weapons" && w > 700 && await p.evaluate(() => { const d = document.getElementById("weapons"); return d.scrollHeight > d.clientHeight + 1; })) lost.push("needs scrolling"); await p.evaluate(id => { document.getElementById(id).scrollTop = 0; }, id); await p.click(`#${id} .shut`); const shut = !await open(id);
      await p.click(icon); await p.keyboard.press("Escape"); check(at, was && shut && !await open(id) && !lost.length, id + " " + lost);
    }
    await p.click("#to-shop"); await p.mouse.click(4, h / 2); check(at, !await open("shop"), "a click beside a window closes it");
    await p.click("#to-kit"); await p.locator(".item").nth(2).click(); check(at, await p.evaluate(() => game.rifle.gun === 2 && [...document.querySelectorAll(".item")].map(e => e.getAttribute("aria-pressed")).join() === "false,false,true"), "a weapon is taken"); await p.keyboard.press("Escape");
    await p.click("#to-wear"); await p.waitForTimeout(700); await shot("wear"); const playInView = await p.evaluate(() => { const r = document.getElementById("play").getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight + 1; }), close = await fits(); await p.locator("[aria-labelledby=wear-hat] button").nth(3).click(); await p.locator("[aria-labelledby=wear-shirt] button").nth(2).click(); check(at, !close.length && playInView &&  await p.evaluate(() => game.outfit.hat === 3 && game.outfit.shirt === 2), "clothes " + close); await p.click("#to-wear");
    await p.reload(); await p.waitForFunction(() => window.game); check(at, await p.evaluate(() => game.rifle.gun === 2 && game.outfit.hat === 3), "choices are kept"); check(at, !wrong.length, "no errors " + wrong); await p.close();
  }));
  await b.close(); s.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message.slice(0, 400)); process.exit(1); });
