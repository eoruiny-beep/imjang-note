"use client";
import { useEffect, useRef, useState } from "react";
import type { PlaceHit } from "@/lib/types";

type Props = {
  onClose: () => void;
  onChoose: (hit: PlaceHit) => void;
  onPickOnMap: () => void;
  onHere: () => void;
};

/** 단지 추가: 카카오 검색 / 지도에서 찍기 / 현재 위치 */
export default function AddSheet({ onClose, onChoose, onPickOnMap, onHere }: Props) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setState("loading");
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `오류 ${r.status}`);
        setHits(j.hits);
        setState("idle");
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setErr((e as Error).message);
        setState("error");
      }
    }, 300);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  return (
    <div className="sheet-dim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet gls" role="dialog" aria-modal="true" aria-label="관심단지 추가">
        <div className="sheet-hd">
          <h2>관심단지 추가</h2>
          <button className="x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <input ref={input} className="in" id="addQ" type="search" placeholder="단지명이나 주소 (예: 헬리오시티)" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="sheet-alt">
          <button className="btn" onClick={onPickOnMap}>지도에서 직접 찍기</button>
          <button className="btn" onClick={onHere}>지금 내 위치로</button>
        </div>
        {state === "loading" && <p className="note">찾는 중…</p>}
        {state === "error" && <p className="note err">{err}</p>}
        <ul className="hits">
          {hits.map((h) => (
            <li key={h.id}>
              <button onClick={() => onChoose(h)}>
                <b>{h.name}</b>
                <span>{h.road || h.address}</span>
                <small>{h.category.split(" > ").slice(-2).join(" · ")}</small>
              </button>
            </li>
          ))}
          {state === "idle" && q.trim().length >= 2 && !hits.length && <li className="note">검색 결과가 없어요.</li>}
        </ul>
      </div>
    </div>
  );
}
