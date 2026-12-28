// 프로필 카드 창과 꾸미기 창 (2026-12-14, v90. 정의와 저장 방식은 shared/card.ts 머리말).
//  - openProfile: 캐릭터를 눌러 여는 프로필. 위에 무대(배경 위의 캐릭터·펫·이름표·칭호), 아래에 고른 뱃지와 정보.
//  - openCardEdit: 내 카드 꾸미기 (내 메뉴 → 내 프로필 → 꾸미기). 고른 것은 창을 닫을 때 한 번만 저장한다 (누를 때마다 접속 표시를 고쳐 보내지 않게).
// 무대는 한 번 그리고 만다 (움직이지 않는다). 배경은 게임의 바닥 그림(tiles.ts)이고 캐릭터·모자·펫·이름표는 게임이 그리는 함수 그대로다.
import { ref, get } from 'firebase/database';
import { db } from '../firebase/app';
import { el } from '../shared/util';
import { TILE } from '../shared/config';
import type { PlayerState } from '../shared/types';
import { modal, confirmModal, withCloseX } from './ui';
import { FRAME_W } from './sprites';
import { nameStyle, titleStyle, drawPet } from './cosmetics';
import { drawLabel } from './render';
import { drawPosed } from './cardpose';
import { groundTile } from './tiles';
import { G, G_SNOW } from './map';
import { ACHS, ACH_TOTAL, achOf } from '../shared/achieve';
import { CARD_BGS, CARD_FRAMES, CARD_POSES, CARD_BADGE_MAX, cardBg, cardFrame, cardPose, cardOf, decodeCard, cardAllowed, pickedBadges, topMark, badgeTier, bgUsable, frameUsable, poseUsable, BADGE_TIER_NAMES, type CardPick, type CardView } from '../shared/card';
import { itemById, priceOf, fmtCoins, rodTierOf, ROD_GOODS, awakenLevelOf, AWAKEN_ICON, petLevel, petGuard, petScale, cleanPetName, titleWords, CUSTOM_TITLE_ID } from '../shared/shop';
import { FISH_TITLE_ID } from '../shared/fishtitle';
import { homeTier } from '../shared/home';
import { mdText } from '../shared/birthday';
import { fishSummaryOf } from './fishui';
import type { World } from './world';

// 무대에 그릴 사람의 겉모습 (접속 표시의 칸 이름 그대로)
export type CardLook = Pick<PlayerState, 'n' | 'a' | 'h' | 'hp' | 'wg' | 'bl' | 'nc' | 'tt' | 'ttn' | 'tl' | 'pt' | 'pl' | 'ph' | 'pg'>;

const STAGE_H = 190;      // 프로필 창의 무대 높이
const EDIT_STAGE_H = 150; // 꾸미기 창의 미리보기 (폰에서 아래 목록이 더 보이게 낮다. 이름표·칭호는 그리지 않는다)

function bgTile(bg: string, c: number, r: number, rows: number): number {
  if (bg === 'flower') return ((c * 7 + r * 13) % 10) % 3 === 0 ? G.FLOWER : G.GRASS;
  if (bg === 'plaza') return G.PLAZA;
  if (bg === 'wood') return G.WOOD;
  if (bg === 'beach') return r < rows - 1 ? G.WATER : G.SAND; // 맨 아랫줄만 모래: 물가에 선 모습
  if (bg === 'snow') return G_SNOW;
  return G.GRASS; // 짙은 풀(GRASS2)을 섞으면 3배로 키운 무대에서 네모난 얼룩으로 보인다
}

