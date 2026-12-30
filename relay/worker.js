// Runs on Cloudflare. Hands each player a short lived pass for the relay, so players never see each other's internet address.
// The long lived key is stored inside this Worker as TURN_KEY_ID and TURN_KEY_API_TOKEN. It is never in this repository or in the game.
const HOURS = 4, GAME = "https://fpsbox.vercel.app";
export default {
  async fetch(request, env) {
    const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": GAME, vary: "Origin" } });
    if (request.method !== "GET" || request.headers.get("origin") !== GAME) return answer(403, { error: "only for the game" });
    const { success } = await env.LIMIT.limit({ key: request.headers.get("cf-connecting-ip") ?? "" });
    if (!success) return answer(429, { error: "too many requests" });
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
        { method: "POST", headers: { authorization: "Bearer " + env.TURN_KEY_API_TOKEN, "content-type": "application/json" }, body: JSON.stringify({ ttl: HOURS * 3600 }), signal: AbortSignal.timeout(5000) });
      if (!r.ok) return answer(502, { error: "relay refused " + r.status });
      // only the relay entries, and not port 53, which browsers block
      const servers = [(await r.json()).iceServers].flat().map(s => ({ ...s, urls: [s.urls].flat().filter(u => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)) })).filter(s => s.urls.length);
      return servers.length ? answer(200, { servers, hours: HOURS }) : answer(502, { error: "no relay offered" });
    } catch { return answer(502, { error: "relay not reached" }); }
  },
};
