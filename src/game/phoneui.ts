// 마와폰 창 (2026-12-23, v107): 다 같이 보기(클럽 방송과 노래 예약) · 따로 보기 · 다른 사람 영상. 무엇을 트는지는 game/phone.ts 와 game/dj.ts 가 정하고 여기는 고르는 화면이다.
// 마와폰이 없는 사람은 클럽의 DJ 기계 옆에서 연다: 그때는 탭이 없고 노래 예약만 있는 전과 같은 창이다 (클럽 노래 예약 창은 2026-11-20 부터 world.ts 에 있던 것을 옮겼다)
import { el } from '../shared/util';
import { MAWAPHONE_ID } from '../shared/shop';
import { DJ_MY_MAX, DJ_Q_MAX, TV_Q_MAX } from '../shared/youtube';
import type { DjResult } from './dj';
import type { TvMode } from './phone';
import { modal } from './ui';
import type { World } from './world';

export const PHONE_TABS: { id: TvMode; label: string }[] = [{ id: 'club', label: '🎧 다 같이 보기' }, { id: 'own', label: '📺 따로 보기' }, { id: 'with', label: '👥 다른 사람 영상' }];
interface Pane { root: HTMLElement; off: () => void; focus?: () => void }

const FAIL: Record<Exclude<DjResult, 'ok'>, string> = {
  bad: '유튜브 링크가 아니에요. 영상 주소를 붙여 넣어 주세요.', spot: 'DJ 기계 옆에 서 있어야 예약할 수 있어요. (마와폰이 있으면 어디서나 돼요)',
  full: `한 사람이 ${DJ_MY_MAX}곡까지 예약할 수 있어요. 내 예약이 나오거나 취소하면 다시 걸 수 있어요.`, prio: '우선 예약은 한 번에 한 곡만 걸 수 있어요.',
  qfull: `예약이 ${DJ_Q_MAX}곡으로 꽉 찼어요. 한 곡이 나오면 다시 걸 수 있어요.`,
  blocked: '다른 사이트에서 재생이 막힌 영상이에요. 다른 영상을 골라 주세요.', missing: '없는 영상이거나 비공개예요.', fail: '틀지 못했습니다. 잠시 뒤에 다시 해 보세요.',
};
const muted = (text: string, style = ''): HTMLElement => el('div', { class: 'muted', style: `font-size:12px;line-height:1.5;${style}`, text });
const row = (song: string, who: string, btns: HTMLElement[] = []): HTMLElement => el('div', { class: 'dj-row' }, [el('div', { class: 'dj-song', text: song }), ...(who ? [el('div', { class: 'dj-who', text: who })] : []), ...btns]);
const small = (label: string, run: () => void): HTMLButtonElement => { const b = el('button', { class: 'btn small', text: label }); b.onclick = run; return b; };
const linkInput = (go: () => void): HTMLInputElement => {
  const input = el('input', { type: 'text', maxlength: '200', placeholder: 'https://youtu.be/…' });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); e.stopPropagation(); });
  return input;
};
const nameOf = (e: { v: string; t?: string }): string => e.t || `유튜브 영상 (${e.v})`;
// 예약 목록 (다 같이 보기와 따로 보기가 같은 모양으로 쓴다)
function drawQueue<E extends { v: string; t?: string; p?: 1 }>(sub: HTMLElement, list: HTMLElement, q: readonly E[], max: number, empty: string, who: (e: E) => string, btns: (e: E) => HTMLElement[]): void {
  sub.textContent = `예약 목록 (${q.length}/${max})`;
  list.innerHTML = '';
  if (!q.length) list.append(muted(empty, 'padding:6px 0'));
  q.forEach((e, i) => list.append(row(`${i + 1}. ${e.p ? '⚡ ' : ''}${nameOf(e)}`, who(e), btns(e))));
}

