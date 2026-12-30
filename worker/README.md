# 서버 도우미 (Cloudflare Workers)

MawaVerse 는 서버 코드 없이 브라우저와 Firebase 만으로 돕니다. 그래서 치팅을 막는 검사가 전부 보안 규칙(`database.rules.json`)에 들어 있는데, 규칙에는 크기 한도(256KB)가 있어서 콘텐츠를 더 넣을 자리가 거의 남지 않았습니다.

이 폴더는 그 자리를 벌기 위한 작은 서버입니다. **새 콘텐츠의 검사를 보안 규칙 대신 여기에 적습니다.**

- 데이터는 전처럼 전부 Firebase 에 있습니다. 여기에는 아무것도 저장하지 않습니다.
- 이미 있는 콘텐츠는 전처럼 화면이 Firebase 에 직접 쓰고 보안 규칙이 검사합니다.
- 새 콘텐츠는 화면이 여기에 "이거 할래요"라고 요청하고, 여기서 조건을 확인한 뒤 관리자 권한으로 Firebase 를 고칩니다.
- 늘 켜 둔 컴퓨터가 없습니다. 요청이 올 때와 5분마다 한 번씩만 코드가 잠깐 돕니다(Cloudflare Workers 무료 플랜).

## 요청 하나가 처리되는 순서

```
화면 ──POST /api/{액션}──▶ 서버 도우미 ──읽기·쓰기(관리자 권한)──▶ Firebase
        로그인 증명서                                               │
화면 ◀────── 결과(됐다/안 됐다) ────── 서버 도우미                    │
화면 ◀──────────────── 고쳐진 값 (원래 하던 구독) ───────────────────┘
```

1. 액션이 있는가 (`src/actions.ts`)
2. 로그인 증명서가 맞는가: 구글의 서명, 우리 프로젝트의 것, 기한 (`src/idtoken.ts`)
3. 승인된 사람이고 이용 시간인가. 관리자는 예외 (`src/gate.ts`: 보안 규칙에 붙는 조건과 같습니다)
4. 관리자 전용 액션이면 관리자인가
5. 액션 실행

