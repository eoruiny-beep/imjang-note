import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchAll, recentMonths } from "@/lib/molit";
import type { TradeResponse } from "@/lib/types";

/**
 * 최근 n개월 아파트 매매·전월세 실거래.
 * GET /api/trades?lawd=11740&dong=상일동&months=6
 * 같은 법정동 거래만 돌려주고, 단지명 목록(names)을 함께 줌.
 */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lawd = sp.get("lawd") ?? "";
  const dong = sp.get("dong") ?? "";
  const months = Math.min(12, Math.max(1, Number(sp.get("months")) || 6));
  if (!/^\d{5}$/.test(lawd)) return NextResponse.json({ error: "시군구 코드가 없어요" }, { status: 400 });
  const key = process.env.MOLIT_SERVICE_KEY;
  if (!key) return NextResponse.json({ error: "MOLIT_SERVICE_KEY가 설정되지 않았어요" }, { status: 500 });

  const yms = recentMonths(months);
  try {
    const { trades, rents } = await fetchAll(key, lawd, months, dong);
    const names = [...new Set([...trades.map((t) => t.name), ...rents.map((r) => r.name)])].filter(Boolean);
    const body: TradeResponse = { trades, rents, names, months: yms };
    return NextResponse.json(body);
  } catch (e) {
    const body: TradeResponse = { trades: [], rents: [], names: [], months: yms, error: (e as Error).message };
    return NextResponse.json(body, { status: 502 });
  }
}
