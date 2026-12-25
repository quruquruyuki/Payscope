// Payscope の計算チェック（画面側で動く。サーバーには送らない）
// ・料率・税額表は年度ごとに持つ。使った根拠と年度は、チェック結果に必ず書く
// ・どれも「目安」。会社の端数処理・締め日・特別な事情で数円〜数百円ずれることがある

/* ===================== 根拠（出典） ===================== */
export const SOURCES = {
  kyokai_r8: { label: "協会けんぽ 令和8年度 都道府県単位保険料率（令和8年3月分から。子ども・子育て支援金0.23%は4月分から）", url: "https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/rate_prefectures/r08/index.html" },
  kyokai_r7: { label: "協会けんぽ 令和7年度 都道府県単位保険料率（令和7年3月分から）", url: "https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/rate_prefectures/r07/index.html" },
  pension: { label: "厚生年金保険料率 18.3%（平成29年9月分から固定）・標準報酬月額 1〜32等級", url: "https://www.nenkin.go.jp/service/kounen/hokenryo/ryogaku/ryogakuhyo/20200825.html" },
  koyo_r8: { label: "雇用保険料率 令和8年度（令和8年4月1日〜令和9年3月31日）", url: "https://jsite.mhlw.go.jp/yamanashi-roudoukyoku/koyouhoken_R8.html" },
  koyo_r7: { label: "雇用保険料率 令和7年度（令和7年4月1日〜令和8年3月31日）", url: "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000108634.html" },
  tax_2026: { label: "国税庁 令和8年分 源泉徴収税額表（電子計算機等の特例・賞与の算出率の表）", url: "https://www.nta.go.jp/publication/pamph/gensen/zeigakuhyo2026/01.htm" },
  tax_2027: { label: "国税庁 令和9年分 源泉徴収税額表（電子計算機等の特例・賞与の算出率の表）", url: "https://www.nta.go.jp/publication/pamph/gensen/zeigakuhyo2027/01.htm" },
};

/* ===================== 協会けんぽ ===================== */
export const PREFS = ["北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県","茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県","新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県","三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県","鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県","福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県"];
const R7 = [10.31,9.85,9.62,10.11,10.01,9.75,9.62,9.67,9.82,9.77,9.76,9.79,9.91,9.92,9.55,9.65,9.88,9.94,9.89,9.69,9.93,9.80,10.03,9.99,9.97,10.03,10.24,10.16,10.02,10.19,9.93,9.94,10.17,9.97,10.36,10.47,10.21,10.18,10.13,10.31,10.78,10.41,10.12,10.25,10.09,10.31,9.44];
const R8 = [10.28,9.85,9.51,10.10,10.01,9.75,9.50,9.52,9.82,9.68,9.67,9.73,9.85,9.92,9.21,9.59,9.70,9.71,9.55,9.63,9.80,9.61,9.93,9.77,9.88,9.89,10.13,10.12,9.91,10.06,9.86,9.94,10.05,9.78,10.15,10.24,10.02,9.98,10.05,10.11,10.55,10.06,10.08,10.08,9.77,10.13,9.44];
// 保険料の「月分」（YYYY-MM）で決まる。from 以降の月分に使う（新しい順）
const KYOKAI = [
  { from: "2026-03", fy: "令和8年度", health: R8, care: 1.62, src: "kyokai_r8" },
  { from: "2025-03", fy: "令和7年度", health: R7, care: 1.59, src: "kyokai_r7" },
];
const SUPPORT = [{ from: "2026-04", rate: 0.23 }]; // 子ども・子育て支援金（協会けんぽ）
export const LATEST_KYOKAI_FY = KYOKAI[0].fy;

/* ===================== 標準報酬月額 ===================== */
// [健康保険の等級, 標準報酬月額, 報酬月額の下限（以上）]
const HG = [[1,58000,0],[2,68000,63000],[3,78000,73000],[4,88000,83000],[5,98000,93000],[6,104000,101000],[7,110000,107000],[8,118000,114000],[9,126000,122000],[10,134000,130000],[11,142000,138000],[12,150000,146000],[13,160000,155000],[14,170000,165000],[15,180000,175000],[16,190000,185000],[17,200000,195000],[18,220000,210000],[19,240000,230000],[20,260000,250000],[21,280000,270000],[22,300000,290000],[23,320000,310000],[24,340000,330000],[25,360000,350000],[26,380000,370000],[27,410000,395000],[28,440000,425000],[29,470000,455000],[30,500000,485000],[31,530000,515000],[32,560000,545000],[33,590000,575000],[34,620000,605000],[35,650000,635000],[36,680000,665000],[37,710000,695000],[38,750000,730000],[39,790000,770000],[40,830000,810000],[41,880000,855000],[42,930000,905000],[43,980000,955000],[44,1030000,1005000],[45,1090000,1055000],[46,1150000,1115000],[47,1210000,1175000],[48,1270000,1235000],[49,1330000,1295000],[50,1390000,1355000]];
// 厚生年金の上限（標準報酬月額）。令和7年の年金制度改正法で令和9年9月分から段階的に引き上げ
function pensionMax(month) { return month >= "2029-09" ? 750000 : month >= "2028-09" ? 710000 : month >= "2027-09" ? 680000 : 650000; }
export function healthGrade(pay) { let g = HG[0]; for (const r of HG) if (pay >= r[2]) g = r; return { grade: g[0], std: g[1] }; }
export function pensionStd(pay, month) {
  const max = pensionMax(month);
  const g = healthGrade(pay);
  if (g.std < 88000) return { grade: 1, std: 88000 };
  const std = Math.min(g.std, max);
  const grade = HG.findIndex(r => r[1] === std) - 2; // 健保4等級＝厚年1等級
  return { grade, std };
}
const PENSION_STDS = month => HG.map(r => r[1]).filter(s => s >= 88000 && s <= pensionMax(month));
export const PENSION_RATE = 18.3;

