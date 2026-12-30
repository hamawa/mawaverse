import { el } from '../shared/util';
import { modal, withCloseX, confirmModal } from './ui';
import { showBuy } from './firstui';
import { getSprite, FRAME_W, FRAME_H } from './sprites';
import { spriteTop, drawLabel, drawBubble } from './render';
import { drawHat, hatBehind, hatPadX, nameStyle, titleStyle, petCanvas, petLookCanvas } from './cosmetics';
import {
  HATS, PINS, WINGS, HANDS, NAME_COLORS, FX, TITLES, BUBBLES, VOICES, MEGAPHONE, GOLD_COST, PET_GOODS, PET_HATS, PET_GLASSES, FISH_GOODS, PUSH_GOODS, GEAR_GOODS, ROD_GOODS, NET_GOODS, TOGGLE_KEY, SKI_GLOVES, SKI_GLOVES_EQ, GIFT_MSG_MAX, priceOf, fmtCoins, autoItemMs, autoKindOf, AUTO_MAX_MS, autoFillMin, autoFillCost, type ShopItem, type CosmeticKind,
  PET_FOOD, PET_RANGE_LEVEL, PET_GUARD_LEVEL, PET_SPEED_PER_LEVEL, PET_LEVEL_XP, petLevel, petNextXp, petScale, petGuard, foodPrice, foodCost, SCROLL, ROD_MAX_STARS, enhanceChance, starFactor,
  itemById, BAT, DARK_BAT, KICK_GEAR, kickCostText, AVATAR_TICKET, NICK_TICKET, ICE_ROD, KING_ROD_ID, KING_CRAFT_GOLD, KING_ENHANCE_GOLD, KING_NEED_STARS, KING_BASE_STARS, KING_MAX_STARS, kingChance, AWAKEN_MAX, AWAKEN_ICON, awakenItem, awakenEffectText, isXmasItem, isNewYearItem, TITLE_NEEDS, SELL_PCT, sellPrice, CUSTOM_TITLE_ID, TITLE_NAME_FEE, titleSub,
} from '../shared/shop';
import { xmasSeason } from '../shared/season';
import { newYearSeason } from '../shared/newyear';
import { KICK_SPEND_POINTS } from '../shared/flyingkick';
import { serverNow } from '../firebase/db';
import { fmtGold, PICK_MAX, PICK_TOTAL_COST, pickAttempts, pickBonus } from '../shared/mine';
import { woodBonus } from '../shared/home';
import type { WalletMgr } from './wallet';
import type { SellMgr } from './sell';
import type { FishTitleMgr } from './fishtitle';
import { FIRST_TITLE_ID } from '../shared/first';
import { FISH_STAGES, FISH_TITLE_ID, KING_TITLE_ID, fishStage, stageName, stageText } from '../shared/fishtitle';
import { SELLS, SELL_KINDS, sellChoices, sellGainText, type SellKind } from '../shared/sell';
import type { UserProfile, ServerConfig } from '../shared/types';
import { sfx } from './audio';
import { stopTry, tryMega, tryVoice } from './voice';
import { voiceTones } from '../shared/voice';
import { MEGA_LINES, MEGA_VOICES } from '../shared/mega';
import type { MegaMgr } from './mega';

export interface ShopHost {
  uid: string; profile: UserProfile; wallet: WalletMgr; config: ServerConfig; toast(msg: string, err?: boolean): void;
  onlineList?: () => { uid: string; nick: string }[];                 // 선물 받을 사람 고르기 (접속 중)
  lookupId?: (id: string) => Promise<{ uid: string; nick: string } | null>; // 아이디로 찾기
  namePet?: (id: string) => void;                                      // 펫 이름 짓기 (2026-11-20)
  petTending?: (id: string) => boolean;                                // 앞마당 밭을 맡은 펫인가 (2026-12-07): 맡은 동안은 데리고 다닐 수 없다
  nameTitle?: () => void;                                              // 작명 칭호의 글자 짓기 (2026-11-27)
  sell?: SellMgr;                                                      // 캔 것 팔기: 금덩이·나무를 코인으로 (2026-12-14. shared/sell.ts)
  watch?: (f: () => void) => () => void;                              // 지갑 밖의 값(집의 나무 · 낚시 칭호의 이름 · 강태공)이 바뀌면 알린다: 상점을 다시 그린다 (2026-12-21)
  mega?: Pick<MegaMgr, 'leftMs' | 'shout'>;                            // 확성기 (2026-12-23. shared/mega.ts)
  fishTitle?: FishTitleMgr;                                            // 낚시 칭호의 단계와 강태공 (2026-12-23. shared/fishtitle.ts)
  kingNick?: () => Promise<string | null>;                             // 지금 강태공(누적 1등)의 닉네임
  kick?: { on: () => boolean; set: (on: boolean) => void; points?: () => number };             // 날라차기 장착 (배우는 값 없음. 쓸 때마다 드는 값만 보여 준다)
  previewFx?: (id: string) => void;                                  // 이펙트를 잠깐 입혀 본다 (2026-11-19 건의. 내 화면에만)
  catchTotals?: () => Promise<{ fish: number; bug: number; ach: number; wood: number }>; // 내 누적 낚시·채집 마릿수와 캔 나무 (달성 칭호의 조건. 2026-11-25)
}

// 낚시 칭호의 이름 고르기 (2026-12-23): 일곱 이름과 문턱을 전부 보여 주고, 연 이름 가운데 하나를 고른다. 사기 전에는 구경만 된다
function openFishTitles(h: ShopHost, ft: FishTitleMgr, count: number): void {
  const list = el('div', { class: 'ft-list' }), top = fishStage(count);
  const draw = () => {
    list.innerHTML = '';
    FISH_STAGES.forEach((st, i) => {
      const s = i + 1, open = s <= top;
      let right: HTMLElement;
      if (!open) right = el('small', { class: 'muted', text: `🔒 ${(st.n - count).toLocaleString('ko-KR')}마리 남음` });
      else if (ft.owned && s === ft.shown) right = el('small', { class: 'on', text: '✅ 지금 이름' });
      else {
        const b = el('button', { class: 'btn small', text: '이 이름으로' });
        b.disabled = !ft.owned;
        b.onclick = async () => { b.disabled = true; if (!(await ft.pick(s, count))) h.toast('바꾸지 못했습니다. 잠시 후 다시 시도하세요.', true); draw(); };
        right = b;
      }
      list.append(el('div', { class: `ft-row${open ? '' : ' lock'}` }, [titlePreview(FISH_TITLE_ID, st.name), el('div', { class: 'tx' }, [el('b', { text: stageText(st) }), el('small', { text: st.desc })]), right]));
    });
  };
  draw();
  const how = ft.owned ? '가장 높은 이름을 달고 있으면 다음 단계에서 저절로 바뀌어요. 지나온 이름을 고르면 그 이름 그대로 있어요.' : '한 번만 사면 돼요. 그 뒤로는 마릿수를 채울 때마다 이름이 저절로 바뀌어요.';
  modal('🐟 낚시 칭호', el('div', {}, [el('div', { class: 'muted', style: 'font-size:12px;line-height:1.5;margin-bottom:8px', text: `지금까지 ${count.toLocaleString('ko-KR')}마리를 낚았어요. ${how}` }), list]), [{ label: '닫기', onClick: () => {} }]);
}

// 선물 받을 사람 고르기 (2026-11-09): 접속 중인 사람 목록 + 아이디 입력, 메시지(선택)
function giftPicker(h: ShopHost, item: ShopItem, price: number): Promise<{ to: { uid: string; nick: string }; msg: string } | null> {
  return new Promise((resolve) => {
    let picked: { uid: string; nick: string } | null = null;
    const body = el('div', { class: 'gift-pick' });
    body.append(el('p', { class: 'muted', text: `${item.icon} ${item.name} (${fmtCoins(price)})을(를) 누구에게 보낼까요? 상대가 이미 가진 것은 보낼 수 없어요.` }));
    const list = el('div', { class: 'gift-list' });
    const chosen = el('div', { class: 'muted', text: '받는 사람: (아직 안 골랐어요)' });
    const pick = (p: { uid: string; nick: string }) => { picked = p; chosen.textContent = `받는 사람: ${p.nick}`; [...list.children].forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.uid === p.uid)); };
    const online = (h.onlineList?.() || []).filter((p) => p.uid !== h.uid);
    if (!online.length) list.append(el('span', { class: 'muted', text: '지금 접속 중인 사람이 없어요. 아래에 아이디를 넣어 보세요.' }));
    for (const p of online) { const b = el('button', { class: 'btn small', text: p.nick }); b.dataset.uid = p.uid; b.onclick = () => pick(p); list.append(b); }
    const idRow = el('div', { class: 'row', style: 'gap:6px;margin-top:6px' });
    const idIn = el('input', { type: 'text', placeholder: '아이디로 찾기', maxlength: '64' });
    const idBtn = el('button', { class: 'btn small', text: '찾기' });
    idBtn.onclick = async () => {
      const id = idIn.value.trim(); if (!id || !h.lookupId) return;
      idBtn.disabled = true;
      const p = await h.lookupId(id).catch(() => null);
      idBtn.disabled = false;
      if (!p) { h.toast('그 아이디를 찾지 못했어요.', true); return; }
      if (p.uid === h.uid) { h.toast('나에게는 보낼 수 없어요.', true); return; }
      if (!list.querySelector(`[data-uid="${p.uid}"]`)) { const b = el('button', { class: 'btn small', text: p.nick }); b.dataset.uid = p.uid; b.onclick = () => pick(p); list.append(b); }
      pick(p);
    };
    idIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); idBtn.click(); } };
    idRow.append(idIn, idBtn);
    const msgIn = el('input', { type: 'text', placeholder: `한마디 (선택, ${GIFT_MSG_MAX}자)`, maxlength: String(GIFT_MSG_MAX), style: 'margin-top:6px;width:100%' });
    body.append(list, idRow, chosen, msgIn);
    let done = false;
    const m = modal('🎁 선물하기', body, [
      { label: '취소', onClick: () => { done = true; resolve(null); } },
      { label: `${fmtCoins(price)} 보내기`, primary: true, keep: true, onClick: () => { if (!picked) { h.toast('받는 사람을 골라 주세요.', true); return; } done = true; m.close(); resolve({ to: picked, msg: msgIn.value.trim() }); } },
    ], false, () => { if (!done) resolve(null); });
  });
}

