// Copies finished rounds from Supabase into logs/rounds.jsonl, one round a line. Only new rounds are fetched.
const fs = require("fs"), path = require("path"), at = f => path.join(__dirname, "..", f), file = at("logs/rounds.jsonl");
const { supabaseUrl, supabaseKey } = new Function(fs.readFileSync(at("public/js/config.js"), "utf8") + ";return CONFIG")();
(async () => {
  if (!supabaseUrl || !supabaseKey) return console.log("Supabase is not connected yet. Nothing to copy.");
  const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean) : [];
  let last = old.length ? JSON.parse(old[old.length - 1]).id : 0, added = 0;
  for (;;) {
    const r = await fetch(supabaseUrl.replace(/\/$/, "") + "/rest/v1/rpc/rounds_after", { method: "POST", headers: { apikey: supabaseKey, "content-type": "application/json" }, body: JSON.stringify({ p_id: last }) });
    if (!r.ok) throw new Error("Supabase answered " + r.status);
    const rows = await r.json(); if (!rows.length) break;
    fs.appendFileSync(file, rows.map(x => JSON.stringify(x) + "\n").join("")); added += rows.length; last = rows[rows.length - 1].id;
  }
  console.log(added + " new rounds");
})().catch(e => { console.error(e.message); process.exit(1); });