앞에서 걸러지는 요청일수록 싸게 끝납니다. 증명서가 틀린 요청은 Firebase 에 닿지 않습니다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `src/index.ts` | 입구. 요청을 위 순서대로 처리하고, 예약 실행을 받는다 |
| `src/actions.ts` | 화면이 부르는 일 목록. **새 콘텐츠의 검사는 여기에 더한다** |
| `src/ctx.ts` | 액션 하나가 받는 것(누구인지, 시각, DB, 보낸 값, 난수, 응답 뒤로 미루기) |
| `src/slots.ts` | 슬롯 방의 슬롯·홀짝(`slotPlay`). 결과 계산은 화면과 같은 파일 `src/shared/slots.ts` |
| `src/duel.ts` | 1:1 내기(주사위 대결·낚시 내기): `duelOpen`·`duelAnswer`·`duelFish`·`duelEnd`, 예약 실행의 뒤처리 `sweepDuels`. 계산은 `src/shared/duel.ts` |
| `src/stock.ts` | 거래소: 가격 굴리기 `stockRoll`, 사고팔기 `stockTrade`. 식은 `src/shared/stock.ts` |
| `src/poker.ts` | 인디언 포커: `pokerOpen`·`pokerJoin`·`pokerAct`, 예약 실행의 뒤처리 `sweepPoker`. 계산은 `src/shared/poker.ts` |
| `src/derby.ts` | 경마공원: 마권 사기 `derbyBuy`, 결과 뽑기 `derbyDraw`, 환급 `derbySettle`. 계산은 `src/shared/derby/*` |
| `src/derbydata.ts` | **만든 파일**(`node tools/gen-derby.mjs`). 경마의 착순표·시나리오를 미리 계산해 둔 것: 그 자리에서 계산하면 요청 하나의 계산 시간 한도를 넘는다. 경마 계산을 고치면 다시 만든다(시험이 코드와 같은지 본다) |
| `src/chat.ts` | 채팅 지우기: `chatDelete`. 설계는 `src/shared/erase.ts` |
| `src/king.ts` | 강태공: 밤 12시(한국 시각)가 지나면 하루에 한 번 모두의 도감을 세서 낚시 누적 1등의 보관함에 칭호를 넣고 전 사람의 것을 내린다. 1등은 `fish/king` 에 적는다. 설계는 `src/shared/fishtitle.ts` |
| `src/auto.ts` | 자동 낚시·자동 채집을 1시간까지 채우기: `autoFill`. 모자란 분만큼만 값을 받는다. 계산은 `src/shared/shop.ts` 의 `autoFill…` |
| `src/bday.ts` | 생일 파티: 등록 `bdaySet`(한 번만), 공개 켜고 끄기 `bdayShow`(언제든), 축하 글 `bdayWish`·`bdayDrop`, 촛불 끄기와 선물 `bdayBlow`, 밤 12시가 지나면 하루에 한 번 파티 열기 `openBirthdays`(놓쳤으면 본인의 화면이 `bdayOpen`). 설계는 `src/shared/birthday.ts` |
| `src/mission.ts` | 일일·주간 미션의 보상 `missionDone`, 모아 둔 룰렛 돌리기 `bonusSpin`. 몇 개를 했는지는 화면이 세고, 여기서는 오늘의 미션인지·아직 안 받았는지·얼마인지를 본다. 받은 기록은 `srv/u/{uid}/mi`. 목록과 설계는 `src/shared/mission.ts` |
| `src/first.ts` | 첫걸음(처음 온 사람 안내)의 보상 `firstStep`. 받은 기록은 `srv/u/{uid}/st`. 설계는 `src/shared/first.ts` |
| `src/tidy.ts` | 밤 12시가 지나면 하루에 한 번, 없어진 사람의 서버 전용 기록(`srv/u/{uid}`)을 치운다(화면은 이 자리를 지울 수 없다) |
| `src/mega.ts` | 확성기: `megaShout`. 값을 빼고 방송 자리 `srv/pub/mega` 를 고친다. 설계와 대사 목록은 `src/shared/mega.ts` |
| `src/coins.ts` | 코인을 빼고(조건부 쓰기) 주는(더하기) 공용 조각 |
| `src/cache.ts` | 자주 안 바뀌는 설정값을 60초 기억하기 |
| `src/gate.ts` | 승인·이용 시간 검사(승인된 사람과 이용 시간 설정은 60초 기억한다). 판정 함수와 쉬는 시간·공휴일 목록은 화면과 같은 파일(`src/shared/hours.ts`, `hours.json`, `holidays.json`)을 쓴다 |
| `src/idtoken.ts` | Firebase 로그인 증명서 확인 |
| `src/google.ts` | 서비스 계정 열쇠로 구글 액세스 토큰 받기 |
| `src/rtdb.ts` | Realtime Database 읽기·쓰기(REST). 조건부 쓰기 `cas()` |
| `src/cron.ts` | 5분마다 도는 일: 가입 신청 알림, 화면이 끝내지 못한 내기·포커 판의 뒤처리, 밤 12시의 강태공 정하기·생일 파티 열기·없어진 사람의 기록 치우기, 돌았다는 표시 |
| `src/signup.ts` | 가입 신청 알림의 판단 (`tools/signup-notify.mjs` 도 같은 파일을 쓴다) |
| `src/env.ts`, `src/wire.ts` | 설정 읽기, 바깥과 닿는 부분 |
| `wrangler.jsonc` | Cloudflare 설정 (이름, 예약 실행, 도는 곳) |

화면 쪽에서 부르는 코드는 `src/firebase/server.ts` 의 `callServer(액션, 값)` 입니다.

## 지금 있는 액션

| 액션 | 하는 일 |
|---|---|
| `ping` | 연결 확인 |
| `selftest` | 관리자 전용. DB 읽기·쓰기 확인 |
| `slotPlay` | 슬롯·홀짝 한 판. 보낸 값 `{ k: 's' 슬롯 또는 'o' 홀짝, b: 건 돈, p: 홀짝에서 고른 쪽 }`, 돌려주는 값 `{ r: 결과를 정한 값, win: 받은 돈, jp: 잭팟인가 }` |
| `duelOpen` · `duelAnswer` · `duelFish` · `duelEnd` | 1:1 내기 신청(판돈 빼기) · 수락/거절(주사위는 여기서 승패와 정산) · 낚시 내기의 내 최고 기록 · 끝났으면 정산 |
| `stockRoll` · `stockTrade` | 거래소 가격 굴리기(5분이 지난 종목만, 난수로) · 사기/팔기 `{ y: 종목, s: 'b' 사기 또는 's' 팔기, n: 수량, i: 하락 상품이면 true }` |
| `pokerOpen` · `pokerJoin` · `pokerAct` | 포커 판 열기 · 참가(카드 두 장을 여기서 나눈다) · 판에서 하는 일 `{ h: 판, k: 'cancel'·'fold'·'call'·'raise'·'time', by: 레이즈 폭 }`. 판이 끝나는 순간 두 사람의 몫을 준다 |
| `derbyBuy` · `derbyDraw` · `derbySettle` | 마권 사기 `{ n: 경주, lines: [{ t, s1, s2, a }] }` · 마감이 지난 경주의 결과 뽑기 · 결승이 지난 경주의 내 마권 환급 |
| `chatDelete` | 채팅 지우기 `{ k: 글의 열쇠 }`. 내가 보낸 글과 귓속말, 관리자는 모두에게 보이는 남의 글도. 글을 없애고 "지웠다는 표시"를 같은 목록에 남긴다 |
| `megaShout` | 확성기로 외치기 `{ l: 대사 번호, v: 목소리 번호 }`(0부터). 한 사람 10분에 한 번. 돌려주는 값 `{ at: 방송한 서버 시각 }` |
| `missionDone` · `bonusSpin` | 미션 하나를 끝냈다 `{ id: 미션, d: 화면이 본 날짜 번호 }` → `{ ids: 이번에 끝난 것들 }`(같이 끝난 주간 미션 포함) · 모아 둔 룰렛 한 번 `{}` → `{ i: 멈출 칸, v: 받은 와 }` |
| `firstStep` | 첫걸음(2단계 "장비 갖추기" 포함)의 한 가지를 끝냈다 `{ s: 할 일 }` → `{ c: 받은 와, fin: 그 단계를 다 끝냈나 }`. 처음 온 사람만, 한 번씩 |

