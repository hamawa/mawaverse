// 날라차기: 보통 밀치기 대신 장비로 고르는 돌진 공격의 순수 계산. 화면·DB 와 무관하다.
// 발동한 사람이 앞으로 최대 KICK_TRAVEL_MAX 칸 달려 첫 상대 바로 앞에서 멈추고, 상대는 막히지 않은 칸을 따라 최대 KICK_PUSH_MAX 칸 날아간다.
// 정면으로 맞았을 때만 맞은 자리 둘레(KICK_WAVE_RADIUS 칸 안)의 다른 사람이 충격파로 최대 KICK_WAVE_PUSH 칸 밀린다. 달리기만 하고 빗나가면 아무도 안 밀린다.
// 날아가는 길에 빈 의자가 있으면 거기 앉아서 멈춘다 (flight).
// 방어 판정은 이 계산 밖(연결 쪽)의 일이다. 벽·점유·건드릴 수 없는 사람은 모두 'blocked' 로 넘긴다.

export const KICK_TRAVEL_MAX = 3;
export const KICK_PUSH_MAX = 7;
export const KICK_WAVE_RADIUS = 2;   // 맞은 칸에서 이 칸 안(가로·세로 모두)의 사람이 충격파를 받는다
export const KICK_WAVE_PUSH = 2;     // 충격파로 밀리는 최대 칸 수
export const KICK_WAVE_MAX = 6;      // 한 번의 발동이 충격파를 보낼 수 있는 사람 수. 규칙 farms/$uid/k/w 의 칸 수(0~5)와 같아야 한다
// 발동 한 번에 농사 포인트에서 차감하는 값. 얻는 값이 아니다. 규칙 farms/$uid/k 의 5 와 같아야 한다.
// 드는 것은 이것뿐이다 (2026-12-03 저장소 주인 결정: 처음에는 어둠의 빠따 가격만큼의 코인(3,000)도 같이 냈다. 장풍과 견줘 효과에 비해 비쌌다).
// 화면은 앞에 찰 사람이 있을 때만 이 값을 낸다 (같은 날: 아무도 없으면 값 없이 달리기만 한다. 서버에는 보통 걸음과 동작만 간다. 전에는 빗나가도 값을 냈다).
// 규칙은 빗나간 발동(표식의 u 가 '-')도 전처럼 받는다: 지금 화면은 그 쓰기를 보내지 않는다
export const KICK_SPEND_POINTS = 5;
export const KICK_LAND_WAIT_MS = 1500; // 맞는 쪽이 보낸 사람이 바로 옆에 올 때까지 기다리는 시간
export const KICK_WAVE_WAIT_MS = 2500; // 충격파를 받는 쪽이 맞은 사람이 날아간 것을 볼 때까지 기다리는 시간
export const KICK_NO_TARGET = '-'; // 빗나간 발동의 k.u
export const KICK_EMOTE = 16;      // 남들에게도 불꽃으로 보이는 동작 (render.ts: 발밑 'fire' 알갱이 + kickFlames 꼬리)
export const KICK_FLAME_MS = 600;  // 불꽃이 나는 시간 (달리는 동안과 도착 직후)

// open: 지나갈 수 있는 빈 칸. enemy: 건드릴 수 있는 사람. blocked: 벽·다른 점유·눈덩이·모닥불, 그리고 카지노 안·벽돌집 안처럼 건드릴 수 없는 사람
export type KickTile = 'open' | 'enemy' | 'blocked';
export type KickProbe = (x: number, y: number) => KickTile;

export type KickOutcome = 'blocked' | 'miss' | 'hit';

export interface KickPlan {
  outcome: KickOutcome;
  travel: number;
  path: [number, number][];
  target: [number, number] | null;
}

// 지금 날라차기를 낼 수 없는 까닭. 포인트를 내기 전과, 낸 뒤 달리기 직전에 같은 식으로 본다.
// room·home 은 밀치기와 같은 안내가 따로 있고, busy 는 말없이 무시한다 (이동 중·스턴·마피아 회의로 멈춤·입력 잠김·맵 이동 중·이동 금지)
export interface KickState { inputEnabled: boolean; switching: boolean; moving: boolean; locked: boolean; stunned: boolean; mafiaFrozen: boolean; inRoom: boolean; homeSafe: boolean }
export type KickBlock = 'room' | 'home' | 'busy';
export function kickBlock(s: KickState): KickBlock | null {
  if (s.inRoom) return 'room';
  if (s.homeSafe) return 'home';
  return !s.inputEnabled || s.switching || s.moving || s.locked || s.stunned || s.mafiaFrozen ? 'busy' : null;
}

