"use client";
import { useEffect, useMemo, useState } from "react";
import type { Complex, Rent, Trade, TradeResponse } from "@/lib/types";
import { manwon } from "@/lib/format";
import { isMatch, nameScore, parseKey, pickMatch, recKey, type Match } from "@/lib/molit";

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

  // 자동 매칭: 같은 지번 → 충분히 비슷한 이름. 주상복합은 이름에 든 종류(오피스텔/아파트)를 먼저. 못 찾으면 name ""
  const auto: Match = useMemo(() => (data ? pickMatch([...data.trades, ...data.rents], c.name, data.jibun) : { name: "", byJibun: false }), [data, c.name]);

  // 선택 목록: "이름|종류" 하나가 한 건물. 자동 매칭을 맨 앞에, 나머지는 이름이 비슷한 순
  const keys = useMemo(() => {
    if (!data) return [];
    const ks = [...new Set([...data.trades, ...data.rents].filter((x) => x.name).map(recKey))];
    const autoKey = auto.name ? recKey({ name: auto.name, kind: auto.kind! }) : "";
    const rest = ks.filter((k) => k !== autoKey).sort((a, b) => nameScore(parseKey(b).name, c.name) - nameScore(parseKey(a).name, c.name) || a.localeCompare(b, "ko"));
    return autoKey ? [autoKey, ...rest] : rest;
  }, [data, c.name, auto.name, auto.kind]);

  // 사용자가 고른 값이 있으면 그것 (예전에 이름만 저장된 값도 그 이름의 첫 종류로 맞춤), 없으면 자동 매칭
  const pickedKey = useMemo(() => {
    if (!c.molit_name) return "";
    if (keys.includes(c.molit_name)) return c.molit_name;
    return keys.find((k) => parseKey(k).name === c.molit_name) ?? "";
  }, [c.molit_name, keys]);
  const cur: Match = pickedKey ? { ...parseKey(pickedKey), byJibun: false } : auto;
  const value = cur.name && cur.kind ? recKey({ name: cur.name, kind: cur.kind }) : "";
  const wanted = !pickedKey ? auto.wanted : undefined;

  const { groups, sales, jeons } = useMemo(() => {
    const mine = isMatch(cur, data?.jibun);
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
  }, [data, cur.name, cur.kind, cur.byJibun]);

  if (!c.lawd_cd) return <p className="note">이 단지는 위치 정보가 없어 실거래가를 불러올 수 없어요. 위치를 다시 찍어 주세요.</p>;

  return (
    <div className="trade">
      <div className="trade-ctl">
        <select className="in" aria-label="실거래 자료의 단지" value={value} onChange={(e) => onPickName(e.target.value)} disabled={!keys.length}>
          {!keys.length && <option value="">거래 없음</option>}
          {keys.length > 0 && !value && <option value="">이 단지 거래 못 찾음 · 직접 고르기</option>}
          {keys.map((k) => {
            const p = parseKey(k);
            return <option key={k} value={k}>{p.name} · {p.kind}</option>;
          })}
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
          {cur.name
            ? `${c.dong} 에서 최근 ${months}개월 동안 이 단지의 거래가 없어요.${months < 24 ? " 기간을 늘려 보세요." : ""}`
            : `${c.dong} 거래 중 이 단지와 같은 지번이나 비슷한 이름을 찾지 못했어요. 위 목록에서 직접 고를 수 있어요.`}
        </p>
      )}
      {state === "idle" && wanted && groups.length > 0 && (
        <p className="note err">
          이 건물의 {wanted} 거래를 찾지 못해 같은 건물의 {cur.kind} 거래를 보여 드려요. 면적·가격대가 {wanted}와 다를 수 있어요.
          {data?.skipped?.includes(wanted) ? ` ${wanted} 자료는 공공데이터포털 활용신청 후 보여요.` : ""}
        </p>
      )}
      {state === "idle" && cur.byJibun && groups.length > 0 && <p className="note">지번 {data?.jibun} · {cur.kind} 거래만 모았어요.</p>}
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