/* ===================== 雇用保険（労働者負担・千分率） ===================== */
const KOYO = [
  { from: "2026-04-01", to: "2027-03-31", fy: "令和8年度", general: 5, agri: 6, construction: 6, src: "koyo_r8" },
  { from: "2025-04-01", to: "2026-03-31", fy: "令和7年度", general: 5.5, agri: 6.5, construction: 6.5, src: "koyo_r7" },
];
export const EMP_TYPES = { general: "一般の事業", agri: "農林水産・清酒製造", construction: "建設" };

/* ===================== 源泉所得税 ===================== */
// 電子計算機等の特例（月額表 甲欄）。国税庁の告示の別表の値
const TAX = {
  2026: { min: 54167, band1: 158333, kiso1: 48334, src: "tax_2026", label: "令和8年分" },
  2027: { min: 57500, band1: 169444, kiso1: 51667, src: "tax_2027", label: "令和9年分" },
};
// 賞与に対する源泉徴収税額の算出率の表（甲欄）。率ごとの「以上」の金額（千円）。扶養0〜7人
const BONUS_RATES = [0, 2.042, 4.084, 6.126, 8.168, 10.21, 12.252, 14.294, 16.336, 18.378, 20.42, 22.462, 24.504, 26.546, 28.588, 30.63, 32.672, 35.735, 38.798, 41.861, 45.945];
const BONUS = {
  2026: [
    [82,94,260,309,342,372,402,433,520,605,684,715,752,795,854,922,1318,1521,2621,3495],
    [107,250,289,346,373,401,430,463,520,621,705,739,778,821,882,952,1342,1526,2645,3527],
    [143,276,321,377,400,426,457,492,525,636,728,764,804,848,910,983,1367,1526,2669,3559],
    [181,300,354,405,424,452,484,517,550,651,751,788,830,876,938,1013,1391,1538,2693,3590],
    [218,300,387,431,452,477,509,540,577,666,774,813,856,903,966,1044,1416,1555,2716,3622],
    [251,304,412,457,479,503,531,564,604,681,798,838,881,930,994,1074,1440,1555,2740,3654],
    [284,343,438,483,505,527,553,589,630,697,821,862,907,957,1022,1104,1464,1555,2764,3685],
    [317,383,463,508,529,552,578,614,657,708,845,887,933,985,1051,1135,1489,1583,2788,3717],
  ],
  2027: [
    [87,100,263,313,346,375,405,436,520,607,686,717,755,797,857,925,1321,1521,2621,3495],
    [112,253,292,349,376,404,432,466,520,622,707,742,781,824,885,956,1345,1526,2645,3527],
    [147,279,325,380,402,429,460,495,528,637,730,766,807,851,913,986,1369,1526,2669,3559],
    [185,300,357,408,427,454,487,519,553,653,753,791,832,878,941,1016,1394,1538,2693,3590],
    [222,300,390,434,455,480,511,542,580,668,777,816,858,906,969,1047,1418,1555,2716,3622],
    [255,308,415,460,482,505,533,567,607,683,800,840,884,933,997,1077,1443,1555,2740,3654],
    [287,347,440,486,508,530,555,592,633,698,824,865,910,960,1025,1108,1467,1555,2764,3685],
    [320,387,466,510,532,555,580,617,660,710,847,889,936,988,1054,1138,1491,1583,2788,3717],
  ],
};
function taxYear(payDate) { const y = Number(String(payDate || "").slice(0, 4)); return TAX[y] ? y : null; }
function kyuyoKojo(A, t) {
  if (A <= t.band1) return t.min;
  if (A <= 299999) return Math.ceil(A * 0.3 + 6667);
  if (A <= 549999) return Math.ceil(A * 0.2 + 36667);
  if (A <= 708330) return Math.ceil(A * 0.1 + 91667);
  return 162500;
}
function kisoKojo(A, t) { return A <= 2120833 ? t.kiso1 : A <= 2162499 ? 40000 : A <= 2204166 ? 26667 : A <= 2245833 ? 13334 : 0; }
function taxOnB(B) {
  if (B <= 0) return 0;
  const T = [[162500, 5.105, 0], [275000, 10.21, 8296], [579166, 20.42, 36374], [750000, 23.483, 54113], [1500000, 33.693, 130688], [3333333, 40.84, 237893], [Infinity, 45.945, 408061]];
  for (const [max, r, d] of T) if (B <= max) return B * r / 100 - d;
  return 0;
}
// 社会保険料等控除後の給与 A、扶養親族等の数 n → 税額（電算機の特例、10円未満四捨五入）
export function monthlyTax(A, n, year) {
  const t = TAX[year]; if (!t) return null;
  A = Math.max(0, Math.floor(A));
  const B = A - kyuyoKojo(A, t) - kisoKojo(A, t) - 31667 * n;
  return Math.max(0, Math.round(taxOnB(B) / 10) * 10);
}
// 月額表は金額のきざみ（1,000〜3,000円）ごとの表なので、きざみの両端で計算した幅を返す
function tableBand(A) {
  if (A < 221000) { const lo = Math.floor(A / 1000) * 1000; return [lo, lo + 999]; }
  if (A < 299000) { const lo = 221000 + Math.floor((A - 221000) / 2000) * 2000; return [lo, lo + 1999]; }
  if (A < 740000) { const lo = 299000 + Math.floor((A - 299000) / 3000) * 3000; return [lo, lo + 2999]; }
  return [A, A];
}
export function bonusRate(prevA, n, year) {
  const tbl = BONUS[year]; if (!tbl) return null;
  const col = tbl[Math.min(7, Math.max(0, n))];
  const k = prevA / 1000;
  let idx = 0;
  for (let i = 0; i < col.length; i++) if (k >= col[i]) idx = i + 1;
  return BONUS_RATES[idx];
}

