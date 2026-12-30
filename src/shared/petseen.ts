// 남의 펫의 반응 (2026-12-30, v119, 저장소 주인 요청: "밀치기나 당기기를 당하면 문어가 먹물을 뿜는데 그게 본인한테만 보인다. 별로 안 들면 모두에게, 다른 펫들도").
// 주인에게 무슨 일이 있었는지를 이미 받고 있는 접속 표시만 보고 안다. 전송량은 막은 순간의 한 줄(③) 말고는 늘지 않는다:
//  ① 맞음: 밀치기·끌기·날라차기는 맞는 사람의 접속 표시(players/{uid}/push · pull)에 잠깐 적혀서 원래 모든 화면이 받는다.
//     정말 밀렸는지는 그 사람의 화면이 정한다(벽 앞이면 안 밀린다): 그 뒤에 그쪽으로 움직이는 것을 보고서야 맞은 것으로 친다
//  ② 낚음: 낚은 것은 전송되지 않는다(하루 4만 마리가 넘어서 마리마다 알리면 한 달 전송량의 몇 %가 든다). 직접 던진 찌는 거두는 순간을 낚은 것으로 보고,
//     자동 낚시는 찌를 그대로 두므로 그동안 한 마리 낚는 시간마다 반응한다 (모든 화면이 서버 시각으로 같은 때에)
//  ③ 막음: 방어 중인 사람을 빠따 없이 밀면 미는 쪽이 보내지 않고 그만둬서 아무도 몰랐다. 막을 때 반응하는 펫(PET_ALARM)이면 미는 쪽이 제 접속 표시에 한 줄(bk) 적는다 (net.ts showBlock)
// 보는 재미뿐이다: 여기서 정한 것으로 밀치기·방어를 바꾸지 말 것
import type { PlayerState } from './types';
import { guardedOf } from './shop';
import { fishDuelMarked } from './duel';
import { BITE_WAIT_MIN_MS } from './fish';
import { KICK_LAND_WAIT_MS, KICK_WAVE_WAIT_MS } from './flyingkick';
import { petClock } from './pettrait';

// 기다리는 한 방: 이쪽(dx, dy)이나 이 칸(x, y)으로 움직이면 맞은 것이다. 아무것도 없으면(충격파) 어디로든
interface Blow { dx?: number; dy?: number; x?: number; y?: number; until: number }
export interface PetSeen { hitAt: number; blockAt: number; cheerAt: number; blow: Blow | null } // 시각은 전부 performance.now
export const petSeen = (): PetSeen => ({ hitAt: -1e9, blockAt: -1e9, cheerAt: -1e9, blow: null });

export const BLOW_FRESH_MS = 4000;  // 이보다 오래된 소식은 버린다 (받는 쪽 net.ts 와 같다)
export const BLOW_WAIT_MS = 1500;   // 밀렸다면 이 안에 움직인다
export const FISH_TURN_MS = 8500;   // 자동 낚시가 한 마리 낚는 데 걸리는 시간쯤 (입질 3~10초 + 당기기 + 쉬기)

export interface SeenTimes { now: number; server: number; fishAt: number; slide: number } // fishAt: 찌를 띄운 시각 · slide: 이번 이동에 걸리는 시간
// 남의 접속 표시가 prev → st 로 바뀌었다. from: 그전에 서 있던 칸 (같은 맵에 있던 사람만)
export function seePlayer(s: PetSeen, prev: PlayerState, st: PlayerState, from: readonly [number, number], t: SeenTimes): void {
  const p = st.push, q = st.pull;
  if (p && p.t !== prev.push?.t && t.server - p.t < BLOW_FRESH_MS) struck(s, st, p.b, p.k === 2 ? {} : { dx: p.dx, dy: p.dy }, p.k === 1 ? KICK_LAND_WAIT_MS : p.k === 2 ? KICK_WAVE_WAIT_MS : BLOW_WAIT_MS, t);
  if (q && q.t !== prev.pull?.t && t.server - q.t < BLOW_FRESH_MS) struck(s, st, q.b, { x: q.x, y: q.y }, BLOW_WAIT_MS, t);
  const mx = st.x - from[0], my = st.y - from[1], moved = !!(mx || my), b = s.blow;
  if (b && t.now > b.until) s.blow = null;
  else if (b && moved && (b.x !== undefined ? st.x === b.x && st.y === b.y : b.dx === undefined || (Math.sign(mx) === b.dx && Math.sign(my) === b.dy))) { s.blow = null; s.hitAt = t.now + t.slide; } // 도착한 때부터 (주인의 화면과 같다: world.stunAfter)
  if (prev.f && !prev.f.a && !st.f && !moved && t.now - t.fishAt >= BITE_WAIT_MIN_MS) s.cheerAt = t.now; // 직접 던진 찌를 거뒀다 (입질이 올 만큼 지났을 때만: 바로 거둔 것은 너무 일찍 당긴 것이다)
}
function struck(s: PetSeen, st: PlayerState, bat: number | undefined, to: Omit<Blow, 'until'>, wait: number, t: SeenTimes): void {
  if (st.r || fishDuelMarked(st.fd, t.server)) return; // 카지노 안 · 낚시 내기 중: 아무 일도 없다
  if (guardedOf(st, 'push', t.server) && (!bat || (st.sd || 0) > 0)) { s.blockAt = t.now; return; } // 막았다 (빠따가 실렸으면 든든함으로 버틴 것)
  s.blow = { ...to, until: t.now + wait };
}
// 남의 주인이 낚은 뒤 흐른 시간 (ms). 자동 낚시 중이면 FISH_TURN_MS 마다 돌아온다
export function seenCheer(s: PetSeen, uid: string, f: PlayerState['f'], now: number, server: number, fishAt: number): number {
  const auto = f?.a && now - fishAt >= BITE_WAIT_MIN_MS ? petClock(uid, server) % FISH_TURN_MS : Infinity;
  return Math.min(now - s.cheerAt, auto);
}
