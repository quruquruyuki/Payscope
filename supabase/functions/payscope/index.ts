// Payscope（給与明細チェック）の Edge Function `payscope`
//
// アプリから（ログイン済み・ALLOWED_EMAIL のアカウント本人のみ。家族のアカウントは使えない）:
//   read      … 明細の写真・PDFをAIが読み、項目と金額を取り出して保存する（写真・PDFそのものは保存しない）
//   list / get / update / remove … 自分の明細の出し入れ
//   settings_get / settings_save … 健康保険の種類・扶養の人数などの設定
//   summarize … 画面で計算したチェック結果と先月との違いをもとに、AIが「気になる点」を一枚にまとめる
// 表 ps_slips / ps_settings は RLS をかけてポリシーなし（＝この関数からしか読めない）。必ず user_id で絞る。
// 使う Secrets（ほかのアプリと共用・設定済み）: ANTHROPIC_API_KEY, ALLOWED_EMAIL
// モデルは共通設定（app_settings: payscope/read_model, summary_model）。未設定なら claude-sonnet-5-6

import { createClient } from "npm:@supabase/supabase-js@2";

const norm = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]/g, "");
function env(name: string, ...aliases: string[]): string {
  const wanted = new Set([name, ...aliases].map(norm));
  for (const [k, v] of Object.entries(Deno.env.toObject())) {
    if (wanted.has(norm(k))) return v.trim().replace(/^["']|["']$/g, "").trim();
  }
  return "";
}
const ANTHROPIC_API_KEY = env("ANTHROPIC_API_KEY", "CLAUDE_API_KEY");
const ALLOWED = new Set(env("ALLOWED_EMAIL").toLowerCase().split(/[,\s]+/).filter(Boolean));
const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
const APP = "payscope";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

let settingsCache: { at: number; map: Record<string, unknown> } | null = null;
async function setting(key: string, fallback: string): Promise<string> {
  if (!settingsCache || Date.now() - settingsCache.at > 60_000) {
    const map: Record<string, unknown> = {};
    const { data } = await admin.from("app_settings").select("app,key,value").eq("app", APP);
    for (const r of data ?? []) map[r.key] = r.value;
    settingsCache = { at: Date.now(), map };
  }
  const v = settingsCache.map[key];
  return typeof v === "string" && v.trim() ? v.trim() : fallback;
}

async function whoami(req: Request): Promise<string> {
  if (!ALLOWED.size) throw new HttpError(500, "ALLOWED_EMAIL が設定されていません");
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) throw new HttpError(401, "ログインしてください");
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) throw new HttpError(401, "ログインの期限が切れました。もう一度ログインしてください");
  if (!ALLOWED.has((data.user.email ?? "").toLowerCase())) throw new HttpError(403, "このアカウントでは使えません");
  return data.user.id;
}

// deno-lint-ignore no-explicit-any
async function claude(model: string, content: any[], tool: any, system: string, maxTokens: number) {
  if (!ANTHROPIC_API_KEY) throw new HttpError(500, "ANTHROPIC_API_KEY が設定されていません");
  let forced = true;
  for (let i = 0; i < 4; i++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model, max_tokens: maxTokens,
        system: forced ? system : `${system}\n\n必ず ${tool.name} ツールを1回だけ呼び出して、結果を記録してください。ツール以外の文章は書かないでください。`,
        tools: [tool],
        tool_choice: forced ? { type: "tool", name: tool.name } : { type: "auto" },
        messages: [{ role: "user", content }],
      }),
    });
    if (r.ok) {
      const d = await r.json();
      // deno-lint-ignore no-explicit-any
      const t = (d.content ?? []).find((c: any) => c.type === "tool_use");
      if (t) return { input: t.input, stop: d.stop_reason as string };
      throw new HttpError(502, "AIの返事を読めませんでした");
    }
    const txt = await r.text();
    console.error("anthropic", model, r.status, txt.slice(0, 500));
    if (r.status === 400 && forced && /tool_choice/i.test(txt)) { forced = false; continue; }
    if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 1500 * 2 ** i)); continue; }
    throw new HttpError(502, `AIエラー (${r.status})`);
  }
  throw new HttpError(502, "AIが混み合っています。少し待ってもう一度お試しください");
}

const EARN = ["base", "position", "overtime", "commute", "family", "housing", "other_allowance", "retro", "nonwage", "other"];
const DED = ["health", "care", "support", "pension", "employment", "income_tax", "resident_tax", "dc", "union", "savings", "insurance", "other"];

