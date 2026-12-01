import { el } from '../shared/util';
import { modal, withCloseX, confirmModal } from './ui';
import { serverNow } from '../firebase/db';
import { fmtCoins } from '../shared/shop';
import {
  CROPS, MASTERY_HARVESTS, HOUR_MS, WORK_MS, PLOT_MAX, PLOT_EXPAND_STEP, plotView, plantBlock, harvestReward, pointsOf, harvestsOf, plotCount, expansionsOf, nextExpansion, fmtPoints, fmtLeft,
  type WorkKind,
} from '../shared/farm';
import { HOME_MAX_TIER } from '../shared/home';
import type { World } from './world';

// 앞마당 밭 앞에서 F (2026-12-01 저장소 주인 요청. 무엇을 할지는 shared/farm.ts plotAction 이 정한다).
//  전에는 어느 밭이든 같은 창이 떠서 거기서 다시 단추를 눌러야 했다. 지금은 밭의 상태에 맞는 일을 바로 한다:
//  잠긴 밭 → 밭 늘리기 창 · 안 간 밭 → 바로 갈기 · 간 빈 밭 → 심을 작물 고르기 · 다 자란 밭 → 바로 수확.
//  갈기·물 주기(30초 일)의 진행은 머리 위 막대(world.entities 의 progress)와 F 안내 글자에 나온다. 자라는 중인 밭과 손님은 밭 보기 창
export function farmInteract(w: World, i: number): void {
  const a = w.farm.action(i);
  if (a === 'none') return; // 그 밭의 일을 하는 중: 가만히 있으면 끝난다 (움직이면 취소)
  if (a === 'buy') openPlotShop(w);
  else if (a === 'till') void startWork(w, i, 't');
  else if (a === 'plant') openPlantPicker(w, i);
  else if (a === 'harvest') void harvest(w, i);
  else openFarm(w, i);
}

async function startWork(w: World, i: number, kind: WorkKind): Promise<void> {
  const r = await w.farm.startWork(i, kind);
  if (r !== 'ok') w.toast(r === 'busy' ? '다른 일을 하는 중이에요.' : r === 'locked' ? '아직 열지 않은 밭이에요.' : r === 'state' ? '지금은 할 수 없어요.' : '시작하지 못했습니다. 밭 앞에 서서 다시 해 주세요.', true);
}
async function harvest(w: World, i: number): Promise<void> {
  if (w.farm.working) return; // 앞의 쓰기가 나가는 중에 또 누른 F
  const r = await w.farm.harvest(i);
  if (r) w.toast(`${r.icon} ${r.name} 수확! ${fmtCoins(r.coins)} + ${r.points}P`); else w.toast('수확하지 못했습니다. 잠시 후 다시 시도하세요.', true);
}

async function cancelCrop(w: World, i: number, at: number, icon: string, name: string, close: () => void): Promise<void> {
  if (!(await confirmModal(`${i + 1}번 밭의 ${icon} ${name}을(를) 취소할까요? 수확도 환불도 없이 작물이 사라지고, 밭을 다시 갈아야 심을 수 있어요.`, '심기 취소'))) return;
  const r = await w.farm.cancelCrop(i, at);
  if (r === 'ok') { w.toast(`🗑 ${icon} ${name} 심기를 취소했어요. 다시 심으려면 밭을 갈아야 해요.`); close(); return; }
  w.toast(r === 'state' ? '그 밭의 작물이 이미 바뀌어서 취소하지 않았어요.' : r === 'busy' ? '앞의 쓰기가 끝난 뒤에 다시 눌러 주세요.' : '취소하지 못했습니다. 잠시 후 다시 시도하세요.', true);
}

const line = (text: string, dim = false): HTMLElement => el('div', { style: dim ? 'opacity:.75;font-size:12px' : '', text });
const row = (...c: Node[]): HTMLElement => el('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0' }, c);
let opened: { close: () => void } | null = null; // 밭 창은 한 번에 하나 (늘리기 · 작물 고르기 · 밭 보기)

