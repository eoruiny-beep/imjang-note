import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import type { PlaceHit } from "@/lib/types";

/** 카카오 로컬 키워드 검색으로 아파트 단지를 찾음. GET /api/search?q=헬리오시티 */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ hits: [] });
  const key = process.env.KAKAO_REST_KEY;
  if (!key) return NextResponse.json({ error: "KAKAO_REST_KEY가 설정되지 않았어요" }, { status: 500 });

  const params = new URLSearchParams({ query: q, size: "15" });
  const r = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${params}`, {
    headers: { Authorization: `KakaoAK ${key}` },
    cache: "no-store",
  });
  if (!r.ok) return NextResponse.json({ error: `카카오 검색 오류 ${r.status}` }, { status: 502 });
  const j = (await r.json()) as { documents: Record<string, string>[] };

  const all: PlaceHit[] = j.documents.map((d) => ({
    id: d.id,
    name: d.place_name,
    address: d.address_name,
    road: d.road_address_name,
    lat: parseFloat(d.y),
    lng: parseFloat(d.x),
    category: d.category_name,
  }));
  // 아파트·주거시설을 앞으로, 나머지는 뒤로
  const isHome = (h: PlaceHit) => /아파트|주거시설|오피스텔/.test(h.category);
  const hits = [...all.filter(isHome), ...all.filter((h) => !isHome(h))];
  return NextResponse.json({ hits });
}
