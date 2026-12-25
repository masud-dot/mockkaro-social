// MockKaro social bot — Cloudflare Worker (free tier)
// 1. Webhook: comment keyword -> public reply + private DM (FB Page + Instagram)
// 2. Webhook: DM keyword -> auto reply (inside Meta's 24h window)
// 3. Cron: Instagram hashtag discovery -> prospects queue for the dashboard
// 4. API for the Pages dashboard (token protected)

// Most specific first. slug = exam page on mockkaro.in (/<slug>); page = other site page.
const EXAMS = [
  { re: /clerkship|psc\s*clerk/i, exam: "WBPSC Clerkship", lang: "bn", slug: "wbpsc-clerkship" },
  { re: /\blda\b/i, exam: "WBPSC LDA", lang: "bn", slug: "wbpsc-lda" },
  { re: /\bido\b/i, exam: "WBPSC IDO", lang: "bn", slug: "wbpsc-ido" },
  { re: /wbpsc\s*vo|\bvo\b/i, exam: "WBPSC VO", lang: "bn", slug: "wbpsc-vo" },
  { re: /wb\s*tet|slst|primary\s*tet|প্রাথমিক/i, exam: "WB TET / SLST", lang: "bn", page: "west-bengal" },
  { re: /wbp|wb\s*police|kolkata\s*police|wbssc|wbcs|wbpsc|food\s*si|west\s*bengal|পুলিশ|বাংলা/i, exam: "West Bengal exam", lang: "bn", page: "west-bengal" },
  { re: /up\s*si\b|up\s*police\s*si|sub\s*inspector/i, exam: "UP Police SI", lang: "hi", slug: "up-police-si" },
  { re: /up\s*police|uppbpb/i, exam: "UP Police Constable", lang: "hi", slug: "up-police-constable" },
  { re: /uptet|up\s*tet/i, exam: "UPTET", lang: "hi", slug: "uptet-paper-1" },
  { re: /hssc|haryana\s*cet|cet\s*group\s*d/i, exam: "HSSC CET", lang: "hi", slug: "hssc-cet-group-d" },
  { re: /rajasthan\s*cet|rssb\s*cet/i, exam: "Rajasthan CET", lang: "hi", slug: "rajasthan-cet-graduation" },
  { re: /dsssb/i, exam: "DSSSB", lang: "hi", slug: "dsssb-mts" },
  { re: /uppsc|upsssc|bihar|bpsc|bssc|rajasthan|rpsc|mp\s*police|mppsc|haryana|jharkhand|jssc|uksssc|ukpsc|cgvyapam|cgssb/i, exam: "state exam", lang: "hi" },
  { re: /ntpc/i, exam: "RRB NTPC", lang: "hien", slug: "rrb-ntpc" },
  { re: /rrb\s*je|\bje\b|junior\s*engineer/i, exam: "RRB JE", lang: "hien", slug: "rrb-je" },
  { re: /afcat/i, exam: "AFCAT", lang: "hien", slug: "afcat" },
  { re: /coast\s*guard/i, exam: "Coast Guard", lang: "hien", slug: "coast-guard-assistant-commandant" },
  { re: /rbi/i, exam: "RBI Grade B / A", lang: "hien", slug: "rbi-grade-a" },
  { re: /icar/i, exam: "ICAR Technician", lang: "hien", slug: "icar-technical-assistant" },
  { re: /\bmts\b/i, exam: "SSC MTS", lang: "hien" },
  { re: /\bcpo\b/i, exam: "SSC CPO", lang: "hien" },
  { re: /\brpf\b/i, exam: "RPF", lang: "hien" },
  { re: /ctet|\btet\b|teacher/i, exam: "TET / teacher exam", lang: "hien" },
  { re: /agniveer|army|navy|air\s*force|defence/i, exam: "defence exam", lang: "hien" },
  { re: /ibps|\bsbi\b|bank/i, exam: "bank exam", lang: "hien" },
  { re: /group\s*d|grp\s*d/i, exam: "RRB Group D", lang: "hien", slug: "rrb-group-d" },
  { re: /alp/i, exam: "RRB ALP", lang: "hien", slug: "rrb-alp" },
  { re: /ssc\s*gd|\bgd\b/i, exam: "SSC GD", lang: "hien", slug: "ssc-gd" },
  { re: /chsl/i, exam: "SSC CHSL", lang: "hien", slug: "ssc-chsl" },
  { re: /cgl/i, exam: "SSC CGL", lang: "hien", slug: "ssc-cgl" },
];
const TRIGGER = /mock|test|link|free|details?|info|syllabus|pdf|notes|join|ntpc|group\s*d|alp|ssc|rrb|gd|chsl|cgl|police|লিংক|লিঙ্ক|মক|टेस्ट|लिंक|मॉक|chahiye|chai|dijiye|দিন/i;

