import { XMLParser } from "fast-xml-parser";
import type { Rent, Trade } from "./types";
import { normName } from "./format";

/** 국토교통부 실거래가 공개 API (공공데이터포털) */
export const TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev";
export const RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";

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
    name: str(r.aptNm),
    dong: str(r.umdNm),
    area: num(r.excluUseAr),
    floor: str(r.floor),
    price: num(r.dealAmount),
    date: ymd(r.dealYear, r.dealMonth, r.dealDay),
    canceled: str(r.cdealType) === "O",
    dealType: str(r.dealingGbn),
  };
}

export function toRent(r: Raw): Rent {
  return {
    name: str(r.aptNm),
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