const READ_TOOL = {
  name: "save_slip",
  description: "給与明細・賞与明細を読んだ結果を記録する",
  input_schema: {
    type: "object",
    properties: {
      readable: { type: "boolean", description: "給与明細・賞与明細として読めたら true" },
      kind: { type: "string", enum: ["salary", "bonus"], description: "給与（毎月）か賞与（ボーナス）か" },
      pay_date: { type: "string", description: "支給日 YYYY-MM-DD。日がわからなければ月の25日、年がわからなければ明細の「○年○月分」から" },
      period: { type: "string", description: "明細に書いてある対象（例：2026年12月分、2026年冬季賞与）" },
      earnings: {
        type: "array", description: "支給の項目すべて（0円の行は省く）",
        items: { type: "object", properties: {
          name: { type: "string", description: "明細の項目名そのまま" },
          amount: { type: "integer", description: "円（マイナスもそのまま）" },
          cat: { type: "string", enum: EARN, description: "base=基本給・賞与本体, position=役職・職務・資格手当, overtime=時間外・休日・深夜手当, commute=通勤手当・通勤費, family=家族手当, housing=住宅手当, other_allowance=その他の手当, retro=遡及・調整, nonwage=旅費精算・立替金の戻しなど賃金でないもの, other=分類できないもの" },
          taxable: { type: "boolean", description: "所得税がかかるか。通勤手当・旅費・明細で非課税とされたものは false" },
        }, required: ["name", "amount", "cat", "taxable"] },
      },
      deductions: {
        type: "array", description: "控除の項目すべて（0円の行も、所得税・住民税・雇用保険は残す）",
        items: { type: "object", properties: {
          name: { type: "string" }, amount: { type: "integer" },
          cat: { type: "string", enum: DED, description: "health=健康保険, care=介護保険, support=子ども・子育て支援金, pension=厚生年金, employment=雇用保険, income_tax=所得税, resident_tax=住民税, dc=確定拠出年金の本人掛金（マッチング拠出）, union=組合費, savings=財形・持株会・社内預金, insurance=団体保険, other=その他（社宅・昼食・親睦会など）" },
        }, required: ["name", "amount", "cat"] },
      },
      attendance: {
        type: "array", description: "勤怠の欄（出勤日数・時間外時間・有給の残りなど）。時間は 15:30 なら 15.5 のように10進の数に",
        items: { type: "object", properties: { name: { type: "string" }, value: { type: "number" }, unit: { type: "string" } }, required: ["name", "value"] },
      },
      totals: {
        type: "object", description: "明細に印刷されている合計（なければ省く）",
        properties: { gross: { type: "integer", description: "総支給額・支給合計" }, deductions_total: { type: "integer", description: "控除合計" }, net: { type: "integer", description: "差引支給額・振込額" }, taxable: { type: "integer", description: "課税対象額" }, si_total: { type: "integer", description: "社会保険料の合計" } },
      },
      printed: {
        type: "object", description: "明細に書いてあれば",
        properties: { standard_monthly: { type: "integer", description: "健保・厚年の標準報酬月額（千円表記なら円に直す）" }, dependents: { type: "integer", description: "扶養人数・税扶養" }, prev_month_after_si: { type: "integer", description: "賞与明細に書いてある「前月の社会保険料控除後の給与」" } },
      },
      unreadable: { type: "string", description: "読めなかった・ぼやけていた・はみ出していた部分。なければ空" },
    },
    required: ["readable", "kind", "pay_date", "earnings", "deductions"],
  },
};
const READ_SYSTEM = `あなたは日本の給与明細・賞与明細を正確に書き写す係です。
- 数字は1円単位で、明細のとおりに写す。カンマや「円」は外して整数に。読めない数字を推測で埋めない（その項目は省き、unreadable に書く）。
- 項目名は明細の表記のまま。分類（cat）は項目名から判断する。健康保険の行に「介護」が含まれていれば、別の行でない限り health のままにする。
- 氏名・社員番号・口座番号・住所は書き写さない。
- 出力はすべて save_slip で。`;

