import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import * as R from "./rules.js";

const CFG = window.PS_CONFIG;
const sb = createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
const $ = id => document.getElementById(id);
const FN = "payscope";
const yen = R.yen;

let user = null, slips = [], settings = {}, current = null;
let pics = [], pdfs = [], newKind = "";
const summarizing = new Set();

/* ---------- util ---------- */
function toast(msg, ms = 2600) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), ms); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
const SECTIONS = ["auth", "home", "new", "detail", "edit", "settings"];
function show(id) { for (const s of SECTIONS) $(s).classList.toggle("hidden", s !== id); window.scrollTo(0, 0); }
function overlay(on, msg = "", sub = "") { $("overlay").classList.toggle("hidden", !on); $("ovMsg").textContent = msg; $("ovSub").textContent = sub; }
const num = v => { const s = String(v ?? "").replace(/[,，円\s]/g, ""); if (s === "") return null; const n = Number(s); return Number.isFinite(n) ? Math.round(n) : null; };
function dateLabel(s) { if (!s.pay_date) return "支給日不明"; const [y, m, d] = s.pay_date.split("-").map(Number); return `${y}年${m}月${d}日`; }
function titleOf(s) {
  if (!s.pay_date) return s.kind === "bonus" ? "賞与" : "給与";
  const [y, m] = s.pay_date.split("-").map(Number);
  return s.kind === "bonus" ? `${y}年${m}月 賞与` : `${y}年${m}月 給与`;
}
const netOf = s => s.data?.totals?.net ?? R.digest(s.data || {}).net;

async function callFn(body) {
  const { data, error } = await sb.functions.invoke(FN, { body });
  if (error) {
    let msg = error.message;
    try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function shrink(file, max = 2200, quality = 0.85) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  let w, h, src;
  if (bmp) { w = bmp.width; h = bmp.height; src = bmp; }
  else { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); w = src.naturalWidth; h = src.naturalHeight; }
  const s = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, "image/jpeg", quality));
}
function toB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); }); }

/* ---------- 読み込み ---------- */
async function loadAll() {
  try {
    const [a, b] = await Promise.all([callFn({ action: "list" }), callFn({ action: "settings_get" })]);
    slips = a.slips || []; settings = b.settings || {};
  } catch (e) { toast("読み込めませんでした：" + e.message, 4000); }
  renderHome();
}
const resultOf = s => R.runChecks(s, settings, slips);

/* ---------- 一覧 ---------- */
function renderHome() {
  $("setupHint").innerHTML = !settings.saved
    ? `<div class="card" style="margin-top:12px;font-size:13.5px">最初に<button class="link" id="goSet" style="color:var(--main);font-weight:700;padding:0 2px">設定</button>で、健康保険の種類・生年月日・扶養の人数を入れておくと、チェックが正確になります。</div>` : "";
  if ($("goSet")) $("goSet").onclick = openSettings;
  const y = new Date().getFullYear();
  const thisYear = slips.filter(s => String(s.pay_date || "").startsWith(String(y)));
  if (thisYear.length) {
    let gross = 0, net = 0, tax = 0, si = 0;
    for (const s of thisYear) { const g = R.digest(s.data); gross += g.gross; net += netOf(s); tax += g.si.income_tax || 0; si += g.siTotal; }
    $("yearCard").innerHTML = `<div class="card" style="margin-top:14px"><div style="font-size:13px;font-weight:700">${y}年に支給された分（${thisYear.length}枚）</div>
      <div class="year"><div>総支給<b>${yen(gross)}</b></div><div>手取り<b>${yen(net)}</b></div><div>社会保険料<b>${yen(si)}</b></div><div>所得税<b>${yen(tax)}</b></div></div></div>`;
  } else $("yearCard").innerHTML = "";
  if (!slips.length) { $("list").innerHTML = `<div class="empty">まだ明細はありません。<br>今月の給与明細を撮ってみましょう。</div>`; return; }
  let lastY = "";
  $("list").innerHTML = slips.map(s => {
    const r = resultOf(s);
    const yy = String(s.pay_date || "").slice(0, 4) || "日付なし";
    const head = yy !== lastY ? `<div class="ylabel">${esc(yy)}${yy !== "日付なし" ? "年" : ""}</div>` : ""; lastY = yy;
    const pills = [r.summary.ng ? `<span class="pill ng">合わない ${r.summary.ng}</span>` : "", r.summary.warn ? `<span class="pill warn">要確認 ${r.summary.warn}</span>` : "", (!r.summary.ng && !r.summary.warn && r.summary.ok) ? `<span class="pill ok">OK ${r.summary.ok}</span>` : ""].join("");
    return `${head}<button class="item" data-id="${s.id}"><div class="m"><strong>${esc(titleOf(s))}</strong><div class="meta">${s.kind === "bonus" ? '<span class="pill bonus">賞与</span>' : ""}<span>${esc(dateLabel(s))}</span>${pills}</div></div><div class="net">${yen(netOf(s))}</div></button>`;
  }).join("");
  $("list").innerHTML = `<div class="list">${$("list").innerHTML}</div>`;
  $("list").querySelectorAll(".item").forEach(b => b.onclick = () => openSlip(b.dataset.id));
}

