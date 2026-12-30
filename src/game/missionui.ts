// 미션 창 (2026-12-30, v119): 오늘의 셋 · 이번 주의 셋 · 모아 둔 룰렛. 위쪽 📋 를 누르면 열린다. 보상은 저절로 들어오므로 여기에는 "받기"가 없다.
import { el } from '../shared/util';
import { DAILY_ALL, giftText, untilText, type MissionRow } from '../shared/mission';
import { modal, withCloseX } from './ui';
import type { MissionMgr } from './mission';

export interface MissionHost { missions: MissionMgr; spin(): void } // spin: 모아 둔 룰렛 창을 연다

const row = (r: MissionRow): HTMLElement => el('div', { class: `mis${r.done ? ' done' : ''}` }, [
  el('span', { class: 'ic', text: r.m.icon }),
  el('div', { class: 'mid' }, [
    el('div', { class: 'tx', text: r.m.text }),
    r.done ? el('div', { class: 'tip', text: '끝냈어요!' }) : el('div', { class: 'tip', text: r.m.tip }),
    el('div', { class: 'bar' }, [el('i', { style: `width:${Math.round((r.have / r.m.goal) * 100)}%` })]),
  ]),
  el('div', { class: 'end' }, [
    el('span', { class: 'gift', text: giftText(r.m.gift) }),
    el('span', { class: 'cnt', text: r.done ? '✓' : `${r.have.toLocaleString('ko-KR')}/${r.m.goal.toLocaleString('ko-KR')}` }),
  ]),
]);

export function openMissions(h: MissionHost): void {
  const body = el('div', { class: 'missions' });
  const draw = (): void => {
    const { daily, weekly } = h.missions.rows(), left = h.missions.left(), spins = h.missions.state().spins, n = daily.filter((r) => r.done).length;
    const head = (title: string, note: string): HTMLElement => el('div', { class: 'mis-head' }, [el('b', { text: title }), el('span', { class: 'muted', text: note })]);
    const all = el('div', { class: `mis-all${n === daily.length ? ' done' : ''}`, text: n === daily.length ? '🎉 오늘의 미션을 다 했어요!' : `세 개를 다 하면 🎰 ${giftText(DAILY_ALL)}` });
    const kids: HTMLElement[] = [head('오늘의 미션', `${untilText(left.day)} 뒤에 바뀌어요`), ...daily.map(row), all, head('이번 주 미션', `${untilText(left.week)} 뒤에 바뀌어요`), ...weekly.map(row)];
    if (spins > 0) {
      const b = el('button', { class: 'btn primary mis-spin', text: `🎰 룰렛 한 번 더 돌리기 (${spins}번 남음)` });
      b.onclick = () => { m.close(); h.spin(); };
      kids.unshift(b);
    }
    body.replaceChildren(...kids, el('div', { class: 'muted mis-foot', text: '다 채우면 보상이 저절로 들어와요.' }));
  };
  const off = h.missions.listen(draw), timer = window.setInterval(draw, 30000); // 남은 시간
  const m = modal('📋 미션', body, [], false, () => { off(); clearInterval(timer); });
  m.root.classList.add('mission-box');
  withCloseX(m);
  draw();
}
