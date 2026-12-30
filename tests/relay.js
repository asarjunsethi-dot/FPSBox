// Players behind a real relay (coturn) never learn each other's address. Needs turnserver installed. node tests/relay.js
const { chromium } = require("playwright"), { spawn } = require("child_process"), serve = require("./server"), handler = require("../api/relay");
let bad = 0; const check = (name, ok, info = "") => { if (!ok) bad++; console.log(ok ? "pass" : "FAIL", name, info); };
const ask = async (headers = {}) => { const out = { headers: {} }; await new Promise(ok => handler({ method: "GET", headers }, { setHeader(k, v) { out.headers[k] = v; }, set statusCode(v) { out.status = v; }, end(b) { out.body = JSON.parse(b); ok(); } })); return out; };
(async () => {
  // the server piece, with Cloudflare played by a stand in
  const real = fetch; let sent; const cloud = (status, body) => { globalThis.fetch = async (u, o) => { sent = { u, o }; return { ok: status < 300, status, json: async () => body }; }; };
  check("without keys: says there is no relay", (await ask()).body.relay === false);
  process.env.TURN_KEY_ID = "abc"; process.env.TURN_KEY_API_TOKEN = "secret-token";
  cloud(201, { iceServers: [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"] }, { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" }] });
  const a = await ask({ "sec-fetch-site": "same-origin" });
  check("with keys: passes on relay entries only", a.body.relay && a.body.servers.length === 1 && a.body.servers[0].urls.length === 2 && a.body.servers[0].username === "u"); check("asks Cloudflare properly", sent.u.endsWith("/keys/abc/credentials/generate-ice-servers") && sent.o.headers.authorization === "Bearer secret-token");
  check("the key never reaches the player", !JSON.stringify(a).includes("secret-token")); check("other sites are refused", (await ask({ "sec-fetch-site": "cross-site" })).status === 403);
  cloud(401, {}); const e = console.error; console.error = () => {}; const f = await ask(); console.error = e; check("a refused key is an error, not an open door", f.status === 502 && f.body.relay === undefined); globalThis.fetch = real; delete process.env.TURN_KEY_ID; delete process.env.TURN_KEY_API_TOKEN;

  const turn = spawn("turnserver", ["-n", "--listening-ip=127.0.0.1", "--relay-ip=127.0.0.1", "--listening-port=34780", "--user=u:c", "--realm=t", "--lt-cred-mech", "--allow-loopback-peers", "--cli-password=x", "--no-tls", "--no-dtls", "--log-file=stdout"], { stdio: "ignore" });
  const args = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"], b = await chromium.launch({ args });
  const pair = async (name, relay) => {
    const s = await serve(0, { relay }), seen = [], pages = [];
    for (const n of ["Ada", "Bob"]) { const p = await b.newPage({ viewport: { width: 300, height: 200 } }); pages.push(p); p.on("pageerror", e => check("page error", false, e.message)); await p.route("**fonts.g**", r => r.abort());
      p.on("websocket", w => w.on("framesent", d => { const t = d.payload.toString("latin1"); if (t.includes("candidate")) seen.push(...t.split("\\r\\n").filter(l => l.startsWith("a=candidate"))); })); await p.goto(s.url); await p.waitForFunction(() => window.game); await p.waitForTimeout(300); }
    const text = await pages[0].textContent("#room"); for (const p of pages) await p.evaluate(() => { game.goOnline(); });
    await pages[0].waitForFunction(() => game.others.list.length === 1); return { s, seen, pages, text, close: async () => { for (const p of pages) await p.close(); s.close(); } };
  };
  const json = (status, body) => (q, r) => { r.writeHead(status, { "content-type": "application/json" }); r.end(JSON.stringify(body)); };
  const x = await pair("relay", json(200, { relay: true, servers: [{ urls: ["turn:127.0.0.1:34780?transport=udp"], username: "u", credential: "c" }], hours: 4 })); const [p] = x.pages;
  await p.waitForFunction(() => [...NET.peers.values()][0].direct, null, { timeout: 15000 }).catch(() => {});
  const kind = await p.evaluate(async () => { const s = await [...NET.peers.values()][0].pc?.getStats(); if (!s) return "none"; const c = [...s.values()].find(v => v.type === "candidate-pair" && v.nominated); return c ? s.get(c.localCandidateId).candidateType + " to " + s.get(c.remoteCandidateId).candidateType : "none"; });
  check("the line runs through the relay on both sides", kind === "relay to relay", kind); check("only relay addresses are sent", x.seen.length > 0 && x.seen.every(l => / typ relay/.test(l) && !/raddr (?!0\.0\.0\.0)/.test(l)), x.seen.length + " addresses seen"); check("no warning on the home screen", !/address/.test(x.text)); await x.close();
  const y = await pair("broken", json(502, { error: "x" })); await y.pages[0].waitForTimeout(4000);
  check("relay broken: no direct line, still connected through Supabase", await y.pages[0].evaluate(() => { const q = [...NET.peers.values()][0]; return !q.direct && !q.pc && game.others.list[0].lastSeen > 0; }) && y.seen.length === 0); await y.close();
  const z = await pair("none", json(200, { relay: false })); await z.pages[0].waitForFunction(() => [...NET.peers.values()][0].direct, null, { timeout: 15000 }).then(() => check("no relay set up: direct, and the home screen says so", /internet address/.test(z.text)), () => check("no relay set up: direct", false)); await z.close();
  await b.close(); turn.kill(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("FAIL", e.message.slice(0, 300)); process.exit(1); });
