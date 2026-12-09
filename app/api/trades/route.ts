import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { fetchMonth, recentMonths, RENT_URL, toRent, toTrade, TRADE_URL } from "@/lib/molit";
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
    const [tr, rt] = await Promise.all([
      Promise.all(yms.map((ym) => fetchMonth(TRADE_URL, key, lawd, ym))),
      Promise.all(yms.map((ym) => fetchMonth(RENT_URL, key, lawd, ym))),
    ]);
    const inDong = <T extends { dong: string }>(x: T) => !dong || x.dong === dong;
    const trades = tr.flat().map(toTrade).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
    const rents = rt.flat().map(toRent).filter(inDong).sort((a, b) => b.date.localeCompare(a.date));
    const names = [...new Set([...trades.map((t) => t.name), ...rents.map((r) => r.name)])].filter(Boolean);
    const body: TradeResponse = { trades, rents, names, months: yms };
    return NextResponse.json(body);
  } catch (e) {
    const body: TradeResponse = { trades: [], rents: [], names: [], months: yms, error: (e as Error).message };
    return NextResponse.json(body, { status: 502 });
  }
}