// Keywords: built-in regex + dashboard list (D1 settings "keywords") + env TRIGGER_WORDS. Case-insensitive.
// English words match as whole words ("form" will not match "information"); Hindi/Bengali match anywhere.
async function getList(env, key, fallback = "") {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key=?").bind(key).first().catch(() => null);
  const raw = row?.value ?? fallback;
  return String(raw).split(",").map((w) => w.trim().toLowerCase().replace(/^#/, "")).filter(Boolean);
}
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function isTrigger(env, text) {
  if (TRIGGER.test(text)) return true;
  const t = String(text).toLowerCase();
  const words = [...(await getList(env, "keywords")), ...String(env.TRIGGER_WORDS || "").split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)];
  return words.some((w) => (/^[a-z0-9 ]+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${esc(w)}([^a-z0-9]|$)`).test(t) : t.includes(w)));
}

function detectExam(text) {
  for (const e of EXAMS) if (e.re.test(text)) return e;
  return { exam: "govt exam", lang: "hien" };
}

const examUrl = (env, e, src, campaign = "autoreply") =>
  `${env.SITE_URL}/${e.slug ? e.slug + "-mock-test" : e.page || ""}?utm_source=${src}&utm_medium=dm&utm_campaign=${campaign}`;

function dmText(env, e, src) {
  const link = examUrl(env, e, src);
  const tg = env.TELEGRAM_URL;
  if (e.lang === "bn")
    return `নমস্কার! ${e.exam}-এর প্রস্তুতির জন্য MockKaro-তে ফ্রি মক টেস্ট দিন 👇\n${link}\n\nনতুন চাকরির আপডেট পেতে আমাদের ফলো করুন আর Telegram চ্যানেলে যোগ দিন: ${tg}\n\nMock karo, pass karo!\n— MockKaro team`;
  if (e.lang === "hi")
    return `नमस्ते! ${e.exam} की तैयारी के लिए MockKaro पर फ्री मॉक टेस्ट दें 👇\n${link}\n\nनई जॉब अपडेट के लिए हमें फॉलो करें और Telegram चैनल जॉइन करें: ${tg}\n\nMock karo, pass karo!\n— MockKaro team`;
  return `नमस्ते! ${e.exam} की तैयारी के लिए फ्री मॉक टेस्ट 👇\nFree mock test for ${e.exam}:\n${link}\n\nफॉलो करें और Telegram जॉइन करें / Follow us & join Telegram for job updates: ${tg}\n\nMock karo, pass karo!\n— MockKaro team`;
}

const PUBLIC = {
  bn: ["ধন্যবাদ! লিংক আপনার ইনবক্সে পাঠানো হয়েছে 📩", "ইনবক্স চেক করুন, ফ্রি মক টেস্টের লিংক পাঠিয়েছি ✅", "পাঠানো হয়েছে! আপডেটের জন্য ফলো করুন 🙌"],
  hi: ["धन्यवाद! लिंक आपके इनबॉक्स में भेज दिया है 📩", "इनबॉक्स चेक करें, फ्री मॉक टेस्ट का लिंक भेजा है ✅", "भेज दिया! अपडेट के लिए फॉलो करें 🙌"],
  hien: ["Link sent to your inbox 📩 इनबॉक्स चेक करें!", "धन्यवाद! Free mock link DM में भेजा है ✅", "Sent! Follow for daily job updates 🙌"],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Our own reply texts: a comment that is one of these is ours (Facebook may hide "from" on Page replies).
function isOwnText(t) {
  const x = String(t).trim();
  return [...Object.values(PUBLIC).flat(), ...Object.values(OTHER).flat()].some((m) => m.trim() === x) || /MockKaro team\s*$/.test(x);
}
async function postReply(env, platform, commentId, message) {
  const r = platform === "instagram"
    ? await graph(env, `${commentId}/replies`, { ig: true, method: "POST", params: { message } })
    : await graph(env, `${commentId}/comments`, { method: "POST", params: { message } });
  if (r?.id) await logReply(env, { platform, kind: "own", extId: r.id, ok: true });
  return r;
}

// ---------- comment-for-resource campaigns (D1 settings "campaigns" = JSON [{word,url,label}]) ----------
const DEFAULT_CAMPAIGNS = [
  { word: "notes", url: "/notes", label: "free notes / study material" },
  { word: "pdf", url: "/notes", label: "free notes PDF" },
  { word: "pyq", url: "/notes", label: "previous year papers & notes" },
  { word: "quiz", url: "/quiz", label: "today's free quiz" },
  { word: "live", url: "/live", label: "Sunday free live mock" },
];
async function findCampaign(env, text) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='campaigns'").first().catch(() => null);
  let list = DEFAULT_CAMPAIGNS;
  try { if (row) list = JSON.parse(row.value); } catch {}
  const t = String(text).toLowerCase();
  return list.find((c) => new RegExp(`(^|[^a-z0-9])${esc(String(c.word).toLowerCase())}([^a-z0-9]|$)`).test(t)) || null;
}
function campaignText(env, c, e, src) {
  const url = /^https?:/.test(c.url) ? c.url : `${env.SITE_URL}${c.url}?utm_source=${src}&utm_medium=dm&utm_campaign=${encodeURIComponent(c.word)}`;
  const mock = examUrl(env, e, src, c.word);
  if (e.lang === "bn") return `নমস্কার! এই নিন ${c.label} 👇\n${url}\n\nফ্রি মক টেস্ট: ${mock}\n\nআপডেটের জন্য ফলো করুন আর Telegram-এ যোগ দিন: ${env.TELEGRAM_URL}\n\nMock karo, pass karo!\n— MockKaro team`;
  return `नमस्ते! Here is your ${c.label} 👇\n${url}\n\nFree mock test: ${mock}\n\nफॉलो करें और Telegram जॉइन करें / Follow us & join Telegram: ${env.TELEGRAM_URL}\n\nMock karo, pass karo!\n— MockKaro team`;
}

// ---------- exam price sheet (Google Sheet, public view link; auto-updated by the site scheduler) ----------
// Columns used: A exam, B full name, E link, F reply English, G reply local, L site key. Cached in D1 for 10 minutes.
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
  const id = env.SHEET_ID || "1-QQ8XdWS_wPn3eDbBRChVYtqkGYUMyQAnvpcL1o0nr4";
  const q = encodeURIComponent("select A,B,E,F,G,L");
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent("Exam price list")}&tq=${q}`);
  if (!r.ok) { if (row) return JSON.parse(row.value).rows; throw new Error("sheet HTTP " + r.status); }
  const rows = parseCsv(await r.text()).slice(1).filter((x) => x[0] && x[3])
    .map(([exam, full, link, en, local, key]) => ({ exam, full, link, en, local, key }));
  if (rows.length) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('sheet_cache',?)").bind(JSON.stringify({ at: Date.now(), rows })).run();
  return rows;
}
const norm = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9\u0900-\u097f\u0980-\u09ff]+/g, " ").trim()} `;
const STOP = new Set(["exam", "mock", "test", "the", "and", "of", "for", "2026", "2027"]);
// Find the sheet row for the exam named in the text: known slug first, then the row whose short name words all appear.
async function sheetMatch(env, text) {
  let rows;
  try { rows = await loadSheet(env); } catch { return null; }
  const t = norm(text);
  let best = null, bestLen = 0;
  for (const r of rows) {
    if (r.key === "_general") continue;
    for (const name of [r.exam, r.key.replace(/-/g, " ")]) {
      const words = norm(name).trim().split(" ").filter((w) => w.length > 1 && !STOP.has(w));
      if (words.length && words.every((w) => t.includes(` ${w} `)) && words.join(" ").length > bestLen) { best = r; bestLen = words.join(" ").length; }
    }
  }
  if (best) return best;
  const slug = detectExam(text).slug;
  return (slug && rows.find((x) => x.key === slug)) || null;
}
async function sheetGeneral(env) {
  try { return (await loadSheet(env)).find((x) => x.key === "_general") || null; } catch { return null; }
}
function sheetReply(r, text) {
  const local = /[\u0900-\u097f\u0980-\u09ff]/.test(text) && r.local;
  let msg = local ? r.local : r.en;
  if (msg.length > 990) msg = msg.slice(0, msg.lastIndexOf("\n", 990)); // Instagram DM limit is 1000 characters
  return msg;
}

// ---------- DM FAQ (prices are never hard-coded: the pricing page is the source) ----------
const FAQ = [
  { re: /refund|payment|paise?\s*kat|deduct|failed|not\s*received|nahi\s*mila|पैसे|भुगतान|পেমেন্ট|টাকা\s*কেটে/i, id: "support" },
  { re: /price|kitna|kitne|cost|charge|plan|subscription|\bpass\b|₹|\brs\.?\b|कीमत|दाम|कितना|প্রাইস|দাম|কত\s*টাকা/i, id: "price" },
  { re: /which\s*exam|kaun\s*s[ae]\s*exam|exam\s*list|all\s*exams|कौन\s*से|কোন\s*কোন/i, id: "exams" },
  { re: /\bapp\b|play\s*store|android|ऐप|অ্যাপ/i, id: "app" },
  { re: /hindi|bengali|bangla|english|language|भाषा|ভাষা/i, id: "lang" },
];
function faqAnswer(env, text, src) {
  const f = FAQ.find((x) => x.re.test(text));
  if (!f) return null;
  const u = (p) => `${env.SITE_URL}${p}?utm_source=${src}&utm_medium=dm&utm_campaign=faq`;
  const bn = /[\u0980-\u09FF]/.test(text);
  const end = `\n\nMock karo, pass karo!\n— MockKaro team`;
  const A = {
    support: bn ? `পেমেন্ট বা রিফান্ডের সমস্যার জন্য আপনার ইমেল আর পেমেন্ট আইডি সহ WhatsApp করুন: +91 91269 73832। আমরা দ্রুত সাহায্য করব।` : `Payment ya refund problem ke liye apna email aur payment ID WhatsApp karein: +91 91269 73832. Hum jaldi help karenge.`,
    price: bn ? `ফ্রি মক টেস্ট সবার জন্য ফ্রি। সব প্ল্যান ও দাম এখানে দেখুন 👇\n${u("/pricing")}` : `Free mock sabke liye free hai. Saare plans aur current price yahan dekhein 👇\n${u("/pricing")}`,
    exams: bn ? `কেন্দ্রীয় ও রাজ্যের সব পরীক্ষার মক এখানে 👇\n${u("/exams")}` : `Central aur state ke saare exams ki list yahan hai 👇\n${u("/exams")}`,
    app: bn ? `MockKaro ওয়েবসাইট অ্যাপের মতোই চলে: ${u("/")} খুলে "Add to Home screen" করুন। Android অ্যাপ শীঘ্রই আসছে।` : `MockKaro website app ki tarah chalti hai: ${u("/")} kholo aur "Add to Home screen" karo. Android app jaldi aa raha hai.`,
    lang: bn ? `মক টেস্ট English + Hindi-তে; পশ্চিমবঙ্গের পরীক্ষা Bengali + English-এ 👇\n${u("/exams")}` : `Mocks English + Hindi mein hain; West Bengal exams Bengali + English mein 👇\n${u("/exams")}`,
  };
  return A[f.id] + end;
}

// ---------- spam comments: hidden, never answered ----------
const SPAM = /https?:\/\/(?!(www\.)?mockkaro\.in)|www\.(?!mockkaro)|wa\.me|t\.me\/(?!mockkaro)|\bearn\b|income|investment|crypto|bitcoin|forex|trading\s*tips|followers|promotion|collab|loan|betting|casino|rummy|lottery/i;
async function hideComment(env, platform, commentId) {
  if (platform === "instagram") await graph(env, commentId, { ig: true, method: "POST", params: { hide: "true" } });
  else await graph(env, commentId, { method: "POST", params: { is_hidden: "true" } });
}

// ---------- helpers ----------
const json = (data, status = 200, env) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": env?.DASHBOARD_ORIGIN || "*",
      "access-control-allow-headers": "content-type,x-admin-token",
      "access-control-allow-methods": "GET,POST,OPTIONS",
    },
  });

// Instagram (new "Instagram login") uses graph.instagram.com + its own token, refreshed daily and kept in D1
async function igToken(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='ig_token'").first().catch(() => null);
  return row?.value || env.IG_ACCESS_TOKEN;
}
async function igUserId(env) {
  if (env.IG_USER_ID) return env.IG_USER_ID;
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='ig_user_id'").first().catch(() => null);
  if (row) return row.value;
  const me = await graph(env, "me", { ig: true, params: { fields: "user_id,username" } });
  await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('ig_user_id',?)").bind(String(me.user_id)).run();
  return String(me.user_id);
}
async function refreshIgToken(env) {
  const tok = await igToken(env);
  if (!tok || !String(tok).startsWith("IG")) return; // system-user tokens never expire
  const res = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(tok)}`);
  const data = await res.json().catch(() => ({}));
  if (data.access_token) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('ig_token',?)").bind(data.access_token).run();
}