/* ---------- 新しく読む ---------- */
function resetNew() { pics.forEach(p => URL.revokeObjectURL(p.url)); pics = []; pdfs = []; newKind = ""; renderNew(); }
function renderNew() {
  $("kinds").innerHTML = [["", "おまかせ"], ["salary", "給与"], ["bonus", "賞与"]].map(([k, n]) => `<button class="chip ${newKind === k ? "on" : ""}" data-k="${k}">${n}</button>`).join("");
  $("kinds").querySelectorAll(".chip").forEach(b => b.onclick = () => { newKind = b.dataset.k; renderNew(); });
  $("pics").innerHTML = pics.map((p, i) => `<div class="pic"><img src="${p.url}" alt=""><button class="x" data-i="${i}" aria-label="外す">×</button></div>`).join("");
  $("pics").querySelectorAll(".x").forEach(b => b.onclick = () => { const [p] = pics.splice(+b.dataset.i, 1); URL.revokeObjectURL(p.url); renderNew(); });
  $("pdfList").innerHTML = pdfs.map((p, i) => `<div class="card" style="display:flex;justify-content:space-between;margin:6px 0"><span>📄 ${esc(p.name)}</span><button class="link danger" data-i="${i}">外す</button></div>`).join("");
  $("pdfList").querySelectorAll("button").forEach(b => b.onclick = () => { pdfs.splice(+b.dataset.i, 1); renderNew(); });
  $("runBtn").disabled = !pics.length && !pdfs.length;
}
async function addFiles(files) {
  for (const f of files) {
    if (pics.length >= 6) { toast("写真は6枚までです"); break; }
    try { const blob = await shrink(f); pics.push({ url: URL.createObjectURL(blob), b64: await toB64(blob) }); } catch { toast("読み込めない写真がありました"); }
  }
  renderNew();
}
$("camBtn").onclick = () => $("camIn").click();
$("libBtn").onclick = () => $("libIn").click();
$("pdfBtn").onclick = () => $("pdfIn").click();
$("camIn").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; };
$("libIn").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; };
$("pdfIn").onchange = async e => {
  const files = [...e.target.files]; e.target.value = "";
  for (const f of files) {
    if (pdfs.length >= 3) { toast("PDFは3つまでです"); break; }
    if (f.size > 8_000_000) { toast(`「${f.name}」は大きすぎます（8MBまで）`, 3500); continue; }
    pdfs.push({ name: f.name, b64: await toB64(f) });
  }
  renderNew();
};
$("newBtn").onclick = () => { resetNew(); show("new"); };
$("newBack").onclick = () => show("home");
$("runBtn").onclick = async () => {
  overlay(true, "明細を読んでいます…", "30秒〜1分ほどかかります");
  try {
    const r = await callFn({ action: "read", kind: newKind || undefined, images: pics.map(p => p.b64), pdfs: pdfs.map(p => p.b64) });
    resetNew();
    slips = [r.slip, ...slips.filter(s => s.id !== r.slip.id)].sort(bySlipDate);
    overlay(false);
    openSlip(r.slip.id);
    if (!r.slip.pay_date) toast("支給日が読めなかったので、「項目を直す」で入れてください", 4500);
  } catch (e) { overlay(false); toast(e.message || "読み取れませんでした", 5000); }
};
const bySlipDate = (a, b) => String(b.pay_date || "9999").localeCompare(String(a.pay_date || "9999"));