서버 도우미만 쓰는 색인(규칙에 없는 경로): `ops/duel/open`·`done`, `ops/poker/open`·`done`. 예약 실행이 이것을 보고 둘 다 나가 버린 내기·포커 판을 끝내고, 끝난 지 하루 지난 것을 지운다.

## 액션을 더할 때 지킬 것

- **화면이 보낸 값을 믿지 않는다.** `c.body` 는 쓰기 전에 모양과 범위를 확인한다. 값이 경로에 들어가면 `rtdb.ts` 가 못 쓰는 글자를 막지만, uid 같은 것은 `c.uid`(증명서에서 나온 값)를 쓴다.
- **보안 규칙이 지켜 주지 않는다.** 관리자 권한의 쓰기는 규칙을 거치지 않는다. 규칙이 하던 검사(가졌는가, 충분한가, 시간이 됐는가)를 액션이 전부 한다.
- **응답 뒤로 미룰 수 있는 것.** 집계처럼 실패해도 되는 쓰기는 `c.defer()` 에 넘기면 응답을 보낸 뒤에 한다. 코인처럼 결과를 정하는 쓰기는 미루지 않는다.
- **동시에 온 요청.** "읽고 → 계산하고 → 쓰는" 사이에 값이 바뀌면 안 되는 곳(코인 등)은 `c.db.cas()` 로 쓴다. 조건부 쓰기는 한 경로에만 된다: 값이 걸린 경로 하나를 먼저 확정하고, 나머지는 그 뒤에 `c.db.update()` 로 한 번에 적는다. 뒤의 쓰기가 실패하면 앞의 것을 되돌린다.
- **지갑에 새 칸을 만들지 않는다.** 지갑(`wallet/{uid}`)은 규칙이 모르는 칸을 막아서, 칸이 생기면 그 사람의 구매·강화가 전부 거부된다. 코인(`c`, `e`)을 더하고 빼는 것은 된다. 새 콘텐츠의 데이터는 서버 전용 경로에 둔다(아래).
- **요청 수를 아낀다.** DB 요청 하나하나가 Firebase 다운로드 한도(월 10GB)에 든다. 꼭 필요한 것만 좁은 경로로 읽고, 여러 경로는 `update()` 한 번으로 쓴다.
- **자주 일어나는 일은 맡지 않는다.** 걷기·채팅·낚시처럼 초 단위로 일어나는 일은 전처럼 보안 규칙으로 한다. 한 번에 0.몇 초가 걸리고, 무료 플랜은 하루 10만 요청까지다(넘으면 그날은 멈춘다).
- **기록에 사람을 남기지 않는다.** uid·닉네임·주소·열쇠를 `console.log` 로 찍지 않는다. 오류는 우리가 만든 글만 찍는다(`wire.ts safeMessage`).
- **옛 화면이 깨지지 않게.** 서버 도우미가 화면보다 먼저 배포된다. 열려 있던 옛 화면이 부르는 액션은 그대로 돌아야 한다. 액션의 뜻을 바꿔야 하면 새 이름으로 만든다.

### 서버 전용 경로

새 콘텐츠의 데이터를 화면이 읽으려면 읽기 규칙이 하나는 있어야 합니다. 콘텐츠마다 규칙을 만들지 않게, 두 자리를 한 번만 넣어 두었습니다(합쳐 1KB. `srv/pub` 은 2026-12-23, `srv/u` 는 2026-12-30).

- `srv/pub/...` 승인된 사람 누구나 읽는다. 쓰기 규칙 없음(서버 도우미만 쓴다)
- `srv/u/{uid}/...` 그 사람만 읽는다. 쓰기 규칙 없음

지금 쓰는 `ops/...` 는 규칙에 없는 경로라 화면이 읽지도 쓰지도 못합니다(가입 알림의 상태, 예약 실행 표시, 연결 확인).

## 로컬에서 돌려 보기

