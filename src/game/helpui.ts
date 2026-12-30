// 도움말 (2026-12-21, v101, 저장소 주인 요청: "핸드폰과 PC 의 화면을 다르게").
//  PC: 키보드 그림에서 쓰는 키에 빛깔을 넣고, 키마다 하는 일을 적는다. Space 로 열고 닫는다.
//  폰: 버튼만 남기고 나머지 화면을 어둡게 가린 다음, 버튼마다 하는 일을 옆에 적는다. 화면을 누르면 닫힌다.
// 전부터 있던 긴 글 목록(낚시·채집 방법, 이모트 목록)은 "자세히 보기"로 남겼다 (ui.ts openKeyGuide).
import { el } from '../shared/util';
import { EMOTES } from '../shared/config';
import { modal, modalOpen, withCloseX, openKeyGuide, coverScreen } from './ui';

// ── PC: 키보드 그림 ──
export type KeyGroup = 'move' | 'run' | 'act' | 'fight' | 'chat' | 'emote' | 'view';
export interface KeyCap { k: string; w?: number; g?: KeyGroup; cap?: string; pic?: string } // w: 너비(키 한 칸 = 1). g 가 있으면 게임이 쓰는 키다. pic: 글 대신 넣는 그림(이모트)
const plain = (s: string): KeyCap[] => s.split('').map((k) => ({ k }));
// 숫자 키 1~9: 그 키의 이모트 그림을 숫자 아래에 넣는다 (2026-12-22, v103, 저장소 주인 요청. 그림은 이모트 버튼과 같은 것: shared/config.ts EMOTES)
const emote = (s: string): KeyCap[] => s.split('').map((k) => ({ k, g: 'emote' as KeyGroup, pic: EMOTES.find((e) => e.key === k)?.icon }));
export const KEY_UNITS = 13; // 한 줄의 너비 (키 한 칸 = 1). 모든 줄의 합이 같아야 줄 끝이 맞는다
export const KEY_ROWS: KeyCap[][] = [
  [{ k: 'Esc', w: 1.4, g: 'chat', cap: '닫기' }, ...emote('123456789'), { k: '0' }, { k: '', w: 1.6 }],
  [{ k: 'Tab', w: 1.6, g: 'view', cap: '점수판·설정' }, { k: 'Q' }, { k: 'W', g: 'move', cap: '위' }, { k: 'E', g: 'fight', cap: '밀치기' }, { k: 'R', g: 'fight', cap: '끌기' }, { k: 'T', g: 'fight', cap: '말랑이' }, { k: 'Y', g: 'view', cap: '유튜브' }, ...plain('UIOP'), { k: '', w: 1.4 }],
  [{ k: 'Caps', w: 1.9 }, { k: 'A', g: 'move', cap: '왼쪽' }, { k: 'S', g: 'move', cap: '아래' }, { k: 'D', g: 'move', cap: '오른쪽' }, { k: 'F', g: 'act', cap: '상호작용' }, { k: 'G', g: 'fight', cap: '말랑이' }, ...plain('HJKL'), { k: 'Enter', w: 2.1, g: 'chat', cap: '채팅' }],
  [{ k: 'Shift', w: 2.4, g: 'run', cap: '달리기' }, ...plain('ZXCV'), { k: 'B', g: 'fight', cap: '빠따' }, { k: 'N' }, { k: 'M', g: 'view', cap: '미니맵' }, { k: '', w: 1.6 }, { k: '↑', g: 'move' }, { k: '', w: 1 }],
  [{ k: 'Ctrl', w: 1.4 }, { k: 'Alt', w: 1.4, g: 'chat', cap: '+2 귓속말' }, { k: 'Space', w: 5.4, g: 'view', cap: '이 도움말' }, { k: '', w: 1.8 }, { k: '←', g: 'move' }, { k: '↓', g: 'move' }, { k: '→', g: 'move' }],
];
// 키 묶음마다의 설명 (키보드 그림 아래)
export const KEY_HELP: { g: KeyGroup; keys: string; text: string }[] = [
  { g: 'move', keys: 'W A S D · 방향키', text: '이동' },
  { g: 'run', keys: 'Shift + 이동', text: '달리기 (2배 속도)' },
  { g: 'act', keys: 'F', text: '상호작용: 물가에서 낚시 · 벌레 옆에서 채집 · 게시판 · 오락기 · 포탈 · 밭 · 나무 캐기' },
  { g: 'fight', keys: 'E · R · T (G) · B', text: '밀치기 · 끌기 · 말랑이 던지기 (T 와 G 둘 다 돼요) · 쓸 빠따 바꾸기' },
  { g: 'chat', keys: 'Enter · Esc · Alt+2', text: '채팅 열기 · 닫기 · 귓속말' },
  { g: 'emote', keys: '1 ~ 9', text: '이모트 · 꾹 누르면 고정돼요 (같은 숫자를 다시 누르거나 움직이면 풀려요)' },
  { g: 'view', keys: 'Y · M · Tab · Space', text: '유튜브 화면 · 미니맵 계속 보기 (광장) · 낚시 대회 점수판 (대회가 아닐 때는 미끼·빠따·날라차기 설정) · 이 도움말' },
];