async function graph(env, path, { method = "GET", params = {}, body, ig = false } = {}) {
  // Instagram-login tokens start with "IG" (graph.instagram.com). Unified-login / system-user tokens start with "EA" (graph.facebook.com).
  const token = ig ? (await igToken(env)) || env.PAGE_ACCESS_TOKEN : env.PAGE_ACCESS_TOKEN || (await pageInfo(env)).token;
  const host = ig && String(token).startsWith("IG") ? "graph.instagram.com" : "graph.facebook.com";
  const url = new URL(`https://${host}/${env.GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("access_token", token);
  const res = await fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
}

async function validSignature(env, raw, header) {
  for (const secret of [env.META_APP_SECRET, env.IG_APP_SECRET]) if (secret && (await checkSig(secret, raw, header))) return true;
  return false;
}
async function checkSig(secret, raw, header) {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function alreadyHandled(env, extId) {
  return !!(await env.DB.prepare("SELECT 1 FROM replies WHERE ext_id=?").bind(extId).first());
}
async function dmSentRecently(env, userId) {
  return !!(await env.DB.prepare("SELECT 1 FROM replies WHERE user_id=? AND ok=1 AND created_at > datetime('now','-1 day')").bind(userId).first());
}
async function logReply(env, r) {
  await env.DB.prepare("INSERT OR IGNORE INTO replies(platform,kind,ext_id,user_id,exam,ok,error) VALUES(?,?,?,?,?,?,?)")
    .bind(r.platform, r.kind, r.extId, r.userId || null, r.exam || null, r.ok ? 1 : 0, r.error || null).run();
}
async function addProspect(env, p) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO prospects(platform,source,ext_id,username,permalink,caption,hashtag,exam,score) VALUES(?,?,?,?,?,?,?,?,?)"
  ).bind(p.platform, p.source, p.extId, p.username || null, p.permalink || null, (p.caption || "").slice(0, 500), p.hashtag || null, p.exam || null, p.score || 0).run();
}

// ---------- webhook handlers ----------
async function handleComment(env, { platform, commentId, text, fromId, fromName, ownId }) {
  const ownIds = [env.PAGE_ID, env.IG_USER_ID, ownId];
  if (!text || !commentId || ownIds.includes(fromId)) return; // never reply to ourselves
  if (isOwnText(text)) return logReply(env, { platform, kind: "own", extId: commentId, userId: fromId, ok: true });
  if (await alreadyHandled(env, commentId)) return;
  if (SPAM.test(text)) {
    let ok = true, error;
    try { await hideComment(env, platform, commentId); } catch (err) { ok = false; error = String(err.message || err); }
    return logReply(env, { platform, kind: "hidden", extId: commentId, userId: fromId, ok, error });
  }
  const camp = await findCampaign(env, text);
  let row = camp ? null : await sheetMatch(env, text);
  if (!camp && !row && FAQ.find((x) => x.id === "price").re.test(text)) row = await sheetGeneral(env);
  if (!camp && !row && !(await isTrigger(env, text))) return replyOther(env, { platform, commentId, text, fromId });

  const e = detectExam(text);
  const src = platform === "instagram" ? "ig" : "fb";
  let ok = true, error;
  try {
    if (!(await dmSentRecently(env, fromId))) {
      // Private reply: 1 message per comment, allowed by Meta for comments on our own posts
      const ig = platform === "instagram";
      const txt = camp ? campaignText(env, camp, e, src) : row ? sheetReply(row, text) : dmText(env, e, src);
      await graph(env, ig ? `${ownId || (await igUserId(env))}/messages` : "me/messages", { ig, method: "POST", body: { recipient: { comment_id: commentId }, message: { text: txt } } });
    }
  } catch (err) {
    ok = false; error = String(err.message || err);
  }
  try {
    await postReply(env, platform, commentId, pick(PUBLIC[e.lang]));
  } catch (err) {
    ok = false; error = String(err.message || err);
  }
  await logReply(env, { platform, kind: "comment", extId: commentId, userId: fromId, exam: e.exam, ok, error });
  await addProspect(env, { platform, source: "commenter", extId: `${platform}:user:${fromId}`, username: fromName, caption: text, exam: e.exam, score: 90 });
}

// Any other comment: one friendly public reply (no DM), at most one per person every 12 hours.
const OTHER = {
  bn: ["কমেন্টের জন্য ধন্যবাদ! 🙌 ফ্রি মক টেস্টের জন্য আমাদের MOCK লিখে DM করো।", "ধন্যবাদ! 😊 প্রতিদিনের আপডেট পেতে MockKaro ফলো করো। ফ্রি মক চাইলে MOCK লিখে DM করো।", "পাশে থাকার জন্য ধন্যবাদ! 💪 MOCK লিখে DM করলেই ফ্রি মক লিঙ্ক পাবে।"],
  hi: ["कमेंट के लिए धन्यवाद! 🙌 फ्री मॉक टेस्ट के लिए हमें MOCK लिखकर DM करें।", "धन्यवाद! 😊 रोज़ के अपडेट के लिए MockKaro को फॉलो करें। फ्री मॉक के लिए MOCK लिखकर DM करें।", "साथ बने रहने के लिए धन्यवाद! 💪 MOCK लिखकर DM करें, फ्री मॉक लिंक मिल जाएगा।"],
  hien: ["Thanks for the comment! 🙌 Free mock test ke liye humein MOCK likhkar DM karo.", "Thank you! 😊 Daily exam updates ke liye MockKaro ko follow karo. Free mock ke liye DM us MOCK.", "Thanks for the support! 💪 DM us MOCK and get the free mock link."],
};
async function replyOther(env, { platform, commentId, text, fromId }) {
  const flag = await env.DB.prepare("SELECT value FROM settings WHERE key='reply_all'").first().catch(() => null);
  if (flag?.value === "off") return;
  if (/^[\s\p{Emoji_Presentation}\p{Extended_Pictographic}\u200d\ufe0f.!?]*$/u.test(text) && text.length < 3) return; // too short to answer
  const recentOther = await env.DB.prepare("SELECT 1 FROM replies WHERE user_id=? AND kind='comment-other' AND created_at > datetime('now','-12 hours')").bind(fromId).first();
  if (recentOther) return;
  const lang = /[\u0980-\u09FF]/.test(text) ? "bn" : /[\u0900-\u097F]/.test(text) ? "hi" : detectExam(text).lang;
  const msg = pick(OTHER[lang] || OTHER.hien);
  let ok = true, error;
  try {
    await postReply(env, platform, commentId, msg);
  } catch (err) {
    ok = false; error = String(err.message || err);
  }
  await logReply(env, { platform, kind: "comment-other", extId: commentId, userId: fromId, ok, error });
}

async function handleMessage(env, platform, m, ownId) {
  const text = m.message?.text;
  const mid = m.message?.mid;
  const sender = m.sender?.id;
  if (!text || !mid || m.message?.is_echo || [env.PAGE_ID, env.IG_USER_ID, ownId].includes(sender)) return;
  if (await alreadyHandled(env, mid)) return;
  const src = platform === "instagram" ? "ig" : "fb";
  const e = detectExam(text);
  // Order: FAQ answer (always, they asked) > resource campaign word > mock link (keyword or greeting, max 1 per 24h)
  let reply = null, kind = "faq";
  const f = FAQ.find((x) => x.re.test(text));
  if (f?.id === "support") reply = faqAnswer(env, text, src);
  if (!reply) {
    const row = await sheetMatch(env, text);
    if (row) { reply = sheetReply(row, text); kind = "sheet"; }
    else if (f?.id === "price") { const g = await sheetGeneral(env); if (g) { reply = sheetReply(g, text); kind = "sheet"; } }
  }
  if (!reply) reply = faqAnswer(env, text, src);
  if (!reply) {
    const camp = await findCampaign(env, text);
    if (camp) { reply = campaignText(env, camp, e, src); kind = "dm"; }
  }
  if (!reply) {
    if (!(await isTrigger(env, text)) && !/^(hi|hello|hey|namaste|নমস্কার|नमस्ते)\b/i.test(text.trim())) return;
    if (await dmSentRecently(env, sender)) return;
    reply = dmText(env, e, src); kind = "dm";
  }
  let ok = true, error;
  try {
    const ig = platform === "instagram";
    await graph(env, ig ? `${ownId || (await igUserId(env))}/messages` : "me/messages", {
      ig,
      method: "POST",
      body: { recipient: { id: sender }, messaging_type: "RESPONSE", message: { text: reply } },
    });
  } catch (err) { ok = false; error = String(err.message || err); }
  await logReply(env, { platform, kind, extId: mid, userId: sender, exam: e.exam, ok, error });
  await addProspect(env, { platform, source: "dm", extId: `${platform}:user:${sender}`, caption: text, exam: e.exam, score: 95 });
}

// ---------- chat menu: ice breakers on Messenger + Instagram (set daily, idempotent) ----------
const ICE = [
  { question: "Free mock test chahiye 🎯", payload: "MOCK" },
  { question: "Price kitna hai? 💰", payload: "PRICE" },
  { question: "Kaun se exams hain? 📚", payload: "EXAMS" },
  { question: "Payment problem 📞", payload: "SUPPORT" },
];
async function setupChatMenu(env) {
  const pg = await pageInfo(env);
  const out = {};
  const body = { ice_breakers: [{ locale: "default", call_to_actions: ICE }] };
  for (const platform of ["messenger", "instagram"]) {
    try {
      const url = `https://graph.facebook.com/${env.GRAPH_VERSION}/me/messenger_profile?platform=${platform}&access_token=${encodeURIComponent(pg.token)}`;
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(platform === "messenger" ? { ...body, get_started: { payload: "GET_STARTED" } } : body) });
      out[platform] = await r.json();
    } catch (e) { out[platform] = "ERROR: " + e.message; }
  }
  return out;
}

