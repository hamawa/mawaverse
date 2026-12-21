// 슬롯 방의 즉석 게임: 슬롯머신과 홀짝. 확률·배수·잭팟 숫자는 화면과 같은 파일(src/shared/slots.ts)을 쓴다.
//
// 2026-12-21 에 보안 규칙에서 옮겨 왔다. 그 전에는 화면이 지갑에 베팅을 쓰고(서버 시각 it) 그 시각에서 나온 결과대로 정산을 또 썼으며,
// 지갑 규칙의 베팅·정산 갈래와 slot/jp 규칙이 금액을 대조했다. 지금은 화면이 "얼마를 건다"만 보내고 여기서 한 번에 끝낸다:
//   ① 건 돈과 고른 쪽의 모양·한도를 본다  ② 결과를 서버의 난수로 뽑는다  ③ 코인을 한 번의 조건부 쓰기로 고친다(건 돈을 빼고 딴 돈을 더한 값)
//   ④ 집계(누적 사용 sp · 누적 획득 e · 잭팟에 쌓이는 3%)는 응답을 보낸 뒤에 적는다
// 화면은 돌려받은 씨앗(r)으로 그림을 맞춘다 (slotReels·oddEvenFace 가 같은 씨앗에서 같은 결과를 낸다).
//
// 코인은 wallet/{uid}/c 한 칸만 조건부 쓰기로 고친다: 읽은 뒤에 값이 바뀌었으면(낚시로 코인이 들어온 경우 등) 다시 읽어서 한다.
// 지갑을 통째로 쓰지 않는다(이 코드가 잘못돼도 망가질 수 있는 것이 그 한 칸뿐이게).
// 지갑의 옛 칸(it·ib·ik·ip·ic)은 쓰지 않는다: 규칙이 그 칸을 "그대로 두거나 지우기만" 받는다.
import { betMax } from '../../src/shared/casino';
import { INSTANT_GAP_MS, INSTANT_MIN, INSTANT_STEP, JACKPOT_SEED, SLOT_MOD, instantPayout, jackpotAdd, slotResult } from '../../src/shared/slots';
import { cached, resetCache } from './cache';
import { attempt, coinPath, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action, Ctx } from './ctx';
import { increment } from './rtdb';
import { safeMessage } from './wire';

export const JACKPOT_PATH = 'slot/jp';

// 이 실행 환경이 기억하는 것 (실행 환경은 여러 개이고 언제든 새로 뜬다: 엄격한 제한이 아니라 덜 읽고 덜 받으려는 것)
const lastPlay = new Map<string, number>();                // uid → 마지막 판을 받은 시각
const LAST_CAP = 5000;

/** 시험용: 기억해 둔 것을 비운다 */
export function resetSlots(): void {
  resetCache();
  lastPlay.clear();
}

/** 한 번에 거는 돈의 한도 (config/casinoMax. 1분 기억한다). 1:1 내기도 같은 한도를 쓴다 */
export async function maxBet(c: Ctx): Promise<number> {
  const raw = await cached(c.db, 'config/casinoMax', c.now);
  return betMax(typeof raw === 'number' ? raw : null);
}

/** 결과를 정하는 씨앗. slotHash(씨앗) 이 0 ~ SLOT_MOD-1 에 고르게 퍼지도록, 남는 꼬리 구간의 수는 버리고 다시 뽑는다 */
export function seedOf(rand: () => number): number {
  const limit = Math.floor(0x100000000 / SLOT_MOD) * SLOT_MOD;
  for (let i = 0; i < 32; i++) {
    const r = rand() >>> 0;
    if (r < limit) return r;
  }
  throw new Error('난수를 뽑지 못했습니다');
}

// 건 돈을 빼고 딴 돈을 더한 값으로 코인을 고친다. 모자라면 고치지 않는다
const settle = (c: Ctx, bet: number, win: number): Promise<boolean> => takeCoins(c.db, c.uid, bet, win);

/**
 * 슬롯·홀짝 한 판. 보내는 값: k 's' 슬롯 | 'o' 홀짝 · b 건 돈 · p 홀짝에서 고른 쪽(1 홀 · 0 짝)
 * 돌려주는 값: r 씨앗(그림을 맞추는 데 쓴다) · win 딴 돈(꽝이면 0) · jp 잭팟이었나
 * 거절: bad 값의 모양이 틀림 · max 한도를 넘음 · fast 너무 빨리 또 누름 · coins 코인이 모자람
 */
export const slotPlay: Action = {
  async run(c) {
    const kind = c.body.k, bet = c.body.b, pick = c.body.p;
    if (kind !== 's' && kind !== 'o') throw new ActionError('bad');
    if (typeof bet !== 'number' || !Number.isSafeInteger(bet) || bet < INSTANT_MIN || bet % INSTANT_STEP !== 0) throw new ActionError('bad');
    if (kind === 'o' && pick !== 0 && pick !== 1) throw new ActionError('bad');
    const last = lastPlay.get(c.uid);
    if (last !== undefined && c.now >= last && c.now - last < INSTANT_GAP_MS) throw new ActionError('fast', 429);
    if (bet > (await maxBet(c))) throw new ActionError('max');
    if (lastPlay.size >= LAST_CAP) lastPlay.clear();
    lastPlay.set(c.uid, c.now);

    const seed = seedOf(c.rand);
    const jackpot = kind === 's' && slotResult(seed, bet).jackpot;
    const counts: Record<string, unknown> = { [`wallet/${c.uid}/sp`]: increment(bet) };
    let win: number;

    if (!jackpot) {
      win = instantPayout(kind, seed, bet, kind === 'o' ? (pick as number) : -1, 0);
      if (!(await settle(c, bet, win))) throw new ActionError('coins');
      if (kind === 's') counts[JACKPOT_PATH] = increment(jackpotAdd(bet));
    } else {
      // 잭팟: 쌓인 금액을 꺼내고(시작 금액으로 되돌린다) 이 판의 3% 를 얹어 준다 (옮기기 전과 같은 금액).
      // 꺼낸 뒤에 코인 쓰기가 안 되면 꺼낸 만큼을 도로 넣는다. 그래서 코인이 모자란지는 꺼내기 전에 먼저 본다.
      const have = await c.db.get(coinPath(c.uid));
      if (typeof have !== 'number' || have < bet) throw new ActionError('coins');
      const taken = await c.db.cas<number>(JACKPOT_PATH, (cur) => ({ value: JACKPOT_SEED, result: typeof cur === 'number' && cur >= 0 && Number.isFinite(cur) ? Math.floor(cur) : JACKPOT_SEED }));
      const putBack = (): Promise<void> => attempt(() => c.db.update({ [JACKPOT_PATH]: increment(taken.result - JACKPOT_SEED) }));
      win = taken.result + jackpotAdd(bet);
      let paid: boolean;
      try {
        paid = await settle(c, bet, win);
      } catch (e) {
        await putBack();
        throw e;
      }
      if (!paid) {
        await putBack();
        throw new ActionError('coins');
      }
    }
    if (win > 0) counts[`wallet/${c.uid}/e`] = increment(win);
    // 집계는 응답 뒤에: 실패하면 기록에만 남긴다 (코인은 이미 맞게 바뀌었다)
    c.defer(attempt(() => c.db.update(counts)).catch((e) => console.error(`slotPlay 집계: ${safeMessage(e)}`)));
    return { r: seed, win, jp: jackpot };
  },
};