// 맞거나 밀린 사람이 날아가는 길 (받는 쪽 화면이 자기 맵으로 계산한다). 막히지 않은 칸을 max 칸까지 가고, 가는 길에 빈 의자를 만나면
// 거기 앉아서 멈춘다 (2026-12-22, v105, 저장소 주인 요청: "7칸 날아가다가 중간에 의자 있으면 딱 앉으면 얼마나 웃기겠니". 장풍과 같다).
// 차는 쪽의 겨냥(planKick)에서는 의자가 전처럼 벽과 같다: 달리다가 앉지는 않는다
export type FlyTile = 'open' | 'seat' | 'blocked';
export type FlyProbe = (x: number, y: number) => FlyTile;
export interface Flight { dist: number; seat: boolean } // dist: 날아가는 칸 수 (앉으면 의자 칸까지)
export function flight(x: number, y: number, dx: number, dy: number, max: number, probe: FlyProbe): Flight {
  let dist = 0;
  while (dist < max) {
    const t = probe(x + dx * (dist + 1), y + dy * (dist + 1));
    if (t === 'blocked') break;
    dist++;
    if (t === 'seat') return { dist, seat: true };
  }
  return { dist, seat: false };
}

// 발동 계산. 첫 상대 앞에서 멈춘다. 아무도 못 만나면 3칸(또는 벽 앞)까지 달리고 빗나간다.
// 한 칸도 못 가고 바로 앞에 상대도 없으면 'blocked'(화면이 알리고 만다), 달릴 수는 있는데 상대가 없으면 'miss'(값 없이 달리기만 한다: world.ts kickMiss. 2026-12-03).
export function planKick(x: number, y: number, dx: number, dy: number, probe: KickProbe): KickPlan {
  const path: [number, number][] = [];
  let target: [number, number] | null = null;
  for (let i = 1; i <= KICK_TRAVEL_MAX + 1; i++) {
    const tx = x + dx * i, ty = y + dy * i;
    const t = probe(tx, ty);
    if (t === 'enemy') { target = [tx, ty]; break; }
    if (t === 'blocked' || i > KICK_TRAVEL_MAX) break;
    path.push([tx, ty]);
  }
  const outcome: KickOutcome = target ? 'hit' : path.length ? 'miss' : 'blocked';
  return { outcome, travel: path.length, path, target };
}

// 맞은 사람이 날아가는 길
export function kickFlight(x: number, y: number, dx: number, dy: number, probe: FlyProbe): Flight {
  return flight(x, y, dx, dy, KICK_PUSH_MAX, probe);
}

