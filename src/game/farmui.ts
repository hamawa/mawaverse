import { el } from '../shared/util';
import { modal, withCloseX } from './ui';
import { serverNow } from '../firebase/db';
import { fmtCoins } from '../shared/shop';
import {
  CROPS, MASTERY_HARVESTS, HOUR_MS, WORK_MS, PLOT_MAX, PLOT_EXPAND_STEP, plotView, plantBlock, harvestReward, pointsOf, harvestsOf, plotCount, expansionsOf, nextExpansion, fmtPoints, fmtLeft,
} from '../shared/farm';
import { HOME_MAX_TIER } from '../shared/home';
import type { World } from './world';

// 밭 창 (2026-12, shared/farm.ts 머리말): 앞마당 밭 앞에서 F. 주인은 갈기·심기·물주기(30초 일)·수확·밭 늘리기, 손님은 보기만.
// 농장·지갑 값이 바뀔 때, 그리고 밭 상태(자람·물주기 창·일)가 바뀔 때 통째로 다시 그린다. 남은 시간 글자와 일 막대만 0.2초마다 바꾼다.
// 창을 닫아도 하던 일은 이어진다 (밭 앞에 가만히 서 있으면 된다. 진행은 F 안내 글자에도 나온다)
let opened: { close: () => void } | null = null;
export function openFarm(w: World, i: number): void {
  if (opened) return;
  const f = w.farm, mine = w.home.inMine();
  const body = el('div', { style: 'min-width:260px;max-width:420px;line-height:1.5' });
  const line = (text: string, dim = false) => el('div', { style: dim ? 'opacity:.75;font-size:12px' : '', text });
  const title = (text: string) => el('div', { style: 'font-weight:700;margin:12px 0 4px', text });
  const row = (...c: Node[]) => el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0' }, c);
  const btn = (label: string, onClick: () => unknown, enabled = true, primary = false): HTMLButtonElement => {
    const b = el('button', { class: 'btn small' + (primary ? ' primary' : ''), text: label });
    b.disabled = !enabled || f.working;
    b.onclick = () => { void Promise.resolve(onClick()).then(render); render(); };
    return b;
  };
  let leftEl: HTMLElement | null = null, barEl: HTMLElement | null = null, barText: HTMLElement | null = null, sig = '';
  const view = () => plotView(f.shown(), i, serverNow());
  const sigOf = (): string => { const v = view(); return `${v.kind}|${v.canWater}|${v.cared}|${v.crop?.id ?? 0}|${v.canStartWater}|${f.usable(i)}|${f.work?.i ?? -1}${f.work?.kind ?? ''}`; };
  const leftText = (): string => { const v = view(); return v.kind === 'growing' ? `${fmtLeft(v.leftMs)} 남음` : ''; };
  const secText = (): string => `${Math.floor(f.workProgress() * WORK_MS / 1000)}/${WORK_MS / 1000}초`;
  // 일(갈기·물주기) 시작 단추와 하는 중의 막대. 일은 한 번에 하나라 다른 밭에서 하는 중이면 막힌다
  const startBtn = (label: string, kind: 't' | 'w'): HTMLButtonElement => {
    const b = btn(label, async () => {
      const r = await f.startWork(i, kind);
      if (r !== 'ok') w.toast(r === 'busy' ? '다른 일을 하는 중이에요.' : r === 'locked' ? '아직 열지 않은 밭이에요.' : r === 'state' ? '지금은 할 수 없어요.' : '시작하지 못했습니다. 밭 앞에 서서 다시 해 주세요.', true);
    }, !f.work, true);
    return b;
  };
  const workBlock = (kind: 't' | 'w'): HTMLElement => {
    barEl = el('div', { style: 'height:100%;background:#5cb85c;width:0%' });
    barText = el('div', { style: 'font-size:12px', text: secText() });
    const track = el('div', { style: 'height:10px;background:rgba(0,0,0,.25);border-radius:5px;overflow:hidden;margin:6px 0' }, [barEl]);
    return el('div', {}, [line(kind === 't' ? '⏳ 밭을 가는 중이에요…' : '⏳ 물을 주는 중이에요…'), track, barText, line('이 자리에서 움직이지 않고 화면을 보고 있어야 해요. 움직이면 취소돼요.', true),
      row(btn('취소', () => f.cancelWork()))]);
  };
  const render = (): void => {
    body.innerHTML = ''; leftEl = null; barEl = null; barText = null; sig = sigOf();
    const now = serverNow(), fd = f.shown(), v = view(), usable = f.usable(i), wk = f.work, working = wk?.i === i ? wk.kind : null;
    body.append(el('div', { style: 'font-size:16px;font-weight:700', text: `🌱 ${i + 1}번 밭` }));
    if (!mine) body.append(line('다른 사람의 밭이에요. 구경만 할 수 있어요.', true));
    if (!usable) body.append(line(mine ? '🔒 아직 열지 않은 밭이에요. 아래에서 밭을 늘리면 쓸 수 있어요.' : '🔒 아직 열지 않은 밭이에요.'));
    else if (v.kind === 'raw') body.append(line('갈지 않은 땅이에요. 갈아야 심을 수 있어요 (작물을 수확하면 밭은 다시 갈아야 해요).'));
    else if (v.kind === 'empty') body.append(line('갈아 둔 빈 밭이에요. 작물을 심으세요.'));
    else if (v.crop) {
      const c = v.crop;
      body.append(line(v.kind === 'ready' ? `${c.icon} ${c.name}이(가) 다 자랐어요! 시들지 않으니 천천히 거둬도 돼요.` : `${c.icon} ${c.name} 자라는 중`));
      if (v.kind === 'growing') { leftEl = el('div', { text: leftText() }); body.append(leftEl); }
      if (c.care) {
        const r = c.care;
        body.append(line(v.cared ? '💧 물을 줬어요: 정성 보상을 받아요.' : v.kind === 'ready' ? '물을 못 줘서 기본 보상이에요.' : v.canStartWater ? '💧 지금 물을 줄 수 있어요!' : v.canWater ? '💧 물 줄 시간이 곧 끝나서 30초 일을 마칠 수 없어요: 기본 보상이에요.' : now < v.waterFromMs ? `💧 ${fmtLeft(v.waterFromMs - now)} 뒤부터 물을 줄 수 있어요.` : '💧 물 줄 시간이 지났어요: 기본 보상이에요.', true));
        body.append(line(`심고 ${r.fromMs / HOUR_MS}~${r.toMs / HOUR_MS}시간 사이에 한 번 물을 주면 ${fmtCoins(r.coins)} + ${r.points}P, 못 주면 ${fmtCoins(c.coins)} + ${c.points}P`, true));
      }
      if (v.kind === 'ready') { const r = harvestReward(c, v.cared); body.append(line(`보상: ${fmtCoins(r.coins)} + ${r.points}P`)); }
    }
    if (mine) {
      if (!usable) {
        /* 밭 늘리기는 아래 "내 농장"에서 */
      } else if (v.kind === 'raw') {
        body.append(working === 't' ? workBlock('t') : row(startBtn(`갈기 (${WORK_MS / 1000}초)`, 't')));
      } else if (v.kind === 'empty') {
        body.append(title('무엇을 심을까요?'));
        for (const c of CROPS) {
          const b = plantBlock(fd, i, c, now);
          const why = b === 'mastery' ? `수확 ${MASTERY_HARVESTS}회 후 심을 수 있어요` : b === 'points' ? `농사 포인트가 모자라요 (${pointsOf(fd)}P)` : '';
          body.append(row(
            btn(`${c.icon} ${c.name} 심기`, async () => {
              const r = await f.plant(i, c);
              if (r !== 'ok') w.toast(r === 'fail' ? '심지 못했습니다. 잠시 후 다시 시도하세요.' : why || '지금은 심을 수 없어요.', true);
            }, b === 'ok'),
            line(`${c.growMs / HOUR_MS}시간 · 필요 농사 포인트 ${c.needPoints}P · 수확 ${fmtCoins(c.coins)} + ${c.points}P`, true),
          ));
          if (why) body.append(line(why, true));
        }
      } else if (v.kind === 'growing' && (v.canStartWater || working === 'w')) {
        body.append(working === 'w' ? workBlock('w') : row(startBtn(`💧 물 주기 (${WORK_MS / 1000}초)`, 'w')));
      } else if (v.kind === 'ready' && v.crop) {
        const c = v.crop;
        body.append(row(btn('🧺 수확하기', async () => {
          const r = await f.harvest(i);
          if (r) w.toast(`${r.icon} ${r.name} 수확! ${fmtCoins(r.coins)} + ${r.points}P`); else w.toast('수확하지 못했습니다. 잠시 후 다시 시도하세요.', true);
        }, true, true), line(`${c.icon} ${c.name}`, true)));
      }
      body.append(title('🌾 내 농장'));
      body.append(line(`농사 포인트 ${fmtPoints(pointsOf(fd))} · 수확 ${harvestsOf(fd)}번`));
      const tier = w.home.tier, next = nextExpansion(tier, fd);
      body.append(line(`🌱 밭 ${plotCount(tier, expansionsOf(fd))}/${PLOT_MAX}칸${tier < HOME_MAX_TIER ? ' · 벽돌집이 되면 밭을 늘릴 수 있어요' : ''}`));
      if (next) {
        body.append(row(
          btn(`밭 +${PLOT_EXPAND_STEP}칸 늘리기`, async () => {
            const r = await f.expand();
            if (r === 'ok') w.toast(`🌱 밭이 ${next.plots}칸으로 늘었어요!`);
            else w.toast(r === 'coins' ? '코인이 모자랍니다.' : '밭을 늘리지 못했습니다. 잠시 후 다시 시도하세요.', true);
          }, w.wallet.balance >= next.cost),
          line(`${fmtCoins(next.cost)} · ${next.plots}칸이 돼요`, true),
        ));
      }
    }
  };
  const offs = [f.listen(render), w.wallet.listen(render)];
  render();
  const timer = window.setInterval(() => {
    if (sigOf() !== sig) { render(); return; }
    if (leftEl) leftEl.textContent = leftText();
    if (barEl && barText) { barEl.style.width = `${Math.round(f.workProgress() * 100)}%`; barText.textContent = secText(); }
  }, 200);
  const m = modal('🌱 앞마당 밭', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); window.clearInterval(timer); opened = null; });
  withCloseX(m);
  opened = m;
}
