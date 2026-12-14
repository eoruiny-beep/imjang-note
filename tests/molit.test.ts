import { describe, expect, it } from "vitest";
import { isOk, parseMolitXml, rankNames, recentMonths, toRent, toTrade } from "@/lib/molit";
import { jeonseRate, manwon, normName } from "@/lib/format";

const tradeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>
<body><items>
<item><aptDong>101</aptDong><aptNm>고덕그라시움</aptNm><buildYear>2019</buildYear><cdealDay> </cdealDay><cdealType> </cdealType><dealAmount>165,000</dealAmount><dealDay>7</dealDay><dealMonth>11</dealMonth><dealYear>2026</dealYear><dealingGbn>중개거래</dealingGbn><excluUseAr>84.97</excluUseAr><floor>12</floor><umdNm>고덕동</umdNm></item>
<item><aptNm>고덕그라시움</aptNm><cdealType>O</cdealType><dealAmount>99,000</dealAmount><dealDay>3</dealDay><dealMonth>11</dealMonth><dealYear>2026</dealYear><excluUseAr>59.9</excluUseAr><floor>3</floor><umdNm>고덕동</umdNm></item>
</items><numOfRows>1000</numOfRows><pageNo>1</pageNo><totalCount>2</totalCount></body></response>`;

const singleRentXml = `<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items><item><aptNm>헬리오시티</aptNm><contractType>신규</contractType><dealDay>21</dealDay><dealMonth>9</dealMonth><dealYear>2026</dealYear><deposit>98,000</deposit><excluUseAr>84.99</excluUseAr><floor>20</floor><monthlyRent>0</monthlyRent><umdNm>가락동</umdNm></item></items><totalCount>1</totalCount></body></response>`;

const gwError = `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`;

describe("국토부 실거래가 XML 파서", () => {
  it("여러 건 매매를 읽고 금액 쉼표·날짜·해제 여부를 정리한다", () => {
    const p = parseMolitXml(tradeXml);
    expect(isOk(p.code)).toBe(true);
    expect(p.total).toBe(2);
    const t = p.items.map(toTrade);
    expect(t[0]).toMatchObject({ name: "고덕그라시움", dong: "고덕동", price: 165000, area: 84.97, floor: "12", date: "2026-11-07", canceled: false });
    expect(t[1].canceled).toBe(true);
  });

  it("한 건만 있을 때(item이 배열이 아님)도 읽는다", () => {
    const p = parseMolitXml(singleRentXml);
    expect(p.items).toHaveLength(1);
    expect(toRent(p.items[0])).toMatchObject({ deposit: 98000, monthly: 0, date: "2026-09-21", contractType: "신규" });
  });

  it("인증키 오류 응답을 코드와 메시지로 돌려준다", () => {
    const p = parseMolitXml(gwError);
    expect(p.code).toBe("30");
    expect(isOk(p.code)).toBe(false);
    expect(p.msg).toContain("NOT_REGISTERED");
  });

  it("결과가 없으면 빈 배열", () => {
    const p = parseMolitXml(`<response><header><resultCode>000</resultCode></header><body><items></items><totalCount>0</totalCount></body></response>`);
    expect(p.items).toEqual([]);
  });
});

describe("도우미", () => {
  it("최근 n개월을 연도 경계까지 계산", () => {
    expect(recentMonths(3, new Date(2026, 0, 15))).toEqual(["202601", "202512", "202511"]);
  });
  it("단지명 후보를 비슷한 순으로", () => {
    expect(rankNames(["고덕아이파크", "고덕 그라시움", "고덕센트럴푸르지오"], "고덕그라시움")[0]).toBe("고덕 그라시움");
    expect(normName("래미안 (1단지) 아파트")).toBe("래미안");
  });
  it("만원 표기와 전세가율", () => {
    expect(manwon(165000)).toBe("16억 5,000");
    expect(manwon(98000)).toBe("9억 8,000");
    expect(manwon(5000)).toBe("5,000만");
    expect(jeonseRate({ area: "84", sale: "16.5", jeon: "7.4" })).toBe("45%");
  });
});

import { summarize } from "@/lib/molit";
describe("시세박스 요약", () => {
  const T = (name: string, area: number, price: number, date: string, canceled = false) => ({ name, dong: "입정동", kind: "아파트" as const, jibun: "", area, floor: "5", price, date, canceled, dealType: "" });
  const R = (name: string, area: number, deposit: number, monthly: number, date: string) => ({ name, dong: "입정동", kind: "아파트" as const, jibun: "", area, floor: "5", deposit, monthly, date, contractType: "" });
  it("평형별 최근 매매·전세를 고르고 해제·월세는 뺀다", () => {
    const s = summarize(
      [T("힐스테이트세운센트럴1단지", 59.9, 120000, "2026-10-01"), T("힐스테이트세운센트럴1단지", 59.8, 125000, "2026-11-02"), T("힐스테이트세운센트럴1단지", 59.9, 99000, "2026-11-20", true), T("다른단지", 84, 1, "2026-11-01")],
      [R("힐스테이트세운센트럴1단지", 59.9, 60000, 0, "2026-11-05"), R("힐스테이트세운센트럴1단지", 59.9, 10000, 150, "2026-11-25")],
      "힐스테이트세운센트럴1단지아파트"
    );
    expect(s.name).toBe("힐스테이트세운센트럴1단지");
    expect(s.rows).toEqual([{ area: 60, n: 3, sale: 125000, saleDate: "2026-11-02", jeon: 60000, jeonDate: "2026-11-05" }]);
  });
  it("거래가 없으면 빈 목록", () => {
    expect(summarize([], [], "아무단지").rows).toEqual([]);
  });
});

import { vi } from "vitest";
import { fetchKapt } from "@/lib/molit";
describe("K-apt 세대수·준공연도", () => {
  it("법정동 단지 목록에서 이름이 맞는 단지를 찾아 세대수와 사용승인 연도를 돌려준다", async () => {
    const list = { response: { header: { resultCode: "00" }, body: { items: [{ kaptCode: "A1", kaptName: "세운푸르지오헤리시티" }, { kaptCode: "A2", kaptName: "힐스테이트세운센트럴1단지" }], totalCount: 2 } } };
    const basic = { response: { header: { resultCode: "00" }, body: { item: { kaptCode: "A2", kaptName: "힐스테이트세운센트럴1단지", kaptdaCnt: "998", kaptUsedate: "20230428" } } } };
    vi.stubGlobal("fetch", vi.fn(async (u: string) => new Response(JSON.stringify(String(u).includes("AptListService4") ? list : basic))));
    expect(await fetchKapt("k", "1114013800", "힐스테이트세운센트럴1단지아파트")).toEqual({ households: 998, year: "2023" });
    vi.unstubAllGlobals();
  });
  it("비슷한 이름이 없거나 API 오류면 null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("err", { status: 500 })));
    expect(await fetchKapt("k", "1114013800", "아무단지")).toBeNull();
    vi.unstubAllGlobals();
  });
});

import { pickMatch, sameJibun } from "@/lib/molit";
import { jibunFromKakao } from "@/lib/kakao";
describe("연립·다세대(빌라) 실거래", () => {
  const rhXml = `<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items>
