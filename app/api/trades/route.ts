import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchAll, recentMonths } from "@/lib/molit";
import { jibunOf } from "@/lib/kakao";
import type { TradeResponse } from "@/lib/types";

/**
 * 최근 n개월 아파트·오피스텔·연립·다세대 매매·전월세 실거래.
 * GET /api/trades?lawd=11110&dong=명륜2가&months=6&lat=..&lng=..
 * 같은 법정동 거래와 단지명 목록(names)을 돌려줌.
 * 좌표가 오면 그 지번(jibun)도 함께 줘서, 화면에서 같은 지번 거래를 먼저 고를 수 있게 함 (이름이 흔한 빌라용).
 */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lawd = sp.get("lawd") ?? "";
  const dong = sp.get("dong") ?? "";
  const months = Math.min(24, Math.max(1, Number(sp.get("months")) || 6));
  if (!/^\d{5}$/.test(lawd)) return NextResponse.json({ error: "시군구 코드가 없어요" }, { status: 400 });
  const key = process.env.MOLIT_SERVICE_KEY;
  if (!key) return NextResponse.json({ error: "MOLIT_SERVICE_KEY가 설정되지 않았어요" }, { status: 500 });

  const yms = recentMonths(months);
  try {
    const [{ trades, rents, skipped }, jibun] = await Promise.all([fetchAll(key, lawd, months, dong), jibunOf(sp.get("lat"), sp.get("lng"))]);
    const names = [...new Set([...trades.map((t) => t.name), ...rents.map((r) => r.name)])].filter(Boolean);
    const body: TradeResponse = { trades, rents, names, months: yms, jibun, skipped };
    return NextResponse.json(body);
  } catch (e) {
    const body: TradeResponse = { trades: [], rents: [], names: [], months: yms, error: (e as Error).message };
    return NextResponse.json(body, { status: 502 });
  }
}
