"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Complex } from "@/lib/types";
import { displayName, eok, jeonseRate } from "@/lib/format";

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
  picking: boolean;
  onSelect: (id: string) => void;
  onPick: (lat: number, lng: number) => void;
};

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

function markerNode(c: Complex, full: boolean, mode: Props["mode"], thumb: string | undefined, selected: boolean) {
  const root = el("div", `mk${selected ? " sel" : ""}`);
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
    card.append(el("span", "", (c.visited ? "✓ " : "") + displayName(c.name)));
    root.append(card);
    return root;
  }
  const u = c.units?.[0];
  if (!full && !selected) {
    const pill = el("div", "pill");
    pill.append(c.visited ? el("span", "ck", "✓") : el("i"), el("span", "", displayName(c.name)));
    if (u && parseFloat(u.sale) > 0) pill.append(el("span", "s", eok(u.sale)));
    root.append(pill);
    return root;
  }
  const box = el("div", "box");
  const hd = el("div", "hd");
  hd.append(el("span", "", `${c.year || "–"}년 · ${c.households ? Number(c.households).toLocaleString("ko-KR") + "세대" : "–"}`), el("span", "", c.fav ? "★" : ""));
  const nm = el("div", "nm", displayName(c.name));
  if (c.visited) nm.append(el("span", "ck", "✓"));
  box.append(hd, nm);
  const rows = (c.units || []).slice(0, 3);
  if (!rows.length) box.append(el("div", "rw r", "호가 미입력"));
  rows.forEach((x) => {
    const rw = el("div", "rw");
    rw.append(el("span", "", `${x.area || "–"}㎡`), el("span", "s", eok(x.sale)), el("span", "j", eok(x.jeon)), el("span", "r", jeonseRate(x)));
    box.append(rw);
  });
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
      const node = markerNode(c, full, p.mode, p.thumbs[c.id], c.id === p.selectedId);
      node.addEventListener("click", (e) => {
        e.stopPropagation();
        pickRef.current.onSelect(c.id);
      });
      const o = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(c.lat, c.lng),
        content: node,
        yAnchor: 1,
        zIndex: c.id === p.selectedId ? 10 : 1,
        clickable: true,
      });
      o.setMap(m);
      return o;
    });
  }, [p.items, p.selectedId, p.mode, p.thumbs, level, ready]);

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