// 도움말에서 이어지는 것 (2026-12-30. world 가 잇는다): 질문 찾기 · 첫걸음 연습
let links: { faq: () => void; first: () => void } | null = null;
export function setHelpLinks(l: typeof links): void { links = l; }
function linkBtns(close: () => void): HTMLElement[] {
  if (!links) return [];
  const l = links, faq = el('button', { class: 'btn small primary', text: '🔍 궁금한 것 찾아보기' }), first = el('button', { class: 'btn small', text: '🌱 첫걸음 해 보기' });
  faq.onclick = (e) => { e.stopPropagation(); close(); l.faq(); };
  first.onclick = (e) => { e.stopPropagation(); close(); l.first(); };
  return [faq, first];
}

let help: { close: () => void } | null = null;
function openPcHelp(): void {
  if (help) return;
  const body = el('div', { class: 'helpkb' });
  const board = el('div', { class: 'kb' });
  for (const r of KEY_ROWS) {
    const row = el('div', { class: 'kb-row' });
    for (const c of r) {
      const cell = el('span', { class: 'kb-cell', style: `width: ${((c.w ?? 1) / KEY_UNITS) * 100}%` });
      if (c.k) cell.append(el('span', { class: 'kb-key' + (c.g ? ` on g-${c.g}` : '') }, c.pic ? [el('b', { text: c.k }), el('small', { class: 'pic', text: c.pic })] : c.cap ? [el('b', { text: c.k }), el('small', { text: c.cap })] : [el('b', { text: c.k })]));
      row.append(cell);
    }
    board.append(row);
  }
  const list = el('div', { class: 'kb-list' });
  for (const h of KEY_HELP) list.append(el('span', { class: `kb-chip g-${h.g}`, text: h.keys }), el('span', { text: h.text }));
  list.append(el('span', { class: 'kb-chip', text: '마우스 우클릭' }), el('span', { text: '메뉴 (내 캐릭터는 내 메뉴, 다른 사람은 그 사람에게 할 수 있는 일)' }));
  list.append(el('span', { class: 'kb-chip g-chat', text: '내 글 클릭' }), el('span', { text: '채팅창에서 내가 보낸 글 지우기 (모두의 화면에서 사라져요)' }));
  const more = el('button', { class: 'btn small', text: '자세히 보기 (낚시·채집 방법 · 이모트 목록)' });
  more.onclick = () => { help?.close(); openKeyGuide(); };
  body.append(el('div', { class: 'kb-links' }, linkBtns(() => help?.close())), board, list, el('div', { class: 'kb-more' }, [more]));
  const m = modal('도움말', body, [], true, () => { help = null; });
  withCloseX(m);
  help = m;
}

