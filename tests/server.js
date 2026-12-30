// Serves the game, and stands in for Supabase: the same live message protocol and the log_round call, all in memory.
// Run it by itself to try online play on one computer: node tests/server.js
const http = require("http"), fs = require("fs"), path = require("path"), { WebSocketServer } = require("ws");
const root = path.join(__dirname, "..", "public"), TYPES = { ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm", ".woff2": "font/woff2" };
module.exports = (port = 0, { delay = 0, online = true, relay = null } = {}) => new Promise(done => {
  const stats = { messages: 0, logs: [] };
  const server = http.createServer((q, r) => {
    const url = new URL(q.url, "http://x");
    if (url.pathname === "/rest/v1/rpc/log_round") { let s = ""; q.on("data", d => s += d).on("end", () => { stats.logs.push(JSON.parse(s)); r.writeHead(204); r.end(); }); return; }
    if (url.pathname === "/relay" && relay) return relay(q, r);
    if (url.pathname === "/js/config.js" && online) { r.writeHead(200, { "content-type": TYPES[".js"] }); return r.end('const CONFIG={supabaseUrl:location.origin,supabaseKey:"test",relayUrl:"' + (relay ? "/relay" : "") + '"}'); }
    const f = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
    if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }); r.end(fs.readFileSync(f));
  });
  const wss = new WebSocketServer({ server }), rooms = new Map(), later = f => setTimeout(f, delay);
  wss.on("connection", ws => {
    ws.on("message", (data, binary) => {
      if (binary) { // a broadcast: [3, five lengths and the encoding, join ref, ref, topic, event, extra, payload]
        const [, j, r, t, e, m] = data; let at = 7 + j + r; const topic = data.subarray(at, at + t), rest = data.subarray(at += t, at + e), body = data.subarray(at + e + m);
        const out = Buffer.concat([Buffer.from([4, t, e, 0, data[6]]), topic, rest, body]); stats.messages++;
        for (const c of rooms.get(topic.toString()) ?? []) if (c !== ws && c.readyState === 1) { stats.messages++; later(() => c.send(out)); }
        return;
      }
      const [join, ref, topic, event] = JSON.parse(data), room = rooms.get(topic) ?? rooms.set(topic, new Set()).get(topic);
      if (event === "phx_join") room.add(ws); if (event === "phx_leave") room.delete(ws);
      ws.send(JSON.stringify([join, ref, topic, "phx_reply", { status: "ok", response: event === "phx_join" ? { postgres_changes: [] } : {} }]));
    });
    ws.on("close", () => rooms.forEach(r => r.delete(ws)));
  });
  server.listen(port, () => done({ url: "http://localhost:" + server.address().port, stats, close: () => { wss.clients.forEach(c => c.terminate()); server.close(); } }));
});
if (require.main === module) module.exports(8080).then(s => console.log("Open " + s.url + " in two windows"));
