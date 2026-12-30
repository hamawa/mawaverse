import { dodgeVideo, type Box } from '../shared/youtube';
import { el, escapeHtml, fmtTime, isMobile, keyboardUp } from '../shared/util';
import { APP_NAME, EMOTES } from '../shared/config';
import type { Dir } from '../shared/types';
import { PRESETS, getThumb, GROUP_NAMES, type Preset } from './sprites';
import type { LogEntry } from './state';
import type { ChatStop, Partner } from './chat';
import type { BatBtn } from '../shared/shop';
import { eraseAsk, eraseLabel, erasedText } from '../shared/erase';
import { PressCue, pinLearned, eraseHint, eraseLearned, LONG_PRESS_MS, PIN_TIP, PICK_TIP, DRAWER_FOOT } from './pressui';
import type { Input } from './input';

// ---------- 토스트 ----------
// 폰에서 다른 앱에 갔다 오면 타이머가 멈춰 있던 토스트가 한꺼번에 쏟아지던 문제(2026-11-09): 각 토스트에 만료 시각을 적어 두고,
// 화면에 돌아올 때 만료된 것은 바로 지운다. 동시에 TOAST_MAX 개까지만 두고 넘치면 오래된 것부터 지운다
const TOAST_MAX = 3;
// ---- 유튜브 창 비키기 (2026-12-28, 건의. 까닭은 shared/youtube.ts "유튜브 창을 가리지 않기") ----
// 창은 유튜브 창이 스스로 자리를 다시 잡으면서 비켜 준다 (djui.ts layout 이 cover 를 본다). 메뉴·알림은 여기서 영상의 자리를 보고 비킨다
let covered = false;
const windowWatch = new Set<() => void>();
const tellWindows = (): void => { for (const f of windowWatch) f(); };
export function onWindows(f: () => void): () => void { windowWatch.add(f); return () => { windowWatch.delete(f); }; }
/** 지금 화면에 떠 있는 것. window: 창 · all: 화면을 통째로 덮는 안내 (폰의 버튼 설명) */
export function cover(): 'none' | 'window' | 'all' { return covered ? 'all' : modalStack.length ? 'window' : 'none'; }
export function coverScreen(on: boolean): void { if (covered !== on) { covered = on; tellWindows(); } }
// 지금 보이는 유튜브 창의 자리 (없거나 치워 두었으면 null)
function videoBox(): Box | null {
  const e = document.getElementById('dj-panel');
  if (!e || e.classList.contains('away')) return null;
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
}
// 잠깐 뜨는 알림이 영상과 겹치면 영상 아래로 내린다. half: 세로 가운데를 기준으로 놓이는 것 (가운데 배너)
function belowVideo(e: HTMLElement, half = false): void {
  e.style.top = '';
  const v = videoBox(), r = e.getBoundingClientRect();
  if (!v || r.right <= v.left || r.left >= v.right || r.bottom <= v.top || r.top >= v.bottom) return;
  e.style.top = `${Math.round(v.bottom + 8 + (half ? r.height * 0.6 : 0))}px`;
}

let toastRoot: HTMLElement | null = null;
export function toast(msg: string, err = false): void {
  const root = toastHome();
  const t = el('div', { class: 'toast' + (err ? ' err' : ''), text: msg });
  const life = err ? 3500 : 2500;
  t.dataset.until = String(Date.now() + life);
  root.append(t);
  pruneToasts(false);
  belowVideo(root);
  setTimeout(() => fadeToast(t), life);
}
function toastHome(): HTMLElement {
  if (!toastRoot) {
    toastRoot = el('div', { id: 'toasts' }); document.body.append(toastRoot);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pruneToasts(true); });
  }
  return toastRoot;
}
function fadeToast(t: HTMLElement): void { t.style.opacity = '0'; t.style.transition = 'opacity 0.3s'; setTimeout(() => t.remove(), 300); }
function pruneToasts(expired: boolean): void {
  if (!toastRoot) return;
  const list = [...toastRoot.children] as HTMLElement[];
  const now = Date.now();
  for (const t of list) if (expired && Number(t.dataset.until) <= now) t.remove();
  const left = ([...toastRoot.children] as HTMLElement[]).filter((t) => !t.classList.contains('note')); // 맨 윗줄의 내 소식(.note)은 개수에 넣지 않는다
  for (let i = 0; i < left.length - TOAST_MAX; i++) left[i].remove();
}

// ---------- 큰 배너 (신화 등급 공지 등) ----------
// 화면 가운데 몇 초 크게 떴다가 사라진다. 모두에게 같은 순간 보이는 서버 소식용
let bannerEl: HTMLElement | null = null;
let bannerTimer = 0;
export function banner(title: string, sub = '', ms = 4500): void {
  if (!bannerEl) { bannerEl = el('div', { id: 'big-banner' }); document.body.append(bannerEl); }
  bannerEl.replaceChildren(el('div', { class: 'bb-title', text: title }), ...(sub ? [el('div', { class: 'bb-sub', text: sub })] : []));
  bannerEl.classList.remove('on');
  void bannerEl.offsetWidth;
  belowVideo(bannerEl, true);
  bannerEl.classList.add('on');
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => bannerEl?.classList.remove('on'), ms);
}

// ---------- 낚시·채집 한 줄 알림 ----------
// 잡음·놓침·꽝·미끼·나무 같은 내 낚시·채집 소식은 채팅 대신 화면 왼쪽 위(토스트 자리)의 맨 윗줄 한 자리에만 뜬다 (새 것이 오면 교체, 쌓이지 않음). 기록은 도감의 "내 기록" 탭
// 2026-11-18: 화면 아래 가운데에서 옮겼다 (사용자 요청. 남이 낚은 소식이 뜨던 자리에 내 것이 뜬다. 아래쪽 F 안내도 가리지 않는다)
let noteEl: HTMLElement | null = null;
let noteTimer = 0;
const ASK_ENTER_MS = 400;  // 채팅의 물음이 뜨고 이만큼 지나야 Enter 를 대답으로 친다 (한글 조합 중의 Enter 는 두 번 올 때가 있다)
const ASK_FLASH_MS = 2500;
const TYPING_IDLE_MS = 5000;  // 폰: 키보드가 안 보이는데 채팅칸이 열려 있으면 마지막으로 친 뒤 이만큼만 치는 중으로 본다 (Hud.typing)
const TYPING_REST_MS = 1200;  // 채팅칸을 닫은 뒤 이만큼은 아직 치는 중으로 본다: 손이 F 로 돌아올 틈
const NOTE_MS = 2500;
export function catchNote(text: string): void {
  const root = toastHome();
  if (!noteEl) noteEl = el('div', { class: 'toast note' });
  noteEl.textContent = text;
  noteEl.dataset.until = String(Date.now() + NOTE_MS); // 폰에서 다른 앱에 갔다 오면 타이머가 멈춰 있다: 돌아올 때 지난 것은 pruneToasts 가 지운다
  noteEl.remove(); root.prepend(noteEl); // 다시 끼워 넣어 등장 애니메이션을 처음부터
  belowVideo(root);
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => noteEl?.remove(), NOTE_MS);
}

