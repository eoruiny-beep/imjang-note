export const SCORE_CATS = ["교통", "학군", "상권", "조경·관리", "소음", "경사·도보", "주차", "일조·향"] as const;
export type ScoreCat = (typeof SCORE_CATS)[number];

/** 평형별 호가 (단위: 억 원, 문자열로 보관해 입력 중 값을 그대로 유지) */
export type Unit = { area: string; sale: string; jeon: string };

export type Complex = {
  id: string;
  user_id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  lawd_cd: string | null; // 시군구 코드 5자리 (실거래가 조회용)
  dong: string | null; // 법정동 이름 (실거래 필터용)
  molit_name: string | null; // 실거래 자료상의 단지명 (사용자가 고른 값)
  year: string | null;
  households: string | null;
  fav: boolean;
  visited: boolean;
  visit_date: string | null;
  units: Unit[];
  scores: Partial<Record<ScoreCat, number>>;
  memo: string;
  created_at?: string;
  updated_at?: string;
};

export type Photo = { id: string; complex_id: string; path: string; url?: string };

export type PlaceHit = {
  id: string;
  name: string;
  address: string;
  road: string;
  lat: number;
  lng: number;
  category: string;
};

export type Region = { lawd_cd: string; dong: string; address: string };

/** 실거래 자료 종류. 연립·다세대는 국토부 응답의 houseType(연립/다세대)을 그대로 씀 */
export type HouseKind = "아파트" | "오피스텔" | "연립" | "다세대";

export type Trade = {
  name: string;
  dong: string;
  kind: HouseKind;
  jibun: string; // 지번 (예: "109", "86-9"). 같은 이름 빌라를 가려내는 데 씀
  area: number; // 전용면적 ㎡
  floor: string;
  price: number; // 만원
  date: string; // YYYY-MM-DD
  canceled: boolean;
  dealType: string; // 중개거래 / 직거래
  buildYear?: string;
};

export type Rent = {
  name: string;
  dong: string;
  kind: HouseKind;
  jibun: string;
  area: number;
  floor: string;
  deposit: number; // 만원
  monthly: number; // 만원
  date: string;
  contractType: string; // 신규 / 갱신
  buildYear?: string;
};

export type TradeResponse = {
  trades: Trade[];
  rents: Rent[];
  names: string[];
  months: string[];
  /** 이 단지 좌표의 지번 (카카오 주소 변환) */
  jibun?: string;
  /** 활용신청 전이라 건너뛴 자료 (예: "연립·다세대") */
  skipped?: string[];
  error?: string;
};
