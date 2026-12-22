// 폰의 둥근 버튼 가운데 길게 누르거나 아래로 끄는 것의 표시 (2026-12-22, v105, 저장소 주인 요청: 그런 버튼은 쓰는 법이 눈에 보이게).
//  - 길게 누르기 (이모트: 고르기 · 빠따: 사용 설정): 누르고 있는 시간만큼 버튼 둘레의 고리가 차오르고, 다 차면 그 일이 일어난다.
//    톡 치기만 해도 조금 차다가 줄어들어서 "누르고 있으면 뭔가 된다"가 보인다
//  - 아래로 끌기 (이모트 · 🏁: 고정): 평소에는 버튼 아래쪽에 ⌄ 가 있고, 들어온 뒤 한동안 버튼이 스스로 아래로 까딱한다 (한 번이라도 고정해 보면 그 기기에서는 멈춘다).
//    누르면 왼쪽에 "아래로 내리면 고정"이 뜨고, 끌면 버튼이 손가락을 따라 내려오며 고리가 끈 만큼 노랗게 찬다. 다 차면 "떼면 고정"으로 바뀐다
// 고리는 버튼보다 크게 그리고 글은 왼쪽에 둔다: 누르는 동안에는 손가락이 버튼과 그 아래를 다 가린다.
// PC 에는 이런 버튼이 없다: 숫자 키를 꾹 누르면 내 이모트 둘레에 같은 고리가 차오른다 (render.ts drawHoldRing). 톡 치기만 하면 한 줄 안내를 몇 번 띄운다 (keyHint)
// 여기는 모습만이다. 누르고 떼는 것을 받아 일을 하는 쪽은 ui.ts buildMobile, 빛깔과 움직임은 styles.css 의 .cue
import { el } from '../shared/util';

export const LONG_PRESS_MS = 400;  // 길게 눌렀다고 보는 시간. 고리도 이 시간에 다 찬다
export const PIN_DRAG_PX = 36;     // 누른 채 이만큼 아래로 내리면 고정
export const DRAG_START_PX = 10;   // 이만큼 내리면 끌기로 본다 (길게 누르기는 그만둔다: 천천히 끌어도 격자가 열리지 않게)
export const PIN_TIP = { pull: '아래로 내리면 고정', drop: '📌 떼면 고정' } as const;
export const PICK_TIP = { pull: PIN_TIP.pull, drop: '📌 떼면 고르기' } as const; // 아직 쓴 이모트가 없을 때: 떼면 격자가 열리고, 고른 것이 고정된다
export const DRAWER_FOOT = { use: '버튼을 아래로 끌면 고정돼요', pin: '📌 고르면 고정돼요' } as const; // 이모트 고르는 판의 맨 아랫줄
const FOLLOW_MAX_PX = 44;          // 버튼이 손가락을 따라 내려오는 끝

// 누른 채 down 만큼 내려왔을 때 (순수 함수: 테스트가 본다). was: 이미 끌기로 보고 있었나. p: 고정까지 얼마나 왔나 (0~1)
export function dragState(down: number, was: boolean): { dragging: boolean; p: number; y: number; pin: boolean } {
  const dragging = was || down > DRAG_START_PX;
  if (!dragging) return { dragging, p: 0, y: 0, pin: false };
  return { dragging, p: Math.max(0, Math.min(1, down / PIN_DRAG_PX)), y: Math.max(0, Math.min(FOLLOW_MAX_PX, down)), pin: down > PIN_DRAG_PX };
}

const USED_KEY = 'mv-pin-used';   // 이 기기에서 고정해 본 적이 있다 (폰의 끌기 · PC 의 숫자 키)
const HINT_KEY = 'mv-pin-hint';   // PC 의 한 줄 안내를 몇 번 띄웠나
export const KEY_HINT = '💡 숫자 키를 꾹 누르고 있으면 이모트가 고정돼요.';
const KEY_HINT_MAX = 3;
const usedOnce = (): boolean => { try { return localStorage.getItem(USED_KEY) === '1'; } catch { return false; } };
const pinners: HTMLElement[] = [];
// 고정해 봤다: 이제 버튼이 까딱거리지 않고 (⌄ 는 남는다) PC 의 안내도 뜨지 않는다
export function pinLearned(): void {
  try { localStorage.setItem(USED_KEY, '1'); } catch { /* ignore */ }
  for (const b of pinners) b.classList.remove('hint');
}
// PC: 숫자 키를 톡 쳤다. 아직 고정해 본 적이 없으면 몇 번만 알려 준다 (띄울 글, 아니면 null)
export function keyHint(): string | null {
  if (usedOnce()) return null;
  try {
    const n = Number(localStorage.getItem(HINT_KEY)) || 0;
    if (n >= KEY_HINT_MAX) return null;
    localStorage.setItem(HINT_KEY, String(n + 1));
  } catch { return null; }
  return KEY_HINT;
}

