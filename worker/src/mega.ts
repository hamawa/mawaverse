// 확성기 한 번 외치기. 설계와 화면 쪽 이야기는 src/shared/mega.ts 머리말.
//
// 받는 것: { l 대사 번호, v 목소리 번호 }. 돌려주는 것: { at } (방송한 서버 시각)
//   ① 번호의 모양  ② 이 사람이 10분 안에 썼는가(값을 빼기 전에 먼저 본다)  ③ 값을 뺀다  ④ srv/pub/mega 를 조건부 쓰기로 고친다
//   ④에서 그 사이에 같은 사람이 또 외친 것이 드러나거나 쓰기가 안 되면 뺀 값을 도로 넣는다.
// 방송 자리는 하나다: 마지막 방송과, 10분 안에 쓴 사람들의 시각(q)을 같이 적는다. 지난 시각은 쓸 때마다 걷어 내서 쌓이지 않는다.
import { MEGA_ID, MEGA_PATH, MEGA_PRICE, isMegaLine, isMegaVoice, megaLeft, megaUses } from '../../src/shared/mega';
import { cached } from './cache';
import { attempt, putBack, spent, takeCoins } from './coins';
import { ActionError } from './ctx';
import type { Action, Ctx } from './ctx';
import { safeMessage } from './wire';

/** 한 번 외치는 값: 가격표의 값 (1분 기억한다). 없으면 처음 값 */
async function price(c: Ctx): Promise<number> {
  const p = await cached(c.db, `config/prices/${MEGA_ID}`, c.now);
  return typeof p === 'number' && Number.isFinite(p) && p >= 0 ? Math.floor(p) : MEGA_PRICE;
}

/** 거절: bad 번호가 이상함 · wait 10분이 안 지났다 · coins 돈이 모자람 */
export const megaShout: Action = {
  async run(c) {
    const { l, v } = c.body;
    if (!isMegaLine(l) || !isMegaVoice(v)) throw new ActionError('bad');
    const [now, nick, cost] = await Promise.all([c.db.get(MEGA_PATH), c.db.get(`users/${c.uid}/nick`), price(c)]);
    if (megaLeft(now, c.uid, c.clock()) > 0) throw new ActionError('wait', 429);
    if (typeof nick !== 'string' || !nick) throw new ActionError('bad');
    if (!(await takeCoins(c.db, c.uid, cost))) throw new ActionError('coins');
    let at = 0, done: boolean;
    try {
      const r = await c.db.cas<boolean>(MEGA_PATH, (cur) => {
        at = c.clock();
        if (megaLeft(cur, c.uid, at) > 0) return { abort: false };
        return { value: { at, u: c.uid, n: nick.slice(0, 24), l, v, q: { ...megaUses(cur, at), [c.uid]: at } }, result: true };
      });
      done = r.committed;
    } catch (e) {
      await putBack(c.db, c.uid, cost);
      throw e;
    }
    if (!done) {
      await putBack(c.db, c.uid, cost);
      throw new ActionError('wait', 429);
    }
    c.defer(attempt(() => c.db.update(spent(c.uid, cost))).catch((e) => console.error(`megaShout 집계: ${safeMessage(e)}`)));
    return { at };
  },
};
