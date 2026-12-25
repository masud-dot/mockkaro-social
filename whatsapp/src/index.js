// MockKaro WhatsApp auto-reply (Cloud API, coexistence with the WhatsApp Business app).
// Answers exam / price questions from the Google Sheet. Free-tier guard: counts our replies per
// calendar month (UTC) and pauses at WA_FREE_LIMIT, resuming automatically when the month resets.
// Goes quiet for 12h in any chat where the team replied by hand from the Business app.

const SITE = "https://mockkaro.in";
const TG = "https://t.me/mockkaro";
const SHEET = "1-QQ8XdWS_wPn3eDbBRChVYtqkGYUMyQAnvpcL1o0nr4";
const END = `\n\nFollow MockKaro for daily updates and join our Telegram 👉 ${TG}\n— MockKaro team`;

const month = () => new Date().toISOString().slice(0, 7);
const limit = (env) => Number(env.WA_FREE_LIMIT || 900);

async function used(env) {
  const r = await env.DB.prepare("SELECT sent FROM wa_usage WHERE month=?").bind(month()).first();
  return r ? r.sent : 0;
}

// ---------- sheet (shares the bot's 10-minute cache) ----------
function parseCsv(t) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
async function loadSheet(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='sheet_cache'").first().catch(() => null);
  if (row) { const c = JSON.parse(row.value); if (Date.now() - c.at < 6e5) return c.rows; }
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent("Exam price list")}&tq=${encodeURIComponent("select A,B,E,F,G,L")}`);
  if (!r.ok) { if (row) return JSON.parse(row.value).rows; return []; }
  const rows = parseCsv(await r.text()).slice(1).filter((x) => x[0] && x[3])
    .map(([exam, full, link, en, local, key]) => ({ exam, full, link, en, local, key }));
  if (rows.length) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('sheet_cache',?)").bind(JSON.stringify({ at: Date.now(), rows })).run();
  return rows;
}
const norm = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff]+/g, " ").trim()} `;
const STOP = new Set(["exam", "mock", "test", "the", "and", "of", "for", "2026", "2027"]);
function match(rows, text) {
  const t = norm(text);
  let best = null, len = 0;
  for (const r of rows) {
    if (r.key === "_general") continue;
    for (const name of [r.exam, r.key.replace(/-/g, " ")]) {
      const w = norm(name).trim().split(" ").filter((x) => x.length > 1 && !STOP.has(x));
      if (w.length && w.every((x) => t.includes(` ${x} `)) && w.join(" ").length > len) { best = r; len = w.join(" ").length; }
    }
  }
  return best;
}
const pickLang = (r, text) => (/[\u0900-\u097f\u0980-\u09ff]/.test(text) && r.local ? r.local : r.en);

// ---------- intents ----------
const RE = {
  support: /refund|payment|paise?\s*kat|deduct|failed|not\s*received|nahi\s*mila|login|password|पैसे|भुगतान|পেমেন্ট|টাকা\s*কেটে/i,
  price: /price|kitna|kitne|cost|charge|plan|subscription|\bpass\b|₹|\brs\.?\b|कीमत|दाम|कितना|প্রাইস|দাম|কত\s*টাকা/i,
  exams: /which\s*exam|kaun\s*s[ae]\s*exam|exam\s*list|all\s*exams|कौन\s*से|কোন\s*কোন/i,
  greet: /^\s*(hi+|hello|hey|hii+|namaste|namaskar|nomoshkar|mock|start|info|details?)\b|नमस्ते|নমস্কার/i,
};

async function answer(env, text) {
  const bn = /[\u0980-\u09FF]/.test(text);
  if (RE.support.test(text)) return { msg: bn ? "আপনার সমস্যাটা আমরা দেখছি। ইমেল আর পেমেন্ট আইডি এখানে লিখে দিন, আমাদের টিম শীঘ্রই উত্তর দেবে।\n— MockKaro team" : "Hum aapki problem dekh rahe hain. Apna email aur payment ID yahin likh dijiye, hamari team jaldi reply karegi.\n— MockKaro team", human: true };
  const rows = await loadSheet(env);
  const row = match(rows, text);
  if (row) return { msg: pickLang(row, text) + END };
  const gen = rows.find((x) => x.key === "_general");
  if (RE.price.test(text) && gen) return { msg: pickLang(gen, text) + END };
  if (RE.exams.test(text)) return { msg: (bn ? `সব পরীক্ষার মক টেস্ট এখানে 👇\n${SITE}/exams` : `Saare exams ki mock test list yahan hai 👇\n${SITE}/exams`) + END };
  if (RE.greet.test(text)) return { msg: (bn ? "নমস্কার! 🙏 কোন পরীক্ষার প্রস্তুতি নিচ্ছেন? পরীক্ষার নাম লিখুন (যেমন: WBP Constable, SSC GD), আমরা দাম আর লিংক পাঠিয়ে দেব।" : "Namaste! 🙏 Kis exam ki taiyari kar rahe ho? Exam ka naam likho (jaise: SSC GD, RRB NTPC), hum price aur link bhej denge.") + `\n\n${SITE}/exams` + END };
  return null; // anything else: leave it for the team
}