// first: 처음 보일 탭
export function openPhone(w: World, first: TvMode, onClose: () => void): void {
  const phone = w.wallet.owns(MAWAPHONE_ID), pane = el('div', phone ? { class: 'phone-pane' } : {}), bar = el('div', { class: 'tabs home-tabs' });
  let tab: TvMode = phone ? first : 'club', cur: Pane | null = null;
  const show = (): void => {
    cur?.off();
    [...bar.children].forEach((b, i) => b.classList.toggle('active', PHONE_TABS[i].id === tab));
    cur = tab === 'own' ? ownPane(w, () => m.close()) : tab === 'with' ? withPane(w, () => m.close()) : clubPane(w);
    pane.innerHTML = '';
    pane.append(cur.root);
    const f = cur.focus;
    if (f && !document.body.classList.contains('mobile')) window.setTimeout(f, 50); // 폰에서는 창을 열 때마다 키보드가 올라오지 않게
  };
  for (const t of PHONE_TABS) { const b = el('button', { text: t.label }); b.onclick = () => { if (tab !== t.id) { tab = t.id; show(); } }; bar.append(b); }
  const m = modal(phone ? '📱 마와폰' : '🎧 노래 예약', el('div', { class: 'dj-book' }, [...(phone ? [bar] : []), pane]), [{ label: '닫기', onClick: () => {} }], false, () => { cur?.off(); onClose(); });
  show();
}

// 클럽 방송: 지금 곡과 예약 목록을 보고, 링크로 예약·우선 예약, 내 예약 취소. 목록은 열어 둔 동안 저절로 바뀐다. 예약·취소·넘기기의 판정은 game/dj.ts 와 규칙이 한다
function clubPane(w: World): Pane {
  const dj = w.dj;
  const backEl = el('div'), nowEl = el('div', { class: 'dj-now' }), listEl = el('div', { class: 'dj-list' }), subEl = el('div', { class: 'dj-sub', text: '예약 목록' });
  const input = linkInput(() => void book(false));
  const addBtn = el('button', { class: 'btn primary', text: '예약' }), prioBtn = el('button', { class: 'btn', text: '⚡ 우선 예약' });
  const root = el('div', {}, [
    backEl, nowEl, subEl, listEl,
    el('div', { class: 'field' }, [el('label', { text: '유튜브 링크를 붙여 넣으세요. 클럽 방송을 보는 모두에게 같은 지점부터 나옵니다.' }), input]),
    el('div', { class: 'row', style: 'gap:6px;justify-content:flex-end' }, [prioBtn, addBtn]),
    muted(`한 사람이 ${DJ_MY_MAX}곡까지, 모두 합쳐 ${DJ_Q_MAX}곡까지 예약할 수 있어요. 우선 예약은 다른 예약보다 먼저 나오고 한 번에 한 곡만 걸 수 있어요. 다른 사이트에서 재생이 막힌 영상은 예약되지 않아요. 누가 무엇을 예약했는지는 관리자가 볼 수 있습니다.`, 'margin-top:8px'),
  ]);
  let busy = false;
  const act = (label: string, run: () => Promise<boolean>, okMsg: string, failMsg: string): HTMLButtonElement => {
    const b = small(label, async () => { b.disabled = true; const ok = await run(); w.toast(ok ? okMsg : failMsg, !ok); if (!ok) b.disabled = false; });
    return b;
  };
  const draw = (): void => {
    const cur = dj.state, mine = dj.mine();
    backEl.innerHTML = '';
    if (w.phone.mode !== 'club') backEl.append(row(w.phone.mode === 'own' ? '지금은 따로 보는 중이에요.' : `지금은 ${w.phone.hostNick} 님의 영상을 보는 중이에요.`, '', [small('클럽 방송 보기', () => { w.phone.quit(); w.setTvOff(false); draw(); })]));
    nowEl.innerHTML = '';
    nowEl.append(row(cur ? `▶ ${nameOf(cur)}` : dj.loaded ? '지금 나오는 노래가 없어요.' : '불러오는 중…', cur ? cur.n : '', cur && dj.canSkip() ? [act('넘기기', () => dj.skip(), '🎧 다음 곡으로 넘겼습니다.', '넘기지 못했습니다.')] : []));
    drawQueue(subEl, listEl, dj.queue, DJ_Q_MAX, '예약된 노래가 없어요.', (e) => e.n, (e) => (dj.canCancel(e) ? [act('취소', () => dj.cancel(e.k), '🎧 예약을 취소했습니다.', '취소하지 못했습니다.')] : []));
    addBtn.disabled = busy || mine.length >= DJ_MY_MAX || dj.queue.length >= DJ_Q_MAX;
    prioBtn.disabled = addBtn.disabled || mine.some((e) => !!e.p);
  };
  const book = async (prio: boolean): Promise<void> => {
    if (busy) return;
    busy = true; draw();
    const r = await dj.reserve(input.value, prio);
    busy = false;
    if (r === 'ok') { w.toast(prio ? '⚡ 우선 예약했습니다.' : '🎧 예약했습니다.'); input.value = ''; }
    else w.toast(r === 'fail' ? '예약하지 못했습니다. 잠시 뒤에 다시 해 보세요.' : FAIL[r], true);
    draw();
  };
  addBtn.onclick = () => void book(false);
  prioBtn.onclick = () => void book(true);
  draw();
  return { root, off: dj.listen(draw), focus: () => input.focus() };
}

