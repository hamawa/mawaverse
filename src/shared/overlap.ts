// 글자가 캐릭터를 가리지 않게 자리를 정하는 판정 (2026-11-20 사용자 요청. 화면으로 확인한 것:
// 펫 이름이 바로 아래 칸에 선 주인의 얼굴을, 위 사람의 칭호+이름표가 아래 사람의 머리를, 남쪽을 볼 때의 "F 낚시" 안내가 내 캐릭터를 통째로 가렸다).
// 좌표는 타일 단위(걷는 중에는 보간된 값). 그리는 쪽(render.ts)이 쓴다:
//  - 펫 이름: 펫 바로 아래 칸에 누가 서 있으면 펫 아래가 아니라 위에 그린다
//  - 이름표(벌칙 칭호·칭호·이름): 바로 아래 칸에 누가 서 있으면 비치게 그린다 (LABEL_FADE: 바탕 상자는 거의 비우고 글자는 그림자를 넣어 읽히게. 이름도 얼굴도 보이게)
//  - 찌 위의 "자동 ★n": 찌가 바로 아래 칸이면(남쪽으로 던졌다) 찌 위(= 내 다리)가 아니라 내 이름표 아래에 붙인다
//  - 안내 글자("F 낚시" 등): 대상 칸이 내 아래 줄이면 대상 칸 위(= 내 몸)가 아니라 내 이름표 아래로 내린다
// box: 바탕 상자의 진하기, text: 글자의 진하기 (전부 0.4 로 흐리게 해 보니 얼굴은 보이는데 이름을 읽기 어려웠다)
export const LABEL_FADE = { box: 0.25, text: 0.85 } as const;

// (ax, ay)의 바로 아래 칸에 (bx, by)가 있나: 같은 세로줄(옆으로 0.7칸 안)이고 아래로 0.3~1.4칸
export function standsBelow(ax: number, ay: number, bx: number, by: number): boolean {
  const dy = by - ay;
  return Math.abs(bx - ax) < 0.7 && dy > 0.3 && dy < 1.4;
}
// (tx, ty)가 (mx, my)의 아래 줄에 있나: 바로 아래와 그 양옆 대각선 (안내 글자는 옆으로 길어서 대각선에 있어도 내 몸에 걸친다)
export function inRowBelow(mx: number, my: number, tx: number, ty: number): boolean {
  const dy = ty - my;
  return dy > 0.5 && dy < 1.5 && Math.abs(tx - mx) < 1.5;
}

// ---- 화면 밖을 가리키는 화살표가 멈출 곳 (2026-12-30, 첫걸음) ----
// 화면 가운데에서 (dx, dy) 쪽으로 나아가다 테두리(hw, hh)에 닿거나 피할 네모(버튼 · 조이스틱 · 카드 · 채팅창)에 들어가기 직전까지의 배수. 네모의 좌표도 화면 가운데에서 잰다.
// 여백만 두면 폰에서는 왼쪽 아래의 조이스틱을 피하느라 화살표가 내 캐릭터 위로 올라왔다
export interface Rect { l: number; t: number; r: number; b: number }
export function rayStop(dx: number, dy: number, hw: number, hh: number, avoid: readonly Rect[] = []): number {
  let k = Math.min(hw / Math.abs(dx || 1e-6), hh / Math.abs(dy || 1e-6));
  const span = (d: number, lo: number, hi: number): [number, number] => (d ? [Math.min(lo / d, hi / d), Math.max(lo / d, hi / d)] : lo < 0 && hi > 0 ? [-Infinity, Infinity] : [1, 0]);
  for (const q of avoid) {
    const x = span(dx, q.l, q.r), y = span(dy, q.t, q.b), into = Math.max(x[0], y[0]);
    if (into > 0 && into < Math.min(x[1], y[1])) k = Math.min(k, into);
  }
  return k;
}
export const covered = (x: number, y: number, avoid: readonly Rect[]): boolean => avoid.some((q) => x > q.l && x < q.r && y > q.t && y < q.b);

// ---- 이름표 줄이기 (2026-12-30, v119, 저장소 주인 요청: "사람들이 겹쳐 있으면 자동 낚시 표시·닉네임·칭호 때문에 캐릭터도 안 보이고 지저분하다"). 고르는 것은 설정의 "이름표" (prefs.ts names) ----
// "자동"의 판정: 옆 칸(대각선 포함)에 붙어 선 사람들을 한 무리로 보고, 무리의 크기로 줄이는 정도를 정한다. 한산한 곳(둘까지)에서는 전부 보인다.
//  1 = 이름만 (자동 낚시 표시 · 칭호 · 벌칙 칭호 · 펫 이름을 숨긴다) · 2 = 이름도 숨긴다 (나와 내가 고른 사람은 남긴다: world.ts)
export type Quiet = 0 | 1 | 2;
export const CROWD_SOME = 3, CROWD_MANY = 4;
const TOUCH = 1.3; // 이만큼 안이면 붙어 선 것 (걷는 중에는 좌표가 소수다)
export function crowdLevels(list: readonly { uid: string; x: number; y: number }[]): Map<string, Quiet> {
  const out = new Map<string, Quiet>();
  for (const p of list) {
    if (out.has(p.uid)) continue;
    const group = [p], seen = new Set([p.uid]);
    for (let i = 0; i < group.length; i++) for (const q of list) if (!seen.has(q.uid) && Math.abs(q.x - group[i].x) <= TOUCH && Math.abs(q.y - group[i].y) <= TOUCH) { seen.add(q.uid); group.push(q); }
    const lv: Quiet = group.length >= CROWD_MANY ? 2 : group.length >= CROWD_SOME ? 1 : 0;
    for (const q of group) out.set(q.uid, lv);
  }
  return out;
}
// 누가 옆을 지나갈 때마다 이름표가 깜빡이지 않게, 달라진 것이 CROWD_HOLD_MS 넘게 이어질 때만 바꾼다
export const CROWD_HOLD_MS = 500;
export class CrowdLabels {
  private at = new Map<string, { lv: Quiet; want: Quiet; since: number }>();
  update(list: readonly { uid: string; x: number; y: number }[], now: number): (uid: string) => Quiet {
    const next = crowdLevels(list);
    for (const uid of [...this.at.keys()]) if (!next.has(uid)) this.at.delete(uid);
    for (const [uid, want] of next) {
      const c = this.at.get(uid);
      if (!c) { this.at.set(uid, { lv: want, want, since: now }); continue; }
      if (c.want !== want) { c.want = want; c.since = now; }
      if (c.lv !== c.want && now - c.since >= CROWD_HOLD_MS) c.lv = c.want;
    }
    return (uid) => this.at.get(uid)?.lv ?? 0;
  }
}
