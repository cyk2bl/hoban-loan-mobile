// 금리 자동 갱신 (깃허브 Actions·PC 공용, Node 20+)
// node fetch/fetch-rates.mjs <target.html>
// 은행: 은행연합회 소비자포털 / 저축은행·보험·신협: 금융감독원 금융상품한눈에
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const target = process.argv[2] || "index.html";
const here = dirname(fileURLToPath(import.meta.url));
const work = mkdtempSync(join(tmpdir(), "hoban-rates-"));
const euc = new TextDecoder("euc-kr");
const UA = { "User-Agent": "Mozilla/5.0 (rate-updater)" };

// 1) 은행 — 세션 쿠키 받고 공시월을 이번 달부터 거꾸로 찾기
const page = await fetch("https://portal.kfb.or.kr/compare/loan_household_new.php", { headers: UA });
const cookie = (page.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
const p = euc.decode(await page.arrayBuffer());
const banks = [...p.matchAll(/name="BankName" id="BankName\d+" value="([^"]+)"/g)].map(m => m[1]);
if (!banks.length) throw new Error("은행 목록을 못 읽음");
const str = encodeURIComponent(banks.join("|"));
let bankFile = null, bankMonth = null;
const now = new Date();
for (let k = 0; k < 4 && !bankFile; k++) {
  const t = new Date(now.getFullYear(), now.getMonth() - k, 1);
  const body = `year=${t.getFullYear()}&month=${t.getMonth() + 1}&opt_1=1&detail=0&str=${str}&select_new_balance=1`;
  const r = await fetch("https://portal.kfb.or.kr/compare/loan_household_new_search_result_new.php", {
    method: "POST", body,
    headers: { ...UA, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      Referer: "https://portal.kfb.or.kr/compare/loan_household_new.php", "X-Requested-With": "XMLHttpRequest" }
  });
  const h = euc.decode(await r.arrayBuffer());
  if (h.includes("resultList_ty02")) {
    bankFile = join(work, "bank.html"); writeFileSync(bankFile, h);
    bankMonth = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  }
}
if (!bankFile) throw new Error("은행연합회 공시 자료를 찾지 못했습니다.");
console.log("은행 공시월:", bankMonth);

// 2) 저축은행·보험·신협
const base = "https://finlife.fss.or.kr/finlife/ldng/houseMrtg/list.do?menuNo=700007&pageIndex=1&pageUnit=3000&mrtgType=A&loanMoney=100000000&houseMoney=300000000&period=10&areaType=01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16,17&joinWay=1,2,3,4,5,9&listOrder=lendRateAsc&lendRateType%5B%5D=C&lendRateType%5B%5D=F&rpayType%5B%5D=S&rpayType%5B%5D=D1&rpayType%5B%5D=D2";
const finA = join(work, "fin_a.html"), finS = join(work, "fin_sh.html");
writeFileSync(finA, await (await fetch(base + "&topFinGrpNo=030300,050000", { headers: UA })).text());
writeFileSync(finS, await (await fetch(base + "&topFinGrpNo=032000", { headers: UA })).text());

// 3) 정리해서 HTML에 넣기
execFileSync(process.execPath, [join(here, "build-rates.mjs"), bankFile, bankMonth, finA, finS, target], { stdio: "inherit" });
