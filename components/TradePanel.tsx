"use client";
import { useEffect, useMemo, useState } from "react";
import type { Complex, Rent, Trade, TradeResponse } from "@/lib/types";
import { manwon } from "@/lib/format";
import { isMatch, pickMatch, rankNames } from "@/lib/molit";

type Props = { c: Complex; onPickName: (name: string) => void };

const pyeong = (m2: number) => Math.round(m2 / 3.3058);

/** 국토부 실거래가: 같은 법정동 거래 중 이 단지 것만 평형별로 요약 */
export default function TradePanel({ c, onPickName }: Props) {
  const [months, setMonths] = useState(6);
  const [data, setData] = useState<TradeResponse | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!c.lawd_cd) return;
    const ctl = new AbortController();
    setState("loading");
    const q = new URLSearchParams({ lawd: c.lawd_cd, dong: c.dong ?? "", months: String(months), lat: String(c.lat), lng: String(c.lng) });
    fetch(`/api/trades?${q}`, { signal: ctl.signal })
      .then(async (r) => {
        const j = (await r.json()) as TradeResponse;
        if (!r.ok || j.error) throw new Error(j.error || `오류 ${r.status}`);
        setData(j);
        setState("idle");
      })
      .catch((e: Error) => {
        if (e.name === "AbortError") return;
        setErr(e.message);
        setState("error");
      });
    return () => ctl.abort();
  }, [c.lawd_cd, c.dong, c.lat, c.lng, months]);

  // 자동 매칭: 같은 지번 → 충분히 비슷한 이름. 둘 다 없으면 ""
  const auto = useMemo(() => (data ? pickMatch([...data.trades, ...data.rents], c.name, data.jibun) : { name: "", byJibun: false }), [data, c.name]);
  // 자동 매칭을 맨 앞에, 나머지는 이름이 비슷한 순
  const ranked = useMemo(() => {
    if (!data) return [];
    const rest = rankNames(data.names, c.name).filter((n) => n !== auto.name);
    return auto.name ? [auto.name, ...rest] : rest;
  }, [data, c.name, auto.name]);
  // 사용자가 고른 이름이 있으면 그것, 없으면 자동 매칭 (엉뚱한 단지를 보여 주지 않음)
  const picked = !!c.molit_name && ranked.includes(c.molit_name);
  const name = picked ? c.molit_name! : auto.name;
  const byJibun = !picked && auto.byJibun;

  // 이름별 자료 종류 (아파트/오피스텔/연립/다세대) — 선택 목록에 같이 표시
  const kinds = useMemo(() => {
    const m = new Map<string, string>();
    [...(data?.trades ?? []), ...(data?.rents ?? [])].forEach((x) => m.has(x.name) || m.set(x.name, x.kind));
    return m;
  }, [data]);

  const { groups, sales, jeons } = useMemo(() => {
    const mine = isMatch({ name, byJibun }, data?.jibun);
    const t: Trade[] = (data?.trades ?? []).filter((x) => mine(x) && !x.canceled);
    const r: Rent[] = (data?.rents ?? []).filter(mine);
    const j = r.filter((x) => x.monthly === 0);
    const areas = [...new Set([...t, ...j].map((x) => Math.round(x.area)))].sort((a, b) => a - b);
    const groups = areas.map((a) => {
      const ts = t.filter((x) => Math.round(x.area) === a);
      const js = j.filter((x) => Math.round(x.area) === a);
      return { area: a, lastSale: ts[0], lastJeon: js[0], nSale: ts.length, nJeon: js.length, max: ts.length ? Math.max(...ts.map((x) => x.price)) : 0 };
    });
    return { groups, sales: t.slice(0, 8), jeons: j.slice(0, 8) };
  }, [data, name, byJibun]);

  if (!c.lawd_cd) return <p className="note">이 단지는 위치 정보가 없어 실거래가를 불러올 수 없어요. 위치를 다시 찍어 주세요.</p>;

  return (
    <div className="trade">
      <div className="trade-ctl">
        <select className="in" aria-label="실거래 자료의 단지명" value={name} onChange={(e) => onPickName(e.target.value)} disabled={!ranked.length}>
          {!ranked.length && <option value="">거래 없음</option>}
          {ranked.length > 0 && !name && <option value="">이 단지 거래 못 찾음 · 직접 고르기</option>}
          {ranked.map((n) => <option key={n} value={n}>{n}{kinds.get(n) ? ` · ${kinds.get(n)}` : ""}</option>)}
        </select>
        <div className="seg sm" role="group" aria-label="조회 기간">
          {[3, 6, 12, 24].map((m) => (
            <button key={m} aria-pressed={months === m} onClick={() => setMonths(m)}>
              {m}개월
            </button>
          ))}
        </div>
      </div>
      {state === "loading" && <p className="note">국토부 실거래가를 불러오는 중…</p>}
      {state === "error" && <p className="note err">{err}</p>}
      {state === "idle" && data && !!data.skipped?.length && (
        <p className="note">{data.skipped.join(", ")} 실거래 자료는 공공데이터포털 활용신청이 안 돼 있어 빠졌어요.</p>
      )}
      {state === "idle" && data && !groups.length && (
        <p className="note">
          {name
            ? `${c.dong} 에서 최근 ${months}개월 동안 이 단지의 거래가 없어요.${months < 24 ? " 기간을 늘려 보세요." : ""}`
            : `${c.dong} 거래 중 이 단지와 같은 지번이나 비슷한 이름을 찾지 못했어요. 위 목록에서 직접 고를 수 있어요.`}
        </p>
      )}
      {state === "idle" && byJibun && groups.length > 0 && <p className="note">지번 {data?.jibun} 거래만 모았어요.</p>}
      {state === "idle" && groups.length > 0 && (
        <>
          <div className="scroll">
            <table className="tt">
              <thead>
                <tr><th>전용</th><th className="s">최근 매매</th><th className="j">최근 전세</th><th>최고 매매</th></tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.area}>
                    <td>{g.area}㎡<small>{pyeong(g.area)}평</small></td>
                    <td className="num">{g.lastSale ? manwon(g.lastSale.price) : "–"}{g.lastSale && <small>{g.lastSale.date.slice(2).replace(/-/g, ".")} · {g.nSale}건</small>}</td>
                    <td className="num">{g.lastJeon ? manwon(g.lastJeon.deposit) : "–"}{g.lastJeon && <small>{g.lastJeon.date.slice(2).replace(/-/g, ".")} · {g.nJeon}건</small>}</td>
                    <td className="num">{g.max ? manwon(g.max) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="deals">
            <summary>최근 거래 내역 보기</summary>
            <h4>매매</h4>
            <ul>{sales.map((t, i) => <li key={i}><span>{t.date.slice(2).replace(/-/g, ".")}</span><span>{t.area}㎡ · {t.floor}층</span><b className="s">{manwon(t.price)}</b></li>)}</ul>
            <h4>전세</h4>
            <ul>{jeons.map((t, i) => <li key={i}><span>{t.date.slice(2).replace(/-/g, ".")}</span><span>{t.area}㎡ · {t.floor}층{t.contractType ? ` · ${t.contractType}` : ""}</span><b className="j">{manwon(t.deposit)}</b></li>)}</ul>
          </details>
          <p className="src">출처: 국토교통부 실거래가 공개시스템(공공데이터포털). 계약일 기준이며 신고 기한이 30일이라 최근 달은 덜 집계될 수 있어요. 해제된 거래는 뺐어요.</p>
        </>
      )}
    </div>
  );
}
