"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "./supabase/client";
import type { Complex, Photo } from "./types";

export type Profile = { user_id: string; nickname: string; share_code: string };
export type Friend = { user_id: string; nickname: string; color: string; visible: boolean; count: number };

/** 친구마다 구분되는 핀 색 (내 핀 보라·선택 빨강과 겹치지 않게) */
export const FRIEND_COLORS = ["#f08c00", "#0ca678", "#e64980", "#1c7ed6", "#7950f2", "#5c940d", "#c2255c", "#0b7285"];

export function friendName(f: { nickname: string }) {
  return f.nickname.trim() || "친구";
}

function readHidden(userId: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(`fr-hidden:${userId}`) || "[]"));
  } catch {
    return new Set();
  }
}

/** 친구 연결·친구 단지(읽기 전용) 데이터. 지도 표시 on/off는 이 기기에 기억 */
export function useFriends(userId: string) {
  const sb = supabaseBrowser();
  const [me, setMe] = useState<Profile | null>(null);
  const [people, setPeople] = useState<{ user_id: string; nickname: string }[]>([]);
  const [items, setItems] = useState<Complex[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => setHidden(readHidden(userId)), [userId]);

  const reload = useCallback(async () => {
    setLoading(true);
    const p = await sb.rpc("my_profile");
    if (p.error) {
      setError(/my_profile|schema cache|does not exist/i.test(p.error.message) ? "setup" : p.error.message);
      setLoading(false);
      return;
    }
    setMe(p.data as Profile);
    const fs = await sb.from("friendships").select("friend_id").order("created_at", { ascending: true });
    const ids = ((fs.data ?? []) as { friend_id: string }[]).map((r) => r.friend_id);
    if (!ids.length) {
      setPeople([]);
      setItems([]);
      setPhotos([]);
      setError("");
      setLoading(false);
      return;
    }
    const [pr, cx, ph] = await Promise.all([
      sb.from("profiles").select("user_id, nickname").in("user_id", ids),
      sb.from("complexes").select("*").in("user_id", ids),
      sb.from("photos").select("id, complex_id, path").in("user_id", ids).order("created_at", { ascending: true }),
    ]);
    const names = new Map(((pr.data ?? []) as { user_id: string; nickname: string }[]).map((r) => [r.user_id, r.nickname]));
    setPeople(ids.map((id) => ({ user_id: id, nickname: names.get(id) ?? "" })));
    setItems((cx.data ?? []) as Complex[]);
    const rows = (ph.data ?? []) as Photo[];
    if (rows.length) {
      const { data } = await sb.storage.from("photos").createSignedUrls(rows.map((r) => r.path), 60 * 60 * 6);
      const m = new Map<string, string>();
      (data ?? []).forEach((d: { path: string | null; signedUrl: string }) => d.path && m.set(d.path, d.signedUrl));
      setPhotos(rows.map((r) => ({ ...r, url: m.get(r.path) })));
    } else setPhotos([]);
    setError(cx.error?.message ?? "");
    setLoading(false);
  }, [sb]);

  useEffect(() => {
    reload();
  }, [reload]);

  const friends: Friend[] = useMemo(
    () =>
      people.map((p, i) => ({
        ...p,
        color: FRIEND_COLORS[i % FRIEND_COLORS.length],
        visible: !hidden.has(p.user_id),
        count: items.filter((c) => c.user_id === p.user_id).length,
      })),
    [people, hidden, items]
  );

  const visibleItems = useMemo(() => items.filter((c) => !hidden.has(c.user_id)), [items, hidden]);

  const toggle = useCallback(
    (id: string, on?: boolean) => {
      setHidden((h) => {
        const n = new Set(h);
        const show = on ?? n.has(id);
        if (show) n.delete(id);
        else n.add(id);
        try {
          localStorage.setItem(`fr-hidden:${userId}`, JSON.stringify([...n]));
        } catch {}
        return n;
      });
    },
    [userId]
  );

  const add = useCallback(
    async (code: string) => {
      const { data, error } = await sb.rpc("add_friend", { code });
      if (error) throw new Error(error.message);
      await reload();
      return data as Profile;
    },
    [sb, reload]
  );

  const remove = useCallback(
    async (fid: string) => {
      const { error } = await sb.rpc("remove_friend", { fid });
      if (error) throw new Error(error.message);
      await reload();
    },
    [sb, reload]
  );

  const rename = useCallback(
    async (nickname: string) => {
      if (!me) return;
      const { error } = await sb.from("profiles").update({ nickname }).eq("user_id", me.user_id);
      if (error) throw new Error(error.message);
      setMe({ ...me, nickname });
    },
    [sb, me]
  );

  const resetCode = useCallback(async () => {
    const { data, error } = await sb.rpc("reset_share_code");
    if (error) throw new Error(error.message);
    setMe(data as Profile);
  }, [sb]);

  return { me, friends, items, visibleItems, photos, error, loading, reload, toggle, add, remove, rename, resetCode };
}

export type FriendsApi = ReturnType<typeof useFriends>;