// 따로 보기: 링크를 넣으면 내 화면에만 나온다. 남이 같이 볼 수 있게 할지, 나만 볼지 고른다.
// 예약(2026-12-23, v108)은 다 같이 보기와 같은 모양이고 나만 쓰는 목록이다. "바로 보기"는 보던 것을 바꾸고 이 창을 닫는다. "예약"은 줄만 세우고 이 창을 그대로 둔다 (이어서 더 넣게).
// 눈에 띄는 단추(링크 칸의 Enter)는 따로 보는 중이면 예약, 아니면 바로 보기다
function ownPane(w: World, close: () => void): Pane {
  const p = w.phone;
  const nowEl = el('div', { class: 'dj-now' }), subEl = el('div', { class: 'dj-sub' }), listEl = el('div', { class: 'dj-list own' });
  const share = el('div', { class: 'subtabs', style: 'margin:12px 0 6px' }), note = muted('');
  const input = linkInput(() => void (p.mode === 'own' ? book(false) : go()));
  const goBtn = el('button', { text: '바로 보기' }), prioBtn = el('button', { class: 'btn', text: '⚡ 우선 예약' }), addBtn = el('button', { text: '예약' });
  let busy = false;
  const denied = (): boolean => { const no = w.tvDenied(); if (no) w.toast(no, true); return !!no; };
  const run = async (f: () => Promise<DjResult>): Promise<boolean> => {
    if (busy) return false;
    busy = true; draw();
    const r = await f();
    busy = false; draw();
    if (r !== 'ok') w.toast(r === 'qfull' ? `예약이 ${TV_Q_MAX}개로 꽉 찼어요. 보던 영상이 끝나거나 하나를 취소하면 다시 걸 수 있어요.` : FAIL[r], true);
    return r === 'ok';
  };
  const go = async (): Promise<void> => { if (!denied() && await run(() => p.watch(input.value))) close(); };
  const book = async (prio: boolean): Promise<void> => {
    const was = p.mode === 'own';
    if (!await run(() => p.book(input.value, prio))) return;
    input.value = '';
    w.toast(!was && p.mode === 'own' ? '📺 예약했습니다. 보고 있는 영상이 없어서 맨 앞부터 바로 나와요.' : `${prio ? '⚡ 우선 예약했습니다.' : '📺 예약했습니다.'}${was ? '' : ' "예약한 영상 보기"를 누르면 나와요.'}`);
  };
  goBtn.onclick = () => void go();
  addBtn.onclick = () => void book(false);
  prioBtn.onclick = () => void book(true);
  const draw = (): void => {
    const o = p.mode === 'own' ? p.own : null, q = p.queue;
    nowEl.innerHTML = '';
    nowEl.append(o ? row(`${o.p === undefined ? '▶' : '⏸'} ${nameOf(o)}`, '', [
      ...(p.hidden ? [small('이어 보기', () => { if (!denied()) { w.setTvOff(false); close(); } })] : q.length ? [small('넘기기', () => { if (p.next()) w.toast('📺 다음 영상으로 넘겼습니다.'); })] : []), small('그만 보기', () => p.quit()),
    ]) : row('따로 보고 있는 영상이 없어요.', '', q.length ? [small('예약한 영상 보기', () => { if (!denied() && p.next()) close(); })] : []));
    drawQueue(subEl, listEl, q, TV_Q_MAX, '예약된 영상이 없어요.', () => '', (e) => [small('취소', () => { p.cancel(e); w.toast('📺 예약을 취소했습니다.'); })]);
    goBtn.className = o ? 'btn' : 'btn primary'; addBtn.className = o ? 'btn primary' : 'btn';
    goBtn.disabled = busy; addBtn.disabled = prioBtn.disabled = busy || q.length >= TV_Q_MAX;
    share.innerHTML = '';
    for (const [label, alone] of [['남도 같이 볼 수 있게', false], ['나만 보기', true]] as const) { const b = el('button', { class: p.alone === alone ? 'active' : '', text: label }); b.onclick = () => p.setAlone(alone); share.append(b); }
    note.textContent = p.alone ? '무엇을 보는지 아무에게도 보이지 않아요.' : '마와폰이 있는 사람은 내가 보는 영상을 같이 볼 수 있어요. 내가 멈추거나 넘기면 그 화면도 같이 움직여요.';
  };
  draw();
  const root = el('div', {}, [
    nowEl, subEl, listEl,
    el('div', { class: 'field' }, [el('label', { text: '유튜브 링크를 붙여 넣으세요. 내 화면에만 나옵니다.' }), input]),
    el('div', { class: 'row', style: 'gap:6px' }, [goBtn, prioBtn, addBtn]),
    muted('보던 영상이 끝나면 예약한 순서대로 이어서 나와요. 우선 예약은 다른 예약보다 먼저 나와요. 예약 목록은 이 기기에만 저장되고 나만 볼 수 있어요.', 'margin-top:8px'),
    share, note,
  ]);
  return { root, off: p.listen(draw), focus: () => input.focus() };
}