async function handleWebhook(env, body) {
  const platform = body.object === "instagram" ? "instagram" : "facebook";
  for (const entry of body.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      if (platform === "instagram" && ch.field === "comments")
        await handleComment(env, { platform, commentId: v.id, text: v.text, fromId: v.from?.id, fromName: v.from?.username, ownId: entry.id });
      if (platform === "facebook" && ch.field === "feed" && v.item === "comment" && v.verb === "add")
        await handleComment(env, { platform, commentId: v.comment_id, text: v.message, fromId: v.from?.id, fromName: v.from?.name });
    }
    for (const m of entry.messaging || []) await handleMessage(env, platform, m, platform === "instagram" ? entry.id : null);
  }
}

// ---------- daily hashtag discovery ----------
const SCORE_WORDS = /mock|test|preparation|taiyari|तैयारी|প্রস্তুতি|syllabus|exam|question|gk|reasoning|maths|ntpc|group\s*d|ssc|rrb|police|cut\s*off|admit|result/i;

async function hashtagId(env, name) {
  const row = await env.DB.prepare("SELECT ig_id FROM hashtags WHERE name=?").bind(name).first();
  if (row) return row.ig_id;
  const data = await graph(env, "ig_hashtag_search", { ig: true, params: { user_id: await igUserId(env), q: name } });
  const id = data.data?.[0]?.id;
  if (id) await env.DB.prepare("INSERT OR IGNORE INTO hashtags(name,ig_id) VALUES(?,?)").bind(name, id).run();
  return id;
}

