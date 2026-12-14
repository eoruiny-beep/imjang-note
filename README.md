# 류리의 임장노트

**바로 보기(프로토타입):** https://eoruiny-beep.github.io/imjang-note/
프로토타입은 기록이 각자 브라우저에만 저장되는 데모예요. 로그인·카카오맵·실거래가가 붙은 실서비스는 아래 순서대로 Vercel에 배포해서 씁니다.

지도 위에 관심 아파트를 찍고, 임장 기록(체크리스트·호가·메모·현장 사진)과 국토부 실거래가를 한 화면에서 보는 모바일 웹앱입니다. 휴대폰 홈 화면에 설치(PWA)해서 앱처럼 쓸 수 있고, 이메일 코드로 누구나 가입·로그인할 수 있고, 기록은 각자 자기 것만 보입니다.

| 구성 | 쓰는 것 | 비용(지인 몇 명 기준) |
|---|---|---|
| 화면·서버 | Next.js 15 → Vercel 배포 | 무료(Hobby) |
| 로그인·DB·사진 | Supabase (이메일 코드 로그인, Postgres, Storage) | 무료(Free) |
| 지도·단지 검색·주소 | 카카오맵 JavaScript API, 카카오 로컬 REST API | 무료 한도 안 |
| 실거래가 | 국토교통부 아파트·오피스텔·연립다세대 매매·전월세 실거래가 (공공데이터포털) | 무료 |

---

## 준비: 키 4종 받기 (약 30분)

### 1. Supabase 프로젝트
1. supabase.com 가입 → **New project** (Region: Northeast Asia (Seoul)).
2. 왼쪽 **SQL Editor → New query**에 `supabase/schema.sql` 내용을 통째로 붙여넣고 **Run**. 표 2개(complexes, photos), 보안 규칙, 사진 저장소(photos 버킷)가 만들어집니다.
   이어서 새 쿼리에 `supabase/friends.sql` 도 붙여넣고 **Run** 하세요. 친구와 지도 같이 보기(공유 코드·친구 목록·친구 기록 읽기 권한)가 만들어집니다.
3. **Authentication → Sign In / Providers**
   - *Allow new users to sign up* 은 켜 둡니다. 이메일 코드만 받으면 누구나 가입해 쓸 수 있고, 기록은 각자 자기 것만 보입니다.
   - 나중에 지인만 쓰게 하려면 이 옵션을 끄고 `app/login/page.tsx`의 `shouldCreateUser`를 `false`로 바꾼 뒤, 사용할 사람은 Users → Add user → Create new user(Auto Confirm 체크)로 추가합니다.
4. **Authentication → URL Configuration**: 배포 후 Site URL과 Redirect URLs에 배포 주소(`https://….vercel.app`, `https://….vercel.app/auth/callback`)를 넣습니다. 로그인 메일의 링크가 이 주소로 돌아옵니다.
   - 기본 메일은 템플릿을 고칠 수 없어 **로그인 링크**만 옵니다. 링크는 로그인 메일을 요청한 같은 브라우저에서 눌러야 합니다.
   - 6자리 코드로도 로그인하려면 **Emails → SMTP Settings**에 메일 서버(예: Gmail 앱 비밀번호, Resend)를 연결한 뒤, **Magic link or OTP**와 **Confirm sign up** 템플릿 맨 위에 `<h2>로그인 코드: {{ .Token }}</h2>`를 넣습니다. 아이폰 홈 화면 앱에서는 코드 방식이 편합니다.
6. **Project Settings → API** 에서 `Project URL`, `anon public` 키를 복사.

> 기본 메일 발송은 시간당 몇 통으로 제한됩니다. 지인 몇 명이면 충분하지만, 늘어나면 Authentication → Emails → SMTP Settings 에 자체 메일 서버를 연결하세요.

### 2. 카카오 개발자
1. developers.kakao.com → 내 애플리케이션 → **애플리케이션 추가하기**.
2. **앱 키**에서 `JavaScript 키`, `REST API 키` 복사.
3. **플랫폼 → Web → 사이트 도메인**에 `http://localhost:3000` 과 배포 주소(예: `https://imjang-note.vercel.app`)를 등록. 등록하지 않은 도메인에서는 지도가 뜨지 않습니다.
4. **카카오맵** 사용 설정을 켜기 (제품 설정 메뉴에 있으면 ON).

