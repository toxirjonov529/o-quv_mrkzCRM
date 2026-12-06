// O'quv Markaz CRM — Telegram bot serveri (hech qanday kutubxona kerak emas, Node 18+)
const http = require("http"), fs = require("fs"), path = require("path");
try { for (const l of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); } } catch (e) {}
const BOT_TOKEN = process.env.BOT_TOKEN, API_KEY = process.env.API_KEY, PORT = +process.env.PORT || 3000;
const TG = (process.env.TG_API || "https://api.telegram.org") + "/bot" + BOT_TOKEN;
const TGF = (process.env.TG_API || "https://api.telegram.org") + "/file/bot" + BOT_TOKEN;
const ADMINS = (process.env.ADMIN_IDS || "").split(",").map(s => s.trim()).filter(Boolean);
const AUTO_HOUR = process.env.AUTO_REMIND_HOUR === undefined || process.env.AUTO_REMIND_HOUR === "" ? -1 : +process.env.AUTO_REMIND_HOUR;
if (!BOT_TOKEN || !API_KEY) { console.error("❌ .env faylida BOT_TOKEN va API_KEY bo‘lishi shart (.env.example ga qarang)"); process.exit(1); }
const DATA = path.join(__dirname, "data.json"), FILES = path.join(__dirname, "files");
fs.mkdirSync(FILES, { recursive: true });
let S = { sync: { students: [], groups: [], tests: [], certs: [], debtors: [], month: "", center: "O‘quv Markaz", at: null }, links: {}, results: [], fileVer: {}, lastRemind: "" };
try { S = Object.assign(S, JSON.parse(fs.readFileSync(DATA, "utf8"))); } catch (e) {}
const save = () => fs.writeFileSync(DATA + ".tmp", JSON.stringify(S)) || fs.renameSync(DATA + ".tmp", DATA);
const sessions = {}; // chatId -> {testId,i,score,ans}
const fmt = n => Number(n).toLocaleString("ru-RU") + " so‘m";
const digits = p => String(p || "").replace(/\D/g, "").slice(-9);
const LET = ["A", "B", "C"];

