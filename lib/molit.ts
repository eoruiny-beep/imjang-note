import { XMLParser } from "fast-xml-parser";
import type { HouseKind, Rent, Trade } from "./types";
import { normName } from "./format";

/** 국토교통부 실거래가 공개 API (공공데이터포털) */
export const TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev";
export const RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent";
/** 오피스텔 (별도 활용신청 필요. 신청 전이면 조용히 건너뜀) */
export const OFFI_TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade";
export const OFFI_RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent";
/** 연립·다세대(빌라) (별도 활용신청 필요. 신청 전이면 건너뛰고 skipped로 알려 줌) */
export const RH_TRADE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2";
export const RH_RENT_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcRHRent/getRTMSDataSvcRHRent";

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

/** 응답 항목의 이름 필드로 자료 종류를 판단 (아파트 aptNm, 오피스텔 offiNm, 연립·다세대 mhouseNm) */
function kindOf(r: Raw): HouseKind {
  const ht = str(r.houseType);
  if (r.mhouseNm !== undefined || ht === "연립" || ht === "다세대") return ht === "다세대" ? "다세대" : "연립";
  if (r.offiNm !== undefined) return "오피스텔";
  return "아파트";
}
const nameOf = (r: Raw) => str(r.aptNm) || str(r.offiNm) || str(r.mhouseNm);

