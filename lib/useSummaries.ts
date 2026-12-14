"use client";
import { useEffect, useRef, useState } from "react";
import type { Complex } from "./types";
import type { Summary } from "./molit";

const TTL = 1000 * 60 * 60 * 12; // 12시간
// 캐시 키 앞머리 sum3: 연립·다세대 추가와 엉뚱한 단지 매칭 수정 이전(sum2:)에 저장된 요약은 버림
const keyOf = (c: Complex) => `${c.lawd_cd}|${c.dong ?? ""}|${c.molit_name || c.name}|${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;

function readCache(k: string): Summary | null {
  try {
    const raw = localStorage.getItem("sum3:" + k);
    if (!raw) return null;
    const { t, s } = JSON.parse(raw) as { t: number; s: Summary };
    return Date.now() - t < TTL ? s : null;
  } catch {
    return null;
  }
}
function writeCache(k: string, s: Summary) {
  try {
    localStorage.setItem("sum3:" + k, JSON.stringify({ t: Date.now(), s }));
  } catch {}
}

/** 지도 시세박스에 띄울 단지별 최근 실거래 요약. 두 개씩 차례로 불러오고 12시간 캐시 */
export function useSummaries(items: Complex[]) {
  const [map, setMap] = useState<Record<string, Summary>>({});
  const inflight = useRef(new Set<string>());

  useEffect(() => {
    const todo: { id: string; k: string; c: Complex }[] = [];
    const hit: Record<string, Summary> = {};
    for (const c of items) {
      if (!c.lawd_cd || !(c.molit_name || c.name)) continue;
      const k = keyOf(c);
      const cached = readCache(k);
      if (cached) hit[c.id] = cached;
      else if (!inflight.current.has(k)) todo.push({ id: c.id, k, c });
    }
    if (Object.keys(hit).length) setMap((m) => ({ ...m, ...hit }));
    if (!todo.length) return;
    let alive = true;
    const run = async () => {
      while (alive && todo.length) {
        const job = todo.shift()!;
        inflight.current.add(job.k);
        try {
          const q = new URLSearchParams({ lawd: job.c.lawd_cd!, dong: job.c.dong ?? "", name: job.c.molit_name || job.c.name, lat: String(job.c.lat), lng: String(job.c.lng), picked: job.c.molit_name ? "1" : "0" });
          const r = await fetch(`/api/summary?${q}`);
          if (r.ok) {
            const s = (await r.json()) as Summary;
            writeCache(job.k, s);
            if (alive) setMap((m) => ({ ...m, [job.id]: s }));
          } else if (alive) {
            // 오류는 캐시하지 않음 → 다음에 다시 시도
            setMap((m) => ({ ...m, [job.id]: { name: "", rows: [], error: "실거래가를 불러오지 못했어요" } }));
          }
        } catch {
          // 네트워크 오류는 다음에 다시 시도
        } finally {
          inflight.current.delete(job.k);
        }
      }
    };
    run();
    run();
    return () => {
      alive = false;
    };
  }, [items]);

  return map;
}
