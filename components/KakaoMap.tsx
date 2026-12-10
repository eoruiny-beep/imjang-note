"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Complex } from "@/lib/types";
import { displayName, eok, jeonseRate, shortWon } from "@/lib/format";
import type { Summary } from "@/lib/molit";

declare global {
  interface Window {
    kakao: any;
  }
}

export type MapHandle = {
  focus: (lat: number, lng: number, level?: number) => void;
  fit: (pts: { lat: number; lng: number }[]) => void;
  showMe: (lat: number, lng: number) => void;
};

type Props = {
  items: Complex[];
  selectedId: string | null;
  mode: "price" | "photo";
  thumbs: Record<string, string | undefined>;
  summaries: Record<string, Summary>;
  picking: boolean;
  /** 친구 단지: 주인 user_id → 이름·핀 색 */
  owners?: Record<string, Owner>;
  onSelect: (id: string) => void;
  onPick: (lat: number, lng: number) => void;
};

export type Owner = { name: string; color: string };

const SEOUL = { lat: 37.5465, lng: 127.02 };
let sdkPromise: Promise<any> | null = null;

function loadSdk(key: string) {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    if (window.kakao?.maps) return window.kakao.maps.load(() => resolve(window.kakao));
    const s = document.createElement("script");
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false`;
    s.async = true;
    s.onload = () => window.kakao.maps.load(() => resolve(window.kakao));
    s.onerror = () => {
      sdkPromise = null;
      reject(new Error("카카오맵을 불러오지 못했어요"));
    };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

/** DOM으로 마커 내용을 만듦 (사용자 입력은 textContent로만 넣음) */
function el(tag: string, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** 정확한 위치를 찍는 핀. 끝(아래 꼭짓점)이 단지 좌표에 닿음 */
function pinNode() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 30 38");
  svg.setAttribute("class", "pin");
  svg.setAttribute("aria-hidden", "true");
  const body = document.createElementNS(ns, "path");
  body.setAttribute("d", "M15 37C15 37 2 23.6 2 14a13 13 0 0 1 26 0c0 9.6-13 23-13 23z");
  body.setAttribute("stroke", "#fff");
  body.setAttribute("stroke-width", "2");
  const dot = document.createElementNS(ns, "circle");
  dot.setAttribute("cx", "15");
  dot.setAttribute("cy", "14");
  dot.setAttribute("r", "5");
  dot.setAttribute("fill", "#fff");
  svg.append(body, dot);
  return svg;
}

function markerNode(c: Complex, full: boolean, mode: Props["mode"], thumb: string | undefined, selected: boolean, sum?: Summary, owner?: Owner) {
  const root = buildCard(c, full, mode, thumb, selected, sum, owner);
  root.append(pinNode());
  if (owner) {
    root.classList.add("fr");
    root.style.setProperty("--fc", owner.color);
    root.setAttribute("aria-label", `${owner.name}의 ${displayName(c.name)}`);
  }
  return root;
}

function buildCard(c: Complex, full: boolean, mode: Props["mode"], thumb: string | undefined, selected: boolean, sum?: Summary, owner?: Owner) {
  const who = () => el("span", "who", owner!.name);
  const root = el("div", `mk${selected ? " sel" : ""}${c.visited ? " done" : ""}`);
  root.setAttribute("role", "button");
  root.setAttribute("aria-label", displayName(c.name));
  if (mode === "photo") {
    const card = el("div", "ph");
    if (thumb) {
      const img = el("img") as HTMLImageElement;
      img.src = thumb;
      img.alt = "";
      card.append(img);
    } else card.append(el("b", "", "사진 없음"));
    const cap = el("span", "", (c.visited ? "✓ " : "") + displayName(c.name));
    if (owner) cap.prepend(who());
    card.append(cap);
    root.append(card);
    return root;
  }
  const asks = (c.units || []).filter((x) => parseFloat(x.sale) > 0 || parseFloat(x.jeon) > 0).slice(0, 3);
  const deals = sum?.rows ?? [];
  if (!full && !selected) {
    const pill = el("div", "pill");
    pill.append(c.visited ? el("span", "ck", "✓") : el("i"));
    if (owner) pill.append(who());
    pill.append(el("span", "", displayName(c.name)));
    const ask = asks.find((x) => parseFloat(x.sale) > 0);
    const deal = deals.find((d) => d.sale);
    if (ask) pill.append(el("span", "s", eok(ask.sale)));
    else if (deal) pill.append(el("span", "s", shortWon(deal.sale)));
    root.append(pill);
    return root;
  }
  const box = el("div", "box");
  const year = sum?.year || c.year;
  const hh = sum?.households || (c.households ? Number(c.households) : 0);
  const meta = [year ? `${year}년` : "", hh ? `${hh.toLocaleString("ko-KR")}세대` : ""].filter(Boolean).join(" · ");
  if (meta || c.fav || owner) {
    const hd = el("div", "hd");
    const left = el("span", "", meta);
    if (owner) left.prepend(who());
    hd.append(left, el("span", "", c.fav ? "★" : ""));
    box.append(hd);
  }
  const nm = el("div", "nm", displayName(c.name));
  if (c.visited) nm.append(el("span", "ck", "✓"));
  box.append(nm);
  if (deals.length) {
    box.append(el("div", "bsec", "최근 실거래"));
    deals.forEach((d) => {
      const rw = el("div", "rw");
      rw.append(
        el("span", "", `${d.area}㎡`),
        el("span", "s", d.sale ? shortWon(d.sale) : "–"),
        el("span", "j", d.jeon ? shortWon(d.jeon) : "–"),
        el("span", "r", (d.saleDate || d.jeonDate || "").slice(2, 7).replace("-", "."))
      );
      box.append(rw);
    });
  }
  if (asks.length) {
    box.append(el("div", "bsec", owner ? `${owner.name}이(가) 적은 호가` : "내가 적은 호가"));
    asks.forEach((x) => {
      const rw = el("div", "rw");
      rw.append(el("span", "", `${x.area || "–"}㎡`), el("span", "s", eok(x.sale)), el("span", "j", eok(x.jeon)), el("span", "r", jeonseRate(x)));
      box.append(rw);
    });
  }
  if (!deals.length && !asks.length) box.append(el("div", "rw r", !sum ? "실거래가 불러오는 중…" : sum.error ? sum.error : "최근 6개월 거래 없음"));
  root.append(box);
  return root;
}

const KakaoMap = forwardRef<MapHandle, Props>(function KakaoMap(p, ref) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const overlays = useRef<any[]>([]);
  const me = useRef<any>(null);
  const [level, setLevel] = useState(8);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  const pickRef = useRef(p);
  pickRef.current = p;

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!key) {
      setErr("NEXT_PUBLIC_KAKAO_JS_KEY가 설정되지 않았어요");
      return;
    }
    let alive = true;
    loadSdk(key)
      .then((kakao) => {
        if (!alive || !box.current) return;
        const m = new kakao.maps.Map(box.current, { center: new kakao.maps.LatLng(SEOUL.lat, SEOUL.lng), level: 8 });
        m.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
        kakao.maps.event.addListener(m, "zoom_changed", () => setLevel(m.getLevel()));
        kakao.maps.event.addListener(m, "click", (e: any) => {
          if (pickRef.current.picking) pickRef.current.onPick(e.latLng.getLat(), e.latLng.getLng());
        });
        map.current = m;
        setLevel(m.getLevel());
        setReady(true);
      })
      .catch((e: Error) => setErr(`${e.message}. 카카오 개발자 콘솔에서 이 도메인이 등록됐는지 확인해 주세요.`));
    return () => {
      alive = false;
    };
  }, []);

  // 마커 다시 그리기
  useEffect(() => {
    const kakao = window.kakao;
    const m = map.current;
    if (!m || !kakao) return;
    overlays.current.forEach((o) => o.setMap(null));
    const full = level <= 5;
    overlays.current = p.items.map((c) => {
      const owner = p.owners?.[c.user_id];
      const node = markerNode(c, full, p.mode, p.thumbs[c.id], c.id === p.selectedId, p.summaries[c.id], owner);
      node.addEventListener("click", (e) => {
        e.stopPropagation();
        pickRef.current.onSelect(c.id);
      });
      const o = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(c.lat, c.lng),
        content: node,
        yAnchor: 1,
        zIndex: c.id === p.selectedId ? 10 : owner ? 0 : 1,
        clickable: true,
      });
      o.setMap(m);
      return o;
    });
  }, [p.items, p.selectedId, p.mode, p.thumbs, p.summaries, p.owners, level, ready]);

  useEffect(() => {
    if (map.current) map.current.setCursor?.(p.picking ? "crosshair" : "");
  }, [p.picking]);

  useImperativeHandle(ref, () => {
    const h: MapHandle = {
    focus(lat, lng, lv) {
      const kakao = window.kakao;
      if (!map.current || !kakao) return;
      if (lv && map.current.getLevel() > lv) map.current.setLevel(lv);
      map.current.setCenter(new kakao.maps.LatLng(lat, lng));
      // 데스크톱에서는 왼쪽 패널(약 420px)에 가리지 않도록 점을 오른쪽으로 비켜 둠
      if (window.innerWidth > 760) map.current.panBy(-210, 0);
    },
    fit(pts) {
      const kakao = window.kakao;
      if (!map.current || !kakao || !pts.length) return;
      if (pts.length === 1) return h.focus(pts[0].lat, pts[0].lng, 4);
      const b = new kakao.maps.LatLngBounds();
      pts.forEach((x) => b.extend(new kakao.maps.LatLng(x.lat, x.lng)));
      map.current.setBounds(b, 100, 80, 80, window.innerWidth > 760 ? 460 : 40);
    },
    showMe(lat, lng) {
      const kakao = window.kakao;
      if (!map.current || !kakao) return;
      if (!me.current) me.current = new kakao.maps.CustomOverlay({ content: el("div", "me"), zIndex: 20 });
      me.current.setPosition(new kakao.maps.LatLng(lat, lng));
      me.current.setMap(map.current);
      h.focus(lat, lng, 4);
    },
    };
    return h;
  });

  return (
    <div className="kmap">
      <div ref={box} className="kmap-canvas" />
      {err && <p className="map-err">{err}</p>}
    </div>
  );
});

export default KakaoMap;