// 무대 한 장: 바닥 그림 위에 선 캐릭터(모자·날개·머리핀·손에 든 것)와 펫, 머리 위의 칭호·이름표
export function drawStage(cv: HTMLCanvasElement, w: number, h: number, bg: string, pose: string, look: CardLook, labels = true): void {
  const S = Math.max(2, Math.min(3, Math.ceil(window.devicePixelRatio || 1)));
  cv.width = w * S; cv.height = h * S; cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.scale(S, S); ctx.imageSmoothingEnabled = false;
  const zoom = 3, T = TILE * zoom;
  const cols = Math.ceil(w / T) + 1, rows = Math.ceil(h / T) + 1, ox = -Math.round((cols * T - w) / 2), oy = h - rows * T;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) ctx.drawImage(groundTile(bgTile(bg, c, r, rows), (c * 3 + r * 5) % 4), ox + c * T, oy + r * T, T, T);

  const pet = look.pt || null;
  const cw = FRAME_W * zoom, feet = h - 16;
  const cx = Math.round(w / 2 - (pet ? 28 : 0));
  // 캐릭터: 포즈대로 그린다 (cardpose.ts. 쓴 것을 그리는 순서는 게임과 같다: 날개 → 모자 → 머리핀 → 손에 든 것)
  const wear = [look.wg, look.h, look.hp, look.bl].filter((id): id is string => !!id);
  const labelY = drawPosed(ctx, look.a, wear, pose || 'none', cx, feet, zoom);
  // 펫: 게임과 같은 그리기(모자·안경 포함)를 작은 판에 그린 뒤 키워 옮긴다. 크기는 레벨을 따른다
  if (pet) {
    const tmp = document.createElement('canvas'); tmp.width = 64; tmp.height = 64;
    const t = tmp.getContext('2d');
    if (t) {
      t.imageSmoothingEnabled = false; t.translate(16, 28);
      drawPet(t, pet, 0, 0, 32, 0, false, 0, -1e9, 0, petScale(look.pl || 0), false, { hat: look.ph, glass: look.pg });
      const pcx = Math.round(cx + cw / 2 + 10 * zoom);
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(pcx, feet - zoom, 6 * zoom, 2 * zoom, 0, 0, Math.PI * 2); ctx.fill();
      ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, 0, 0, 64, 64, pcx - 32 * zoom, feet - 57 * zoom, 64 * zoom, 64 * zoom);
    }
  }
  if (!labels) return;
  // 머리 위의 칭호·이름표 (게임 안에서 뜨는 모습 그대로). 높은 모자·풍선 위로 올리되 무대 밖으로 나가지 않게 가둔다
  const ts = titleStyle(look.tt ?? null, titleWords(look));
  const nb = Math.max(labelY - 6, ts ? 40 : 20);
  const ns = nameStyle(look.nc ?? null);
  drawLabel(ctx, look.n, cx, nb, ns ? ns.color : '#ffe9a8', ns ? ns.bg : 'rgba(0,0,0,0.55)', 13, ns?.border);
  if (ts) drawLabel(ctx, ts.text, cx, nb - 21, ts.color, ts.bg, 11, ts.border);
}

// 뱃지 하나 (표시 id: 'fish4'). small 이면 이름 없이 동그라미만
function badgeEl(mark: string, small = false): HTMLElement | null {
  const a = achOf(mark);
  if (!a) return null;
  const tier = badgeTier(a.step, a.def.steps.length);
  const stars = a.def.steps.length > 1 ? '★'.repeat(a.step + 1) : '';
  const box = el('div', { class: `pc-bdg t${tier}${small ? ' sm' : ''}`, title: `${a.def.name}${stars ? ` ${stars}` : ''} · ${a.def.goal(a.def.steps[a.step])} (${BADGE_TIER_NAMES[tier]})` }, [el('div', { class: 'ring', text: a.def.icon })]);
  if (!small) box.append(el('small', { text: a.def.name }), el('span', { class: 'st', text: stars }));
  return box;
}
function badgeRow(view: CardView, hint: string): HTMLElement {
  const row = el('div', { class: 'pc-badges' });
  const list = view.badges.map((m) => badgeEl(m)).filter((x): x is HTMLElement => !!x);
  if (list.length) row.append(...list); else row.append(el('div', { class: 'pc-none muted', text: hint }));
  row.append(el('div', { class: 'pc-achn' }, ['업적', el('b', {}, [String(view.n), el('i', { text: ` / ${ACH_TOTAL}` })])]));
  return row;
}
const frameClass = (box: HTMLElement, fr: string): void => {
  for (const f of CARD_FRAMES) box.classList.remove(`pc-fr-${f.id}`);
  box.classList.add('pcard', `pc-fr-${cardFrame(fr).id}`);
};
const stageWidth = (host: HTMLElement): number => Math.max(240, Math.min(404, Math.floor(host.clientWidth) || 334));