// 잠긴 밭: 밭 늘리기만 (벽돌집의 6~11번. 2칸씩 순서대로 열린다)
function openPlotShop(w: World): void {
  if (opened) return;
  const f = w.farm;
  const body = el('div', { style: 'min-width:240px;max-width:360px;line-height:1.5' });
  let buying = false;
  const render = (): void => {
    body.innerHTML = '';
    const tier = w.home.tier, fd = f.data, next = nextExpansion(tier, fd), have = plotCount(tier, expansionsOf(fd));
    body.append(line(`지금 밭 ${have}/${PLOT_MAX}칸`));
    if (!next) { body.append(line(tier < HOME_MAX_TIER ? '벽돌집이 되면 밭을 늘릴 수 있어요.' : '밭을 모두 열었어요.', true)); return; }
    const can = w.wallet.balance >= next.cost;
    const b = el('button', { class: 'btn primary', text: `밭 +${PLOT_EXPAND_STEP}칸 늘리기 · ${fmtCoins(next.cost)}` });
    b.disabled = !can || buying || f.working;
    b.onclick = async () => {
      if (buying) return;
      buying = true; render();
      const r = await f.expand();
      buying = false;
      if (r === 'ok') { w.toast(`🌱 밭이 ${next.plots}칸으로 늘었어요!`); opened?.close(); return; }
      w.toast(r === 'coins' ? '코인이 모자랍니다.' : '밭을 늘리지 못했습니다. 잠시 후 다시 시도하세요.', true);
      render();
    };
    body.append(line(`${PLOT_EXPAND_STEP}칸을 더 열면 ${next.plots}칸이 돼요. 밭은 정해진 차례대로 열려요.`), row(b));
    body.append(line(can ? `가진 코인 ${fmtCoins(w.wallet.balance)}` : `코인이 모자랍니다. (가진 코인 ${fmtCoins(w.wallet.balance)})`, true));
  };
  const offs = [f.listen(render), w.wallet.listen(render)];
  render();
  const m = modal('🔒 밭 늘리기', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); opened = null; });
  withCloseX(m);
  opened = m;
}

// 간 빈 밭: 무엇을 심을지 고른다. 심으면 닫힌다. 그 밭이 더는 빈 밭이 아니게 되면(다른 화면에서 심었다 등) 스스로 닫는다
function openPlantPicker(w: World, i: number): void {
  if (opened) return;
  const f = w.farm;
  const body = el('div', { style: 'min-width:260px;max-width:420px;line-height:1.5' });
  let planting = false;
  const render = (): void => {
    const now = serverNow(), fd = f.data;
    if (plotView(fd, i, now).kind !== 'empty') { opened?.close(); return; }
    body.innerHTML = '';
    body.append(line(`${i + 1}번 밭 · 농사 포인트 ${fmtPoints(pointsOf(fd))} · 수확 ${harvestsOf(fd)}번`, true));
    for (const c of CROPS) {
      const blk = plantBlock(fd, i, c, now);
      const why = blk === 'mastery' ? `수확 ${MASTERY_HARVESTS}회 후 심을 수 있어요` : blk === 'points' ? `농사 포인트가 모자라요 (${pointsOf(fd)}P)` : '';
      const b = el('button', { class: 'btn small', text: `${c.icon} ${c.name} 심기` });
      b.disabled = blk !== 'ok' || planting || f.working;
      b.onclick = async () => {
        if (planting) return;
        planting = true; render();
        const r = await f.plant(i, c);
        planting = false;
        if (r === 'ok') { w.toast(`🌱 ${c.icon} ${c.name} 심기 완료! ${fmtLeft(c.growMs)} 뒤에 다 자라요.`); opened?.close(); return; }
        w.toast(r === 'fail' ? '심지 못했습니다. 잠시 후 다시 시도하세요.' : why || '지금은 심을 수 없어요.', true);
        render();
      };
      body.append(row(b, line(`${c.growMs / HOUR_MS}시간 · 수확 ${fmtCoins(c.coins)} + ${c.points}P${c.needPoints ? ` · 심을 때 ${c.needPoints}P` : ''}`, true)));
      if (c.care) body.append(line(`심고 ${c.care.fromMs / HOUR_MS}~${c.care.toMs / HOUR_MS}시간 사이에 한 번 물을 주면 ${fmtCoins(c.care.coins)} + ${c.care.points}P`, true));
      if (why) body.append(line(why, true));
    }
  };
  const offs = [f.listen(render)];
  const m = modal('🌱 무엇을 심을까요?', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); opened = null; });
  withCloseX(m);
  opened = m;
  render();
}