// 맞은 칸 둘레의 충격파 대상 고르기. impact: 맞은 사람이 서 있던 칸, cands: 건드릴 수 있는 다른 사람들(맞은 사람·나 제외). 가까운 사람부터 최대 KICK_WAVE_MAX 명
export function inWaveReach(rx: number, ry: number): boolean { return (rx !== 0 || ry !== 0) && Math.max(Math.abs(rx), Math.abs(ry)) <= KICK_WAVE_RADIUS; }
export function kickWaveTargets(impact: [number, number], cands: { uid: string; x: number; y: number }[]): string[] {
  const d = (c: { x: number; y: number }) => Math.abs(c.x - impact[0]) + Math.abs(c.y - impact[1]);
  return cands.filter((c) => inWaveReach(c.x - impact[0], c.y - impact[1])).sort((a, b) => d(a) - d(b) || (a.uid < b.uid ? -1 : 1)).slice(0, KICK_WAVE_MAX).map((c) => c.uid);
}
// 충격파가 미는 방향: 맞은 칸에서 멀어지는 쪽 (rx,ry: 맞은 칸에서 본 내 자리). 가로세로가 같으면 날라차기 방향의 축
export function waveDir(rx: number, ry: number, kdx: number, kdy: number): [number, number] | null {
  if (rx === 0 && ry === 0) return null;
  const ax = Math.abs(rx), ay = Math.abs(ry);
  return (ax !== ay ? ax > ay : kdx !== 0) ? [Math.sign(rx), 0] : [0, Math.sign(ry)];
}
export function waveFlight(x: number, y: number, dx: number, dy: number, probe: FlyProbe): Flight {
  return flight(x, y, dx, dy, KICK_WAVE_PUSH, probe);
}
// 맞은 사람이 정말 날아갔나: (px,py) 가 맞은 칸 impact 에서 날라차기 방향으로 1~KICK_PUSH_MAX 칸 떨어진 줄 위에 있다.
// 충격파를 받는 쪽은 이것을 보고서야 밀린다 (갑옷·막힘으로 안 날아갔으면 충격파도 없다)
export function kickLanded(impact: [number, number], kdx: number, kdy: number, px: number, py: number): boolean {
  for (let d = 1; d <= KICK_PUSH_MAX; d++) if (px === impact[0] + kdx * d && py === impact[1] + kdy * d) return true;
  return false;
}
// 이 발동 하나의 동작 표식인가: 쓴 사람의 이모트(players/{uid}/e)가 날라차기(16)이고 시각 at 이 값을 낸 쓰기의 서버 시각 t 와 KICK_BIND_MS 안이다.
// 이모트는 원래 있는 접속 표시 칸이라 새 표식이 필요 없다. 충격파는 이 동작을 한 사람의 이벤트일 때만 받는다
export const KICK_BIND_MS = 2000;
export function kickEmoteMatches(e: { t?: number; at?: number } | null | undefined, t: number): boolean {
  return !!e && e.t === KICK_EMOTE && typeof e.at === 'number' && Math.abs(e.at - t) <= KICK_BIND_MS;
}
// ---- 남의 화면에서 날라차기로 여러 칸 움직인 것만 미끄러지게 한다 (다른 이동·순간이동은 그대로 건너뛴다) ----
// 달리는 사람: 날라차기 동작(이모트 16) 직후에 보고 있던 방향으로 2~KICK_TRAVEL_MAX 칸
export function kickDashSlide(fromX: number, fromY: number, toX: number, toY: number, dir: number, perTile: number): number {
  const v = DIR_V[dir];
  if (!v) return 0;
  const dist = Math.abs(toX - fromX) + Math.abs(toY - fromY);
  return dist > 1 && dist <= KICK_TRAVEL_MAX && toX === fromX + v[0] * dist && toY === fromY + v[1] * dist ? dist * perTile : 0;
}
// 맞은 사람과 충격파를 받는 사람: 지금 날라차기를 하고 있는 사람(cue)의 맞은 칸에서 떠난 사람만. 맞은 사람은 그 칸에서 날라차기 방향으로 2~KICK_PUSH_MAX 칸,
// 충격파를 받는 사람은 자기 자리에서 맞은 칸과 멀어지는 쪽으로 2칸 (KICK_WAVE_PUSH)
export interface KickCue { impact: [number, number]; dx: number; dy: number }
export function kickSlide(cues: KickCue[], fromX: number, fromY: number, toX: number, toY: number, perTile: number): number {
  const dist = Math.abs(toX - fromX) + Math.abs(toY - fromY);
  if ((fromX !== toX && fromY !== toY) || dist < 2) return 0;
  for (const c of cues) {
    if (fromX === c.impact[0] && fromY === c.impact[1]) { if (kickLanded(c.impact, c.dx, c.dy, toX, toY)) return dist * perTile; continue; }
    const rx = fromX - c.impact[0], ry = fromY - c.impact[1];
    const d = inWaveReach(rx, ry) ? waveDir(rx, ry, c.dx, c.dy) : null;
    if (d && dist <= KICK_WAVE_PUSH && toX === fromX + d[0] * dist && toY === fromY + d[1] * dist) return dist * perTile;
  }
  return 0;
}

