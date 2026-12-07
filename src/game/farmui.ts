import { el } from '../shared/util';
import { modal, withCloseX, confirmModal } from './ui';
import { serverNow } from '../firebase/db';
import { fmtCoins, PET_GOODS } from '../shared/shop';
import {
  CROPS, MASTERY_HARVESTS, HOUR_MS, WORK_MS, PLOT_MAX, PLOT_EXPAND_STEP, plotView, plantBlock, harvestReward, pointsOf, harvestsOf, plotCount, expansionsOf, nextExpansion, fmtPoints, fmtLeft, gainText, plantCostText,
  PET_PLOT_CAP, PET_PLOT_FEE, petReward, petGainText, masteryOf,
  type WorkKind, type CropDef,
} from '../shared/farm';
import type { TendResult } from './farm';
import { KICK_SPEND_POINTS } from '../shared/flyingkick';
import { HOME_MAX_TIER } from '../shared/home';
import type { World } from './world';

// 앞마당 밭 앞에서 F (2026-12-01 저장소 주인 요청. 무엇을 할지는 shared/farm.ts plotAction 이 정한다).
//  전에는 어느 밭이든 같은 창이 떠서 거기서 다시 단추를 눌러야 했다. 지금은 밭의 상태에 맞는 일을 바로 한다:
//  잠긴 밭 → 밭 늘리기 창 · 안 간 밭 → 바로 갈기 · 간 빈 밭 → 심을 작물 고르기 · 다 자란 밭 → 바로 수확 · 물 줄 때가 된 딸기 → 바로 물 주기.
//  갈기·물 주기의 진행은 머리 위 막대(world.entities 의 progress)와 F 안내 글자에 나온다. 자라는 중인 밭과 손님은 밭 보기 창.
//  펫이 맡은 밭(2026-12-07) → 쌓인 수확이 있으면 바로 받기 · 없으면 펫 밭 창
export function farmInteract(w: World, i: number): void {
  const a = w.farm.action(i);
  if (a === 'none') return; // 그 밭의 일을 하는 중: 가만히 있으면 끝난다 (움직이면 취소)
  if (a === 'buy') openPlotShop(w);
  else if (a === 'till') void startWork(w, i, 't');
  else if (a === 'water') void startWork(w, i, 'w');
  else if (a === 'plant') openPlantPicker(w, i);
  else if (a === 'harvest') void harvest(w, i);
  else if (a === 'collect') void collect(w, i);
  else if (a === 'tend') openTend(w, i);
  else openFarm(w, i);
}