const SUM_TOOL = {
  name: "save_summary",
  description: "給与明細のチェック結果を一枚にまとめる",
  input_schema: {
    type: "object",
    properties: {
      headline: { type: "string", description: "今月の明細のひとこと（40字以内）。例：計算はすべて合っています。残業が増えて手取りが1.2万円増。" },
      points: {
        type: "array", description: "気になる点・知っておくとよい点（重要な順、0〜6個）。計算が合っていて普通のことは書かない",
        items: { type: "object", properties: {
          level: { type: "string", enum: ["alert", "check", "info"], description: "alert=計算が合わない・損をしているかも, check=確かめておきたい, info=知っておくとよい" },
          title: { type: "string", description: "一言で（30字以内）" },
          detail: { type: "string", description: "何が、なぜ、どうすればよいか。金額を入れて2〜3文" },
        }, required: ["level", "title", "detail"] },
      },
      vs_prev: { type: "string", description: "先月との違いの説明（1〜3文）。手取りがいくら増減し、主な理由は何か。先月の明細がなければ空" },
      todo: { type: "array", items: { type: "string" }, description: "本人がやるとよいこと（0〜3個。人事に聞く・設定を直すなど）" },
    },
    required: ["headline", "points", "vs_prev"],
  },
};
const SUM_SYSTEM = `あなたは社会保険労務士の知識がある、給与明細の読み解き役です。利用者は社労士の勉強をしたことがある会社員です。
- 画面のプログラムが決まった式で計算したチェック結果（status: ok=合っている, ng=合わない, warn=ずれ・要確認, info=参考）と、先月との違いを渡します。数字の判定はプログラムの結果を正しいものとして扱い、あなたが計算し直して覆さない。
- 「合っていない」と言い切らず「目安の計算と○円違う」のように書く。料率や税額表は年度で変わるため、判定は目安。
- 定時決定・随時改定・住民税の6月切り替え・雇用保険の4月の料率変更・健康保険の3月分の料率変更・子ども・子育て支援金（令和8年4月分から）など、時期による変化を知っていれば説明に使う。
- 気になる点がなければ points は空でよい。普通のことを大げさに書かない。
- スマホで読む。短く、専門用語には言い換えを添える。出力はすべて日本語。`;

// deno-lint-ignore no-explicit-any
function cleanSlip(x: any) {
  const n = (v: unknown) => { const k = Math.round(Number(v)); return Number.isFinite(k) ? k : 0; };
  const s = (v: unknown, m = 60) => String(v ?? "").slice(0, m);
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    period: s(x.period, 60),
    // deno-lint-ignore no-explicit-any
    earnings: arr(x.earnings).slice(0, 60).map((e: any) => ({ name: s(e.name), amount: n(e.amount), cat: EARN.includes(e.cat) ? e.cat : "other", taxable: e.taxable !== false })),
    // deno-lint-ignore no-explicit-any
    deductions: arr(x.deductions).slice(0, 60).map((e: any) => ({ name: s(e.name), amount: n(e.amount), cat: DED.includes(e.cat) ? e.cat : "other" })),
    // deno-lint-ignore no-explicit-any
    attendance: arr(x.attendance).slice(0, 40).map((e: any) => ({ name: s(e.name), value: Number(e.value) || 0, unit: s(e.unit, 10) })),
    totals: Object.fromEntries(Object.entries(x.totals ?? {}).filter(([k, v]) => ["gross", "deductions_total", "net", "taxable", "si_total"].includes(k) && v != null && v !== "").map(([k, v]) => [k, n(v)])),
    printed: Object.fromEntries(Object.entries(x.printed ?? {}).filter(([k, v]) => ["standard_monthly", "dependents", "prev_month_after_si"].includes(k) && v != null && v !== "").map(([k, v]) => [k, n(v)])),
    unreadable: s(x.unreadable, 500),
  };
}
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));

// deno-lint-ignore no-explicit-any
async function read(uid: string, body: any) {
  const images: string[] = (Array.isArray(body.images) ? body.images : []).filter((x: unknown) => typeof x === "string" && x.length > 100);
  const pdfs: string[] = (Array.isArray(body.pdfs) ? body.pdfs : []).filter((x: unknown) => typeof x === "string" && x.length > 100);
  if (!images.length && !pdfs.length) throw new HttpError(400, "明細の写真がありません");
  if (images.length > 6 || pdfs.length > 3) throw new HttpError(400, "写真は6枚、PDFは3つまでです");
  const total = images.reduce((n, x) => n + x.length, 0) + pdfs.reduce((n, x) => n + x.length, 0);
  if (total > 12_000_000) throw new HttpError(413, "ファイルが大きすぎます");
  // deno-lint-ignore no-explicit-any
  const content: any[] = [];
  for (const p of pdfs) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p } });
  images.forEach((data, i) => { content.push({ type: "text", text: `【${i + 1}枚目】` }); content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }); });
  const hint = ["salary", "bonus"].includes(body.kind) ? `利用者の選択：${body.kind === "bonus" ? "賞与明細" : "給与明細"}` : "";
  content.push({ type: "text", text: `これは1枚の${body.kind === "bonus" ? "賞与" : "給与"}明細です（写真が複数なら同じ明細の別の部分）。save_slip に記録してください。${hint}` });
  const model = await setting("read_model", "claude-sonnet-5-6");
  const { input } = await claude(model, content, READ_TOOL, READ_SYSTEM, 6000);
  if (input.readable === false) throw new HttpError(422, "給与明細として読み取れませんでした。明るい場所で、明細全体が入るように撮ってみてください");
  const data = cleanSlip(input);
  const kind = input.kind === "bonus" ? "bonus" : "salary";
  const pay_date = isDate(input.pay_date) ? input.pay_date : null;
  const row = { user_id: uid, kind, pay_date, data, model };
  const { data: ins, error } = await admin.from("ps_slips").insert(row).select("*").single();
  if (error) throw new HttpError(500, error.message);
  return { slip: ins };
}