/* ===================== 小さな道具 ===================== */
const yen = n => (n == null || isNaN(n)) ? "—" : `${Math.round(n).toLocaleString("ja-JP")}円`;
export { yen };
const pct = (x, d = 3) => `${(+x.toFixed(d)).toString()}%`;
// 給与から引く本人負担分の端数：50銭以下切り捨て、50銭を超えたら切り上げ（特約がなければ）
export function roundSI(x) { x = Math.round(x * 100) / 100; const f = x - Math.floor(x); return f <= 0.5 ? Math.floor(x) : Math.ceil(x); }
const okVariants = x => [roundSI(x), Math.floor(x), Math.round(x), Math.ceil(x)];
function judge(actual, exact, tol = 1) {
  if (actual == null) return "na";
  if (okVariants(exact).includes(actual)) return "ok";
  return Math.abs(actual - exact) <= tol ? "ok" : "ng";
}
export function prevMonth(ym, k = 1) { let [y, m] = ym.split("-").map(Number); m -= k; while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, "0")}`; }
const ymOf = d => String(d || "").slice(0, 7);
const sumBy = (arr, f) => (arr || []).filter(f).reduce((n, x) => n + (Number(x.amount) || 0), 0);
export const EARN_CATS = { base: "基本給", position: "役職・職務手当", overtime: "時間外・休日・深夜", commute: "通勤手当（非課税）", family: "家族手当", housing: "住宅手当", other_allowance: "その他の手当", retro: "遡及・調整", nonwage: "賃金でないもの（旅費精算など）", other: "その他" };
export const DED_CATS = { health: "健康保険", care: "介護保険", support: "子ども・子育て支援金", pension: "厚生年金", employment: "雇用保険", income_tax: "所得税", resident_tax: "住民税", dc: "確定拠出年金（本人掛金）", union: "組合費", savings: "財形・持株・積立", insurance: "団体保険", other: "その他" };

function careApplies(settings, month) {
  const b = settings.birthdate;
  if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  const [y, m, d] = b.split("-").map(Number);
  const dayBefore = (age) => { const t = new Date(Date.UTC(y + age, m - 1, d)); t.setUTCDate(t.getUTCDate() - 1); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`; };
  const start = dayBefore(40), end = dayBefore(65); // end の月からは第1号（給与から引かない）
  return month >= start && month < end;
}
export function ageAt(settings, ym) {
  const b = settings.birthdate; if (!b) return null;
  const [y, m] = b.split("-").map(Number); const [Y, M] = ym.split("-").map(Number);
  return Y - y - (M < m ? 1 : 0);
}

/* ===================== 明細の数字をまとめる ===================== */
export function digest(d) {
  const E = d.earnings || [], D = d.deductions || [];
  const wage = E.filter(x => x.cat !== "nonwage");
  const gross = sumBy(E, () => true);
  const wageTotal = sumBy(wage, () => true);
  const nontax = sumBy(E, x => x.taxable === false || x.cat === "commute" || x.cat === "nonwage");
  const dc = sumBy(D, x => x.cat === "dc");
  const si = {};
  for (const c of ["health", "care", "support", "pension", "employment", "income_tax", "resident_tax"]) {
    const items = D.filter(x => x.cat === c);
    si[c] = items.length ? items.reduce((n, x) => n + (Number(x.amount) || 0), 0) : null;
  }
  const siTotal = ["health", "care", "support", "pension", "employment"].reduce((n, c) => n + (si[c] || 0), 0);
  const dedTotal = sumBy(D, () => true);
  return { gross, wageTotal, nontax, si, siTotal, dc, dedTotal, net: gross - dedTotal };
}

