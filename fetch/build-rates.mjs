// node build-rates.mjs <bank.html> <YYYY-MM> <finlife_a.html> <finlife_shinhyup.html> <target.html>
import { readFileSync, writeFileSync } from "node:fs";
const [bankFile, bankMonth, finA, finS, target] = process.argv.slice(2);
const strip = s => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const num = s => (/^\d+(\.\d+)?%?$/.test(s) ? parseFloat(s) : null);

// ---- 은행 (은행연합회) : [이름, 평균, [951+ … 600이하]]
const SHORT = { "NH농협은행": "NH농협", "신한은행": "신한", "우리은행": "우리", "SC제일은행": "SC제일", "하나은행": "하나", "IBK기업은행": "IBK기업",
  "KB국민은행": "KB국민", "한국씨티은행": "씨티", "Sh수협은행": "Sh수협", "iM뱅크(구 대구은행)": "iM뱅크", "BNK부산은행": "BNK부산", "광주은행": "광주",
  "제주은행": "제주", "전북은행": "전북", "BNK경남은행": "BNK경남", "케이뱅크": "케이뱅크", "카카오뱅크": "카카오뱅크", "토스뱅크": "토스뱅크", "한국산업은행": "산업" };
const bh = readFileSync(bankFile, "utf8");
const bank = [];
for (const tr of bh.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
  const td = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]));
  if (td.length < 12 || td[1] !== "대출금리") continue;
  const g = td.slice(2, 11).map(num), avg = num(td[11]);
  if (avg == null) continue; // 취급 실적 없음
  bank.push([SHORT[td[0]] || td[0], avg, g]);
}
if (bank.length < 5) { console.error("은행 행이 너무 적음", bank.length); process.exit(1); }

// ---- 저축은행·보험·신협 (금융상품한눈에)
function rowsOf(file) {
  const html = readFileSync(file, "utf8"); const rows = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const tds = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]));
    if (tds.length >= 8 && tds.some(t => /^\d+\.\d+%$/.test(t))) rows.push(tds);
  }
  return rows;
}
const sector = (n, tag) => tag ? "신협" : /저축은행/.test(n) ? "저축은행" : /(생명|손해|화재|해상)/.test(n) ? "보험" : null;
const shortName = n => n.replace(/주식회사\s*/g, "").replace(/\s+/g, "").replace(/생명보험$/, "생명").replace(/화재해상보험$/, "화재").replace(/해상화재보험$/, "해상").replace(/신용협동조합$/, "신협");
const by = {};
for (const [file, tag] of [[finA, ""], [finS, "신협"]]) {
  for (const r of rowsOf(file)) {
    const [, co, , , type, , mn, mx, avg] = r;
    const sec = sector(co, tag); if (!sec) continue;
    const o = (by[sec + "|" + co] ||= { sec, name: shortName(co), min: null, max: null, avgs: [] });
    const a = num(mn), b = num(mx), c = num(avg);
    if (a != null) o.min = o.min == null ? a : Math.min(o.min, a);
    if (b != null) o.max = o.max == null ? b : Math.max(o.max, b);
    if (c != null) o.avgs.push(c);
  }
}
// [업권, 회사, 최저, 최고, 전월평균(낮은 상품), 전월평균(높은 상품)]
const order = { "저축은행": 1, "보험": 2, "신협": 3 };
const other = Object.values(by).sort((a, b) => order[a.sec] - order[b.sec] || a.name.localeCompare(b.name, "ko"))
  .map(o => [o.sec, o.name, o.min, o.max, o.avgs.length ? Math.min(...o.avgs) : null, o.avgs.length ? Math.max(...o.avgs) : null]);
if (other.length < 20) { console.error("2금융 행이 너무 적음", other.length); process.exit(1); }

const today = new Date(); const ymd = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
// updated = 금리가 마지막으로 바뀐 날, checked = 마지막으로 확인한 날
let data = { updated: ymd, checked: ymd, bankMonth, bank, other };
const html = readFileSync(target, "utf8");
const cur = html.match(/\/\*RATES_START\*\/const RATES = ([\s\S]*?);\/\*RATES_END\*\//);
if (!cur) { console.error("표시(RATES_START) 없음"); process.exit(1); }
try { // 금리가 그대로면 확인 날짜만 바꿈 (같은 날 다시 돌면 파일을 건드리지 않음)
  const old = JSON.parse(cur[1]);
  if (old.bankMonth === bankMonth && JSON.stringify(old.bank) === JSON.stringify(bank) && JSON.stringify(old.other) === JSON.stringify(other)) {
    console.log(`변동 없음 (${bankMonth} 공시, 마지막 변경 ${old.updated}, 확인 ${ymd})`);
    if (old.checked === ymd) process.exit(0);
    data = { ...old, checked: ymd };
  }
} catch { /* 형식이 다르면 그냥 새로 씀 */ }
const block = "/*RATES_START*/const RATES = " + JSON.stringify(data) + ";/*RATES_END*/";
writeFileSync(target, html.replace(/\/\*RATES_START\*\/[\s\S]*?\/\*RATES_END\*\//, () => block));
if (data.updated !== ymd) process.exit(0);
const cnt = s => other.filter(o => o[0] === s).length;
console.log(`갱신 완료 ${ymd} · 은행 ${bank.length}곳(${bankMonth} 공시) · 저축은행 ${cnt("저축은행")} · 보험 ${cnt("보험")} · 신협 ${cnt("신협")}`);
