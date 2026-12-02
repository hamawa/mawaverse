import { modal, withCloseX } from './ui';
import { el } from '../shared/util';
import { XMAS_MATERIALS, MATERIAL_INFO, matKeyOf, TREE_CAP, type XmasMaterial } from '../shared/christmas';
import type { Board, PanelApi, PanelHandle } from './christmas';

// 단계마다 트리에 더해지는 것 (shared/christmas.ts TREE_FEATURES). 전구·방울·리본은 단계와 상관없이 달 때마다 트리에 보인다
const STAGE_TEXT = ['장식을 달아 주세요', '금빛 줄이 둘렸어요', '선물이 놓였어요', '가지에 눈이 쌓였어요', '꼭대기에 별이 떴어요', '트리가 완성됐어요! 🎉'];

// 크리스마스 트리 앞에서 F 로 여는 창: 트리 진행도, 내 재료, 재료·개수를 골라 달기, 이 맵을 꾸민 사람들.
// api.state() 가 바뀔 때마다 handle.refresh() 를 부른다 (입력 중인 개수는 지우지 않는다). 닫으면 onClose 가 한 번
export function openChristmasPanel(api: PanelApi, onClose: () => void): PanelHandle {
  let sel: XmasMaterial = 'lights', board: Board | null = null, closed = false;
  const head = el('div');
  const matsRow = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 10px' });
  const input = el('input', { type: 'number', min: '1', value: '1', style: 'width:72px' });
  const dep = el('button', { class: 'btn primary', type: 'button', text: '🎄 장식 달기' });
  const msg = el('div', { class: 'muted', style: 'min-height:1.4em;margin-top:6px' });
  const boardEl = el('div', { class: 'muted', style: 'margin-top:10px' });
  const have = () => api.state().inv[matKeyOf(sel)];

  const quick = (label: string, n: () => number) => {
    const b = el('button', { class: 'btn', type: 'button', text: label });
    b.onclick = () => { input.value = String(Math.max(1, n())); };
    return b;
  };
  const row = el('div', { style: 'display:flex;gap:6px;align-items:center;flex-wrap:wrap' }, [input, quick('1', () => 1), quick('10', () => 10), quick('전부', have), dep]);
  const mineLabel = el('div', { style: 'margin-top:10px', text: '내 재료 (달면 그만큼 줄어요)' });
  const body = el('div', {}, [head, mineLabel, matsRow, row, msg, boardEl]);

  const paint = () => {
    const st = api.state(), v = st.view;
    if (closed || !v) return; // state() 가 시즌 끝을 알아채 창을 닫고 트리를 지운 경우
    const bar = el('div', { style: 'height:10px;border-radius:5px;background:#0003;overflow:hidden;margin:6px 0' }, [
      el('div', { style: `height:100%;width:${Math.round((v.shown / TREE_CAP) * 100)}%;background:#4caf50` }),
    ]);
    const left = v.next === null ? `${v.total - TREE_CAP > 0 ? `${v.total - TREE_CAP}개 더 모였어요 · ` : ''}더 달아도 기록은 계속 남아요` : `다음 단계까지 ${v.next - v.total}개`;
    head.replaceChildren(
      el('div', { text: `🎄 ${STAGE_TEXT[v.stage]}` }),
      bar,
      el('div', { class: 'muted', text: `모인 재료 ${v.shown} / ${TREE_CAP} · ${left}` }),
      el('div', { class: 'muted', text: `트리에 달린 장식: ${XMAS_MATERIALS.map((m) => `${MATERIAL_INFO[m].icon} ${v.mats[matKeyOf(m)]}`).join('  ')}` }),
      el('div', { class: 'muted', text: '달 때마다 트리에 장식이 늘어나요.' }),
    );
    matsRow.replaceChildren(...XMAS_MATERIALS.map((m) => {
      const n = st.inv[matKeyOf(m)];
      const b = el('button', { class: 'btn' + (m === sel ? ' primary' : ''), type: 'button', text: `${MATERIAL_INFO[m].icon} ${MATERIAL_INFO[m].name} ×${n}` });
      b.onclick = () => { sel = m; paint(); };
      return b;
    }));
    input.max = String(have());
    dep.disabled = st.busy || have() < 1;
  };

  const paintBoard = () => {
    if (!board) return;
    const mine = board.mine;
    boardEl.replaceChildren(
      el('div', { text: mine ? `내가 단 재료: ${mine.t}개` : '아직 달지 않았어요.' }),
      ...(board.top.length ? [el('div', { text: '이 트리를 꾸민 사람들' }), ...board.top.map((r, i) => el('div', { text: `${i + 1}. ${r.n} — ${r.t}개` }))] : []),
    );
  };
  const loadBoard = () => { void api.loadBoard().then((b) => { if (!closed) { board = b; paintBoard(); } }).catch(() => {}); };

  const submit = async () => {
    if (dep.disabled) return;
    const n = Number(input.value), m = sel;
    msg.textContent = '';
    dep.disabled = true;
    const err = await api.deposit(m, n);
    if (closed) return;
    msg.textContent = err ?? `${MATERIAL_INFO[m].icon} ${MATERIAL_INFO[m].name} ${n}개를 달았어요!`;
    if (!err) { input.value = '1'; loadBoard(); }
    paint();
  };
  dep.onclick = () => { void submit(); };
  input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); void submit(); } };

  const m = modal('🎄 크리스마스 트리', body, [{ label: '닫기', onClick: () => {} }], false, () => { closed = true; onClose(); });
  withCloseX(m);
  sel = XMAS_MATERIALS.find((x) => api.state().inv[matKeyOf(x)] > 0) ?? sel;
  paint();
  loadBoard();
  return { close: m.close, refresh: () => { if (!closed) paint(); } };
}