/* ===================== チェック本体 ===================== */
// slip: { kind, pay_date, data }, settings, history: 同じ人の明細（新しい順でも古い順でもよい）
export function runChecks(slip, settings = {}, history = []) {
  const d = slip.data || {};
  const kind = slip.kind === "bonus" ? "bonus" : "salary";
  const payDate = slip.pay_date || d.pay_date || "";
  const payYm = ymOf(payDate);
  const g = digest(d);
  const checks = [];
  const used = new Set();
  const notes = [];
  const add = (c) => { checks.push(c); if (c.src) [].concat(c.src).forEach(s => used.add(s)); };
  if (!payYm) {
    add({ id: "date", group: "基本", title: "支給日", status: "warn", detail: "支給日が読み取れていないため、料率の年度を決められません。「項目を直す」で支給日を入れてください。" });
    return { checks, sources: [], notes, digest: g };
  }
  const deferred = settings.collect !== "same"; // 翌月徴収（ふつう）
  const premiumYm = kind === "bonus" ? payYm : (deferred ? prevMonth(payYm) : payYm);
  const T = d.totals || {};

  /* --- 1. 足し算 --- */
  if (T.gross != null) add({ id: "sum_gross", group: "足し算", title: "支給額の合計", status: Math.abs(T.gross - g.gross) <= 1 ? "ok" : "ng", actual: T.gross, expected: g.gross, detail: Math.abs(T.gross - g.gross) <= 1 ? "支給項目の合計と、明細の総支給額が合っています。" : `支給項目を足すと${yen(g.gross)}ですが、明細の総支給額は${yen(T.gross)}です。読み取りの間違いか、明細に載っていない項目があるかもしれません。` });
  if (T.deductions_total != null) add({ id: "sum_ded", group: "足し算", title: "控除額の合計", status: Math.abs(T.deductions_total - g.dedTotal) <= 1 ? "ok" : "ng", actual: T.deductions_total, expected: g.dedTotal, detail: Math.abs(T.deductions_total - g.dedTotal) <= 1 ? "控除項目の合計と、明細の控除合計が合っています。" : `控除項目を足すと${yen(g.dedTotal)}ですが、明細の控除合計は${yen(T.deductions_total)}です。` });
  if (T.net != null) {
    const base = (T.gross ?? g.gross) - (T.deductions_total ?? g.dedTotal);
    add({ id: "sum_net", group: "足し算", title: "差引支給額", status: Math.abs(T.net - base) <= 1 ? "ok" : "warn", actual: T.net, expected: base, detail: Math.abs(T.net - base) <= 1 ? "総支給額から控除合計を引いた額と合っています。" : `総支給額−控除合計＝${yen(base)}ですが、差引支給額は${yen(T.net)}です。立替金の精算や前払いなど、明細の別欄の調整があるかもしれません。` });
  }

  /* --- 2. 社会保険 --- */
  const careOn = careApplies(settings, premiumYm);
  const hasCare = (g.si.care || 0) > 0;
  if (careOn === false && hasCare) add({ id: "care_age", group: "健康保険", title: "介護保険料の対象", status: "ng", detail: `${premiumYm.replace("-", "年")}月分の時点で40歳になる前（または65歳以上）なのに、介護保険料が引かれています。生年月日の設定と、会社の登録を確かめてください。` });
  if (careOn === true && !hasCare && g.si.health != null && settings.health_mode !== "union") notes.push("40〜64歳なので介護保険料がかかる月ですが、明細に介護保険の行がありません。健康保険の行にまとめて載っている場合はそのままで大丈夫です。");

  let std = null, stdHow = "";
  const printedStd = Number(d.printed?.standard_monthly) || null;
  const pensionAmt = g.si.pension;
  let bonusStd = null;
  if (kind === "bonus") {
    bonusStd = Math.floor(g.wageTotal / 1000) * 1000;
  } else if (printedStd) { std = printedStd; stdHow = "明細に書いてある標準報酬月額"; }
  else if (Number(settings.std_monthly) && (!settings.std_from || premiumYm >= settings.std_from)) { std = Number(settings.std_monthly); stdHow = "設定に入れた標準報酬月額"; }
  else if (pensionAmt) {
    const hit = PENSION_STDS(premiumYm).find(s => judge(pensionAmt, s * PENSION_RATE / 200, 0) === "ok");
    if (hit) { std = hit; stdHow = "厚生年金の額から逆算した標準報酬月額"; }
  }

  // 厚生年金
  if (pensionAmt != null) {
    used.add("pension");
    if (kind === "bonus") {
      const base = Math.min(bonusStd, 1500000);
      const exact = base * PENSION_RATE / 200;
      add({ id: "pension", group: "厚生年金", title: "厚生年金（賞与）", status: judge(pensionAmt, exact), actual: pensionAmt, expected: roundSI(exact), src: "pension",
        detail: `標準賞与額 ${yen(base)}（賞与${yen(g.wageTotal)}の千円未満切り捨て${bonusStd > 1500000 ? "、1回150万円が上限" : ""}）× 18.3% ÷ 2。` });
    } else if (std) {
      const exact = std * PENSION_RATE / 200;
      const pg = PENSION_STDS(premiumYm).indexOf(std) + 1;
      add({ id: "pension", group: "厚生年金", title: "厚生年金", status: judge(pensionAmt, exact), actual: pensionAmt, expected: roundSI(exact), src: "pension",
        detail: `${stdHow} ${yen(std)}${pg ? `（厚生年金 ${pg}等級）` : ""} × 18.3% ÷ 2。` + (stdHow.includes("逆算") ? "厚生年金の額が等級表のどれかとぴったり合ったので、その等級として他の保険料も確かめています。" : "") });
    } else {
      add({ id: "pension", group: "厚生年金", title: "厚生年金", status: "ng", actual: pensionAmt, src: "pension",
        detail: `${yen(pensionAmt)}は、標準報酬月額の等級表（18.3%の折半）のどの等級とも合いません。厚生年金基金に入っている、読み取りが違う、などの可能性があります。標準報酬月額がわかれば設定に入れると確かめられます。` });
    }
  }

  // 健康保険（＋介護＋子ども・子育て支援金）
  const hTotalActual = ["health", "care", "support"].reduce((n, c) => n + (g.si[c] || 0), 0);
  const hasHealth = g.si.health != null || g.si.care != null || g.si.support != null;
  const base = kind === "bonus" ? bonusStd : std;
  if (hasHealth && base) {
    const k = KYOKAI.find(r => premiumYm >= r.from);
    const sup = SUPPORT.find(r => premiumYm >= r.from);
    const careFlag = careOn ?? hasCare;
    const mode = settings.health_mode || "auto";
    let hp = null, cp = 0, sp = 0, how = "", src = null;
    if (mode === "union" && Number(settings.union_health)) {
      hp = Number(settings.union_health); cp = careFlag ? Number(settings.union_care) || 0 : 0; sp = premiumYm >= "2026-04" ? Number(settings.union_support) || 0 : 0;
      how = `健保組合の本人負担 健康保険${pct(hp)}${cp ? `＋介護${pct(cp)}` : ""}${sp ? `＋支援金${pct(sp)}` : ""}（設定の値）`;
    } else if (mode === "kyokai" && k) {
      const pi = PREFS.indexOf(settings.pref || "神奈川県");
      hp = k.health[pi] / 2; cp = careFlag ? k.care / 2 : 0; sp = sup ? sup.rate / 2 : 0; src = k.src;
      how = `協会けんぽ${PREFS[pi]}（${k.fy}）健康保険${pct(k.health[pi])}${cp ? `＋介護${pct(k.care)}` : ""}${sp ? `＋支援金${pct(sup.rate)}` : ""} の折半`;
    }
    const label = kind === "bonus" ? `標準賞与額 ${yen(base)}` : `標準報酬月額 ${yen(base)}`;
    if (hp != null) {
      const exactH = base * hp / 100, exactC = base * cp / 100, exactS = base * sp / 100;
      const sepOk = (g.si.care != null || g.si.support != null);
      let status, expected;
      if (sepOk) {
        const parts = [["health", exactH], ["care", exactC], ["support", exactS]].filter(([c, x]) => g.si[c] != null || x > 0);
        status = parts.every(([c, x]) => judge(g.si[c] ?? 0, x) === "ok") ? "ok" : (judge(hTotalActual, exactH + exactC + exactS, 2) === "ok" ? "ok" : "ng");
        expected = parts.reduce((n, [, x]) => n + roundSI(x), 0);
      } else {
        status = judge(hTotalActual, exactH + exactC + exactS, 2);
        expected = roundSI(exactH + exactC + exactS);
      }
      add({ id: "health", group: "健康保険", title: kind === "bonus" ? "健康保険（賞与）" : "健康保険", status, actual: hTotalActual, expected, src,
        detail: `${label} × ${how}。` + (sepOk ? "" : (cp || sp ? "介護・支援金の行がないので、健康保険の行にまとめて入っているとみて合計で比べています。" : "")) + (mode === "kyokai" && premiumYm >= "2027-03" ? `令和9年度（2027年3月分〜）の料率はまだ入っていないため、${k.fy}の料率で計算しています。` : "") });
    } else {
      // わからない：明細から料率を逆算
      const implied = hTotalActual / base * 100;
      const kp = k ? (() => { const pi = PREFS.indexOf(settings.pref || "神奈川県"); return { name: PREFS[pi], self: (k.health[pi] + (careFlag ? k.care : 0) + (sup ? sup.rate : 0)) / 2 }; })() : null;
      if (kp && judge(hTotalActual, base * kp.self / 100, 2) === "ok") {
        add({ id: "health", group: "健康保険", title: kind === "bonus" ? "健康保険（賞与）" : "健康保険", status: "ok", actual: hTotalActual, expected: roundSI(base * kp.self / 100), src: k.src,
          detail: `${label} × 協会けんぽ${kp.name}（${k.fy}）の本人負担${pct(kp.self, 3)}と合っています。設定で「協会けんぽ」を選ぶと、この料率で毎月確かめます。` });
      } else add({ id: "health", group: "健康保険", title: kind === "bonus" ? "健康保険（賞与）" : "健康保険", status: "info", actual: hTotalActual, src: k?.src,
        detail: `${label}に対して、本人負担は約${pct(implied, 3)}です（${careFlag ? "介護・" : ""}${sup ? "支援金を含む" : ""}）。` + (kp ? `協会けんぽ${kp.name}なら${pct(kp.self, 3)}です。` : "") + "健保組合に入っている場合は、組合のホームページの料率（本人負担分）を設定に入れると、毎月ぴったり確かめられます。" });
    }
  } else if (hasHealth && !base && kind === "salary") {
    add({ id: "health", group: "健康保険", title: "健康保険", status: "info", actual: hTotalActual, detail: "標準報酬月額がわからないため、健康保険料は確かめられませんでした。厚生年金の行が読めているか、設定で標準報酬月額を入れてください。" });
  }

  // 雇用保険
  if (g.si.employment != null) {
    const k = KOYO.find(r => payDate >= r.from && payDate <= r.to);
    const type = settings.emp_type || "general";
    if (k) {
      const exact = g.wageTotal * k[type] / 1000;
      add({ id: "employment", group: "雇用保険", title: kind === "bonus" ? "雇用保険（賞与）" : "雇用保険", status: judge(g.si.employment, exact), actual: g.si.employment, expected: roundSI(exact), src: k.src,
        detail: `${kind === "bonus" ? "賞与の額" : "賃金の総額（通勤手当も含む）"} ${yen(g.wageTotal)} × ${k[type]}/1000（${k.fy}・${EMP_TYPES[type]}・労働者負担）。` + (g.si.employment === 0 && g.wageTotal > 0 ? "0円なので、64歳以上の免除（令和2年3月で終了）や役員などでないか確かめてください。" : "") });
    } else add({ id: "employment", group: "雇用保険", title: "雇用保険", status: "info", actual: g.si.employment, detail: `支給日 ${payDate} の雇用保険料率はまだ入っていません（${KOYO[0].fy}まで）。` });
  }

  /* --- 3. 源泉所得税 --- */
  const n = Math.max(0, Number(settings.dependents) || 0);
  const ty = taxYear(payDate);
  const taxActual = g.si.income_tax;
  if (taxActual != null) {
    if (!ty) add({ id: "income_tax", group: "所得税", title: "所得税", status: "info", actual: taxActual, detail: `支給日の年（${payDate.slice(0, 4)}年）の源泉徴収税額表は入っていません（令和8年分・令和9年分に対応）。` });
    else if (kind === "salary") {
      const A = g.gross - g.nontax - g.siTotal - g.dc;
      const exact = monthlyTax(A, n, ty);
      const [lo, hi] = tableBand(A);
      const a = monthlyTax(lo, n, ty), b = monthlyTax(hi, n, ty);
      const min = Math.min(a, b, exact) - 300, max = Math.max(a, b, exact) + 300;
      const st = taxActual >= min && taxActual <= max ? "ok" : (Math.abs(taxActual - exact) <= Math.max(1000, exact * 0.08) ? "warn" : "ng");
      add({ id: "income_tax", group: "所得税", title: "所得税（源泉）", status: st, actual: taxActual, expected: exact, src: TAX[ty].src,
        detail: `社会保険料などを引いた後の給与 ${yen(A)}（課税の支給額${yen(g.gross - g.nontax)}−社会保険料${yen(g.siTotal)}${g.dc ? `−確定拠出年金${yen(g.dc)}` : ""}）、扶養親族等${n}人、${TAX[ty].label}の甲欄で計算。電子計算機の特例の式では${yen(exact)}です。月額表は金額のきざみごとの表なので、${yen(Math.max(0, min))}〜${yen(max)}なら合っているとみています。` + (st !== "ok" ? "扶養の人数（設定）、年の途中の入社、乙欄（ほかの会社に扶養控除等申告書を出している）などで変わります。" : "") });
    } else {
      // 賞与
      const prev = d.printed?.prev_month_after_si != null ? { A: Number(d.printed.prev_month_after_si), from: "明細に書いてある前月の給与" } : prevSalaryA(history, payYm);
      const after = g.gross - g.nontax - g.siTotal - g.dc;
      if (!prev) add({ id: "income_tax", group: "所得税", title: "所得税（賞与）", status: "info", actual: taxActual,
        detail: `賞与の所得税は「前月の給与（社会保険料などを引いた後）」で率が決まります。前の月の給与明細を読み込むと確かめられます。今回の率は約${pct(taxActual / Math.max(1, after) * 100, 3)}です。` });
      else if (prev.A <= 0 || after > prev.A * 10) {
        const t1 = monthlyTax(prev.A + after / 6, n, ty), t0 = monthlyTax(prev.A, n, ty);
        const exact = (t1 - t0) * 6;
        const st = Math.abs(taxActual - exact) <= Math.max(600, exact * 0.05) ? "ok" : "warn";
        add({ id: "income_tax", group: "所得税", title: "所得税（賞与）", status: st, actual: taxActual, expected: exact, src: TAX[ty].src,
          detail: `賞与（社会保険料などを引いた後${yen(after)}）が前月の給与（${yen(prev.A)}、${prev.from}）の10倍を超えるため、月額表を使う計算（賞与の6分の1を前月の給与に足して求める方法）で目安を出しています。` });
      } else {
        const rate = bonusRate(prev.A, n, ty);
        const exact = after * rate / 100;
        const st = Math.abs(taxActual - Math.floor(exact)) <= 1 ? "ok" : "ng";
        add({ id: "income_tax", group: "所得税", title: "所得税（賞与）", status: st, actual: taxActual, expected: Math.floor(exact), src: TAX[ty].src,
          detail: `前月の給与（社会保険料などを引いた後）${yen(prev.A)}（${prev.from}）、扶養親族等${n}人 → ${TAX[ty].label}の算出率の表で${rate}%。社会保険料などを引いた後の賞与 ${yen(after)} × ${rate}%（1円未満切り捨て）。` });
      }
    }
  }

  /* --- 4. 住民税・前月比べ --- */
  const prevSame = previousSlip(history, slip, kind);
  if (kind === "salary" && g.si.resident_tax != null) {
    const m = Number(payYm.slice(5));
    const fy = m >= 6 ? Number(payYm.slice(0, 4)) : Number(payYm.slice(0, 4)) - 1; // 6月〜翌5月
    const annual = Number(settings.resident?.[fy]) || null;
    if (annual) {
      const monthly = Math.floor(annual / 12 / 100) * 100;
      const june = annual - monthly * 11;
      const exp = m === 6 ? june : monthly;
      add({ id: "resident_tax", group: "住民税", title: "住民税", status: Math.abs(g.si.resident_tax - exp) <= 0 ? "ok" : (Math.abs(g.si.resident_tax - (m === 6 ? monthly : june)) === 0 ? "ok" : "ng"), actual: g.si.resident_tax, expected: exp,
        detail: `${fy}年度の年税額 ${yen(annual)}（設定）を12か月で割ると、6月が${yen(june)}、7月〜翌5月が${yen(monthly)}（100円未満は6月にまとめる）。` });
    } else {
      const p = prevSame ? digest(prevSame.data).si.resident_tax : null;
      if (p != null) {
        const same = p === g.si.resident_tax;
        add({ id: "resident_tax", group: "住民税", title: "住民税", status: same ? "ok" : (m === 6 || m === 7 ? "info" : "warn"), actual: g.si.resident_tax, expected: p,
          detail: same ? "先月と同じ額です（住民税は6月に年度が切り替わり、7月からは毎月同じ額）。"
            : (m === 6 ? `6月は住民税の新しい年度の1回目で、端数がまとめて入るため先月（${yen(p)}）と違う額になります。決定通知書の年税額を設定に入れると、ぴったり確かめられます。`
              : m === 7 ? `7月は6月（${yen(p)}）の端数がなくなり、毎月の額になる月です。`
                : `6月以外で住民税の額が変わっています（先月${yen(p)}）。引っ越し・修正申告・ふるさと納税の反映などで変更通知が来ていないか確かめてください。`) });
      }
    }
  }

  /* --- 5. 前の月とのくらべ（社会保険の変わり目） --- */
  if (kind === "salary" && prevSame) {
    const pg = digest(prevSame.data);
    if (pg.si.pension != null && pensionAmt != null && pg.si.pension !== pensionAmt) {
      const pm = premiumYm.slice(5);
      const usual = pm === "09" ? "9月分は定時決定（4〜6月の給与の平均）で標準報酬月額が変わる月なので、変わるのは自然です。" : "";
      add({ id: "std_change", group: "厚生年金", title: "標準報酬月額の変わり目", status: usual ? "info" : "warn", actual: pensionAmt, expected: pg.si.pension,
        detail: `厚生年金が先月の${yen(pg.si.pension)}から${yen(pensionAmt)}に変わりました。` + (usual || "9月分以外での変更は、随時改定（固定給が大きく変わって3か月たった）か、会社の手続きのずれの可能性があります。") });
    }
  }

  /* --- 6. 定時決定の答え合わせ（4〜6月に払われた給与の平均） --- */
  if (kind === "salary" && std && pensionAmt != null) {
    const y = Number(premiumYm.slice(0, 4)) - (premiumYm.slice(5) < "09" ? 1 : 0);
    if (premiumYm >= `${y}-09`) {
      const months = [`${y}-04`, `${y}-05`, `${y}-06`];
      const pays = months.map(mm => history.find(h => h.kind !== "bonus" && ymOf(h.pay_date) === mm)).filter(Boolean);
      if (pays.length === 3) {
        const avg = pays.reduce((n, h) => n + digest(h.data).wageTotal, 0) / 3;
        const want = pensionStd(avg, premiumYm).std;
        add({ id: "teiji", group: "厚生年金", title: "定時決定の答え合わせ", status: want === std ? "ok" : "warn", actual: std, expected: want,
          detail: `${y}年4〜6月に払われた給与の平均 ${yen(avg)}（通勤手当・残業代を含む）→ 標準報酬月額 ${yen(want)}。今の標準報酬月額は${yen(std)}です。` + (want === std ? "" : "4〜6月に休んだ日がある（支払基礎日数17日未満）、さかのぼりの昇給、随時改定などでずれることがあります。") });
      }
    }
  }

  /* --- 7. 残業の単価 --- */
  const ot = (d.earnings || []).filter(x => x.cat === "overtime");
  const otHours = (d.attendance || []).filter(a => /時間外|残業|普通残業|法定外/.test(a.name || "") && !/深夜|休日/.test(a.name || "")).reduce((n, a) => n + (Number(a.value) || 0), 0);
  if (kind === "salary" && ot.length && otHours > 0) {
    const amt = ot.filter(x => !/深夜|休日/.test(x.name || "")).reduce((n, x) => n + (Number(x.amount) || 0), 0);
    if (amt > 0) {
      const unit = amt / otHours / 1.25;
      let detail = `時間外手当 ${yen(amt)} ÷ ${otHours}時間 ÷ 1.25 ＝ 1時間あたり約${yen(unit)}。`;
      let status = "info";
      if (prevSame) {
        const pd = prevSame.data;
        const pAmt = (pd.earnings || []).filter(x => x.cat === "overtime" && !/深夜|休日/.test(x.name || "")).reduce((n, x) => n + (Number(x.amount) || 0), 0);
        const pH = (pd.attendance || []).filter(a => /時間外|残業|普通残業|法定外/.test(a.name || "") && !/深夜|休日/.test(a.name || "")).reduce((n, a) => n + (Number(a.value) || 0), 0);
        if (pAmt > 0 && pH > 0) {
          const pu = pAmt / pH / 1.25;
          const diff = Math.abs(unit - pu) / pu;
          detail += `先月は約${yen(pu)}。`;
          status = diff < 0.03 ? "ok" : "warn";
          if (status === "warn") detail += "単価が3%以上変わっています。昇給や手当の変更がなければ、時間の数え方や計算を確かめてもよさそうです。";
        }
      }
      add({ id: "overtime", group: "勤怠", title: "残業の単価", status, actual: Math.round(unit), detail });
    }
  }

  const summary = { ok: 0, ng: 0, warn: 0, info: 0 };
  for (const c of checks) if (summary[c.status] != null) summary[c.status]++;
  return {
    checks, notes, digest: g, premiumYm, std, bonusStd, summary,
    sources: [...used].map(k => SOURCES[k]).filter(Boolean),
  };
}

