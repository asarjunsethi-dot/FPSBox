// Hands each player a short lived pass for the Cloudflare relay, so players never see each other's internet address.
// The long lived key stays here on the server, in two Vercel environment variables: TURN_KEY_ID and TURN_KEY_API_TOKEN.
const HOURS = 4;
module.exports = async (req, res) => {
  const answer = (status, body) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(JSON.stringify(body)); };
  const id = process.env.TURN_KEY_ID?.trim(), token = process.env.TURN_KEY_API_TOKEN?.trim();
  if (!id && !token) return answer(200, { relay: false }); // not set up: the game uses direct lines and says so
  const from = req.headers["sec-fetch-site"]; if (req.method !== "GET" || (from && from !== "same-origin")) return answer(403, { error: "only for the game" });
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`,
      { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify({ ttl: HOURS * 3600 }), signal: AbortSignal.timeout(5000) });
    if (!r.ok) { console.error("Cloudflare answered " + r.status); return answer(502, { error: "relay refused" }); }
    // only the relay entries, and not port 53, which browsers block
    const servers = [(await r.json()).iceServers].flat().map(s => ({ ...s, urls: [s.urls].flat().filter(u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)) })).filter(s => s.urls.length);
    if (!servers.length) return answer(502, { error: "no relay offered" });
    answer(200, { relay: true, servers, hours: HOURS });
  } catch (e) { console.error("Relay: " + e.message); answer(502, { error: "relay not reached" }); }
};
