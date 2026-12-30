// 첫걸음 카드와 끝낸 창 (2026-12-30, v119. 진행은 first.ts, 할 일은 shared/first.ts)
//  - 카드는 위쪽 가운데에 한 장. 하던 일을 막지 않는다. "나중에"를 누르면 작은 알약으로 접힌다.
//  - 카드는 위쪽 버튼 줄의 바로 아래에 둔다 (--first-top). 폰에서는 자동 낚시가 켜지면 💰 가 둘째 줄로 접히는데, 거기를 덮으면 2단계에서 눌러야 할 💰 를 못 누른다 (2026-12-30, 시험하다 발견).
//  - 카드의 높이를 --first 로 알린다: 위쪽에 뜨는 다른 것들(알림 · 공지 · 미니맵 · 확성기)이 그만큼 내려간다 (styles.css 의 body.first-on)
import { el } from '../shared/util';
import { FINISH_GIFT, STEP_GIFT } from '../shared/first';
import { itemById, priceOf } from '../shared/shop';
import { modal, withCloseX } from './ui';
import type { FirstMgr } from './first';

// 2단계에서 살 것의 단추 (styles.css 의 data-first 가 빛내는 것과 같다)
const BUY: Record<string, string> = { 'buy-auto': '[data-auto="autoreel"]', 'buy-rod': '[data-gear="rod1"]', 'buy-armor': '[data-gear="pusharmor"]', 'buy-bat': '[data-bat="1"]' };
/** 상점에서 빛나는 단추가 보이게 목록을 내린다 (철벽 갑옷은 폰에서 두 화면쯤 아래에 있다). 상점이 새 탭을 그렸을 때와 빛나는 것이 바뀌었을 때 부른다 */
export function showBuy(): void {
  const q = BUY[document.body?.dataset?.first || ''];
  if (q) document.querySelector(`.shop ${q}`)?.scrollIntoView?.({ block: 'center' });
}

export class FirstCard {
  private root = el('div', { id: 'first-card' });
  private off: () => void;
  private bar = document.getElementById('topbar');
  private sizer = this.bar && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.place()) : null; // 줄이 접히고 펴질 때마다
  constructor(private m: FirstMgr, private hidden: () => boolean) {
    (document.getElementById('hud') || document.body).insertBefore(this.root, document.getElementById('mobile'));
    this.off = m.listen(() => this.draw());
    this.place(); if (this.bar) this.sizer?.observe(this.bar);
    this.draw();
  }
  dispose(): void { this.off(); this.sizer?.disconnect(); this.root.remove(); this.mark('', 0); }
  draw(): void {
    const v = this.hidden() ? null : this.m.view();
    this.root.className = !v ? '' : v.folded ? 'on fold' : v.cheer ? 'on cheer' : 'on';
    if (!v) { this.root.replaceChildren(); this.mark('', 0); return; }
    const no = `${v.no}/${v.total}`;
    if (v.folded) {
      const b = el('button', { class: 'pill', text: `${v.icon} ${no}`, title: `${v.label} 이어서 하기` });
      b.onclick = () => this.m.fold(false);
      this.root.replaceChildren(b);
    } else {
      const skip = el('button', { class: 'lk', text: '다른 것 먼저' }), later = el('button', { class: 'lk', text: v.tryout ? '그만하기 ✕' : '나중에 ✕' });
      skip.onclick = () => this.m.skip(); later.onclick = () => this.m.fold(true);
      const links = v.cheer ? [] : [...(v.marks.filter((x) => x !== 'on').length > 1 ? [skip] : []), later];
      this.root.replaceChildren(
        el('div', { class: 't' }, [`${v.icon} ${v.label}${v.tryout ? ' 연습' : ''} `, el('b', { text: no }), el('span', { class: 'r' }, links)]),
        el('div', { class: 'm', text: v.count ? `${v.title} (${v.count})` : v.title }),
        el('div', { class: 'd', text: v.how }),
        el('div', { class: 'p' }, v.marks.map((x) => el('i', { class: x }))),
      );
    }
    this.mark(v.folded ? '' : this.m.glow, this.root.offsetHeight, v.folded);
  }
  private place(): void { document.body.style.setProperty('--first-top', `${Math.max(48, this.bar ? this.bar.offsetTop + this.bar.offsetHeight + 8 : 0)}px`); }
  private mark(glow: string, h: number, folded = false): void {
    const b = document.body, was = b.dataset.first || '';
    if (glow) b.dataset.first = glow; else delete b.dataset.first;
    if (glow !== was) showBuy();
    b.classList.toggle('first-on', h > 0); b.classList.toggle('first-fold', h > 0 && folded);
    b.style.setProperty('--first', `${h ? h + 6 : 0}px`);
  }
}

