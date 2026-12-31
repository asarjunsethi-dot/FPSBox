// What you read while playing: health and kills, scores, eliminations, chat, and the damage of each hit.
// Names and messages come from other people, so they only ever go in as text.
const HUD = camera => {
  const $ = id => document.getElementById(id), el = (tag, text = "", name = "") => { const e = document.createElement(tag); e.textContent = text; if (name) e.className = name; return e; };
  const store = { get(key) { try { return localStorage.getItem(key); } catch { return null; } }, set(key, v) { try { localStorage.setItem(key, v); } catch {} } };

  // ---- two short lists, newest at the bottom
  function line(list, parts, keep) { list.append(Object.assign(document.createElement("p"), { className: "new" })); list.lastChild.append(...parts); while (list.children.length > keep) list.firstChild.remove(); }
  const who = p => { const e = el("b", p.name); if (p.color) { e.className = "who"; e.style.borderColor = p.color; } return e; };
  const eliminated = (by, whom, weapon, head) => line($("feed"), [who(by), " eliminated ", whom.self ? "you" : who(whom), " ", el("i", weapon + (head ? ", head" : ""))], 4);
  const said = (from, text) => line($("chat"), [who(from), " ", text], 5);
  const note = text => line($("chat"), [el("i", text)], 5);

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
    const now = JSON.stringify([rows, extra]); if (now === written) return; written = now;
    $("board").replaceChildren(...[["", "Kills", "Deaths", "Ping"].map(t => el("i", t)), ...rows.map(r => [who(r), ...[r.downs, r.deaths, r.ping].map(t => el("span", t))])].flat()); $("extra").textContent = extra; $("extra").hidden = !extra;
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
  return { eliminated, said, note, pop, update, scores, typing, toggle: () => unfold(!open), get open() { return open; }, get chat() { return chat.checked; }, write() { if (chat.checked) field.focus({ preventScroll: true }); }, close: () => field.blur(), onSend(f) { send = f; } };
};
