// 첫걸음(튜토리얼)의 보상 (2026-12-30, v119). 설계는 src/shared/first.ts 머리말.
//  - 정말 했는지는 화면이 본다 (여기서는 확인하지 않는다). 여기서 지키는 것: 처음 온 사람인가 · 그 한 가지를 아직 안 받았는가 · 얼마를 주는가. 다 받아도 한 사람에 31,000와(첫걸음 17,000 + 2단계 14,000) 한 번이다.
//  - 받은 기록(srv/u/{uid}/st)을 조건부 쓰기로 먼저 잡고 준다. 못 줬으면 되돌린다.
import { finishStep, firstPath, isNewcomer, undoStep, FIRST_TITLE_ID } from '../../src/shared/first';
import { attempt, gain } from './coins';
import { ActionError } from './ctx';
import type { Action } from './ctx';

/** 한 가지를 끝냈다 ({ s }). 돌려주는 것: { c 받은 와, fin 그 단계를 다 끝냈나 }. 거절: bad 없는 것 · old 전부터 있던 사람 · done 이미 받았다 */
export const firstStep: Action = {
  async run(c) {
    if (!finishStep(null, c.body.s)) throw new ActionError('bad');
    if (!isNewcomer(await c.db.get(`users/${c.uid}/createdAt`))) throw new ActionError('old');
    const path = firstPath(c.uid);
    const { committed, result } = await c.db.cas(path, (cur) => {
      const f = finishStep(cur, c.body.s);
      return f ? { value: f.next, result: f } : { abort: null };
    });
    if (!committed || !result) throw new ActionError('done', 409);
    try {
      await c.db.update({ ...gain(c.uid, result.coins), ...(result.title ? { [`users/${c.uid}/own/${FIRST_TITLE_ID}`]: true } : {}) });
    } catch (e) {
      await attempt(() => c.db.cas(path, (cur) => ({ value: undoStep(cur, c.body.s), result: true })));
      throw e;
    }
    return { c: result.coins, fin: result.fin };
  },
};