// 다른 사람 영상: 지금 영상을 따로 보고 있는 사람들. 접속 표시에 실려 오는 것이라 서버에 묻지 않는다 (열어 둔 동안 1초마다 달라졌는지만 본다)
function withPane(w: World, close: () => void): Pane {
  const p = w.phone, nowEl = el('div', { class: 'dj-now' }), listEl = el('div', { class: 'dj-list', style: 'max-height:44vh;margin-bottom:8px' });
  let shown = '';
  const draw = (): void => {
    const list = p.list(), on = p.mode === 'with' ? p.host : '', sig = JSON.stringify([list, on]);
    if (sig === shown) return;
    shown = sig;
    nowEl.innerHTML = '';
    if (on) nowEl.append(row(`▶ ${p.hostNick} 님의 영상을 같이 보는 중`, '', [small('그만 보기', () => p.quit())]));
    listEl.innerHTML = '';
    if (!list.length) listEl.append(muted('지금 영상을 따로 보고 있는 사람이 없어요. 누가 따로 보기로 영상을 틀면 여기에 나와요.', 'padding:6px 0'));
    for (const x of list) listEl.append(row(x.t, x.nick, x.uid === on ? [] : [small('같이 보기', () => { const no = w.tvDenied(); if (no) w.toast(no, true); else if (p.follow(x.uid)) close(); })]));
  };
  draw();
  const timer = window.setInterval(draw, 1000), off = p.listen(draw);
  return { root: el('div', {}, [nowEl, el('div', { class: 'dj-sub', text: '지금 보고 있는 사람' }), listEl, muted('멈추기와 넘기기는 영상을 튼 사람만 할 수 있어요.')]), off: () => { window.clearInterval(timer); off(); } };
}