async function startWork(w: World, i: number, kind: WorkKind): Promise<void> {
  const r = await w.farm.startWork(i, kind);
  if (r !== 'ok') w.toast(r === 'busy' ? '다른 일을 하는 중이에요.' : r === 'locked' ? '아직 열지 않은 밭이에요.' : r === 'state' ? '지금은 할 수 없어요.' : '시작하지 못했습니다. 밭 앞에 서서 다시 해 주세요.', true);
}
async function harvest(w: World, i: number): Promise<void> {
  if (w.farm.working) return; // 앞의 쓰기가 나가는 중에 또 누른 F
  const r = await w.farm.harvest(i);
  if (r) w.toast(`${r.icon} ${r.name} 수확! ${gainText(r.coins, r.points)}`); else w.toast('수확하지 못했습니다. 잠시 후 다시 시도하세요.', true);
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
    body.append(line(`${i + 1}번 밭 · 가진 농사 포인트 ${fmtPoints(pointsOf(fd))} · 지금까지 수확 ${harvestsOf(fd)}번`, true));
    for (const c of CROPS) {
      const blk = plantBlock(fd, i, c, now);
      const why = blk === 'mastery' ? `🔒 수확을 ${MASTERY_HARVESTS}번 해 본 뒤에 심을 수 있어요 (지금 ${harvestsOf(fd)}번)` : blk === 'points' ? `🔒 농사 포인트가 모자라요 (가진 것 ${pointsOf(fd)}P · 심을 때 ${c.needPoints}P 소모)` : '';
      const b = el('button', { class: 'btn small', text: `${c.icon} ${c.name} 심기` });
      b.disabled = blk !== 'ok' || planting || f.working;
      b.onclick = async () => {
        if (planting) return;
        planting = true; render();
        const r = await f.plant(i, c);
        planting = false;
        if (r === 'ok') { w.toast(`🌱 ${c.icon} ${c.name} 심기 완료!${c.needPoints ? ` (농사 포인트 -${c.needPoints}P)` : ''} ${fmtLeft(c.growMs)} 뒤에 다 자라요.`); opened?.close(); return; }
        w.toast(r === 'fail' ? '심지 못했습니다. 잠시 후 다시 시도하세요.' : why || '지금은 심을 수 없어요.', true);
        render();
      };
      // 드는 것과 얻는 것을 줄을 나눠 적는다 (shared/farm.ts gainText 머리말)
      body.append(row(b, line(`${c.growMs / HOUR_MS}시간 뒤 수확`, true)));
      body.append(line(`심을 때: ${plantCostText(c)}`, true));
      body.append(line(`수확하면: ${gainText(c.coins, c.points)}`, true));
      if (c.care) body.append(line(`💧 물을 주고 수확하면: ${gainText(c.care.coins, c.care.points)}`, true), line(`(물 주기: 심고 ${c.care.fromMs / HOUR_MS}~${c.care.toMs / HOUR_MS}시간 사이에 한 번 · 드는 것 없음)`, true));
      if (why) body.append(line(why, true));
    }
    // 펫에게 맡기기 (shared/farm.ts 머리말의 "펫이 맡은 밭"). 만렙 펫이 없는 사람에게도 이런 길이 있다는 것은 보여 준다
    body.append(el('div', { style: 'font-weight:700;margin:12px 0 2px', text: '🐾 만렙 펫에게 맡기기' }));
    body.append(line(`만렙(Lv10) 펫 한 마리가 밭 한 칸을 맡아요. 갈기·심기·물 주기 없이 알아서 키우고, 수확은 ${PET_PLOT_CAP}번까지 쌓여서 돌아와 한꺼번에 받아요.`, true));
    const tb = el('button', { class: 'btn small', text: '🐾 펫에게 맡기기' });
    const any = f.tendPets().length > 0;
    tb.disabled = !any || planting || f.working;
    tb.onclick = () => { opened?.close(); openTendPick(w, i, 'start'); };
    body.append(row(tb, line(any ? `맡길 때: 코인 -${PET_PLOT_FEE.toLocaleString('ko-KR')}` : '🔒 만렙(Lv10) 펫이 아직 없어요', true)));
  };
  const offs = [f.listen(render)];
  const m = modal('🌱 무엇을 심을까요?', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); opened = null; });
  withCloseX(m);
  opened = m;
  render();
}

// ---- 펫이 맡은 밭 (shared/farm.ts 머리말의 같은 제목) ----
function petLabel(w: World, id: string, mine = true): string {
  const it = PET_GOODS.find((p) => p.id === id), nm = mine ? w.wallet.petName(id) : '';
  return `${it?.icon ?? '🐾'} ${nm || it?.name || '펫'}`;
}
const FEE_TEXT = `코인 -${PET_PLOT_FEE.toLocaleString('ko-KR')}`;
const TEND_NOTE = '맡은 펫은 데리고 다닐 수 없어요. 데리고 다니려면 다른 만렙 펫과 교대하거나 맡기기를 풀어 주세요.';
const tendWhy = (r: TendResult): string => r === 'level' ? '만렙(Lv10) 펫만 밭을 맡을 수 있어요.' : r === 'taken' ? '이미 다른 밭을 맡은 펫이에요.' : r === 'state' ? '지금은 맡길 수 없는 밭이에요.'
  : r === 'mastery' ? `딸기는 수확을 ${MASTERY_HARVESTS}번 해 본 뒤에 맡길 수 있어요.` : r === 'coins' ? '코인이 모자랍니다.' : '처리하지 못했습니다. 잠시 후 다시 시도하세요.';

