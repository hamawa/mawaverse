// 업적 수첩 창 (2026-12-07, v83). 목록은 shared/achieve.ts, 기록은 game/achieve.ts
import { el } from '../shared/util';
import { modal } from './ui';
import { ACH_CATS, ACH_TITLES, ACH_TOTAL, achBig, type AchRow } from '../shared/achieve';
import { TITLES } from '../shared/shop';
import type { World } from './world';

const stars = (r: AchRow): string => (r.def.steps.length > 1 ? '★'.repeat(r.done) + '☆'.repeat(r.def.steps.length - r.done) : r.done ? '✔' : '');
const bar = (pct: number): HTMLElement => el('div', { class: 'ach-bar' }, [el('i', { style: `width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%` })]);

function rowEl(r: AchRow): HTMLElement {
  const all = r.next === null;
  const goal = r.def.goal(all ? r.def.steps[r.def.steps.length - 1] : r.next!);
  const many = r.def.steps.length > 1 || r.def.steps[0] > 1; // 숫자를 채워 가는 업적인가 (한 번 하면 끝나는 것은 숫자를 안 보인다)
  let right = '';
  if (all) right = '달성';
  else if (r.value === undefined) right = '기록을 읽는 중…';
  else if (many) right = `${achBig(Math.floor(r.value))} / ${achBig(r.next!)}${r.def.unit}`;
  const pct = all ? 100 : r.value === undefined ? 0 : (r.value / r.next!) * 100;
  return el('div', { class: 'ach-row' + (all ? ' done' : '') }, [
    el('div', { class: 'ic', text: r.def.icon }),
    el('div', { class: 'nm' }, [r.def.name, el('span', { class: 'st', text: stars(r) })]),
    el('div', { class: 'pv', text: right }),
    el('div', { class: 'gl', text: all ? goal : `다음 목표: ${goal}` }),
    ...(many && !all ? [bar(pct)] : []),
  ]);
}

export function openAchievements(w: World): void {
  const body = el('div', { class: 'ach' });
  const draw = (): void => {
    const rows = w.ach.rows();
    const done = rows.reduce((s, r) => s + r.done, 0);
    const titles = ACH_TITLES.map((t) => `${t.n}개 「${TITLES.find((x) => x.id === t.id)?.name ?? ''}」`).join(' · ');
    const kids: HTMLElement[] = [
      el('div', { class: 'ach-top' }, [el('b', { text: `달성 ${done} / ${ACH_TOTAL}` }), bar((done / ACH_TOTAL) * 100)]),
      el('div', { class: 'muted', text: `달성한 수만큼 칭호를 살 수 있어요 (상점 → 칭호): ${titles}` }),
    ];
    for (const cat of ACH_CATS) {
      const list = rows.filter((r) => r.def.cat === cat.id);
      const got = list.reduce((s, r) => s + r.done, 0), max = list.reduce((s, r) => s + r.def.steps.length, 0);
      kids.push(el('div', { class: 'ach-cat' }, [el('span', { text: cat.name }), el('span', { class: 'muted', text: `${got} / ${max}` })]));
      for (const r of list) kids.push(rowEl(r));
    }
    const top = body.parentElement?.scrollTop ?? 0;
    body.replaceChildren(...kids);
    if (body.parentElement) body.parentElement.scrollTop = top; // 다시 그려도 보던 자리 그대로
  };
  draw();
  const off = w.ach.listen(draw);
  modal('🏅 업적 수첩', body, [{ label: '닫기', onClick: () => {} }], false, off);
  void w.ach.check(true);
}