// 프로필 창. 남의 것은 접속 표시(rp.st)로, 내 것은 지금 내 착용으로 그린다
export async function openProfile(w: World, uid: string): Promise<void> {
  const mine = uid === w.uid;
  const st: Partial<PlayerState> | undefined = mine ? w.net.selfLook() : w.players.get(uid)?.st;
  const nick = w.nickOf(uid);
  // 낚싯대 종류는 보유 목록(누구나 읽을 수 있다), 성은 접속 표시의 rs, 집은 homes 의 단계
  const [fish, own, ht, bday] = await Promise.all([
    fishSummaryOf(uid),
    mine ? Promise.resolve((w.profile.own || {}) as Record<string, boolean>) : get(ref(db, `users/${uid}/own`)).then((s) => (s.val() || {}) as Record<string, boolean>).catch(() => ({} as Record<string, boolean>)),
    mine ? Promise.resolve(w.home.tier as unknown) : get(ref(db, `homes/${uid}/t`)).then((s) => s.val() as unknown).catch(() => null),
    w.bday.openDay(uid), // 공개한 사람만 (2026-12-28)
  ]);
  if (w.gone()) return;
  const view = mine ? cardOf(w.profile.card, w.profile.ach, own) : cardAllowed(decodeCard(st?.cd), own);
  const rows: [string, string][] = [];
  const tier = rodTierOf(own), rod = tier > 0 ? ROD_GOODS[tier - 1] : null, rs = typeof st?.rs === 'number' ? st.rs : 0;
  const aw = awakenLevelOf(own); // 킹 낚싯대 각성 (보관함의 kaw1~5: 누구나 읽는다)
  rows.push(['낚싯대', `${rod ? `${rod.icon} ${rod.name}${rs > 0 ? ` ★${rs}` : ''}` : '기본 낚싯대'}${aw > 0 ? ` · ${AWAKEN_ICON} 각성 ${aw}단계` : ''}${own.iceRod === true ? ' · 🔮 수상한 낚싯대' : ''}`]);
  const pet = st?.pt ? itemById(st.pt) : null, pn = cleanPetName(st?.pn);
  if (pet) rows.push(['펫', `${pet.icon} ${pet.name}${pn ? ` “${pn}”` : ''} Lv.${petLevel(st?.pl || 0)}${petGuard(st?.pl || 0) ? ' (방어)' : ''}`]);
  // 칭호는 무대의 머리 위에 보인다. 무대를 못 그리는 경우(접속 표시가 없음)에만 글자로 적는다
  const title = st?.tt ? itemById(st.tt) : null, titleName = !title ? '' : title.id === CUSTOM_TITLE_ID || title.id === FISH_TITLE_ID ? titleWords(st) || '' : title.name;
  const home = homeTier(ht);
  if (home) rows.push(['집', `${home.icon} ${home.name}`]);
  if (st?.pa || st?.ta) rows.push(['갑옷', [st?.pa ? '🛡 철벽' : '', st?.ta ? '🧥 푹신' : ''].filter(Boolean).join(' · ')]);
  rows.push(['낚시', fish.fish]);
  if (fish.bug) rows.push(['곤충', fish.bug]);
  if (bday) rows.push(['생일', `🎂 ${mdText(bday)}`]);

  const body = el('div', { class: 'pc' });
  const stage = document.createElement('canvas'); stage.className = 'pc-stage';
  if (st?.a) body.append(stage); else { body.append(el('p', {}, [el('b', { text: nick })])); if (title && titleName) rows.unshift(['칭호', `${title.icon} ${titleName}`]); }
  body.append(badgeRow(view, mine ? '꾸미기에서 대표 뱃지를 골라 보세요' : '대표 뱃지 없음'));
  const dl = el('dl', { class: 'pc-info' });
  for (const [k, v] of rows) dl.append(el('dt', { text: k }), el('dd', { text: v }));
  body.append(dl);
  const m = modal('프로필', body, [...(mine ? [{ label: '🎨 꾸미기', onClick: () => openCardEdit(w) }] : []), { label: '닫기', onClick: () => {} }]);
  withCloseX(m);
  frameClass(m.root, view.fr);
  if (st?.a) drawStage(stage, stageWidth(body), STAGE_H, view.bg, view.ps, { ...st, n: nick, a: st.a }, true);
}

