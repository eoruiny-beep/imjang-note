import { XMLParser } from "fast-xml-parser";
import type { Rent, Trade } from "./types";
import { normName } from "./format";

/** 국토교통부 실거래가 공개 API (공공데이터포털) */
export const TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev";
export const RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";
/** 오피스텔 (별도 활용신청 필요. 신청 전이면 조용히 건너뜀) */
export const OFFI_TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade";
export const OFFI_RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent";

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });

type Raw = Record<string, unknown>;
type Parsed = { code: string; msg: string; total: number; items: Raw[] };

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
const num = (v: unknown) => {
  const n = parseFloat(str(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const ymd = (y: unknown, m: unknown, d: unknown) =>
  `${str(y)}-${str(m).padStart(2, "0")}-${str(d).padStart(2, "0")}`;

/** XML 응답을 header/body/items로 정리. 오류 응답(OpenAPI_ServiceResponse)도 처리 */
export function parseMolitXml(xml: string): Parsed {
  const doc = parser.parse(xml) as Raw;
  const gwErr = doc.OpenAPI_ServiceResponse as Raw | undefined;
  if (gwErr) {
    const h = (gwErr.cmmMsgHeader || {}) as Raw;
    return { code: str(h.returnReasonCode) || "99", msg: str(h.returnAuthMsg) || str(h.errMsg) || "API 오류", total: 0, items: [] };
  }
  const res = (doc.response || {}) as Raw;
  const header = (res.header || {}) as Raw;
  const body = (res.body || {}) as Raw;
  const itemsNode = (body.items || {}) as Raw;
  const it = itemsNode.item as Raw | Raw[] | undefined;
  const items = Array.isArray(it) ? it : it ? [it] : [];
  return { code: str(header.resultCode), msg: str(header.resultMsg), total: num(body.totalCount), items };
}

export const isOk = (code: string) => code === "000" || code === "00";

export function toTrade(r: Raw): Trade {
  return {
    name: str(r.aptNm) || str(r.offiNm),
    dong: str(r.umdNm),
    area: num(r.excluUseAr),
    floor: str(r.floor),
    price: num(r.dealAmount),
    date: ymd(r.dealYear, r.dealMonth, r.dealDay),
    canceled: str(r.cdealType) === "O",
    dealType: str(r.dealingGbn),
    buildYear: str(r.buildYear),
  };
}

export function toRent(r: Raw): Rent {
  return {
    name: str(r.aptNm) || str(r.offiNm),
    dong: str(r.umdNm),
    area: num(r.excluUseAr),
    floor: str(r.floor),
    deposit: num(r.deposit),
    monthly: num(r.monthlyRent),
    date: ymd(r.dealYear, r.dealMonth, r.dealDay),
    contractType: str(r.contractType),
  };
}

/** 오늘 기준 최근 n개월의 YYYYMM 목록 (이번 달 포함) */
export function recentMonths(n: number, from = new Date()): string[] {
  const out: string[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), 1);
  for (let i = 0; i < n; i++) {
    out.push(`${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`);
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}

/** 한 달치 자료를 페이지 끝까지 가져옴 (페이지당 1000건, 최대 5페이지) */
export async function fetchMonth(url: string, key: string, lawd: string, ym: string): Promise<Raw[]> {
  const all: Raw[] = [];
  for (let page = 1; page <= 5; page++) {
    const q = new URLSearchParams({ serviceKey: key, LAWD_CD: lawd, DEAL_YMD: ym, pageNo: String(page), numOfRows: "1000" });
    const res = await fetch(`${url}?${q}`, { next: { revalidate: 60 * 60 * 12 } });
    const text = await res.text();
    if (!res.ok) throw new Error(`실거래가 API HTTP ${res.status}`);
    const p = parseMolitXml(text);
    if (!isOk(p.code)) throw new Error(`실거래가 API 오류 ${p.code} ${p.msg}`.trim());
    all.push(...p.items);
    if (all.length >= p.total || p.items.length < 1000) break;
  }
  return all;
}

/** 단지명 후보를 내 단지 이름과 비슷한 순으로 정렬 */
export function rankNames(names: string[], target: string): string[] {
  const t = normName(target);
  const score = (n: string) => {
    const a = normName(n);
    if (!t) return 0;
    if (a === t) return 100;
    if (a.includes(t) || t.includes(a)) return 80 - Math.abs(a.length - t.length);
    let common = 0;
    for (const ch of new Set(a)) if (t.includes(ch)) common++;
    return (common / Math.max(a.length, t.length)) * 60;
  };
  return [...names].sort((x, y) => score(y) - score(x) || x.localeCompare(y, "ko"));
}

export type SummaryRow = { area: number; sale?: number; saleDate?: string; jeon?: number; jeonDate?: string; n: number };
export type Summary = { name: string; rows: SummaryRow[]; year?: string; households?: number; error?: string };

/** 한 단지의 평형별 최근 매매·전세 (거래 많은 평형 3개까지, 면적 순) */
export function summarize(trades: Trade[], rents: Rent[], want: string): Summary {
  const names = [...new Set([...trades.map((t) => t.name), ...rents.map((r) => r.name)])].filter(Boolean);
  const name = names.includes(want) ? want : rankNames(names, want)[0] ?? "";
  if (!name) return { name: "", rows: [] };
  const t = trades.filter((x) => x.name === name && !x.canceled).sort((a, b) => b.date.localeCompare(a.date));
  const j = rents.filter((x) => x.name === name && x.monthly === 0).sort((a, b) => b.date.localeCompare(a.date));
  const map = new Map<number, SummaryRow>();
  const row = (a: number) => map.get(a) ?? (map.set(a, { area: a, n: 0 }), map.get(a)!);
  t.forEach((x) => {
    const r = row(Math.round(x.area));
    r.n++;
    if (r.sale === undefined) { r.sale = x.price; r.saleDate = x.date; }
  });
  j.forEach((x) => {
    const r = row(Math.round(x.area));
    r.n++;
    if (r.jeon === undefined) { r.jeon = x.deposit; r.jeonDate = x.date; }
  });
  const rows = [...map.values()].sort((a, b) => b.n - a.n).slice(0, 3).sort((a, b) => a.area - b.area);
  const year = t.find((x) => x.buildYear)?.buildYear || undefined;
  return { name, rows, year };
}

/** 아파트 + 오피스텔 최근 n개월 거래를 한 번에. 오피스텔 API 오류(미신청 등)는 무시 */
export async function fetchAll(key: string, lawd: string, months: number, dong: string) {
  const yms = recentMonths(months);
  const get = (url: string) => Promise.all(yms.map((ym) => fetchMonth(url, key, lawd, ym))).then((a) => a.flat());
  const soft = (url: string) => get(url).catch(() => [] as Record<string, unknown>[]);
  const [at, ar, ot, or] = await Promise.all([get(TRADE_URL), get(RENT_URL), soft(OFFI_TRADE_URL), soft(OFFI_RENT_URL)]);
  const inDong = <T extends { dong: string }>(x: T) => !dong || x.dong === dong;
  const trades = [...at, ...ot].map(toTrade).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
  const rents = [...ar, ...or].map(toRent).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
  return { trades, rents, months: yms };
}

/* ── 공동주택 관리정보(K-apt): 세대수·사용승인일 ── */
export const KAPT_LIST_URL = "https://apis.data.go.kr/1613000/AptListService4/getLegaldongAptList4";
export const KAPT_BASIC_URL = "https://apis.data.go.kr/1613000/AptBasisInfoServiceV5/getAphusBassInfoV5";

/** JSON 또는 XML 응답에서 item 목록을 꺼냄 */
function itemsOf(text: string): Raw[] {
  let body: Raw | undefined;
  try {
    const j = JSON.parse(text) as Raw;
    body = ((j.response as Raw | undefined)?.body ?? (j.body as Raw | undefined)) as Raw | undefined;
  } catch {
    const doc = parser.parse(text) as Raw;
    body = ((doc.response as Raw | undefined)?.body) as Raw | undefined;
  }
  if (!body) return [];
  const raw = (body.items as Raw | Raw[] | undefined) ?? (body.item as Raw | undefined);
  const inner = raw && !Array.isArray(raw) && (raw as Raw).item !== undefined ? (raw as Raw).item : raw;
  return Array.isArray(inner) ? (inner as Raw[]) : inner ? [inner as Raw] : [];
}

/** 법정동 코드(10자리) + 단지명으로 세대수·준공연도 찾기. 신청 전이거나 못 찾으면 null */
export async function fetchKapt(key: string, bjdCode: string, name: string): Promise<{ households?: number; year?: string } | null> {
  try {
    const q = new URLSearchParams({ serviceKey: key, bjdCode, pageNo: "1", numOfRows: "200", _type: "json" });
    const r = await fetch(`${KAPT_LIST_URL}?${q}`, { next: { revalidate: 60 * 60 * 24 * 7 } });
    if (!r.ok) return null;
    const list = itemsOf(await r.text()).map((x) => ({ code: str(x.kaptCode), name: str(x.kaptName) })).filter((x) => x.code);
    if (!list.length) return null;
    const best = rankNames(list.map((x) => x.name), name)[0];
    const a = normName(best ?? ""), b = normName(name);
    if (!best || !(a.includes(b) || b.includes(a) || [...new Set(a)].filter((c) => b.includes(c)).length >= Math.min(a.length, b.length) * 0.6)) return null;
    const code = list.find((x) => x.name === best)!.code;
    const q2 = new URLSearchParams({ serviceKey: key, kaptCode: code, _type: "json" });
    const r2 = await fetch(`${KAPT_BASIC_URL}?${q2}`, { next: { revalidate: 60 * 60 * 24 * 7 } });
    if (!r2.ok) return null;
    const it = itemsOf(await r2.text())[0];
    if (!it) return null;
    const households = num(it.kaptdaCnt) || undefined;
    const used = str(it.kaptUsedate);
    return { households, year: /^\d{4}/.test(used) ? used.slice(0, 4) : undefined };
  } catch {
    return null;
  }
}