// 내가 보낸 글을 누르면 지울 수 있다는 한 줄 (2026-12-22): 눌러 본 적이 없는 기기에서 처음 두 번만 채팅창에 뜬다
const ERASE_KEY = 'mv-erase-hint';
export const ERASE_HINT = '💡 내가 보낸 글을 누르면 지울 수 있어요.';
const ERASE_HINT_MAX = 2;
export function eraseHint(): string | null {
  try {
    const n = Number(localStorage.getItem(ERASE_KEY)) || 0;
    if (n >= ERASE_HINT_MAX) return null;
    localStorage.setItem(ERASE_KEY, String(n + 1));
  } catch { return null; }
  return ERASE_HINT;
}
export function eraseLearned(): void { try { localStorage.setItem(ERASE_KEY, String(ERASE_HINT_MAX)); } catch { /* ignore */ } }

export class PressCue {
  private tip: HTMLElement | null = null;
  private tips: { pull: string; drop: string } = PIN_TIP;
  private dragging = false;
  private popTimer = 0;
  // hold: 길게 누르면 하는 일이 있다. pin: 아래로 끌면 고정된다
  constructor(private btn: HTMLElement, private opt: { hold?: boolean; pin?: boolean }) {
    btn.classList.add('cue');
    btn.style.setProperty('--hold', `${LONG_PRESS_MS}ms`);
    btn.append(el('span', { class: 'ring', html: '<svg viewBox="0 0 84 84"><circle class="bg" cx="42" cy="42" r="38"/><circle class="fg" cx="42" cy="42" r="38" pathLength="100"/></svg>' }));
    if (!opt.pin) return;
    this.tip = el('span', { class: 'tip', text: PIN_TIP.pull });
    btn.append(el('span', { class: 'chev' }), this.tip);
    btn.classList.add('pinnable');
    if (!usedOnce()) btn.classList.add('hint');
    pinners.push(btn);
  }
  // 눌렀다
  down(tips: { pull: string; drop: string } = PIN_TIP): void {
    const c = this.btn.classList;
    window.clearTimeout(this.popTimer);
    this.dragging = false; this.tips = tips;
    if (this.tip) this.tip.textContent = tips.pull;
    c.remove('fired', 'drag', 'pin');
    c.add('press');
    if (this.opt.hold) c.add('fill');
  }
  // 누른 채 아래로 px 만큼 왔다. dragging: 끌기로 본다 · pin: 여기서 떼면 고정된다
  drag(px: number): { dragging: boolean; pin: boolean } {
    const d = dragState(px, this.dragging), c = this.btn.classList;
    if (!d.dragging) return d;
    this.dragging = true;
    c.remove('fill'); c.add('drag'); c.toggle('pin', d.pin);
    this.btn.style.setProperty('--p', d.p.toFixed(3));
    this.btn.style.transform = `translateY(${Math.round(d.y)}px)`;
    if (this.tip) this.tip.textContent = d.pin ? this.tips.drop : this.tips.pull;
    return d;
  }
  // 길게 누르기가 다 찼다: 고리가 퍼지며 사라진다
  fired(): void {
    this.up();
    this.btn.classList.add('fired');
    this.popTimer = window.setTimeout(() => this.btn.classList.remove('fired'), 320);
  }
  // 뗐다 (취소도 같다): 차던 고리는 줄어들고 버튼은 제자리로 돌아간다
  up(): void {
    this.dragging = false;
    this.btn.classList.remove('press', 'fill', 'drag', 'pin');
    this.btn.style.transform = '';
  }
}
