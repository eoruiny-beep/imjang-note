import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchAll, fetchKapt, summarize } from "@/lib/molit";

/**
 * 지도 시세박스용 요약: 최근 6개월 평형별 최근 매매·전세.
 * GET /api/summary?lawd=11140&dong=입정동&name=힐스테이트세운센트럴1단지
 * 국토부 응답은 fetch 캐시(12시간)를 공유하므로 같은 동 단지들은 한 번만 불러옴.
 */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lawd = sp.get("lawd") ?? "";
  const dong = sp.get("dong") ?? "";
  const name = sp.get("name") ?? "";
  if (!/^\d{5}$/.test(lawd) || !name) return NextResponse.json({ error: "단지 정보가 부족해요" }, { status: 400 });
  const key = process.env.MOLIT_SERVICE_KEY;
  if (!key) return NextResponse.json({ error: "MOLIT_SERVICE_KEY가 설정되지 않았어요" }, { status: 500 });
  try {
    const lat = sp.get("lat");
    const lng = sp.get("lng");
    const [{ trades, rents }, bjd] = await Promise.all([fetchAll(key, lawd, 6, dong), bjdCodeOf(lat, lng)]);
    const s = summarize(trades, rents, name);
    const k = bjd ? await fetchKapt(key, bjd, name) : null;
    if (k?.households) s.households = k.households;
    if (k?.year) s.year = k.year;
    return NextResponse.json(s, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

/** 좌표 → 법정동 코드 10자리 (카카오) */
async function bjdCodeOf(lat: string | null, lng: string | null): Promise<string | null> {
  const key = process.env.KAKAO_REST_KEY;
  if (!key || !lat || !lng) return null;
  try {
    const r = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lng}&y=${lat}`, {
      headers: { Authorization: `KakaoAK ${key}` },
      next: { revalidate: 60 * 60 * 24 * 30 },
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { documents: { region_type: string; code: string }[] };
    return j.documents.find((d) => d.region_type === "B")?.code ?? null;
  } catch {
    return null;
  }
}
