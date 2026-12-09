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
  const T = (name: string, area: number, price: number, date: string, canceled = false) => ({ name, dong: "입정동", area, floor: "5", price, date, canceled, dealType: "" });
  const R = (name: string, area: number, deposit: number, monthly: number, date: string) => ({ name, dong: "입정동", area, floor: "5", deposit, monthly, date, contractType: "" });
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