/* ---------- 一枚のまとめ ---------- */
function openSlip(id) {
  current = slips.find(s => s.id === id);
  if (!current) return;
  renderSheet(); show("detail");
  if (!current.summary && !summarizing.has(current.id) && current.pay_date) makeSummary(current);
}
function deltaHtml(now, before, ded = false) {
  if (before == null || now == null) return "";
  const d = now - before; if (!d) return `<span class="delta">±0</span>`;
  const good = ded ? d < 0 : d > 0;
  return `<span class="delta ${good ? "up" : "down"}">${d > 0 ? "＋" : "−"}${Math.abs(d).toLocaleString()}円</span>`;
}
const ICON = { ok: "✓", ng: "!", warn: "?", info: "i" };
const STATUS_TEXT = { ok: "合っています", ng: "合わない", warn: "要確認", info: "参考" };
function renderSheet() {
  const s = current, d = s.data || {}, r = resultOf(s), g = r.digest;
  const prev = R.previousSlip(slips, s, s.kind);
  const diff = R.diffSlips(s, prev);
  const net = netOf(s);
  const head = `<div class="sh-head"><div><div class="sh-title">${esc(titleOf(s))}</div><div class="meta">${s.kind === "bonus" ? '<span class="pill bonus">賞与</span>' : ""}<span>支給日 ${esc(dateLabel(s))}</span>${d.period ? `<span>${esc(d.period)}</span>` : ""}</div></div></div>
    <div class="big"><b>${yen(net)}</b>${diff ? deltaHtml(diff.net[0], diff.net[1]) : ""}<span class="sub">差引支給額${diff ? `（前回 ${esc(String(diff.prevDate).replaceAll("-", "/"))} 比）` : ""}</span></div>
    <div class="trio"><div>総支給<b>${yen(g.gross)}</b></div><div>社会保険料<b>${yen(g.siTotal)}</b></div><div>税金<b>${yen((g.si.income_tax || 0) + (g.si.resident_tax || 0))}</b></div></div>`;

  // AI のまとめ
  let ai;
  if (summarizing.has(s.id)) ai = `<div class="ai"><span class="spin s"></span>　AIがまとめています…</div>`;
  else if (s.summary) {
    const sm = s.summary;
    ai = `<div class="ai"><div class="hl">${esc(sm.headline)}</div>${sm.vs_prev ? `<div style="font-size:13.5px;margin-top:6px">${esc(sm.vs_prev)}</div>` : ""}
      ${(sm.points || []).map(p => `<div class="pt ${p.level}"><div class="t">${esc(p.title)}</div><div class="d">${esc(p.detail)}</div></div>`).join("")}
      ${(sm.todo || []).length ? `<ul>${sm.todo.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      <div class="sub" style="margin-top:8px">AIのまとめ（目安）・${new Date(sm.at).toLocaleDateString("ja-JP")}</div></div>`;
  } else ai = `<div class="ai noprint"><button class="btn small" id="sumNow">AIのまとめを作る</button>${!s.pay_date ? `<div class="sub" style="margin-top:6px">先に支給日を入れてください</div>` : ""}</div>`;

  const warn = d.unreadable ? `<div class="warnbox">読み取りの注意：${esc(d.unreadable)}</div>` : "";
  const notes = r.notes.map(n => `<div class="warnbox">${esc(n)}</div>`).join("");
  const chks = r.checks.length ? r.checks.map(c => `<div class="chk"><div class="ic ${c.status}">${ICON[c.status] || "i"}</div><div class="b">
      <div class="h">${esc(c.title)}<span>${c.actual != null ? yen(c.actual) : ""}${c.expected != null && c.status !== "ok" ? `／目安 ${yen(c.expected)}` : ""}</span></div>
      <div class="d"><b class="${c.status === "ng" ? "danger" : ""}">${STATUS_TEXT[c.status] || ""}</b>　${esc(c.detail)}</div></div></div>`).join("")
    : `<div class="empty">チェックできる項目がありませんでした。</div>`;

  // 先月との違い
  let diffHtml = "";
  if (diff) {
    const rows = diff.rows.filter(x => x.now !== x.before);
    const sec = (side, label) => {
      const rr = rows.filter(x => x.side === side);
      if (!rr.length) return "";
      return `<tr class="sec"><td colspan="4">${label}</td></tr>` + rr.map(x => {
        const dd = (x.now ?? 0) - (x.before ?? 0);
        return `<tr><td>${esc(x.name)}</td><td>${x.before == null ? "—" : x.before.toLocaleString()}</td><td>${x.now == null ? "—" : x.now.toLocaleString()}</td><td class="chg ${side === "deductions" ? "ded" : ""} ${dd > 0 ? "up" : "down"}">${dd > 0 ? "＋" : "−"}${Math.abs(dd).toLocaleString()}</td></tr>`;
      }).join("");
    };
    const body = sec("earnings", "支給") + sec("deductions", "控除");
    diffHtml = `<h2>前回（${esc(String(diff.prevDate).replaceAll("-", "/"))}）との違い</h2>` + (body
      ? `<table class="tbl"><tr><th>項目</th><th>前回</th><th>今回</th><th>差</th></tr>${body}
         <tr class="tot"><td>差引支給額</td><td>${diff.net[1].toLocaleString()}</td><td>${diff.net[0].toLocaleString()}</td><td class="chg ${diff.net[0] - diff.net[1] >= 0 ? "up" : "down"}">${diff.net[0] - diff.net[1] >= 0 ? "＋" : "−"}${Math.abs(diff.net[0] - diff.net[1]).toLocaleString()}</td></tr></table>`
      : `<div class="note">すべての項目が前回と同じです。</div>`);
  } else diffHtml = `<h2>前回との違い</h2><div class="note">${s.kind === "bonus" ? "前の賞与明細" : "前の月の給与明細"}を読み込むと、ここに違いが出ます。</div>`;

  // 明細の中身
  const itemsTbl = (arr, cats) => arr.map(x => `<tr><td>${esc(x.name)}<div class="sub">${esc(cats[x.cat] || "")}${x.taxable === false ? "・非課税" : ""}</div></td><td>${(Number(x.amount) || 0).toLocaleString()}</td></tr>`).join("");
  const att = (d.attendance || []).map(a => `${esc(a.name)} ${esc(a.value)}${esc(a.unit || "")}`).join("　");
  const items = `<h2>明細の項目（読み取り結果）</h2><table class="tbl"><tr class="sec"><td>支給</td><td></td></tr>${itemsTbl(d.earnings || [], R.EARN_CATS)}<tr class="tot"><td>合計</td><td>${g.gross.toLocaleString()}</td></tr>
     <tr class="sec"><td>控除</td><td></td></tr>${itemsTbl(d.deductions || [], R.DED_CATS)}<tr class="tot"><td>合計</td><td>${g.dedTotal.toLocaleString()}</td></tr></table>${att ? `<div class="note">勤怠：${att}</div>` : ""}`;

  const basis = [
    r.premiumYm ? `社会保険料は${r.premiumYm.replace("-", "年")}月分として計算（${s.kind === "bonus" ? "賞与は支給月の分" : settings.collect === "same" ? "当月徴収" : "翌月徴収"}）。` : "",
    r.std ? `標準報酬月額 ${yen(r.std)}。` : "",
    `扶養親族等 ${Number(settings.dependents) || 0}人。健康保険：${{ auto: "明細から推定", kyokai: `協会けんぽ ${settings.pref || "神奈川県"}`, union: "健保組合（設定の料率）" }[settings.health_mode || "auto"]}。`,
  ].join("");
  const src = `<div class="src"><b>計算の根拠と年度</b><br>${esc(basis)}<br>${r.sources.map(x => `・<a href="${x.url}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join("<br>")}<br>
    この判定は決まった式で計算した<b>目安</b>です。会社の端数処理・締め日・さかのぼりの支給などで数円〜数百円ずれることがあります。気になる点は人事・給与の担当に確かめてください。</div>`;

  $("sheet").innerHTML = head + ai + warn + notes + `<h2>計算チェック</h2><div>${chks}</div>` + diffHtml + items + src;
  if ($("sumNow")) $("sumNow").onclick = () => s.pay_date ? makeSummary(s) : openEdit();
}
async function makeSummary(s) {
  summarizing.add(s.id); if (current?.id === s.id) renderSheet();
  try {
    const r = resultOf(s);
    const diff = R.diffSlips(s, R.previousSlip(slips, s, s.kind));
    const checks = r.checks.map(c => ({ title: c.title, status: c.status, actual: c.actual, expected: c.expected, detail: c.detail }));
    const res = await callFn({ action: "summarize", id: s.id, checks, diff: diff && { ...diff, rows: diff.rows.filter(x => x.now !== x.before) }, notes: r.notes, basis: r.premiumYm || "" });
    s.summary = res.summary;
  } catch (e) { toast("AIのまとめを作れませんでした：" + e.message, 4500); }
  finally { summarizing.delete(s.id); if (current?.id === s.id && !$("detail").classList.contains("hidden")) renderSheet(); }
}
$("detBack").onclick = () => { renderHome(); show("home"); };
$("printBtn").onclick = () => window.print();
$("reSumBtn").onclick = () => { if (!current) return; if (!current.pay_date) { toast("先に支給日を入れてください"); return; } makeSummary(current); };
$("delBtn").onclick = async () => {
  if (!current || !confirm("この明細の記録を削除しますか？（元に戻せません）")) return;
  try { await callFn({ action: "remove", id: current.id }); slips = slips.filter(s => s.id !== current.id); current = null; renderHome(); show("home"); toast("削除しました"); }
  catch (e) { toast("削除できませんでした：" + e.message, 4000); }
};

/* ---------- 項目を直す ---------- */
let draft = null;
function catOptions(cats, v) { return Object.entries(cats).map(([k, n]) => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(n)}</option>`).join(""); }
function renderEdit() {
  const rowsE = (draft.earnings || []).map((x, i) => `<div class="edgrp"><div class="ed"><input data-s="earnings" data-i="${i}" data-k="name" value="${esc(x.name)}" placeholder="項目名"><input data-s="earnings" data-i="${i}" data-k="amount" inputmode="numeric" value="${esc(x.amount)}"><button class="x" data-s="earnings" data-i="${i}">×</button>
    <select data-s="earnings" data-i="${i}" data-k="cat">${catOptions(R.EARN_CATS, x.cat)}</select><label class="tx"><input type="checkbox" data-s="earnings" data-i="${i}" data-k="taxable" ${x.taxable !== false ? "checked" : ""}> 課税</label></div></div>`).join("");
  const rowsD = (draft.deductions || []).map((x, i) => `<div class="edgrp"><div class="ed"><input data-s="deductions" data-i="${i}" data-k="name" value="${esc(x.name)}" placeholder="項目名"><input data-s="deductions" data-i="${i}" data-k="amount" inputmode="numeric" value="${esc(x.amount)}"><button class="x" data-s="deductions" data-i="${i}">×</button>
    <select data-s="deductions" data-i="${i}" data-k="cat">${catOptions(R.DED_CATS, x.cat)}</select></div></div>`).join("");
  const rowsA = (draft.attendance || []).map((x, i) => `<div class="ed"><input data-s="attendance" data-i="${i}" data-k="name" value="${esc(x.name)}" placeholder="例 時間外"><input data-s="attendance" data-i="${i}" data-k="value" inputmode="decimal" value="${esc(x.value)}"><button class="x" data-s="attendance" data-i="${i}">×</button></div>`).join("");
  $("eEarn").innerHTML = rowsE; $("eDed").innerHTML = rowsD; $("eAtt").innerHTML = rowsA;
  document.querySelectorAll("#edit [data-s]").forEach(el => {
    const { s, i, k } = el.dataset;
    if (el.tagName === "BUTTON") el.onclick = () => { draft[s].splice(+i, 1); renderEdit(); };
    else el.oninput = el.onchange = () => {
      const row = draft[s][+i];
      if (k === "taxable") row.taxable = el.checked;
      else if (k === "amount") row.amount = num(el.value) ?? 0;
      else if (k === "value") row.value = Number(el.value) || 0;
      else row[k] = el.value;
      if (k === "cat" && el.value === "commute") { row.taxable = false; renderEdit(); }
    };
  });
}
function openEdit() {
  if (!current) return;
  draft = JSON.parse(JSON.stringify(current.data || {}));
  for (const k of ["earnings", "deductions", "attendance"]) draft[k] = draft[k] || [];
  $("eDate").value = current.pay_date || ""; $("eKind").value = current.kind;
  const t = draft.totals || {};
  $("tGross").value = t.gross ?? ""; $("tDed").value = t.deductions_total ?? ""; $("tNet").value = t.net ?? "";
  $("tStd").value = draft.printed?.standard_monthly ?? ""; $("tPrevA").value = draft.printed?.prev_month_after_si ?? "";
  $("prevAWrap").classList.toggle("hidden", current.kind !== "bonus");
  renderEdit(); show("edit");
}
$("eKind").onchange = () => $("prevAWrap").classList.toggle("hidden", $("eKind").value !== "bonus");
$("addEarn").onclick = () => { draft.earnings.push({ name: "", amount: 0, cat: "other_allowance", taxable: true }); renderEdit(); };
$("addDed").onclick = () => { draft.deductions.push({ name: "", amount: 0, cat: "other" }); renderEdit(); };
$("addAtt").onclick = () => { draft.attendance.push({ name: "", value: 0, unit: "時間" }); renderEdit(); };
$("editBtn").onclick = openEdit;
$("editBack").onclick = () => { renderSheet(); show("detail"); };
$("editSave").onclick = async () => {
  const totals = {}; const set = (k, id) => { const v = num($(id).value); if (v != null) totals[k] = v; };
  set("gross", "tGross"); set("deductions_total", "tDed"); set("net", "tNet");
  const printed = {}; const st = num($("tStd").value); if (st) printed.standard_monthly = st;
  const pa = num($("tPrevA").value); if (pa != null && $("eKind").value === "bonus") printed.prev_month_after_si = pa;
  if (draft.printed?.dependents != null) printed.dependents = draft.printed.dependents;
  const data = { ...draft, totals: { ...(draft.totals || {}), ...totals }, printed };
  for (const k of ["gross", "deductions_total", "net"]) if (num($({ gross: "tGross", deductions_total: "tDed", net: "tNet" }[k]).value) == null) delete data.totals[k];
  data.earnings = data.earnings.filter(x => x.name || x.amount); data.deductions = data.deductions.filter(x => x.name || x.amount);
  $("editSave").disabled = true;
  try {
    const r = await callFn({ action: "update", id: current.id, data, kind: $("eKind").value, pay_date: $("eDate").value || null });
    Object.assign(current, r.slip); slips = slips.map(s => s.id === current.id ? current : s).sort(bySlipDate);
    renderSheet(); show("detail"); toast("保存しました");
    if (current.pay_date) makeSummary(current);
  } catch (e) { toast("保存できませんでした：" + e.message, 4000); }
  finally { $("editSave").disabled = false; }
};

/* ---------- 設定 ---------- */
function fyList() { const now = new Date(); const fy = now.getMonth() + 1 >= 6 ? now.getFullYear() : now.getFullYear() - 1; return [fy + 1, fy, fy - 1].filter(y => y <= fy || now.getMonth() + 1 >= 5); }
function openSettings() {
  $("sPref").innerHTML = R.PREFS.map(p => `<option ${p === (settings.pref || "神奈川県") ? "selected" : ""}>${p}</option>`).join("");
  $("sDep").innerHTML = Array.from({ length: 8 }, (_, i) => `<option value="${i}" ${i === (Number(settings.dependents) || 0) ? "selected" : ""}>${i}人${i === 7 ? "以上" : ""}</option>`).join("");
  $("sEmp").innerHTML = Object.entries(R.EMP_TYPES).map(([k, n]) => `<option value="${k}" ${k === (settings.emp_type || "general") ? "selected" : ""}>${n}</option>`).join("");
  $("sMode").value = settings.health_mode || "auto";
  $("sUH").value = settings.union_health ?? ""; $("sUC").value = settings.union_care ?? ""; $("sUS").value = settings.union_support ?? "";
  $("sCollect").value = settings.collect || "next";
  $("sBirth").value = settings.birthdate || "";
  $("sStd").value = settings.std_monthly ?? ""; $("sStdFrom").value = settings.std_from || "";
  $("sRes").innerHTML = fyList().map(fy => `<label class="f"><span>${fy}年度（${fy}年6月〜${fy + 1}年5月）</span><input inputmode="numeric" data-fy="${fy}" value="${esc(settings.resident?.[fy] ?? "")}" placeholder="年税額（円）"></label>`).join("");
  modeVis(); show("settings");
}
function modeVis() { const m = $("sMode").value; $("sPrefWrap").classList.toggle("hidden", m !== "kyokai"); $("sUnionWrap").classList.toggle("hidden", m !== "union"); }
$("sMode").onchange = modeVis;
$("setBtn").onclick = openSettings;
$("setBack").onclick = () => { renderHome(); show("home"); };
$("setSave").onclick = async () => {
  const dec = v => { const n = Number(String(v).replace(/[%％\s]/g, "")); return String(v).trim() === "" || !Number.isFinite(n) ? null : n; };
  const resident = { ...(settings.resident || {}) };
  document.querySelectorAll("#sRes input").forEach(i => { const v = num(i.value); if (v) resident[i.dataset.fy] = v; else delete resident[i.dataset.fy]; });
  const next = {
    saved: true, health_mode: $("sMode").value, pref: $("sPref").value,
    union_health: dec($("sUH").value), union_care: dec($("sUC").value), union_support: dec($("sUS").value),
    collect: $("sCollect").value, birthdate: $("sBirth").value || null, dependents: Number($("sDep").value) || 0,
    emp_type: $("sEmp").value, std_monthly: num($("sStd").value), std_from: $("sStdFrom").value || null, resident,
  };
  if (next.health_mode === "union" && !next.union_health) { toast("健保組合の健康保険（本人）の料率を入れてください", 3500); return; }
  $("setSave").disabled = true;
  try { const r = await callFn({ action: "settings_save", settings: next }); settings = r.settings; toast("保存しました"); renderHome(); show("home"); }
  catch (e) { toast("保存できませんでした：" + e.message, 4000); }
  finally { $("setSave").disabled = false; }
};

/* ---------- ログイン ---------- */
let signUpMode = false;
$("authSwitch").onclick = () => {
  signUpMode = !signUpMode;
  $("authBtn").textContent = signUpMode ? "新規登録" : "ログイン";
  $("authSwitch").textContent = signUpMode ? "登録済みの方はログイン" : "はじめての方は新規登録";
  $("authMsg").textContent = "";
};
$("authForm").onsubmit = async e => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("password").value;
  $("authBtn").disabled = true; $("authMsg").textContent = "";
  try {
    if (signUpMode) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split("#")[0] } });
      if (error) throw error;
      if (!data.session) $("authMsg").textContent = "確認メールを送りました。メール内のリンクを開いたあと、ここに戻ってログインしてください。";
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (err) {
    $("authMsg").textContent = err.message.includes("Invalid login") ? "メールアドレスかパスワードが違います。" : "エラー：" + err.message; window.Motion?.shake($("authMsg").closest("form")||$("authMsg").parentElement);
  } finally { $("authBtn").disabled = false; }
};
$("logout").onclick = async () => { await sb.auth.signOut(); };

sb.auth.onAuthStateChange((_ev, session) => {
  const u = session?.user || null;
  if (u?.id === user?.id && (u || !$("auth").classList.contains("hidden"))) return;
  user = u;
  if (user) { show("home"); setTimeout(loadAll, 0); }
  else { slips = []; settings = {}; current = null; show("auth"); }
});