// ---------- 모달 ----------
// enter: 이 창이 맨 위에 떠 있는 동안 Enter 가 이 단추를 누른다 (2026-12-16, 확인 창. 게임에서 Enter 는 채팅 열기라서 world 가 enterTaken 을 보고 비켜 준다)
export interface ModalAction { label: string; onClick: () => void | Promise<void>; primary?: boolean; danger?: boolean; keep?: boolean; enter?: boolean }
const modalStack: HTMLElement[] = []; // Esc 는 가장 위의 모달만 닫는다
export function modal(title: string, body: HTMLElement, actions: ModalAction[] = [], wide = false, onClose?: () => void): { close: () => void; root: HTMLElement } {
  const bg = el('div', { class: 'modal-bg' });
  const box = el('div', { class: 'modal' + (wide ? ' wide' : '') });
  box.append(el('h3', { text: title }), body);
  const row = el('div', { class: 'actions' });
  let onKey: (e: KeyboardEvent) => void = () => {};
  const close = () => {
    const i = modalStack.indexOf(bg); if (i < 0) return; // 이미 닫힘
    modalStack.splice(i, 1);
    bg.remove();
    document.removeEventListener('keydown', onKey, true);
    tellWindows();
    onClose?.();
  };
  let enterBtn: HTMLButtonElement | null = null;
  onKey = (e) => {
    if (modalStack[modalStack.length - 1] !== bg) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    // 글자를 치는 칸(채팅 입력창)의 Enter 는 그 칸의 것이다. 누르고 있어 반복된 Enter 로는 확인하지 않는다 (앞 창의 Enter 를 떼기 전에 다음 창이 저절로 확인되지 않게)
    if (e.key !== 'Enter' || !enterBtn || !e.isTrusted) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    e.preventDefault(); e.stopPropagation(); // 뒤에 있는 단추(방금 누른 "강화")에 포커스가 남아 있어 그 단추가 또 눌리는 것을 막는다
    if (e.repeat) return;
    (t && t.tagName === 'BUTTON' && box.contains(t) ? t : enterBtn).click(); // 이 창의 다른 단추(취소)에 포커스가 있으면 그 단추
  };
  for (const a of actions) {
    const b = el('button', { class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), text: a.label });
    b.onclick = async () => { try { await a.onClick(); if (!a.keep) close(); } catch (e) { toast((e as Error).message || '오류', true); } };
    if (a.enter) { enterBtn = b; bg.dataset.enter = '1'; }
    row.append(b);
  }
  if (actions.length) box.append(row);
  bg.append(box);
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  document.body.append(bg);
  modalStack.push(bg);
  tellWindows();
  document.addEventListener('keydown', onKey, true);
  return { close, root: box };
}

// 떠 있는 창이 있는가. 창이 떠 있어도 게임의 키 입력은 살아 있다(걷기·낚시 당기기는 그대로 된다):
// 키로 창을 여는 곳은 이것을 보고 그 위에 또 열지 않는다 (world.interact. 키 가이드의 Space 도 같은 규칙이다)
export function modalOpen(): boolean { return modalStack.length > 0; }
// 맨 위의 창이 Enter 를 쓰는가 (확인 창): 그동안 Enter 로 채팅을 열지 않는다
export function enterTaken(): boolean { return modalStack[modalStack.length - 1]?.dataset.enter === '1'; }

// 모달 우측 상단에 작은 X 닫기 버튼을 단다
export function withCloseX(m: { close: () => void; root: HTMLElement }): void {
  const x = el('button', { class: 'modal-x', title: '닫기 (Esc)', text: '✕' });
  x.onclick = () => m.close();
  m.root.append(x);
}

// 자세한 도움말 (긴 글 목록). 2026-12-21 부터 도움말의 첫 화면은 helpui.ts 다(PC 는 키보드 그림, 폰은 버튼 설명): 이 창은 거기의 "자세히 보기"로 연다.
// 하나만 열린다. (예전엔 버튼에 포커스가 남아 Space 가 버튼을 다시 눌러 가이드가 겹겹이 열렸다. 2026-11-03)
let keyGuide: { close: () => void } | null = null;
export function openKeyGuide(): void {
  if (keyGuide) return;
  const body = el('div', { class: 'keyguide' });
  body.innerHTML = `<div class="grid">
        <b>방향키 · WASD</b><span>이동</span>
        <b>Shift + 이동</b><span>달리기 (2배 속도)</span>
        <b>Enter · Esc</b><span>채팅 열기 · 닫기 (접속자 모두에게 보임)</span>
        <b>Space</b><span>도움말 열기 · 닫기</span>
        <b>F</b><span>게시판 · 물가에서 낚시 · 벌레 옆에서 채집 · 광장 오락기 · 보물 자리에서 땅 파기</span>
        <b>낚시</b><span>찌가 흔들리면(!) 바로 F. 이동하면 취소</span>
        <b>채집</b><span>풀밭·꽃밭의 벌레가 옆 8칸(대각선 포함)에 있으면 F. 지나가면서도 되고 연타 가능. 달려가면 날아감</span>
        <b>T · G</b><span>말랑이 던지기: 앞 3칸 안의 사람에게(말랑이 보따리가 있으면 앞 4×4칸 모두). 맞으면 1초 비틀, 0.4초 안에 옆으로 피하면 빗나감. 푹신 갑옷은 안 맞음</span>
        <b>Y</b><span>유튜브 화면 켜기 · 끄기. 클럽 안에서, 마와폰이 있으면 어디서나 (모바일은 📺 버튼). 영상 위의 📱 단추에서 다 같이 보기 · 따로 보기 · 다른 사람 영상을 고른다</span>
        <b>Tab</b><span>낚시 대회 점수판. 누르는 동안 보이고, 판의 📌 로 고정하면 누를 때마다 켜고 끈다 (모바일은 🏁 버튼). 대회 중이 아닐 때는 미끼·빠따·날라차기 설정 판을 켜고 끈다 (PC)</span>
        <b>M</b><span>광장의 미니맵을 계속 켜 두기 · 끄기. 평소에는 걸을 때만 보인다 (모바일은 내 메뉴 → 설정). 끌어서 옮길 수 있다. 빨간 점은 나, 하늘색 점은 다른 사람, 보라색은 포탈, 노란 원은 오늘의 보물 구역</span>
        <b>우클릭</b><span>메뉴 (모바일은 캐릭터를 톡 치기)</span>
        <b>💤</b><span>이름 옆에 뜨면 창을 다른 데 두고 자리를 비운 사람. 밀치기·말랑이는 그대로 통한다</span>
        <b>귓속말</b><span>채팅창의 이름이나 캐릭터 메뉴에서 고른다. 입력칸 앞에 받는 사람이 보이는 동안 그 사람에게만 가고, ✕ 를 누르면 모두에게로 돌아온다</span>
        <b>/w 닉네임 글 · /r 글</b><span>쳐서 보내는 귓속말 · 마지막 귓속말에 답장 (Alt+2 귓속말, Alt+1 모두에게)</span>
        <b>내 글 누르기</b><span>채팅창에서 내가 보낸 글을 지운다. 모두의 화면에서 사라진다 (귓속말은 상대의 화면에서)</span>
        <b>🐾</b><span>펫은 레벨마다 걷기가 2.5% 빨라지고, Lv5 부터 달려도 벌레가 안 도망가며, Lv8 부터 밀치기·말랑이·끌기를 막고 80% 로 되받아친다</span>
        <b>1 ~ 9</b><span>이모트. 꾹 누르면 고정된다 (같은 숫자를 다시 누르거나 움직이면 풀린다)</span>
        <b>B</b><span>쓸 빠따 바꾸기: 빠따 → 어둠의 빠따 → 안 쓰기. 상대의 방어에 막힐 때만 쓰인다</span>
        <b>E · R</b><span>밀치기 · 끌기 (쿨타임 공유)</span>
      </div>
      <h4>이모트</h4>
      <div class="emotes">${EMOTES.map((e) => `<span><b>${e.key}</b> ${e.icon} ${e.name} <small>${e.desc}</small></span>`).join('')}</div>
      <h4>모바일</h4>
      <p class="mob">왼쪽 아래 조이스틱을 기울이면 그쪽으로 이동(상·하·좌·우). 오른쪽 버튼은 위부터 🧸 말랑이 · 🧲 끌기(갈고리) · 👊 밀치기 · F · 달리기(누르는 동안), 그 왼쪽에 이모트(짧게: 최근 이모트, 길게: 고르기, 아래로 끌었다 떼기: 고정). 빠따나 미끼가 있으면 이모트 버튼 아래에 빠따 버튼이 생긴다(짧게: 쓸 빠따 바꾸기, 길게: 미끼·빠따·날라차기 설정). 채팅창은 ▾ 로 숨기고 좌측 하단 💬 로 다시 연다. 캐릭터를 톡 치면 그 사람 메뉴.</p>`;
  keyGuide = modal('도움말 · 자세히', body, [], true, () => { keyGuide = null; });
  withCloseX(keyGuide as { close: () => void; root: HTMLElement });
}

// numeric: 폰에서 숫자 키보드를 띄운다 (코인 주기)
export function promptModal(title: string, label: string, initial = '', maxLength = 20, password = false, numeric = false): Promise<string | null> {
  return new Promise((res) => {
    const input = el('input', { type: password ? 'password' : 'text', value: initial, maxlength: String(maxLength) });
    if (numeric) input.setAttribute('inputmode', 'numeric');
    const body = el('div', { class: 'field' }, [el('label', { text: label }), input]);
    const m = modal(title, body, [
      { label: '취소', onClick: () => res(null) },
      { label: '확인', primary: true, onClick: () => res(input.value) },
    ]);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { res(input.value); m.close(); } e.stopPropagation(); });
    setTimeout(() => input.focus(), 50);
  });
}

