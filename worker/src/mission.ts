// 일일 미션 · 주간 미션의 보상 (2026-12-30, v119). 설계와 화면 쪽 이야기는 src/shared/mission.ts 머리말.
//  - 몇 마리를 낚았는지는 화면이 센다 (여기서는 확인하지 않는다: 업적 수첩과 같은 믿음). 여기서 지키는 것: 오늘의 미션이 맞는가 · 아직 안 받았는가 · 얼마를 주는가.
//  - 받은 기록(srv/u/{uid}/mi)을 조건부 쓰기로 먼저 잡고 준다: 두 요청이 같이 와도 한 번만 나간다. 못 줬으면 되돌린다.
//  - 룰렛 한 번 더: 결과를 서버 도우미의 난수로 뽑고 그 자리에서 준다 (하루 한 번 돌리는 룰렛은 전처럼 화면과 지갑 규칙이 한다).
import { kstParts } from '../../src/shared/hours';
import { finishMission, missionPath, missionState, packMissions, undoMission } from '../../src/shared/mission';
import type { Gift } from '../../src/shared/mission';
import { ROULETTE, rollRoulette } from '../../src/shared/roulette';
import { attempt, gain } from './coins';
import { ActionError } from './ctx';
import type { Action } from './ctx';
import { increment } from './rtdb';
import type { Db } from './rtdb';

/** 미끼 · 빠따는 지갑 규칙이 999개까지만 받는다. 넘겨 두면 그 사람의 구매(지갑을 통째로 쓴다)가 전부 거부된다 */
export const ITEM_CAP = 999;
/** 밤 12시 직전에 끝낸 것이 조금 늦게 와도 어제의 것으로 친다 (분) */
export const LATE_MIN = 5;

// 한 미션의 보상은 한 가지다 (와 · 미끼 · 빠따 가운데 하나. 룰렛은 받은 기록에 같이 적힌다): 반만 주고 실패하는 일이 없다
async function pay(db: Db, uid: string, g: Gift): Promise<void> {
  // 와가 없는 보상이어도 와 칸은 먼저 만들어 둔다: 아직 한 번도 벌지 않은 사람의 지갑이 미끼만 든 채 생기면, 그 사람의 첫 획득을 규칙이 거부할 수 있다
  await db.update(g.c ? gain(uid, g.c) : { [`wallet/${uid}/c`]: increment(0), [`wallet/${uid}/e`]: increment(0) });
  for (const [key, n] of [['bait', g.bait], ['bt', g.bat]] as const) {
    if (n) await db.cas<boolean>(`wallet/${uid}/${key}`, (cur) => { const had = typeof cur === 'number' ? cur : 0; return had >= ITEM_CAP ? { abort: false } : { value: Math.min(ITEM_CAP, had + n), result: true }; });
  }
}

/**
 * 미션 하나를 끝냈다 ({ id, d 화면이 본 날짜 번호 }). 돌려주는 것: { ids } 이번에 끝난 것들 (같이 끝난 주간 미션 포함. 일일을 다 한 보상은 'all').
 * 거절: bad 오늘 것이 아니다 · done 이미 받았다
 */
export const missionDone: Action = {
  async run(c) {
    const { id, d } = c.body, { day: today, min } = kstParts(c.clock());
    const day = d === today - 1 && min < LATE_MIN ? today - 1 : today;
    if (typeof id !== 'string' || id.length > 20) throw new ActionError('bad');
    if (!finishMission(missionState(null, day), id)) throw new ActionError('bad'); // 그날의 미션이 아니다
    const path = missionPath(c.uid);
    const { committed, result } = await c.db.cas(path, (cur) => {
      const s = missionState(cur, day), f = (cur as { d?: number } | null)?.d === today && day !== today ? null : finishMission(s, id); // 새 날의 기록이 벌써 적혔으면 어제 것은 받지 않는다
      return f ? { value: packMissions(f.next), result: f.rewards } : { abort: null };
    });
    if (!committed || !result) throw new ActionError('done', 409);
    try {
      for (const r of result) if (r.gift.c || r.gift.bait || r.gift.bat) await pay(c.db, c.uid, r.gift);
    } catch (e) {
      await attempt(() => c.db.cas(path, (cur) => ({ value: packMissions(undoMission(missionState(cur, day), result)), result: true }))); // 못 줬다: 다시 받을 수 있게 되돌린다
      throw e;
    }
    return { ids: result.map((r) => r.mission?.id ?? 'all') };
  },
};

/** 모아 둔 룰렛을 한 번 돌린다. 돌려주는 것: { i 멈출 칸, v 받은 와 }. 거절: none 남은 것이 없다 */
export const bonusSpin: Action = {
  async run(c) {
    const path = missionPath(c.uid);
    const { committed } = await c.db.cas<boolean>(`${path}/sp`, (cur) => (typeof cur === 'number' && cur >= 1 ? { value: cur > 1 ? cur - 1 : null, result: true } : { abort: false }));
    if (!committed) throw new ActionError('none', 409);
    const i = rollRoulette(() => c.rand() / 0x100000000), v = ROULETTE[i].v;
    try {
      await c.db.update(gain(c.uid, v));
    } catch (e) {
      await attempt(() => c.db.update({ [`${path}/sp`]: increment(1) }));
      throw e;
    }
    return { i, v };
  },
};