function prevSalaryA(history, payYm) {
  const pm = prevMonth(payYm);
  const h = history.filter(x => x.kind !== "bonus" && ymOf(x.pay_date) === pm).sort((a, b) => String(b.pay_date).localeCompare(a.pay_date))[0];
  if (!h) return null;
  const g = digest(h.data);
  return { A: g.gross - g.nontax - g.siTotal - g.dc, from: `${pm.replace("-", "年")}月の給与明細から` };
}
export function previousSlip(history, slip, kind) {
  return history.filter(h => h.id !== slip.id && (h.kind === "bonus") === (kind === "bonus") && String(h.pay_date) < String(slip.pay_date))
    .sort((a, b) => String(b.pay_date).localeCompare(a.pay_date))[0] || null;
}

/* ===================== 先月との違い ===================== */
const key = s => String(s || "").replace(/[\s　（）()・]/g, "");
export function diffSlips(cur, prev) {
  if (!prev) return null;
  const rows = [];
  for (const side of ["earnings", "deductions"]) {
    const a = cur.data[side] || [], b = prev.data[side] || [];
    const seen = new Set();
    for (const x of a) {
      const y = b.find(z => key(z.name) === key(x.name)) || b.find(z => z.cat === x.cat && x.cat !== "other" && x.cat !== "other_allowance" && !seen.has(z));
      if (y) seen.add(y);
      rows.push({ side, name: x.name, cat: x.cat, now: Number(x.amount) || 0, before: y ? Number(y.amount) || 0 : null });
    }
    for (const y of b) if (!seen.has(y) && !a.some(x => key(x.name) === key(y.name))) rows.push({ side, name: y.name, cat: y.cat, now: null, before: Number(y.amount) || 0 });
  }
  const g1 = digest(cur.data), g0 = digest(prev.data);
  return { rows, gross: [g1.gross, g0.gross], ded: [g1.dedTotal, g0.dedTotal], net: [cur.data.totals?.net ?? g1.net, prev.data.totals?.net ?? g0.net], prevDate: prev.pay_date };
}