// Esc·창 바깥 누르기로 닫아도 "취소"로 끝난다 (2026-11-26). 전에는 그렇게 닫으면 끝나지 않아서, 묻기 전에 꺼 둔 단추나 "묻는 중" 표시가 그대로 남았다
// Enter 는 "확인"이다 (2026-12-16, 제보: 강화할 때마다 마우스가 "강화"와 "확인" 사이를 오가야 한다). 관리자 페이지는 지우는 일이 많아 쓰지 않는다 (enter = false)
export function confirmModal(msg: string, okLabel = '확인', enter = true): Promise<boolean> {
  return new Promise((res) => {
    modal('확인', el('p', { text: msg }), [
      { label: '취소', onClick: () => res(false) },
      { label: okLabel, primary: true, enter, onClick: () => res(true) },
    ], false, () => res(false));
  });
}

// ---------- 컨텍스트 메뉴 ----------
export interface MenuItem { label: string; onClick: () => void; danger?: boolean }
let openMenu: HTMLElement | null = null;
export function closeMenu(): void { openMenu?.remove(); openMenu = null; }
// 열려 있는 모달·메뉴·배너를 모두 내린다. 이용 시간이 끝나 게임 화면을 닫을 때 쓴다 (열어 둔 창이 차단 안내 위에 남지 않게)
export function closeOverlays(): void {
  closeMenu();
  for (const bg of modalStack.splice(0)) bg.remove();
  tellWindows();
  bannerEl?.classList.remove('on');
}
export function contextMenu(x: number, y: number, title: string, items: MenuItem[]): void {
  closeMenu();
  const m = el('div', { class: 'ctx-menu' });
  m.append(el('div', { class: 'title', text: title }));
  for (const it of items) {
    const b = el('button', { text: it.label, class: it.danger ? 'danger' : '' });
    b.onclick = () => { closeMenu(); it.onClick(); };
    m.append(b);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  let left = Math.min(x, window.innerWidth - r.width - 8), top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)); // 화면보다 길면 위에 붙이고 메뉴 안에서 스크롤한다
  const v = videoBox();
  if (v) { const d = dodgeVideo({ x: left, y: top, w: r.width, h: r.height }, v, window.innerWidth, window.innerHeight); left = d.x; top = d.y; m.style.maxHeight = `${Math.floor(d.maxH)}px`; }
  m.style.left = `${left}px`;
  m.style.top = `${top}px`;
  openMenu = m;
  setTimeout(() => {
    const off = (e: Event) => { if (!m.contains(e.target as Node)) { closeMenu(); document.removeEventListener('mousedown', off); document.removeEventListener('touchstart', off); } };
    document.addEventListener('mousedown', off);
    document.addEventListener('touchstart', off);
  }, 0);
}

// ---------- 아바타 선택 ----------
export function avatarPicker(selected: string, onSelect: (id: string) => void): HTMLElement {
  const root = el('div', { class: 'avatar-picker' });
  const groups = el('div', { class: 'avatar-groups' });
  const grid = el('div', { class: 'avatar-grid' });
  let cur = selected;
  let group: Preset['group'] = (PRESETS.find((p) => p.id === selected)?.group) || 'm';
  const renderGrid = () => {
    grid.innerHTML = '';
    for (const p of PRESETS.filter((x) => x.group === group)) {
      const box = el('div', { class: 'av' + (p.id === cur ? ' selected' : ''), title: p.name });
      const th = getThumb(p.id);
      const cv = document.createElement('canvas'); cv.width = th.width; cv.height = th.height; cv.getContext('2d')!.drawImage(th, 0, 0);
      box.append(cv, el('span', { text: p.name }));
      box.onclick = () => { cur = p.id; onSelect(p.id); grid.querySelectorAll('.av').forEach((e) => e.classList.remove('selected')); box.classList.add('selected'); };
      grid.append(box);
    }
  };
  for (const g of ['m', 'f', 'x'] as const) {
    const b = el('button', { class: 'btn small' + (g === group ? ' primary' : ''), text: GROUP_NAMES[g] });
    b.onclick = () => { group = g; groups.querySelectorAll('button').forEach((x) => x.classList.remove('primary')); b.classList.add('primary'); renderGrid(); };
    groups.append(b);
  }
  renderGrid();
  root.append(groups, grid);
  return root;
}

// ---------- 로그인 / 회원가입 ----------
export interface LoginHandlers {
  onLogin: (id: string, pw: string) => Promise<void>;
  onSignup: (id: string, pw: string, nick: string, avatar: string, extra: { realName: string; reason: string; agreed: boolean }) => Promise<void>;
}
export function showLoginScreen(root: HTMLElement, h: LoginHandlers, message = ''): void {
  root.innerHTML = '';
  const screen = el('div', { class: 'screen' });
  const card = el('div', { class: 'card' });
  card.append(el('h1', { text: APP_NAME }), el('div', { class: 'sub', text: '우리끼리 모이는 작은 마을' }));
  const tabs = el('div', { class: 'tabs' });
  const tabLogin = el('button', { class: 'active', text: '로그인' });
  const tabSignup = el('button', { text: '회원가입' });
  tabs.append(tabLogin, tabSignup);
  const err = el('div', { class: 'error', text: message });
  const idIn = el('input', { type: 'text', autocomplete: 'username', placeholder: '아이디' });
  const pwIn = el('input', { type: 'password', autocomplete: 'current-password', placeholder: '비밀번호' });
  const nickIn = el('input', { type: 'text', placeholder: '닉네임 (2~12자, 공백 없이)', maxlength: '12' });
  // 가입 신청에만 받는 것: 실명·가입 사유(관리자만 본다)와 개인정보 수집 동의
  const nameIn = el('input', { type: 'text', autocomplete: 'name', placeholder: '실명', maxlength: '20' });
  const reasonIn = el('input', { type: 'text', placeholder: '가입 사유 한 줄', maxlength: '100' });
  const agreeIn = el('input', { type: 'checkbox' });
  let avatar = PRESETS[Math.floor(Math.random() * PRESETS.length)].id;
  const picker = avatarPicker(avatar, (id) => { avatar = id; });
  const signupOnly = el('div', { style: 'display:none' }, [
    el('div', { class: 'field' }, [el('label', { text: '실명 (관리자만 볼 수 있어요)' }), nameIn]),
    el('div', { class: 'field' }, [el('label', { text: '닉네임' }), nickIn]),
    el('div', { class: 'field' }, [el('label', { text: '가입 사유' }), reasonIn]),
    el('div', { class: 'field' }, [el('label', { text: '캐릭터 외형 (나중에 바꿀 수 있어요)' }), picker]),
    el('label', { class: 'muted', style: 'display:flex;gap:8px;align-items:flex-start;margin-bottom:10px;cursor:pointer' }, [agreeIn, el('span', { text: '[필수] 개인정보 수집에 동의합니다. 수집 항목: 실명, 가입 사유 · 목적: 가입 승인 확인 · 보관: 탈퇴 또는 거절 시까지(이후 즉시 삭제). 동의하지 않으면 가입할 수 없습니다.' })]),
  ]);
  const submit = el('button', { class: 'btn primary', text: '입장', style: 'width:100%;padding:12px' });
  let mode: 'login' | 'signup' = 'login';
  const setMode = (m: 'login' | 'signup') => {
    mode = m;
    tabLogin.classList.toggle('active', m === 'login');
    tabSignup.classList.toggle('active', m === 'signup');
    signupOnly.style.display = m === 'signup' ? 'block' : 'none';
    submit.textContent = m === 'login' ? '입장' : '가입 신청';
    pwIn.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    err.textContent = '';
  };
  tabLogin.onclick = () => setMode('login');
  tabSignup.onclick = () => setMode('signup');
  const go = async () => {
    err.textContent = '';
    submit.disabled = true;
    try {
      if (mode === 'login') await h.onLogin(idIn.value, pwIn.value);
      else await h.onSignup(idIn.value, pwIn.value, nickIn.value, avatar, { realName: nameIn.value, reason: reasonIn.value, agreed: agreeIn.checked });
    } catch (e) {
      err.textContent = (e as Error).message || '오류가 발생했습니다.';
    } finally { submit.disabled = false; }
  };
  submit.onclick = go;
  [idIn, pwIn, nickIn, nameIn, reasonIn].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
  card.append(tabs,
    el('div', { class: 'field' }, [el('label', { text: '아이디' }), idIn]),
    el('div', { class: 'field' }, [el('label', { text: '비밀번호' }), pwIn]),
    signupOnly, err, submit,
    el('p', { class: 'muted', style: 'margin:12px 0 0', text: '어떤 브라우저에서든 같은 아이디/비밀번호로 로그인하면 같은 캐릭터로 접속됩니다. 비밀번호를 잊으면 관리자에게 문의하세요.' }));
  screen.append(card);
  root.append(screen);
  setTimeout(() => idIn.focus(), 50);
}

