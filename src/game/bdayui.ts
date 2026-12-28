// 생일 창 둘 (2026-12-28, v113): 광장의 케이크 앞에서 F(축하 글 남기기 · 내 케이크면 촛불 끄기)와 내 메뉴의 "생일 등록 · 내 생일". 판정은 서버 도우미가 한다 (shared/birthday.ts)
import { el } from '../shared/util';
import { BDAY_GIFT, BDAY_KEEP_DAYS, BDAY_WISH_MAX, bdayOf, cleanWish, dayText, daysIn, mdOf, mdText, type Party } from '../shared/birthday';
import { confirmModal, modal, withCloseX } from './ui';
import type { World } from './world';

const GIFT = `${BDAY_GIFT.toLocaleString('ko-KR')}와`;
const FAIL: Record<string, string> = {
  bad: '글을 적어 주세요.', self: '내 케이크에는 축하 글을 남길 수 없어요.', over: '지금은 이 케이크의 생일 파티가 아니에요.', done: '이미 촛불을 껐어요.', set: '이미 등록한 생일이 있어요. 한 번 등록하면 바꿀 수 없어요.',
  offline: '응답을 받지 못했어요. 됐는지 확인한 뒤 다시 해 주세요.',
};
const failText = (code: string): string => FAIL[code] ?? '하지 못했습니다. 잠시 후 다시 시도하세요.';
const muted = (text: string): HTMLElement => el('div', { class: 'muted bd-note', text });

// 받은 축하 글 (촛불을 끈 뒤에만 있다). 쓴 사람 · 생일인 사람 · 관리자에게는 지우기가 붙는다
function wishList(w: World, p: Party): HTMLElement {
  const box = el('div', { class: 'bd-list' });
  if (!p.w.length) box.append(muted('아직 축하 글이 없어요.'));
  for (const x of p.w) {
    const row = el('div', { class: 'bd-row' }, [el('b', { text: x.n }), el('span', { text: x.t })]);
    if (w.isAdmin || x.uid === w.uid || p.uid === w.uid) {
      const b = el('button', { class: 'btn small', text: '지우기' });
      b.onclick = async () => { b.disabled = true; if (!(await confirmModal('이 축하 글을 지울까요?'))) { b.disabled = false; return; } const r = await w.bday.drop(p.uid, x.uid); if (r !== 'ok') { b.disabled = false; w.toast(failText(r), true); } };
      row.append(b);
    }
    box.append(row);
  }
  return box;
}
// 내 케이크: 촛불을 끄기 전에는 몇 개가 왔는지만, 끈 뒤에는 글을 보여 준다
function minePart(w: World, p: Party): HTMLElement[] {
  if (p.b) return [el('div', { class: 'bd-head', text: `축하 글 ${p.w.length}개` }), wishList(w, p), muted(`축하 글은 생일부터 ${BDAY_KEEP_DAYS}일 동안 볼 수 있어요.`)];
  const go = el('button', { class: 'btn primary bd-blow', text: '🕯\uFE0F 촛불 끄기' });
  go.onclick = async () => {
    go.disabled = true;
    const r = await w.bday.blow();
    if (r === 'ok') w.toast(`🎁 생일 선물 ${GIFT}를 받았어요!`);
    else { go.disabled = false; w.toast(failText(r), true); }
  };
  return [
    el('div', { class: 'bd-head', text: p.c ? `축하 글이 ${p.c}개 도착했어요. 촛불을 끄면 읽을 수 있어요.` : '아직 도착한 축하 글이 없어요.' }), go,
    muted(`촛불을 끄면 광장에 폭죽이 터지고 생일 선물 ${GIFT}를 받아요. 축하 글을 더 기다렸다가 꺼도 돼요. 생일부터 ${BDAY_KEEP_DAYS}일 안에만 끄면 돼요.`),
  ];
}

