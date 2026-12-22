// 사용 설정 판 (2026-12-22, v103, 저장소 주인 요청): 낚시 대회 중이 아닐 때 TAB 으로 켜고 끈다 (PC. 대회 중의 TAB 은 전처럼 점수판이다).
// 상점 용품 탭에 있는 "자동으로 쓰기" 체크 셋을 그대로 옮겨 놓은 것이다: 미끼 · 빠따 · 어둠의 빠따 먼저 쓰기.
// 넷째 줄은 날라차기 장착·해제다 (2026-12-22, 저장소 주인 요청): 상점 장비 탭의 장착·해제 단추와 같은 것이고, 옆에는 가진 농사 포인트로 찰 수 있는 횟수가 보인다.
// 폰에서는 이모트 버튼 아래의 빠따 버튼을 길게 눌러 켜고 끈다 (2026-12-22, v104. 대회 중에도 된다).
// 값은 상점의 체크 칸과 같은 곳에 적힌다 (미끼 wallet.bu · 빠따 wallet.bo · 어둠의 빠따 먼저는 이 브라우저). 한쪽에서 바꾸면 다른 쪽도 바뀐다.
// - 점수판이 뜨던 자리에 뜨는 비치는 작은 판이다. 떠 있어도 게임 입력을 막지 않는다 (걷기·낚시 그대로)
// - 체크 칸은 input 이 아니라 button 이다: Input 은 input 에 포커스가 있으면 "글을 치는 중"으로 보고 이동 키와 TAB 을 받지 않는다
import { el } from '../shared/util';
import type { WalletMgr } from './wallet';

export interface UseHost {
  wallet: WalletMgr;
  mobile?: boolean;
  kick: { on: () => boolean; set: (on: boolean) => void; left: () => number; listen: (f: () => void) => () => void }; // 날라차기. left: 가진 농사 포인트로 찰 수 있는 횟수, listen: 그 포인트가 바뀌었다
}
interface UseRow { btn: HTMLButtonElement; cnt: HTMLElement; on: () => boolean; count: () => string }
// 판에 적는 글 (상점의 체크 칸과 같은 뜻을 짧게)
export const USE_ROWS = [
  { id: 'bait', text: '미끼 · 던질 때 자동으로 쓰기' },
  { id: 'bat', text: '빠따 · 방어에 막히면 자동으로 쓰기' },
  { id: 'dark', text: '어둠의 빠따 · 빠따보다 먼저 쓰기' },
  { id: 'kick', text: '날라차기 장착 · 밀치기 대신 쓰기' },
] as const;

export const USE_FOOT = { pc: 'TAB 으로 닫기 (대회 중에는 점수판) · B 로 빠따 바꾸기', mobile: '빠따 버튼: 짧게 누르면 바꾸기 · 길게 누르면 이 판' } as const;

export class UsePanel {
  private root: HTMLElement | null = null;
  private off: (() => void) | null = null;
  private rows: UseRow[] = [];
  private busy = false; // 지갑 쓰기가 가는 중이면 또 누른 것을 받지 않는다
  constructor(private h: UseHost) {}

  get shown(): boolean { return !!this.root; }
  toggle(): void { if (this.root) this.close(); else this.open(); }
  sync(): void { if (this.root) this.paint(); } // 판 밖에서 값이 바뀌었다 (상점에서 날라차기를 장착했다)
  close(): void {
    this.off?.(); this.off = null;
    this.root?.remove(); this.root = null; this.rows = [];
  }

  private open(): void {
    const w = this.h.wallet, k = this.h.kick;
    const x = el('button', { class: 'btn small', text: '✕', title: this.h.mobile ? '닫기' : '닫기 (TAB)' });
    x.dataset.quiet = '1';
    x.onclick = () => this.close();
    const head = el('div', { class: 'up-head' }, [el('div', { class: 'up-title', text: '⚙ 사용 설정' }), x]);
    const body = el('div', { class: 'up-body' });
    const num = (n: number) => n.toLocaleString('ko-KR');
    const spec: Record<(typeof USE_ROWS)[number]['id'], { on: () => boolean; count: () => string; set: (on: boolean) => Promise<unknown> | void }> = {
      bait: { on: () => w.baitOn, count: () => `${num(w.bait)}개`, set: (on) => w.setBaitUse(on) },
      bat: { on: () => w.batOn, count: () => `${num(w.bats)}개`, set: (on) => w.setBatUse(on) },
      dark: { on: () => w.darkOn, count: () => `${num(w.darks)}개`, set: (on) => { w.setDarkUse(on); } },
      kick: { on: k.on, count: () => `${num(k.left())}번 남음`, set: k.set },
    };
    for (const r of USE_ROWS) {
      const s = spec[r.id];
      const cnt = el('span', { class: 'up-cnt' });
      const btn = el('button', { class: 'up-row' }, [el('span', { class: 'up-box', text: '✓' }), el('span', { class: 'up-text', text: r.text }), cnt]);
      btn.setAttribute('role', 'checkbox');
      btn.onclick = async (e) => {
        if (!e.isTrusted || this.busy) return;
        btn.blur(); // 포커스를 남기지 않는다 (Space·Enter 가 이 단추로 가지 않게)
        this.busy = true;
        try { await s.set(!s.on()); } finally { this.busy = false; this.paint(); }
      };
      this.rows.push({ btn, cnt, on: s.on, count: s.count });
      body.append(btn);
    }
    const foot = el('div', { class: 'up-foot', text: this.h.mobile ? USE_FOOT.mobile : USE_FOOT.pc });
    this.root = el('div', { id: 'use-panel' }, [head, body, foot]);
    (document.getElementById('hud') || document.getElementById('app') || document.body).append(this.root); // HUD 안에 둔다: 알림(토스트)이 판 위에 보인다
    const offs = [w.listen(() => this.paint()), k.listen(() => this.paint())]; // 미끼·빠따·농사 포인트를 쓰거나 얻으면 가진 수가 바뀐다. 상점에서 체크를 바꿔도 따라 바뀐다
    this.off = () => offs.forEach((f) => f());
    this.paint();
  }

  private paint(): void {
    for (const r of this.rows) {
      const on = r.on();
      r.btn.classList.toggle('on', on);
      r.btn.setAttribute('aria-checked', on ? 'true' : 'false');
      r.cnt.textContent = r.count();
    }
  }
}
