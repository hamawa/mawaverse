// 캔 것 팔기 (2026-12-14, v91. 값·하루 한도·저장 방식은 shared/sell.ts 머리말). 상점 장비 탭의 "캔 것 팔기" 칸이 부른다.
// 금덩이는 지갑에, 나무는 집 자료에 있다. 파는 쓰기는 한 번이다: 코인(+) · 판 것(-) · 오늘 판 수(내 프로필의 sold)
import { increment } from 'firebase/database';
import { serverNow } from '../firebase/db';
import { sellDay, sellPrice, sellRoom, soldToday, sellPlan, type SellKind } from '../shared/sell';
import type { World } from './world';

export type SellResult = 'ok' | 'none' | 'cap' | 'busy' | 'fail';

export class SellMgr {
  private busy = false; // 쓰기가 가는 중이면 또 누른 것을 받지 않는다 (연달아 눌러 한도를 넘기지 않게)
  constructor(private w: World) {}

  private day(): number { return sellDay(serverNow()); }
  have(kind: SellKind): number { return kind === 'gold' ? this.w.wallet.gold : this.w.home.wood; }
  price(kind: SellKind): number { return sellPrice(kind, this.w.config.prices); }
  sold(kind: SellKind): number { return soldToday(kind, this.w.profile.sold, this.day()); }   // 오늘 판 수
  room(kind: SellKind): number { return sellRoom(kind, this.have(kind), this.w.profile.sold, this.day()); } // 지금 팔 수 있는 최대 수

  // n 개를 판다. 받은 코인을 같이 돌려준다 (값은 누르는 순간의 가격표로 정한다)
  async sell(kind: SellKind, n: number): Promise<{ r: SellResult; coins: number }> {
    if (this.busy) return { r: 'busy', coins: 0 };
    const w = this.w, uid = w.uid, have = this.have(kind);
    const plan = sellPlan(kind, n, have, w.profile.sold, this.day(), w.config.prices);
    if (!plan) return { r: Number.isInteger(n) && n > 0 && n > have ? 'none' : 'cap', coins: 0 };
    this.busy = true;
    try {
      const extra: Record<string, unknown> = { [`users/${uid}/sold`]: plan.mark };
      if (kind === 'wood') extra[`homes/${uid}/w`] = increment(-n);
      if (!(await w.wallet.sellMined(plan.coins, kind === 'gold' ? n : 0, extra))) return { r: 'fail', coins: 0 };
      w.profile.sold = plan.mark; // 구독으로 돌아오기 전에 바로 쓴다
      return { r: 'ok', coins: plan.coins };
    } finally { this.busy = false; }
  }
}