// ── 폰: 버튼 설명 ──
// 설명 글은 버튼 바로 옆에 붙인다. 폰 화면은 좁고 버튼의 줄바꿈이 기기마다 달라서(위쪽 줄이 두 줄로 접히기도 한다) 자리를 붙박지 않고,
// 버튼마다 바라는 쪽(sides)을 차례로 대 보며 다른 버튼·먼저 놓은 글과 겹치지 않는 첫 자리에 놓는다 (coachPlace).
export type Side = 'left' | 'right' | 'above' | 'below';
export interface Box { left: number; top: number; right: number; bottom: number }
export interface CoachTarget {
  sel: string; text: string; sides: Side[];
  anchor?: string; // 글을 붙일 기준을 다른 버튼으로 (F 버튼의 왼쪽에는 이모트 버튼이 있어서, 둘의 설명을 이모트 버튼 왼쪽에 위아래로 놓는다). 그 버튼이 안 보이면 제 버튼 옆에 놓는다
  dy?: number;     // 그때 위아래로 비키는 양
}
export const COACH_TARGETS: CoachTarget[] = [
  { sel: '#topbar .top-right button:nth-last-child(1)', text: '내 메뉴', sides: ['below'] },
  { sel: '#topbar .top-right button:nth-last-child(2)', text: '도움말', sides: ['below'] },
  { sel: '#topbar .top-right button:nth-last-child(3)', text: '소리 켜기 · 끄기', sides: ['below'] },
  { sel: '#topbar .top-right button.mission', text: '오늘의 미션', sides: ['below'] },
  { sel: '#topbar .top-left .pill:not(.coin)', text: '접속자 목록', sides: ['right', 'below'] },
  { sel: '#topbar .pill.coin', text: '가진 와 · 누르면 상점', sides: ['below', 'right'] },
  { sel: '#mbtns button.score', text: '낚시 대회 점수판', sides: ['left'] },
  { sel: '#mbtns button.tv', text: '유튜브 화면', sides: ['left'] },
  { sel: '#mbtns button[title^="말랑이"]', text: '말랑이 던지기', sides: ['left'] },
  { sel: '#mbtns button[title^="끌기"]', text: '끌기', sides: ['left'] },
  { sel: '#mbtns button[title="밀치기"], #mbtns button.kill', text: '밀치기', sides: ['left'] },
  { sel: '#mbtns button[title="상호작용"]', text: 'F: 낚시 · 채집', sides: ['left'], anchor: '#mbtn-emote button.emote', dy: -13 },
  { sel: '#mbtn-emote button.emote', text: '이모트 · 꾹: 고르기\n아래로 끌면 고정', sides: ['left'], dy: 21 },
  { sel: '#mbtn-bat button', text: '빠따 바꾸기\n꾹: 미끼 설정', sides: ['left'], dy: 6 },
  { sel: '#mbtns button.run', text: '달리기 (누르는 동안)', sides: ['below', 'left'] }, // 왼쪽에는 빠따 버튼이 있다
  { sel: '#joy', text: '이동: 기울인 쪽으로 걸어요', sides: ['above'] },
  { sel: '#chat-input', text: '채팅 · 내 글을 누르면 지우기', sides: ['above'] },
  { sel: '#chat-hide', text: '채팅창 숨기기', sides: ['above', 'left'] },
  { sel: '#chat-toggle', text: '도움말', sides: ['above', 'left'] },
  { sel: '#chat-show', text: '채팅창 보기', sides: ['above', 'right'] },
];
const GAP = 8, LINE = 26; // LINE: 글 한 줄의 높이(22) + 먼저 놓은 글과의 틈
// 한 쪽에 붙였을 때의 자리 (순수 함수). step: 같은 쪽에서 한 줄씩 더 멀리. 화면 밖으로 나가지 않게 가둔다
export function coachSpot(r: Box, side: Side, size: { w: number; h: number }, view: { w: number; h: number }, step = 0, dy = 0): { x: number; y: number } {
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
  let x: number, y: number;
  if (side === 'left') { x = r.left - GAP - size.w - step * LINE; y = cy - size.h / 2 + dy; }
  else if (side === 'right') { x = r.right + GAP + step * LINE; y = cy - size.h / 2 + dy; }
  else if (side === 'above') { x = cx - size.w / 2; y = r.top - GAP - size.h - step * LINE + dy; }
  else { x = cx - size.w / 2; y = r.bottom + GAP + step * LINE + dy; }
  return { x: Math.max(4, Math.min(view.w - size.w - 4, x)), y: Math.max(4, Math.min(view.h - size.h - 4, y)) };
}
const hits = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
// 겹치지 않는 첫 자리 (순수 함수: 테스트가 본다). blocked: 다른 버튼들과 먼저 놓은 글. 끝까지 못 찾으면 바라던 첫 자리
export function coachPlace(r: Box, sides: Side[], size: { w: number; h: number }, view: { w: number; h: number }, blocked: Box[], dy = 0): { x: number; y: number } {
  for (const side of sides) for (let step = 0; step < 5; step++) {
    const s = coachSpot(r, side, size, view, step, dy);
    const box = { left: s.x, top: s.y, right: s.x + size.w, bottom: s.y + size.h };
    if (!blocked.some((b) => hits(box, b))) return s;
  }
  return coachSpot(r, sides[0], size, view, 0, dy);
}