// ---------- WhatsApp send with free-tier guard ----------
async function send(env, to, body) {
  const n = await used(env);
  if (n >= limit(env)) {
    await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('wa_paused',?)").bind(month()).run();
    return { paused: true };
  }
  const r = await fetch(`https://graph.facebook.com/v21.0/${env.WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000), preview_url: true } }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.messages) await env.DB.prepare("INSERT INTO wa_usage(month,sent) VALUES(?,1) ON CONFLICT(month) DO UPDATE SET sent=sent+1").bind(month()).run();
  return j;
}

async function handle(env, value) {
  // Team replied by hand from the WhatsApp Business app: stay quiet in that chat for 12 hours.
  for (const e of value.message_echoes || []) {
    await env.DB.prepare("INSERT OR REPLACE INTO wa_quiet(user,until) VALUES(?,?)").bind(e.to, Date.now() + 12 * 3600e3).run();
  }
  for (const m of value.messages || []) {
    const seen = await env.DB.prepare("INSERT OR IGNORE INTO wa_seen(id,at) VALUES(?,?)").bind(m.id, Date.now()).run();
    if (!seen.meta.changes) continue; // Meta retried a webhook we already handled
    const text = m.text?.body || m.button?.text || m.interactive?.button_reply?.title || "";
    if (!text) continue;
    const q = await env.DB.prepare("SELECT until FROM wa_quiet WHERE user=?").bind(m.from).first();
    if (q && q.until > Date.now()) continue;
    const today = await env.DB.prepare("SELECT COUNT(*) c FROM replies WHERE platform='whatsapp' AND user_id=? AND created_at > datetime('now','-1 day')").bind(m.from).first();
    if (today.c >= 3) continue; // at most 3 bot replies per person per day
    const a = await answer(env, text);
    if (!a) continue;
    const r = await send(env, m.from, a.msg);
    if (r.paused) return;
    await env.DB.prepare("INSERT INTO replies(platform,kind,ext_id,user_id,ok,error) VALUES('whatsapp','dm',?,?,?,?)")
      .bind(m.id, m.from, r.messages ? 1 : 0, r.error ? r.error.message : null).run().catch(() => {});
    if (a.human) await env.DB.prepare("INSERT OR REPLACE INTO wa_quiet(user,until) VALUES(?,?)").bind(m.from, Date.now() + 12 * 3600e3).run();
  }
}

async function validSig(env, req, raw) {
  if (!env.WA_APP_SECRET) return true;
  const sig = req.headers.get("x-hub-signature-256") || "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.WA_APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  return sig === "sha256=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.pathname === "/wa" && req.method === "GET") {
      return u.searchParams.get("hub.verify_token") === env.WA_VERIFY ? new Response(u.searchParams.get("hub.challenge")) : new Response("forbidden", { status: 403 });
    }
    if (u.pathname === "/wa" && req.method === "POST") {
      const raw = await req.text();
      if (!(await validSig(env, req, raw))) return new Response("bad signature", { status: 401 });
      const body = JSON.parse(raw || "{}");
      for (const e of body.entry || []) for (const c of e.changes || []) ctx.waitUntil(handle(env, c.value || {}).catch(() => {}));
      return new Response("ok");
    }
    if (u.pathname === "/wa/status" && u.searchParams.get("t") === env.ADMIN_TOKEN) {
      const n = await used(env);
      return Response.json({ month: month(), sent: n, limit: limit(env), paused: n >= limit(env), ready: !!(env.WA_TOKEN && env.WA_PHONE_ID) });
    }
    return new Response("ok");
  },
  async scheduled(e, env) {
    // Daily tidy-up; the monthly counter itself resets because each month has its own row.
    await env.DB.prepare("DELETE FROM wa_seen WHERE at < ?").bind(Date.now() - 7 * 86400e3).run();
    await env.DB.prepare("DELETE FROM wa_quiet WHERE until < ?").bind(Date.now()).run();
  },
};
