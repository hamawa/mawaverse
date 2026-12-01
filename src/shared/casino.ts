// 한 번에 거는 돈의 한도 (슬롯·홀짝, 1:1 내기의 기준). 관리자 설정 config/casinoMax 로 조정하고 규칙도 같은 기본값을 본다 (tools/gen-rules.cjs MAXBET).
// 이 파일과 설정 이름은 옛 5마리 경마(2026-11-09 ~ 11-24)에서 왔다. 그 경마의 진행·배당 코드와 규칙(casino 블록, 지갑의 cb·ch·ca·cr 갈래)은 2026-12-01 에 걷어 냈다:
//  판은 11-24 에 경마공원(shared/derby)으로 바뀌었고, 걷어 낸 날 라이브에 안 받은 배당이 0건이었다. 되살리지 말 것
export const BET_MIN = 100;
export const BET_STEP = 100;
export const BET_MAX_DEFAULT = 10000;     // 2026-11-10 1000 → 10000 (사용자 요청)
export const betMax = (cfgMax?: number | null): number => (typeof cfgMax === 'number' && cfgMax >= BET_MIN ? Math.floor(cfgMax / BET_STEP) * BET_STEP : BET_MAX_DEFAULT);
