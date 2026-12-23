// 몰컴 모드 (2026-12-21, v101, 저장소 주인 요청. PC 에서만): 게임 화면과 버튼을 전부 가리고 채팅창과 이 작은 판만 남긴다.
// 판에 보이는 것: ① 지금 물가에 있는지(낚시할 수 있는지) ② 자동 낚시의 남은 시간. 그 줄을 누르면 10분씩 늘어난다(상점의 "자동 낚시 10분"을 하나 사는 것과 같다).
// ③ 거래소 시세 (2026-12-23, v107, 건의 반영): 종목 셋의 가격과 등락, 다음 변동까지 남은 시간, 든 것이 있으면 "지금 다 팔면". 시세 창(stockmini.ts)과 같은 기준이다: 마와폰이 있어야 하고 마피아 게임에 낀 동안에는 숨긴다.
//    보기만 한다(사고팔기는 몰컴 모드를 끄고 거래소에서): 거래소 판은 결과를 알림으로 알려 주는데 알림이 가려져 있다. 가격은 모든 화면이 이미 받고 있는 것을 쓴다.
// 가리는 것은 CSS 가 한다 (styles.css 의 body.stealth). 게임은 그대로 돈다: 키도 먹고(F 낚시 · Enter 채팅 · 이동) 자동 낚시도 이어진다.
// 알림(토스트)도 가려지므로 이 판에서 한 일의 결과는 판의 마지막 줄에 적는다.
// 켜고 끄기: 설정 창의 "몰컴 모드 켜기", 이 판의 "몰컴 모드 끄기". 켠 것은 이 브라우저에 기억한다 (prefs.ts).
// 채팅창 숨기기 (같은 날, 저장소 주인 요청: 폰처럼): 몰컴 모드에서는 PC 에도 채팅 입력칸 옆에 ▾ 단추가 보인다. 숨기면 이 판과 💬 단추(안 읽은 수)만 남고,
//  💬 를 누르거나 Enter 를 치면 다시 펴진다. 이 판은 채팅창 상자(#chat) 안에 있어서, 숨길 때 상자째로 감추지 않고 기록과 입력칸만 감춘다 (styles.css 의 body.stealth #chat.hidden).
import { el } from '../shared/util';
import { itemById, priceOf, fmtCoins } from '../shared/shop';
import { leftText, mineLine, quotesOf } from './stockmini';
import type { World } from './world';

const AUTO_ITEM = 'autoreel'; // 자동 낚시 10분 (shared/shop.ts AUTO_TIERS 의 첫 단계)

// 판에 적을 글 (순수 함수: 테스트가 본다)
export function stealthWhere(s: { fishing: boolean; auto: boolean; atWater: boolean }): string {
  if (s.fishing) return s.auto ? '🎣 자동 낚시 중이에요' : '🎣 낚시 중이에요';
  return s.atWater ? '🎣 물가에 있어요 (F 로 낚시)' : '🎣 물가가 아니에요';
}
export function stealthAuto(s: { auto: boolean; left: string; price: string }): string {
  return s.auto ? `🤖 자동 낚시 ${s.left} 남음 · 누르면 +10분 (${s.price})` : `🤖 자동 낚시 꺼짐 · 누르면 10분 켜기 (${s.price})`;
}

export class StealthPanel {
  readonly root: HTMLElement;
  private where = el('div', { class: 'st-line' });
  private auto = el('button', { class: 'st-auto', type: 'button' });
  private quotes = el('div', { class: 'st-quotes' });     // 종목 셋의 가격과 등락
  private quoteNote = el('div', { class: 'st-note' });    // 다음 변동까지 남은 시간 · 내 주식
  private quoteTime = el('span');
  private quoteOn = false;
  private offStock: () => void;
  private msg = el('div', { class: 'st-msg muted' });
  private timer = 0;
  private busy = false;
  private msgUntil = 0;