export function showAdminChoice(root: HTMLElement, nick: string, onEnter: () => void, onAdmin: () => void, onLogout: () => void): void {
  root.innerHTML = '';
  const screen = el('div', { class: 'screen' });
  const card = el('div', { class: 'card' });
  card.append(el('h1', { text: APP_NAME }), el('div', { class: 'sub', text: `${nick} 님, 어디로 갈까요?` }));
  const enter = el('button', { class: 'btn primary', text: '🏘 서버 입장' });
  const admin = el('button', { class: 'btn', text: '🛠 관리자 모드' });
  enter.onclick = onEnter; admin.onclick = onAdmin;
  const lo = el('button', { class: 'btn small', text: '로그아웃', style: 'margin-top:14px' });
  lo.onclick = onLogout;
  card.append(el('div', { class: 'choice' }, [enter, admin]), lo);
  screen.append(card); root.append(screen);
}

export function showMessageScreen(root: HTMLElement, title: string, msg: string, button?: { label: string; onClick: () => void }, button2?: { label: string; onClick: () => void }): void {
  root.innerHTML = '';
  const screen = el('div', { class: 'screen' });
  const card = el('div', { class: 'card' });
  card.append(el('h1', { text: title }), el('p', { html: escapeHtml(msg).replace(/\n/g, '<br>') }));
  if (button) { const b = el('button', { class: 'btn primary', text: button.label }); b.onclick = button.onClick; card.append(b); }
  if (button2) { const b = el('button', { class: 'btn', text: button2.label, style: 'margin-left:8px' }); b.onclick = button2.onClick; card.append(b); }
  screen.append(card); root.append(screen);
}

// ---------- 게임 HUD ----------
export interface HudHandlers {
  sendChat: (text: string) => void | Promise<void>;
  canErase: (e: LogEntry) => boolean;           // 채팅창의 이 줄을 지울 수 있는가 (내 글·내 귓속말. 관리자는 모두에게 보이는 글)
  eraseChat: (e: LogEntry) => Promise<boolean>; // 모두의(귓속말은 상대의) 화면에서 지우기. 서버 도우미를 다녀온다
  // 귓속말의 받는 사람과 보내기 전의 확인 (2026-12-30. chat.ts "귓속말의 받는 사람")
  chatCheck: (text: string) => ChatStop | null;       // 보내면 안 되는 글이면 까닭과 고를 것
  chatChoose: (text: string, to: Partner | null) => ChatStop | null; // 물음에 답했다: 그 사람에게 또는 모두에게. 그사이 보낼 수 없게 됐으면 까닭
  chatTyped: (value: string) => string | null;        // 치는 도중 "/w 닉 " 이 되면 받는 사람으로 옮기고 남은 글을 돌려준다
  chatTo: (to: Partner | null) => void;               // 받는 사람을 정한다 (null 이면 모두에게)
  openMyMenu: (x: number, y: number) => void;
  openPlayerMenu: (uid: string, x: number, y: number) => void;
  onlineList: () => { uid: string; nick: string; where: string }[]; // where: 그 사람이 있는 맵 이름 (접속자 목록에 보인다)
  emote: (id: number) => void;
  emoteHold: (id: number) => void;    // 이모트 고정 (폰의 이모트 버튼을 아래로 끌었다 뗐다. 2026-12-22)
  emoteFree: () => boolean;           // 고정 풀기 (고정돼 있었으면 true)
  interact: () => void;
  openShop: () => void;
  openMissions: () => void;            // 미션 창 (위쪽 📋. 2026-12-30)
  toss: () => void;
  tv: () => void;                     // 유튜브 화면 켜고 끄기 (폰의 📺 버튼. PC 는 Y 키)
  batCycle: () => void;               // 쓸 빠따 바꾸기 (폰의 빠따 버튼을 짧게. PC 는 B 키)
  useSettings: () => void;            // 미끼·빠따·날라차기 사용 설정 판 켜고 끄기 (빠따 버튼을 길게. PC 는 TAB)
  boardHold: (on: boolean) => void;   // 낚시 대회 점수판: 🏁 버튼을 눌렀다/뗐다
  boardPin: () => void;               // 🏁 버튼을 누른 채 아래로 내렸다 뗐다: 점수판 고정
  sound: () => boolean; // 소리 버튼: 켜고 끈 뒤 지금 켜져 있는지 돌려준다 (2026-11-18)
  help: () => void;     // 도움말 (2026-12-21, helpui.ts): PC 는 키보드 그림, 폰은 버튼 설명
  soundOn: boolean;     // 처음 그릴 때의 상태
  input: Input;
  myUid: string;
}

export class Hud {
  root: HTMLElement;
  chatBox: HTMLElement;
  chatLog: HTMLElement;
  chatNew: HTMLElement;        // 로그를 위로 올려 둔 동안 온 새 글 알림 (로그 바닥, 누르면 맨 아래로)
  private chatNewCount = 0;
  private chatNewId = '';      // 그 알림에 보이는 글의 열쇠 (그 글이 지워지면 알림의 글도 바꾼다)
  chatInput: HTMLInputElement;
  private chatTo!: HTMLElement;   // 귓속말의 받는 사람 (입력칸 앞. 없으면 숨는다)
  private chatAsk!: HTMLElement;  // 보내지 않은 까닭 · 물음 (입력칸 바로 위 한 줄)
  chatShow: HTMLElement;       // 채팅을 숨겼을 때 좌측 하단에 남는 💬 (모바일)
  private unread = 0;
  onlinePill: HTMLElement;
  coinPill: HTMLElement;
  private missionPill!: HTMLElement;
  announce: HTMLElement;
  hintPill: HTMLElement;
  private soundBtn!: HTMLButtonElement;
  readonly mobile = isMobile();
  private tvBtn: HTMLElement | null = null;    // 폰의 📺 버튼 (쓸 수 있을 때만 보인다: 클럽 안이거나 마와폰 보유)
  private scoreBtn: HTMLElement | null = null; // 폰의 🏁 버튼 (낚시 대회 중에만 보인다)
  private pushBtn: HTMLElement | null = null;  // 폰의 👊 밀치기 버튼. 마피아가 처치할 수 있을 때는 🔪 로 바뀐다 (2026-12-10. 누르면 world.userEmote 가 처치로 보낸다)
  private emoteBtn: HTMLElement | null = null; // 폰의 이모트 버튼 (고정해 두면 빛깔이 바뀐다. 2026-12-22)
  setEmoteHeld(on: boolean): void { this.emoteBtn?.classList.toggle('held', on); }
  private batBtn: HTMLElement | null = null;   // 폰의 빠따 버튼 (이모트 버튼 아래. 빠따나 미끼가 있을 때만 보인다. 2026-12-22)
  private killOn = false;
  setKillBtn(on: boolean): void {
    if (!this.pushBtn || on === this.killOn) return;
    this.killOn = on;
    this.pushBtn.textContent = on ? '🔪' : '👊'; this.pushBtn.title = on ? '처치' : '밀치기';
    this.pushBtn.classList.toggle('kill', on);
  }
  setBatBtn(v: BatBtn | null): void {
    const b = this.batBtn;
    if (!b) return;
    (b.parentElement as HTMLElement).style.display = v ? '' : 'none';
    if (!v) return;
    b.classList.remove('on', 'dark', 'off'); b.classList.add(v.look); // 누르는 중의 표시(pressui.ts)는 건드리지 않는다
    (b.children[0] as HTMLElement).textContent = v.icon; (b.children[1] as HTMLElement).textContent = v.badge;
  }
  setTvBtn(on: boolean): void { if (this.tvBtn) this.tvBtn.style.display = on ? '' : 'none'; }
  setScoreBtn(on: boolean): void { if (this.scoreBtn) this.scoreBtn.style.display = on ? '' : 'none'; }