type Tab = 'hat' | 'name' | 'fx' | 'title' | 'bubble' | 'pet' | 'fish' | 'gear';
const TABS: { id: Tab; icon: string; label: string }[] = [{ id: 'hat', icon: '🎩', label: '모자' }, { id: 'name', icon: '🏷', label: '이름표' }, { id: 'fx', icon: '✨', label: '이펙트' }, { id: 'title', icon: '🎖', label: '칭호' }, { id: 'bubble', icon: '💬', label: '채팅' }, { id: 'pet', icon: '🐾', label: '펫' }, { id: 'fish', icon: '🎒', label: '용품' }, { id: 'gear', icon: '⚔', label: '장비' }];
// 하위 탭 (2026-12-22, v103, 저장소 주인 요청): 품목이 많은 탭은 안에서 한 번 더 나눈다. 하위 탭이 없는 탭(이름표·이펙트)은 전처럼 한 목록이다.
// 말풍선 탭은 목소리 팩과 확성기가 생기면서 채팅 탭이 됐다 (2026-12-23).
// 모자 탭의 하위 탭 id 는 품목 종류(CosmeticKind)와 같다. note 는 그 하위 탭의 맨 위에 적는 한 줄이다
export interface ShopSub { id: string; label: string; note?: string }
export const SHOP_SUBS: Partial<Record<Tab, ShopSub[]>> = {
  hat: [{ id: 'hat', label: '모자' }, { id: 'pin', label: '머리핀', note: '모자와 같이 쓸 수 있어요.' }, { id: 'wing', label: '날개', note: '모자와 같이 쓸 수 있어요.' }, { id: 'hand', label: '손에 드는 것', note: '모자와 같이 쓸 수 있어요.' }],
  title: [{ id: 'fun', label: '재미 칭호' }, { id: 'ach', label: '달성 칭호' }, { id: 'top', label: '고급 칭호' }],
  bubble: [{ id: 'bubble', label: '말풍선' }, { id: 'voice', label: '목소리 팩', note: '채팅을 칠 때마다 소리가 같이 나요. 내 말풍선이 보이는 사람 가운데 게임 소리를 켠 사람에게 들려요. ▶ 를 누르면 미리 들을 수 있어요.' }, { id: 'mega', label: '확성기', note: '고른 대사가 접속한 모두에게 나가요. 목소리는 게임 소리를 켠 사람에게 들리고, 글은 모두에게 보여요. (AI로 만든 목소리)' }],
  pet: [{ id: 'pet', label: '펫' }, { id: 'look', label: '펫 꾸미기', note: '데리고 다니는 펫이 써요.' }],
  fish: [{ id: 'fish', label: '낚시·채집' }, { id: 'bat', label: '빠따' }, { id: 'ticket', label: '교환권' }],
  gear: [{ id: 'fish', label: '낚시·채집' }, { id: 'mine', label: '금광' }, { id: 'fight', label: '밀치기·고급 장비' }],
};
// 칭호가 어느 하위 탭에 드는지는 shared/shop.ts titleSub 가 정한다

// 펫 미리보기 (4배 × 레벨 크기)
function petPreview(id: string, scale = 1): HTMLElement {
  const src = petCanvas(id);
  const cv = document.createElement('canvas');
  cv.width = 120; cv.height = 84;
  if (src) {
    const c = cv.getContext('2d')!; c.imageSmoothingEnabled = false;
    const fit = Math.min(scale, (cv.width - 4) / (src.width * 4), (cv.height - 4) / (src.height * 4));
    const w = Math.round(src.width * 4 * fit), h = Math.round(src.height * 4 * fit);
    c.drawImage(src, 0, 0, src.width, src.height, Math.round((cv.width - w) / 2), cv.height - h, w, h);
  }
  return cv;
}

// 내 아바타에 모자를 씌운 미리보기 (2배). 머리 위로 솟는 것(풍선 12px)과 양옆으로 나가는 것(날개 6px)이 잘리지 않게 여백을 둔다
// (2026-11-26 전에는 여백이 없어서, 머리 꼭대기가 프레임 맨 위인 캐릭터는 높은 모자의 윗부분이 잘려 보였다)
const HAT_PAD_X = 6, HAT_PAD_TOP = 12;
function hatPreview(avatar: string, hat: string | null): HTMLCanvasElement {
  const spr = getSprite(avatar, 0, 0, 'none');
  const padX = Math.max(HAT_PAD_X, hatPadX(hat));
  const cv = document.createElement('canvas');
  cv.width = (FRAME_W + padX * 2) * 2; cv.height = (FRAME_H + HAT_PAD_TOP) * 2;
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.scale(2, 2);
  const top = spriteTop(spr);
  if (hat && hatBehind(hat)) drawHat(c, hat, padX, HAT_PAD_TOP, top, 0);
  c.drawImage(spr, padX, HAT_PAD_TOP);
  if (hat && !hatBehind(hat)) drawHat(c, hat, padX, HAT_PAD_TOP, top, 0);
  return cv;
}
// 이름표 미리보기
// 칭호 미리보기: 게임 안에서 닉네임 위에 뜨는 모습 그대로
function titlePreview(id: string, custom?: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 140; cv.height = 26;
  const st = titleStyle(id, custom);
  if (st) drawLabel(cv.getContext('2d')!, st.text, 70, 22, st.color, st.bg, 10, st.border);
  return cv;
}
// 말풍선 꾸미기 미리보기: 게임 안에서 뜨는 모습 그대로
function bubblePreview(id: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 140; cv.height = 58;
  drawBubble(cv.getContext('2d')!, { text: '안녕하세요!', kind: 'near', at: 0 }, 70, 54, 2, id, performance.now());
  return cv;
}
function namePreview(nick: string, nc: string | null): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 140; cv.height = 26;
  const c = cv.getContext('2d')!;
  const st = nameStyle(nc);
  drawLabel(c, nick, 70, 24, st ? st.color : '#ffe9a8', st ? st.bg : 'rgba(0,0,0,0.55)', 12, st?.border);
  return cv;
}