/* ---------- Telegram API ---------- */
async function tg(method, body) {
  const r = await fetch(TG + "/" + method, { method: "POST", headers: body instanceof FormData ? {} : { "content-type": "application/json" }, body: body instanceof FormData ? body : JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(method + ": " + (j.description || r.status));
  return j.result;
}
const say = (chat_id, text, extra) => tg("sendMessage", { chat_id, text, ...extra });
const MENU = { reply_markup: { keyboard: [["📝 Test yechish"], ["🏅 Sertifikatlarim", "💳 To‘lov holati"]], resize_keyboard: true } };
const studentOf = chat => { const id = S.links[chat]; return id == null ? null : S.sync.students.find(s => s.id == id) || null; };
const chatOf = student => Object.keys(S.links).find(c => S.links[c] == student.id);
const isAdmin = id => ADMINS.includes(String(id));

async function sendCertFile(chat, c) {
  const fp = path.join(FILES, String(c.id));
  const cap = `🏅 ${c.course}${c.issuer ? " · " + c.issuer : ""}`;
  if (!fs.existsSync(fp)) return say(chat, cap + "\n(Fayl hali yuklanmagan)");
  const meta = JSON.parse(fs.readFileSync(fp + ".json", "utf8"));
  const fd = new FormData(); fd.append("chat_id", String(chat)); fd.append("caption", cap);
  const isImg = (meta.type || "").startsWith("image/");
  fd.append(isImg ? "photo" : "document", new Blob([fs.readFileSync(fp)], { type: meta.type }), meta.name || "sertifikat");
  return tg(isImg ? "sendPhoto" : "sendDocument", fd);
}
const certsOf = st => S.sync.certs.filter(c => String(c.student).trim().toLowerCase() === st.name.trim().toLowerCase());

/* ---------- Eslatma ---------- */
async function remindDebtors() {
  let sent = 0; const failed = [], notLinked = [];
  for (const d of S.sync.debtors) {
    const st = S.sync.students.find(s => s.id == d.id) || d, chat = chatOf(st);
    if (!chat) { notLinked.push(d.name); continue; }
    try { await say(chat, `Assalomu alaykum, ${d.name}!\n\n💳 ${S.sync.month || "Shu oy"} uchun to‘lov bo‘yicha qarzingiz: ${fmt(d.debt)}\n(To‘langan: ${fmt(d.paid)})\n\nIltimos, to‘lovni amalga oshiring. Rahmat! — ${S.sync.center}`); sent++; }
    catch (e) { failed.push(d.name); }
  }
  return { sent, failed, notLinked };
}

/* ---------- Bot mantiqi ---------- */
async function askQ(chat) {
  const ss = sessions[chat], t = S.sync.tests.find(x => x.id == ss.testId), q = t.questions[ss.i];
  const txt = `📝 ${t.name} — ${ss.i + 1}/${t.questions.length}\n\n${q.q}\n\n${LET.map((l, j) => `${l}) ${q.o[j]}`).join("\n")}`;
  return say(chat, txt, { reply_markup: { inline_keyboard: [LET.map((l, j) => ({ text: l, callback_data: `a:${ss.i}:${j}` }))] } });
}
async function finish(chat, st) {
  const ss = sessions[chat], t = S.sync.tests.find(x => x.id == ss.testId), n = t.questions.length, pct = Math.round(ss.score / n * 100);
  S.results.push({ rid: Date.now() + "-" + Math.floor(Math.random() * 1e4), testId: t.id, student: st.name, score: ss.score, total: n, pct, date: new Date().toISOString().slice(0, 10) });
  save(); delete sessions[chat];
  const wrong = ss.wrong.length ? "\n\nXato javoblar:\n" + ss.wrong.map(w => `${w.i + 1}. ${w.q}\n   ✅ To‘g‘ri: ${w.ok}`).join("\n") : "";
  return say(chat, `🏁 Test yakunlandi!\n\nNatija: ${ss.score}/${n} (${pct}%)\n${pct >= 80 ? "🎉 Ajoyib!" : pct >= 50 ? "👍 Yaxshi, mashq qiling" : "📚 Mavzuni takrorlang"}${wrong}`, MENU);
}
async function onMessage(m) {
  const chat = m.chat.id, text = (m.text || "").trim(), st = studentOf(chat);
  if (text === "/id") return say(chat, "Sizning ID: " + m.from.id);
  if (isAdmin(m.from.id)) {
    if (text === "/qarzdorlar") { const D = S.sync.debtors; return say(chat, D.length ? "⚠️ Qarzdorlar:\n" + D.map((d, i) => `${i + 1}. ${d.name} (${d.group}) — ${fmt(d.debt)}${chatOf(d) ? "" : " ⛔ bot ulanmagan"}`).join("\n") : "Qarzdor yo‘q 🎉"); }
    if (text === "/eslatma") { const r = await remindDebtors(); return say(chat, `📨 Yuborildi: ${r.sent}\nBot ulanmagan: ${r.notLinked.length ? r.notLinked.join(", ") : "—"}${r.failed.length ? "\nXato: " + r.failed.join(", ") : ""}`); }
    if (text === "/stat") return say(chat, `👥 O‘quvchilar: ${S.sync.students.length}\n🔗 Botga ulangan: ${Object.keys(S.links).length}\n📝 Testlar: ${S.sync.tests.length}\n✅ Yechilgan: ${S.results.length}\n🔄 Oxirgi sinxron: ${S.sync.at || "—"}`);
  }
    if (m.contact) {
    if (m.contact.user_id !== m.from.id) return say(chat, "Iltimos, faqat o‘zingizning raqamingizni yuboring (tugma orqali).");
    const s = S.sync.students.find(x => digits(x.phone) && digits(x.phone) === digits(m.contact.phone_number));
    if (!s) { console.log("❌ Raqam topilmadi. Botga kelgan raqam oxiri: …" + digits(m.contact.phone_number).slice(-4) + " | Bazadagi o‘quvchilar: " + (S.sync.students.map(x => x.name + " …" + digits(x.phone).slice(-4)).join(", ") || "— baza BO‘SH, CRM da Sinxronlash bosing —") + " | Oxirgi sinxron: " + (S.sync.at || "hech qachon")); return say(chat, "😕 Bu raqam markaz bazasida topilmadi. Administrator bilan bog‘laning."); }
    S.links[chat] = s.id; save();
    return say(chat, `✅ Xush kelibsiz, ${s.name}!\nGuruh: ${s.group}`, MENU);
  }
 
  if (text === "/start" || !st) {
    if (st) return say(chat, `Salom, ${st.name}! Menyudan tanlang 👇`, MENU);
    return say(chat, `Assalomu alaykum! 👋 ${S.sync.center} botiga xush kelibsiz.\n\nBoshlash uchun telefon raqamingizni yuboring (markazda ro‘yxatdan o‘tgan raqam).`, { reply_markup: { keyboard: [[{ text: "📱 Raqamni yuborish", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });
  }
  if (text.includes("Test yechish") || text === "/test") {
    const T = S.sync.tests.filter(t => t.group === st.group && (t.questions || []).length);
    if (!T.length) return say(chat, "Guruhingiz uchun hozircha test yo‘q.");
    return say(chat, "Testni tanlang:", { reply_markup: { inline_keyboard: T.map(t => [{ text: `${t.name} (${t.questions.length} savol)`, callback_data: "t:" + t.id }]) } });
  }
  if (text.includes("Sertifikatlarim") || text === "/sertifikat") {
    const C = certsOf(st); if (!C.length) return say(chat, "Sizda hali sertifikat yo‘q.");
    for (const c of C) await sendCertFile(chat, c).catch(e => say(chat, "⚠️ Yuborib bo‘lmadi: " + c.course));
    return;
  }
  if (text.includes("To‘lov holati") || text === "/tolov") {
    const d = S.sync.debtors.find(x => x.id == st.id);
    return say(chat, d ? `💳 ${S.sync.month}\nTo‘langan: ${fmt(d.paid)}\n⚠️ Qarz: ${fmt(d.debt)}` : `✅ ${S.sync.month || "Shu oy"} uchun qarzingiz yo‘q. Rahmat!`);
  }
  return say(chat, "Menyudan tanlang 👇", MENU);
}
async function onCallback(cb) {
  const chat = cb.message.chat.id, data = cb.data || "", st = studentOf(chat);
  await tg("answerCallbackQuery", { callback_query_id: cb.id }).catch(() => {});
  if (!st) return;
  const clear = () => tg("editMessageReplyMarkup", { chat_id: chat, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (data.startsWith("t:")) {
    const t = S.sync.tests.find(x => x.id == data.slice(2)); if (!t || !(t.questions || []).length) return say(chat, "Test topilmadi.");
    await clear(); sessions[chat] = { testId: t.id, i: 0, score: 0, wrong: [] }; return askQ(chat);
  }
  if (data.startsWith("a:")) {
    const ss = sessions[chat]; const [, i, j] = data.split(":").map((x, k) => k ? +x : x);
    if (!ss || i !== ss.i) return clear();
    await clear();
    const t = S.sync.tests.find(x => x.id == ss.testId), q = t.questions[i];
    if (j === q.c) { ss.score++; await say(chat, "✅ To‘g‘ri!"); }
    else { ss.wrong.push({ i, q: q.q, ok: `${LET[q.c]}) ${q.o[q.c]}` }); await say(chat, `❌ Noto‘g‘ri. To‘g‘ri javob: ${LET[q.c]}) ${q.o[q.c]}`); }
    ss.i++; return ss.i >= t.questions.length ? finish(chat, st) : askQ(chat);
  }
}
async function poll() {
  let off = 0;
  try { await tg("deleteWebhook", {}); } catch (e) {}
  const me = await tg("getMe").catch(e => { console.error("❌ BOT_TOKEN noto‘g‘ri yoki internet yo‘q:", e.message); process.exit(1); });
  console.log("🤖 Bot ishga tushdi: @" + me.username);
  for (;;) {
    try {
      const U = await tg("getUpdates", { offset: off, timeout: 25, allowed_updates: ["message", "callback_query"] });
      for (const u of U) { off = u.update_id + 1; try { if (u.message) await onMessage(u.message); else if (u.callback_query) await onCallback(u.callback_query); } catch (e) { console.error("update xato:", e.message); } }
    } catch (e) { console.error("poll xato:", e.message); await new Promise(r => setTimeout(r, 3000)); }
  }
}

/* ---------- HTTP API (CRM uchun) ---------- */
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,x-api-key,x-fname", "access-control-allow-methods": "GET,POST,PUT,OPTIONS", "access-control-allow-private-network": "true" };
const send = (res, code, obj) => { res.writeHead(code, { ...CORS, "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, no) => { const a = []; let n = 0; req.on("data", d => { n += d.length; if (n > 25e6) { no(new Error("katta")); req.destroy(); } else a.push(d); }); req.on("end", () => ok(Buffer.concat(a))); req.on("error", no); });
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/") return send(res, 200, { ok: true, name: "oquv-markaz-bot" });
    if (req.headers["x-api-key"] !== API_KEY) return send(res, 401, { error: "API kalit noto‘g‘ri" });
    if (url.pathname === "/api/ping") return send(res, 200, { ok: true });
    if (url.pathname === "/api/sync" && req.method === "POST") {
      const p = JSON.parse((await body(req)).toString() || "{}");
      S.sync = { students: p.students || [], groups: p.groups || [], tests: p.tests || [], certs: p.certs || [], debtors: p.debtors || [], month: p.month || "", center: p.center || "O‘quv Markaz", at: new Date().toLocaleString("ru-RU") };
      for (const k of Object.keys(S.links)) if (!S.sync.students.some(s => s.id == S.links[k])) delete S.links[k];
      save();
      const files = S.sync.certs.filter(c => c.ver && S.fileVer[c.id] === c.ver && fs.existsSync(path.join(FILES, String(c.id)))).map(c => c.id);
      const linked = S.sync.students.filter(s => chatOf(s)).map(s => s.id);
      return send(res, 200, { ok: true, files, linked, results: S.results, admins: ADMINS.length });
    }
    let m;
    if ((m = url.pathname.match(/^\/api\/file\/(\d+)$/)) && req.method === "PUT") {
      const id = m[1], buf = await body(req), type = req.headers["content-type"] || "application/octet-stream", name = decodeURIComponent(req.headers["x-fname"] || "sertifikat");
      fs.writeFileSync(path.join(FILES, id), buf); fs.writeFileSync(path.join(FILES, id + ".json"), JSON.stringify({ type, name }));
      const c = S.sync.certs.find(x => String(x.id) === id); if (c) S.fileVer[id] = c.ver; save();
      return send(res, 200, { ok: true, size: buf.length });
    }
    if (url.pathname === "/api/remind" && req.method === "POST") return send(res, 200, { ok: true, ...(await remindDebtors()) });
    if (url.pathname === "/api/sendcert" && req.method === "POST") {
      const { certId } = JSON.parse((await body(req)).toString() || "{}"), c = S.sync.certs.find(x => String(x.id) === String(certId));
      if (!c) return send(res, 404, { error: "Sertifikat topilmadi (avval sinxronlang)" });
      const st = S.sync.students.find(s => s.name.trim().toLowerCase() === String(c.student).trim().toLowerCase());
      if (!st) return send(res, 400, { error: `“${c.student}” o‘quvchilar ro‘yxatida yo‘q` });
      const chat = chatOf(st); if (!chat) return send(res, 400, { error: `${st.name} hali botga ulanmagan` });
      await say(chat, "🎉 Tabriklaymiz! Sizga sertifikat berildi:"); await sendCertFile(chat, c);
      return send(res, 200, { ok: true });
    }
    send(res, 404, { error: "Topilmadi" });
  } catch (e) { send(res, 500, { error: e.message }); }
});
server.listen(PORT, () => console.log("🌐 API: http://localhost:" + PORT));
poll();
if (AUTO_HOUR >= 0) setInterval(async () => { const n = new Date(), k = n.toISOString().slice(0, 10); if (n.getHours() === AUTO_HOUR && S.lastRemind !== k && S.sync.debtors.length) { S.lastRemind = k; save(); const r = await remindDebtors(); console.log("⏰ Avto-eslatma:", r); for (const a of ADMINS) say(a, `⏰ Avto-eslatma yuborildi: ${r.sent} ta`).catch(() => {}); } }, 60000);
