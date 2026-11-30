// 마피아 (어몽어스식, 2026-11-09). 방 없이 맵 전체에서 한다. 서버 코드가 없어 방장 클라이언트가 진행(역할 배정·단계 전환·결과 계산)을 맡고,
// 방장이 접속을 끊으면 남은 참가자 중 uid 가 가장 앞선 사람이 이어받는다(규칙: 방장이 접속 노드에 없으면 아무나 game 을 쓸 수 있다).
// 역할은 mafia/roles/{uid} 에 따로 두어 본인만 읽는다(규칙). 방장 브라우저가 무작위로 정해 쓰므로 코드를 뜯는 방장은 엿볼 수 있다 — 사용자가 감수하기로 함.
export const MAFIA_MIN = 5;
export const MAFIA_MAX = 10;
export const TASKS_PER_PLAYER = 4;       // 2026-11-10: 미션 자리를 맵 전체로 흩뿌리며 3 → 4 (이동이 늘어 마피아에게 기회가 생긴다)
export const TASK_HOLD_MS = 5000;        // 미션: F 를 5초 버티기 (사용자 지정)
export const KILL_RANGE = 1;             // 킬: 바로 옆(대각선 포함)
export const KILL_CD_MS = 30000;
export const MEET_DISCUSS_MS = 90000;    // 회의: 토론
export const MEET_VOTE_MS = 30000;       // 회의: 투표 (토론 중에도 투표할 수 있고, 투표 시간이 끝나거나 모두 투표하면 집계)
export const MEET_HURRY_MS = 10000;      // 투표 마감 초읽기: 마지막 10초는 붉은 글자·깜빡임·삑 소리 (2026-11-29 요청. 화면만 쓴다)
export const MEET_RESULT_MS = 6000;      // 결과 표시
export const GAME_MAX_MS = 15 * 60 * 1000; // 15분 넘으면 시민 승
export const END_SHOW_MS = 12000;        // 종료 화면 뒤 게임 노드 정리
export const WIN_COINS = 50;
// 게임 중의 살아 있는 참가자에게 거는 시야 한도. 보이는 칸 수: 가로로 긴 화면(PC)은 가로 20 · 세로 12, 세로로 긴 화면(폰)은 가로 12 · 세로 24.
// 2026-11-28 건의(브라우저 배율을 줄이면 맵 전체가 보였다)로 30 · 17 을 걸었고, 2026-11-29 에 좁혔다 (저장소 주인: PC 는 시야가 넓어 마피아가 너무 어렵다.
// FHD 100% 가 30×15칸, 세로로 든 폰이 10×18칸이라 PC 가 2.5배 넓게 봤다). 지금은 PC 가 20×10칸 안팎이라 폰과 넓이가 비슷하다.
// 폰은 걸리지 않게 세로 한도를 따로 둔다 (키 큰 폰 화면은 세로로 22칸까지 본다). 계산은 game/engine.ts viewScale
export const MAFIA_VIEW = { long: 20, short: 12, tall: 24 } as const;
export const GHOST_CHAT_KEEP = 60;

export const mafiaCountFor = (players: number): number => (players >= 7 ? 2 : 1);

export type MafiaPhase = 'lobby' | 'play' | 'end';
export type Role = 'm' | 'c';
export interface MafiaPlayer { n: string; a: string; alive: boolean; j: number }
export interface MafiaBody { x: number; y: number; a: string; n: string; at: number }
// result.r: 추방된 사람의 직업 (2026-11-30 건의: 투표로 죽으면 직업 공개. 방장이 결과와 같이 적는다. 옛 화면이 방장이면 없다)
export interface MafiaMeet { by: string; kind: 'report' | 'button'; body?: string | null; at: number; votes?: Record<string, string>; result?: { out: string | null; tie: boolean; at: number; counts?: Record<string, number>; r?: Role | null } | null }
export interface MafiaGame {
  st: MafiaPhase;
  host: string;
  at: number;                                  // 단계 시작 시각 (play 시작 = 게임 시작)
  n?: number;                                  // 회의 횟수
  players: Record<string, MafiaPlayer>;
  tasks?: Record<string, Record<string, boolean>>; // uid → 미션 id → 완료
  bodies?: Record<string, MafiaBody> | null;   // 시체 (피해자 uid)
  meet?: MafiaMeet | null;
  used?: Record<string, true> | null;          // 긴급 소집 사용
  end?: { win: Role; reason: string; at: number; m?: Record<string, true> | null } | null; // m: 마피아였던 사람들 (2026-11-30 건의: 끝나면 공개. 방장이 끝내는 쓰기에 같이 적는다)
}
// 직업을 아는 범위 (2026-11-30 건의 넷. 화면은 game/mafia.ts knowsMafia 하나로 판정한다):
//  · 살아 있는 시민·구경꾼: 아무도 모른다 (추방된 사람의 직업만 회의 결과에서 본다: meet.result.r)
//  · 마피아: 동료를 안다 (규칙: 마피아는 mafia/roles/{남} 을 읽는다. 2026-11-20)
//  · 유령: 전원의 직업을 본다 (규칙: 죽은 참가자는 mafia/roles 를 읽는다). 그 대신 게임 중에는 살아 있는 참가자에게 귓속말을 못 보낸다 (화면이 막는다)
//  · 끝난 판: 모두에게 공개 (game.end.m)
// 게임이 시작되면 내 직업(마피아면 동료도)을 화면 가운데에 알린다. 시작한 지 이 시간이 넘은 판에 들어온 화면에는 알리지 않는다
export const START_NOTE_MS = 20000;