// 밭 보기: 자라는 작물은 물 주기나 취소를 고를 수 있고, 손님은 보기만 한다.
// 농장 값이 바뀔 때와 밭 상태(자람·물주기 창)가 바뀔 때 통째로 다시 그리고, 남은 시간 글자만 0.2초마다 바꾼다
function openFarm(w: World, i: number): void {
  if (opened) return;
  const f = w.farm, mine = w.home.inMine();
  const body = el('div', { style: 'min-width:260px;max-width:420px;line-height:1.5' });
  let leftEl: HTMLElement | null = null, sig = '';
  const view = () => plotView(f.shown(), i, serverNow());
  const sigOf = (): string => { const v = view(); return `${v.kind}|${v.canWater}|${v.cared}|${v.crop?.id ?? 0}|${v.canStartWater}|${f.usable(i)}`; };
  const leftText = (): string => { const v = view(); return v.kind === 'growing' ? `${fmtLeft(v.leftMs)} 남음` : ''; };
  const render = (): void => {
    body.innerHTML = ''; leftEl = null; sig = sigOf();
    const now = serverNow(), fd = f.shown(), v = view(), usable = f.usable(i);
    body.append(el('div', { style: 'font-size:16px;font-weight:700', text: `🌱 ${i + 1}번 밭` }));
    if (!mine) body.append(line('다른 사람의 밭이에요. 구경만 할 수 있어요.', true));
    if (!usable) body.append(line('🔒 아직 열지 않은 밭이에요.'));
    else if (v.kind === 'raw') body.append(line(mine ? '갈지 않은 땅이에요. 밭 앞에서 F 를 누르면 갈아요.' : '갈지 않은 땅이에요.'));
    else if (v.kind === 'empty') body.append(line(mine ? '갈아 둔 빈 밭이에요. 밭 앞에서 F 를 누르면 심을 작물을 골라요.' : '갈아 둔 빈 밭이에요.'));
    else if (v.crop) {
      const c = v.crop;
      body.append(line(v.kind === 'ready' ? `${c.icon} ${c.name}이(가) 다 자랐어요!` : `${c.icon} ${c.name} 자라는 중`));
      if (v.kind === 'growing') { leftEl = el('div', { text: leftText() }); body.append(leftEl); }
      if (c.care) {
        const r = c.care;
        body.append(line(v.cared ? '💧 물을 줬어요: 정성 보상을 받아요.' : v.kind === 'ready' ? '물을 못 줘서 기본 보상이에요.' : v.canStartWater ? '💧 지금 물을 줄 수 있어요!' : v.canWater ? '💧 물 줄 시간이 곧 끝나서 30초 일을 마칠 수 없어요: 기본 보상이에요.' : now < v.waterFromMs ? `💧 ${fmtLeft(v.waterFromMs - now)} 뒤부터 물을 줄 수 있어요. (그때 밭 앞에서 F · ${WORK_MS / 1000}초)` : '💧 물 줄 시간이 지났어요: 기본 보상이에요.', true));
        body.append(line(`심고 ${r.fromMs / HOUR_MS}~${r.toMs / HOUR_MS}시간 사이에 한 번 물을 주면 ${fmtCoins(r.coins)} + ${r.points}P, 못 주면 ${fmtCoins(c.coins)} + ${c.points}P`, true));
      }
      const r = harvestReward(c, v.cared);
      body.append(line(`${v.kind === 'ready' ? '보상' : '지금대로면 수확'}: ${fmtCoins(r.coins)} + ${r.points}P`, v.kind !== 'ready'));
      if (mine) {
        const action = v.kind === 'ready' ? '수확하기' : v.canStartWater ? '물 주기' : null;
        if (action) {
          const a = el('button', { class: 'btn small primary', text: action });
          a.disabled = f.working;
          a.onclick = () => { if (v.kind === 'ready') void harvest(w, i); else void startWork(w, i, 'w'); };
          body.append(row(a));
        }
        const b = el('button', { class: 'btn small danger', text: `🗑 ${c.name} 심기 취소` });
        b.disabled = f.working;
        b.onclick = () => void cancelCrop(w, i, v.plantedAt, c.icon, c.name, () => { if (opened === m) m.close(); });
        body.append(row(b));
      }
    }
    if (mine) {
      body.append(el('div', { style: 'font-weight:700;margin:12px 0 4px', text: '🌾 내 농장' }));
      body.append(line(`농사 포인트 ${fmtPoints(pointsOf(fd))} · 수확 ${harvestsOf(fd)}번`));
      const tier = w.home.tier;
      body.append(line(`🌱 밭 ${plotCount(tier, expansionsOf(fd))}/${PLOT_MAX}칸${tier < HOME_MAX_TIER ? ' · 벽돌집이 되면 밭을 늘릴 수 있어요' : nextExpansion(tier, fd) ? ' · 잠긴 밭 앞에서 F 를 누르면 늘릴 수 있어요' : ''}`));
    }
  };
  const offs = [f.listen(render)];
  render();
  const timer = window.setInterval(() => {
    if (sigOf() !== sig) { render(); return; }
    if (leftEl) leftEl.textContent = leftText();
  }, 200);
  const m = modal('🌱 앞마당 밭', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); window.clearInterval(timer); opened = null; });
  withCloseX(m);
  opened = m;
}