Cloudflare 계정 없이 됩니다.

```bash
npm test                 # 가짜 구글·Firebase·디스코드로 도는 시험 (tests/worker.test.mjs)
npm run test:worker      # 진짜 에뮬레이터(로그인 + DB)에 붙여 보는 시험 (tests/worker-e2e.test.mjs)
```

진짜 Workers 실행 환경(이 PC 에서 도는 로컬 판)에서 돌리려면:

```bash
cp worker/.dev.vars.example worker/.dev.vars
firebase emulators:start --only auth,database --project demo-mawaverse   # 창 1
npx wrangler@4 dev --config worker/wrangler.jsonc --port 8787             # 창 2
WORKER_URL=http://127.0.0.1:8787 node tests/worker-e2e.test.mjs           # 창 3
```

화면까지 이어서 보려면 `.env.development.local` 에 `VITE_USE_EMULATOR=1` 을 두고 `npm run dev` 를 띄웁니다. 에뮬레이터 모드의 화면은 `http://127.0.0.1:8787` 을 부릅니다.

`.dev.vars` 의 `FIREBASE_DATABASE_EMULATOR_HOST` 가 에뮬레이터 모드를 켭니다. 이 모드에서는 로그인 증명서의 서명을 확인하지 않으므로(에뮬레이터의 증명서에는 서명이 없습니다) 이 PC 주소만 받고, DB 도 그 주소로만 갑니다. **배포되는 설정에는 절대 넣지 않습니다**(시험이 봅니다).

## 배포

`main` 에 push 하면 게임과 함께 올라갑니다([.github/workflows/deploy.yml](../.github/workflows/deploy.yml)). 화면보다 먼저 올립니다. 아래 GitHub Secrets 가 없으면 이 단계만 건너뜁니다(게임 배포는 그대로 됩니다).

| Secret | 값 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare 배포용 토큰 ("Edit Cloudflare Workers" 권한) |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 계정 ID |
| `WORKER_FIREBASE_SA` | 서버 도우미 전용 서비스 계정 열쇠(JSON 파일 내용 전체). 역할은 **Firebase Realtime Database Admin** 과 **Firebase Authentication Admin** 둘만 (뒤의 것은 관리자 페이지의 비밀번호 초기화 `adminSetPassword` 에 쓴다. 없으면 그 기능만 `perm` 으로 거절된다) |
| `DISCORD_WEBHOOK_URL` | 가입 신청 알림(선택). 전부터 쓰던 것 |
| `VITE_SERVER_URL` | 배포된 서버 도우미의 주소. 화면이 부를 때 쓴다(첫 배포 뒤에 넣는다) |

값은 배포할 때 `tools/worker-secrets.mjs` 가 파일로 만들어 `wrangler deploy --secrets-file` 로 함께 올립니다. 저장소와 `wrangler.jsonc` 에는 값이 없습니다.

처음 한 번, Cloudflare 대시보드의 **Workers & Pages** 에서 workers.dev 주소의 이름(서브도메인)을 정해 둬야 합니다. 이 이름은 공개되는 주소에 들어가므로 이메일 아이디 같은 것으로 두지 않습니다.

배포 뒤 확인:

- `https://{주소}/health` 가 `{"ok":true,...}` 로 답한다.
- 5분 안에 DB 의 `ops/worker/cron` 에 돈 시각이 적힌다(관리자 권한으로만 읽힌다). 열쇠의 권한이 틀리면 여기가 비어 있고 Cloudflare 의 기록에 "DB 쓰기 실패"가 남는다.

## 한도와 알려 둔 것

- Cloudflare 무료 플랜: 하루 10만 요청, 요청 하나에 계산 시간 0.01초(바깥 응답을 기다리는 시간은 세지 않는다), 예약 실행은 1분 간격까지.
- 주소가 공개돼 있어서 누가 요청을 쏟아부으면 하루 한도가 찰 수 있다. 그날은 서버 도우미를 거치는 콘텐츠가 멈춘다(걷기·낚시 등 규칙으로 도는 것은 그대로).
- 서버 도우미가 멈추면 이 폴더의 액션을 쓰는 콘텐츠만 멈춘다. 데이터는 Firebase 에 있어 없어지지 않는다.
- 구글 액세스 토큰은 실행 환경이 살아 있는 동안만 기억한다. 한가할 때의 첫 요청은 토큰을 새로 받느라 조금 더 걸린다.
- 사람마다 요청 횟수를 제한하는 장치는 슬롯·홀짝의 1초 간격뿐이다(실행 환경의 메모리에 두어서, 실행 환경이 여럿이면 서로 모른다). 자주 불릴 수 있는 액션을 만들 때 같이 넣는다.
- 승인을 거두거나 이용 시간 차단을 켠 것은 서버 도우미에 최대 1분 늦게 닿는다(60초 기억).
