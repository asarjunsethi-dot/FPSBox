// Online play. Supabase introduces the players in an arena to each other, then the browsers talk directly,
// which is the shortest path there is. Anyone who cannot be reached directly is served through Supabase instead, at a lower rate.
const NET = (() => {
  const ICE = [{ urls: "stun:stun.l.google.com:19302" }], MAX = 6, SILENT = 12000; // someone silent this long has left; if they speak again they are met anew
  const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no letters that look like digits
  const random = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ALPHABET[b % ALPHABET.length]).join("");
  const me = random(10), peers = new Map(), text = new TextDecoder();
  let client = null, channel = null, room = "", name = "", on = {}, ready = false, timer = 0, lastRelay = 0, run = 0, since = 0;

  // Where a relay is set up (relayUrl in config.js, answered by relay/worker.js), every line goes through it and nobody's internet address is shown.
  // Only an empty relayUrl allows direct lines. If the relay merely fails, messages go through Supabase instead.
  const relay = { on: !!CONFIG.relayUrl, servers: null, at: 0, busy: null };
  const findRelay = () => relay.busy ??= fetch(CONFIG.relayUrl, { cache: "no-store", signal: AbortSignal.timeout(6000) }).then(r => r.json()).then(a => {
    if (a.servers?.length) { relay.servers = a.servers; relay.at = performance.now(); }
  }).catch(() => {}).finally(() => { relay.busy = null; });
  // Belt and braces: whatever the browser put in, only relay addresses leave this computer.
  const hide = sdp => relay.on ? sdp.split("\r\n").filter(l => !l.startsWith("a=candidate:") || / typ relay( |$)/.test(l)).map(l => l.replace(/ raddr \S+ rport \d+/, " raddr 0.0.0.0 rport 0")).join("\r\n") : sdp;

  const available = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseKey);
  const clean = (s, most = 16, or = "Player") => Array.from(String(s ?? "").slice(0, 2000).replace(/[\p{C}\s]+/gu, " ").trim()).slice(0, most).join("") || or;
  const load = () => window.RealtimeClient ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = "js/realtime.min.js"; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("The online part of the game did not load.")); }; document.head.append(s);
  });

  async function join(code, who, handlers) {
    leave(); const mine = ++run; room = code; name = clean(who); on = handlers;
    await Promise.all([load(), relay.on && !(relay.servers && performance.now() - relay.at < 3600000) ? findRelay() : 0]); if (mine !== run) return;
    client = new RealtimeClient(CONFIG.supabaseUrl.replace(/^http/, "ws").replace(/\/$/, "") + "/realtime/v1", { params: { apikey: CONFIG.supabaseKey } });
    const ch = channel = client.channel("room:" + code, { config: { broadcast: { self: false, ack: false } } });
    const hear = (event, use) => ch.on("broadcast", { event }, m => { const p = m.payload; if (ch === channel && p && typeof p.f === "string" && p.f !== me && (!p.t || p.t.includes(me))) use(p); });
    hear("hi", p => { const q = meet(p.f, p.n); if (q && !p.t) greet(p.f); });
    hear("full", () => { if (performance.now() - since < 5000) { leave(); handlers.full(); } }); // came last: try the next arena
    hear("bye", p => drop(p.f));
    hear("sig", p => { const q = meet(p.f, p.n); if (q) signal(q, p.d).catch(() => {}); });
    hear("s", p => { const q = peers.get(p.f); if (!q) return greet(p.f); if (!q.direct && typeof p.b === "string") take(q, Uint8Array.from(atob(p.b), c => c.charCodeAt(0)).buffer); });
    hear("e", p => { const q = peers.get(p.f); if (q) event(q, p.e); });
    await new Promise((ok, no) => {
      setTimeout(no, 10000, new Error("Could not reach the online service.")); // the library keeps trying in silence
      ch.subscribe((state, err) => {
        if (ch !== channel) return;
        ready = state === "SUBSCRIBED";
        if (ready) { since = performance.now(); greet(); ok(); }
        else if (state === "CHANNEL_ERROR" || state === "TIMED_OUT") no(new Error("Could not reach the online service. " + (err?.message || "")));
      });
    }).catch(e => { if (ch === channel) leave(); throw e; });
    if (ch !== channel) return;
    timer = setInterval(tend, 1000);
  }
  const cast = (event, payload) => { if (ready && channel) channel.send({ type: "broadcast", event, payload: { f: me, ...payload } }).catch?.(() => {}); };
  const greet = to => cast("hi", to ? { n: name, t: [to] } : { n: name });

  function meet(id, who) {
    let q = peers.get(id);
    if (!q) {
      if (peers.size >= MAX - 1) { cast("full", { t: [id] }); return null; }
      q = { id, name: clean(who), pc: null, fast: null, sure: null, direct: false, ping: 0, seen: performance.now(), tries: 0, retry: 0, asked: 0 };
      peers.set(id, q); on.joined(q); if (me < id) call(q);
    } else if (who) q.name = clean(who);
    q.seen = performance.now(); return q;
  }
  function drop(id) {
    const q = peers.get(id); if (!q) return;
    peers.delete(id); hangUp(q); on.left(q);
  }
  function hangUp(q) { const pc = q.pc; q.pc = q.fast = q.sure = null; q.direct = false; if (pc) { pc.onconnectionstatechange = null; pc.close(); } }

  // ---- direct lines. The player whose id sorts first makes the call, so both never call at once.
  function line(q) {
    hangUp(q); if (relay.on && !relay.servers) throw new Error("no relay yet");
    const pc = q.pc = new RTCPeerConnection(relay.on ? { iceServers: relay.servers, iceTransportPolicy: "relay" } : { iceServers: ICE });
    const wire = c => {
      if (c.label === "fast") { q.fast = c; c.binaryType = "arraybuffer"; c.onmessage = m => take(q, m.data); }
      else { q.sure = c; c.onmessage = m => { try { event(q, JSON.parse(m.data)); } catch {} }; }
      c.onopen = c.onclose = () => { if (q.pc === pc) q.direct = q.fast?.readyState === "open" && q.sure?.readyState === "open"; if (q.direct) q.tries = 0; };
    };
    pc.ondatachannel = e => wire(e.channel);
    pc.onconnectionstatechange = () => { if (q.pc === pc && pc.connectionState === "failed") { hangUp(q); q.retry = performance.now() + 4000; } };
    return { pc, wire };
  }
  // Send the whole description once, instead of a message for each address found: far fewer messages.
  const gathered = pc => pc.iceGatheringState === "complete" ? Promise.resolve() : new Promise(ok => { const t = setTimeout(ok, 1500); pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); ok(); } }); });
  async function describe(q, pc, d) { await pc.setLocalDescription(d); await gathered(pc); if (q.pc === pc) cast("sig", { t: [q.id], n: name, d: { type: pc.localDescription.type, sdp: hide(pc.localDescription.sdp) } }); }
  async function call(q) {
    if (relay.on && !relay.servers) { q.retry = performance.now() + 5000; return; }
    q.retry = performance.now() + 9000; q.tries++;
    try {
      const { pc, wire } = line(q);
      wire(pc.createDataChannel("fast", { ordered: false, maxRetransmits: 0 })); wire(pc.createDataChannel("sure"));
      await describe(q, pc, await pc.createOffer());
    } catch { hangUp(q); }
  }
  async function signal(q, d) {
    if (d?.type === "offer" && me > q.id) { const { pc } = line(q); await pc.setRemoteDescription(d); await describe(q, pc, await pc.createAnswer()); }
    else if (d?.type === "answer" && q.pc?.signalingState === "have-local-offer") await q.pc.setRemoteDescription(d);
  }

  // ---- messages. First byte: 1 where a player is, 2 ping, 3 its answer, 4 a shot.
  function take(q, buffer) {
    if (!(buffer instanceof ArrayBuffer) || !buffer.byteLength) return;
    const v = new DataView(buffer), kind = v.getUint8(0); q.seen = performance.now();
    try {
      if (kind === 1) on.state(q, v); else if (kind === 4) on.shot(q, v);
      else if (kind === 2 && buffer.byteLength === 9) { v.setUint8(0, 3); if (open(q)) q.fast.send(buffer); }
      else if (kind === 3) pinged(q, v.getFloat64(1));
    } catch {} // a damaged or foreign message is ignored
  }
  const pinged = (q, sent) => { const ms = performance.now() - sent; if (ms >= 0 && ms < 5000) q.ping = q.ping ? q.ping + (ms - q.ping) * 0.3 : ms; };
  function event(q, e) {
    if (!e || typeof e !== "object") return; q.seen = performance.now();
    if (e.k === "ping") return tell(q, { k: "pong", s: e.s }); if (e.k === "pong") return pinged(q, Number(e.s));
    on.event(q, e);
  }
  const open = q => q.direct && q.sure.readyState === "open" && q.fast.readyState === "open"; // a line that is closing refuses messages before it says so
  const tell = (q, e) => open(q) ? q.sure.send(JSON.stringify(e)) : cast("e", { t: [q.id], e });
  function tellAll(e) {
    const s = JSON.stringify(e), far = [];
    for (const q of peers.values()) if (open(q)) q.sure.send(s); else far.push(q.id);
    if (far.length) cast("e", { t: far, e });
  }
  const direct = b => { for (const q of peers.values()) if (open(q) && q.fast.bufferedAmount < 4096) q.fast.send(b); };
  // Supabase counts a message once for the sender and once for every listener, so the rate falls as the room fills.
  function state(buffer) {
    direct(buffer); const now = performance.now(), n = peers.size + 1; let far = null;
    for (const q of peers.values()) if (!q.direct) (far ??= []).push(q.id);
    if (!far || now - lastRelay < 1000 / Math.min(15, 70 / (n * n))) return;
    lastRelay = now; cast("s", { t: far, b: btoa(String.fromCharCode(...new Uint8Array(buffer))) });
  }
  function tend() {
    const now = performance.now(), age = now - relay.at;
    if (relay.on && (relay.servers ? age > 7200000 : true) && now - (relay.asked ?? -1e9) > 30000) { relay.asked = now; findRelay(); } // a fresh pass well before the old one ends
    for (const q of [...peers.values()]) {
      if (now - q.seen > SILENT) { drop(q.id); continue; }
      if (open(q)) { const v = new DataView(new ArrayBuffer(9)); v.setUint8(0, 2); v.setFloat64(1, now); q.fast.send(v.buffer); }
      else {
        if (now - q.asked > 4000) { q.asked = now; tell(q, { k: "ping", s: now }); }
        if (me < q.id && now > q.retry && q.tries < 4) call(q);
      }
    }
    on.tick();
  }
  function leave() {
    run++; clearInterval(timer); if (channel) cast("bye", {});
    for (const id of [...peers.keys()]) drop(id);
    const c = client; client = channel = null; ready = false; room = "";
    if (c) setTimeout(() => c.disconnect(), 200); // let the goodbye out first
  }
  addEventListener("pagehide", leave);

  // A finished round goes into the game log. The game never waits for it.
  function log(round, results) {
    return fetch(CONFIG.supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/log_round", { method: "POST", keepalive: true, headers: { apikey: CONFIG.supabaseKey, "content-type": "application/json" },
      body: JSON.stringify({ p_room: room, p_round: round, p_results: results }) }).then(r => r.ok, () => false);
  }
  return { relay, findRelay, me, peers, MAX, available, clean, random, join, leave, state, direct, tell, tellAll, log, rename(n) { name = clean(n); greet(); }, get room() { return room; }, get live() { return !!channel && ready; }, get name() { return name; } };
})();
