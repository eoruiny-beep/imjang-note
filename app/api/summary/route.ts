import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchAll, fetchKapt, summarize } from "@/lib/molit";
import { bjdCodeOf, jibunOf } from "@/lib/kakao";

/**
 * 지도 시세박스용 요약: 최근 6개월 평형별 최근 매매·전세.
 * GET /api/summary?lawd=11140&dong=입정동&name=힐스테이트세운센트럴1단지&lat=..&lng=..
 * 빌라처럼 이름이 흔한 곳은 좌표의 지번으로 같은 건물 거래를 찾음.
 * 국토부 응답은 fetch 캐시(12시간)를 공유하므로 같은 동 단지들은 한 번만 불러옴.
 * 준공연도를 6개월 거래에서 못 찾으면 24개월로 넓혀 찾음.
 */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lawd = sp.get("lawd") ?? "";
  const dong = sp.get("dong") ?? "";
  const name = sp.get("name") ?? "";
  // picked=1: 사용자가 실거래 단지를 직접 골랐음("이름|종류") → 지번 자동 매칭보다 그 선택을 따름
  const picked = sp.get("picked") === "1";
  const pick = picked ? name : null;
  // 자동 매칭에 쓸 내 단지 이름 (picked일 때 name은 고른 값이라, 종류 힌트용 원래 이름을 따로 받음)
  const want = sp.get("want") || name;
  if (!/^\d{5}$/.test(lawd) || !name) return NextResponse.json({ error: "단지 정보가 부족해요" }, { status: 400 });
  const key = process.env.MOLIT_SERVICE_KEY;
  if (!key) return NextResponse.json({ error: "MOLIT_SERVICE_KEY가 설정되지 않았어요" }, { status: 500 });
  try {
    const lat = sp.get("lat");
    const lng = sp.get("lng");
    const [{ trades, rents }, bjd, jibun] = await Promise.all([fetchAll(key, lawd, 6, dong), bjdCodeOf(lat, lng), picked ? Promise.resolve("") : jibunOf(lat, lng)]);
    const s = summarize(trades, rents, want, jibun, pick);
    const k = bjd ? await fetchKapt(key, bjd, s.name || want) : null;
    if (k?.households) s.households = k.households;
    if (k?.year) s.year = k.year;
    // 최근 6개월에 거래가 없어 준공연도를 못 찾았으면 24개월로 넓혀 다시 찾음 (거래가 드문 빌라용)
    if (!s.year) {
      const long = await fetchAll(key, lawd, 24, dong);
      const y = summarize(long.trades, long.rents, want, jibun, pick).year;
      if (y) s.year = y;
    }
    return NextResponse.json(s, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