  constructor(parent: HTMLElement, private h: HudHandlers) {
    this.root = el('div', { id: 'hud' });
    this.root.addEventListener('click', (e) => { const b = (e.target as HTMLElement | null)?.closest?.('button'); if (b) b.blur(); });
    parent.append(this.root);
    if (this.mobile) document.body.classList.add('mobile');

    // 상단 바
    const top = el('div', { id: 'topbar' });
    this.onlinePill = el('div', { class: 'pill', html: `<span class="app">${APP_NAME} · </span>접속 <b>0</b>명` });
    this.onlinePill.onclick = () => this.showOnlineList();
    this.coinPill = el('div', { class: 'pill coin', text: '💰 0', title: '상점 열기' });
    this.coinPill.onclick = () => h.openShop();
    // 미션 (2026-12-30): PC 는 코인 옆의 알약, 폰은 오른쪽 버튼 줄의 아이콘 (왼쪽에 셋을 두면 둘째 줄로 밀려 알림에 가려진다)
    this.missionPill = this.mobile ? el('button', { class: 'btn small mission', title: '오늘의 미션', text: '📋' }, [el('span', { class: 'n' })]) : el('div', { class: 'pill mission', title: '오늘의 미션', text: '📋 ' }, [el('span', { class: 'n' })]);
    this.missionPill.onclick = () => h.openMissions();
    const left = el('div', { class: 'top-left' }, [this.onlinePill, this.coinPill, ...(this.mobile ? [] : [this.missionPill])]);
    const helpBtn = el('button', { class: 'btn small', text: this.mobile ? '❔' : '❔ 도움말' });
    helpBtn.onclick = () => h.help();
    const menuBtn = el('button', { class: 'btn small', text: this.mobile ? '☰' : '☰ 내 메뉴' });
    menuBtn.onclick = (e) => h.openMyMenu(e.clientX || window.innerWidth - 160, 40);
    // 소리 버튼 (2026-11-18): 누르면 바로 켜지고 꺼진다. 음량은 내 메뉴의 설정
    this.soundBtn = el('button', { class: 'btn small', title: '소리 켜기·끄기', 'data-quiet': '1' }) as HTMLButtonElement;
    this.setSound(h.soundOn);
    this.soundBtn.onclick = () => this.setSound(h.sound());
    const right = el('div', { class: 'top-right' }, [...(this.mobile ? [this.missionPill] : []), this.soundBtn, helpBtn, menuBtn]);
    top.append(left, right);
    this.root.append(top);
    this.announce = el('div', { id: 'announce', style: 'display:none' });
    this.root.append(this.announce);
    this.hintPill = el('div', { id: 'hint', style: 'display:none' }); // 바닥 가운데 상호작용 안내 (F 게시판 …). 투명 배경 + 글자 그림자
    this.root.append(this.hintPill);

    // 채팅
    this.chatBox = el('div', { id: 'chat' });
    this.chatLog = el('div', { id: 'chat-log' });
    this.chatNew = el('button', { id: 'chat-new', type: 'button', title: '맨 아래로' });
    this.chatNew.onclick = () => this.scrollChatBottom();
    this.chatLog.addEventListener('scroll', () => { if (this.chatAtBottom()) this.hideChatNew(); }); // 직접 끝까지 내리면 알림을 치운다
    const logWrap = el('div', { id: 'chat-log-wrap' }, [this.chatLog, this.chatNew]);
    this.chatInput = el('input', { id: 'chat-input', type: 'text', placeholder: 'Enter 를 눌러 채팅 입력', maxlength: '120', autocomplete: 'off' });
    const row = el('div', { id: 'chat-input-row' });
    this.chatTo = el('div', { id: 'chat-to' });
    this.chatAsk = el('div', { id: 'chat-ask' });
    const toggle = el('button', { id: 'chat-toggle', class: 'btn small', text: '?' });
    toggle.onclick = () => h.help();
    const hide = el('button', { id: 'chat-hide', class: 'btn small', text: '▾', title: '채팅창 숨기기' });
    hide.onclick = () => this.setChatHidden(true); // 묻지 않는다 (v119 에 넣었던 확인 창은 v120 에 뺐다: 저장소 주인이 말한 것은 보낸 글을 지울 때였다)
    row.append(this.chatTo, this.chatInput, hide, toggle);
    this.chatBox.append(logWrap, this.chatAsk, row);
    this.chatShow = el('button', { id: 'chat-show', class: 'btn small', title: '채팅창 보기' });
    this.chatShow.append(document.createTextNode('💬'), el('span', { class: 'badge' }));
    this.chatShow.onclick = () => this.setChatHidden(false);
    this.root.append(this.chatShow);
    let hidden = false;
    try { hidden = localStorage.getItem('mv-chat-hidden') === '1'; } catch { /* ignore */ }
    if (hidden) this.setChatHidden(true); // 폰만 기억하던 것을 PC 도 (2026-12-21 밤: PC 에서도 숨길 수 있다)
    this.root.append(this.chatBox);
    this.chatInput.addEventListener('focus', () => { h.input.enabled = false; h.input.releaseAll(); });
    this.chatInput.addEventListener('blur', () => { h.input.enabled = true; });
    for (const t of ['focus', 'input', 'keydown', 'blur']) this.chatInput.addEventListener(t, () => { this.typedAt = performance.now(); });
    this.chatInput.addEventListener('input', (e) => {
      this.hideAsk(); // 글을 고쳤으면 앞의 물음은 지난 이야기다
      const rest = (e as InputEvent).isComposing ? null : h.chatTyped(this.chatInput.value); // 한글을 조합하는 중에는 입력칸을 건드리지 않는다
      if (rest !== null) this.chatInput.value = rest;
    });
    this.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const pick = this.askPick;
        if (pick) { if (!e.repeat && performance.now() - this.askAt > ASK_ENTER_MS) pick(); return; } // 귓속말로 보낼지 묻는 중: Enter 는 귓속말 쪽이다 (모두에게는 눌러서만)
        const v = this.chatInput.value, stop = v.trim() ? h.chatCheck(v) : null;
        if (stop) { this.showStop(stop); return; } // 보내지 않았다: 글도 커서도 그대로 둔다
        this.chatInput.value = '';
        if (v.trim()) void h.sendChat(v);
        if (!this.mobile) this.chatInput.blur(); // 모바일은 입력창이 열린 채로 이어서 친다
      } else if (e.key === 'Escape') { this.hideAsk(); this.chatInput.blur(); }
    });

    // 모바일 컨트롤
    if (this.mobile) this.buildMobile();
  }

  private buildMobile(): void {
    const h = this.h;
    // 조이스틱: 왼쪽 아래 채팅창 위. 기울인 방향(상하좌우 중 큰 축)으로 누르고 있는 동안 이동. 가운데는 데드존
    const joy = el('div', { id: 'joy' });
    const knob = el('div', { class: 'knob' });
    joy.append(knob);
    const KNOB_MAX = 34, DEAD = 14;
    let joyId: number | null = null, joyDir: Dir | null = null;
    const setJoy = (d: Dir | null) => {
      if (d === joyDir) return;
      if (joyDir !== null) h.input.release(joyDir);
      joyDir = d;
      if (d !== null) h.input.press(d);
      joy.classList.toggle('active', d !== null);
    };
    const onJoy = (e: PointerEvent) => {
      const r = joy.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy) || 1, k = Math.min(len, KNOB_MAX) / len;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      if (len < DEAD) { setJoy(null); return; }
      setJoy(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : (dy < 0 ? 3 : 0));
    };
    joy.addEventListener('pointerdown', (e) => {
      if (joyId !== null) return;
      e.preventDefault(); joyId = e.pointerId;
      try { joy.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
      onJoy(e);
    });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) onJoy(e); });
    const joyEnd = (e: PointerEvent) => { if (e.pointerId !== joyId) return; joyId = null; setJoy(null); knob.style.transform = ''; };
    joy.addEventListener('pointerup', joyEnd);
    joy.addEventListener('pointercancel', joyEnd);

    // 오른쪽 버튼 열: 위부터 말랑이 · 끌기(갈고리) · 밀치기 · F · 달리기. 이모트 버튼은 그 왼쪽(F 옆)에 따로 둔다
    // (2026-11-12. 그 전엔 밀치기·끌기가 이모트 서랍 안에 있어 쓰기 불편했다. 전용 버튼이 생긴 둘은 서랍에서 뺀다)
    const ACTION_EMOTES = new Set([10, 14]);
    const m = el('div', { id: 'mobile' });
    m.addEventListener('contextmenu', (e) => e.preventDefault());
    const btns = el('div', { id: 'mbtns' });
    let lastEmote = 0;
    try { lastEmote = Number(localStorage.getItem('mv-last-emote')) || 0; } catch { /* ignore */ }
    if (ACTION_EMOTES.has(lastEmote)) lastEmote = 0;
    const iconOf = (id: number) => EMOTES.find((e) => e.id === id)?.icon || '😀';
    const eIc = el('span', { class: 'ic', text: iconOf(lastEmote) });
    const eB = el('button', { class: 'emote', title: '이모트 (짧게: 최근 이모트, 길게: 고르기, 아래로 끌기: 고정)' }, [eIc]);
    const eCue = new PressCue(eB, { hold: true, pin: true }); // 누르는 동안의 표시 (pressui.ts)
    this.emoteBtn = eB;
    const drawer = el('div', { id: 'emote-drawer' }), drawerFoot = el('div', { class: 'foot' });
    const outside = (e: Event) => { if (!drawer.contains(e.target as Node) && !eB.contains(e.target as Node)) closeDrawer(); };
    let pinNext = false; // 격자에서 고르는 이모트를 고정한다 (아직 쓴 이모트가 없는데 아래로 끌었다)
    const closeDrawer = () => { pinNext = false; drawer.classList.remove('open'); document.removeEventListener('pointerdown', outside, true); };
    const openDrawer = (pin = false) => { pinNext = pin; drawerFoot.textContent = pin ? DRAWER_FOOT.pin : DRAWER_FOOT.use; drawer.classList.add('open'); setTimeout(() => document.addEventListener('pointerdown', outside, true), 0); };
    const useEmote = (id: number, pin = false) => {
      lastEmote = id; eIc.textContent = iconOf(id);
      try { localStorage.setItem('mv-last-emote', String(id)); } catch { /* ignore */ }
      if (pin) { h.emoteHold(id); pinLearned(); } else h.emote(id);
    };
    for (const e of EMOTES) { if (ACTION_EMOTES.has(e.id)) continue; const b = el('button', { text: e.icon, title: e.name }); b.onclick = (ev) => { if (!ev.isTrusted) return; useEmote(e.id, pinNext); closeDrawer(); }; drawer.append(b); } // isTrusted: 스크립트가 만든 가짜 클릭은 무시
    drawer.append(drawerFoot);
    let eTimer = 0, eDone = false; // 길게 눌러 격자를 연 뒤의 pointerup 은 무시
    // 누른 채 아래로 내렸다 떼면 최근 이모트를 고정한다 (2026-12-22, 저장소 주인 요청. 🏁 버튼과 같은 동작). 고정돼 있을 때 톡 치면 풀린다
    let eId: number | null = null, eY = 0, ePin = false;
    eB.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted || eId !== null) return;
      e.preventDefault(); eDone = false; eId = e.pointerId; eY = e.clientY; ePin = false;
      try { eB.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
      eCue.down(lastEmote ? PIN_TIP : PICK_TIP);
      eTimer = window.setTimeout(() => { eDone = true; eCue.fired(); openDrawer(); }, LONG_PRESS_MS);
    });
    eB.addEventListener('pointermove', (e) => {
      if (e.pointerId !== eId || eDone) return;
      const d = eCue.drag(e.clientY - eY);
      if (d.dragging) clearTimeout(eTimer); // 끌기 시작했다: 천천히 끌어도 격자가 열리지 않게
      ePin = d.pin;
    });
    eB.addEventListener('pointerup', (e) => {
      if (!e.isTrusted || e.pointerId !== eId) return;
      e.preventDefault(); clearTimeout(eTimer); eId = null;
      if (eDone) return;
      eDone = true; eCue.up();
      if (ePin) { if (lastEmote) { closeDrawer(); useEmote(lastEmote, true); } else openDrawer(true); return; }
      if (h.emoteFree()) return;
      if (drawer.classList.contains('open')) closeDrawer();
      else if (lastEmote) useEmote(lastEmote);
      else openDrawer();
    });
    const eCancel = () => { clearTimeout(eTimer); if (!eDone) eCue.up(); eDone = true; eId = null; };
    eB.addEventListener('pointercancel', eCancel); eB.addEventListener('pointerleave', eCancel);
    const act = (text: string, title: string, fn: () => void) => { const b = el('button', { text, title }); b.onclick = (e) => { if (e.isTrusted) fn(); }; return b; }; // isTrusted: 스크립트가 만든 가짜 클릭은 무시
    const tB = act('🧸', '말랑이 던지기 (앞 3칸)', () => h.toss());
    const pullB = act('🧲', '끌기 · 갈고리', () => h.emote(14));
    const pushB = act('👊', '밀치기', () => h.emote(10));
    const fB = act('F', '상호작용', () => h.interact());
    const rB = el('button', { class: 'run', text: '🏃', title: '달리기 (누르는 동안)' });
    const runOn = (e: Event) => { e.preventDefault(); h.input.setRun(true); rB.classList.add('on'); };
    const runOff = (e: Event) => { e.preventDefault(); h.input.setRun(false); rB.classList.remove('on'); };
    rB.addEventListener('pointerdown', runOn);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) rB.addEventListener(t, runOff);
    // 빠따 버튼 (2026-12-22, v104, 저장소 주인 요청: 폰에서는 상점까지 가야 바꿀 수 있었다): 지금 쓸 빠따와 남은 수가 보인다. 짧게 누르면 빠따 → 어둠의 빠따 → 안 쓰기,
    // 길게 누르면 미끼·빠따 사용 설정 판 (usepanel.ts). 빠따나 미끼를 가진 사람에게만 보인다 (world 가 setBatBtn 으로 켠다)
    const bB = el('button', { title: '빠따 바꾸기 (길게: 미끼·빠따 사용 설정)' }, [el('span', { class: 'ic' }), el('span', { class: 'cnt' })]);
    const bCue = new PressCue(bB, { hold: true });
    let bTimer = 0, bDone = true;
    bB.addEventListener('pointerdown', (e) => { if (!e.isTrusted) return; e.preventDefault(); bDone = false; bCue.down(); clearTimeout(bTimer); bTimer = window.setTimeout(() => { bDone = true; bCue.fired(); h.useSettings(); }, LONG_PRESS_MS); });
    bB.addEventListener('pointerup', (e) => { if (!e.isTrusted) return; e.preventDefault(); clearTimeout(bTimer); if (bDone) return; bDone = true; bCue.up(); h.batCycle(); });
    const bCancel = () => { clearTimeout(bTimer); if (!bDone) bCue.up(); bDone = true; };
    bB.addEventListener('pointercancel', bCancel); bB.addEventListener('pointerleave', bCancel);
    const bWrap = el('div', { id: 'mbtn-bat' }, [bB]);
    bWrap.style.display = 'none';
    this.batBtn = bB;
    // 📺 유튜브 화면 · 🏁 대회 점수판 (2026-11-24, 사용자 요청): 말랑이 위에 📺, 그 위에 🏁. 쓸 수 있을 때만 보인다 (world 가 켠다)
    const tvB = act('📺', '유튜브 화면 켜기 · 끄기', () => h.tv());
    tvB.classList.add('tv'); tvB.style.display = 'none';
    // 🏁 는 누르고 있는 동안 점수판이 보이고, 누른 채 아래로 내렸다 떼면 고정된다
    const scB = el('button', { class: 'score', title: '낚시 대회 점수판 (누르는 동안 보기 · 아래로 내렸다 떼면 고정)' }, [el('span', { class: 'ic', text: '🏁' })]);
    const scCue = new PressCue(scB, { pin: true });
    scB.style.display = 'none';
    let scId: number | null = null, scY = 0, scPin = false;
    scB.addEventListener('pointerdown', (e) => {
      if (!e.isTrusted || scId !== null) return;
      e.preventDefault(); scId = e.pointerId; scY = e.clientY; scPin = false;
      try { scB.setPointerCapture(e.pointerId); } catch { /* 합성 이벤트 등 */ }
      scCue.down(); h.boardHold(true);
    });
    scB.addEventListener('pointermove', (e) => { if (e.pointerId === scId) scPin = scCue.drag(e.clientY - scY).pin; });
    const scEnd = (e: PointerEvent) => { if (e.pointerId !== scId) return; scId = null; scCue.up(); if (scPin && e.type === 'pointerup') { h.boardPin(); pinLearned(); } h.boardHold(false); };
    scB.addEventListener('pointerup', scEnd); scB.addEventListener('pointercancel', scEnd);
    this.tvBtn = tvB; this.scoreBtn = scB; this.pushBtn = pushB;
    btns.append(scB, tvB, tB, pullB, pushB, fB, rB);
    const eWrap = el('div', { id: 'mbtn-emote' });
    eWrap.append(eB);
    m.append(joy, btns, bWrap, eWrap, drawer);
    this.root.append(m);
  }

  focusChat(prefill?: string): void {
    if (!this.mobile && this.chatHidden()) this.setChatHidden(false); // PC 에서 채팅창을 숨겨 둔 채 Enter 를 누르면 다시 펴서 친다
    if (prefill !== undefined) this.chatInput.value = prefill;
    this.chatInput.focus();
    const len = this.chatInput.value.length;
    this.chatInput.setSelectionRange(len, len);
  }
  blurChat(): void {
    if (/^\/(all|w|r)\s*$/.test(this.chatInput.value)) this.chatInput.value = ''; // 단축키로 넣은 명령만 남아 있으면 비운다
    this.hideAsk();
    this.chatInput.blur();
  }
  // ---- 귓속말의 받는 사람과 물음 (2026-12-30) ----
  // 입력칸 앞에 받는 사람을 늘 보여 준다. ✕ 만 눌러서 푼다: 이름까지 누를 수 있게 하면 폰에서 입력칸을 누르려다 풀려서, 귓속말이 모두에게 갈 수 있다
  setWhisper(v: { nick: string; here: boolean } | null): void {
    const row = this.chatTo.parentElement!;
    row.classList.toggle('whisper', !!v); row.classList.toggle('gone', !!v && !v.here);
    this.chatInput.placeholder = v ? (v.here ? `${v.nick} 님에게만 보여요` : '상대가 나갔어요') : 'Enter 를 눌러 채팅 입력';
    if (!v) { this.chatTo.replaceChildren(); return; }
    const x = el('button', { type: 'button', class: 'x', text: '✕', title: '모두에게 보이는 채팅으로' });
    x.addEventListener('pointerdown', (e) => e.preventDefault()); // 글을 치던 중이면 입력칸(폰은 키보드)을 닫지 않는다
    x.onclick = () => { this.h.chatTo(null); this.flashAsk('이제 모두에게 보이는 채팅이에요.'); };
    const nm = el('span', { class: 'nm', text: v.here ? `🔒 ${v.nick}` : `${v.nick} (나감)` });
    nm.onclick = () => this.chatInput.focus();
    this.chatTo.replaceChildren(nm, x);
  }
  // 이 사람에게 귓속말: 이름을 누르거나 메뉴에서 골랐다
  whisper(to: Partner): void { this.h.chatTo(to); this.focusChat(); }
  private askPick: (() => void) | null = null; // 묻는 중에 Enter 를 치면 할 일
  private askAt = 0;
  private askTimer = 0;
  hideAsk(): void { clearTimeout(this.askTimer); this.askPick = null; this.chatAsk.replaceChildren(); this.chatAsk.classList.remove('on'); }
  private flashAsk(text: string): void {
    this.hideAsk();
    this.chatAsk.append(el('span', { text })); this.chatAsk.classList.add('on');
    this.askTimer = window.setTimeout(() => this.hideAsk(), ASK_FLASH_MS);
  }
  private showStop(s: ChatStop): void {
    const buttons: HTMLElement[] = [], done = (text: string, to: Partner | null) => (): void => {
      const stop = this.h.chatChoose(text, to);
      if (stop) { this.showStop(stop); return; } // 친 글은 입력칸에 그대로 둔다 (다시 Enter 를 치면 처음부터 다시 본다)
      this.hideAsk(); this.chatInput.value = '';
      if (!this.mobile) this.chatInput.blur();
    };
    const add = (label: string, cls: string, run: () => void): void => {
      const b = el('button', { type: 'button', class: `btn small ${cls}`, text: label });
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.onclick = run; buttons.push(b);
    };
    this.hideAsk();
    if (s.to) { this.askPick = done(s.to.text, s.to); add('귓속말', 'primary', this.askPick); }
    if (s.all !== undefined) add('모두에게', '', done(s.all, null));
    this.askAt = performance.now();
    this.chatAsk.append(el('span', { text: s.say }), ...buttons); this.chatAsk.classList.add('on');
    if (!this.isChatFocused()) this.focusChat();
  }
  isChatFocused(): boolean { return document.activeElement === this.chatInput; }
  // 글을 치는 중인가 (2026-12-30, v120): 직접 낚시할 때 그동안 입질이 기다린다 (fishing.ts bite). PC 는 채팅칸이 열려 있는 동안이다.
  // 폰은 글을 보낸 뒤에도 칸이 열려 있고, 게임 화면을 누르거나 안드로이드에서 키보드만 내려서는 칸이 닫히지 않는다: 키보드가 올라와 있는지로 본다 (그대로 두면 입질이 영영 안 온다).
  // 키보드를 재지 못하는 기기(앱 속 브라우저 등)를 위해 방금까지 쳤으면 치는 중으로 본다
  private typedAt = -1e9;
  typing(): boolean {
    const since = performance.now() - this.typedAt;
    return this.isChatFocused() ? !this.mobile || keyboardUp() || since < TYPING_IDLE_MS : since < TYPING_REST_MS;
  }

  // 채팅창 숨기기/보이기 (폰과 PC 모두: 2026-12-21). 숨긴 동안 온 메시지 수는 💬 버튼의 배지로
  chatHidden(): boolean { return this.chatBox.classList.contains('hidden'); }
  setChatHidden(on: boolean): void {
    this.chatBox.classList.toggle('hidden', on);
    this.chatShow.classList.toggle('on', on);
    if (!on) { this.unread = 0; this.updateBadge(); this.scrollChatBottom(); } // 숨긴 동안은 스크롤 위치가 날아가므로 다시 열 때 맨 아래로
    try { localStorage.setItem('mv-chat-hidden', on ? '1' : '0'); } catch { /* ignore */ }
  }
  // 바닥까지 내려와 있나 (소수점 스크롤 오차 허용). 숨겨져 있으면(clientHeight 0) 바닥으로 친다
  private chatAtBottom(): boolean { const l = this.chatLog; return l.scrollHeight - l.scrollTop - l.clientHeight < 10; }
  scrollChatBottom(): void { this.chatLog.scrollTop = this.chatLog.scrollHeight; this.hideChatNew(); }
  private hideChatNew(): void { this.chatNewCount = 0; this.chatNew.classList.remove('on'); }
  private showChatNew(preview: string, id = ''): void {
    this.chatNewCount++; this.chatNewId = id;
    this.drawChatNew(preview);
  }
  private drawChatNew(preview: string): void {
    this.chatNew.textContent = `▾ ${this.chatNewCount > 1 ? `새 글 ${this.chatNewCount}개 · ` : ''}${preview}`;
    this.chatNew.classList.add('on');
  }
  private updateBadge(): void {
    const b = this.chatShow.querySelector('.badge') as HTMLElement | null;
    if (!b) return;
    b.textContent = this.unread > 99 ? '99+' : String(this.unread);
    b.classList.toggle('on', this.unread > 0);
  }
  // 새 글. 로그를 위로 올려 보고 있으면 자동으로 내리지 않고 바닥에 최근 글 한 줄을 띄운다. 바닥에 있거나 내가 보낸 글이면 맨 아래로
  appendLog(e: LogEntry): void {
    if (this.chatBox.classList.contains('hidden')) { this.unread++; this.updateBadge(); }
    const stay = this.chatLog.clientHeight > 0 && !e.self && !this.chatAtBottom();
    const d = el('div', { class: `msg ${e.channel}` });
    const t = el('span', { class: 't', text: fmtTime(e.ts) });
    d.append(t);
    let preview = e.text;
    if (e.channel === 'sys' || e.channel === 'notice' || (e.channel === 'dr' && !e.from)) d.append(document.createTextNode(e.text));
    else {
      let prefix = '';
      if (e.channel === 'all') prefix = '[전체] ';
      else if (e.channel === 'g') prefix = '[👻 유령] ';
      else if (e.channel === 'dr') prefix = '🎨 '; // 그림방 안의 채팅 (2026-12-16 건의)
      else if (e.channel === 'mg') prefix = '📢 '; // 확성기 (2026-12-23)
      else if (e.channel === 'w') prefix = e.self ? `[→ ${e.to}] ` : '[귓속말] ';
      d.append(document.createTextNode(prefix));
      const n = el('span', { class: 'n', text: e.from });
      if (!e.self && e.uid) n.onclick = (ev) => { ev.stopPropagation(); this.whisper({ uid: e.uid!, nick: e.from }); };
      d.append(n, el('span', { class: 'x', text: ': ' + e.text }));
      preview = `${prefix}${e.from}: ${e.text}`;
      if (e.id && e.uid) { d.dataset.id = e.id; d.dataset.uid = e.uid; }
      if (this.h.canErase(e)) this.armErase(d, e);
    }
    this.chatLog.append(d);
    while (this.chatLog.children.length > 200) this.chatLog.firstElementChild?.remove();
    if (stay) this.showChatNew(preview, e.id); else this.scrollChatBottom();
    const tip = e.self && d.classList.contains('can') ? eraseHint() : null; // 글을 눌러 지울 수 있다는 것을 처음 몇 번만 알려 준다
    if (tip) this.appendLog({ channel: 'sys', from: '', text: tip, ts: e.ts });
  }
  // 지울 수 있는 줄 (2026-12-22): 누르면 지우기 메뉴가 뜬다 (PC 는 오른쪽 단추로도)
  private armErase(d: HTMLElement, e: LogEntry): void {
    d.classList.add('can');
    const open = (ev: MouseEvent): void => {
      ev.preventDefault();
      if (d.classList.contains('gone') || d.classList.contains('going')) return;
      eraseLearned();
      const short = e.text.length > 16 ? `${e.text.slice(0, 16)}…` : e.text;
      contextMenu(ev.clientX, ev.clientY, `“${short}”`, [{ label: eraseLabel(e), danger: true, onClick: () => void this.eraseAsked(d, e) }]);
    };
    d.onclick = open; d.oncontextmenu = open;
  }
  // 지우기 전에 한 번 묻는다 (2026-12-30, v120, 저장소 주인 요청: 실수로 누르는 일이 잦다. 되돌릴 수 없다)
  private async eraseAsked(d: HTMLElement, e: LogEntry): Promise<void> {
    this.chatInput.blur(); // 폰의 키보드를 내린다 (묻는 창을 가린다). 치던 글은 그대로 있다
    if (!(await confirmModal(eraseAsk(e), '지우기'))) return;
    if (d.classList.contains('gone') || d.classList.contains('going')) return; // 묻는 사이에 지워졌다
    d.classList.add('going'); // 서버를 다녀오는 동안 흐리게
    void this.h.eraseChat(e).finally(() => d.classList.remove('going'));
  }
  // 글이 지워졌다: 그 줄의 글을 바꾼다. 쓴 사람이 다르면 건드리지 않는다 (까닭은 shared/erase.ts)
  eraseLog(id: string, uid: string, admin: boolean): void {
    const d = ([...this.chatLog.children] as HTMLElement[]).find((c) => c.dataset.id === id);
    if (!d || d.dataset.uid !== uid || d.classList.contains('gone')) return;
    d.classList.remove('can'); d.classList.add('gone');
    d.querySelector('.x')!.textContent = `: ${erasedText(admin)}`;
    if (this.chatNewId === id) this.drawChatNew([...d.childNodes].slice(1).map((c) => c.textContent).join('')); // 첫 칸은 시각이다
  }

  // 상단 코인 알약: 잔액 (+ 자동 회수 남은 시간)
  setCoins(text: string): void { this.coinPill.textContent = text; }

  // 미션 (2026-12-30): 오늘 끝낸 수. 돌릴 룰렛이 있으면 🎰 를 달고 빛난다
  setMission(done: number, total: number, spins: number): void {
    (this.missionPill.querySelector('.n') as HTMLElement).textContent = `${done}/${total}${spins > 0 && !this.mobile ? ' 🎰' : ''}`;
    this.missionPill.classList.toggle('all', done >= total); this.missionPill.classList.toggle('spin', spins > 0);
  }
  setOnline(n: number): void { this.onlinePill.innerHTML = `<span class="app">${APP_NAME} · </span>접속 <b>${n}</b>명`; }

  setSound(on: boolean): void { this.soundBtn.textContent = on ? '🔊' : '🔇'; this.soundBtn.classList.toggle('off', !on); }
  setHint(text: string | null): void {
    this.hintPill.style.display = text ? 'inline-flex' : 'none';
    if (text) this.hintPill.textContent = text;
  }

  // 확성기 (2026-12-23. game/mega.ts): 화면 위쪽의 띠. 누르는 것을 막지 않는다. nick 이 null 이면 거둔다
  private megaEl: HTMLElement | null = null;
  showMega(nick: string | null, text = ''): void {
    if (nick === null) { this.megaEl?.classList.remove('on'); return; }
    if (!this.megaEl) { this.megaEl = el('div', { id: 'mega' }); this.root.append(this.megaEl); }
    this.megaEl.replaceChildren(el('span', { class: 'who', text: `📢 ${nick}` }), el('span', { class: 'say', text }));
    this.placeMega(this.megaEl);
    this.megaEl.classList.add('on');
  }
  // 위쪽에 먼저 떠 있는 것(공지 · 마피아 바 · 시세 창 · 점수판 · 미니맵 · 알림)과 겹치면 그 아래로 내린다: 비치는 글자끼리 겹치면 둘 다 안 읽힌다
  private placeMega(e: HTMLElement): void {
    e.style.top = '';
    const box = e.offsetParent?.getBoundingClientRect();
    if (!box) return;
    const w = e.offsetWidth, h = e.offsetHeight, left = box.left + (box.width - w) / 2;
    let top = box.top + e.offsetTop;
    const others = [...document.querySelectorAll('#announce, #duel-bar, #mafia-bar, #mafia-invite, #stock-mini, #contest-board, #minimap.on, #toasts')].map((o) => o.getBoundingClientRect()).filter((r) => r.height > 0 && r.right > left && r.left < left + w);
    for (const r of others.sort((a, b) => a.top - b.top)) if (r.bottom > top && r.top < top + h) top = r.bottom + 6;
    e.style.top = `${Math.round(Math.min(top - box.top, box.height * 0.45))}px`;
  }
  setAnnouncement(text: string | null, ts: number): void {
    const dismissed = localStorage.getItem('mv-ann-dismissed');
    if (!text || dismissed === String(ts)) { this.announce.style.display = 'none'; return; }
    this.announce.innerHTML = `📢 ${escapeHtml(text)} <button class="btn small" style="margin-left:8px">닫기</button>`;
    this.announce.querySelector('button')!.onclick = () => { localStorage.setItem('mv-ann-dismissed', String(ts)); this.announce.style.display = 'none'; };
    this.announce.style.display = 'block';
  }

  // 접속자 목록 (2026-11-20 건의: 위치 표시 + 열어 둔 동안 저절로 갱신).
  // 접속자와 그 사람이 있는 맵은 이미 받고 있는 접속 표시에 들어 있어 서버에 따로 묻지 않는다: 열려 있는 동안 1초마다 목록을 다시 만들어 보고 달라졌을 때만 다시 그린다.
  // (players 이벤트에 묶지 않는다: 누가 한 걸음 걸을 때마다 온다)
  showOnlineList(): void {
    const body = el('div', { class: 'board-list' });
    let shown = '';
    const draw = (): void => {
      if (!body.isConnected) { window.clearInterval(timer); return; } // 닫기 말고 다른 길로 사라졌을 때 (이용 시간 종료 등)
      const list = this.h.onlineList();
      const sig = list.map((p) => `${p.uid}\t${p.nick}\t${p.where}`).join('\n');
      if (sig === shown) return;
      shown = sig;
      const top = body.scrollTop;
      body.replaceChildren(...list.map((p) => {
        const row = el('div', { class: 'board-item' }, [el('span', { class: 'title', text: p.nick + (p.uid === this.h.myUid ? ' (나)' : '') }), el('span', { class: 'meta', text: p.where })]);
        if (p.uid !== this.h.myUid) row.onclick = (e) => { m.close(); this.h.openPlayerMenu(p.uid, e.clientX, e.clientY); };
        return row;
      }));
      body.scrollTop = top;
      title.textContent = `접속 중 (${list.length}명)`;
    };
    const timer = window.setInterval(draw, 1000);
    const m = modal('접속 중', body, [{ label: '닫기', onClick: () => {} }], false, () => window.clearInterval(timer));
    const title = m.root.querySelector('h3')!;
    draw();
  }
}