let coach: HTMLElement | null = null;
function closeCoach(): void { if (!coach) return; coach.remove(); coach = null; window.removeEventListener('resize', closeCoach); coverScreen(false); }
function shownBox(sel: string): Box | null {
  const e = document.querySelector<HTMLElement>(sel);
  if (!e) return null;
  const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  if (r.width < 4 || r.height < 4 || cs.display === 'none' || cs.visibility === 'hidden') return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}
function openCoach(): void {
  if (coach) return;
  coverScreen(true); // 유튜브를 보고 있었으면 잠깐 멈추고 치운다 (화면을 통째로 덮는다). 버튼 자리를 재기 전에: 위에 붙여 둔 영상이 치워지면 버튼들이 올라간다
  const vw = window.innerWidth, vh = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  const root = el('div', { id: 'coach' });
  const cv = document.createElement('canvas');
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  cv.style.width = `${vw}px`; cv.style.height = `${vh}px`;
  const ctx = cv.getContext('2d');
  root.append(cv);
  document.body.append(root);
  const found: { t: CoachTarget; r: Box }[] = [];
  for (const t of COACH_TARGETS) { const r = shownBox(t.sel); if (r) found.push({ t, r }); }
  const PAD = 4;
  const holes = found.map(({ r }) => ({ left: r.left - PAD, top: r.top - PAD, right: r.right + PAD, bottom: r.bottom + PAD }));
  if (ctx) {
    ctx.scale(dpr, dpr);
    ctx.fillStyle = 'rgba(4, 8, 6, 0.74)';
    ctx.fillRect(0, 0, vw, vh);
    // 버튼 자리는 도려낸다: 버튼은 원래 밝기로 보인다
    ctx.globalCompositeOperation = 'destination-out';
    for (const h of holes) {
      const x = h.left, y = h.top, w = h.right - h.left, ht = h.bottom - h.top, rad = Math.min(14, w / 2, ht / 2);
      ctx.beginPath();
      ctx.moveTo(x + rad, y); ctx.arcTo(x + w, y, x + w, y + ht, rad); ctx.arcTo(x + w, y + ht, x, y + ht, rad); ctx.arcTo(x, y + ht, x, y, rad); ctx.arcTo(x, y, x + w, y, rad);
      ctx.closePath(); ctx.fill();
    }
  }
  // 안내 글(왼쪽 위)을 먼저 놓고, 버튼 설명은 그것과 다른 버튼을 비켜 놓는다
  const more = el('button', { class: 'btn small', text: '자세히 보기' });
  more.onclick = (e) => { e.stopPropagation(); closeCoach(); openKeyGuide(); };
  const mid = el('div', { class: 'coach-mid' }, [el('div', { text: '버튼마다 하는 일이에요' }), el('div', { class: 'muted', text: '화면을 누르면 닫혀요' }), ...linkBtns(closeCoach), more]);
  root.append(mid);
  const mr = mid.getBoundingClientRect();
  const blocked: Box[] = [...holes, { left: mr.left, top: mr.top, right: mr.right, bottom: mr.bottom }];
  for (const { t, r } of found) {
    const lab = el('div', { class: 'coach-label', text: t.text });
    root.append(lab);
    const size = { w: lab.offsetWidth, h: lab.offsetHeight };
    const anchor = t.anchor ? shownBox(t.anchor) : null;
    const s = coachPlace(anchor || r, t.sides, size, { w: vw, h: vh }, blocked, t.anchor && !anchor ? 0 : t.dy ?? 0);
    lab.style.left = `${s.x}px`; lab.style.top = `${s.y}px`;
    blocked.push({ left: s.x - 2, top: s.y - 2, right: s.x + size.w + 2, bottom: s.y + size.h + 2 });
  }
  root.onclick = () => closeCoach();
  window.addEventListener('resize', closeCoach);
  coach = root;
}

// 도움말 열기 (위쪽의 ❔ 버튼, 폰 채팅창의 ? 버튼)
export function openHelp(mobile: boolean): void { if (mobile) openCoach(); else openPcHelp(); }
// Space: 열려 있으면 닫고, 다른 창이 떠 있으면 그 위에 열지 않는다
export function toggleHelp(mobile: boolean): void {
  if (help) { help.close(); return; }
  if (coach) { closeCoach(); return; }
  if (modalOpen()) return;
  openHelp(mobile);
}