// 내 카드 꾸미기. 배경·테두리·표정·대표 뱃지를 고른다. 상점 품목인 배경·테두리는 여기서 산다 (사기 전에 한 번 묻는다)
export function openCardEdit(w: World): void {
  const saved0: CardPick = w.profile.card || {};
  const own0 = (w.profile.own || {}) as Record<string, boolean>;
  const draft = { bg: cardBg(saved0.bg).id, fr: cardFrame(saved0.fr).id, ps: poseUsable(cardPose(saved0.ps), own0) ? cardPose(saved0.ps).id : CARD_POSES[0].id, b: pickedBadges(saved0.b) };
  let peek: string | null = null; // 아직 안 산 포즈의 미리보기 (저장하지 않는다)
  const before = JSON.stringify(draft);
  const body = el('div', { class: 'pc pc-edit' });
  const stage = document.createElement('canvas'); stage.className = 'pc-stage';
  const list = el('div', { class: 'pc-opts' });
  body.append(stage, list);
  let box: HTMLElement | null = null;
  let buying = false;
  const own = (): Record<string, boolean> => (w.profile.own || {}) as Record<string, boolean>;
  const count = (): number => w.ach.count();
  const paint = (): void => {
    drawStage(stage, stageWidth(body), EDIT_STAGE_H, draft.bg, peek ?? draft.ps, w.net.selfLook(), false); // 낮은 무대라 이름표·칭호는 뺀다 (모자를 덮는다)
    if (box) frameClass(box, draft.fr);
  };
  const buy = async (itemId: string, then: () => void): Promise<void> => {
    const it = itemById(itemId);
    if (!it || buying) return;
    const price = priceOf(it, w.config.prices);
    if (w.wallet.balance < price) { w.toast(`와가 모자랍니다. ${it.name}은(는) ${fmtCoins(price)} 입니다.`, true); return; }
    buying = true;
    try {
      if (!(await confirmModal(`${it.name}을(를) ${fmtCoins(price)}에 살까요?`, '구매'))) return;
      if (w.gone()) return;
      if (!(await w.wallet.buyCosmetic(itemId, price))) { w.toast('구매하지 못했습니다. 잠시 후 다시 시도하세요.', true); return; }
      w.toast(`${it.icon} ${it.name} 구매! (-${fmtCoins(price)})`);
      then();
    } finally { buying = false; draw(); }
  };
  const chip = (label: string, on: boolean, sub: string, locked: boolean, onClick: () => void): HTMLElement => {
    const b = el('button', { class: `pc-chip${on ? ' on' : ''}${locked ? ' lock' : ''}`, type: 'button' }, [el('span', { text: label }), ...(sub ? [el('small', { text: sub })] : [])]);
    b.onclick = onClick;
    return b;
  };
  const section = (title: string, note: string, kids: HTMLElement[], cls = ''): HTMLElement => el('div', { class: 'pc-sec' }, [el('div', { class: 'pc-sec-t' }, [title, ...(note ? [el('small', { text: note })] : [])]), el('div', { class: `pc-chips ${cls}` }, kids)]);
  function draw(): void {
    const n = count(), o = own();
    const bgs = CARD_BGS.map((bg) => {
      const usable = bgUsable(bg, o), it = bg.item ? itemById(bg.item) : undefined;
      return chip(bg.name, draft.bg === bg.id, usable ? '' : it ? fmtCoins(priceOf(it, w.config.prices)) : '', !usable, () => {
        peek = null;
        if (usable) { draft.bg = bg.id; draw(); } else if (bg.item) void buy(bg.item, () => { draft.bg = bg.id; });
      });
    });
    const frs = CARD_FRAMES.map((fr) => {
      const usable = frameUsable(fr, o, n), it = fr.item ? itemById(fr.item) : undefined;
      const sub = usable ? '' : fr.ach ? `업적 ${fr.ach}개 (지금 ${n}개)` : it ? fmtCoins(priceOf(it, w.config.prices)) : '';
      return chip(fr.name, draft.fr === fr.id, sub, !usable, () => {
        peek = null;
        if (usable) { draft.fr = fr.id; draw(); }
        else if (fr.item) void buy(fr.item, () => { draft.fr = fr.id; });
        else w.toast(`업적을 ${fr.ach}개 달성하면 쓸 수 있어요. (지금 ${n}개)`, true);
      });
    });
    const poses = CARD_POSES.map((p) => {
      const usable = poseUsable(p, o), it = p.item ? itemById(p.item) : undefined;
      const b = chip(p.name, (peek ?? draft.ps) === p.id, usable ? '' : it ? fmtCoins(priceOf(it, w.config.prices)) : '', !usable, () => {
        if (usable) { peek = null; draft.ps = p.id; draw(); }
        else if (peek !== p.id) { peek = p.id; draw(); }                      // 첫 번째: 미리보기
        else if (p.item) void buy(p.item, () => { peek = null; draft.ps = p.id; }); // 두 번째: 구매
      });
      if (!usable && peek === p.id) b.title = '한 번 더 누르면 삽니다';
      return b;
    });
    // 대표 뱃지: 한 단계라도 달성한 업적만 나온다. 누르면 고르고 다시 누르면 뺀다
    const got = ACHS.map((def) => ({ def, mark: topMark(def.id, w.profile.ach) })).filter((x): x is { def: typeof ACHS[number]; mark: string } => !!x.mark);
    const badges = got.map(({ def, mark }) => {
      const b = el('button', { class: `pc-pick${draft.b.includes(def.id) ? ' on' : ''}`, type: 'button', title: def.name });
      const e = badgeEl(mark, true); if (e) b.append(e);
      b.append(el('small', { text: def.name }));
      b.onclick = () => {
        const i = draft.b.indexOf(def.id);
        if (i >= 0) draft.b.splice(i, 1);
        else if (draft.b.length >= CARD_BADGE_MAX) { w.toast(`대표 뱃지는 ${CARD_BADGE_MAX}개까지 고를 수 있어요. 먼저 하나를 빼 주세요.`, true); return; }
        else draft.b.push(def.id);
        draw();
      };
      return b;
    });
    const top = list.scrollTop;
    list.replaceChildren(
      section('배경', '', bgs),
      section('테두리', '', frs),
      section('포즈', '잠긴 포즈는 한 번 누르면 미리 보고, 한 번 더 누르면 삽니다', poses),
      section(`대표 뱃지 ${draft.b.length} / ${CARD_BADGE_MAX}`, got.length ? '달성한 업적 가운데 고릅니다' : '아직 달성한 업적이 없어요 (내 메뉴 → 업적 수첩)', badges, 'picks'),
    );
    list.scrollTop = top;
    paint();
  }
  const m = modal('🎨 프로필 꾸미기', body, [{ label: '완료', primary: true, onClick: () => {} }], false, () => {
    // 닫을 때 한 번만 저장한다 (바뀐 것이 있을 때만). 저장한 뒤에는 내 프로필을 다시 보여 준다
    const changed = JSON.stringify(draft) !== before;
    const done = (): void => { if (!w.gone()) void openProfile(w, w.uid); };
    if (!changed) { done(); return; }
    void w.saveCard({ bg: draft.bg, fr: draft.fr, ps: draft.ps, b: draft.b.join(',') }).then((ok) => { if (!ok) w.toast('프로필 카드를 저장하지 못했습니다.', true); done(); });
  });
  withCloseX(m);
  box = m.root;
  draw();
}