/** 한 단계를 다 했다. gift: 보상을 받았나 (연습이면 아니다) · stage: 0 첫걸음 · 1 장비 갖추기 · more: 이어지는 2단계를 편다 (없으면 null) */
export interface FirstEnd { gift: boolean; stage: 0 | 1; prices?: Record<string, number>; more: (() => void) | null; faq: () => void; closed: () => void }
export function openFirstEnd(o: FirstEnd): void {
  const won = (v: number): string => `${v.toLocaleString('ko-KR')}와`, gear = o.stage === 1;
  const mission: [string, string] = ['📋 오늘의 미션', '위쪽 📋 를 눌러 보세요. 날마다 세 개씩 나오고 보상은 저절로 들어와요.'];
  const home: [string, string] = ['🏠 내 집 짓기', '나무를 캐서 초가집을 지어요. 내 메뉴 → 내 집에서 시작해요. 앞마당에는 밭이 있어요.'];
  const play: [string, string] = ['🎭 같이 놀기', '커피 거리의 그림 퀴즈 · 포커, 광장의 마피아. 채팅으로 같이 하자고 해 보세요.'];
  const rod: [string, string] = gear ? ['🌟 다음 목표는 명품 낚싯대', `${won(priceOf(itemById('rod2')!, o.prices))}예요. 희귀 등급 이상이 훨씬 잘 물고, 강화할 수도 있어요.`] : ['🎣 더 크게 낚기', '상점의 장비 탭에서 좋은 낚싯대부터 사 보세요. 강화하면 더 좋은 물고기가 나와요.'];
  const ask: [string, string] = ['🔍 궁금한 것이 생기면', '위쪽 ❔ 버튼에서 낱말로 찾아보세요. 채팅에 ?미끼 처럼 쳐도 답이 나와요.'];
  const next = o.more ? [mission, play, ask] : gear ? [rod, mission, home, play] : [mission, rod, home, play]; // 이어지는 2단계가 있으면 적게 (폰 402×714 에서 스크롤 없이 들게)
  const box = ([t, d]: [string, string], cls = 'nx'): HTMLElement => el('div', { class: cls }, [el('b', { text: t }), el('small', { text: d })]);
  const body = el('div', { class: 'first-end' }, [
    el('div', { class: 'big', text: '🎉' }),
    ...(o.gift ? [el('div', { class: 'rw' }, [el('span', { text: `💰 +${won(FINISH_GIFT)}` }), ...(gear ? [] : [el('span', { text: '🎖 칭호 "새내기"' })])])] : []),
    ...(o.more ? [box(['🛡 2단계: 장비 갖추기', `받은 와로 자동 낚시 · 좋은 낚싯대 · 철벽 갑옷 · 빠따를 갖춰 봐요. 하나에 ${won(STEP_GIFT)}, 넷을 다 하면 ${won(FINISH_GIFT)}를 더 받아요.`], 'nx go')] : []),
    el('div', { class: 'muted', style: 'text-align:center', text: o.more ? '이런 것들도 있어요' : o.gift ? '이제 이런 것들을 해 보세요' : '연습을 다 했어요. 이런 것들도 있어요' }),
    ...next.map((x) => box(x)),
  ]);
  let asked = false;
  const m = modal(gear ? '🛡 장비 갖추기 끝!' : '🌱 첫걸음 끝!', body, o.more ? [
    { label: '나중에', onClick: () => {} },
    { label: '🛡 이어서 하기', primary: true, onClick: o.more },
  ] : [
    { label: '🔍 궁금한 것 찾아보기', onClick: () => { asked = true; } },
    { label: '놀러 가기', primary: true, onClick: () => {} },
  ], false, () => { if (asked) o.faq(); else o.closed(); });
  withCloseX(m);
}
