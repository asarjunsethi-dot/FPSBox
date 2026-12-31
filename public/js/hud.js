// What you read while playing: health and kills, scores, eliminations, chat, and the damage of each hit.
// Names and messages come from other people, so they only ever go in as text.
const HUD = camera => {
  const $ = id => document.getElementById(id), el = (tag, text = "", name = "") => { const e = document.createElement(tag); e.textContent = text; if (name) e.className = name; return e; };
  const store = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, v) { try { localStorage.setItem(key, v); } catch {} } };

  // ---- two short lists, newest at the bottom
  function line(list, parts, keep) { list.append(Object.assign(document.createElement("p"), { className: "new" })); list.lastChild.append(...parts); while (list.children.length > keep) list.firstChild.remove(); }
  // names in the colour of the shirt, darkened until they read well on paper
  const inks = new Map(), readable = c => {
    if (!inks.has(c)) { let rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); const light = () => rgb.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0); while (0.97 / (light() + 0.05) < 4.9) rgb = rgb.map(v => v * 0.95); inks.set(c, `rgb(${rgb.map(Math.round)})`); }
    return inks.get(c);
  };
  const who = p => { const e = el("b", WORDS.tidy(p.name), "who"); if (p.color) e.style.color = readable(p.color); return e; };
  const weapon = n => el("span", LOOK.figure.arms[n]?.name ?? "", "gun" + n);
  const eliminated = (by, whom, gun, head) => line($("feed"), [who(by), el("i", " eliminated "), who(whom.self ? { ...whom, name: "you" } : whom), " ", weapon(gun), ...(head ? [" ", el("em", "head")] : [])], 4);
  const said = (from, text) => line($("chat"), [who(from), " ", WORDS.tidy(text)], 5);
  const note = (...parts) => line($("chat"), parts.map(p => typeof p === "string" ? el("i", WORDS.tidy(p)) : who(p)), 5);

  // ---- numbers that rise from the spot you hit: the more it hurt, the bigger
  const POOL = 14, spot = new THREE.Vector3(), pops = Array.from({ length: POOL }, () => { const e = el("span"); e.hidden = true; $("hits").append(e); return { e, at: new THREE.Vector3(), life: 0, side: 0 }; }); let next = 0;
  function pop(at, text, zone) { // zone: 0 head, 1 body, 2 legs, 3 no damage
    const p = pops[next++ % POOL]; p.at.copy(at); p.at.y += 0.1; p.life = 0.8; p.side = next % 2 ? 1 : -1; p.e.textContent = text; p.e.className = ["head", "body", "legs", "none"][zone]; p.e.hidden = false;
  }
  function update(dt) {
    for (const p of pops) {
      if (p.life <= 0) continue; p.life -= dt; const t = 0.8 - p.life; spot.copy(p.at).project(camera);
      if (p.life <= 0 || spot.z > 1) { p.e.hidden = true; p.life = 0; continue; }
      const x = (spot.x + 1) / 2 * innerWidth + p.side * (16 + t * 34), y = (1 - spot.y) / 2 * innerHeight - 14 - 60 * t + 50 * t * t;
      p.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%) scale(${(1 + Math.max(0, 0.12 - t) * 5).toFixed(2)})`; p.e.style.opacity = Math.min(1, p.life * 4).toFixed(2);
    }
  }

  // ---- scores: folded away until you want them
  let open = store.get("shooter-scores") === "1"; const unfold = on => { open = on; $("table").hidden = !on; $("scores").classList.toggle("open", on); store.set("shooter-scores", on ? "1" : "0"); }; unfold(open);
  let written = "";
  function scores(rows, extra) {
    const now = JSON.stringify([rows, extra, WORDS.on]); if (now === written) return; written = now;
    $("board").replaceChildren(...[["", "Kills", "Deaths", "Ping"].map(t => el("i", t)), ...rows.map(r => [who(r), ...[r.downs, r.deaths, r.ping].map(t => el("span", t))])].flat()); $("extra").textContent = extra; $("extra").hidden = !extra;
  }

  // ---- crosshair: each weapon has its own, and it never shows less spread than there is
  const cross = $("cross"), ring = $("ring"), from = $("from"), won = $("won"); let hitFrom = null, fromLife = 0, wonLife = 0, wait = 0, turned = "";
  const progress = k => { k = Math.round(k * 50) / 50; if (k === wait) return; wait = k; ring.style.opacity = k > 0 && k < 1 ? 1 : 0; ring.style.strokeDashoffset = (100 * (1 - k)).toFixed(0); }; // 0 or 1 hides it
  const shotFrom = person => { hitFrom = person; fromLife = 1.3; };
  function aim(dt, x, z, yaw) { // where the last hit on you came from
    if (wonLife > 0 && (wonLife -= dt) <= 0) won.className = "";
    if (fromLife <= 0) return; fromLife -= dt; from.style.opacity = Math.max(0, Math.min(1, fromLife * 2)).toFixed(2);
    const now = `rotate(${(Math.atan2(hitFrom.x - x, z - hitFrom.z) + yaw).toFixed(3)}rad)`; if (now !== turned) from.style.transform = turned = now;
  }
  const victory = person => { won.replaceChildren("Eliminated ", who(person)); won.className = "on"; wonLife = 1.5; };
  const PAINT = ["#35353a", "#7a3fa0", "#1f64b0", "#1f7a45"], colours = [...document.querySelectorAll("#colour button")];
  const colour = n => { document.documentElement.style.setProperty("--aim", PAINT[n]); colours.forEach((b, i) => b.setAttribute("aria-pressed", i === n)); store.set("shooter-colour", n); };
  colours.forEach((b, i) => { b.style.setProperty("--c", PAINT[i]); b.addEventListener("click", () => colour(i)); }); colour(Number(store.get("shooter-colour")) in PAINT ? Number(store.get("shooter-colour")) : 0);

  // ---- bad language and mute
  const filter = $("filter"); filter.checked = store.get("shooter-filter") !== "0"; const setFilter = () => { WORDS.on = filter.checked; store.set("shooter-filter", filter.checked ? "1" : "0"); }; setFilter(); filter.addEventListener("change", setFilter);
  const muted = new Set(); let seated = "";
  const mute = (id, on) => { if (on) muted.add(id); else muted.delete(id); };
  function people(list) { // in the settings: everyone here, each with a mute button
    const now = JSON.stringify([list, [...muted], WORDS.on]); if (now === seated) return; seated = now; const had = document.activeElement?.dataset?.id; $("nobody").hidden = list.length > 0;
    $("people").replaceChildren(...list.map(p => { const row = el("div"), b = el("button", muted.has(p.id) ? "Unmute" : "Mute", "line"); b.type = "button"; b.dataset.id = p.id; b.setAttribute("aria-label", b.textContent + " " + WORDS.tidy(p.name)); b.addEventListener("click", () => { mute(p.id, !muted.has(p.id)); people(list); }); row.append(who(p), b); return row; }));
    if (had) [...$("people").querySelectorAll("button")].find(b => b.dataset.id === had)?.focus();
  }

  // ---- writing to the others. Enter opens the line and sends it.
  const field = $("say"); let last = -1e9, send = () => {};
  const typing = () => document.activeElement === field, chat = $("chatting");
  chat.checked = store.get("shooter-chat") !== "0"; const showChat = () => { $("talk").classList.toggle("quiet", !chat.checked); store.set("shooter-chat", chat.checked ? "1" : "0"); }; showChat(); chat.addEventListener("change", showChat);
  field.addEventListener("keydown", e => {
    e.stopPropagation(); if (e.isComposing) return; if (e.key === "Tab") e.preventDefault(); if (e.key === "Escape") field.blur(); if (e.key !== "Enter") return;
    e.preventDefault(); const text = NET.clean(field.value, 120, ""); if (text && performance.now() - last < 700) return; // no floods
    field.value = ""; field.blur(); if (text) { last = performance.now(); send(text); }
  });
  return { cross, progress, shotFrom, aim, victory, muted, mute, people, who, eliminated, said, note, pop, update, scores, typing, toggle: () => unfold(!open), get open() { return open; }, get chat() { return chat.checked; }, write() { if (chat.checked) field.focus({ preventScroll: true }); }, close: () => field.blur(), onSend(f) { send = f; } };
};