// 미션 자리 (2026-11-10 개편): 라이브 맵(maps/custom1, 60×40)의 좌표 at 에 그 오브젝트가 있으면 거기, 아니면(맵이 바뀜) 그 오브젝트가 처음 나오는 칸. 옆에서 F 5초.
// 오브젝트 id 는 game/map.ts 의 O 와 같다. 예전엔 "처음 나오는 칸"만 써서 10개 중 5개가 라운지 한 줄에 몰렸다 → 라운지 2 · 광장 2 · 공원 3 · 커피 거리 3 · 정원 2 로 흩뿌림.
// 게시판 미션은 뺐다: 게시판은 긴급 소집 버튼이 됐다 (분수에서 소집하던 때는 분수 미션을 할 수 없었다)
export interface TaskDef { id: string; obj: number; at?: [number, number]; name: string; verb: string }
export const TASK_DEFS: TaskDef[] = [
  { id: 'vending', obj: 23, at: [4, 16], name: '자판기', verb: '자판기 채우기' },        // 라운지 서쪽
  { id: 'shelf', obj: 21, at: [15, 16], name: '책장', verb: '책 정리' },               // 라운지 동쪽
  { id: 'fountain', obj: 14, at: [29, 22], name: '분수', verb: '분수 동전 줍기' },      // 중앙 광장
  { id: 'arcade', obj: 33, at: [37, 15], name: '오락기', verb: '오락기 수리' },         // 광장 북동
  { id: 'sign', obj: 18, at: [45, 20], name: '표지판', verb: '표지판 닦기' },           // 공원 (낚시 기록 표지판)
  { id: 'flower', obj: 24, at: [56, 14], name: '화단', verb: '화단 물 주기' },          // 공원 북동 구석
  { id: 'stump', obj: 28, at: [48, 28], name: '그루터기', verb: '그루터기 다듬기' },    // 공원 남쪽
  { id: 'lamp', obj: 10, at: [3, 9], name: '가로등', verb: '가로등 전구 갈기' },        // 커피 거리 서쪽 끝
  { id: 'pot', obj: 12, at: [57, 9], name: '화분', verb: '화분 물 주기' },              // 커피 거리 동쪽 끝
  { id: 'bench', obj: 4, at: [30, 9], name: '벤치', verb: '벤치 닦기' },                // 커피 거리 가운데
  { id: 'umbrella', obj: 32, at: [24, 31], name: '파라솔', verb: '파라솔 펴기' },       // 정원 서쪽
  { id: 'table', obj: 30, at: [35, 32], name: '둥근 탁자', verb: '탁자 닦기' },         // 정원 동쪽
];
// 오브젝트의 발자국(칸 수): 분수는 2×2 (좌상 칸이 미션 자리). 테두리 표시용
export const TASK_FOOTPRINT: Record<number, [number, number]> = { 14: [2, 2] };
// 긴급 소집: 게시판(zone kind 'board') 옆에서 F (1인 1회). 2026-11-10 분수 → 게시판

// 전체 미션 진행도
export function taskProgress(g: MafiaGame): { done: number; total: number } {
  let done = 0, total = 0;
  for (const t of Object.values(g.tasks || {})) for (const v of Object.values(t)) { total++; if (v) done++; }
  return { done, total };
}
export function aliveCount(g: MafiaGame, roles?: Record<string, Role>): { alive: number; mafia: number; citizens: number } {
  let alive = 0, mafia = 0;
  for (const [uid, p] of Object.entries(g.players || {})) { if (!p.alive) continue; alive++; if (roles?.[uid] === 'm') mafia++; }
  return { alive, mafia, citizens: alive - mafia };
}
// 투표 집계: 과반(산 사람 기준)이면 추방, 아니면 없음. 'skip' 은 기권
export function tallyVotes(votes: Record<string, string>, aliveN: number): { out: string | null; tie: boolean; counts: Record<string, number> } {
  const counts: Record<string, number> = {};
  for (const v of Object.values(votes)) counts[v] = (counts[v] || 0) + 1;
  let best: string | null = null, bestN = 0, tie = false;
  for (const [k, n] of Object.entries(counts)) {
    if (k === 'skip') continue;
    if (n > bestN) { best = k; bestN = n; tie = false; } else if (n === bestN) tie = true;
  }
  if (!best || tie || bestN * 2 <= aliveN) return { out: null, tie, counts };
  return { out: best, tie: false, counts };
}
// 회의를 지금 집계해도 되나 (시간이 끝난 것은 부르는 쪽이 본다): 산 사람이 모두 투표했거나, 한 사람에게 과반이 모였다.
// 과반이면 남은 표와 남은 시간을 기다리지 않는다 (2026-11-28 건의. 표는 바꿀 수 없어서 기다려도 결과가 같다)
export function meetDecided(votes: Record<string, string>, alive: string[]): boolean {
  return alive.every((u) => votes[u] !== undefined) || tallyVotes(votes, alive.length).out !== null;
}
// 미션·불 자리 옆에 서 있나 (대각선 포함 한 칸). 여러 칸을 차지하는 오브젝트(분수 2×2)는 그 둘레 어디서든 된다.
// 전에는 왼쪽 위 칸에서만 재서 분수 둘레 12칸 가운데 5칸에서만 F 가 먹었다 (2026-11-28 제보: "F 가 안 눌린다")
export function nearTaskSpot(px: number, py: number, x: number, y: number, obj: number): boolean {
  const [fw, fh] = TASK_FOOTPRINT[obj] || [1, 1];
  const dx = px < x ? x - px : px > x + fw - 1 ? px - (x + fw - 1) : 0;
  const dy = py < y ? y - py : py > y + fh - 1 ? py - (y + fh - 1) : 0;
  return Math.max(dx, dy) === 1;
}