async function collect(w: World, i: number): Promise<void> {
  if (w.farm.working) return; // 앞의 쓰기가 나가는 중에 또 누른 F
  const r = await w.farm.tendCollect(i);
  if (r) w.toast(`🐾 ${r.icon} ${r.name} 수확 ${r.n}번 받기! ${gainText(r.coins, r.points)}`); else w.toast('받지 못했습니다. 잠시 후 다시 시도하세요.', true);
}

// 맡기기(간 빈 밭: 펫과 작물) · 교대(펫만) · 작물 바꾸기(작물만). 고른 뒤 아래 단추로 보낸다. 밭이 그 상태가 아니게 되면 스스로 닫는다
type TendMode = 'start' | 'swap' | 'crop';
function openTendPick(w: World, i: number, mode: TendMode): void {
  if (opened) return;
  const f = w.farm;
  const body = el('div', { style: 'min-width:260px;max-width:420px;line-height:1.5' });
  let pet = '', crop: CropDef | null = null, sending = false;
  const head = (text: string): HTMLElement => el('div', { style: 'font-weight:700;margin:10px 0 2px', text });
  const render = (): void => {
    const fd = f.data, v = plotView(fd, i, serverNow());
    if (mode === 'start' ? v.kind !== 'empty' : v.kind !== 'pet') { opened?.close(); return; }
    body.innerHTML = '';
    body.append(line(`${i + 1}번 밭 · ${mode === 'start' ? '맡길 때' : mode === 'swap' ? '교대할 때' : '바꿀 때'}: ${FEE_TEXT} (가진 코인 ${fmtCoins(w.wallet.balance)})`, true));
    if (mode !== 'crop') {
      const pets = f.tendPets(v.tend?.id ?? '');
      body.append(head(mode === 'swap' ? '🐾 어느 펫과 교대할까요?' : '🐾 어느 펫에게 맡길까요?'));
      if (!pets.length) body.append(line(mode === 'swap' ? '교대할 다른 만렙(Lv10) 펫이 없어요.' : '만렙(Lv10) 펫이 없어요.', true));
      for (const p of pets) {
        const b = el('button', { class: 'btn small' + (pet === p.id ? ' primary' : ''), text: petLabel(w, p.id) });
        b.disabled = p.state === 'tending' || sending;
        b.onclick = () => { pet = p.id; render(); };
        body.append(row(b, line(p.state === 'tending' ? `${p.plot + 1}번 밭을 맡는 중` : p.state === 'led' ? '지금 데리고 다니는 펫 (맡기면 집에 남아요)' : '', true)));
      }
    }
    if (mode !== 'swap') {
      body.append(head('🌱 무엇을 키울까요?'));
      for (const c of CROPS) {
        if (mode === 'crop' && c.id === v.crop?.id) continue;
        const locked = c.mastery && !masteryOf(fd);
        const b = el('button', { class: 'btn small' + (crop?.id === c.id ? ' primary' : ''), text: `${c.icon} ${c.name}` });
        b.disabled = locked || sending;
        b.onclick = () => { crop = c; render(); };
        body.append(row(b, line(locked ? `🔒 수확을 ${MASTERY_HARVESTS}번 해 본 뒤에 맡길 수 있어요 (지금 ${harvestsOf(fd)}번)` : petGainText(c), true)));
      }
      body.append(line(`수확은 ${PET_PLOT_CAP}번까지 쌓이고, 가득 차면 받을 때까지 멈춰요.`, true));
    }
    body.append(line(mode === 'swap' ? '자라던 작물과 쌓인 수확은 그대로 이어져요.' : mode === 'crop' ? '쌓인 수확은 먼저 받고, 자라던 것은 처음부터 다시 자라요.' : TEND_NOTE, true));
    const ready = (mode === 'crop' || pet !== '') && (mode === 'swap' || crop !== null);
    const go = el('button', { class: 'btn primary', text: `${mode === 'start' ? '맡기기' : mode === 'swap' ? '교대하기' : '작물 바꾸기'} · ${FEE_TEXT}` });
    go.disabled = !ready || sending || f.working || w.wallet.balance < PET_PLOT_FEE;
    go.onclick = async () => {
      if (sending) return;
      sending = true; render();
      const c = crop, label = pet ? petLabel(w, pet) : '';
      const r = mode === 'start' ? await f.tendStart(i, pet, c!) : mode === 'swap' ? await f.tendSwap(i, pet) : await f.tendCrop(i, c!);
      sending = false;
      if (r === 'ok') {
        w.toast(mode === 'start' ? `🐾 ${i + 1}번 밭을 맡겼어요! 맡은 펫: ${label} · ${c!.icon} ${c!.name} 수확이 ${fmtLeft(c!.growMs)}마다 한 번씩 쌓여요. (${FEE_TEXT})`
          : mode === 'swap' ? `🐾 ${i + 1}번 밭의 펫을 교대했어요. 이제 맡은 펫: ${label} (${FEE_TEXT})` : `🌱 ${i + 1}번 밭에서 키우는 작물을 바꿨어요: ${c!.icon} ${c!.name} (${FEE_TEXT})`);
        opened?.close(); return;
      }
      w.toast(tendWhy(r), true);
      render();
    };
    body.append(row(go));
    if (w.wallet.balance < PET_PLOT_FEE) body.append(line('코인이 모자랍니다.', true));
  };
  const offs = [f.listen(render), w.wallet.listen(render)];
  const m = modal(mode === 'start' ? '🐾 펫에게 밭 맡기기' : mode === 'swap' ? '🐾 펫 교대' : '🌱 작물 바꾸기', body, [{ label: '닫기', onClick: () => {} }], false, () => { offs.forEach((o) => o()); opened = null; });
  withCloseX(m);
  opened = m;
  render();
}

