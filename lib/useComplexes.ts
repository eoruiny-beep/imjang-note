"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "./supabase/client";
import type { Complex, Photo } from "./types";
import { compressImage } from "./image";

type SaveState = "idle" | "saving" | "saved" | "error";

/** 관심단지·사진 데이터 계층. 화면은 즉시 바뀌고 저장은 0.6초 모아서 보냄 */
export function useComplexes(userId: string) {
  const sb = supabaseBrowser();
  const [items, setItems] = useState<Complex[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [save, setSave] = useState<SaveState>("idle");
  const pending = useRef(new Map<string, { patch: Partial<Complex>; t: ReturnType<typeof setTimeout> }>());

  const signPhotos = useCallback(
    async (rows: Photo[]): Promise<Photo[]> => {
      if (!rows.length) return rows;
      const { data } = await sb.storage.from("photos").createSignedUrls(rows.map((r) => r.path), 60 * 60 * 6);
      const map = new Map<string, string>();
      (data ?? []).forEach((d: { path: string | null; signedUrl: string }) => d.path && map.set(d.path, d.signedUrl));
      return rows.map((r) => ({ ...r, url: map.get(r.path) }));
    },
    [sb]
  );

  const reload = useCallback(async () => {
    setLoading(true);
    const [c, p] = await Promise.all([
      sb.from("complexes").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
      sb.from("photos").select("id, complex_id, path").eq("user_id", userId).order("created_at", { ascending: true }),
    ]);
    if (c.error) {
      setLoadError(c.error.message);
      setLoading(false);
      return;
    }
    setItems((c.data ?? []) as Complex[]);
    setPhotos(await signPhotos((p.data ?? []) as Photo[]));
    setLoadError("");
    setLoading(false);
  }, [sb, signPhotos, userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 탭을 닫거나 앱을 내릴 때 남은 저장을 바로 보냄
  useEffect(() => {
    const flushAll = () => pending.current.forEach((_, id) => flush(id));
    const onHide = () => document.visibilityState === "hidden" && flushAll();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushAll);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushAll);
    };
  });

  async function flush(id: string) {
    const p = pending.current.get(id);
    if (!p) return;
    clearTimeout(p.t);
    pending.current.delete(id);
    setSave("saving");
    const { error } = await sb.from("complexes").update(p.patch).eq("id", id);
    setSave(error ? "error" : "saved");
  }

  const update = useCallback((id: string, patch: Partial<Complex>) => {
    setItems((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    const prev = pending.current.get(id);
    if (prev) clearTimeout(prev.t);
    const merged = { ...(prev?.patch ?? {}), ...patch };
    pending.current.set(id, { patch: merged, t: setTimeout(() => flush(id), 600) });
    setSave("saving");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const create = useCallback(
    async (c: Partial<Complex> & { lat: number; lng: number }) => {
      const row = { units: [{ area: "84", sale: "", jeon: "" }], scores: {}, memo: "", fav: true, visited: false, ...c, user_id: userId };
      const { data, error } = await sb.from("complexes").insert(row).select("*").single();
      if (error) throw new Error(error.message);
      setItems((l) => [...l, data as Complex]);
      return data as Complex;
    },
    [sb, userId]
  );

  const remove = useCallback(
    async (id: string) => {
      const mine = photos.filter((p) => p.complex_id === id);
      if (mine.length) await sb.storage.from("photos").remove(mine.map((p) => p.path));
      const { error } = await sb.from("complexes").delete().eq("id", id);
      if (error) throw new Error(error.message);
      pending.current.delete(id);
      setItems((l) => l.filter((c) => c.id !== id));
      setPhotos((l) => l.filter((p) => p.complex_id !== id));
    },
    [sb, photos]
  );

  const addPhotos = useCallback(
    async (complexId: string, files: File[]) => {
      const added: Photo[] = [];
      for (const f of files) {
        const blob = await compressImage(f, 1600, 0.82);
        const path = `${userId}/${complexId}/${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw new Error(up.error.message);
        const { data, error } = await sb.from("photos").insert({ complex_id: complexId, path, user_id: userId }).select("id, complex_id, path").single();
        if (error) throw new Error(error.message);
        added.push(data as Photo);
      }
      const signed = await signPhotos(added);
      setPhotos((l) => [...l, ...signed]);
    },
    [sb, userId, signPhotos]
  );

  const removePhoto = useCallback(
    async (p: Photo) => {
      await sb.storage.from("photos").remove([p.path]);
      await sb.from("photos").delete().eq("id", p.id);
      setPhotos((l) => l.filter((x) => x.id !== p.id));
    },
    [sb]
  );

  return { items, photos, loading, loadError, save, reload, update, create, remove, addPhotos, removePhoto };
}
