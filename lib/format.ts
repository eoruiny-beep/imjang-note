import type { Complex, Unit } from "./types";

/** 억 단위 문자열 → "12.5억" */
export const eok = (v: string | number | null | undefined) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) && n > 0 ? `${Math.round(n * 100) / 100}억` : "–";
};

/** 만원 → "12억 5,000" 식 표기 */
export const manwon = (v: number) => {
  if (!Number.isFinite(v) || v <= 0) return "–";
  const e = Math.floor(v / 10000);
  const r = Math.round(v % 10000);
  if (!e) return `${r.toLocaleString("ko-KR")}만`;
  return r ? `${e}억 ${r.toLocaleString("ko-KR")}` : `${e}억`;
};

export const jeonseRate = (u: Unit) => {
  const s = parseFloat(u.sale);
  const j = parseFloat(u.jeon);
  return s > 0 && j > 0 ? `${Math.round((j / s) * 100)}%` : "";
};

export const avgScore = (c: Pick<Complex, "scores">) => {
  const v = Object.values(c.scores || {}).filter((x): x is number => typeof x === "number" && x > 0);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
};

/** 로컬 날짜 YYYY-MM-DD (toISOString은 UTC라 쓰지 않음) */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** 숫자와 점만 남김 */
export const numOnly = (s: string) => s.replace(/[^0-9.]/g, "");

/** 단지명 비교용 정규화: 공백·괄호·'아파트'·'오피스텔' 등 제거 */
export const normName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/아파트|오피스텔|apt|단지/g, "")
    .replace(/[\s·.\-_,]/g, "");

/** 화면 표시용 단지명 (비어 있으면 대신 보여 줄 이름) */
export const displayName = (name: string | null | undefined) => (name ?? "").trim() || "이름 없는 단지";

/** 만원 → 지도용 짧은 표기 "15.9억" / "9,800만" */
export const shortWon = (v?: number) => {
  if (!v || !Number.isFinite(v)) return "–";
  return v >= 10000 ? `${Math.round(v / 1000) / 10}억` : `${v.toLocaleString("ko-KR")}만`;
};
