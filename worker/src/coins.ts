// 코인을 다루는 공용 조각. 액션들이 같이 쓴다.
//
// 빼기: 모자라면 안 되므로 wallet/{uid}/c 한 칸을 조건부 쓰기로 고친다(takeCoins). 읽은 뒤에 값이 바뀌었으면(낚시로 코인이 들어온 경우 등) 다시 읽어서 한다.
// 주기: 얼마가 있든 되므로 increment 로 올린다(gain). 여러 경로 쓰기(update) 한 번에 다른 값과 같이 실을 수 있다.
//       "한 번만 줘야 하는" 돈은 그 일의 상태 표시(정산했다 등)를 조건부 쓰기로 먼저 잡은 쪽만 준다 (두 요청이 같이 와도 한 번만 나간다).
// 지갑을 통째로 쓰지 않는다 (이 코드가 잘못돼도 망가질 수 있는 것이 그 칸들뿐이게). 지갑에 새 칸을 만들지 않는다 (규칙이 모르는 칸을 막는다).
import { increment } from './rtdb';
import type { Db } from './rtdb';

export const coinPath = (uid: string): string => `wallet/${uid}/c`;

/** 코인에서 take 를 빼고 give 를 더한 값으로 고친다. take 보다 적게 가졌으면 고치지 않고 false */
export async function takeCoins(db: Db, uid: string, take: number, give = 0): Promise<boolean> {
  const r = await db.cas<boolean>(coinPath(uid), (cur) => {
    if (typeof cur !== 'number' || !Number.isFinite(cur) || cur < take) return { abort: false };
    const next = cur - take + give;
    return Number.isSafeInteger(next) && next >= 0 ? { value: next, result: true } : { abort: false };
  });
  return r.committed;
}

/** 코인을 주는 쓰기 조각: 코인과 누적 획득을 같이 올린다 (화면이 받을 때와 같은 모양) */
export function gain(uid: string, amount: number): Record<string, unknown> {
  return amount > 0 ? { [coinPath(uid)]: increment(amount), [`wallet/${uid}/e`]: increment(amount) } : {};
}

/** 쓴 돈의 집계 조각 (누적 사용) */
export function spent(uid: string, amount: number): Record<string, unknown> {
  return amount > 0 ? { [`wallet/${uid}/sp`]: increment(amount) } : {};
}

/** 몇 번 다시 해 본다 (DB 요청이 잠깐 실패한 경우) */
export async function attempt<T>(work: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await work();
    } catch (e) {
      if (i + 1 >= tries) throw e;
      await new Promise((res) => setTimeout(res, 100 * (i + 1)));
    }
  }
}

/** 방금 뺀 돈을 도로 넣는다 (뒤의 쓰기가 안 됐을 때. 누적 칸은 건드리지 않는다) */
export function putBack(db: Db, uid: string, amount: number): Promise<void> {
  return attempt(() => db.update({ [coinPath(uid)]: increment(amount) }));
}
