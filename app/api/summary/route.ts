import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchAll, summarize } from "@/lib/molit";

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
    const { trades, rents } = await fetchAll(key, lawd, 6, dong);
    const s = summarize(trades, rents, name);
    return NextResponse.json(s, { headers: { "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