async function discover(env) {
  const uid = await igUserId(env).catch(() => null);
  if (!(env.IG_ACCESS_TOKEN || env.PAGE_ACCESS_TOKEN) || !uid) {
    await env.DB.prepare("INSERT INTO runs(found,inserted,message) VALUES(0,0,?)").bind("skipped: hashtag search needs PAGE_ACCESS_TOKEN and IG_USER_ID").run();
    return { found: 0, inserted: 0, errors: ["Hashtag search needs IG_USER_ID and an access token. Comment/DM bot works without it."] };
  }
  const dbTags = await getList(env, "hashtags");
  const tags = (dbTags.length ? dbTags : env.HASHTAGS.split(",").map((s) => s.trim().replace(/^#/, "")).filter(Boolean)).slice(0, 25);
  const limit = parseInt(env.DAILY_PROSPECTS || "30", 10);
  const found = [];
  const errors = [];
  for (const tag of tags) {
    try {
      const id = await hashtagId(env, tag);
      if (!id) continue;
      const data = await graph(env, `${id}/recent_media`, { ig: true,
        params: { user_id: uid, fields: "id,caption,permalink,comments_count,like_count,timestamp", limit: "30" },
      });
      for (const m of data.data || []) {
        const ageH = (Date.now() - Date.parse(m.timestamp)) / 36e5;
        if (ageH > 72) continue;
        const cap = m.caption || "";
        let score = 30;
        if (SCORE_WORDS.test(cap)) score += 30;
        score += Math.min(20, (m.comments_count || 0) * 2);
        score += Math.min(10, Math.floor((m.like_count || 0) / 20));
        score += ageH < 24 ? 10 : 0;
        found.push({ platform: "instagram", source: "hashtag", extId: `ig:media:${m.id}`, permalink: m.permalink, caption: cap, hashtag: tag, exam: detectExam(`${tag} ${cap}`).exam, score: Math.min(score, 100) });
      }
    } catch (err) {
      errors.push(`${tag}: ${err.message}`);
    }
  }
  found.sort((a, b) => b.score - a.score);
  let inserted = 0;
  for (const p of found) {
    if (inserted >= limit) break;
    const before = await env.DB.prepare("SELECT 1 FROM prospects WHERE ext_id=?").bind(p.extId).first();
    if (before) continue;
    await addProspect(env, p);
    inserted++;
  }
  await env.DB.prepare("INSERT INTO runs(found,inserted,message) VALUES(?,?,?)").bind(found.length, inserted, errors.join(" | ").slice(0, 1000) || "ok").run();
  return { found: found.length, inserted, errors };
}

// ---------- comment polling (backup when Meta webhooks are not delivered) ----------
async function pollComments(env) {
  const igId = await igUserId(env).catch(() => null);
  if (!igId) return { error: "no IG user id" };
  const data = await graph(env, `${igId}/media`, { ig: true, params: { fields: "id,timestamp,comments.limit(50){id,text,username,timestamp,from}", limit: "12" } });
  let checked = 0, handled = 0;
  for (const m of data.data || []) {
    for (const c of m.comments?.data || []) {
      checked++;
      if ((Date.now() - Date.parse(c.timestamp)) / 36e5 > 48) continue;
      if (String(c.username).toLowerCase() === "mockkaro") continue;
      if (await alreadyHandled(env, c.id)) continue;
      await handleComment(env, { platform: "instagram", commentId: c.id, text: c.text, fromId: c.from?.id || `u:${c.username}`, fromName: c.username, ownId: igId });
      handled++;
    }
  }
  return { checked, handled };
}

// ---------- Facebook Page: page token, comment + Messenger polling ----------
// The system-user token can read the Page's own token from me/accounts; it is cached in D1 for a day.
async function pageInfo(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='page_info'").first().catch(() => null);
  if (row) {
    const c = JSON.parse(row.value);
    if (Date.now() - c.at < 864e5) return c;
  }
  const sys = await igToken(env);
  if (!sys) throw new Error("no access token");
  const r = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(sys)}`);
  const d = await r.json().catch(() => ({}));
  const pg = (d.data || []).find((p) => !env.PAGE_ID || p.id === env.PAGE_ID) || null;
  if (!pg) throw new Error(d.error?.message || "no Facebook Page on this token");
  const info = { id: pg.id, name: pg.name, token: pg.access_token, at: Date.now() };
  await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('page_info',?)").bind(JSON.stringify(info)).run();
  return info;
}

const recent = (t, h) => (Date.now() - Date.parse(t)) / 36e5 <= h;

async function pollFacebook(env) {
  const pg = await pageInfo(env);
  const data = await graph(env, `${pg.id}/feed`, { params: { fields: "id,created_time,comments.filter(toplevel).limit(50){id,message,from,created_time,parent}", limit: "10" } });
  let checked = 0, handled = 0;
  for (const post of data.data || []) {
    for (const c of post.comments?.data || []) {
      checked++;
      if (!recent(c.created_time, 48) || c.from?.id === pg.id || (await alreadyHandled(env, c.id))) continue;
      await handleComment(env, { platform: "facebook", commentId: c.id, text: c.message, fromId: c.from?.id || `c:${c.id}`, fromName: c.from?.name, ownId: pg.id });
      handled++;
    }
  }
  return { checked, handled };
}

// Inbox polling (Messenger + Instagram DMs): replies to the latest incoming message if it is a keyword or greeting.
async function pollInbox(env) {
  const pg = await pageInfo(env);
  const igId = await igUserId(env).catch(() => null);
  const out = {};
  for (const platform of ["messenger", "instagram"]) {
    try {
      const data = await graph(env, `${pg.id}/conversations`, { params: { platform, fields: "updated_time,messages.limit(1){id,message,from,created_time}", limit: "20" } });
      let handled = 0;
      for (const conv of data.data || []) {
        const m = conv.messages?.data?.[0];
        if (!m || !recent(m.created_time, 23) || [pg.id, igId].includes(m.from?.id)) continue;
        if (await alreadyHandled(env, m.id)) continue;
        await handleMessage(env, platform === "instagram" ? "instagram" : "facebook", { sender: { id: m.from?.id }, message: { mid: m.id, text: m.message } }, platform === "instagram" ? igId : null);
        handled++;
      }
      out[platform] = handled;
    } catch (e) {
      out[platform] = "ERROR: " + e.message;
    }
  }
  return out;
}

async function pollAll(env) {
  const run = (fn) => fn(env).catch((e) => ({ error: e.message }));
  return { instagram: await run(pollComments), facebook: await run(pollFacebook), inbox: await run(pollInbox) };
}

// ---------- setup check: token test + subscribe account to webhooks ----------
async function metaCheck(env) {
  const out = {};
  const tok = String((await igToken(env)) || env.PAGE_ACCESS_TOKEN || "");
  out.tokenType = tok.startsWith("IG") ? "instagram-login" : tok.startsWith("EA") ? "facebook/unified" : tok ? "unknown" : "missing";
  const step = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = "ERROR: " + e.message; } };
  if (out.tokenType === "instagram-login") {
    await step("me", () => graph(env, "me", { ig: true, params: { fields: "user_id,username" } }));
    await step("subscribe", () => graph(env, "me/subscribed_apps", { ig: true, method: "POST", params: { subscribed_fields: "comments,messages" } }));
    await step("subscribedNow", () => graph(env, "me/subscribed_apps", { ig: true }));
  } else {
    await step("me", () => graph(env, "me", { ig: true, params: { fields: "id,name" } }));
    await step("pages", () => graph(env, "me/accounts", { ig: true, params: { fields: "id,name,access_token,instagram_business_account{id,username}" } }));
    if (Array.isArray(out.pages?.data)) {
      for (const pg of out.pages.data) {
        const igId = pg.instagram_business_account?.id;
        if (igId) out.igUserId = igId;
        await step(`subscribe_page_${pg.id}`, async () => {
          const r = await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${pg.id}/subscribed_apps?subscribed_fields=feed,messages&access_token=${encodeURIComponent(pg.access_token)}`, { method: "POST" });
          return r.json();
        });
        delete pg.access_token;
      }
    }
    await step("igAccounts", () => graph(env, "me", { ig: true, params: { fields: "instagram_accounts{id,username}" } }));
  }
  if (out.igUserId) {
    const t = String((await igToken(env)) || env.PAGE_ACCESS_TOKEN);
    for (const host of ["graph.facebook.com", "graph.instagram.com"]) {
      await step(`subscribe_ig_${host}`, async () => {
        const r = await fetch(`https://${host}/${env.GRAPH_VERSION}/${out.igUserId}/subscribed_apps?subscribed_fields=comments,messages&access_token=${encodeURIComponent(t)}`, { method: "POST" });
        return r.json();
      });
    }
    await step("ig_subscribed_now", async () => (await fetch(`https://graph.facebook.com/${env.GRAPH_VERSION}/${out.igUserId}/subscribed_apps?access_token=${encodeURIComponent(t)}`)).json());
  }
  if (out.igUserId) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('ig_user_id',?)").bind(String(out.igUserId)).run();
  return out;
}

