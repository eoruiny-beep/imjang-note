"use client";
import { useEffect, useRef, useState } from "react";
import type { Complex } from "./types";
import type { Summary } from "./molit";

const TTL = 1000 * 60 * 60 * 12; // 12시간
/**
 * 요약 형식이나 매칭 방식이 바뀌면 올림. localStorage 키(sumN:)와 /api/summary 요청 주소(v=N)에 같이 들어가
 * 브라우저에 남은 예전 요약(최대 12시간)과 HTTP 캐시(최대 1시간)를 한 번에 버리게 함.
 * 5: 빌라(연립·다세대) 지원, 엉뚱한 단지 매칭 방지, 준공연도 24개월까지
 * 6: 주상복합의 아파트·오피스텔 구분
 * 7: 오피스텔 자료 반영 (6에서 저장된 "오피스텔 거래 없음" 요약을 버림)
 */
const VER = 7;
const PREFIX = `sum${VER}:`;
const keyOf = (c: Complex) => `${c.lawd_cd}|${c.dong ?? ""}|${c.molit_name || c.name}|${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;

function readCache(k: string): Summary | null {
  try {
    const raw = localStorage.getItem(PREFIX + k);
    if (!raw) return null;
    const { t, s } = JSON.parse(raw) as { t: number; s: Summary };
    return Date.now() - t < TTL ? s : null;
  } catch {
    return null;
  }
}
function writeCache(k: string, s: Summary) {
  try {
    localStorage.setItem(PREFIX + k, JSON.stringify({ t: Date.now(), s }));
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
          const q = new URLSearchParams({ lawd: job.c.lawd_cd!, dong: job.c.dong ?? "", name: job.c.molit_name || job.c.name, lat: String(job.c.lat), lng: String(job.c.lng), picked: job.c.molit_name ? "1" : "0", want: job.c.name, v: String(VER) });
          const r = await fetch(`/api/summary?${q}`);
          if (r.ok) {
            const s = (await r.json()) as Summary;
            // 찾던 종류(예: 오피스텔) 거래가 없어 비워 둔 요약은 저장하지 않음 → 활용신청이 반영되면 바로 다시 불러옴
            if (!s.wanted) writeCache(job.k, s);
            // alive와 상관없이 반영: 불러오는 도중 목록(items)이 바뀌면 다음 실행은 이 단지를 inflight로 보고 건너뛰므로,
            // 여기서 버리면 캐시에만 남고 화면은 계속 "불러오는 중"이 됨
            setMap((m) => ({ ...m, [job.id]: s }));
          } else {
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