export function toTrade(r: Raw): Trade {
  return {
    name: nameOf(r),
    dong: str(r.umdNm),
    kind: kindOf(r),
    jibun: str(r.jibun),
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
    name: nameOf(r),
    dong: str(r.umdNm),
    kind: kindOf(r),
    jibun: str(r.jibun),
    area: num(r.excluUseAr),
    floor: str(r.floor),
    deposit: num(r.deposit),
    monthly: num(r.monthlyRent),
    date: ymd(r.dealYear, r.dealMonth, r.dealDay),
    contractType: str(r.contractType),
    buildYear: str(r.buildYear),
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

/** 두 단지명이 얼마나 비슷한지 0~100 */
export function nameScore(candidate: string, target: string): number {
  const a = normName(candidate);
  const t = normName(target);
  if (!t || !a) return 0;
  if (a === t) return 100;
  if (a.includes(t) || t.includes(a)) return 80 - Math.abs(a.length - t.length);
  let common = 0;
  for (const ch of new Set(a)) if (t.includes(ch)) common++;
  return (common / Math.max(a.length, t.length)) * 60;
}

/** 이 점수 아래면 "같은 단지"로 보지 않음 (예: 강남빌라 ↔ 아남1 은 15점) */
export const MIN_NAME_SCORE = 40;

/** 단지명 후보를 내 단지 이름과 비슷한 순으로 정렬 */
export function rankNames(names: string[], target: string): string[] {
  return [...names].sort((x, y) => nameScore(y, target) - nameScore(x, target) || x.localeCompare(y, "ko"));
}

/** 지번 비교: "109" = "109-0", 앞뒤 공백·"산" 표기 차이는 무시 */
export function sameJibun(a: string | undefined, b: string | undefined): boolean {
  const n = (s: string | undefined) => (s ?? "").replace(/\s/g, "").replace(/^산/, "").replace(/-0+$/, "");
  return !!n(a) && n(a) === n(b);
}

type Rec = { name: string; jibun: string; kind: HouseKind };

/** 실거래 자료에서 한 건물을 가리키는 키. 주상복합은 아파트·오피스텔이 이름과 지번이 같아 종류까지 넣어 구분 */
export const recKey = (r: { name: string; kind: HouseKind }) => `${r.name}|${r.kind}`;

/** 저장된 선택값 "이름|종류" (예전 값은 이름만) → { name, kind } */
export function parseKey(v: string | null | undefined): { name: string; kind?: HouseKind } {
  const s = v ?? "";
  const i = s.lastIndexOf("|");
  if (i < 0) return { name: s };
  return { name: s.slice(0, i), kind: (s.slice(i + 1) as HouseKind) || undefined };
}

/** 단지 이름에 종류가 들어 있으면 그 종류를 먼저 찾음 (예: "브라운스톤서울오피스텔" → 오피스텔) */
export function kindHint(want: string): HouseKind | undefined {
  if (/오피스텔/.test(want)) return "오피스텔";
  if (/아파트/.test(want)) return "아파트";
  return undefined;
}

export type Match = {
  name: string;
  kind?: HouseKind;
  byJibun: boolean;
  /** 이름에 든 종류(예: 오피스텔) 거래가 없어 다른 종류(예: 같은 건물 아파트)로 찾았을 때 원래 찾던 종류 */
  wanted?: HouseKind;
};

/** 후보 중 이름이 가장 비슷하고 거래가 많은 건물 하나 (이름에 든 종류를 우선) */
function best(cands: Rec[], want: string): Match | null {
  if (!cands.length) return null;
  const count = new Map<string, { r: Rec; n: number }>();
  cands.forEach((r) => {
    const k = recKey(r);
    const c = count.get(k);
    if (c) c.n++;
    else count.set(k, { r, n: 1 });
  });
  const hint = kindHint(want);
  const all = [...count.values()];
  const pref = hint ? all.filter((c) => c.r.kind === hint) : [];
  const pool = pref.length ? pref : all;
  pool.sort((a, b) => nameScore(b.r.name, want) - nameScore(a.r.name, want) || b.n - a.n);
  const top = pool[0].r;
  return { name: top.name, kind: top.kind, byJibun: false, wanted: hint && top.kind !== hint ? hint : undefined };
}

/**
 * 실거래 자료에서 이 단지를 찾음.
 * 1) 같은 지번 거래가 있으면 그 건물 (빌라는 이름이 흔해서 지번이 가장 확실)
 * 2) 없으면 이름이 충분히 비슷한 건물
 * 3) 둘 다 없으면 name "" (엉뚱한 단지를 붙이지 않음)
 * 주상복합처럼 같은 이름·지번에 아파트와 오피스텔이 함께 있으면 종류로 나누고, 단지 이름에 든 종류를 먼저 고름.
 */
export function pickMatch(recs: Rec[], want: string, jibun?: string): Match {
  const named = recs.filter((r) => r.name);
  if (jibun) {
    const m = best(named.filter((r) => sameJibun(r.jibun, jibun)), want);
    if (m) return { ...m, byJibun: true };
  }
  const m = best(named.filter((r) => r.name === want || nameScore(r.name, want) >= MIN_NAME_SCORE), want);
  return m ?? { name: "", byJibun: false };
}

/** 이 단지의 거래만 (종류가 정해졌으면 같은 종류만, 지번으로 찾았으면 같은 지번만) */
export const isMatch = (m: Pick<Match, "name" | "kind" | "byJibun">, jibun?: string) => (r: Rec) =>
  !!m.name && r.name === m.name && (!m.kind || r.kind === m.kind) && (!m.byJibun || sameJibun(r.jibun, jibun));

export type SummaryRow = { area: number; sale?: number; saleDate?: string; jeon?: number; jeonDate?: string; n: number };
export type Summary = {
  name: string;
  rows: SummaryRow[];
  year?: string;
  households?: number;
  /** 찾던 종류(예: 오피스텔) 거래가 없어 시세를 비워 둠 */
  wanted?: string;
  error?: string;
};

/** 한 단지의 평형별 최근 매매·전세 (거래 많은 평형 3개까지, 면적 순) */
export function summarize(trades: Trade[], rents: Rent[], want: string, jibun?: string, picked?: string | null): Summary {
  const p = picked ? parseKey(picked) : null;
  const m: Match = p?.name ? { name: p.name, kind: p.kind, byJibun: false } : pickMatch([...trades, ...rents], want, jibun);
  if (!m.name) return { name: "", rows: [] };
  const mine = isMatch(m, jibun);
  const name = m.name;
  if (m.wanted) {
    // 오피스텔을 찾는데 같은 건물 아파트 거래만 있을 때: 다른 상품의 시세를 보여 주지 않고, 준공연도만 씀
    const year = [...trades, ...rents].filter(mine).find((x) => x.buildYear)?.buildYear || undefined;
    return { name, rows: [], year, wanted: m.wanted };
  }
  const t = trades.filter((x) => mine(x) && !x.canceled).sort((a, b) => b.date.localeCompare(a.date));
  const j = rents.filter((x) => mine(x) && x.monthly === 0).sort((a, b) => b.date.localeCompare(a.date));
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
  // 준공연도: 매매에 없으면 전월세(월세 포함) 기록에서
  const year = [...t, ...rents.filter(mine)].find((x) => x.buildYear)?.buildYear || undefined;
  return { name, rows, year };
}

/**
 * 아파트 + 오피스텔 + 연립·다세대 최근 n개월 거래를 한 번에.
 * 오피스텔·연립다세대 API 오류(활용신청 전 등)는 건너뛰고 skipped에 이름을 담아 돌려줌.
 */
export async function fetchAll(key: string, lawd: string, months: number, dong: string) {
  const yms = recentMonths(months);
  const get = (url: string) => Promise.all(yms.map((ym) => fetchMonth(url, key, lawd, ym))).then((a) => a.flat());
  const skipped = new Set<string>();
  const soft = (url: string, label: string) =>
    get(url).catch(() => {
      skipped.add(label);
      return [] as Raw[];
    });
  const [at, ar, ot, or, rt, rr] = await Promise.all([
    get(TRADE_URL),
    get(RENT_URL),
    soft(OFFI_TRADE_URL, "오피스텔"),
    soft(OFFI_RENT_URL, "오피스텔"),
    soft(RH_TRADE_URL, "연립·다세대"),
    soft(RH_RENT_URL, "연립·다세대"),
  ]);
  const inDong = <T extends { dong: string }>(x: T) => !dong || x.dong === dong;
  const trades = [...at, ...ot, ...rt].map(toTrade).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
  const rents = [...ar, ...or, ...rr].map(toRent).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
  return { trades, rents, months: yms, skipped: [...skipped] };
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
