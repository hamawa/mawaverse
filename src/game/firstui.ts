// 첫걸음 카드와 끝낸 창 (2026-12-30, v119. 진행은 first.ts, 할 일은 shared/first.ts)
//  - 카드는 위쪽 가운데에 한 장. 하던 일을 막지 않는다. "나중에"를 누르면 작은 알약으로 접힌다.
//  - 카드의 높이를 --first 로 알린다: 위쪽에 뜨는 다른 것들(알림 · 공지 · 미니맵 · 확성기)이 그만큼 내려간다 (styles.css 의 body.first-on)
import { el } from '../shared/util';
import { FINISH_GIFT, STEPS } from '../shared/first';
import { modal, withCloseX } from './ui';
import type { FirstMgr } from './first';

export class FirstCard {
  private root = el('div', { id: 'first-card' });
  private off: () => void;
  constructor(private m: FirstMgr, private hidden: () => boolean) {
    (document.getElementById('hud') || document.body).insertBefore(this.root, document.getElementById('mobile'));
    this.off = m.listen(() => this.draw());
    this.draw();
  }
  dispose(): void { this.off(); this.root.remove(); this.mark('', 0); }
  draw(): void {
    const v = this.hidden() ? null : this.m.view();
    this.root.className = !v ? '' : v.folded ? 'on fold' : v.cheer ? 'on cheer' : 'on';
    if (!v) { this.root.replaceChildren(); this.mark('', 0); return; }
    const no = `${v.no}/${STEPS.length}`;
    if (v.folded) {
      const b = el('button', { class: 'pill', text: `🌱 ${no}`, title: '첫걸음 이어서 하기' });
      b.onclick = () => this.m.fold(false);
      this.root.replaceChildren(b);
    } else {
      const skip = el('button', { class: 'lk', text: '다른 것 먼저' }), later = el('button', { class: 'lk', text: v.tryout ? '그만하기 ✕' : '나중에 ✕' });
      skip.onclick = () => this.m.skip(); later.onclick = () => this.m.fold(true);
      const links = v.cheer ? [] : [...(v.marks.filter((x) => x !== 'on').length > 1 ? [skip] : []), later];
      this.root.replaceChildren(
        el('div', { class: 't' }, [`🌱 첫걸음${v.tryout ? ' 연습' : ''} `, el('b', { text: no }), el('span', { class: 'r' }, links)]),
        el('div', { class: 'm', text: v.count ? `${v.title} (${v.count})` : v.title }),
        el('div', { class: 'd', text: v.how }),
        el('div', { class: 'p' }, v.marks.map((x) => el('i', { class: x }))),
      );
    }
    this.mark(v.folded ? '' : this.m.glow, this.root.offsetHeight);
  }
  private mark(glow: string, h: number): void {
    const b = document.body;
    if (glow) b.dataset.first = glow; else delete b.dataset.first;
    b.classList.toggle('first-on', h > 0);
    b.style.setProperty('--first', `${h ? h + 6 : 0}px`);
  }
}

/** 다 했다. gift: 보상을 받았나 (연습이면 아니다) */
export function openFirstEnd(gift: boolean, faq: () => void, closed: () => void): void {
  const next: [string, string][] = [
    ['📋 오늘의 미션', '위쪽 📋 를 눌러 보세요. 날마다 세 개씩 나오고 보상은 저절로 들어와요.'],
    ['🎣 더 크게 낚기', '상점의 장비 탭에서 좋은 낚싯대부터 사 보세요. 강화하면 더 좋은 물고기가 나와요.'],
    ['🏠 내 집 짓기', '나무를 캐서 초가집을 지어요. 내 메뉴 → 내 집에서 시작해요. 앞마당에는 밭이 있어요.'],
    ['🎭 같이 놀기', '커피 거리의 그림 퀴즈 · 포커, 광장의 마피아. 채팅으로 같이 하자고 해 보세요.'],
  ];
  const body = el('div', { class: 'first-end' }, [
    el('div', { class: 'big', text: '🎉' }),
    ...(gift ? [el('div', { class: 'rw' }, [el('span', { text: `💰 +${FINISH_GIFT.toLocaleString('ko-KR')}와` }), el('span', { text: '🎖 칭호 "새내기"' })])] : []),
    el('div', { class: 'muted', style: 'text-align:center', text: gift ? '이제 이런 것들을 해 보세요' : '연습을 다 했어요. 이런 것들도 있어요' }),
    ...next.map(([t, d]) => el('div', { class: 'nx' }, [el('b', { text: t }), el('small', { text: d })])),
  ]);
  let asked = false;
  const m = modal('🌱 첫걸음 끝!', body, [
    { label: '🔍 궁금한 것 찾아보기', onClick: () => { asked = true; } },
    { label: '놀러 가기', primary: true, onClick: () => {} },
  ], false, () => { if (asked) faq(); else closed(); });
  withCloseX(m);
}