  // quotesOk: 지금 시세를 보여 줄 수 있나 (시세 창과 같은 기준)
  constructor(private w: World, parent: HTMLElement, onOff: () => void, private quotesOk: () => boolean) {
    const off = el('button', { class: 'btn small st-off', type: 'button', text: '몰컴 모드 끄기' });
    off.onclick = () => onOff();
    this.auto.onclick = (e) => { if (e.isTrusted) void this.extend(); };
    this.root = el('div', { id: 'stealth' }, [el('div', { class: 'st-top' }, [this.where, off]), this.auto, this.quotes, this.quoteNote, this.msg]);
    parent.prepend(this.root);
    this.offStock = w.stock.listen(() => { if (this.quoteOn) this.paintQuotes(); });
    this.paint();
    this.timer = window.setInterval(() => this.paint(), 500);
  }

  private price(): number { const it = itemById(AUTO_ITEM); return it ? priceOf(it, this.w.config.prices) : 0; }
  private say(text: string): void { this.msg.textContent = text; this.msgUntil = Date.now() + 5000; }
  private paint(): void {
    const w = this.w, auto = w.wallet.autoReelActive();
    const a = stealthWhere({ fishing: w.fishing.active, auto, atWater: !!w.fishing.targetTile() });
    const b = stealthAuto({ auto, left: w.wallet.autoReelLeftText(), price: fmtCoins(this.price()) });
    if (this.where.textContent !== a) this.where.textContent = a;
    if (this.auto.textContent !== b) this.auto.textContent = b;
    if (this.msgUntil && Date.now() > this.msgUntil) { this.msgUntil = 0; this.msg.textContent = ''; }
    const on = this.quotesOk();
    if (on !== this.quoteOn) { this.quoteOn = on; this.paintQuotes(); }
    if (on) this.paintLeft();
  }
  private paintLeft(): void { const t = leftText(this.w.stock.untilNext()), s = t.includes(':') ? `${t} 뒤 바뀜` : t; if (this.quoteTime.textContent !== s) this.quoteTime.textContent = s; }
  // 시세 (가격·보유가 바뀔 때와, 볼 수 있게 됐거나 없게 됐을 때 다시 그린다)
  private paintQuotes(): void {
    this.quotes.innerHTML = this.quoteNote.innerHTML = '';
    if (!this.quoteOn) return;
    const st = this.w.stock, list = quotesOf(st);
    void st.loadPrev(); // 등락을 아직 모르면 바로 앞 가격을 한 번 읽는다 (시세 창과 같다. 읽은 뒤에는 아무 일도 하지 않는다)
    if (!list.length) { this.quotes.append(el('span', { text: '📈 거래소가 아직 열리지 않았어요.' })); return; }
    for (const q of list) this.quotes.append(el('span', { class: 'st-quote' }, [el('span', { text: `${q.def.name} ` }), el('b', { text: q.val }), el('span', { class: q.tone, text: q.diff && ` ${q.diff}` })]));
    this.paintLeft();
    const mine = mineLine(st);
    this.quoteNote.append(el('span', {}, [el('span', { text: '📈 ' }), this.quoteTime]), ...(mine ? [mine] : []));
  }
  // 자동 낚시를 10분 늘린다 (켜져 있지 않으면 지금부터 10분). 값은 가격표의 "자동 낚시 10분" 그대로다
  private async extend(): Promise<void> {
    if (this.busy) return;
    this.busy = true; this.auto.disabled = true;
    try {
      const r = await this.w.wallet.buyAuto(AUTO_ITEM, this.price());
      this.say(r === 'ok' ? `자동 낚시 +10분 (-${this.price().toLocaleString('ko-KR')}와)` : r === 'full' ? '자동 낚시는 1시간까지만 쌓을 수 있어요.' : '와가 모자라서 늘리지 못했어요.');
    } catch { this.say('늘리지 못했어요. 잠시 뒤에 다시 눌러 주세요.'); }
    finally { this.busy = false; this.auto.disabled = false; this.paint(); }
  }
  dispose(): void { window.clearInterval(this.timer); this.offStock(); this.root.remove(); }
}