// 펫이 맡은 내 밭: 쌓인 수확·다음 수확까지 남은 시간, 받기·교대·작물 바꾸기·맡기기 풀기. 남은 시간 글자만 0.2초마다 바꾼다
function openTend(w: World, i: number): void {
  if (opened) return;
  const f = w.farm;
  const body = el('div', { style: 'min-width:260px;max-width:420px;line-height:1.5' });
  let leftEl: HTMLElement | null = null, sig = '', busy = false, alive = true; // alive: 이 창이 떠 있다 (교대·작물 바꾸기는 이 창을 닫고 고르는 창을 연다)
  const view = () => plotView(f.data, i, serverNow());
  const sigOf = (): string => { const v = view(); return `${v.kind}|${v.tend?.id}|${v.tend?.n}|${v.tend?.full}|${v.crop?.id}`; };
  const stockText = (): string => { const v = view(); return `쌓인 수확 ${v.tend?.n ?? 0}/${PET_PLOT_CAP}번 · ${v.tend?.full ? '가득 찼어요: 받아야 다시 자라요' : `다음 수확까지 ${fmtLeft(v.leftMs)}`}`; };
  const render = (): void => {
    if (!alive) return;
    const v = view();
    if (v.kind !== 'pet' || !v.tend || !v.crop) { opened?.close(); return; }
    body.innerHTML = ''; sig = sigOf();
    const c = v.crop, n = v.tend.n, r = petReward(c);
    body.append(el('div', { style: 'font-size:16px;font-weight:700', text: `🐾 ${i + 1}번 밭 · ${petLabel(w, v.tend.id)}` }));
    body.append(line(`키우는 작물: ${c.icon} ${c.name}`));
    body.append(line(petGainText(c)));
    leftEl = el('div', { text: stockText() }); body.append(leftEl);
    if (n > 0) body.append(line(`지금 받으면: ${gainText(r.coins * n, r.points * n)}`));
    const act = (text: string, primary: boolean, on: () => void | Promise<void>): HTMLButtonElement => {
      const b = el('button', { class: 'btn small' + (primary ? ' primary' : ''), text }) as HTMLButtonElement;
      b.disabled = busy || f.working;
      b.onclick = async () => { if (busy) return; busy = true; try { await on(); } finally { busy = false; render(); } };
      return b;
    };
    const take = act(`수확 받기${n > 0 ? ` (${n}번)` : ''}`, n > 0, () => collect(w, i));
    if (n < 1) take.disabled = true;
    body.append(row(take,
      act('펫 교대', false, () => { opened?.close(); openTendPick(w, i, 'swap'); }),
      act('작물 바꾸기', false, () => { opened?.close(); openTendPick(w, i, 'crop'); }),
      act('맡기기 풀기', false, async () => {
        if (!(await confirmModal(`${i + 1}번 밭의 맡기기를 풀까요? 쌓인 수확은 받고, 자라던 것은 사라져요. 밭은 빈 밭으로 돌아와요.`, '풀기'))) return;
        if (await f.tendStop(i)) { w.toast(`🐾 ${i + 1}번 밭의 맡기기를 풀었어요.`); opened?.close(); } else w.toast('풀지 못했습니다. 잠시 후 다시 시도하세요.', true);
      })));
    body.append(line(`교대·작물 바꾸기: ${FEE_TEXT}. ${TEND_NOTE}`, true));
  };
  const offs = [f.listen(render)];
  const timer = window.setInterval(() => {
    if (sigOf() !== sig) { render(); return; }
    if (leftEl) leftEl.textContent = stockText();
  }, 200);
  const m = modal('🐾 펫이 맡은 밭', body, [{ label: '닫기', onClick: () => {} }], false, () => { alive = false; offs.forEach((o) => o()); window.clearInterval(timer); opened = null; });
  withCloseX(m);
  opened = m;
  render();
}

