/** 서버 전용: 카카오 로컬 REST API로 좌표 → 법정동 코드·지번 */

type CoordAddr = { documents: { address?: { main_address_no?: string; sub_address_no?: string; mountain_yn?: string } }[] };

const cacheMonth = { next: { revalidate: 60 * 60 * 24 * 30 } };
const auth = (key: string) => ({ headers: { Authorization: `KakaoAK ${key}` }, ...cacheMonth });
const okCoord = (lat: string | null, lng: string | null) => !!lat && !!lng && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));

/** 좌표 → 법정동 코드 10자리 */
export async function bjdCodeOf(lat: string | null, lng: string | null): Promise<string | null> {
  const key = process.env.KAKAO_REST_KEY;
  if (!key || !okCoord(lat, lng)) return null;
  try {
    const r = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${lng}&y=${lat}`, auth(key));
    if (!r.ok) return null;
    const j = (await r.json()) as { documents: { region_type: string; code: string }[] };
    return j.documents.find((d) => d.region_type === "B")?.code ?? null;
  } catch {
    return null;
  }
}

/** 카카오 지번 주소 → 국토부 실거래 자료의 jibun 형식 ("109", "86-9") */
export function jibunFromKakao(a: { main_address_no?: string; sub_address_no?: string; mountain_yn?: string } | undefined): string {
  const main = (a?.main_address_no ?? "").trim();
  if (!main) return "";
  const sub = (a?.sub_address_no ?? "").trim();
  return `${a?.mountain_yn === "Y" ? "산" : ""}${main}${sub && sub !== "0" ? `-${sub}` : ""}`;
}

/** 좌표 → 지번. 못 찾으면 "" */
export async function jibunOf(lat: string | null, lng: string | null): Promise<string> {
  const key = process.env.KAKAO_REST_KEY;
  if (!key || !okCoord(lat, lng)) return "";
  try {
    const r = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${lng}&y=${lat}`, auth(key));
    if (!r.ok) return "";
    const j = (await r.json()) as CoordAddr;
    return jibunFromKakao(j.documents[0]?.address);
  } catch {
    return "";
  }
}