### 3. 공공데이터포털 실거래가
1. data.go.kr 가입 → 다음 두 API를 각각 **활용신청** (개발계정은 자동 승인, 반영까지 1~2시간 걸릴 수 있음)
   - 국토교통부_아파트 매매 실거래가 상세 자료
   - 국토교통부_아파트 전월세 실거래가 자료
   - (오피스텔도 보려면) 국토교통부_오피스텔 매매 신고 자료, 국토교통부_오피스텔 전월세 신고 자료
   - (빌라도 보려면) 국토교통부_연립다세대 매매 실거래가 자료, 국토교통부_연립다세대 전월세 실거래가 자료
     빌라는 이름이 흔해서, 단지 좌표의 지번과 같은 거래를 먼저 찾습니다. 신청 전이면 실거래가 칸에 안내 문구가 뜹니다.
   - (세대수·준공연도 자동) 국토교통부_공동주택 단지 목록제공 서비스, 국토교통부_공동주택 기본 정보제공 서비스
2. 마이페이지 → 개발계정에서 **일반 인증키(Decoding)** 복사.

---

## 내 컴퓨터에서 실행

Node.js 20 이상이 필요합니다.

```bash
npm install
cp .env.example .env.local   # 파일을 열어 키 5개를 채움
npm run dev                  # http://localhost:3000
```

## 배포 (Vercel)
1. 이 폴더를 GitHub 저장소로 올립니다 (`.env.local`은 올라가지 않게 이미 제외돼 있음).
2. vercel.com → **Add New → Project** → 저장소 선택.
3. **Environment Variables**에 `.env.example`의 5개 값을 입력 → **Deploy**.
4. 나온 주소를 카카오 **Web 사이트 도메인**과 Supabase **Authentication → URL Configuration → Site URL**에 등록.

## 휴대폰에 설치
- 아이폰: 사파리로 배포 주소 열기 → 공유 → **홈 화면에 추가**
- 안드로이드: 크롬으로 열기 → 메뉴 → **앱 설치** (또는 홈 화면에 추가)

---

## 기능
- **지도**: 카카오맵 위에 관심단지를 시세박스(평형별 매매·전세 호가, 전세가율)로 표시. 멀리 보면 이름+대표가 알약, 가까이 보면 전체 박스. 사진 모드로 바꾸면 현장 사진 핀.
- **단지 추가**: 단지명 검색(카카오), 지도에서 직접 찍기, 현재 위치로 추가. 위치에서 시군구 코드·법정동을 자동으로 채움.
- **임장 기록**: 관심/임장 완료, 준공연도·세대수·방문일, 평형별 호가, 8개 항목 별점, 메모, 현장 사진(촬영 후 1600px로 줄여 업로드). 입력은 0.6초 뒤 자동 저장.
- **실거래가**: 같은 법정동의 최근 3·6·12개월 매매·전세 거래 중 이 단지 것만 평형별로 요약(최근 매매·최근 전세·최고 매매)하고 최근 거래 내역을 보여 줌. 실거래 자료의 단지명이 다르면 목록에서 고르면 기억함. 해제된 거래는 제외.
- **바로가기**: 카카오맵·로드뷰 열기.

## 폴더 구조
```
app/
  page.tsx               로그인 확인 후 메인 화면
  login/page.tsx         이메일 6자리 코드 로그인
  api/search             카카오 단지 검색 (서버에서 REST 키 사용)
  api/region             좌표 → 시군구코드·법정동·주소
  api/trades             국토부 매매·전월세 실거래 (12시간 캐시)
  manifest.ts            PWA 설치 정보
components/
  ImjangApp.tsx          지도 + 목록/상세 패널
  KakaoMap.tsx           카카오맵, 시세박스 마커
  ComplexDetail.tsx      임장 기록 편집
  TradePanel.tsx         실거래가 요약
  AddSheet.tsx           단지 추가 시트
lib/
  molit.ts               실거래가 API 호출·XML 해석
  useComplexes.ts        Supabase 읽기/저장/사진
supabase/schema.sql      DB·보안·저장소 설정
supabase/friends.sql     친구 지도 공유(서로 보기만) 설정
docs/index.html          GitHub Pages용 프로토타입 (단일 HTML)
tests/molit.test.ts      실거래가 파서 테스트 (npm test)
```

## 보안 메모
- 카카오 REST 키와 공공데이터 키는 서버(API 라우트)에서만 쓰여 브라우저에 노출되지 않습니다. 카카오 JavaScript 키는 원래 공개되는 키이고, 등록한 도메인에서만 동작합니다.
- 모든 API 라우트는 로그인한 사용자만 호출할 수 있습니다.
- DB와 사진은 행 단위 보안(RLS)으로 각자 자기 기록만 읽고 쓸 수 있습니다. 사진은 비공개 버킷에 저장되고 6시간짜리 서명 주소로만 보입니다.

## 다음에 할 만한 것
- 지인끼리 단지·기록 공유(공유 그룹 테이블 추가)
- 학군·지하철역 거리 등 입지 정보 레이어
- 오프라인 임장(전파 약한 곳에서 기록 후 나중에 동기화)
- 네이티브 앱 포장(Capacitor)