// ---------- dashboard API ----------
async function api(req, env, url) {
  if (req.headers.get("x-admin-token") !== env.ADMIN_TOKEN) return json({ error: "unauthorized" }, 401, env);
  const p = url.pathname;
  if (p === "/api/prospects" && req.method === "GET") {
    const status = url.searchParams.get("status") || "new";
    const { results } = await env.DB.prepare("SELECT * FROM prospects WHERE status=? ORDER BY score DESC, id DESC LIMIT 100").bind(status).all();
    return json(results, 200, env);
  }
  const m = p.match(/^\/api\/prospects\/(\d+)$/);
  if (m && req.method === "POST") {
    const { status } = await req.json();
    if (!["new", "done", "skip"].includes(status)) return json({ error: "bad status" }, 400, env);
    await env.DB.prepare("UPDATE prospects SET status=?, updated_at=datetime('now') WHERE id=?").bind(status, m[1]).run();
    return json({ ok: true }, 200, env);
  }
  if (p === "/api/stats") {
    const q = (sql) => env.DB.prepare(sql).first();
    const [today, week, errs, queue, doneToday, lastRun] = await Promise.all([
      q("SELECT COUNT(*) n FROM replies WHERE ok=1 AND created_at > datetime('now','start of day')"),
      q("SELECT COUNT(*) n FROM replies WHERE ok=1 AND created_at > datetime('now','-7 day')"),
      q("SELECT COUNT(*) n FROM replies WHERE ok=0 AND created_at > datetime('now','-7 day')"),
      q("SELECT COUNT(*) n FROM prospects WHERE status='new'"),
      q("SELECT COUNT(*) n FROM prospects WHERE status='done' AND updated_at > datetime('now','start of day')"),
      q("SELECT * FROM runs ORDER BY id DESC LIMIT 1"),
    ]);
    return json({ repliesToday: today.n, repliesWeek: week.n, errorsWeek: errs.n, queue: queue.n, doneToday: doneToday.n, lastRun }, 200, env);
  }
  if (p === "/api/settings" && req.method === "GET") {
    return json({ keywords: await getList(env, "keywords"), hashtags: await getList(env, "hashtags", env.HASHTAGS) }, 200, env);
  }
  if (p === "/api/settings" && req.method === "POST") {
    const body = await req.json();
    const clean = (arr, max) => [...new Set((arr || []).map((w) => String(w).trim().toLowerCase().replace(/^#/, "")).filter((w) => w && w.length <= 60))].slice(0, max);
    if (body.keywords) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('keywords',?)").bind(clean(body.keywords, 500).join(",")).run();
    if (body.hashtags) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('hashtags',?)").bind(clean(body.hashtags, 25).join(",")).run();
    return json({ ok: true }, 200, env);
  }
  if (p === "/api/run-discovery" && req.method === "POST") return json(await discover(env), 200, env);
  return json({ error: "not found" }, 404, env);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: json({}, 200, env).headers });
    if (url.pathname === "/api/meta-check" && url.searchParams.get("t") === env.ADMIN_TOKEN) return json(await metaCheck(env), 200, env);
    if (url.pathname === "/api/sheet-test" && url.searchParams.get("t") === env.ADMIN_TOKEN) {
      const q = url.searchParams.get("q") || "";
      const r = (await sheetMatch(env, q)) || (await sheetGeneral(env));
      return json({ q, matched: r?.exam, reply: r ? sheetReply(r, q) : null }, 200, env);
    }
    if (url.pathname === "/api/setup-menu" && url.searchParams.get("t") === env.ADMIN_TOKEN) return json(await setupChatMenu(env).catch((e) => ({ error: e.message })), 200, env);
    if (url.pathname === "/api/poll" && url.searchParams.get("t") === env.ADMIN_TOKEN) return json(await pollAll(env), 200, env);

    if (url.pathname === "/webhook") {
      if (req.method === "GET") {
        const ok = url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env.META_VERIFY_TOKEN;
        return ok ? new Response(url.searchParams.get("hub.challenge")) : new Response("forbidden", { status: 403 });
      }
      const raw = await req.text();
      if (!(await validSignature(env, raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
      ctx.waitUntil(handleWebhook(env, JSON.parse(raw)).catch((e) => console.error(e)));
      return new Response("EVENT_RECEIVED"); // answer Meta fast, work continues in background
    }
    if (url.pathname.startsWith("/api/")) return api(req, env, url);
    if (url.pathname === "/") return new Response("MockKaro social bot is running");
    return new Response("not found", { status: 404 });
  },
  async scheduled(event, env, ctx) {
    if (event.cron === "30 3 * * *") ctx.waitUntil(Promise.all([refreshIgToken(env).catch(() => {}), discover(env), setupChatMenu(env).catch(() => {})]));
    else ctx.waitUntil(pollAll(env));
  },
};