export function openShop(h: ShopHost): void {
  const body = el('div', { class: 'shop' });
  // 창이 닫히면(✕ · Esc · 바깥 누르기 어느 길이든) 구독을 푼다
  const offs: Array<() => void> = [];
  const m = modal('🛍 상점', body, [], true, () => { offs.forEach((f) => f()); });
  m.root.querySelector('.actions')?.remove();
  withCloseX(m);
  const head = el('div', { class: 'shop-head' });
  const tabs = el('div', { class: 'tabs shop-tabs' });
  const subs = el('div', { class: 'subtabs' }); // 하위 탭 줄 (하위 탭이 없는 탭에서는 감춘다)
  const pane = el('div', { class: 'shop-pane' });
  const XMAS_NOTE = '🎄 크리스마스 한정 품목은 12월 25일까지 팔아요: 모자(손에 드는 것) · 이름표 · 이펙트 · 칭호 · 채팅(말풍선) · 펫 · 펫 꾸미기 (꼬마 트리는 집 창의 꾸미기에서)';
  const NEWYEAR_NOTE = '🎉 새해 한정 품목은 1월 3일까지 팔아요: 이름표 · 이펙트 · 칭호 · 채팅(말풍선)';
  const xnote = el('div', { class: 'muted', style: 'font-size:12px;margin:0 0 6px' });
  body.append(head, xnote, tabs, subs, pane);
  // 크리스마스 한정 (2026-11-21): 그 철(12/1~12/25)에만 판다. 철에는 맨 앞에 놓고, 철이 지나면 가진 사람에게만 보인다 (착용·해제는 계속 할 수 있어야 한다)
  const xmasNow = (): boolean => xmasSeason(serverNow());
  // 새해 한정 (2026-12-07): 12/26~1/3. 같은 방식이다 (두 철은 겹치지 않는다)
  const newYearNow = (): boolean => newYearSeason(serverNow());
  const isLimited = (id: string): boolean => isXmasItem(id) || isNewYearItem(id);
  const inSeason = (id: string): boolean => (isXmasItem(id) ? xmasNow() : isNewYearItem(id) ? newYearNow() : true);
  const offSeason = (id: string): boolean => isLimited(id) && !inSeason(id); // 철이 지난 한정 품목: 다시 살 수 없고 선물도 못 한다
  const onShelf = (items: ShopItem[]): ShopItem[] => {
    const now = items.filter((i) => isLimited(i.id) && inSeason(i.id)), rest = items.filter((i) => !isLimited(i.id));
    return [...now, ...rest, ...items.filter((i) => offSeason(i.id) && h.wallet.owns(i.id))].filter((i) => i.id !== FIRST_TITLE_ID || h.wallet.owns(i.id)); // 새내기 칭호는 받은 사람에게만 보인다
  };
  let tab: Tab = 'hat';
  let filling: 'fish' | 'bug' | '' = ''; // 1시간까지 채우는 중 (서버 도우미를 다녀오는 동안 또 누르지 않게)
  const tabBtns = new Map<Tab, HTMLButtonElement>();
  for (const t of TABS) {
    const b = el('button', { 'data-tab': t.id }, [el('span', { class: 'tab-ic', text: t.icon + ' ' }), t.label]);
    b.onclick = () => { tab = t.id; render(); };
    tabBtns.set(t.id, b); tabs.append(b);
  }
  // 탭마다 마지막으로 본 하위 탭 (창을 닫으면 처음으로)
  const subAt = new Map<Tab, string>();
  const subNow = (): string => { const list = SHOP_SUBS[tab]; if (!list) return ''; const s = subAt.get(tab); return s && list.some((x) => x.id === s) ? s : list[0].id; };
  const prices = h.config.prices;
  // 달성 칭호 (2026-11-25): 조건은 내 누적 마릿수다. 칭호 탭을 처음 열 때 한 번 읽는다 (못 읽으면 잠긴 채로 둔다)
  let totals: { fish: number; bug: number; ach: number; wood: number } | null = null, totalsAsked = false;
  let kingNick = '', kingFor = ''; // 강태공의 닉네임과 그것을 물어본 uid (칭호 탭을 열 때, 그리고 1등이 바뀌었을 때 한 번씩 찾는다)

  // 🎁 선물 버튼: 보관함 품목(모자·이름표·이펙트·장비·낚싯대·잠자리채)은 남에게 사 줄 수 있다 (2026-11-09)
  const giftBtn = (item: ShopItem, price: number) => {
    const b = el('button', { class: 'btn small', text: '🎁', title: `${item.name} 선물하기 (${fmtCoins(price)})` });
    if (h.wallet.balance < price) { b.disabled = true; b.title = '와가 모자랍니다'; }
    b.onclick = async () => {
      b.disabled = true;
      try {
        const pick = await giftPicker(h, item, price);
        if (!pick) { b.disabled = false; return; }
        const r = await h.wallet.giftItem(item.id, price, pick.to, pick.msg);
        if (r === 'ok') { sfx('coin'); h.toast(`🎁 ${pick.to.nick} 님에게 ${item.name}을(를) 선물했어요!`); }
        else if (r === 'owned') h.toast(`${pick.to.nick} 님은 이미 ${item.name}을(를) 가지고 있어요.`, true);
        else if (r === 'coins') h.toast('와가 모자랍니다.', true);
        else h.toast('선물을 전달하지 못했어요. 다음 접속 때 다시 전달됩니다.', true);
      } catch { h.toast('처리하지 못했습니다.', true); }
      render();
    };
    return b;
  };

  // 들어보기: 게임 소리를 꺼 두었어도 들린다. 나는 동안 단추를 밝힌다
  const listen = async (b: HTMLElement, play: Promise<number>): Promise<void> => {
    for (const x of Array.from(body.querySelectorAll('.playing'))) x.classList.remove('playing');
    b.classList.add('playing');
    const ms = await play;
    if (!ms) { b.classList.remove('playing'); h.toast('소리를 내지 못했어요. 잠시 후 다시 눌러 주세요.', true); return; }
    window.setTimeout(() => b.classList.remove('playing'), ms);
  };
  // 목소리 팩 안의 목소리들 (2026-12-23): 누르면 들린다(사기 전에도). 산 뒤에는 누른 목소리로 바뀐다
  const tonePicker = (item: ShopItem): HTMLElement => {
    const owned = h.wallet.owns(item.id), now = h.wallet.voiceTone(item.id), box = el('div', { class: 'tones' });
    voiceTones(item.id).forEach((t, i) => {
      const b = el('button', { class: 'btn small' + (owned && i === now ? ' primary' : ''), text: `▶ ${t.name}`, title: owned ? '누르면 이 목소리로 바뀌어요' : '들어보기' });
      b.dataset.tone = `${item.id}-${i}`;
      b.onclick = async () => {
        const play = tryVoice({ pack: item.id, tone: i }, `안녕하세요! ${h.profile.nick}입니다!`);
        if (owned && i !== now) {
          if (!(await h.wallet.setVoiceTone(item.id, i))) h.toast('바꾸지 못했습니다. 잠시 후 다시 시도하세요.', true);
          render(`[data-tone="${item.id}-${i}"]`);
        }
        void listen(pane.querySelector<HTMLElement>(`[data-tone="${item.id}-${i}"]`) ?? b, play);
      };
      box.append(b);
    });
    return box;
  };
  // 확성기 (2026-12-23. shared/mega.ts): 목소리를 고르고 대사마다 들어본 다음, 외치기를 누르면 묻고 바로 나간다
  let megaVoice = 0, megaTimer = 0;
  const megaPane = (): HTMLElement => {
    const price = priceOf(MEGAPHONE, prices), left = h.mega?.leftMs() ?? 0, poor = h.wallet.balance < price;
    const box = el('div', { class: 'mega-shop' }), top = el('div', { class: 'mega-top' }, [el('span', { class: 'muted', text: '목소리' })]);
    MEGA_VOICES.forEach((v, i) => {
      const b = el('button', { class: 'btn small' + (i === megaVoice ? ' primary' : ''), text: v.name });
      b.dataset.mv = String(i);
      b.onclick = () => { megaVoice = i; stopTry(); render(`[data-mv="${i}"]`); };
      top.append(b);
    });
    const wait = left > 0 ? `⏳ ${Math.ceil(left / 60000)}분 뒤에 다시 외칠 수 있어요` : poor ? '와가 모자라요' : '한 사람이 10분에 한 번';
    box.append(top, el('div', { class: 'muted', style: 'font-size:12px;margin:0 0 8px', text: `한 번 외치는 데 ${fmtCoins(price)} · ${wait}` }));
    const list = el('div', { class: 'mega-list' });
    MEGA_LINES.forEach((line, l) => {
      const play = el('button', { class: 'btn small', text: '▶', title: '들어보기' }), go = el('button', { class: 'btn small primary', text: '외치기' });
      play.dataset.ml = String(l);
      play.onclick = () => { void listen(play, tryMega(l, megaVoice)); };
      go.disabled = left > 0 || poor || !h.mega;
      go.onclick = async () => {
        go.disabled = true;
        const voice = megaVoice;
        if (!(await confirmModal(`“${line}” ${MEGA_VOICES[voice].name} 목소리로 모두에게 외칠까요? (${fmtCoins(price)})`))) { go.disabled = false; return; }
        stopTry();
        const r = (await h.mega?.shout(l, voice)) ?? 'nourl';
        if (r === 'ok') h.toast('📢 모두에게 외쳤어요!');
        else h.toast(r === 'coins' ? '와가 모자랍니다.' : r === 'wait' ? '확성기는 10분에 한 번만 쓸 수 있어요.' : r === 'mafia' ? '🕵 마피아 게임 중에는 확성기를 쓸 수 없어요.'
          : r === 'offline' ? '응답을 받지 못했어요. 와가 줄었는지 확인한 뒤 다시 해 주세요.' : '외치지 못했습니다. 잠시 후 다시 시도하세요.', true);
        render();
      };
      list.append(el('div', { class: 'mega-line' }, [el('div', { class: 'say', text: line }), play, go]));
    });
    box.append(list);
    clearTimeout(megaTimer);
    if (left > 0) megaTimer = window.setTimeout(() => { if (box.isConnected) render(); }, Math.min(left, (left % 60000) + 500)); // 남은 분이 바뀔 때 다시 그린다
    return box;
  };
  offs.push(() => { clearTimeout(megaTimer); stopTry(); });
  // 강태공 (2026-12-23): 낚시 누적 1등 한 명만 단다. 사고팔지 않으므로 값·선물·판매가 없다 (보관함에 넣고 빼는 것은 서버 도우미: worker/src/king.ts)
  const kingCard = (item: ShopItem) => {
    const owned = h.wallet.owns(item.id), on = owned && h.wallet.equipped('title') === item.id, k = h.fishTitle?.king;
    const card = el('div', { class: 'shop-card' + (on ? ' eq' : '') }, [titlePreview(item.id), el('div', { class: 'nm', text: item.name }), el('div', { class: 'ds', text: item.desc })]);
    card.append(el('div', { class: 'ds', text: !k ? '오늘 밤 12시에 처음 정해져요' : owned ? `지금 1등이에요! (${k.c.toLocaleString('ko-KR')}마리)` : `지금 1등: ${kingNick || '…'} (${k.c.toLocaleString('ko-KR')}마리)` }));
    if (k && !owned && totals) card.append(el('div', { class: 'ds', text: `내 기록 ${totals.fish.toLocaleString('ko-KR')}마리` }));
    card.append(el('div', { class: 'pr', text: on ? '착용 중' : owned ? '보유' : '1등만' }));
    const btn = el('button', { class: 'btn small', text: on ? '해제' : '착용' });
    if (!owned) { btn.disabled = true; btn.title = '낚시 누적 1등만 달 수 있어요'; }
    btn.onclick = async () => { btn.disabled = true; await h.wallet.equip('title', on ? null : item.id); render(); };
    card.append(el('div', { class: 'row', style: 'gap:4px;justify-content:center' }, [btn]));
    return card;
  };
  // 새내기 (2026-12-30): 첫걸음의 보상. 사고팔 수 없고 달고 떼기만 한다
  const giftCard = (item: ShopItem) => {
    const on = h.wallet.equipped('title') === item.id, btn = el('button', { class: 'btn small', text: on ? '해제' : '착용' });
    btn.onclick = async () => { btn.disabled = true; await h.wallet.equip('title', on ? null : item.id); render(); };
    return el('div', { class: 'shop-card' + (on ? ' eq' : '') }, [titlePreview(item.id), el('div', { class: 'nm', text: item.name }), el('div', { class: 'ds', text: item.desc }), el('div', { class: 'pr', text: on ? '착용 중' : '보유' }), el('div', { class: 'row', style: 'gap:4px;justify-content:center' }, [btn])]);
  };
  const cosmeticCard = (item: ShopItem, kind: CosmeticKind) => {
    const price = priceOf(item, prices);
    const owned = h.wallet.owns(item.id);
    const eq = h.wallet.equipped(kind) === item.id;
    const card = el('div', { class: 'shop-card' + (eq ? ' eq' : '') });
    const xp = kind === 'pet' ? h.wallet.petXp(item.id) : 0;
    if (kind === 'hat' || kind === 'pin' || kind === 'wing' || kind === 'hand') card.append(hatPreview(h.profile.avatar, item.id));
    else if (kind === 'name') card.append(namePreview(h.profile.nick, item.id));
    else if (kind === 'title') card.append(titlePreview(item.id, item.id === CUSTOM_TITLE_ID ? h.wallet.titleName() || '내가 짓는 칭호' // 작명 칭호: 지은 글자(없으면 보기 글자)
      : item.id === FISH_TITLE_ID ? stageName(owned && h.fishTitle ? h.fishTitle.shown : Math.max(1, fishStage(totals?.fish ?? 0))) ?? undefined : undefined)); // 낚시 칭호: 지금 보이는(사면 보일) 단계의 이름
    else if (kind === 'bubble') card.append(bubblePreview(item.id));
    else if (kind === 'voice') card.append(el('div', { class: 'ic', text: item.icon }), tonePicker(item));
    else if (kind === 'pet') card.append(petPreview(item.id, petScale(xp)));
    else if (kind === 'pethat' || kind === 'petglass') card.append(petLookCanvas(h.wallet.equipped('pet') || 'petdog', kind === 'pethat' ? { hat: item.id } : { glass: item.id })); // 데리고 있는 펫(없으면 강아지)에게 입혀 본 모습
    else card.append(el('div', { class: 'ic', text: item.icon }));
    const lv = petLevel(xp);
    const petNm = kind === 'pet' ? h.wallet.petName(item.id) : '';
    card.append(el('div', { class: 'nm', text: kind === 'pet' ? `${item.name}${petNm ? ` “${petNm}”` : ''} Lv.${lv}` : item.name }));
    // 이펙트 미리보기 (2026-11-19 건의): 상점을 닫고 내 캐릭터에 잠깐 입혀 걸어 본다. 사지 않아도 볼 수 있다
    if (kind === 'fx' && h.previewFx) {
      const pv = el('button', { class: 'btn small', text: '👀 미리보기' });
      pv.onclick = () => { m.close(); h.previewFx!(item.id); };
      card.append(pv);
    }
    if (kind === 'pet') {
      // 레벨·경험치 바·먹이 주기 (2026-11-10). 먹이는 데리고 있는 펫에게만 (한 번에 1·10개)
      const next = petNextXp(xp);
      const bar = el('div', { class: 'pet-xp' });
      const prev = PET_LEVEL_XP[lv - 1] || 0;
      bar.append(el('div', { class: 'fill', style: `width:${next ? Math.round(((xp - prev) / (next - prev)) * 100) : 100}%` }));
      card.append(bar, el('div', { class: 'ds', text: next ? `먹이 ${xp}/${next}개 → Lv.${lv + 1}` : '최고 레벨' }));
      // 효과는 펫 종류와 상관없이 같다 (2026-11-10 밤)
      card.append(el('div', { class: 'ds', text: `걷기 +${Math.round(PET_SPEED_PER_LEVEL * lv * 100)}% (레벨마다 +${PET_SPEED_PER_LEVEL * 100}%)` }));
      card.append(el('div', { class: 'ds', text: `${lv >= PET_RANGE_LEVEL ? '✅' : `Lv${PET_RANGE_LEVEL}`} 채집 2칸 · 달려도 벌레 안 도망` }));
      card.append(el('div', { class: 'ds', text: `${petGuard(xp) ? '✅' : `Lv${PET_GUARD_LEVEL}`} 채집 3칸 · 밀치기·말랑이·끌기 100% 막고 80% 되받아침` }));
      if (owned && eq && next) {
        // 먹이 주기 칸: 카드 폭(150px)에 가로로 안 들어가서 위아래로 쌓는다. 가격은 먹인 수에 따라 오르므로 지금 값을 보여 준다 (2026-11-10)
        const fp = priceOf(PET_FOOD, prices);
        const feedBox = el('div', { class: 'pet-feed' });
        feedBox.append(el('div', { class: 'ds', text: `${PET_FOOD.icon} 먹이 주기 · 다음 ${fmtCoins(foodPrice(fp, xp))}` }));
        for (const n of [1, 10]) {
          const cost = foodCost(fp, xp, n);
          const b = el('button', { class: 'btn small' + (n === 1 ? ' primary' : ''), text: `${n}개 ${fmtCoins(cost)}`, title: `먹이 ${n}개 주기` });
          if (h.wallet.balance < cost) { b.disabled = true; b.title = '와가 모자랍니다'; }
          b.onclick = async () => {
            b.disabled = true;
            const before = petLevel(h.wallet.petXp(item.id));
            const ok = await h.wallet.feedPet(item.id, fp, n);
            if (!ok) h.toast('와가 모자랍니다.', true);
            else { const after = petLevel(h.wallet.petXp(item.id)); if (after > before) h.toast(`${item.icon} ${item.name} Lv.${after}! 몸집이 커졌다.`); }
            render(`[data-pet="${item.id}"][data-feed="${n}"]`); // 연타할 수 있게 같은 자리의 새 버튼에 포커스를 돌려준다
          };
          b.dataset.pet = item.id; b.dataset.feed = String(n);
          feedBox.append(b);
        }
        card.append(feedBox);
      } else if (owned && !eq && next) card.append(el('div', { class: 'ds muted', text: '먹이는 데리고 있을 때 줄 수 있어요' }));
    } else if (item.desc) card.append(el('div', { class: 'ds', text: item.desc }));
    const pet = kind === 'pet';
    const gold = GOLD_COST[item.id] || 0; // 금덩이가 함께 드는 품목 (순금 이름표)
    // 달성 칭호: 조건을 채우기 전에는 살 수 없다 (가진 뒤에는 보통 칭호와 같다). 선물 단추도 없다
    const need = kind === 'title' ? TITLE_NEEDS[item.id] : undefined;
    const done = need && totals ? totals[need.what] : null;
    const locked = !!need && !owned && (done === null || done < need.n);
    if (need && !owned) card.append(el('div', { class: 'ds', text: done === null ? '기록을 읽는 중…' : `${locked ? '🔒' : '✅'} ${need.label} ${done.toLocaleString('ko-KR')} / ${need.n.toLocaleString('ko-KR')}${need.unit}` }));
    if (item.id === FISH_TITLE_ID && owned && totals) { // 낚시 칭호: 다음 이름까지 남은 마릿수
      const next = FISH_STAGES[fishStage(totals.fish)];
      card.append(el('div', { class: 'ds', text: next ? `낚시 ${totals.fish.toLocaleString('ko-KR')}마리 · 다음 이름까지 ${(next.n - totals.fish).toLocaleString('ko-KR')}마리` : `낚시 ${totals.fish.toLocaleString('ko-KR')}마리 · 마지막 이름이에요` }));
    }
    const tending = pet && owned && !eq && !!h.petTending?.(item.id); // 밭을 맡은 펫: 데리고 다닐 수 없다 (규칙은 맡길 때만 본다. 그 뒤는 여기서 막는다)
    card.append(el('div', { class: 'pr', text: owned ? (eq ? (pet ? '데리고 있음' : '착용 중') : tending ? '🌱 밭을 맡는 중' : '보유') : gold ? `${fmtCoins(price)} + ${fmtGold(gold)}` : fmtCoins(price) }));
    const btn = el('button', { class: 'btn small' + (owned ? '' : ' primary'), text: owned ? (eq ? (pet ? '집에 두기' : '해제') : (pet ? '데리고 다니기' : '착용')) : '구매' });
    if (locked) { btn.disabled = true; btn.title = '조건을 채우면 살 수 있어요'; }
    else if (!owned && h.wallet.balance < price) { btn.disabled = true; btn.title = '와가 모자랍니다'; }
    else if (!owned && gold && h.wallet.gold < gold) { btn.disabled = true; btn.title = '금덩이가 모자랍니다 (금광에서 캘 수 있어요)'; }
    btn.onclick = async () => {
      if (tending) { h.toast('밭을 맡고 있는 펫이에요. 데리고 다니려면 그 밭에서 다른 만렙 펫과 교대하거나 맡기기를 풀어 주세요.', true); return; }
      btn.disabled = true;
      try {
        if (!owned) {
          if (!(await confirmModal(gold ? `${item.name}을(를) ${fmtCoins(price)} + ${fmtGold(gold)}에 만들까요?` : `${item.name}을(를) ${fmtCoins(price)}에 살까요?`))) { btn.disabled = false; return; }
          if (!(gold ? await h.wallet.buyGold(item.id, price, gold) : await h.wallet.buyCosmetic(item.id, price))) { h.toast(gold ? '와나 금덩이가 모자랍니다.' : '와가 모자랍니다.', true); btn.disabled = false; return; }
          sfx('coin');
          if (item.id === FISH_TITLE_ID) await h.fishTitle?.bought(totals?.fish ?? 0); // 달기 전에 지금 마릿수의 이름으로 맞춘다
          await h.wallet.equip(kind, item.id);
          h.toast(pet ? `${item.icon} ${item.name} 입양! 바로 따라옵니다.` : `${item.icon} ${item.name} 구매! 바로 착용했습니다.`);
          if (item.id === CUSTOM_TITLE_ID && h.nameTitle) { m.close(); h.nameTitle(); return; } // 작명 칭호: 산 김에 바로 글자를 짓는다 (나중에 카드의 단추로도 된다)
        } else await h.wallet.equip(kind, eq ? null : item.id);
      } catch { h.toast('처리하지 못했습니다.', true); }
      render();
    };
    card.append(el('div', { class: 'row', style: 'gap:4px;justify-content:center' }, gold || need || offSeason(item.id) ? [btn] : [btn, giftBtn(item, price)])); // 금덩이 품목은 선물할 수 없다 (규칙). 철이 지난 한정 품목(크리스마스·새해)과 달성 칭호도 선물 단추가 없다
    // 판매 (2026-11-26): 가진 치장템을 지금 값의 SELL_PCT % 에 판다. 펫·금덩이 품목에는 없다 (shop.ts canSell)
    const refund = owned ? sellPrice(item, prices) : 0;
    if (refund > 0) {
      const sb = el('button', { class: 'btn small', text: `판매 +${refund.toLocaleString('ko-KR')}`, title: `지금 값의 ${SELL_PCT}% 를 돌려받습니다` });
      sb.dataset.sellitem = item.id;
      sb.onclick = async () => {
        sb.disabled = true;
        const limited = offSeason(item.id) ? ' 지금은 다시 살 수 없는 한정 품목입니다.' : '';
        if (!(await confirmModal(`${item.name}을(를) ${fmtCoins(refund)}에 팔까요? (지금 값의 ${SELL_PCT}%) 판 뒤에는 다시 사야 합니다.${limited}`))) { sb.disabled = false; return; }
        if (await h.wallet.sellItem(item, refund)) { sfx('coin'); h.toast(`${item.icon} ${item.name}을(를) 팔았습니다. +${refund.toLocaleString('ko-KR')}와`); }
        else h.toast('팔지 못했습니다. 잠시 후 다시 시도하세요.', true);
        render();
      };
      card.append(el('div', { class: 'row', style: 'justify-content:center;margin-top:4px' }, [sb]));
    }
    // 펫 이름 짓기 (2026-11-20 건의): 가진 펫마다
    if (pet && owned && h.namePet) {
      const nb = el('button', { class: 'btn small', text: petNm ? '✏ 이름 바꾸기' : '✏ 이름 짓기', style: 'margin-top:4px' });
      nb.onclick = () => { m.close(); h.namePet!(item.id); };
      card.append(nb);
    }
    // 낚시 칭호 (2026-12-23): 일곱 이름을 보고, 가진 사람은 연 이름 가운데서 고른다
    if (item.id === FISH_TITLE_ID && h.fishTitle && totals) {
      const nb = el('button', { class: 'btn small', text: owned ? '📜 이름 고르기' : '📜 이름 전부 보기', style: 'margin-top:4px' }), ft = h.fishTitle, count = totals.fish;
      nb.dataset.fishtitle = '1';
      nb.onclick = () => openFishTitles(h, ft, count);
      card.append(nb);
    }
    // 작명 칭호 (2026-11-27): 가진 사람은 글자를 짓고 바꾼다 (처음은 무료, 다시 바꿀 때마다 요금)
    if (item.id === CUSTOM_TITLE_ID && owned && h.nameTitle) {
      const nb = el('button', { class: 'btn small', text: h.wallet.titleName() ? `✏ 글자 바꾸기 ${fmtCoins(priceOf(TITLE_NAME_FEE, prices))}` : '✏ 글자 짓기', style: 'margin-top:4px' });
      nb.dataset.titlename = '1';
      nb.onclick = () => { m.close(); h.nameTitle!(); };
      card.append(nb);
    }
    return card;
  };

  // 🎒 용품: 자동 낚시 · 자동 채집 · 미끼 (자동 아이템 하루 개수 제한은 2026-11-05 에 없앴다)
  const fishPane = (sub: string) => {
    const box = el('div', { class: 'shop-goods' });
    const bait = FISH_GOODS.find((i) => i.id === 'bait')!;
    // 자동 버프 한 줄: 남은 시간 + 10분·30분·1시간 구매 버튼. 켜져 있으면 이어 붙고, 남은 시간 포함 1시간을 넘기는 건 못 산다 (2026-11-09)
    const autoRow = (kind: 'fish' | 'bug', active: boolean, leftText: string, what: string, hint: string) => {
      const items = FISH_GOODS.filter((i) => autoKindOf(i.id) === kind);
      const first = items[0];
      const row = el('div', { class: 'shop-good' });
      const desc = `${first.desc.replace(/^[^ ]+ 동안 /, '')} ${active ? `지금 켜져 있음 · 남은 ${leftText}` : ''}`;
      row.append(el('div', { class: 'ic', text: first.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: `${what}${active ? ` · 남은 ${leftText}` : ''}` }), el('div', { class: 'ds', text: desc })]));
      const btns = el('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;justify-content:flex-end' });
      const room = h.wallet.autoRoom(kind);
      for (const it of items) {
        const price = priceOf(it, prices), ms = autoItemMs(it.id) || 0;
        const label = it.name.replace(/^자동 (낚시|채집) /, '');
        const b = el('button', { class: 'btn small' + (it === first ? ' primary' : ''), text: `${label} ${fmtCoins(price)}` });
        b.dataset.auto = it.id;
        if (h.wallet.balance < price) { b.disabled = true; b.title = '와가 모자랍니다'; }
        else if (ms > room + 1000) { b.disabled = true; b.title = '남은 시간을 더하면 1시간을 넘어요'; }
        b.onclick = async () => {
          b.disabled = true;
          if (!(await confirmModal(`${fmtCoins(price)}로 ${what} ${label}을(를) ${active ? '이어 붙일까요?' : '켤까요?'} ${hint}`))) { b.disabled = false; return; }
          const r = await h.wallet.buyAuto(it.id, price);
          if (r === 'ok') h.toast(`${first.icon} ${what} ${label} ${active ? '연장!' : '시작!'} ${hint}`);
          else if (r === 'full') h.toast('남은 시간을 더하면 1시간을 넘어 살 수 없어요.', true);
          else h.toast('와가 모자랍니다.', true);
          render();
        };
        btns.append(b);
      }
      // 1시간까지 채우기 (2026-12-28, 건의 반영): 켜져 있을 때만. 모자란 분만큼만 산다 (꺼져 있으면 1시간짜리와 같다)
      const min = autoFillMin(AUTO_MAX_MS - room);
      if (active) {
        const cost = autoFillCost(min, priceOf(first, prices));
        const b = el('button', { class: 'btn small auto-fill', text: filling === kind ? '채우는 중…' : min ? `1시간까지 채우기 ${fmtCoins(cost)}` : '1시간 꽉 참' });
        b.dataset.fill = kind;
        b.disabled = !min || filling !== '' || h.wallet.balance < cost;
        if (min && h.wallet.balance < cost) b.title = '와가 모자랍니다';
        b.onclick = async () => {
          b.disabled = true;
          if (!(await confirmModal(`${fmtCoins(cost)}로 ${what}${kind === 'fish' ? '를' : '을'} ${min}분 더해서 1시간까지 채울까요?`))) { b.disabled = false; return; }
          filling = kind; render();
          const r = await h.wallet.fillAuto(kind, min);
          filling = '';
          h.toast(r === 'ok' ? `${first.icon} ${what} ${min}분을 더해 1시간까지 채웠어요!` : r === 'coins' ? '와가 모자랍니다.' : r === 'full' ? '이미 1시간 가까이 차 있어요.'
            : r === 'lost' ? '응답을 받지 못했어요. 남은 시간이 늘었는지 확인한 뒤 다시 해 주세요.' : '채우지 못했습니다. 잠시 후 다시 시도하세요.', r !== 'ok');
          render();
        };
        btns.append(b);
      }
      row.append(btns);
      return row;
    };
    const aRow = autoRow('fish', h.wallet.autoReelActive(), h.wallet.autoReelLeftText(), '자동 낚시', '물가에 서 있으면 알아서 던지고 거둡니다.');
    const gRow = autoRow('bug', h.wallet.autoBugActive(), h.wallet.autoBugLeftText(), '자동 채집', '풀밭을 걸어 다니면 옆에 온 벌레를 알아서 잡습니다.');
    // 미끼. 소모품(미끼·빠따·어둠의 빠따·강화 주문서)도 사기 전에 한 번 묻는다 (2026-11-26, 저장소 주인 요청).
    // 펫 먹이만 묻지 않는다: 만렙까지 300개라 수십 번 연달아 누른다 (저장소 주인 결정)
    const bPrice = priceOf(bait, prices);
    const bRow = el('div', { class: 'shop-good' });
    bRow.append(el('div', { class: 'ic', text: bait.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: `${bait.name} · 보유 ${h.wallet.bait}개` }), el('div', { class: 'ds', text: bait.desc })]));
    const bBtns = el('div', { class: 'row', style: 'gap:6px' });
    for (const n of [5, 20, 50]) {
      const b = el('button', { class: 'btn small' + (n === 5 ? ' primary' : ''), text: `${n}개 ${fmtCoins(bPrice * n)}` });
      b.dataset.bait = String(n);
      if (h.wallet.balance < bPrice * n) b.disabled = true;
      // 999개 한도(지갑 규칙)를 넘는 구매는 보내지 않고 한도라고 알린다. 전에는 규칙이 거부한 것을 "코인이 모자랍니다"로 알렸다 (2026-11-23 제보)
      b.onclick = async () => {
        if (h.wallet.bait + n > 999) { h.toast(`미끼는 999개까지 가질 수 있어요. (지금 ${h.wallet.bait}개)`, true); return; }
        b.disabled = true;
        if (!(await confirmModal(`${bait.name} ${n}개를 ${fmtCoins(bPrice * n)}에 살까요?`))) { b.disabled = false; return; }
        if (await h.wallet.buyBait(bPrice, n)) h.toast(`🐛 미끼 ${n}개 구매`);
        else h.toast(h.wallet.balance < bPrice * n ? '와가 모자랍니다.' : '구매하지 못했습니다. 잠시 뒤에 다시 해 보세요.', true);
        render();
      };
      bBtns.append(b);
    }
    bRow.append(bBtns);
    const use = el('label', { class: 'shop-toggle' });
    const cb = el('input', { type: 'checkbox' }); cb.checked = h.wallet.baitOn;
    cb.onchange = () => { void h.wallet.setBaitUse(cb.checked); };
    use.append(cb, ' 미끼가 있으면 던질 때 자동으로 쓰기');
    // 빠따 (2026-11-11): 밀치기·말랑이·끌기가 방어에 막힐 때 하나씩 써서 깬다. 묶음 구매 + 자동 사용 켜고 끄기
    const tPrice = priceOf(BAT, prices);
    const tRow = el('div', { class: 'shop-good' });
    tRow.append(el('div', { class: 'ic', text: BAT.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: `${BAT.name} · 보유 ${h.wallet.bats}개` }), el('div', { class: 'ds', text: BAT.desc })]));
    const tBtns = el('div', { class: 'row', style: 'gap:6px' });
    for (const n of [1, 5, 10]) {
      const b = el('button', { class: 'btn small' + (n === 1 ? ' primary' : ''), text: `${n}개 ${fmtCoins(tPrice * n)}` });
      b.dataset.bat = String(n);
      if (h.wallet.balance < tPrice * n) { b.disabled = true; b.title = '와가 모자랍니다'; }
      else if (h.wallet.bats + n > 999) { b.disabled = true; b.title = '999개까지 가질 수 있습니다'; }
      b.onclick = async () => { b.disabled = true; if (!(await confirmModal(`${BAT.name} ${n}개를 ${fmtCoins(tPrice * n)}에 살까요?`))) { b.disabled = false; return; } if (await h.wallet.buyBats(tPrice, n)) h.toast(`${BAT.icon} 빠따 ${n}개 구매`); else h.toast('와가 모자랍니다.', true); render(`[data-bat="${n}"]`); };
      tBtns.append(b);
    }
    tRow.append(tBtns);
    const tUse = el('label', { class: 'shop-toggle' });
    const tCb = el('input', { type: 'checkbox' }); tCb.checked = h.wallet.batOn;
    tCb.onchange = () => { void h.wallet.setBatUse(tCb.checked); };
    tUse.append(tCb, ' 빠따가 있으면 상대 방어에 막힐 때 자동으로 쓰기');
    // 어둠의 빠따 (2026-11-17): 빠따와 같지만 누가 쳤는지 남지 않는다. 묶음 구매 + 보통 빠따보다 먼저 쓰기 켜고 끄기
    const dPrice = priceOf(DARK_BAT, prices);
    const dRow = el('div', { class: 'shop-good' });
    dRow.append(el('div', { class: 'ic', text: DARK_BAT.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: `${DARK_BAT.name} · 보유 ${h.wallet.darks}개` }), el('div', { class: 'ds', text: DARK_BAT.desc })]));
    const dBtns = el('div', { class: 'row', style: 'gap:6px' });
    for (const n of [1, 5, 10]) {
      const b = el('button', { class: 'btn small' + (n === 1 ? ' primary' : ''), text: `${n}개 ${fmtCoins(dPrice * n)}` });
      b.dataset.dark = String(n);
      if (h.wallet.balance < dPrice * n) { b.disabled = true; b.title = '와가 모자랍니다'; }
      else if (h.wallet.darks + n > 999) { b.disabled = true; b.title = '999개까지 가질 수 있습니다'; }
      b.onclick = async () => { b.disabled = true; if (!(await confirmModal(`${DARK_BAT.name} ${n}개를 ${fmtCoins(dPrice * n)}에 살까요?`))) { b.disabled = false; return; } if (await h.wallet.buyDarks(dPrice, n)) h.toast(`${DARK_BAT.icon} 어둠의 빠따 ${n}개 구매`); else h.toast('와가 모자랍니다.', true); render(`[data-dark="${n}"]`); };
      dBtns.append(b);
    }
    dRow.append(dBtns);
    const dUse = el('label', { class: 'shop-toggle' });
    const dCb = el('input', { type: 'checkbox' }); dCb.checked = h.wallet.darkOn;
    dCb.onchange = () => { h.wallet.setDarkUse(dCb.checked); };
    dUse.append(dCb, ' 어둠의 빠따가 있으면 보통 빠따보다 먼저 쓰기');
    // 교환권 (2026-11-17): 외모·닉네임 변경을 남에게 선물한다. 내가 살 수는 없다 (내 변경은 요금을 바로 낸다)
    const ticketRows = [AVATAR_TICKET, NICK_TICKET].map((it) => {
      const row = el('div', { class: 'shop-good' });
      row.append(el('div', { class: 'ic', text: it.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: `${it.name}${h.wallet.owns(it.id) ? ' · 한 장 있음' : ''}` }), el('div', { class: 'ds', text: it.desc })]), giftBtn(it, priceOf(it, prices)));
      return row;
    });
    if (sub === 'bat') box.append(tRow, tUse, dRow, dUse);
    else if (sub === 'ticket') box.append(...ticketRows);
    else box.append(aRow, gRow, bRow, use);
    return box;
  };

  // ⚔ 장비: 밀치기 업그레이드 2단 + 만 코인 장비 4종 (모두 영구). 갑옷은 입고 벗을 수 있다
  const gearPane = (sub: string) => {
    const mk = () => el('div', { class: 'shop-goods' });
    const fishBox = mk(), mineBox = mk(), fightBox = mk(); // 하위 탭: 낚시·채집 · 금광 · 밀치기·고급 장비
    const gearRow = (it: ShopItem, afterBuy: string, needs?: string, note = '') => { // note: 설명 아래에 한 줄 더 (강화하다 부서진 횟수)
      const price = priceOf(it, prices);
      const owned = h.wallet.owns(it.id);
      const armor = TOGGLE_KEY[it.id];
      const gloves = armor === SKI_GLOVES_EQ; // 스키 장갑: 입고 벗는 장비지만 사도 저절로 끼지 않는다 (직접 끼기)
      const on = armor ? h.wallet.armorOn(armor) : false;
      const [onWord, offWord, onBtn, offBtn] = gloves ? ['끼는 중', '뺌', '빼기', '끼기'] : ['입는 중', '벗음', '벗기', '입기'];
      const state = !owned ? '' : armor ? (on ? ` · ${onWord}` : ` · ${offWord}`) : ' · 보유 중';
      const row = el('div', { class: 'shop-good' });
      row.append(el('div', { class: 'ic', text: it.icon }), el('div', { class: 'txt' }, [el('div', { class: 'nm', text: it.name + state }), el('div', { class: 'ds', text: it.desc }), ...(note ? [el('div', { class: 'ds', text: note })] : [])]));
      const b = el('button', { class: 'btn small' + (owned ? '' : ' primary'), text: owned ? (armor ? (on ? onBtn : offBtn) : '보유 중') : `구매 ${fmtCoins(price)}` });
      b.dataset.gear = it.id;
      if (owned ? !armor : (!!needs || h.wallet.balance < price)) b.disabled = true;
      if (needs && !owned) b.title = needs;
      b.onclick = async () => {
        b.disabled = true;
        try {
          if (owned && armor) await h.wallet.setArmor(armor, !on);
          else if (!owned) {
            if (!(await confirmModal(`${it.name}을(를) ${fmtCoins(price)}에 살까요? 영구 적용됩니다.`))) { b.disabled = false; return; }
            if (!(await h.wallet.buyCosmetic(it.id, price))) { h.toast('와가 모자랍니다.', true); b.disabled = false; return; }
            if (armor && !gloves) await h.wallet.setArmor(armor, true);
            h.toast(`${it.icon} ${it.name}! ${afterBuy}`);
          }
        } catch { h.toast('처리하지 못했습니다.', true); }
        render(`[data-gear="${it.id}"]`); // 다시 그려도 방금 누른 버튼에 포커스를 둔다
      };
      row.append(el('div', { class: 'row', style: 'gap:4px' }, [b, giftBtn(it, price)]));
      return row;
    };
    // 🦶 날라차기: 사지 않고 장착만 한다. 쓸 때마다 드는 값만 보이고 동작은 설명하지 않는다
    const kickRow = (k: NonNullable<ShopHost['kick']>) => {
      const on = k.on();
      const row = el('div', { class: 'shop-good' });
      row.append(el('div', { class: 'ic', text: KICK_GEAR.icon }), el('div', { class: 'txt' }, [
        el('div', { class: 'nm', text: KICK_GEAR.name + (on ? ' · 장착 중' : '') }),
        el('div', { class: 'ds', text: `${kickCostText(KICK_SPEND_POINTS)}${k.points ? ` · 가진 농사 포인트 ${k.points()}P` : ''}` }),
      ]));
      const b = el('button', { class: 'btn small' + (on ? '' : ' primary'), text: on ? '해제' : '장착' });
      b.dataset.gear = 'kick';
      b.onclick = () => { k.set(!on); render('[data-gear="kick"]'); };
      row.append(el('div', { class: 'row', style: 'gap:4px' }, [b]));
      return row;
    };
    // ⛏ 곡괭이 (코인 전용·확정 업그레이드, 최고 Lv.10): 단계마다 F 한 번에 치는 횟수(단계+1)와 곡괭이질 보너스(단계/2 개)가 는다. 금덩이·주문서·선물 없음
    const goldRange = (lv: number) => `${1 + pickBonus(lv)}~${3 + pickBonus(lv)}개`;
    const pickRow = () => {
      const lv = h.wallet.pickLevel, next = h.wallet.pickNextCost;
      const row = el('div', { class: 'shop-good enh' });
      const woodRange = (l: number) => `${1 + woodBonus(l)}~${2 + woodBonus(l)}개`; // 나무도 곡괭이 단계의 절반만큼 더 나온다 (2026-11-19)
      const now = `지금: F 한 번에 ${pickAttempts(lv)}번 연속 · 곡괭이질마다 금덩이 ${goldRange(lv)} · 도끼질마다 나무 ${woodRange(lv)}`;
      const after = next === null ? '최고 단계입니다.' : `다음 Lv.${lv + 1}: ${pickAttempts(lv + 1)}번 연속 · 금덩이 ${goldRange(lv + 1)} · 나무 ${woodRange(lv + 1)} (${fmtCoins(next)}, 100% 성공)`;
      row.append(el('div', { class: 'ic', text: '⛏' }), el('div', { class: 'txt' }, [
        el('div', { class: 'nm', text: `곡괭이 Lv.${lv}${next === null ? ' (최고)' : ` / ${PICK_MAX}`}` }),
        el('div', { class: 'ds', text: `${now}. ${after} 와만 들고 실패·하락 없이 한 단계씩 오릅니다(0→${PICK_MAX} 합계 ${fmtCoins(PICK_TOTAL_COST)}). 금광에서 F 한 번에 정해진 횟수만 치고 멈춥니다. 채광 중 업그레이드하면 남은 곡괭이질은 취소됩니다.` }),
      ]));
      const go = el('button', { class: 'btn small primary', text: next === null ? '최고 단계' : `업그레이드 ${fmtCoins(next)}` });
      go.dataset.pick = 'go';
      if (next === null) go.disabled = true;
      else if (h.wallet.balance < next) { go.disabled = true; go.title = '와가 모자랍니다'; }
      go.onclick = async () => {
        if (next === null) return;
        go.disabled = true;
        if (!(await confirmModal(`곡괭이를 Lv.${lv} → Lv.${lv + 1} 로 올릴까요? ${fmtCoins(next)}이 듭니다(와만, 100% 성공). 채광 중이면 남은 곡괭이질이 취소됩니다.`))) { go.disabled = false; return; }
        const r = await h.wallet.upgradePickaxe();
        if (r === 'ok') h.toast(`⛏ 곡괭이 Lv.${lv + 1}! F 한 번에 ${pickAttempts(lv + 1)}번, 금덩이 ${goldRange(lv + 1)}`);
        else h.toast(r === 'coins' ? '와가 모자랍니다.' : r === 'max' ? '이미 최고 단계입니다.' : '업그레이드하지 못했습니다. 잠시 후 다시 시도하세요.', true);
        render('[data-pick="go"]');
      };
      row.append(el('div', { class: 'row', style: 'gap:6px;justify-content:flex-end' }, [go]));
      return row;
    };
    mineBox.append(el('h4', { style: 'margin:0', text: '⛏ 곡괭이' }));
    mineBox.append(pickRow());
    // 💰 캔 것 팔기 (2026-12-14, v91, 저장소 주인 요청. 값·하루 한도는 shared/sell.ts): 금덩이·나무를 코인으로 바꾼다. 누르면 한 번 묻고 판다
    const sellRow = (kind: SellKind) => {
      const s = h.sell!, def = SELLS[kind], n0 = (v: number): string => v.toLocaleString('ko-KR');
      const have = s.have(kind), sold = s.sold(kind), room = s.room(kind), price = s.price(kind);
      const why = room > 0 ? '' : have <= 0 ? ` 지금은 팔 ${def.name}가 없어요 (${def.where}).` : ' 오늘 한도를 다 채웠어요.';
      const row = el('div', { class: 'shop-good enh' });
      row.append(el('div', { class: 'ic', text: def.icon }), el('div', { class: 'txt' }, [
        el('div', { class: 'nm', text: `${def.name} 팔기 · 1개에 +${n0(price)}와` }),
        el('div', { class: 'ds', text: `가진 ${def.name} ${n0(have)}개 · 오늘 판 수 ${n0(sold)} / ${n0(def.cap)}개 (하루 한도는 한국 시각 밤 12시에 다시 찹니다).${why}` }),
      ]));
      const btns = sellChoices(room).map((n) => {
        const all = n === room;
        // 가진 것이 오늘 남은 한도보다 많으면 "전부"가 아니다 (에뮬레이터 화면에서 봄: 금덩이 4,200개인데 "전부 3,000개"라고 떴다)
        const b = el('button', { class: 'btn small' + (all ? ' primary' : ''), text: !all ? `${n0(n)}개` : room < have ? `한도까지 ${n0(n)}개` : `전부 ${n0(n)}개` });
        b.dataset.sell = `${kind}-${all ? 'all' : n}`;
        b.onclick = async () => {
          b.disabled = true;
          if (!(await confirmModal(`${def.name} ${n0(n)}개를 팔까요? ${sellGainText(kind, n, n * price)} (1개에 ${n0(price)}와)`, '팔기'))) { b.disabled = false; return; }
          const { r, coins } = await s.sell(kind, n);
          if (r === 'ok') h.toast(`${def.icon} ${def.name} ${n0(n)}개를 팔았어요. ${sellGainText(kind, n, coins)}`);
          else h.toast(r === 'none' ? `${def.name}가 모자랍니다.` : r === 'cap' ? '오늘 팔 수 있는 한도를 넘습니다.' : r === 'busy' ? '앞의 판매를 처리하는 중입니다.' : '팔지 못했습니다. 잠시 후 다시 시도하세요.', true);
          render(`[data-sell^="${kind}-"]`);
        };
        return b;
      });
      if (!btns.length) { const b = el('button', { class: 'btn small', text: have <= 0 ? '없음' : '한도 끝' }); b.disabled = true; b.dataset.sell = `${kind}-none`; btns.push(b); }
      row.append(el('div', { class: 'row', style: 'gap:6px;justify-content:flex-end;flex-wrap:wrap' }, btns));
      return row;
    };
    if (h.sell) {
      mineBox.append(el('h4', { style: 'margin:10px 0 0', text: '💰 캔 것 팔기' }));
      for (const kind of SELL_KINDS) mineBox.append(sellRow(kind));
    }
    fishBox.append(gearRow(ROD_GOODS[0], '희귀 이상이 더 잘 뭅니다.'));
    fishBox.append(gearRow(ROD_GOODS[1], '최고의 낚싯대! 희귀 이상 2.5배.', !h.wallet.owns('rod1') ? '좋은 낚싯대를 먼저 사야 합니다' : undefined, h.wallet.breakNote('rod2')));
    // 낚싯대 강화 (2026-11-10): 명품 낚싯대가 있을 때만. 주문서 구매 + 강화 버튼
    if (h.wallet.owns('rod2')) {
      const stars = h.wallet.stars, scrolls = h.wallet.scrolls, sp = priceOf(SCROLL, prices);
      const row = el('div', { class: 'shop-good enh' });
      const chance = stars >= ROD_MAX_STARS ? 0 : enhanceChance(stars);
      const f = starFactor(stars);
      const effect = `희귀 ×${f.toFixed(2)} · 영웅 ×${(f * f).toFixed(2)} · 전설 ×${(f * f * f).toFixed(2)}`;
      row.append(el('div', { class: 'ic', text: '📜' }), el('div', { class: 'txt' }, [
        el('div', { class: 'nm', text: `명품 낚싯대 ★${stars}${stars >= ROD_MAX_STARS ? ' (최고)' : ''} · 주문서 ${scrolls}장` }),
        el('div', { class: 'ds', text: `${stars >= ROD_MAX_STARS ? '더 강화할 수 없습니다.' : `다음 강화 성공 ${Math.round(chance * 100)}%, 실패하면 명품 낚싯대가 부서져 좋은 낚싯대로 돌아갑니다(성 0).`} 지금 효과: ${effect}` }),
      ]));
      const btns = el('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;justify-content:flex-end' });
      for (const n of [1, 10]) {
        const b = el('button', { class: 'btn small', text: `주문서 ${n}장 ${fmtCoins(sp * n)}` });
        if (h.wallet.balance < sp * n) { b.disabled = true; b.title = '와가 모자랍니다'; }
        b.onclick = async () => { if (h.wallet.scrolls + n > 999) { h.toast(`강화 주문서는 999장까지 가질 수 있어요. (지금 ${h.wallet.scrolls}장)`, true); return; } b.disabled = true; if (!(await confirmModal(`${SCROLL.name} ${n}장을 ${fmtCoins(sp * n)}에 살까요?`))) { b.disabled = false; return; } if (await h.wallet.buyScrolls(sp, n)) h.toast(`📜 강화 주문서 ${n}장 구매`); else h.toast(h.wallet.balance < sp * n ? '와가 모자랍니다.' : '구매하지 못했습니다. 잠시 뒤에 다시 해 보세요.', true); render(); };
        btns.append(b);
      }
      const go = el('button', { class: 'btn small primary', text: stars >= ROD_MAX_STARS ? '최고 강화' : `강화 (${Math.round(chance * 100)}%)` });
      if (scrolls <= 0 || stars >= ROD_MAX_STARS) { go.disabled = true; go.title = scrolls <= 0 ? '주문서가 없습니다' : ''; }
      go.onclick = async () => {
        go.disabled = true;
        if (chance < 1 && !(await confirmModal(`★${stars} → ★${stars + 1} 강화에 도전할까요? 성공 ${Math.round(chance * 100)}%. 실패하면 명품 낚싯대(15,000)가 부서져 좋은 낚싯대로 돌아가고 성은 0 이 됩니다.`))) { go.disabled = false; return; }
        const r = await h.wallet.enhanceRod();
        if (r === 'ok') h.toast(`✨ 강화 성공! 명품 낚싯대 ★${stars + 1}`);
        else if (r === 'broke') h.toast(`💥 강화 실패… 명품 낚싯대가 부서졌다. 좋은 낚싯대로 돌아갑니다. (★${stars} 소멸)`, true);
        else h.toast('강화하지 못했습니다. (주문서 없음)', true);
        render();
      };
      btns.append(go);
      row.append(btns);
      fishBox.append(row);
    }
    // 킹 낚싯대 (2026-11-11): 명품 30성이 있어야 금덩이 + 코인으로 만든다. 만든 뒤에는 주문서 1장 + 금덩이 1개로 강화하고, 실패하면 부서져 다시 만들어야 한다. 선물 버튼은 없다
    if (h.wallet.owns('rod2')) {
      const king = ROD_GOODS[2], kp = priceOf(king, prices);
      const gold = h.wallet.gold, scrolls = h.wallet.scrolls, sp = priceOf(SCROLL, prices);
      const row = el('div', { class: 'shop-good enh' });
      const btns = el('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;justify-content:flex-end' });
      if (!h.wallet.owns(KING_ROD_ID)) {
        const rs = h.wallet.stars;
        const missing = rs < KING_NEED_STARS ? `명품 낚싯대 ★${KING_NEED_STARS} 이 필요합니다 (지금 ★${rs})` : gold < KING_CRAFT_GOLD ? `금덩이가 모자랍니다 (${gold}/${KING_CRAFT_GOLD}). 포탈로 금광에 가서 캐세요` : h.wallet.balance < kp ? '와가 모자랍니다' : '';
        row.append(el('div', { class: 'ic', text: king.icon }), el('div', { class: 'txt' }, [
          el('div', { class: 'nm', text: `${king.name} · ${fmtGold(gold)}` }),
          el('div', { class: 'ds', text: `${king.desc} 제작: 명품 ★${KING_NEED_STARS}${rs >= KING_NEED_STARS ? ' ✅' : ` (지금 ★${rs})`} · 금덩이 ${KING_CRAFT_GOLD}개${gold >= KING_CRAFT_GOLD ? ' ✅' : ` (보유 ${gold})`} · ${fmtCoins(kp)}. 명품 낚싯대와 30성은 그대로 남는다.` }),
          el('div', { class: 'ds', text: h.wallet.breakNote(KING_ROD_ID) }),
        ]));
        const make = el('button', { class: 'btn small primary', text: `제작 ${fmtCoins(kp)} + 🟡${KING_CRAFT_GOLD}` });
        if (missing) { make.disabled = true; make.title = missing; }
        make.onclick = async () => {
          make.disabled = true;
          if (!(await confirmModal(`${king.name}를 만들까요? ${fmtCoins(kp)}과 금덩이 ${KING_CRAFT_GOLD}개가 듭니다. 강화에 실패해 부서지면 다시 만들어야 합니다.`))) { make.disabled = false; return; }
          const r = await h.wallet.craftKing(kp);
          if (r === 'ok') h.toast(`👑 ${king.name} 완성! 이제 가끔 킹 사이즈가 낚입니다.`);
          else h.toast(r === 'need' ? `명품 낚싯대 ★${KING_NEED_STARS} 이 필요합니다.` : r === 'gold' ? '금덩이가 모자랍니다.' : r === 'coins' ? '와가 모자랍니다.' : '만들지 못했습니다. 잠시 후 다시 시도하세요.', true);
          render();
        };
        btns.append(make);
      } else {
        const ks = h.wallet.kingStars;
        const chance = ks >= KING_MAX_STARS ? 0 : enhanceChance(ks);
        const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
        row.append(el('div', { class: 'ic', text: king.icon }), el('div', { class: 'txt' }, [
          el('div', { class: 'nm', text: `${king.name} ★${ks}${ks >= KING_MAX_STARS ? ' (최고)' : ''} · 주문서 ${scrolls}장 · ${fmtGold(gold)}` }),
          el('div', { class: 'ds', text: `${ks >= KING_MAX_STARS ? '더 강화할 수 없습니다.' : `강화 1회에 주문서 1장 + 금덩이 ${KING_ENHANCE_GOLD}개. 다음 강화 성공 ${Math.round(chance * 100)}%, 실패하면 ${king.name}가 부서져 명품 ★${KING_NEED_STARS} 으로 돌아갑니다(다시 제작).`} 지금 킹 사이즈 확률 ${pct(kingChance(ks, h.wallet.awaken))}${ks < KING_MAX_STARS ? ` → 다음 ${pct(kingChance(ks + 1, h.wallet.awaken))}` : ''}. 낚시 확률은 명품 ★${KING_BASE_STARS} 과 같다(고정).` }),
          el('div', { class: 'ds', text: h.wallet.breakNote(KING_ROD_ID) }),
        ]));
        for (const n of [1, 10]) {
          const b = el('button', { class: 'btn small', text: `주문서 ${n}장 ${fmtCoins(sp * n)}` });
          if (h.wallet.balance < sp * n) { b.disabled = true; b.title = '와가 모자랍니다'; }
          b.onclick = async () => { if (h.wallet.scrolls + n > 999) { h.toast(`강화 주문서는 999장까지 가질 수 있어요. (지금 ${h.wallet.scrolls}장)`, true); return; } b.disabled = true; if (!(await confirmModal(`${SCROLL.name} ${n}장을 ${fmtCoins(sp * n)}에 살까요?`))) { b.disabled = false; return; } if (await h.wallet.buyScrolls(sp, n)) h.toast(`📜 강화 주문서 ${n}장 구매`); else h.toast(h.wallet.balance < sp * n ? '와가 모자랍니다.' : '구매하지 못했습니다. 잠시 뒤에 다시 해 보세요.', true); render(); };
          btns.append(b);
        }
        const go = el('button', { class: 'btn small primary', text: ks >= KING_MAX_STARS ? '최고 강화' : `강화 (${Math.round(chance * 100)}%)` });
        go.dataset.king = 'go';
        if (scrolls <= 0 || gold < KING_ENHANCE_GOLD || ks >= KING_MAX_STARS) { go.disabled = true; go.title = scrolls <= 0 ? '주문서가 없습니다' : gold < KING_ENHANCE_GOLD ? '금덩이가 없습니다' : ''; }
        go.onclick = async () => {
          go.disabled = true;
          if (chance < 1 && !(await confirmModal(`★${ks} → ★${ks + 1} 강화에 도전할까요? 성공 ${Math.round(chance * 100)}%. 실패하면 ${king.name}가 부서져 명품 ★${KING_NEED_STARS} 으로 돌아가고, 다시 만들려면 ${fmtCoins(kp)}과 금덩이 ${KING_CRAFT_GOLD}개가 듭니다.`))) { go.disabled = false; return; }
          const r = await h.wallet.enhanceKing();
          if (r === 'ok') h.toast(`✨ 강화 성공! ${king.name} ★${ks + 1}`);
          else if (r === 'broke') h.toast(`💥 강화 실패… ${king.name}가 부서졌다. 명품 ★${KING_NEED_STARS} 으로 돌아갑니다. (★${ks} 소멸)`, true);
          else h.toast('강화하지 못했습니다. (주문서나 금덩이가 없음)', true);
          render('[data-king="go"]');
        };
        btns.append(go);
      }
      row.append(btns);
      fishBox.append(row);
      // 🌠 킹 낚싯대 각성 (2026-12-14. shared/shop.ts 의 "킹 낚싯대 각성"): 킹 낚싯대가 있거나 각성한 적이 있으면 보인다
      const lv = h.wallet.awaken;
      if (h.wallet.owns(KING_ROD_ID) || lv > 0) {
        const ks = h.wallet.kingStars, nextIt = lv < AWAKEN_MAX ? itemById(awakenItem(lv + 1)) : undefined, ap = nextIt ? priceOf(nextIt, prices) : 0;
        const why = !nextIt ? '' : !h.wallet.owns(KING_ROD_ID) ? '킹 낚싯대를 다시 만들어야 합니다' : ks < KING_MAX_STARS ? `킹 낚싯대 ★${KING_MAX_STARS} 이 필요합니다 (지금 ★${ks})` : h.wallet.balance < ap ? '와가 모자랍니다' : scrolls <= 0 ? '주문서가 없습니다' : gold < KING_ENHANCE_GOLD ? '금덩이가 없습니다' : '';
        const arow = el('div', { class: 'shop-good enh' });
        arow.append(el('div', { class: 'ic', text: AWAKEN_ICON }), el('div', { class: 'txt' }, [
          el('div', { class: 'nm', text: `킹 낚싯대 각성 · ${lv > 0 ? `${lv}단계` : '아직 안 함'}${lv >= AWAKEN_MAX ? ' (최고)' : ''}` }),
          el('div', { class: 'ds', text: `${lv > 0 ? `지금 효과: ${awakenEffectText(lv)}. ` : ''}${nextIt ? `★${KING_MAX_STARS} 에서 각성하면 ★0 으로 돌아가고 ${lv + 1}단계가 됩니다 (${awakenEffectText(lv + 1)}). 드는 것: -${ap.toLocaleString('ko-KR')}와 · 주문서 -1장 · 금덩이 -${KING_ENHANCE_GOLD}개. 각성 단계는 낚싯대가 부서져도 남습니다.${why ? ` 지금은 할 수 없어요: ${why}.` : ''}` : '각성을 끝까지 했습니다.'}` }),
        ]));
        if (nextIt) {
          const ab = el('button', { class: 'btn small primary', text: `각성 ${fmtCoins(ap)}` });
          ab.dataset.king = 'awaken';
          if (why) { ab.disabled = true; ab.title = why; }
          ab.onclick = async () => {
            ab.disabled = true;
            if (!(await confirmModal(`킹 낚싯대를 각성할까요? ${lv + 1}단계가 되고 킹 낚싯대는 ★${KING_MAX_STARS} → ★0 으로 돌아갑니다. -${ap.toLocaleString('ko-KR')}와 · 주문서 -1장 · 금덩이 -${KING_ENHANCE_GOLD}개`, '각성'))) { ab.disabled = false; return; }
            const r = await h.wallet.awakenKing(ap);
            if (r === 'ok') h.toast(`${AWAKEN_ICON} 각성 ${lv + 1}단계! ${awakenEffectText(lv + 1)}. 킹 낚싯대는 ★0 으로 돌아갔습니다.`);
            else if (r === 'half') h.toast(`각성 단계는 올랐지만 킹 낚싯대를 ★0 으로 되돌리지 못했습니다. 다시 접속하거나 각성을 한 번 더 누르면 마저 처리됩니다.`, true);
            else if (r === 'resumed') h.toast('앞에서 끝내지 못한 각성을 마저 처리해서 킹 낚싯대가 ★0 으로 돌아갔습니다.');
            else h.toast(r === 'need' ? `킹 낚싯대 ★${KING_MAX_STARS} 이 필요합니다.` : r === 'coins' ? '와가 모자랍니다.' : r === 'scroll' ? '강화 주문서가 1장 필요합니다.' : r === 'gold' ? '금덩이가 모자랍니다.' : '각성하지 못했습니다. 잠시 후 다시 시도하세요.', true);
            render('[data-king="awaken"]');
          };
          const abox = el('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;justify-content:flex-end' });
          abox.append(ab);
          arow.append(abox);
        }
        fishBox.append(arow);
      }
    }
    // 🔮 수상한 낚싯대: 수상한 낚시터에서 낚으려면 있어야 하는 단일 영구 품목 (명품 8성급 고정, 강화 불가. 내 낚싯대가 더 좋으면 그 성능으로 낚는다)
    fishBox.append(gearRow(ICE_ROD, '이제 수상한 낚시터에서 낚을 수 있습니다.'));
    fishBox.append(gearRow(SKI_GLOVES, '끼기 버튼으로 직접 끼세요. 겨울의 수상한 낚시터 눈 위에서 F 로 눈을 뭉치고 다시 F 로 던집니다.'));
    fishBox.append(gearRow(NET_GOODS[0], '채집 실패가 절반으로 줄었습니다.'));
    fishBox.append(gearRow(NET_GOODS[1], '이제 휘두르면 무조건 잡습니다.', !h.wallet.owns('net1') ? '튼튼한 잠자리채를 먼저 사야 합니다' : undefined));
    fightBox.append(el('h4', { style: 'margin:0', text: '👊 밀치기' }));
    for (const it of PUSH_GOODS) fightBox.append(gearRow(it, '밀치기 쿨타임이 줄었습니다.', it.id === 'push2' && !h.wallet.owns('push1') ? '날쌘 손을 먼저 사야 합니다' : undefined));
    fightBox.append(el('h4', { style: 'margin:10px 0 0', text: '🏅 고급 장비' }));
    const after: Record<string, string> = { wave: '이제 밀치기(E)가 앞 4×4칸의 모두를 두 칸 밀어냅니다.', tossbag: '앞 4×4칸 모두에게 던집니다.', pusharmor: '바로 입었습니다. 밀치기가 안 먹힙니다.', tossarmor: '바로 입었습니다. 말랑이가 안 먹힙니다.', hook: '이제 끌기(R)로 앞 4×4칸 안의 한 명을 끌어옵니다.', mawaphone: 'Y 키(폰은 📺 버튼)로 어디서나 클럽 방송을 켜고 끕니다.' };
    for (const it of GEAR_GOODS) {
      fightBox.append(gearRow(it, after[it.id] || ''));
      if (it.id === 'wave' && h.kick) fightBox.append(kickRow(h.kick));
    }
    return sub === 'mine' ? mineBox : sub === 'fight' ? fightBox : fishBox;
  };

  // 다시 그릴 때 스크롤(격자·모달 본문)을 그대로 두고, focusSel 이 있으면 그 버튼에 포커스를 준다 (먹이 연타: 2026-11-10 전에는 살 때마다 맨 위로 튀었다)
  let lastTab: string | null = null; // 마지막으로 그린 탭/하위 탭
  const render = (focusSel?: string) => {
    const oldGrid = pane.querySelector<HTMLElement>('.shop-grid, .mega-list');
    const scrollers = [oldGrid, pane, body, m.root].filter((x): x is HTMLElement => !!x && x.scrollTop > 0).map((x) => [x === oldGrid ? 'grid' : x, x.scrollTop] as const);
    head.innerHTML = '';
    const seasonNote = xmasNow() ? XMAS_NOTE : newYearNow() ? NEWYEAR_NOTE : '';
    xnote.textContent = seasonNote; xnote.style.display = seasonNote ? '' : 'none';
    head.append(el('span', { text: `잔액 ${fmtCoins(h.wallet.balance)}${h.wallet.gold > 0 ? ` · ${fmtGold(h.wallet.gold)}` : ''}` }), el('span', { class: 'muted', text: `누적 ${fmtCoins(h.wallet.wallet.e || 0)} · 낚시·게임 점수 1점 = 1와` }));
    tabBtns.forEach((b, id) => b.classList.toggle('active', id === tab));
    if (tab === 'title' && !totalsAsked && h.catchTotals) {
      totalsAsked = true;
      void h.catchTotals().then((t) => { totals = t; if (tab === 'title') render(); }).catch(() => {});
    }
    const king = h.fishTitle?.king?.u ?? '';
    if (tab === 'title' && king && king !== kingFor && h.kingNick) {
      kingFor = king; kingNick = '';
      void h.kingNick().then((n) => { kingNick = n || '(알 수 없음)'; if (tab === 'title') render(); }).catch(() => {});
    }
    // 하위 탭 줄
    const subList = SHOP_SUBS[tab], sub = subNow();
    subs.innerHTML = ''; subs.style.display = subList ? '' : 'none';
    for (const s of subList || []) {
      const sb = el('button', { class: s.id === sub ? 'active' : '', text: s.label });
      sb.dataset.sub = `${tab}-${s.id}`; // 첫걸음 2단계가 가리킨다 (styles.css 의 data-first)
      sb.onclick = () => { subAt.set(tab, s.id); render(); };
      subs.append(sb);
    }
    pane.innerHTML = '';
    const note = subList?.find((s) => s.id === sub)?.note;
    if (note) pane.append(el('div', { class: 'muted', style: 'font-size:12px;margin:0 0 6px', text: note }));
    if (tab === 'fish') pane.append(fishPane(sub));
    else if (tab === 'gear') pane.append(gearPane(sub));
    else if (tab === 'bubble' && sub === 'mega') pane.append(megaPane());
    else if (tab === 'pet' && sub === 'look') {
      // 펫 꾸미기 (2026-11-20 건의): 모자·안경. 데리고 다니는 펫이 쓴다
      const grid = el('div', { class: 'shop-grid' });
      for (const it of onShelf(PET_HATS)) grid.append(cosmeticCard(it, 'pethat'));
      for (const it of onShelf(PET_GLASSES)) grid.append(cosmeticCard(it, 'petglass'));
      pane.append(grid);
    } else {
      const grid = el('div', { class: 'shop-grid' + (tab === 'pet' ? ' pets' : '') });
      // 모자 탭의 머리핀·날개·손에 드는 것 (2026-11-26): 칸이 달라서 모자와 같이, 서로도 같이 쓴다
      const list = tab === 'hat' ? (sub === 'pin' ? PINS : sub === 'wing' ? WINGS : sub === 'hand' ? HANDS : HATS) : tab === 'name' ? NAME_COLORS : tab === 'pet' ? PET_GOODS
        : tab === 'title' ? TITLES.filter((i) => titleSub(i.id) === sub) : tab === 'bubble' ? (sub === 'voice' ? VOICES : BUBBLES) : FX;
      const kind: CosmeticKind = tab === 'hat' || tab === 'bubble' ? (sub as CosmeticKind) : tab;
      for (const item of onShelf(list)) grid.append(item.id === KING_TITLE_ID ? kingCard(item) : item.id === FIRST_TITLE_ID ? giftCard(item) : cosmeticCard(item, kind));
      pane.append(grid);
    }
    const at = tab + '/' + sub; // 같은 탭·같은 하위 탭을 다시 그릴 때만 스크롤을 되살린다
    if (lastTab === at) for (const [k, top] of scrollers) { const t = k === 'grid' ? pane.querySelector<HTMLElement>('.shop-grid, .mega-list') : k; if (t) t.scrollTop = top; }
    if (lastTab !== at) showBuy(); // 첫걸음 2단계: 살 것이 아래쪽에 있으면 거기까지 내린다
    lastTab = at;
    if (focusSel) pane.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true });
  };
  // 지갑이 바뀌면(획득·구매) 다시 그린다. 집의 나무가 바뀌어도(캔 것 팔기 칸의 가진 수) 다시 그린다 (2026-12-21: 나무를 캐도 상점의 수가 그대로였다)
  offs.push(h.wallet.listen(() => render()));
  if (h.watch) offs.push(h.watch(() => render()));
  render();
}
