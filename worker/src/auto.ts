// 자동 낚시·자동 채집을 1시간까지 채우기 (2026-12-28, 건의 반영). 분과 값의 계산은 src/shared/shop.ts 의 autoFill…
//
// 받는 것: { k: 'fish' | 'bug', n: 더할 분 }. 돌려주는 것: { until } (끝나는 서버 시각)
//   화면이 보여 준 분만큼만 더하고 그만큼만 받는다: 사겠느냐고 묻는 사이에 시간이 흘러도 값이 달라지지 않는다 (흐른 만큼 1시간에서 모자랄 뿐이다).
//   ① 모양  ② 지금 남은 시간에 더해도 1시간 안인가(값을 빼기 전에 먼저 본다)  ③ 값을 뺀다  ④ 끝나는 시각을 조건부 쓰기로 고친다
//   ④에서 그 사이에 다른 화면이 채운 것이 드러나거나 쓰기가 안 되면 뺀 값을 도로 넣는다.
// 10분·30분·1시간짜리를 사는 것은 전처럼 화면이 지갑에 바로 쓴다 (규칙이 가격표의 값과 견준다). 여기는 가격표에 없는 값이라 규칙이 볼 수 없다.
import { AUTO_FILL_ITEM, AUTO_MAX_MS, autoFillCost, autoFillOk, itemById } from '../../src/shared/shop';
import { cached } from './cache';
import { attempt, putBack, spent, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action, Ctx } from './ctx';
import { safeMessage } from './wire';

const KEYS = { fish: 'ar', bug: 'ab' } as const; // 지갑에서 끝나는 시각을 적는 칸

/** 10분짜리의 값: 가격표의 값 (1분 기억한다). 없으면 처음 값 */
async function price10(c: Ctx, id: string): Promise<number> {
  const p = await cached(c.db, `config/prices/${id}`, c.now);
  return typeof p === 'number' && Number.isFinite(p) && p >= 0 ? p : itemById(id)!.price;
}
const leftOf = (until: unknown, now: number): number => (typeof until === 'number' && Number.isFinite(until) ? Math.max(0, until - now) : 0);

/** 거절: bad 값이 이상함 · full 더하면 1시간을 넘는다 · coins 돈이 모자람 */
export const autoFill: Action = {
  async run(c) {
    const { k, n } = c.body;
    if ((k !== 'fish' && k !== 'bug') || typeof n !== 'number' || !autoFillOk(0, n)) throw new ActionError('bad');
    const path = `wallet/${c.uid}/${KEYS[k]}`;
    const [cur, p] = await Promise.all([c.db.get(path), price10(c, AUTO_FILL_ITEM[k])]);
    if (!autoFillOk(leftOf(cur, c.clock()), n)) throw new ActionError('full');
    const cost = autoFillCost(n, p);
    if (!(await takeCoins(c.db, c.uid, cost))) throw new ActionError('coins');
    let until = 0, done: boolean;
    try {
      const r = await c.db.cas<boolean>(path, (v) => {
        const now = c.clock(), left = leftOf(v, now);
        if (!autoFillOk(left, n)) return { abort: false };
        until = now + Math.min(AUTO_MAX_MS, left + n * 60000);
        return { value: until, result: true };
      });
      done = r.committed;
    } catch (e) {
      await putBack(c.db, c.uid, cost);
      throw e;
    }
    if (!done) {
      await putBack(c.db, c.uid, cost);
      throw new ActionError('full');
    }
    c.defer(attempt(() => c.db.update(spent(c.uid, cost))).catch((e) => console.error(`autoFill 집계: ${safeMessage(e)}`)));
    return { until };
  },
};