<item><buildYear>1993</buildYear><cdealType> </cdealType><dealAmount>43,500</dealAmount><dealDay>31</dealDay><dealMonth>5</dealMonth><dealYear>2024</dealYear><dealingGbn>직거래</dealingGbn><excluUseAr>70.29</excluUseAr><floor>3</floor><houseType>연립</houseType><jibun>109</jibun><landAr>40.1</landAr><mhouseNm>강남빌라</mhouseNm><umdNm>명륜2가</umdNm></item>
<item><buildYear>1996</buildYear><dealAmount>60,000</dealAmount><dealDay>13</dealDay><dealMonth>4</dealMonth><dealYear>2026</dealYear><excluUseAr>76.95</excluUseAr><floor>4</floor><houseType>다세대</houseType><jibun>90-2</jibun><mhouseNm>대보빌라6차</mhouseNm><umdNm>명륜2가</umdNm></item>
</items><totalCount>2</totalCount></body></response>`;

  it("mhouseNm·houseType·jibun을 읽어 이름·종류·지번을 채운다", () => {
    const t = parseMolitXml(rhXml).items.map(toTrade);
    expect(t[0]).toMatchObject({ name: "강남빌라", kind: "연립", jibun: "109", price: 43500, area: 70.29, date: "2024-05-31", dealType: "직거래", buildYear: "1993" });
    expect(t[1]).toMatchObject({ name: "대보빌라6차", kind: "다세대", jibun: "90-2" });
  });

  it("아파트·오피스텔 항목은 종류가 그대로", () => {
    const p = parseMolitXml(tradeXml).items.map(toTrade);
    expect(p[0].kind).toBe("아파트");
    expect(toTrade({ offiNm: "브라운스톤", umdNm: "중림동" }).kind).toBe("오피스텔");
  });

  it("지번 비교는 -0·공백 차이를 무시", () => {
    expect(sameJibun("109", "109-0")).toBe(true);
    expect(sameJibun(" 86-9", "86-9")).toBe(true);
    expect(sameJibun("86-9", "86-11")).toBe(false);
    expect(sameJibun("", "")).toBe(false);
  });

  it("카카오 지번 주소를 국토부 형식으로", () => {
    expect(jibunFromKakao({ main_address_no: "109", sub_address_no: "" })).toBe("109");
    expect(jibunFromKakao({ main_address_no: "86", sub_address_no: "9" })).toBe("86-9");
    expect(jibunFromKakao({ main_address_no: "12", sub_address_no: "0", mountain_yn: "Y" })).toBe("산12");
    expect(jibunFromKakao(undefined)).toBe("");
  });

  const rec = (name: string, jibun: string, kind: "아파트" | "오피스텔" | "연립" | "다세대" = "연립") => ({ name, jibun, kind });
  it("비슷한 이름이 없으면 엉뚱한 단지를 고르지 않는다 (강남빌라 ↔ 아남1)", () => {
    expect(pickMatch([rec("아남1", "1", "아파트"), rec("아남2", "2", "아파트"), rec("어젤리아명륜1", "3", "아파트")], "강남빌라")).toEqual({ name: "", byJibun: false });
  });

  it("같은 지번 거래가 있으면 이름보다 지번을 따른다", () => {
    const recs = [rec("강남빌라", "201"), rec("강남빌라트", "109"), rec("아남1", "1", "아파트")];
    expect(pickMatch(recs, "강남빌라", "109")).toMatchObject({ name: "강남빌라트", kind: "연립", byJibun: true, wanted: undefined });
    // 지번이 없으면 이름으로
    expect(pickMatch(recs, "강남빌라")).toMatchObject({ name: "강남빌라", kind: "연립", byJibun: false });
  });

  it("시세박스 요약: 같은 이름 다른 건물은 지번으로 가려내고, 못 찾으면 준공연도도 비운다", () => {
    const T = (name: string, jibun: string, price: number, date: string, buildYear = "") =>
      ({ name, dong: "명륜2가", kind: "연립" as const, jibun, area: 70.29, floor: "3", price, date, canceled: false, dealType: "", buildYear });
    const s = summarize([T("강남빌라", "109", 43500, "2026-05-31", "1993"), T("강남빌라", "201", 99999, "2026-06-01", "2010")], [], "강남빌라", "109");
    expect(s.rows).toEqual([{ area: 70, n: 1, sale: 43500, saleDate: "2026-05-31" }]);
    expect(s.year).toBe("1993");
    const none = summarize([{ ...T("아남1", "1", 115000, "2026-10-01", "1995"), kind: "아파트" as const }], [], "강남빌라", "109");
    expect(none).toEqual({ name: "", rows: [] });
  });
});

describe("준공연도", () => {
  it("매매가 없으면 전월세 기록의 건축연도를 쓴다", () => {
    const R = { name: "강남빌라", dong: "명륜2가", kind: "연립" as const, jibun: "109", area: 84.48, floor: "1", deposit: 15000, monthly: 70, date: "2026-06-30", contractType: "신규", buildYear: "1993" };
    const s = summarize([], [R], "강남빌라", "109");
    expect(s.year).toBe("1993");
    expect(s.rows).toEqual([]);
  });
});

import { kindHint, parseKey, recKey } from "@/lib/molit";
describe("주상복합: 같은 이름·지번의 아파트와 오피스텔 구분", () => {
  const rec = (kind: "아파트" | "오피스텔") => ({ name: "브라운스톤서울", jibun: "355", kind });
  it("단지 이름에 '오피스텔'이 있으면 오피스텔 거래를 고른다", () => {
    const recs = [rec("아파트"), rec("아파트"), rec("아파트"), rec("오피스텔")];
    expect(pickMatch(recs, "브라운스톤서울오피스텔", "355")).toMatchObject({ name: "브라운스톤서울", kind: "오피스텔", byJibun: true, wanted: undefined });
    // 이름에 종류가 없으면 거래 많은 쪽
    expect(pickMatch(recs, "브라운스톤서울", "355")).toMatchObject({ kind: "아파트" });
  });
  it("오피스텔 거래가 없으면 아파트로 찾되 wanted로 알려 준다", () => {
    expect(pickMatch([rec("아파트")], "브라운스톤서울오피스텔", "355")).toMatchObject({ kind: "아파트", wanted: "오피스텔" });
  });
  it("시세박스는 다른 종류 시세를 보여 주지 않고 준공연도만 남긴다", () => {
    const T = { name: "브라운스톤서울", dong: "중림동", kind: "아파트" as const, jibun: "355", area: 84.878, floor: "28", price: 145000, date: "2026-10-25", canceled: false, dealType: "", buildYear: "2006" };
    expect(summarize([T], [], "브라운스톤서울오피스텔", "355")).toEqual({ name: "브라운스톤서울", rows: [], year: "2006", wanted: "오피스텔" });
    // 사용자가 아파트를 직접 고르면 그대로 보여 줌
    expect(summarize([T], [], "브라운스톤서울오피스텔", "355", "브라운스톤서울|아파트").rows).toHaveLength(1);
  });
  it("선택값 이름|종류 저장·읽기 (예전 값은 이름만)", () => {
    expect(recKey({ name: "삼성파크빌(324-7)", kind: "다세대" })).toBe("삼성파크빌(324-7)|다세대");
    expect(parseKey("삼성파크빌(324-7)|다세대")).toEqual({ name: "삼성파크빌(324-7)", kind: "다세대" });
    expect(parseKey("아남1")).toEqual({ name: "아남1" });
    expect(kindHint("브라운스톤서울오피스텔")).toBe("오피스텔");
    expect(kindHint("강남빌라")).toBeUndefined();
  });
});