// ---- 그림 (render.ts): 전용 그림 없이 몸을 앞으로 기울이고 뒤로 불꽃 꼬리를 그린다. elapsed: 날라차기 동작을 시작한 뒤 ms, dir: 0 아래 1 왼쪽 2 오른쪽 3 위 ----
const DIR_V: [number, number][] = [[0, 1], [-1, 0], [1, 0], [0, -1]];
export const KICK_LEAN_PX = 4;
// 달려나가는 몸의 쏠림 (px). 처음에 앞으로 쏠렸다가 불꽃이 반쯤 지나면 제자리로 돌아온다
export function kickLean(elapsed: number, dir: number): [number, number] {
  if (elapsed < 0 || elapsed >= KICK_FLAME_MS / 2) return [0, 0];
  const k = Math.sin((elapsed / (KICK_FLAME_MS / 2)) * Math.PI) * KICK_LEAN_PX, v = DIR_V[dir] || DIR_V[0];
  return [v[0] * k, v[1] * k];
}
export interface KickFlame { x: number; y: number; r: number; a: number; color: string }
const FLAME_COLORS = ['#fff3b0', '#ffd166', '#ff9a3c', '#ff7b2e', '#d9431c', '#8a2a0a'];
export const KICK_FLAME_BLOBS = FLAME_COLORS.length;
// 몸 가운데(발밑에서 위로 10px)를 원점으로 한 불꽃 덩어리들: 달리는 반대쪽으로 길게 늘어서고 시간이 갈수록 작고 옅어진다
export function kickFlames(elapsed: number, dir: number): KickFlame[] {
  if (elapsed < 0 || elapsed >= KICK_FLAME_MS) return [];
  const [vx, vy] = DIR_V[dir] || DIR_V[0], life = 1 - elapsed / KICK_FLAME_MS;
  return FLAME_COLORS.map((color, i) => {
    const back = 7 + i * 6, wobble = Math.sin(elapsed / 45 + i * 1.7) * (1 + i * 0.5);
    return { x: -vx * back - vy * wobble, y: -vy * back + vx * wobble, r: Math.max(1, (6 - i * 0.8) * (0.5 + 0.5 * life)), a: Math.max(0, (1 - i / (FLAME_COLORS.length + 1)) * life), color };
  });
}

// 발동 한 번의 쓰기 한 묶음 (모두 한 번에 받아들여지거나 한 번에 거부된다):
//  - 포인트 차감 farms/{me}/fp −5 (코인은 들지 않는다. 2026-12-03)
//  - 발동 표식 farms/{me}/k = { t: 서버 시각, u: 맞춘 사람 | '-', w?: { '0'..'5': 충격파 대상 uid } }
//  - 맞춘 사람의 push 이벤트 k=1, 충격파 대상마다 push 이벤트 k=2 (p: 맞춘 사람 uid, i: 그 대상이 적힌 표식 칸 번호 문자열 '0'..'5')
//  - bat: 방어 중인 사람을 찰 때 같이 쓰는 빠따 (1 빠따 · 2 어둠의 빠따). 맞춘 사람의 이벤트에만 b 로 싣는다 (충격파에는 싣지 않는다).
//    지갑의 빠따를 줄이는 쪽은 보내는 곳(net.ts kick 의 batCost)이 같은 쓰기에 얹는다: 규칙이 b 가 붙은 이벤트마다 그 칸이 줄었는지 본다
// 규칙이 이벤트를 표식의 같은 쓰기·그 표식에 적힌 사람에게만 받으므로, 낸 값 하나로는 정해진 사람들에게 한 번만 나간다 (이벤트만 따로·표식에 없는 사람에게 보내기는 거부).
// 충격파는 맞춘 사람이 있을 때만 싣는다. ts·spend 는 Firebase 의 serverTimestamp()·increment 를 넘긴다 (화면 밖에서 시험하려고 받는다): spend(-n) 은 n 만큼 줄이는 값
export function kickUpdate(me: string, target: { uid: string; dx: number; dy: number } | null, ts: unknown, spend: (n: number) => unknown, wave: string[] = [], bat: 0 | 1 | 2 = 0): Record<string, unknown> {
  const w = target ? [...new Set(wave.filter((u) => u !== target.uid && u !== me))].slice(0, KICK_WAVE_MAX) : [];
  const mark: Record<string, unknown> = { t: ts, u: target ? target.uid : KICK_NO_TARGET };
  if (w.length) mark.w = Object.fromEntries(w.map((u, i) => [String(i), u]));
  const upd: Record<string, unknown> = { [`farms/${me}/fp`]: spend(-KICK_SPEND_POINTS), [`farms/${me}/k`]: mark };
  if (target) {
    upd[`players/${target.uid}/push`] = { f: me, dx: target.dx, dy: target.dy, t: ts, k: 1, ...(bat ? { b: bat } : {}) };
    w.forEach((u, i) => { upd[`players/${u}/push`] = { f: me, dx: target.dx, dy: target.dy, t: ts, k: 2, p: target.uid, i: String(i) }; });
  }
  return upd;
}
