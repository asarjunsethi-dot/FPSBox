// Hides bad language in names and messages. Works on what you see, so everyone chooses for themselves.
// English only, and a determined person finds a way round any list: that is what mute is for.
const WORDS = (() => {
  // kept scrambled, so nobody has to read them here. The first list counts anywhere in a word, the second only as a whole word.
  const list = t => atob(t).split(" "), inside = list("ZnVjayBtb3RoZXJmdWNrIG5pZ2dlciBuaWdnYSBmYWdnb3Qgd2V0YmFjayBjdW50IHdob3JlIGJpdGNoIGFzc2hvbGUgYXJzZWhvbGUgYmFzdGFyZCBidWxsc2hpdCBkaWNraGVhZCBjb2Nrc3VjayBqYWNrYXNzIGJsb3dqb2IgcGVkb3BoaWxlIHBhZWRvcGhpbGUgY2hpbGRwb3JuIGtpbGx5b3Vyc2VsZg=="), whole = new Set(list("ZmFnIGR5a2Ugc2hpdCBzaGl0dHkgc2hpdGhlYWQgYXNzIGFyc2UgZGljayBjb2NrIHB1c3N5IHByaWNrIHBpc3MgcmFwZSByYXBlcyByYXBlZCByYXBpbmcgcG9ybiBjdW0gcGVkbyBwYWVkbyBuYXppIGt5cyBnb29rIHRpdHMgaml6eiBwZW5pcyB2YWdpbmEgc3BpYyBjb29uIHBha2kgY2hpbmsgdHdhdCByYXBpc3Qgd2FuayBzbHV0IHJldGFyZCB0cmFubnkga2lrZSB3YW5rZXIgd2Fua2luZyBzbHV0cyBzbHV0dHkgcmV0YXJkZWQgcGFraXM="));
  const SAFE = /scunthorpe/;
  const LOOKS = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s", "!": "i", "|": "i", "+": "t" };
  const plain = t => t.normalize("NFKD").toLowerCase().replace(/./gu, c => LOOKS[c] ?? c).replace(/[^a-z]/g, "");
  function bad(t) {
    const w = plain(t.replace(/[!|+]+$/, "")); if (w.length < 3 || SAFE.test(w)) return false;
    const forms = [w, w.replace(/(.)\1{2,}/g, "$1$1"), w.replace(/(.)\1{2,}/g, "$1")], single = w.replace(/(.)\1+/g, "$1");
    if (forms.some(f => whole.has(f) || (f.endsWith("s") && whole.has(f.slice(0, -1))) || inside.some(x => f.includes(x)))) return true;
    return inside.some(x => !/(.)\1/.test(x) && single.includes(x)); // doubled letters
  }
  const stars = t => "*".repeat(Math.min(8, Array.from(t).length));
  function hide(text) {
    // letters spelled out one by one count as a word
    text = text.replace(/(?<![\p{L}\p{N}])(?:[\p{L}\p{N}@$!][\s._*-]+){2,}[\p{L}\p{N}@$!](?![\p{L}\p{N}])/gu, t => bad(t) ? stars(t.replace(/[\s._*-]/g, "")) : t);
    return text.split(/(\s+)/).map(t => {
      if (!bad(t)) return t.split(/([-_.,;:/"'()]+)/).map(p => bad(p) ? stars(p) : p).join("");
      const m = /^([^\p{L}\p{N}@$]*)(.*?)([^\p{L}\p{N}@$]*)$/u.exec(t); return m[1] + stars(m[2]) + m[3];
    }).join("");
  }
  const api = { on: true, hide, tidy: text => api.on ? hide(text) : text }; return api;
})();
if (typeof module !== "undefined") module.exports = WORDS;