// ---- 사보타지 (2026-11-20, 건의 + 사용자 결정). mafia/sab = { k, at, a?, b?, x? } 한 줄 ----
// k 1 안개: 마피아가 걸면 fogMs(참가 인원) 동안 살아 있는 시민의 화면이 캐릭터 둘레만 보인다 (야외라 "정전"이 아니라 안개).
// k 2 불: 맵에서 멀리 떨어진 두 곳(firePair)에 불이 난다. 살아 있는 사람이 각 자리 옆에서 F 를 FIRE_HOLD_MS 동안 누르면 꺼지고(a·b),
//         FIRE_MS 안에 두 곳을 다 끄지 못하면 마피아가 이긴다 (방장 화면이 판정). 불이 난 동안에는 긴급 소집을 못 한다.
// 회의가 열리면 풀린다(x: 회의를 여는 쓰기가 같이 적는다). 지우지 않고 표시만 하는 것은 다시 쓰기까지의 대기(at 기준)를 남기려는 것이다.
// 다시 쓰기: 안개 뒤 FOG_CD_MS, 불 뒤 FIRE_CD_MS (걸린 시각부터). 불은 게임 시작 FIRE_AFTER_MS 뒤부터. 규칙(mafia/sab)에 같은 숫자가 글자로 들어 있다.
// 누가 걸었는지는 적지 않는다 (적으면 화면을 고친 시민이 마피아를 알아낸다).
// 안개 시간 = 참가 인원 × 3초 (2026-11-28 건의 + 저장소 주인 결정: 인원에 비해 길다. 5명 15초 … 10명 30초. 전에는 인원과 상관없이 30초였다).
// 참가 인원은 죽은 사람도 센다 (게임 동안 바뀌지 않아 모든 화면이 같은 값을 낸다). 규칙에는 이 시간이 없다 (다시 쓰기까지의 대기만 있다)
export const FOG_MS_PER_PLAYER = 3000;
export const fogMs = (players: number): number => Math.min(MAFIA_MAX, Math.max(MAFIA_MIN, Math.floor(players) || MAFIA_MIN)) * FOG_MS_PER_PLAYER;
export const FOG_CD_MS = 60000;
export const FOG_RADIUS = 2.6;           // 안개 속에서 보이는 반지름 (칸)
export const FIRE_MS = 60000;
export const FIRE_CD_MS = 90000;
export const FIRE_HOLD_MS = 3000;
export const FIRE_AFTER_MS = 60000;
export const FIRE_GRACE_MS = 1500;       // 방장이 "못 껐다"로 판정하기 전에 두는 여유 (마지막 순간에 끈 쓰기가 도착할 시간)
export interface MafiaSab { k: number; at: number; a?: boolean | null; b?: boolean | null; x?: boolean | null }
// 불이 나는 두 자리 (미션 자리 id 의 짝. 서로 맵의 반대쪽). 걸린 시각으로 고른다: 모두 같은 자리를 본다
export const FIRE_PAIRS: readonly (readonly [string, string])[] = [['vending', 'flower'], ['lamp', 'stump'], ['shelf', 'pot'], ['umbrella', 'bench']];
export function firePair(at: number): readonly [string, string] { return FIRE_PAIRS[Math.abs(Math.floor(at)) % FIRE_PAIRS.length]; }
export const sabCooldownMs = (k: number): number => (k === 2 ? FIRE_CD_MS : FOG_CD_MS);
// 지금 걸려 있는 사보타지: 'lost' = 불을 제때 못 껐다 (방장이 마피아 승리로 끝낸다)
export function sabState(s: MafiaSab | null | undefined, now: number, players: number = MAFIA_MAX): 'none' | 'fog' | 'fire' | 'lost' {
  if (!s || s.x) return 'none';
  if (s.k === 1) return now - s.at < fogMs(players) ? 'fog' : 'none';
  if (s.k !== 2 || (s.a && s.b)) return 'none';
  return now - s.at < FIRE_MS ? 'fire' : 'lost';
}