// deno-lint-ignore no-explicit-any
async function summarize(uid: string, body: any) {
  const id = String(body.id ?? "");
  const { data: it } = await admin.from("ps_slips").select("*").eq("id", id).eq("user_id", uid).maybeSingle();
  if (!it) throw new HttpError(404, "見つかりません");
  const checks = JSON.stringify(body.checks ?? []).slice(0, 20000);
  const diff = JSON.stringify(body.diff ?? null).slice(0, 12000);
  const ctx = [
    `種類：${it.kind === "bonus" ? "賞与" : "給与"}　支給日：${it.pay_date ?? "不明"}`,
    `明細の項目：${JSON.stringify(it.data).slice(0, 12000)}`,
    `プログラムのチェック結果：${checks}`,
    `先月（前回）との違い：${diff}`,
    body.notes ? `メモ：${JSON.stringify(body.notes).slice(0, 2000)}` : "",
  ].filter(Boolean).join("\n\n");
  const model = await setting("summary_model", "claude-sonnet-5-6");
  const { input } = await claude(model, [{ type: "text", text: ctx }], SUM_TOOL, SUM_SYSTEM, 2500);
  const s = (v: unknown, m: number) => String(v ?? "").slice(0, m);
  const lv = (v: unknown) => (v === "alert" || v === "check" || v === "info" ? v : "info");
  const summary = {
    headline: s(input.headline, 120),
    // deno-lint-ignore no-explicit-any
    points: (Array.isArray(input.points) ? input.points : []).slice(0, 8).map((p: any) => ({ level: lv(p.level), title: s(p.title, 80), detail: s(p.detail, 600) })),
    vs_prev: s(input.vs_prev, 600),
    todo: (Array.isArray(input.todo) ? input.todo : []).slice(0, 4).map((x: unknown) => s(x, 200)),
    at: new Date().toISOString(), model, basis: s(body.basis, 80),
  };
  await admin.from("ps_slips").update({ summary, updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", uid);
  return { summary };
}

// deno-lint-ignore no-explicit-any
async function handle(uid: string, body: any) {
  switch (body.action) {
    case "read": return await read(uid, body);
    case "list": {
      const { data, error } = await admin.from("ps_slips").select("*").eq("user_id", uid).order("pay_date", { ascending: false, nullsFirst: true }).limit(400);
      if (error) throw new HttpError(500, error.message);
      return { slips: data ?? [] };
    }
    case "update": {
      const id = String(body.id ?? "");
      // deno-lint-ignore no-explicit-any
      const patch: any = { updated_at: new Date().toISOString() };
      if (body.data) patch.data = cleanSlip(body.data);
      if (body.kind) patch.kind = body.kind === "bonus" ? "bonus" : "salary";
      if ("pay_date" in body) patch.pay_date = isDate(body.pay_date) ? body.pay_date : null;
      if (body.data || body.kind || "pay_date" in body) patch.summary = null; // 中身が変わったらまとめは作り直し
      const { data, error } = await admin.from("ps_slips").update(patch).eq("id", id).eq("user_id", uid).select("*").maybeSingle();
      if (error) throw new HttpError(500, error.message);
      if (!data) throw new HttpError(404, "見つかりません");
      return { slip: data };
    }
    case "remove": {
      const { error } = await admin.from("ps_slips").delete().eq("id", String(body.id ?? "")).eq("user_id", uid);
      if (error) throw new HttpError(500, error.message);
      return { ok: true };
    }
    case "settings_get": {
      const { data } = await admin.from("ps_settings").select("data").eq("user_id", uid).maybeSingle();
      return { settings: data?.data ?? {} };
    }
    case "settings_save": {
      const v = body.settings && typeof body.settings === "object" ? body.settings : {};
      if (JSON.stringify(v).length > 20000) throw new HttpError(400, "設定が大きすぎます");
      const { error } = await admin.from("ps_settings").upsert({ user_id: uid, data: v, updated_at: new Date().toISOString() });
      if (error) throw new HttpError(500, error.message);
      return { settings: v };
    }
    case "summarize": return await summarize(uid, body);
    default: throw new HttpError(400, "unknown action");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    // deno-lint-ignore no-explicit-any
    const body: any = await req.json().catch(() => ({}));
    const uid = await whoami(req);
    return json(await handle(uid, body));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, status);
  }
});