/** 광장의 케이크 */
export function openCake(w: World): void {
  const body = el('div', { class: 'bday' }), chips = el('div', { class: 'subtabs' }), part = el('div'), write = el('div', { class: 'bd-write' });
  const input = el('input', { type: 'text', maxlength: String(BDAY_WISH_MAX), placeholder: '축하 글을 적어 주세요' }), send = el('button', { class: 'btn primary', text: '남기기' });
  write.append(input, send);
  body.append(chips, part, write);
  const m = modal('🎂 생일 케이크', body, [], false, () => off());
  withCloseX(m);
  let cur = '', busy = false;
  const draw = (): void => {
    const list = w.bday.today();
    if (!list.length) { m.close(); return; } // 밤 12시가 지났다
    const p = list.find((x) => x.uid === cur) ?? list.find((x) => x.uid === w.uid) ?? list[0];
    cur = p.uid;
    chips.innerHTML = '';
    chips.style.display = list.length > 1 ? '' : 'none';
    if (list.length > 1) for (const x of list) { const b = el('button', { class: x.uid === cur ? 'active' : '', text: x.n }); b.onclick = () => { cur = x.uid; draw(); }; chips.append(b); }
    const mine = p.uid === w.uid;
    part.replaceChildren(el('div', { class: 'bd-title', text: mine ? '생일 축하해요!' : `오늘은 ${p.n} 님의 생일이에요!` }), ...(mine ? minePart(w, p)
      : p.b ? [el('div', { class: 'bd-head', text: `축하 글 ${p.w.length}개` }), wishList(w, p)] : [muted(`${p.c ? `지금까지 ${p.c}명이 축하 글을 남겼어요.` : '첫 번째로 축하 글을 남겨 보세요.'} 글은 ${p.n} 님이 촛불을 끄면 모두에게 보여요.`)]));
    write.style.display = mine ? 'none' : '';
    send.disabled = busy;
  };
  const go = async (): Promise<void> => {
    if (busy) return;
    if (!cleanWish(input.value)) { w.toast(failText('bad'), true); return; }
    busy = true; draw();
    const r = await w.bday.wish(cur, input.value);
    busy = false; draw();
    if (r === 'ok') { input.value = ''; w.toast('🎂 축하 글을 남겼어요. 다시 쓰면 글이 바뀌어요.'); } else w.toast(failText(r), true);
  };
  send.onclick = () => void go();
  if (w.christmas.near(w.me.x, w.me.y)) { // 크리스마스 철에는 트리와 같은 자리다
    const tree = el('button', { class: 'btn bd-tree', text: '🎄 크리스마스 트리 꾸미기' });
    tree.onclick = () => { m.close(); w.christmas.interact(w.me.x, w.me.y); };
    body.append(tree);
  }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') void go(); if (e.key !== 'Escape') e.stopPropagation(); });
  const off = w.bday.listen(draw);
  draw();
}

/** 내 메뉴의 생일 등록 · 내 생일 */
export function openMyBday(w: World): void {
  const body = el('div', { class: 'bday' });
  const m = modal('🎂 내 생일', body, [], false, () => { off(); offProfile(); });
  withCloseX(m);
  let shown = '';
  const draw = (): void => {
    const md = bdayOf(w.profile.bday).md, p = w.bday.mine(), sig = JSON.stringify([md, p]);
    if (sig === shown) return; // 고르던 날짜가 남의 소식에 처음으로 돌아가지 않게
    shown = sig;
    if (!md) { body.replaceChildren(...registerPart(w)); return; }
    body.replaceChildren(el('div', { class: 'bd-title', text: p ? (p.d && !p.b ? `${dayText(p.d)} 생일을 축하해요!` : '생일 축하해요!') : `내 생일은 ${mdText(md)}이에요` }),
      ...(p ? minePart(w, p) : [muted('그날이 되면 하루 동안 광장에 내 생일 케이크가 놓여요. 다른 사람들이 축하 글을 남길 수 있고, 촛불을 끄면 축하 글과 선물을 받아요.')]));
  };
  const off = w.bday.listen(draw), offProfile = w.events.on('profile', draw);
  draw();
}
function registerPart(w: World): HTMLElement[] {
  const month = el('select'), day = el('select'), go = el('button', { class: 'btn primary', text: '등록' });
  const opt = (v: number, text: string): HTMLElement => el('option', { value: String(v), text });
  month.append(opt(0, '월'), ...Array.from({ length: 12 }, (_, i) => opt(i + 1, `${i + 1}월`)));
  const fill = (): void => {
    const was = Number(day.value) || 0, n = daysIn(Number(month.value)) || 31;
    day.replaceChildren(opt(0, '일'), ...Array.from({ length: n }, (_, i) => opt(i + 1, `${i + 1}일`)));
    day.value = String(was <= n ? was : 0);
    go.disabled = !mdOf(Number(month.value), Number(day.value));
  };
  month.onchange = fill;
  day.onchange = fill;
  fill();
  go.onclick = async () => {
    const md = mdOf(Number(month.value), Number(day.value));
    if (!md) return;
    go.disabled = true;
    if (!(await confirmModal(`내 생일을 ${mdText(md)}로 등록할까요? 한 번 등록하면 바꿀 수 없어요.`, '등록', false))) { go.disabled = false; return; }
    const r = await w.bday.register(md);
    if (r !== 'ok') { go.disabled = false; w.toast(failText(r === 'bad' ? '' : r), true); }
  };
  return [
    el('div', { class: 'bd-title', text: '생일을 등록해 주세요' }),
    muted(`생일이 되면 하루 동안 광장에 내 생일 케이크가 놓여요. 다른 사람들이 축하 글을 남길 수 있고, 촛불을 끄면 광장에 폭죽이 터지면서 축하 글과 선물 ${GIFT}를 받아요.`),
    el('div', { class: 'bd-pick' }, [month, day, go]),
    el('div', { class: 'bd-warn', text: '한 번 등록하면 바꿀 수 없어요.' }),
    muted('태어난 해는 묻지 않아요. 내 생일은 그날이 되기 전에는 다른 사람에게 보이지 않고, 생일이 되면 모두에게 알려져요.'),
  ];
}
