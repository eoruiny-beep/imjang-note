import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import type { Region } from "@/lib/types";

/** 좌표 → 시군구코드(법정동코드 앞 5자리)·법정동·주소. GET /api/region?lat=..&lng=.. */
export async function GET(req: Request) {
  if (!(await requireUser())) return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "좌표가 올바르지 않아요" }, { status: 400 });
  const key = process.env.KAKAO_REST_KEY;
  if (!key) return NextResponse.json({ error: "KAKAO_REST_KEY가 설정되지 않았어요" }, { status: 500 });

  const h = { headers: { Authorization: `KakaoAK ${key}` }, next: { revalidate: 60 * 60 * 24 * 7 } };
  const xy = `x=${lng}&y=${lat}`;
  const [rc, ad] = await Promise.all([
    fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?${xy}`, h),
    fetch(`https://dapi.kakao.com/v2/local/geo/coord2address.json?${xy}`, h),
  ]);
  if (!rc.ok) return NextResponse.json({ error: `카카오 주소 변환 오류 ${rc.status}` }, { status: 502 });
  const rj = (await rc.json()) as { documents: { region_type: string; code: string; region_3depth_name: string; address_name: string }[] };
  const b = rj.documents.find((d) => d.region_type === "B");
  let address = b?.address_name ?? "";
  if (ad.ok) {
    const aj = (await ad.json()) as { documents: { road_address?: { address_name: string }; address?: { address_name: string } }[] };
    const d = aj.documents[0];
    address = d?.road_address?.address_name || d?.address?.address_name || address;
  }
  const region: Region = { lawd_cd: b ? b.code.slice(0, 5) : "", dong: b?.region_3depth_name ?? "", address };
  return NextResponse.json(region);
}