// 밭 보기: 자라는 중인 내 밭(남은 시간·물 줄 때)과 손님이 보는 남의 밭. 여기서 하는 일은 없다 (할 일이 생기면 F 가 바로 한다).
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
    else if (v.kind === 'pet' && v.crop && v.tend) {
      body.append(line(`🐾 펫이 맡은 밭이에요. 맡은 펫: ${petLabel(w, v.tend.id, mine)} · 키우는 작물: ${v.crop.icon} ${v.crop.name}`));
      body.append(line(`쌓인 수확 ${v.tend.n}/${PET_PLOT_CAP}번`, true));
    }
    else if (v.crop) {
      const c = v.crop;
      body.append(line(v.kind === 'ready' ? `${c.icon} ${c.name}이(가) 다 자랐어요!${mine ? ' 밭 앞에서 F 를 누르면 수확해요.' : ''}` : `${c.icon} ${c.name} 자라는 중`));
      if (v.kind === 'growing') { leftEl = el('div', { text: leftText() }); body.append(leftEl); }
      if (c.care) {
        const r = c.care;
        body.append(line(v.cared ? '💧 물을 줬어요: 정성 보상을 받아요.' : v.kind === 'ready' ? '물을 못 줘서 기본 보상이에요.' : v.canStartWater ? '💧 지금 물을 줄 수 있어요!' : v.canWater ? `💧 물 줄 시간이 곧 끝나서 ${WORK_MS / 1000}초 일을 마칠 수 없어요: 기본 보상이에요.` : now < v.waterFromMs ? `💧 ${fmtLeft(v.waterFromMs - now)} 뒤부터 물을 줄 수 있어요. (그때 밭 앞에서 F · ${WORK_MS / 1000}초)` : '💧 물 줄 시간이 지났어요: 기본 보상이에요.', true));
        body.append(line(`물 주기는 드는 것이 없어요 (${WORK_MS / 1000}초). 심고 ${r.fromMs / HOUR_MS}~${r.toMs / HOUR_MS}시간 사이에 한 번 주면 수확이 ${gainText(r.coins, r.points)}, 못 주면 ${gainText(c.coins, c.points)}`, true));
      }
      const r = harvestReward(c, v.cared);
      body.append(line(`${v.kind === 'ready' ? '수확하면' : '지금대로 수확하면'}: ${gainText(r.coins, r.points)}`, v.kind !== 'ready'));
    }
    if (mine) {
      body.append(el('div', { style: 'font-weight:700;margin:12px 0 4px', text: '🌾 내 농장' }));
      body.append(line(`가진 농사 포인트 ${fmtPoints(pointsOf(fd))} · 지금까지 수확 ${harvestsOf(fd)}번`));
      body.append(line(`농사 포인트는 수확하면 쌓이고, ${CROPS.filter((c) => c.needPoints).map((c) => `${c.name}를 심을 때(-${c.needPoints}P)`).join('·')}와 날라차기를 쓸 때(-${KICK_SPEND_POINTS}P) 줄어요.`, true));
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
