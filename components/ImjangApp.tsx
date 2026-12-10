"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import KakaoMap, { type MapHandle, type Owner } from "./KakaoMap";
import FriendsSheet from "./FriendsSheet";
import { friendName, useFriends } from "@/lib/useFriends";
import ComplexDetail from "./ComplexDetail";
import AddSheet from "./AddSheet";
import { useComplexes } from "@/lib/useComplexes";
import { useSummaries } from "@/lib/useSummaries";
import type { PlaceHit, Region } from "@/lib/types";
import { avgScore, displayName, eok } from "@/lib/format";

type Filter = "all" | "fav" | "vis" | "todo" | "friends";
type Pick = null | "add" | "move";

async function lookupRegion(lat: number, lng: number): Promise<Region> {
  const r = await fetch(`/api/region?lat=${lat}&lng=${lng}`);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "주소를 찾지 못했어요");
  return j as Region;
}

export default function ImjangApp({ userId, email }: { userId: string; email: string }) {
  const data = useComplexes(userId);
  const { items, photos } = data;
  const fr = useFriends(userId);
  const allItems = useMemo(() => [...items, ...fr.visibleItems], [items, fr.visibleItems]);
  const summaries = useSummaries(allItems);
  const owners = useMemo(() => {
    const m: Record<string, Owner> = {};
    fr.friends.forEach((f) => (m[f.user_id] = { name: friendName(f), color: f.color }));
    return m;
  }, [fr.friends]);
  const mapRef = useRef<MapHandle>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<"price" | "photo">("price");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [sheet, setSheet] = useState(false);
  const [pick, setPick] = useState<Pick>(null);
  const [toast, setToast] = useState("");
  const [friendsOpen, setFriendsOpen] = useState(false);

  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(""), 3500);
  };

  const thumbs = useMemo(() => {
    const m: Record<string, string | undefined> = {};
    [...photos, ...fr.photos].forEach((p) => {
      if (!m[p.complex_id]) m[p.complex_id] = p.url;
    });
    return m;
  }, [photos, fr.photos]);

  const match = useCallback(
    (c: { name: string; address: string | null; dong: string | null }) => {
      const t = q.trim().toLowerCase();
      return !t || `${c.name} ${c.address ?? ""} ${c.dong ?? ""}`.toLowerCase().includes(t);
    },
    [q]
  );

  // 지도·목록의 내 단지 (친구 단지 보기 중에는 내 단지는 모두 지도에 둠)
  const shown = useMemo(() => {
    if (filter === "friends") return items;
    return items.filter((c) => {
      if (filter === "fav" && !c.fav) return false;
      if (filter === "vis" && !c.visited) return false;
      if (filter === "todo" && c.visited) return false;
      return match(c);
    });
  }, [items, filter, match]);
  const mapItems = useMemo(() => [...shown, ...fr.visibleItems], [shown, fr.visibleItems]);
  const listed = useMemo(() => (filter === "friends" ? fr.visibleItems.filter(match) : shown), [filter, fr.visibleItems, shown, match]);

  const sorted = useMemo(
    () => [...listed].sort((a, b) => (b.visit_date ?? "").localeCompare(a.visit_date ?? "") || a.name.localeCompare(b.name, "ko")),
    [listed]
  );
  const cur = items.find((c) => c.id === sel) ?? null;
  const fcur = cur ? null : fr.items.find((c) => c.id === sel) ?? null;
  const scored = items.map(avgScore).filter(Boolean);

  const select = useCallback((id: string, center = false) => {
    setSel(id);
    const c = items.find((x) => x.id === id) ?? fr.items.find((x) => x.id === id);
    if (c && center) mapRef.current?.focus(c.lat, c.lng, 4);
    if (window.innerWidth <= 760) document.getElementById("pn")?.scrollIntoView({ behavior: "smooth" });
  }, [items, fr.items]);

  // 친구를 켜면 그 친구 단지가 보이도록 지도를 맞춤
  const showFriend = useCallback(
    (id: string) => {
      fr.toggle(id, true);
      const pts = fr.items.filter((c) => c.user_id === id);
      if (pts.length) mapRef.current?.fit([...pts, ...shown]);
    },
    [fr, shown]
  );

  async function addAt(lat: number, lng: number, name?: string) {
    try {
      const rg = await lookupRegion(lat, lng);
      const c = await data.create({ lat, lng, name: name || "새 관심단지", address: rg.address, lawd_cd: rg.lawd_cd, dong: rg.dong });
      setSel(c.id);
      mapRef.current?.focus(lat, lng, 4);
      flash(`${c.name}을(를) 추가했어요`);
    } catch (e) {
      flash(`추가하지 못했어요: ${(e as Error).message}`);
    }
  }

  async function onPick(lat: number, lng: number) {
    const was = pick;
    setPick(null);
    if (was === "add") return addAt(lat, lng);
    if (was === "move" && cur) {
      try {
        const rg = await lookupRegion(lat, lng);
        data.update(cur.id, { lat, lng, address: rg.address, lawd_cd: rg.lawd_cd, dong: rg.dong, molit_name: null });
        flash("위치를 옮겼어요");
      } catch (e) {
        flash((e as Error).message);
      }
    }
  }

  function locate(then?: (lat: number, lng: number) => void) {
    if (!navigator.geolocation) return flash("이 기기에서는 위치를 쓸 수 없어요");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        mapRef.current?.showMe(p.coords.latitude, p.coords.longitude);
        then?.(p.coords.latitude, p.coords.longitude);
      },
      () => flash("위치 권한을 허용해 주세요"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="app">
      <section className="map" aria-label="임장 지도">
        <KakaoMap ref={mapRef} items={mapItems} owners={owners} selectedId={sel} mode={mode} thumbs={thumbs} summaries={summaries} picking={!!pick} onSelect={(id) => select(id)} onPick={onPick} />
        <div className="tb gls">
          <div className="seg" role="group" aria-label="지도 표시">
            <button aria-pressed={mode === "price"} onClick={() => setMode("price")}>시세박스</button>
            <button aria-pressed={mode === "photo"} onClick={() => setMode("photo")}>사진</button>
          </div>
          <button className={`btn ${pick ? "on" : "pri"}`} onClick={() => (pick ? setPick(null) : setSheet(true))}>{pick ? "취소" : "+ 단지 추가"}</button>
          <button className="btn" onClick={() => mapRef.current?.fit(mapItems)}>{fr.visibleItems.length ? "전체 맞춤" : "내 단지 맞춤"}</button>
        </div>
        <button className="me-btn gls" onClick={() => locate()} aria-label="내 위치">◎</button>
        {pick && <div className="hint">{pick === "move" ? "새 위치를 지도에서 눌러 주세요" : "단지 위치를 지도에서 눌러 주세요"}</div>}
        {toast && <div className="toast" role="status">{toast}</div>}
      </section>

      <aside className="pn gls" id="pn">
        {fcur ? (
          <ComplexDetail
            key={fcur.id}
            c={fcur}
            owner={owners[fcur.user_id] ?? { name: "친구", color: "#808892" }}
            info={summaries[fcur.id]}
            photos={fr.photos.filter((p) => p.complex_id === fcur.id)}
            save="idle"
            onBack={() => setSel(null)}
            onChange={() => {}}
            onMove={() => {}}
            onDelete={async () => {}}
            onAddPhotos={async () => {}}
            onRemovePhoto={async () => {}}
          />
        ) : cur ? (
          <ComplexDetail
            key={cur.id}
            c={cur}
            info={summaries[cur.id]}
            photos={photos.filter((p) => p.complex_id === cur.id)}
            save={data.save}
            onBack={() => setSel(null)}
            onChange={(patch) => data.update(cur.id, patch)}
            onMove={() => setPick("move")}
            onDelete={async () => {
              try {
                await data.remove(cur.id);
                setSel(null);
                flash("삭제했어요");
              } catch (e) {
                flash(`삭제하지 못했어요: ${(e as Error).message}`);
              }
            }}
            onAddPhotos={(f) => data.addPhotos(cur.id, f)}
            onRemovePhoto={data.removePhoto}
          />
        ) : (
          <div>
            <div className="ph1">
              <div className="brand">
                <i aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 22s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" fill="#fff"/><path d="M8.6 10.4 12 7.6l3.4 2.8v3.6H8.6z" fill="#6361fc"/><path d="M11.1 11.8h1.8V14h-1.8z" fill="#fff"/></svg></i>
                <b>류리의 임장노트</b>
                <form action="/auth/signout" method="post" className="out">
                  <button className="lnk" title={email}>로그아웃</button>
                </form>
              </div>
              <h1>내 관심단지</h1>
              <p className="sub">{email}</p>
              <div className="kp">
                <div><b>{items.filter((c) => c.fav).length}</b><span>관심단지</span></div>
                <div><b>{items.filter((c) => c.visited).length}</b><span>임장 완료</span></div>
                <div><b>{scored.length ? (scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1) : "–"}</b><span>평균 점수</span></div>
              </div>
            </div>
            <div className="frs" aria-label="친구 지도">
              <div className="frs-hd">
                <b>친구 지도</b>
                <button className="lnk" onClick={() => setFriendsOpen(true)}>{fr.friends.length ? "관리" : "+ 친구 연결"}</button>
              </div>
              {fr.friends.length ? (
                <div className="frs-chips" role="group" aria-label="지도에 표시할 친구">
                  {fr.friends.map((f) => (
                    <button key={f.user_id} aria-pressed={f.visible} style={{ "--fc": f.color } as React.CSSProperties} onClick={() => (f.visible ? fr.toggle(f.user_id, false) : showFriend(f.user_id))}>
                      <i aria-hidden="true" />{friendName(f)}<small>{f.count}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="note">공유 코드로 친구와 연결하면 서로의 임장지도를 같이 볼 수 있어요.</p>
              )}
            </div>
            <div className="sr">
              <input className="in" id="q" type="search" placeholder="단지명 또는 동 검색" aria-label="단지 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="ch" role="group" aria-label="목록 필터">
              {([["all", "전체"], ["fav", "★ 관심"], ["vis", "✓ 임장 완료"], ["todo", "가볼 곳"], ...(fr.friends.length ? [["friends", "친구 단지"]] : [])] as [Filter, string][]).map(([f, l]) => (
                <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{l}</button>
              ))}
            </div>
            {data.loadError && <p className="ex">불러오지 못했어요: {data.loadError} <button className="lnk" onClick={data.reload}>다시 시도</button></p>}
            <ul className="li">
              {data.loading && <li className="empty">기록을 불러오는 중…</li>}
              {!data.loading && !sorted.length && (
                <li className="empty">{filter === "friends" ? (fr.friends.some((f) => f.visible) ? "표시 중인 친구의 단지가 없어요." : "위 친구 이름을 눌러 지도에 켜 보세요.") : items.length ? "조건에 맞는 단지가 없어요." : "‘+ 단지 추가’로 첫 관심단지를 검색해 넣어 보세요."}</li>
              )}
              {sorted.map((c) => {
                const u = c.units?.[0];
                const av = avgScore(c);
                const ow = c.user_id !== userId ? owners[c.user_id] : undefined;
                return (
                  <li key={c.id} className="it" tabIndex={0} onClick={() => select(c.id, true)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), select(c.id, true))}>
                    {thumbs[c.id] ? <img src={thumbs[c.id]} alt="" /> : <span className="np">사진</span>}
                    <div>
                      <h3>{displayName(c.name)}</h3>
                      <p>{c.dong || ""}{c.visited && c.visit_date ? ` · ${c.visit_date.slice(5).replace("-", "/")} 방문` : ""}{u && parseFloat(u.sale) > 0 ? <> · {u.area}㎡ <span className="s">{eok(u.sale)}</span></> : null}</p>
                      <div className="bd">
                        {ow && <span className="b who-b" style={{ "--fc": ow.color } as React.CSSProperties}>{ow.name}</span>}
                        {c.visited ? <span className="b ok">임장 완료</span> : <span className="b todo">가볼 곳</span>}
                        {c.fav && <span className="b fav">관심</span>}
                      </div>
                    </div>
                    <div className="sc">{av ? av.toFixed(1) : "–"}<small>점수</small></div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </aside>

      {friendsOpen && <FriendsSheet f={fr} onClose={() => setFriendsOpen(false)} onShow={showFriend} flash={flash} />}

      {sheet && (
        <AddSheet
          onClose={() => setSheet(false)}
          onChoose={(h: PlaceHit) => {
            setSheet(false);
            addAt(h.lat, h.lng, h.name);
          }}
          onPickOnMap={() => {
            setSheet(false);
            setPick("add");
          }}
          onHere={() => {
            setSheet(false);
            locate((lat, lng) => addAt(lat, lng));
          }}
        />
      )}
    </div>
  );
}
