// 모두에게 보이는 눈사람 (2026-11-20, 사용자 요청: 전에는 만든 사람 화면에만 있었다).
// winter/sm/{x_y} = { u: 만든 사람, at: 만든 서버 시각 }. 수상한 낚시터에 있는 동안만 구독한다. 굴리는 눈덩이는 여전히 각자 화면에만 있다.
// - 한 사람 SNOWMAN_OWN_MAX 개: 더 만들면 내 가장 오래된 눈사람이 같은 쓰기에서 녹는다 (내 것은 벌칙 없이 지울 수 있다. 규칙은 개수를 세지 못한다: 화면이 지킨다)
// - SNOWMAN_MS 뒤에 녹는다 (시각으로 계산, 쓰기 없음. 녹은 기록은 다음에 만드는 사람이 몇 개씩 같이 지운다)
// - 누구나 F 두 번으로 부술 수 있고, 부수는 쓰기는 벌칙 쓰기(snowpenalty.ts)와 한 번에 간다 (규칙: 같은 쓰기에서 내 snowBrokenAt 이 지금이어야 남의 눈사람을 지울 수 있다)
// - 맵의 정해진 세 자리(map.ts POND_PRANKS)에는 어느 철에나 건드릴 것이 놓여 있다 (2026-12-24, shared/pond.ts 의 prank): 봄 금도끼 · 여름 수박 · 가을 허수아비 · 겨울 눈사람.
//   겨울에도 셋을 세워 두는 까닭: 만드는 사람이 없으면 부술 눈사람부터 없다 (그날 라이브: 하루 동안 세워진 눈사람 0개).
//   이 세 자리의 기록은 만든 눈사람이 아니라 "당한 표시"다: 기록이 있는 한 시간 동안 당한 모습이 되고(겨울에는 눈사람이 없고) 그 뒤에 저절로 돌아온다.
//   규칙은 한 시간 안에 같은 칸에 다시 적는 것을 거부하므로 둘이 한꺼번에 해도 한 사람만 된다. 규칙은 고치지 않았다 (적는 모양이 눈사람을 세울 때와 같다)
import { ref, onValue, update, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { WINTER_MAP_ID } from '../shared/maps';
import { pondThemeAt } from '../shared/pond';
import { POND_PRANKS } from './map';

export const SNOWMAN_OWN_MAX = 3;
export const SNOWMAN_MS = 60 * 60 * 1000;
interface Rec { u: string; at: number }
const keyOf = (x: number, y: number): string => `${x}_${y}`;
const FIXED = new Set(POND_PRANKS.map((p) => keyOf(p.x, p.y))); // 늘 놓여 있는 세 자리: 여기의 기록은 당한 표시다
// 아직 볼 기록인가: 한 시간 안이고 지금과 같은 철에 적혔다 (철이 바뀐 직후에 허수아비 자리에 눈사람이 서거나, 눈사람이 있던 칸의 금도끼가 사라진 것으로 보이지 않게)
const alive = (r: Rec, now: number): boolean => now - r.at < SNOWMAN_MS && pondThemeAt(r.at) === pondThemeAt(now);

export class SnowmenMgr {
  private men = new Map<string, Rec>();
  private unsub: (() => void) | null = null;
  onChange: (() => void) | null = null;
  constructor(private uid: string) {}

  watch(mapId: string): void {
    this.unsub?.(); this.unsub = null;
    this.men.clear();
    if (mapId !== WINTER_MAP_ID) return;
    this.unsub = onValue(ref(db, 'winter/sm'), (s) => {
      this.men.clear();
      s.forEach((c) => { const v = c.val() as Rec | null; if (v && typeof v.at === 'number' && c.key) this.men.set(c.key, v); });
      this.onChange?.();
    }, () => {});
  }
  stop(): void { this.unsub?.(); this.unsub = null; this.men.clear(); }

  // 겨울에 지금 서 있는 눈사람들: 늘 서 있는 셋(당한 것은 뺀다) + 사람들이 만든 것
  list(now = serverNow()): { x: number; y: number; mine: boolean }[] {
    const out: { x: number; y: number; mine: boolean }[] = POND_PRANKS.filter((p) => !this.taken(p.x, p.y, now)).map((p) => ({ x: p.x, y: p.y, mine: false }));
    for (const [k, r] of this.men) {
      if (FIXED.has(k) || !alive(r, now)) continue;
      const m = /^(\d{1,2})_(\d{1,2})$/.exec(k);
      if (m) out.push({ x: Number(m[1]), y: Number(m[2]), mine: r.u === this.uid });
    }
    return out;
  }
  // 눈사람을 만들었다: 적는다. 내 것이 한도를 넘으면 가장 오래된 것부터 녹인다
  async add(x: number, y: number): Promise<boolean> {
    const now = serverNow(), key = keyOf(x, y);
    const upd: Record<string, unknown> = { [`winter/sm/${key}`]: { u: this.uid, at: serverTimestamp() } };
    const mine = [...this.men].filter(([k, r]) => r.u === this.uid && now - r.at < SNOWMAN_MS && k !== key && !FIXED.has(k)).sort((a, b) => a[1].at - b[1].at);
    for (let i = 0; i <= mine.length - SNOWMAN_OWN_MAX; i++) upd[`winter/sm/${mine[i][0]}`] = null;
    this.sweep(upd, now);
    try { await update(ref(db), upd); return true; } catch (e) { console.warn('snowman save failed', e); return false; }
  }
  // 오래전에 풀린 기록을 몇 개씩 같이 지운다
  private sweep(upd: Record<string, unknown>, now: number): void {
    let n = 0;
    for (const [k, r] of this.men) { if (n >= 5) break; if (now - r.at > SNOWMAN_MS + 60000 && !(`winter/sm/${k}` in upd)) { upd[`winter/sm/${k}`] = null; n++; } }
  }
  // 늘 놓여 있는 것이 당했나 (한 시간 뒤에 풀린다)
  taken(x: number, y: number, now = serverNow()): boolean { const r = this.men.get(keyOf(x, y)); return !!r && alive(r, now); }
  // 저지르는 쓰기에 같이 실을 조각 (벌칙 쓰기와 한 번에): 늘 놓여 있는 것이면 당한 표시를 적고, 사람이 만든 눈사람이면 그 기록을 지운다
  hitUpdate(x: number, y: number): Record<string, unknown> {
    const key = keyOf(x, y);
    if (!FIXED.has(key)) return this.men.has(key) ? { [`winter/sm/${key}`]: null } : {};
    const upd: Record<string, unknown> = { [`winter/sm/${key}`]: { u: this.uid, at: serverTimestamp() } };
    this.sweep(upd, serverNow());
    return upd;
  }
}
