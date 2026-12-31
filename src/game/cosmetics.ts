// 꾸미기 그리기: 모자 픽셀 아트, 이름표 색, 이동 이펙트 파티클. render.ts 와 상점 미리보기가 같이 쓴다
import { FRAME_W, FRAME_H } from './sprites';
import type { Dir } from '../shared/types';
import { NAME_COLORS, TITLES, TITLE_NEEDS, CUSTOM_TITLE_ID } from '../shared/shop';
import { FISH_TITLE_ID, KING_TITLE_ID } from '../shared/fishtitle';
import { petMotion, digDepth, diceFace, diceRoll, type DiceRoll, type PetAct, type Crumb } from '../shared/pettrait';
import { petBehind, petFront, owlEyes, drawMound, drawCrumbs, bambooChew, wingsUp, snowMarks, pigCoin, diceRows, diceTip, WING_KEY, HEDGEHOG_BALL, BONE_FALL, type PetBox } from './petart';

// ---- 모자 ----
// 16px 너비 픽셀 아트. 문자는 팔레트 키, '.' 은 투명. 맨 아랫줄이 머리 꼭대기(첫 불투명 줄)보다 overlap 만큼 아래에 온다
// back: 뒤를 볼 때의 그림 (줄 수·너비는 rows 와 같다. 없으면 rows 를 그대로).
// at: 머리 꼭대기 대신 프레임 안의 이 줄에 그림의 첫 줄을 맞춘다 (손에 쥔 것: 캐릭터의 키와 상관없이 손 높이에. 이때 overlap 은 줄 수보다 크게 적어 머리 위로 솟지 않는 것으로 친다).
// flip: 옆을 볼 때 몸 앞에 그린다 (side 만큼 몸 쪽으로 당기고, 왼쪽을 볼 때는 좌우를 뒤집는다. 안 그러면 등 뒤에 든 것처럼 보인다)
interface HatArt { rows: string[]; pal: Record<string, string>; overlap: number; back?: string[]; sideRows?: string[]; at?: number; flip?: boolean; side?: number; behind?: boolean }
const mechWingHalf = [
  'kkk............',
  'kwwkkk.........',
  'kswwwhk........',
  'ksssswhk.......',
  'kssssswhk......',
  'khssssswhk.....',
  'kkhssssswhk....',
  '.kkhssssswhk...',
  '..kkhssssswhk..',
  '...kkccssssshk.',
  '....kkdccsssshh',
  '....kkdddccsssh',
  '...kkksdddsssss',
  '...khsssddddhhh',
  '....khsssddddhh',
  '.....khssssdddh',
  '......khsssshdh',
  '.......kcccshkk',
  '........khssskk',
  '.........khsshk',
  '..........kkshk',
  '............khk',
  '.............kk',
];
const mechWingSide = [
  '...............',
  '...............',
  '...............',
  'kkkk...........',
  'kswkk..........',
  'kkswkkk........',
  '.kswwkkk.......',
  '.ksswwkkkk.....',
  '.kksswwskkk....',
  '.kkksswwskkk...',
  '..kkksswwskkk..',
  '...kkksswwskkk.',
  '....kkkssswskkk...',
  '.....kkkssssskkk..',
  '..kkkkkkkssssskkkk',
  '...kkhhkccsssssskk',
  '....kkhhhhcccssskk',
  '.....kkhhhhhsskkkk',
  '......kkhhhhhhkkkk',
  '.......kkhhhhhhkkk',
  '........kkkhhhhhk.',
  '..........kkhhhhk.',
  '............kkkkk.',
].map((row) => row.padEnd(44, '.'));
const HAT_ART: Record<string, HatArt> = {
  straw: { overlap: 3, pal: { y: '#e9cb62', d: '#b8963a', r: '#c0392b' }, rows: [
    '......yyyy......',
    '....yyyyyyyy....',
    '....rrrrrrrr....',
    '.yyyyyyyyyyyyyy.',
    'yddddddddddddddy',
  ] },
  cap: { overlap: 3, pal: { b: '#2f6fd6', k: '#1d4a94', w: '#e8f0ff' }, rows: [
    '......bbbb......',
    '....bbbbbbbb....',
    '...bbbbwbbbbb...',
    '...bbbbbbbbbb...',
    '..kkkkkkkkkkkk..',
  ] },
  beanie: { overlap: 4, pal: { w: '#f3f3f3', r: '#d6453c', d: '#a1312b' }, rows: [
    '.......ww.......',
    '......wwww......',
    '......rrrr......',
    '.....rrrrrr.....',
    '....rrrrrrrr....',
    '...rrrrrrrrrr...',
    '...dddddddddd...',
  ] },
  party: { overlap: 3, pal: { p: '#4ea8de', y: '#ffe066', k: '#ff6b9d' }, rows: [
    '.......k........',
    '.......pp.......',
    '......pyp.......',
    '......pppp......',
    '.....pyppp......',
    '.....ppppyp.....',
    '....pppypppp....',
    '....pppppppp....',
  ] },
  ribbon: { overlap: 4, pal: { p: '#ff7eb3', d: '#d64f8a', k: '#ffd1e6' }, rows: [
    '..pp........pp..',
    '.pppp..dd..pppp.',
    '.ppppppkkpppppp.',
    '..ppppddddpppp..',
    '..pp...dd...pp..',
  ] },
  wizard: { overlap: 3, pal: { v: '#6a3fb5', d: '#4b2a85', y: '#ffe066' }, rows: [
    '........v.......',
    '.......vv.......',
    '.......vvv......',
    '......vvvv......',
    '......vyvvv.....',
    '.....vvvvvv.....',
    '.....vvvvvvv....',
    '....vvvvyvvv....',
    '....vvvvvvvvv...',
    '.vvvvvvvvvvvvvv.',
    'dddddddddddddddd',
  ] },
  catears: { overlap: 6, pal: { o: '#e8963c', p: '#ffb4c8', k: '#2b1b0e' }, rows: [
    '..o..........o..',
    '..oo........oo..',
    '..opo......opo..',
    '..oppo....oppo..',
    '..oppoo..ooppo..',
    '..ooooo..ooooo..',
  ] },
  crown: { overlap: 3, pal: { g: '#ffd84d', d: '#c9a227', r: '#e74c3c', b: '#3fa7ff' }, rows: [
    '..g.....g.....g.',
    '..gg...ggg...gg.',
    '..ggg.ggggg.ggg.',
    '..ggggggggggggg.',
    '..grgggbgggrggg.',
    '..ddddddddddddd.',
  ] },
};
// 비싼 모자 (2026-11-18)
Object.assign(HAT_ART, {
  tophat: { overlap: 3, pal: { k: '#23232b', h: '#3a3a48', r: '#c0392b' }, rows: [
    '....kkkkkkkk....',
    '....khkkkkkk....',
    '....khkkkkkk....',
    '....khkkkkkk....',
    '....khkkkkkk....',
    '....rrrrrrrr....',
    '.kkkkkkkkkkkkkk.',
  ] },
  halo: { overlap: 0, pal: { y: '#ffe680', w: '#fff8d0', d: '#d9a520' }, rows: [
    '....wyyyyyyw....',
    '...y........y...',
    '...dyyyyyyyyd...',
    '................',
    '................',
  ] },
  emperor: { overlap: 3, pal: { g: '#ffd84d', d: '#c9a227', r: '#b0222b', v: '#7a1620', b: '#3fa7ff', e: '#4fd67b', w: '#ffffff' }, rows: [
    '.......ww.......',
    '.......gg.......',
    '..g...gbbg...g..',
    '..gg.grrrrg.gg..',
    '..ggggrrrrgggg..',
    '..gegrrvvrrgeg..',
    '..ggggggggggggg.',
    '..gbgggwgggbggg.',
    '..ddddddddddddd.',
  ] },
} satisfies Record<string, HatArt>);
// 크리스마스 한정 (2026-11-21, 건의 반영. shop.ts XMAS_IDS)
Object.assign(HAT_ART, {
  santa: { overlap: 3, pal: { r: '#d6342c', d: '#a82420', w: '#ffffff', s: '#d9dfe8' }, rows: [
    '.........rr.....',
    '.......rrrrr....',
    '......rrrrrrd...',
    '.....rrrrrrrdww.',
    '....rrrrrrrrdww.',
    '...rrrrrrrrrd...',
    '..wwwwwwwwwwww..',
    '..wssssssssssw..',
  ] },
  rudolph: { overlap: 2, pal: { b: '#8a5a2b', l: '#b98a4c', r: '#d6342c', d: '#a82420' }, rows: [
    '.l...l....l...l.',
    '.b..lb....bl..b.',
    '.bb.b......b.bb.',
    '..bbb......bbb..',
    '...bb......bb...',
    '...bb......bb...',
    '..rrrrrrrrrrrr..',
    '..dd........dd..',
  ] },
} satisfies Record<string, HatArt>);
// 건의 반영 (2026-11-26): 프로펠러 모자 · 풍선 · 머리핀 넷 · 날개 둘. 그림은 전부 여기 있지만 착용 칸은 따로다 (shop.ts PINS · WINGS · HANDS: 모자와 같이 쓴다).
// 풍선(너비 24)과 날개(천사 36 · 악마 32: 프레임 양옆으로 6px · 4px 씩 나간다)는 머리 아래까지 내려온다: overlap 이 줄 수보다 클 수 있다 (hatAbove 는 0 아래로 내려가지 않는다).
// 날개는 몸의 윤곽 바깥에만 그려서 등 뒤에 있는 것처럼 보인다. 천사 날개는 저장소 주인이 후보 셋(둥근 깃털 · 위로 펼친 날개 · 아래로 접은 날개)에서 접은 날개를 골랐다
Object.assign(HAT_ART, {
  propeller: { overlap: 3, pal: { b: '#3d8ef0', k: '#1d4a94', y: '#ffd43b', r: '#e0433a', g: '#35b563', d: '#1f7a40' }, rows: [
    '..bbbbb..bbbbb..',
    '..kbbbb..bbbbk..',
    '.......yy.......',
    '.......kk.......',
    '.....yyrrbb.....',
    '....yyyrrbbb....',
    '...yyyyrrbbbb...',
    '...yyyyrrbbbb...',
    '..gggggggggggg..',
    '..dddddddddddd..',
  ] },
  balloon: { overlap: 20, pal: { r: '#ff5b6e', w: '#ffd6dc', d: '#c93a52', s: '#f4f4f4' }, rows: [
    '..................rrr...',
    '.................rrrrr..',
    '................rrrrrrr.',
    '...............rrwwrrrrr',
    '...............rwwrrrrrr',
    '...............rwrrrrrrd',
    '...............rrrrrrrrd',
    '................rrrrrrd.',
    '.................rrrrd..',
    '..................rdd...',
    '...................d....',
    '...................s....',
    '....................s...',
    '....................s...',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '.....................s..',
    '....................s...',
    '....................s...',
    '....................s...',
    '....................s...',
    '...................s....',
  ] },
  pinheart: { overlap: 8, pal: { p: '#ff6fa5', w: '#ffd6e6', d: '#d6457e' }, rows: [
    '..........pp.pp.',
    '.........pwppppp',
    '.........ppppppd',
    '..........ppppd.',
    '...........ppd..',
    '............d...',
  ] },
  pinstar: { overlap: 8, pal: { y: '#ffd84d', w: '#fff6c2', d: '#d9a520' }, rows: [
    '............y...',
    '............y...',
    '.........ywyyyyy',
    '..........yyyyd.',
    '...........yyd..',
    '..........yy.yd.',
    '..........y...d.',
  ] },
  pindrop: { overlap: 9, pal: { b: '#4fb3ff', w: '#dff3ff', d: '#2478c8' }, rows: [
    '............b...',
    '............b...',
    '...........bbb..',
    '...........bbb..',
    '..........bwbbb.',
    '..........bwbbd.',
    '..........bbbbd.',
    '...........bdd..',
  ] },
  pinbolt: { overlap: 8, pal: { y: '#ffe14d', d: '#f29b1d' }, rows: [
    '.............yy.',
    '............yy..',
    '...........yy...',
    '..........yyyyd.',
    '............yd..',
    '...........yd...',
    '..........yd....',
  ] },
  wingangel: { overlap: 25, pal: { o: '#7f93b5', w: '#ffffff', s: '#cfdcf0' }, rows: [
    '....oooo....................oooo....',
    '..oowwwwo..................owwwwoo..',
    '.owwwwwwwo................owwwwwwwo.',
    'owwwwwwwww................wwwwwwwwwo',
    'owwwwwwwww................wwwwwwwwwo',
    'owswwwwwww................wwwwwwwswo',
    'owswwswwwo................owwwswwswo',
    'owswwswwwo................owwwswwswo',
    'owswwswwo..................owwswwswo',
    '.oswwswwo..................owwswwso.',
    '.owswswwo..................owwswswo.',
    '..oswswo....................owswso..',
    '..owsowo....................owoswo..',
    '...oo.oo....................oo.oo...',
  ] },
  wingdevil: { overlap: 20, pal: { k: '#2a1038', p: '#8b2fc9' }, rows: [
    'k..............................k',
    'kk............................kk',
    'kpk..........................kpk',
    'kppk........................kppk',
    'kpppkk....................kkpppk',
    'kpppppkk................kkpppppk',
    'kpppppp..................ppppppk',
    'kpkppkp..................pkppkpk',
    'kk.kp.k..................k.pk.kk',
    'k...k......................k...k',
  ] },
  wingmech: {
    overlap: 24, flip: true, side: -1, behind: true,
    pal: { k: '#262626', w: '#c6d9df', s: '#8399ad', h: '#48586a', d: '#29313f', c: '#63f7e8' },
    rows: mechWingHalf.map((row) => row + '.'.repeat(14) + [...row].reverse().join('')),
    sideRows: mechWingSide,
  },
} satisfies Record<string, HatArt>);
// 크리스마스 한정 둘째 묶음 (2026-12-01, 저장소 주인이 시안에서 고름): 지팡이 사탕 (손에 드는 것. 풍선처럼 손 높이까지 내려온다. 머리 위로 솟지 않는다)
Object.assign(HAT_ART, {
  candycane: { overlap: 20, pal: { r: '#e3342b', w: '#ffffff' }, rows: [
    '...................wrr..',
    '..................wr..w.',
    '..................rw..r.',
    '..................wr....',
    '..................rw....',
    '..................wr....',
    '..................rw....',
    '..................wr....',
    '..................rw....',
    '..................wr....',
    '..................rw....',
    '..................wr....',
  ] },
  // 크리스마스 한정 셋째 묶음 (2026-12-01, 저장소 주인 요청): 모자 셋 · 손에 드는 것 둘
  // 모자 셋은 머리를 감싼다: 18칸 너비(사람 머리 16칸을 양옆 한 칸씩 넘긴다)에 overlap 7(머리카락 줄 전부, 눈 바로 위까지). back 은 뒤를 볼 때의 그림 (얼굴이 뒤통수에 보이지 않게)
  treehat: { overlap: 7, pal: { y: '#ffd84d', g: '#2f9e55', d: '#1c7a3e', c: '#e3342b', b: '#4fb3ff' }, rows: [
    '........yy........',
    '.......yyyy.......',
    '........gg........',
    '.......gggg.......',
    '......ggcggg......',
    '.....dddddddd.....',
    '......gggggg......',
    '.....ggggbggg.....',
    '....gygggggggg....',
    '...dddddddddddd...',
    '...gggggggggggg...',
    '..gggcgggggggygg..',
    '.gggggggbggggggcg.',
    'ggygggggggggcggggg',
    'gggggggggggggggggg',
    'dddddddddddddddddd',
  ] },
  snowmanhat: { overlap: 7, pal: { w: '#ffffff', s: '#cfd9e6', k: '#2b2b33', o: '#ff8a2a' }, rows: [
    '......wwwwww......',
    '....wwwwwwwwws....',
    '...wwwwwwwwwwws...',
    '..wwwwwwwwwwwwws..',
    '.wwwwkkwwwwkkwwws.',
    '.wwwwkkwwwwkkwwws.',
    '.wwwwwwwooowwwwws.',
    '.wwwkwwwwwwwwkwws.',
    '.wwwwkwkwwkwkwwws.',
    '.wwwwwwwwwwwwwwws.',
    '..ssssssssssssss..',
  ], back: [
    '......wwwwww......',
    '....wwwwwwwwws....',
    '...wwwwwwwwwwws...',
    '..wwwwwwwwwwwwws..',
    '.wwwwwwwwwwwwwwws.',
    '.wwwwwwwwwwwwwwws.',
    '.wwwwwwwwwwwwwwws.',
    '.wwwwwwwwwwwwwwws.',
    '.wwwwwwwwwwwwwwws.',
    '.wwwwwwwwwwwwwwws.',
    '..ssssssssssssss..',
  ] },
  snowsanta: { overlap: 7, pal: { w: '#ffffff', s: '#cfd9e6', k: '#2b2b33', o: '#ff8a2a', r: '#d6342c', g: '#2f9e55', b: '#7a4a22' }, rows: [
    '.........rr.......',
    '.......rrrrww.....',
    '......rrrrrrww....',
    '.....ssssssss.....',
    '.....wwwwwwww.....',
    '.....wkwwwwkw.....',
    '.....wwwoowww.....',
    '......wwwwww......',
    '....gggggggggg....',
    '.b..wwwwwwwggw..b.',
    '..bwwwwwkwwwggwb..',
    '..wwwwwwwwwwwwws..',
    '.wwwwwwwkwwwwwwws.',
    'wwwwwwwwwwwwwwwwws',
    'wwwwwwwwkwwwwwwwws',
    'wwwwwwwwwwwwwwwwws',
    '.ssssssssssssssss.',
  ], back: [
    '.........rr.......',
    '.......rrrrww.....',
    '......rrrrrrww....',
    '.....ssssssss.....',
    '.....wwwwwwww.....',
    '.....wwwwwwww.....',
    '.....wwwwwwww.....',
    '......wwwwww......',
    '....gggggggggg....',
    '.b..wggwwwwwww..b.',
    '..bwwggwwwwwwwwb..',
    '..wwwwwwwwwwwwws..',
    '.wwwwwwwwwwwwwwws.',
    'wwwwwwwwwwwwwwwwws',
    'wwwwwwwwwwwwwwwwws',
    'wwwwwwwwwwwwwwwwws',
    '.ssssssssssssssss.',
  ] },
  // 선물 상자·양말은 손을 가리는 자리에 든다 (풍선·지팡이 사탕처럼 손 위에 뜨지 않는다): at = 프레임 안의 줄 (사람 캐릭터의 손은 23번째 줄, 오른쪽 17~18번째 칸),
  // flip = 옆을 볼 때 몸 앞에 들고(side 만큼 몸 쪽으로) 왼쪽을 볼 때는 좌우를 뒤집는다
  giftbox: { overlap: 99, at: 17, flip: true, side: -3, pal: { r: '#e3342b', d: '#a82420', y: '#ffd84d' }, rows: [
    '.................yy.yy..',
    '..................yyy...',
    '................rrryrrr.',
    '................dddyddd.',
    '................rrryrrr.',
    '................yyyyyyy.',
    '................rrryrrr.',
    '................rrryrrr.',
    '................dddyddd.',
  ] },
  stocking: { overlap: 99, at: 22, flip: true, side: -3, pal: { r: '#e3342b', w: '#ffffff', g: '#35b563' }, rows: [
    '................wwwww...',
    '................wwwww...',
    '.................rrrr...',
    '.................rggr...',
    '.................rrrr...',
    '.................rrrr...',
    '.................rrrrrr.',
    '.................wrrrrrw',
    '..................rrrrww',
  ] },
} satisfies Record<string, HatArt>);
export const HAT_IDS = Object.keys(HAT_ART);

const hatCache = new Map<string, HTMLCanvasElement>();
function hatCanvas(id: string, dir: Dir): HTMLCanvasElement | null {
  const art = HAT_ART[id];
  if (!art) return null;
  const rows = dir === 3 && art.back ? art.back : (dir === 1 || dir === 2) && art.sideRows ? art.sideRows : art.rows;
  const key = rows === art.rows ? id : `${id}|${rows === art.back ? 'back' : 'side'}`;
  let cv = hatCache.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = Math.max(16, ...art.rows.map((r) => r.length)); cv.height = art.rows.length; // 보통 16. 풍선·날개는 24
    const c = cv.getContext('2d')!;
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) { const k = row[x]; if (k !== '.' && art.pal[k]) { c.fillStyle = art.pal[k]; c.fillRect(x, y, 1, 1); } }
    });
    hatCache.set(key, cv);
  }
  return cv;
}

// dx, dy = 스프라이트 프레임 좌상단(월드 px), top = 프레임 안 첫 불투명 줄. 옆을 볼 때는 1px 그쪽으로
export function drawHat(ctx: CanvasRenderingContext2D, id: string, dx: number, dy: number, top: number, dir: Dir): void {
  const cv = hatCanvas(id, dir);
  if (!cv) return;
  const art = HAT_ART[id];
  const base = Math.floor((FRAME_W - cv.width) / 2), y = art.at !== undefined ? dy + art.at : dy + top - cv.height + art.overlap;
  if (art.flip && (dir === 1 || dir === 2)) {
    const lx = base + 1 + (art.side ?? 0);
    if (dir === 2) ctx.drawImage(cv, dx + lx, y);
    else { ctx.save(); ctx.translate(dx + FRAME_W, 0); ctx.scale(-1, 1); ctx.drawImage(cv, lx, y); ctx.restore(); }
    return;
  }
  ctx.drawImage(cv, dx + base + (dir === 1 ? -1 : dir === 2 ? 1 : 0), y);
}
// 모자가 스프라이트의 첫 불투명 줄보다 위로 솟는 픽셀 수 (머리 위 말풍선·이모트 위치용)
export function hatAbove(id: string): number { const art = HAT_ART[id]; return art ? Math.max(0, art.rows.length - art.overlap) : 0; }
export function hatBehind(id?: string | null): boolean { return !!(id && HAT_ART[id]?.behind); }
export function hatPadX(id?: string | null): number {
  const art = id ? HAT_ART[id] : undefined;
  if (!art) return 0;
  return Math.max(0, Math.ceil((Math.max(16, ...art.rows.map((r) => r.length)) - FRAME_W) / 2));
}

// ---- 펫 (2026-11-09) ----
// 12px 너비 픽셀 아트(정면). 주인의 한 칸 뒤 타일에 그린다. 걸을 때는 통통 튀고, 가만히 있으면 숨 쉬듯 1px 들썩인다
interface PetArt { rows: string[]; pal: Record<string, string>; eyes?: { row: number; x0: number; x1: number } } // eyes: 눈의 자리를 직접 적는다 (눈이 가장 어두운 빛깔이 아닌 그림. 안경·모자 자리의 기준)
const PET_ART: Record<string, PetArt> = {
  petdog: { pal: { b: '#b8763a', d: '#8a5423', w: '#f6e7cf', k: '#222222', n: '#3a2415', p: '#ff9aa8' }, rows: [
    '.dd......dd.',
    'dbbbbbbbbbbd',
    'dbbbbbbbbbbd',
    '.bbkbbbbkbb.',
    '.bbbbwwbbbb.',
    '..bbwnnwbb..',
    '..bbwwpwbb..',
    '...bbbbbb...',
    '..bbbbbbbb..',
    '..bb....bb..',
  ] },
  petcat: { pal: { g: '#8f96a3', d: '#6b7280', p: '#ffb3c6', k: '#2b2b2b', y: '#ffd84d' }, rows: [
    '.g........g.',
    '.gpg....gpg.',
    '.gggggggggg.',
    '.gggggggggg.',
    '.gykgggggkyg',
    '.gggggppggg.',
    '..gggggggg..',
    '..gggggggg..',
    '.gggggggggg.',
    '..gg....gg..',
  ] },
  petchick: { pal: { y: '#ffd84d', o: '#ff9a3c', k: '#2b2b2b', w: '#fff3c0' }, rows: [
    '.....y......',
    '....yyyy....',
    '...yyyyyy...',
    '..yykyyyky..',
    '..yyyoooyy..',
    '..yyyyyyyy..',
    '.yyyyyyyyyy.',
    '.yyyywwyyyy.',
    '..yyyyyyyy..',
    '...oo..oo...',
  ] },
  petrabbit: { pal: { w: '#f7f7f7', p: '#ffb3c6', k: '#2b2b2b', g: '#d9d9d9' }, rows: [
    '..ww....ww..',
    '..wpw..wpw..',
    '..wpw..wpw..',
    '..wwwwwwww..',
    '.wwkwwwwkww.',
    '.wwwwwppwww.',
    '..wwwwwwww..',
    '.wwwwwwwwww.',
    '.wwwwwwwwww.',
    '..gg....gg..',
  ] },
  petslime: { pal: { g: '#6fd37a', d: '#3f9a4a', k: '#1f3a24', w: '#d9ffe0' }, rows: [
    '............',
    '....gggg....',
    '..ggwggggg..',
    '.gggggggggg.',
    '.ggkggggkgg.',
    'gggggggggggg',
    'gggggkkggggg',
    'gggggggggggg',
    '.gggggggggg.',
    '..dddddddd..',
  ] },
  petturtle: { pal: { g: '#5aa85a', d: '#2f6f36', s: '#9bd36a', k: '#1f3a24', y: '#c9d99a' }, rows: [
    '....dddd....',
    '..ddssssdd..',
    '.dssddddssd.',
    '.dsdssssdsd.',
    '.dssddddssd.',
    '..ddssssdd..',
    '...dddddd...',
    '..gggkggkg..',
    '.ggggggggg..',
    '..gg..gg.gg.',
  ] },
  pethamster: { pal: { b: '#e9a55a', d: '#b9793a', w: '#fff4e0', k: '#2b2b2b', p: '#ffb3c6' }, rows: [
    '............',
    '.bb......bb.',
    '.bpbbbbbbpb.',
    '.bbbbbbbbbb.',
    'bbkbbbbbbkbb',
    'bwwbbppbbwwb',
    'bwwwbbbbwwwb',
    '.bwwwwwwwwb.',
    '.bbwwwwwwbb.',
    '..pp....pp..',
  ] },
  // 앵무새 (2026-11-19, 사용자 요청): 붉은 머리와 볏, 눈가의 흰 무늬, 굽은 주황 부리, 초록 몸에 파란 날개. 붉은색 글자는 c 다 (r·R 은 탑승 그림의 안장 색)
  petparrot: { pal: { g: '#3fbf5a', d: '#2a8f43', y: '#ffd84d', o: '#ff9a3c', b: '#3a8fe6', k: '#222222', w: '#f4f4f4', c: '#e8493f' }, rows: [
    '.....cc.....',
    '....cccc....',
    '...cccccc...',
    '..cwkcckwc..',
    '..cwwoowwc..',
    '..ggyooygg..',
    '.bgyyyyyygb.',
    '.bggyyyyggb.',
    '..bggggggb..',
    '...oo..oo...',
  ] },
  // 진저브레드 (2026-12-01, 크리스마스 한정): 저장소 주인이 직접 그려 보낸 그림을 칸 그대로 옮겼다 (9 × 11. 다른 펫은 12 × 10). 흰 아이싱 눈 둘과 웃는 입, 분홍 볼, 손·발의 흰 아이싱, 흰 단추 둘.
  // 눈이 가장 어두운 빛깔이 아니라서 눈 자리(eyes)를 직접 적는다 (펫 안경·모자 자리의 기준)
  // 2026-12-10 건의 반영 다섯 마리 (두더지 · 고슴도치 · 펭귄 · 너구리 · 박쥐). 눈(k)이 그림에서 가장 어두운 빛깔이어야 안경·모자 자리가 맞는다 (petShades)
  petmole: { pal: { b: '#8b5a2b', w: '#ecd2a8', k: '#222222', p: '#f2a0a8' }, rows: [
    '............',
    '...bbbbbb...',
    '..bbbbbbbb..',
    '.bbbbbbbbbb.',
    '.bbkbbbbkbb.',
    '.bbbwppwbbb.',
    'pbbwwwwwwbbp',
    'pbbbwwwwbbbp',
    '.bbbbbbbbbb.',
    '..pp....pp..',
  ] },
  pethedgehog: { pal: { d: '#6b4a2f', s: '#b08a5e', f: '#f3dfc1', k: '#222222', n: '#3a2415', p: '#f2a0a8' }, rows: [
    '.d.d.dd.d.d.',
    '.dddddddddd.',
    'ddsdsdsdsdsd',
    'dsdffffffdsd',
    'ddfkffffkfdd',
    'dsffffnnffsd',
    '.dffffffffd.',
    '.ddffffffdd.',
    '..dddddddd..',
    '..pp....pp..',
  ] },
  petpenguin: { pal: { b: '#2f3b52', w: '#f6f6f6', k: '#141414', o: '#ff9a3c' }, rows: [
    '....bbbb....',
    '...bbbbbb...',
    '..bbwwwwbb..',
    '..bwkwwkwb..',
    '..bwwoowwb..',
    '.bbwwwwwwbb.',
    'bbbwwwwwwbbb',
    'b.bwwwwwwb.b',
    '..bbwwwwbb..',
    '..oo....oo..',
  ] },
  petraccoon: { pal: { g: '#9a9aa0', m: '#55555f', w: '#f4f4f4', k: '#141414', n: '#333333' }, rows: [
    '.gg......gg.',
    '.gwg....gwg.',
    '.gggggggggg.',
    '.gwwggggwwg.',
    'gmmkmggmkmmg',
    'gwmmmwwmmmwg',
    '.gwwwnnwwwg.',
    '..gwwwwwwg..',
    '.gggggggggg.',
    '..gg....gg..',
  ] },
  petbat: { pal: { b: '#7a58ad', d: '#4a3470', w: '#ffffff', k: '#1a1a1a', p: '#f2a0a8' }, rows: [
    '..b......b..',
    '..bb....bb..',
    '..bbbbbbbb..',
    'd.bkbbbbkb.d',
    'ddbbwbbwbbdd',
    'dddbbbbbbddd',
    'd.dbbbbbbd.d',
    '...bbbbbb...',
    '....bbbb....',
    '....p..p....',
  ] },
  // 2026-12-28 저장소 주인 요청 열 마리. 눈(k)이 그림에서 가장 어두운 빛깔이다 (펫 안경·모자의 자리를 눈으로 찾는다). 펫에는 외곽선이 없어서 풀밭(#7cc84f 안팎)과 비슷한 빛깔은 안 보인다: 개구리를 진한 초록으로 둔 까닭
  petrobot: { pal: { a: '#f3f6f8', d: '#aab6c1', b: '#4aa3e0', k: '#1c2630', p: '#ff9aa8', y: '#ffd84d' }, rows: [
    '......y.....',
    '......d.....',
    '...aaaaaa...',
    '..aaaaaaaa..',
    '.baakaakaab.',
    '.bapaaaapab.',
    '..aaakkaaa..',
    '...bbbbbb...',
    '..abbyybba..',
    '...dd..dd...',
  ] },
  petghost: { pal: { w: '#e4e9fd', l: '#b3bfe8', k: '#26263a', p: '#ffb3c6' }, rows: [
    '....wwww....',
    '..wwwwwwww..',
    '.wwwwwwwwww.',
    '.wwkwwwwkww.',
    '.wwkwwwwkww.',
    '.wpwwkkwwpw.',
    '.wwwwwwwwwl.',
    '.wwwwwwwwwl.',
    '.wwwwwwwwll.',
    '.wl..wl..ll.',
  ] },
  petdragon: { pal: { g: '#62cf92', d: '#2f8a5a', y: '#fff0b8', h: '#ffe9a8', k: '#1a1a1a', r: '#ff9a62' }, rows: [
    '..h......h..',
    '..hh.dd.hh..',
    '..gggddggg..',
    '.gggggggggg.',
    '.ggkggggkgg.',
    'r.gggggggg.r',
    'rrggyyyyggrr',
    '.rgyyyyyygr.',
    '..gyyyyyyg..',
    '..dd....dd..',
  ] },
  petpanda: { pal: { w: '#f8f8f8', m: '#44444f', k: '#0f0f14', n: '#2c2c33' }, rows: [
    '.mm......mm.',
    '.mmwwwwwwmm.',
    '.wwwwwwwwww.',
    '.wmmwwwwmmw.',
    '.wmkwwwwkmw.',
    '.wwwwnnwwww.',
    '..wwwwwwww..',
    '.mmwwwwwwmm.',
    '.mmwwwwwwmm.',
    '..mm....mm..',
  ] },
  petfox: { pal: { o: '#f2873a', d: '#a34d18', w: '#fff6ea', k: '#1e1e1e', n: '#3a2415' }, rows: [
    '.d........d.',
    '.oo......oo.',
    '.oooooooooo.',
    '.oooooooooo.',
    'oookooookooo',
    'wwwwoooowwww',
    '.wwwwnnwwww.',
    '..wwwwwwww..',
    '..oowwwwoo..',
    '..dd....dd..',
  ] },
  petoctopus: { pal: { r: '#ff8073', d: '#d9534a', k: '#2b1a1a', w: '#ffd9d3', o: '#a8322b' }, rows: [
    '....rrrr....',
    '..rrrrrrrr..',
    '.rrwrrrrrrr.',
    '.rrrrrrrrrr.',
    '.rrkrrrrkrr.',
    '.rrrroorrrr.',
    '..rrroorrr..',
    '.rrrrrrrrrr.',
    'rr.rr..rr.rr',
    'd..dd..dd..d',
  ] },
  petbee: { pal: { y: '#ffd23f', b: '#6b4516', k: '#161616', w: '#dff3ff', p: '#ff9aa8' }, rows: [
    '..b......b..',
    '...b....b...',
    '..yyyyyyyy..',
    '.yyyyyyyyyy.',
    'wyykyyyykyyw',
    'wwpyyyyyypww',
    'wwbbbbbbbbww',
    '.wyyyyyyyyw.',
    '..bbbbbbbb..',
    '...yyyyyy...',
  ] },
  petfrog: { pal: { g: '#35994a', d: '#1c5f2c', w: '#ffffff', k: '#1a1a1a', p: '#ff9aa8', l: '#dff5bd' }, rows: [
    '..gg....gg..',
    '.gwwg..gwwg.',
    '.gwkggggkwg.',
    '.gggggggggg.',
    'gpggggggggpg',
    'ggdggggggdgg',
    '.ggddddddgg.',
    '..gllllllg..',
    '.gglllllllg.',
    '.dd.d..d.dd.',
  ] },
  petsheep: { pal: { w: '#fdfdf8', s: '#dcd8ca', f: '#f0cda6', k: '#1e1e1e', p: '#f2a0a8', n: '#8a6a4a' }, rows: [
    '...wwwwww...',
    '..wwwwwwww..',
    '.wwwwwwwwww.',
    'fwwffffffwwf',
    '.wwkffffkww.',
    '.wwpfnnfpww.',
    '.wwwffffwww.',
    'wwwwwwwwwwww',
    '.wswwwwwwsw.',
    '..nn....nn..',
  ] },
  petowl: { pal: { b: '#8f6038', l: '#e2bf8c', y: '#ffdf6b', k: '#161616', o: '#ff9a3c' }, rows: [
    '.b........b.',
    '.bbbbbbbbbb.',
    '.byyybbyyyb.',
    '.bykybbykyb.',
    '.byyyooyyyb.',
    '.bbbboobbbb.',
    'bbllllllllbb',
    'bbllllllllbb',
    '.bbllllllbb.',
    '...oo..oo...',
  ] },
  // 반딧불이 (2026-12-30, 저장소 주인 요청): 남색 두건과 몸, 크림빛 얼굴, 붉은 목덜미(진짜 애반딧불이의 앞가슴 빛깔), 불이 든 꽁무니. 꽁무니를 남색으로 감싸 풀밭·눈밭에서도 불빛이 도드라진다. 깜빡이는 것은 petart.ts lantern
  petfirefly: { pal: { b: '#40385c', r: '#ee6352', f: '#ffe9c9', k: '#17141f', w: '#bcdcf7', p: '#ff9aa8', g: '#ecdf3a', y: '#fffdc0' }, rows: [
    '..b......b..',
    '...b....b...',
    '..bbbbbbbb..',
    '.bbffffffbb.',
    'wbfkffffkfbw',
    'wwfpffffpfww',
    'wwrrrrrrrrww',
    '.wbggggggbw.',
    '..bgyyyygb..',
    '...bggggb...',
  ] },
  // 눈덩이 · 꼬마 해골 · 두부 · 돼지 저금통 · 버섯 (2026-12-31)
  petsnow: { pal: { h: '#ffffff', w: '#eef7fd', m: '#cfe3f3', s: '#a3c6e4' }, eyes: { row: 4, x0: 3, x1: 8 }, rows: [
    '....hhhh....',
    '..hhhhhhww..',
    '..hhhhwwww..',
    '.hhhhwwwwwm.',
    '.hhhwwwwwwm.',
    '.hhwwwwwwmm.',
    '.wwwwwwwmms.',
    '..wwwwmmms..',
    '..mmmmmsss..',
    '....ssss....',
  ] },
  petbone: { pal: { w: '#f7f3e6', s: '#c9c0aa', k: '#1d1a22' }, rows: [
    '...wwwwww...',
    '..wwwwwwww..',
    '..wwwwwwww..',
    '..wkkwwkkw..',
    '..wkkwwkkw..',
    '..wwwkkwww..',
    '...wswwsw...',
    '.w..swws..w.',
    '..wwwsswww..',
    '...ww..ww...',
  ] },
  pettofu: { pal: { t: '#ffffff', w: '#fff6e2', s: '#dccfb2', g: '#2f8a2a', p: '#ffa9a9', k: '#2a2018' }, rows: [
    '............',
    '....gg.g....',
    '.tttttttttt.',
    '.wwwwwwwwws.',
    '.wwwwwwwwws.',
    '.wwkwwwwkws.',
    '.wpwwkkwwps.',
    '.wwwwwwwwws.',
    '.wwwwwwwwws.',
    '.ssssssssss.',
  ] },
  petpig: { pal: { p: '#f9afc3', d: '#e58099', n: '#b04a69', s: '#7a2f48', k: '#24121a' }, rows: [
    '............',
    '.pp......pp.',
    '.pdpsssspdp.',
    '.pppppppppp.',
    'ppkppppppkpp',
    'pppddddddppp',
    'pppdnddndppp',
    'pppddddddppp',
    '.pppppppppp.',
    '..nn....nn..',
  ] },
  petmushroom: { pal: { r: '#d8433b', w: '#ffffff', f: '#fbe6c8', p: '#ff9aa8', k: '#231612' }, rows: [
    '....rrrr....',
    '..rrwwrrrr..',
    '.rrrwwrrwwr.',
    'rwwrrrrrwwrr',
    'rrrrrrrrrrrr',
    '..ffffffff..',
    '..fkffffkf..',
    '..fpffffpf..',
    '..ffffffff..',
    '...ff..ff...',
  ] },
  // 주사위: 얼굴 없이 눈금만. 여기의 그림은 5 이고 다른 눈은 petart.ts diceRows 가 만든다
  petdice: { pal: { t: '#ff8f8a', r: '#e8484c', d: '#a92a34', w: '#ffffff' }, eyes: { row: 4, x0: 3, x1: 8 }, rows: [
    '.tttttttttd.',
    '.twwrrrrwwd.',
    '.twwrrrrwwd.',
    '.trrrrrrrrd.',
    '.trrrwwrrrd.',
    '.trrrwwrrrd.',
    '.trrrrrrrrd.',
    '.twwrrrrwwd.',
    '.twwrrrrwwd.',
    '.dddddddddd.',
  ] },
  petginger: { pal: { b: '#cd8021', w: '#ffffff', p: '#ffaec9' }, eyes: { row: 2, x0: 2, x1: 6 }, rows: [
    '..bbbbb..',
    '.bbbbbbb.',
    'bbwbbbwbb',
    'bpbwbwbpb',
    '.bbwwwbb.',
    '..bbbbb..',
    'wbbbwbbbw',
    'wbbbbbbbw',
    '..bbwbb..',
    'wbbbbbbbw',
    'wbbb.bbbw',
  ] },
};
const petCache = new Map<string, HTMLCanvasElement>();
// pose: 몸의 다른 그림 (2026-12-29, petart.ts). 'up' 날개를 든 꿀벌·박쥐 · 'ball' 몸을 만 고슴도치 · 'fall' 무너진 꼬마 해골
export function petCanvas(id: string, pose?: 'up' | 'ball' | 'fall'): HTMLCanvasElement | null {
  let art = PET_ART[id];
  if (!art) return null;
  const key = pose ? `${id}|${pose}` : id;
  if (pose && !petCache.has(key)) art = { ...art, rows: pose === 'ball' ? [...HEDGEHOG_BALL] : pose === 'fall' ? [...BONE_FALL] : wingsUp(art.rows, WING_KEY[id]) };
  return bakePet(key, art);
}
// 주사위의 한 면. roll: 구르는 중 (옆으로 도는 것은 drawPet 이 돌린다)
function diceCanvas(face: number, roll: DiceRoll | null): HTMLCanvasElement {
  const art = PET_ART.petdice, tip = roll && roll.axis ? roll : null;
  if (!tip) return petCache.get(`petdice|${face}`) ?? bakePet(`petdice|${face}`, { ...art, rows: diceRows(art.rows, face) });
  const [a, b] = tip.dir > 0 ? [tip.a, tip.b] : [tip.b, tip.a], cut = tip.dir > 0 ? 3 + tip.k * 2 : 7 - tip.k * 2, key = `petdice|${a}${b}|${tip.axis}|${cut}`;
  return petCache.get(key) ?? bakePet(key, { ...art, rows: diceTip(diceRows(art.rows, a), diceRows(art.rows, b), cut, tip.axis === 1) });
}
function bakePet(key: string, art: PetArt): HTMLCanvasElement {
  let cv = petCache.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = Math.max(...art.rows.map((r) => r.length)); cv.height = art.rows.length; // 보통 12칸. 진저브레드는 9칸 (그림 너비대로라 타일 가운데에 온다)
    const c = cv.getContext('2d')!;
    art.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) { const k = row[x]; if (k !== '.' && art.pal[k]) { c.fillStyle = art.pal[k]; c.fillRect(x, y, 1, 1); } }
    });
    petCache.set(key, cv);
  }
  return cv;
}
// (x, y) = 펫이 있는 타일 좌표(소수 가능, 보간 중). moving 이면 통통, hopAt 이 최근이면 점프(벌레 잡기). 타일 아래쪽 가운데에 선다
// scale: 레벨에 따른 크기 (2026-11-10, 1 = 그림 그대로: 보통 12×10 픽셀)
// 선글라스 자리 (클럽, 2026-11-18): 펫 그림에서 가장 어두운 색이 한 줄에 둘 이상 찍힌 첫 줄을 눈으로 본다 (그림마다 눈 색 글자가 달라 그림에서 찾는다)
const shadesCache = new Map<string, { row: number; x0: number; x1: number } | null>();
// deep: 그림의 아래쪽 줄까지 찾는다 (루돌프 코 자리. 거북이는 얼굴이 등껍질 아래에 있어 위쪽 일곱 줄에서는 눈을 못 찾는다).
// 선글라스·안경·모자는 전과 같이 위쪽 일곱 줄에서만 찾는다 (자리를 바꾸지 않는다)
function petShades(id: string, deep = false): { row: number; x0: number; x1: number } | null {
  const key = deep ? id + '|deep' : id;
  if (shadesCache.has(key)) return shadesCache.get(key)!;
  const art = PET_ART[id];
  let out: { row: number; x0: number; x1: number } | null = art?.eyes ?? null;
  if (art && !out) {
    const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11; };
    const dark = Object.entries(art.pal).sort((a, b) => lum(a[1]) - lum(b[1]))[0]?.[0];
    for (let r = 1; r < (deep ? art.rows.length - 1 : Math.min(7, art.rows.length)) && !out && dark; r++) {
      const xs = [...art.rows[r]].map((c, i) => (c === dark ? i : -1)).filter((i) => i >= 0);
      if (xs.length >= 2 && xs[xs.length - 1] - xs[0] >= 3) out = { row: r, x0: xs[0], x1: xs[xs.length - 1] };
    }
    if (!out) out = { row: 3, x0: 3, x1: 8 };
  }
  shadesCache.set(key, out);
  return out;
}
// 펫 꾸미기·특성 (2026-11-20, 건의 + 사용자 결정. 2026-12-29 에 나머지 열여섯 마리의 특성을 더했다). 이름은 render 가 화면 좌표에 따로 그린다.
// 특성은 앵무새의 따라 말하기처럼 보는 재미뿐이다 (종류별 능력 차이는 밸런스 때문에 2026-11-10 에 없앴고 되살리지 않는다). 언제 무엇을 하는지는 shared/pettrait.ts, 작은 그림들은 petart.ts
// sleep·hide·puff·say·act·awake: petTrait 이 정한 것 (world.petLook) · perch: 앉은 주인의 머리 위에 올라앉았다 (그림자 없음) · crumbs: 진저브레드가 떨어뜨린 부스러기
export interface PetLook extends PetAct { name?: string | null; hat?: string | null; glass?: string | null; perch?: boolean; crumbs?: readonly Crumb[]; snow?: number; dice?: { face: number; roll?: number } } // snow: 눈덩이가 커진 정도 (0~1) · dice: 멈춘 눈과, 구르는 중이면 그 시계
function hueShift(hex: string, deg: number): string {
  const n = parseInt(hex.slice(1), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, bl = (n & 255) / 255;
  const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.02) return hex; // 무채색(눈·테두리)은 그대로
  const sat = d / (1 - Math.abs(2 * l - 1) || 1);
  let hh = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4;
  hh = (((hh * 60 + deg) % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * sat, xx = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = l - c / 2;
  const [r1, g1, b1] = hh < 60 ? [c, xx, 0] : hh < 120 ? [xx, c, 0] : hh < 180 ? [0, c, xx] : hh < 240 ? [0, xx, c] : hh < 300 ? [xx, 0, c] : [c, 0, xx];
  const to = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
  return `#${to(r1)}${to(g1)}${to(b1)}`;
}
// 슬라임: 열두 빛깔을 만들어 두고 2.5초마다 다음 빛깔로
const slimeCache = new Map<number, HTMLCanvasElement>();
function slimeCanvas(now: number): HTMLCanvasElement | null {
  const step = Math.floor(Math.max(0, now) / 2500) % 12;
  if (step === 0) return petCanvas('petslime');
  let cv = slimeCache.get(step);
  if (!cv) {
    const art = PET_ART.petslime;
    if (!art) return null;
    cv = document.createElement('canvas');
    cv.width = 12; cv.height = art.rows.length;
    const c = cv.getContext('2d')!;
    art.rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const k = row[x]; if (k !== '.' && art.pal[k]) { c.fillStyle = hueShift(art.pal[k], step * 30); c.fillRect(x, y, 1, 1); } } });
    slimeCache.set(step, cv);
  }
  return cv;
}
// 머리 꼭대기 줄 (모자 자리): 눈이 있는 열들에 색이 넉 칸 넘게 찍힌 첫 줄 (토끼 귀처럼 가는 것은 건너뛴다)
const headCache = new Map<string, number>();
function petHeadTop(id: string): number {
  const hit = headCache.get(id);
  if (hit !== undefined) return hit;
  const art = PET_ART[id], g = petShades(id);
  let top = 0;
  if (art && g) {
    const x0 = Math.max(0, g.x0 - 1), x1 = Math.min(art.rows[0].length - 1, g.x1 + 1), need = Math.min(4, x1 - x0);
    for (let r = 0; r < art.rows.length; r++) {
      let n = 0;
      for (let x = x0; x <= x1; x++) if (art.rows[r][x] && art.rows[r][x] !== '.') n++;
      if (n >= need) { top = r; break; }
    }
  }
  headCache.set(id, top);
  return top;
}
// 펫 모자: (cx, top) = 머리 꼭대기 가운데 (캔버스 좌표), u = 펫 그림 한 칸의 크기
function drawPetHat(ctx: CanvasRenderingContext2D, hat: string, cx: number, top: number, u: number): void {
  const R = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(Math.round(cx + x * u), Math.round(top + y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))); };
  if (hat === 'ph_ribbon') { R(-3, -2, 2, 2, '#ff7eb6'); R(1, -2, 2, 2, '#ff7eb6'); R(-1, -1.5, 2, 1, '#d94f8c'); }
  else if (hat === 'ph_straw') { R(-4, -1, 8, 1, '#e3c16f'); R(-2, -3, 4, 2, '#edd28a'); R(-2, -2, 4, 1, '#c0392b'); }
  else if (hat === 'ph_party') { R(-2, -1, 4, 1, '#5cc8ff'); R(-1.5, -2, 3, 1, '#ff5ce1'); R(-1, -3, 2, 1, '#5cc8ff'); R(-0.5, -4, 1, 1, '#ffd84d'); }
  else if (hat === 'ph_santa') { R(-3, -1, 6, 1, '#ffffff'); R(-2, -2, 4, 1, '#d6342c'); R(-1.5, -3, 3, 1, '#d6342c'); R(-0.5, -4, 2, 1, '#d6342c'); R(1.5, -4, 1, 1, '#ffffff'); } // 크리스마스 한정 (2026-11-21)
  else if (hat === 'ph_crown') { R(-3, -2, 6, 2, '#ffd84d'); R(-3, -3, 1, 1, '#ffd84d'); R(-0.5, -3, 1, 1, '#ffd84d'); R(2, -3, 1, 1, '#ffd84d'); R(-0.5, -1.5, 1, 1, '#e74c3c'); R(-3, -0.5, 6, 0.5, '#c9952a'); }
}
export function drawPet(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, tile: number, now: number, moving: boolean, moveT: number, hopAt: number, dir: Dir, scale = 1, shades = false, look?: PetLook | null): void {
  const act = look?.act, mo = petMotion(id, now, moving, moveT, Math.floor(x) + Math.floor(y));
  const ball = id === 'pethedgehog' && act !== undefined, hang = id === 'petbat' && act !== undefined; // 몸을 만 고슴도치 · 거꾸로 매달린 박쥐
  const boneAct = id === 'petbone' && act !== undefined, fall = boneAct && act! >= 300 && act! < 2000;
  const pigAct = id === 'petpig' && act !== undefined;
  const dig = id === 'petmole' && act !== undefined ? digDepth(act) : 0;                                 // 두더지가 땅속으로 들어간 칸 수
  const die = id === 'petdice', rollAt = die ? look?.dice ? look.dice.roll : moving ? now : undefined : undefined, roll = rollAt === undefined ? null : diceRoll(rollAt);
  const cv = id === 'petslime' ? slimeCanvas(now) : die ? diceCanvas(roll ? roll.a : look?.dice?.face ?? diceFace(Math.round(x), Math.round(y)), roll) : petCanvas(id, ball ? 'ball' : fall ? 'fall' : mo.up && !hang ? 'up' : undefined);
  if (!cv) return;
  const hide = !!look?.hide, still = !!look?.sleep || hide || ball || boneAct || pigAct || id === 'pettofu' || id === 'petsnow' || die || (id === 'petmushroom' && act !== undefined) || dig > 0 || mo.lift > 0;
  const hop = now - hopAt;
  let dy = -Math.round(mo.lift);
  if (hop >= 0 && hop < 350) dy -= Math.round(Math.sin((hop / 350) * Math.PI) * 7);
  else if (moving) dy -= Math.round(Math.abs(Math.sin(moveT * Math.PI * 2)) * mo.hop);
  else if (id === 'petpanda' && act !== undefined) dy -= bambooChew(act) ? 1 : 0;
  else if (pigAct && act! >= 750 && act! < 950) dy += 1;
  else if (!still) dy -= Math.floor(now / 600) % 2;
  const effScale = id === 'petsnow' && look?.snow !== undefined ? 0.75 * scale + (Math.min(1.5, 1.35 * scale) - 0.75 * scale) * look.snow : scale;
  const w = Math.round(cv.width * effScale * (look?.puff ? 1.3 : 1)), h = Math.round(cv.height * effScale * (hide ? 0.55 : 1)); // 햄스터 볼 빵빵 · 거북이 등껍질 속으로
  const shake = (ball && act! < 500) || (boneAct && act! < 300) ? (Math.floor(act! / (boneAct ? 50 : 60)) % 2) * 2 - 1 : 0;
  const px = Math.round(x * tile + (tile - w) / 2 + mo.dx) + shake; // 몸을 말거나 무너지기 직전에 부르르
  const py = Math.round(y * tile + tile - h - 3 + dy);
  const flip = dir === 1 && id !== 'petsnow' && !die; // 눈덩이와 주사위는 빛과 그늘이 고정이라 뒤집지 않는다
  const box: PetBox = { x: px, y: py, k: w / cv.width, ky: h / cv.height, cols: cv.width, rows: cv.height, flip };
  const snowMelt = id === 'petsnow' && act !== undefined && !look?.perch && (look?.snow === undefined || look.snow > 0) ? act : undefined;
  if (look?.crumbs) drawCrumbs(ctx, look.crumbs, tile, now);
  petBehind(ctx, id, box, now, id === 'petsnow' ? snowMelt : act, scale);
  if (dig) drawMound(ctx, px + w / 2, y * tile + tile - 3, box.k, act!, true);
  // 몸(과 안경·모자)을 통째로 기울이거나 늘이거나 뒤집거나 흐리게 하는 특성
  const sx = mo.sx ?? 1, sy = mo.sy ?? 1;
  const turned = mo.alpha < 1 || mo.lean !== 0 || sx !== 1 || sy !== 1 || hang || dig > 0;
  if (turned) {
    ctx.save();
    ctx.globalAlpha *= mo.alpha;                                                                          // 유령
    if (mo.lean) { const fx = px + w / 2, fy = py + h; ctx.translate(fx, fy); ctx.transform(1, 0, mo.lean, 1, 0, 0); ctx.translate(-fx, -fy); } // 펭귄: 발은 그대로 두고 머리 쪽이 옆으로
    if (sx !== 1 || sy !== 1) { const fx = px + w / 2, fy = py + h; ctx.translate(fx, fy); ctx.scale(sx, sy); ctx.translate(-fx, -fy); } // 두부: 발은 그대로 두고 말랑말랑
    if (hang) { ctx.translate(0, py * 2 + h); ctx.scale(1, -1); }                                        // 박쥐
    if (dig) { ctx.beginPath(); ctx.rect(px - 8, py - 24, w + 16, h + 24); ctx.clip(); ctx.translate(0, Math.round(dig * box.ky)); } // 두더지: 땅 위로 나온 데만
  }
  // 옆을 볼 때는 좌우로 뒤집는다 (오른쪽 = 기본)
  if (flip) { ctx.save(); ctx.translate(px + w, py); ctx.scale(-1, 1); ctx.drawImage(cv, 0, 0, w, h); ctx.restore(); }
  else if (roll && !roll.axis) { // 옆으로 도는 주사위: 모서리가 땅에 묻히지 않게 그만큼 들어 올린다. 모자와 안경은 돌지 않는다
    const a = ((roll.k + 1) * Math.PI) / 8, s = Math.sin(a) * roll.dir, c = Math.cos(a);
    ctx.save(); ctx.translate(px + w / 2, py + h - (h / 2) * (Math.abs(s) + c)); ctx.transform(c, s, -s, c, 0, 0); ctx.drawImage(cv, -w / 2, -h / 2, w, h); ctx.restore();
  } else ctx.drawImage(cv, px, py, w, h);
  if (id === 'petsnow') snowMarks(ctx, box, Math.round((x + y) * 8));
  if (pigAct) pigCoin(ctx, box, act!);
  const g = ball || fall ? null : petShades(id);
  const glass = shades ? 'pg_sun' : look?.glass;
  const hat = look?.hat;
  if (id === 'petowl') owlEyes(ctx, box, !!look?.awake, !!look?.sleep, glass === 'pg_sun');
  if (g && !hide && (glass || hat)) {
    const k = w / cv.width, ky = h / cv.height;
    const e0 = flip ? cv.width - 1 - g.x1 : g.x0, e1 = flip ? cv.width - 1 - g.x0 : g.x1; // 뒤집어 그렸으면 눈 자리도 뒤집는다
    if (glass) {
      const gy = py + Math.round((g.row - 0.3) * ky), gh = Math.max(2, Math.round(1.7 * ky)), lw = Math.max(3, Math.round(2.6 * k));
      const lx = px + Math.round((e0 - 0.8) * k), rx = px + Math.round((e1 + 1.8) * k) - lw;
      if (glass === 'pg_round') {
        // 동그란 안경: 갈색 테 둘과 가운데 다리, 알은 비친다
        const t = Math.max(1, Math.round(0.4 * k));
        for (const bx of [lx, rx]) {
          ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(bx, gy - t, lw, gh + t * 2);
          ctx.fillStyle = '#4a2f18'; ctx.fillRect(bx, gy - t, lw, t); ctx.fillRect(bx, gy + gh, lw, t); ctx.fillRect(bx, gy - t, t, gh + t * 2); ctx.fillRect(bx + lw - t, gy - t, t, gh + t * 2);
        }
        ctx.fillStyle = '#4a2f18'; ctx.fillRect(lx + lw, gy, Math.max(0, rx - lx - lw), t);
      } else if (glass === 'pg_rudolph') {
        // 루돌프 코 (크리스마스 한정, 2026-12-01): 두 눈 사이 바로 아래의 빨간 코와 밝은 반짝임. 눈은 그림 아래쪽까지 찾는다 (거북이)
        const f = petShades(id, true) ?? g, f0 = flip ? cv.width - 1 - f.x1 : f.x0, f1 = flip ? cv.width - 1 - f.x0 : f.x1;
        const nw = Math.max(2, Math.round(2.2 * k)), nh = Math.max(2, Math.round(2 * ky));
        const nx = px + Math.round(((f0 + f1 + 1) / 2) * k - nw / 2), ny = py + Math.round((f.row + 1.2) * ky);
        ctx.fillStyle = '#e8231a'; ctx.fillRect(nx, ny, nw, nh);
        ctx.fillStyle = '#ff9a90'; ctx.fillRect(nx, ny, Math.max(1, Math.round(nw / 2)), Math.max(1, Math.round(nh / 2)));
      } else {
        // 선글라스: 두 눈을 덮는 검은 알 둘과 가운데 다리, 왼쪽 알에 흰 반짝임
        ctx.fillStyle = '#0b0b10'; ctx.fillRect(lx, gy, lw, gh); ctx.fillRect(rx, gy, lw, gh); ctx.fillRect(lx, gy, rx + lw - lx, Math.max(1, Math.round(0.5 * k)));
        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(lx + 1, gy + 1, 1, 1);
      }
    }
    if (hat) { const cArt = (g.x0 + g.x1) / 2 + 0.5; drawPetHat(ctx, hat, px + (flip ? cv.width - cArt : cArt) * k, py + petHeadTop(id) * ky, Math.max(1, k)); }
  }
  if (turned) ctx.restore();
  petFront(ctx, id, box, now, id === 'petsnow' ? snowMelt : act, !!hat);
  if (dig) drawMound(ctx, px + w / 2, y * tile + tile - 3, box.k, act!, false);
  if (look?.sleep) {
    // 졸기: 작은 z 둘이 머리 옆에서 올라간다 (거꾸로 매달린 박쥐는 머리가 아래에 있다)
    const zx = px + w - 1, zy = py - 2 - (Math.floor(now / 500) % 3) + (hang ? Math.round(h * 0.55) : 0);
    ctx.fillStyle = '#ffffff';
    for (const [ox, oy] of [[0, 0], [4, -5]] as const) { ctx.fillRect(zx + ox, zy + oy, 3, 1); ctx.fillRect(zx + ox + 1, zy + oy + 1, 1, 1); ctx.fillRect(zx + ox, zy + oy + 2, 3, 1); }
  }
  if (look?.say) {
    ctx.save();
    ctx.font = 'bold 7px "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    const tx = px + w / 2, ty = py - 2 - (hat ? Math.round(4 * effScale) : 0);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(look.say, tx, ty);
    ctx.fillStyle = '#fff7d6'; ctx.fillText(look.say, tx, ty);
    ctx.restore();
  }
  // 그림자 (땅속의 두더지는 흙더미가 대신한다)
  if (!look?.perch && !dig) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x * tile + tile / 2, y * tile + tile - 2, 5 * effScale, 2 * effScale, 0, 0, Math.PI * 2); ctx.fill(); }
}

// (탑승: Lv10 펫을 타고 다니던 그림 MOUNT_ART 와 그리는 함수는 2026-12-01 에 지웠다. 저장소 주인 결정: 타는 사람이 없었다)

// ---- 이름표 색 ----
export interface NameStyle { color: string; bg: string; border?: string } // color 가 흐르는 빛깔 이름(LABEL_FLOWS: rainbow·flame·neon·puregold)이면 drawLabel 이 그라데이션으로 칠한다
export function nameStyle(nc: string | null | undefined): NameStyle | null {
  if (!nc) return null;
  if (nc === 'gold') return { color: '#ffd84d', bg: 'rgba(70, 50, 0, 0.75)', border: '#ffd84d' };
  if (nc === 'rainbow') return { color: 'rainbow', bg: 'rgba(0, 0, 0, 0.6)' };
  // 비싼 이름표 (2026-11-18)
  if (nc === 'ncflame') return { color: 'flame', bg: 'rgba(40, 8, 0, 0.75)', border: '#ff7b2e' };
  if (nc === 'ncneon') return { color: 'neon', bg: 'rgba(10, 0, 30, 0.8)', border: '#ff5ce1' };
  if (nc === 'ncdiamond') return { color: '#d6f6ff', bg: 'rgba(10, 40, 70, 0.8)', border: '#8fe3ff' };
  if (nc === 'ggname') return { color: 'puregold', bg: 'rgba(60, 40, 0, 0.85)', border: '#fff2a8' };
  // 금 이름표 (2026-11-26, 저장소 주인 요청: 금광을 캘 명분). 순금과 같은 짜임(흐르는 금빛 글자 + 어두운 바탕 + 밝은 테두리)에 금의 빛깔만 다르다
  if (nc === 'ggrose') return { color: 'rosegold', bg: 'rgba(72, 28, 26, 0.85)', border: '#ffd2c4' };
  if (nc === 'ggwhite') return { color: 'whitegold', bg: 'rgba(34, 40, 54, 0.85)', border: '#f4f8ff' };
  if (nc === 'gggreen') return { color: 'greengold', bg: 'rgba(32, 46, 8, 0.85)', border: '#e6f59a' };
  if (nc === 'ggblack') return { color: 'blackgold', bg: 'rgba(8, 8, 10, 0.92)', border: '#d9a53a' };
  if (nc === 'ggchamp') return { color: 'champgold', bg: 'rgba(58, 48, 30, 0.85)', border: '#fff3d1' };
  // 크리스마스 이름표 (2026-12-01, 한정): 붉은 글자 · 짙은 초록 바탕 · 금테. 빛깔이 흐르지 않는다 (저장소 주인이 시안에서 고름: 흐르는 이름표는 10만부터라 싸게 둘 수 없다)
  if (nc === 'ncxmas') return { color: '#ff7a6b', bg: 'rgba(12, 56, 30, 0.85)', border: '#ffd84d' };
  // 새해 이름표 (2026-12-07, 한정): 옅은 금빛 글자 · 밤하늘빛 바탕 · 해돋이빛 테두리. 크리스마스 이름표처럼 빛깔이 흐르지 않는다
  if (nc === 'ncnewyear') return { color: '#ffe9a8', bg: 'rgba(20, 28, 74, 0.86)', border: '#ff9a6b' };
  const it = NAME_COLORS.find((x) => x.id === nc);
  return it?.color ? { color: it.color, bg: 'rgba(0, 0, 0, 0.55)' } : null;
}
// 흐르는 빛깔: 이름 → 색 띠 (왼쪽에서 오른쪽으로 흐른다). rainbow 는 아래 rainbowGradient 가 따로 그린다
const FLOWS: Record<string, string[]> = {
  flame: ['#ffe066', '#ff9a3c', '#ff4d2e', '#ff9a3c', '#ffe066'],
  neon: ['#5cf2ff', '#ff5ce1', '#b388ff', '#5cf2ff', '#ff5ce1'],
  puregold: ['#fff2a8', '#ffd84d', '#c9952a', '#ffd84d', '#fff2a8'],
  rosegold: ['#ffe4dc', '#f6b9a6', '#cf8672', '#f6b9a6', '#ffe4dc'],
  whitegold: ['#ffffff', '#e3e9ef', '#a9b6c4', '#e3e9ef', '#ffffff'],
  greengold: ['#f3ffc2', '#d3e374', '#93a83a', '#d3e374', '#f3ffc2'],
  blackgold: ['#ffe9a8', '#d9a53a', '#8a6a1c', '#d9a53a', '#ffe9a8'],
  champgold: ['#fffaea', '#f1dfb0', '#c8b07a', '#f1dfb0', '#fffaea'],
};
export function isLabelFlow(color: string): boolean { return color === 'rainbow' || color in FLOWS; }
export function labelFlow(ctx: CanvasRenderingContext2D, color: string, x0: number, x1: number, now: number): CanvasGradient {
  if (color === 'rainbow') return rainbowGradient(ctx, x0, x1, now);
  const stops = FLOWS[color], w = Math.max(1, x1 - x0), shift = ((now / 1600) % 1) * w;
  const g = ctx.createLinearGradient(x0 - w + shift, 0, x1 + shift, 0);
  // 같은 띠를 두 번 이어 붙여 흘러도 끊기지 않게
  for (let k = 0; k < 2; k++) stops.forEach((c, i) => g.addColorStop((k + i / (stops.length - 1)) / 2, c));
  return g;
}
// 칭호의 빛깔: 값이 비쌀수록 눈에 띈다 (2026-11-18)
// custom: 작명 칭호의 글자 (2026-11-27. 이미 다듬은 글자를 받는다: shop.ts cleanTitleName). 작명 칭호인데 글자가 없으면 그리지 않는다. 모양은 100만 급과 같다
// 낚시 칭호도 같은 자리로 단계의 이름을 받는다 (2026-12-23. shop.ts titleWords). 모양은 다른 달성 칭호와 같고, 강태공은 전과 같은 금빛이다
export function titleStyle(id: string | null | undefined, custom?: string | null): { text: string; color: string; bg: string; border?: string } | null {
  const it = id ? TITLES.find((t) => t.id === id) : undefined;
  if (!it) return null;
  if (it.id === CUSTOM_TITLE_ID) return custom ? { text: custom, color: 'rainbow', bg: 'rgba(20, 6, 30, 0.85)', border: '#ffd84d' } : null;
  if (it.id === 'tt-xmas') return { text: it.name, color: '#fff6e0', bg: 'rgba(150, 24, 32, 0.88)', border: '#4cbf6a' }; // 크리스마스 한정 (2026-11-21): 값과 상관없이 빨강·초록
  if (it.id === 'tt-newyear') return { text: it.name, color: '#fff3c4', bg: 'rgba(24, 34, 92, 0.88)', border: '#ffd84d' }; // 새해 한정 (2026-12-07): 값과 상관없이 밤하늘빛·금테
  if (it.id === 'tt-pink') return { text: it.name, color: '#fff0f7', bg: 'rgba(206, 70, 136, 0.88)', border: '#ffc2dd' };   // 핑크공주 (2026-11-25): 이름값을 하게 분홍
  if (it.id === FISH_TITLE_ID && !custom) return null;
  if (TITLE_NEEDS[it.id] || it.id === KING_TITLE_ID) return { text: it.id === FISH_TITLE_ID ? custom! : it.name, color: '#ffe9a8', bg: 'rgba(90, 60, 0, 0.8)', border: '#ffd84d' };        // 달성 칭호: 값(1,000)과 상관없이 금빛 (15만짜리와 같은 모양)
  if (it.price >= 1000000) return { text: it.name, color: 'rainbow', bg: 'rgba(20, 6, 30, 0.85)', border: '#ffd84d' };
  if (it.price >= 300000) return { text: it.name, color: '#ffd84d', bg: 'rgba(60, 20, 90, 0.85)', border: '#d9a8ff' };
  if (it.price >= 150000) return { text: it.name, color: '#ffe9a8', bg: 'rgba(90, 60, 0, 0.8)', border: '#ffd84d' };
  return { text: it.name, color: '#e8fff4', bg: 'rgba(10, 70, 60, 0.8)' };
}
export function rainbowGradient(ctx: CanvasRenderingContext2D, x0: number, x1: number, now: number): CanvasGradient {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  const base = (now / 12) % 360;
  for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(base + i * 60) % 360}, 95%, 70%)`);
  return g;
}

// ---- 샤샤샥 (2026-11-11): 움직일 때 지나온 자리에 내 모습(모자 포함)의 어두운 잔상을 잠깐씩 남긴다 ----
// 걷는 동안 GHOST_GAP_MS 마다 지금 모습을 한 장 찍어 두고, GHOST_LIFE_MS 동안 흐려지게 그린다. 사람마다 캔버스 GHOST_MAX 장을 돌려 쓴다(매번 새로 만들지 않는다)
export const AFTERIMAGE_FX = 'shasha';
const GHOST_GAP_MS = 45, GHOST_LIFE_MS = 380, GHOST_MAX = 9;
const GHOST_PAD_X = 6, GHOST_PAD_TOP = 16; // 모자가 캐릭터 틀 밖으로 나가는 만큼의 여백 (옆: 천사 날개 6px · 위: 풍선 12px)
interface Ghost { x: number; y: number; at: number; h: number; px: number; cv: HTMLCanvasElement }
const ghostTrail = new Map<string, { list: Ghost[]; pool: HTMLCanvasElement[] }>();

// 캐릭터를 그리기 직전에 부른다. spr 을 (dx, dy)에 높이 h 만큼 그릴 참이다 (h: 탑승으로 아래가 잘렸으면 그만큼 짧다)
export function drawAfterimages(ctx: CanvasRenderingContext2D, uid: string, now: number, moving: boolean, spr: HTMLCanvasElement, dx: number, dy: number, h: number, hats: readonly string[], top: number, dir: Dir): void {
  let tr = ghostTrail.get(uid);
  if (tr) {
    while (tr.list.length && now - tr.list[0].at > GHOST_LIFE_MS) tr.pool.push(tr.list.shift()!.cv);
    for (const g of tr.list) {
      ctx.globalAlpha = 0.55 * (1 - (now - g.at) / GHOST_LIFE_MS);
      ctx.drawImage(g.cv, 0, 0, g.cv.width, GHOST_PAD_TOP + g.h, g.x - g.px, g.y - GHOST_PAD_TOP, g.cv.width, GHOST_PAD_TOP + g.h);
    }
    ctx.globalAlpha = 1;
  }
  if (!moving) return;
  if (!tr) { tr = { list: [], pool: [] }; ghostTrail.set(uid, tr); }
  const last = tr.list[tr.list.length - 1];
  if (last && now - last.at < GHOST_GAP_MS) return;
  if (tr.list.length >= GHOST_MAX) tr.pool.push(tr.list.shift()!.cv);
  const padX = Math.max(GHOST_PAD_X, ...hats.map(hatPadX));
  const cv = tr.pool.pop() || document.createElement('canvas');
  cv.width = FRAME_W + padX * 2; cv.height = FRAME_H + GHOST_PAD_TOP; // 크기를 다시 넣으면 내용이 지워진다
  const c = cv.getContext('2d')!;
  for (const id of hats) if (hatBehind(id)) drawHat(c, id, padX, GHOST_PAD_TOP, top, dir);
  c.drawImage(spr, padX, GHOST_PAD_TOP);
  for (const id of hats) if (!hatBehind(id)) drawHat(c, id, padX, GHOST_PAD_TOP, top, dir); // 모자 · 머리핀 · 날개 · 손에 드는 것
  // 그린 부분만 어둡게 덮는다
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = 'rgba(24, 20, 44, 0.6)';
  c.fillRect(0, 0, cv.width, cv.height);
  c.globalCompositeOperation = 'source-over';
  tr.list.push({ x: dx, y: dy, at: now, h, px: padX, cv });
}

// ---- 이동 이펙트 (파티클) ----
const NOTE_COLORS = ['#ff7eb3', '#ffd84d', '#7fd8ff', '#9be37a', '#c79bff'];
interface Particle { x: number; y: number; vx: number; vy: number; born: number; life: number; kind: string; hue: number; size: number }
const parts: Particle[] = [];
const lastSpawn = new Map<string, number>();

// 선물 뿌리기 (2026-12-03 건의, 크리스마스 한정): 발밑에서 작은 선물 상자가 톡 튀어 올라 옆에 떨어지고, 잠깐 놓여 있다가 사라진다.
// 저장소 주인이 시안에서 고른 것: 빛깔 셋을 차례로 섞는다(빨간 상자에 초록 리본이 기본) · 양과 수명은 눈송이와 같다 · 크기는 세 가지.
// 밤에는 낮밤 덧칠 뒤에 제 빛깔로 다시 그리고 둘레에 빨강·초록 빛을 번갈아 은은하게 깐다 (drawFxGlow)
const GIFT_GLOW = 0.34; // 밤 둘레 빛의 세기 (별가루·눈송이는 0.4)
const GIFT_ART: readonly (readonly string[])[] = [
  ['.g.', 'rgr', 'rgr', 'dgd'], // 가장 작은 것은 리본을 세로 한 줄만 (가로까지 두르면 상자 빛깔이 안 보인다)
  ['.g.g.', 'rrgrr', 'ggggg', 'rrgrr', 'ddgdd'],
  ['.gg.gg.', '..ggg..', 'rrrgrrr', 'ggggggg', 'rrrgrrr', 'rrrgrrr', 'dddgddd'],
];
const GIFT_PALS: readonly Record<string, string>[] = [
  { r: '#e3342b', d: '#a82420', g: '#178a3e' }, // 빨간 상자 · 초록 리본 (풀밭 위에서도 리본이 보이게 풀보다 진한 초록)
  { r: '#1f9448', d: '#166f36', g: '#e3342b' }, // 초록 상자 · 빨간 리본
  { r: '#f4f4f0', d: '#c9cbc4', g: '#e3342b' }, // 흰 상자 · 빨간 리본
];
const giftSeq = new Map<string, number>(); // 사람마다 몇 번째 상자인가: 빛깔과 밤의 둘레 빛이 차례로 돈다 (hue 칸에 싣는다)
const giftCache = new Map<number, HTMLCanvasElement>();
// 상자 그림 (크기 셋 × 빛깔 셋을 한 번씩만 만들어 둔다: 알갱이마다 칸을 하나씩 칠하지 않게)
function giftSprite(size: number, pal: number): HTMLCanvasElement {
  const key = size * GIFT_PALS.length + pal;
  let cv = giftCache.get(key);
  if (!cv) {
    const art = GIFT_ART[size], colors = GIFT_PALS[pal];
    cv = document.createElement('canvas'); cv.width = art[0].length; cv.height = art.length;
    const c = cv.getContext('2d')!;
    art.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { c.fillStyle = colors[ch]; c.fillRect(x, y, 1, 1); } }));
    giftCache.set(key, cv);
  }
  return cv;
}
// 지금 자리(월드 px. x = 그림의 왼쪽, y = 상자의 바닥)와 진하기: 처음 40% 동안 포물선으로 날아가 떨어지고, 65% 부터 옅어진다
function giftAt(p: Particle, now: number): { x: number; y: number; a: number; cv: HTMLCanvasElement } {
  const t = (now - p.born) / p.life, fly = Math.min(1, t / 0.4);
  const cv = giftSprite(p.size < 2 ? 0 : p.size < 2.6 ? 1 : 2, p.hue % GIFT_PALS.length);
  return { x: Math.round(p.x + p.vx * 300 * fly) - (cv.width >> 1), y: Math.round(p.y - Math.sin(fly * Math.PI) * 7 + 2 * fly), a: t < 0.65 ? 1 : (1 - t) / 0.35, cv };
}

// 폭죽 (2026-12-07, 새해 한정): 발밑에서 불씨가 톡 올라가(수명의 처음 30%) 여덟 갈래로 터지며 옅어진다.
// 낮의 그림(drawFx)과 밤의 그림(drawFxGlow)이 이 자리 계산 하나를 같이 쓴다 (한쪽만 고치면 밤에 둘로 보인다). 빛깔은 사람마다 세는 번호(hue)로 돈다
const POP_COLORS = ['#ffd84d', '#ff6b5c', '#6fe3ff', '#ff8fd0', '#8ff5a0'];
const POP_RGB = ['255, 216, 77', '255, 107, 92', '111, 227, 255', '255, 143, 208', '143, 245, 160'];
const POP_GLOW = 0.34;
// x·y: 불씨(터진 뒤에는 한가운데)의 자리 (월드 px), r: 터져 퍼진 반지름 (0 이면 아직 올라가는 중), a: 진하기, c: 빛깔 번호
function popAt(p: Particle, now: number): { x: number; y: number; r: number; a: number; c: number } {
  const t = (now - p.born) / p.life, rise = Math.min(1, t / 0.3), e = t < 0.3 ? 0 : (t - 0.3) / 0.7;
  return { x: Math.round(p.x + p.vx * 200 * rise), y: Math.round(p.y - (7 + p.size * 2) * (1 - (1 - rise) * (1 - rise))), r: e > 0 ? 1 + (1 - (1 - e) * (1 - e)) * (2 + p.size) : 0, a: 1 - e * e, c: Math.floor(p.hue) % POP_COLORS.length };
}
// 터진 불티의 자리 (한가운데에서 px): 가로·세로·대각선 여덟 갈래. 갈래마다 끝의 점 하나와, 충분히 퍼진 뒤에는 두 칸 안쪽의 옅은 점 하나. [dx, dy, 안쪽이면 1]
// 갈래를 돌리지 않는다 (픽셀이 작아서 비스듬히 돌리면 점이 뭉쳐 글자처럼 보였다). 끝의 점만 찍으면 흐릿한 동그라미가 되므로 안쪽 점으로 터져 나가는 줄기를 만든다
const POP_ARMS: readonly (readonly [number, number, number])[] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 0.7], [-1, 1, 0.7], [1, -1, 0.7], [-1, -1, 0.7]];
function popDots(r: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const [ux, uy, k] of POP_ARMS) {
    const len = Math.max(1, Math.round(r * k));
    out.push([ux * len, uy * len, 0]);
    if (len >= 3) out.push([ux * (len - 2), uy * (len - 2), 1]);
  }
  return out;
}
// 걷는 동안 55ms 마다 발밑(fx, fy = 월드 px)에서 하나씩
export function spawnFx(uid: string, kind: string, fx: number, fy: number, now: number): void {
  if (kind === AFTERIMAGE_FX) return; // 샤샤샥은 파티클이 아니라 잔상 (drawAfterimages)
  const last = lastSpawn.get(uid) || 0;
  if (now - last < 55) return;
  lastSpawn.set(uid, now);
  const n = kind === 'rainbowtrail' ? 2 : 1;
  const seq = kind === 'giftfx' || kind === 'fireworkfx' ? (giftSeq.get(uid) || 0) + 1 : 0;
  if (seq) giftSeq.set(uid, seq);
  if (kind === 'fireworkfx' && seq % 2 === 0) return; // 폭죽은 한 번 걸러 한 번 (한 발이 여러 갈래로 터져서 눈송이만큼 내보내면 번잡하다)
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = kind === 'dust' ? 0.012 : 0.02;
    parts.push({
      x: fx + (Math.random() - 0.5) * 10, y: fy - Math.random() * 3,
      vx: Math.cos(a) * sp, vy: kind === 'dust' ? -0.008 : -0.03 - Math.random() * 0.02,
      born: now, life: kind === 'rainbowtrail' || kind === 'petal' || kind === 'fireworkfx' || kind === 'giftfx' || kind === 'snowfx' || kind === 'notes' ? 700 : kind === 'heart' || kind === 'stardust' ? 650 : 450,
      kind, hue: seq || (now / 4 + i * 40) % 360, size: 1.5 + Math.random() * 1.5,
    });
  }
  if (parts.length > 300) parts.splice(0, parts.length - 300);
}

export function drawFx(ctx: CanvasRenderingContext2D, now: number): void {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    const t = (now - p.born) / p.life;
    if (t >= 1) { parts.splice(i, 1); continue; }
    const x = p.x + p.vx * (now - p.born), y = p.y + p.vy * (now - p.born);
    ctx.globalAlpha = 1 - t;
    switch (p.kind) {
      case 'dust': ctx.fillStyle = '#cdbc9c'; ctx.beginPath(); ctx.arc(x, y, p.size * (1 + t), 0, Math.PI * 2); ctx.fill(); break;
      case 'sparkle': { ctx.fillStyle = t < 0.5 ? '#fff8c0' : '#ffd84d'; const r = p.size * (1.3 - t * 0.6); ctx.fillRect(x - r, y - 0.5, r * 2, 1); ctx.fillRect(x - 0.5, y - r, 1, r * 2); break; }
      case 'heart': ctx.fillStyle = '#ff7eb3'; ctx.font = '8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('♥', x, y); break;
      // 음표 (2026-11-26 건의): 색색의 음표가 살랑살랑 떠오른다. 어두운 테두리를 먼저 깔아 밝은 바닥에서도 보이게 한다
      case 'notes': {
        const sway = Math.sin((now - p.born) / 150 + p.hue) * 2, g = Math.floor(p.hue) % 2 ? '♪' : '♫';
        ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(20, 20, 40, 0.55)'; ctx.fillText(g, x + sway + 0.6, y + 0.6);
        ctx.fillStyle = NOTE_COLORS[Math.floor(p.hue / 7) % NOTE_COLORS.length]; ctx.fillText(g, x + sway, y);
        break;
      }
      case 'fire': ctx.fillStyle = t < 0.4 ? '#ffd166' : t < 0.75 ? '#ff7b2e' : '#8a2a0a'; ctx.beginPath(); ctx.arc(x, y, p.size * (1.2 - t * 0.7), 0, Math.PI * 2); ctx.fill(); break;
      // 비싼 이펙트 (2026-11-18): 꽃잎은 살랑살랑 내려앉고, 별가루는 금빛 별이 반짝인다
      case 'petal': { ctx.fillStyle = p.hue % 2 < 1 ? '#ffb7d5' : '#ff8fc0'; const sway = Math.sin((now - p.born) / 120 + p.hue) * 2; ctx.beginPath(); ctx.ellipse(x + sway, y + t * 6, p.size * 1.2, p.size * 0.7, p.hue, 0, Math.PI * 2); ctx.fill(); break; }
      case 'stardust': { ctx.fillStyle = t < 0.5 ? '#fff6c2' : '#ffd84d'; const r = p.size * (1.6 - t); ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = (Math.PI / 5) * k - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); break; }
      // 눈송이 (2026-11-21 크리스마스 한정): 작은 십자 눈송이가 살랑살랑 내려앉는다. 눈 바닥에서도 보이게 옅은 그림자를 깐다
      case 'snowfx': {
        const sway = Math.sin((now - p.born) / 140 + p.hue) * 2.5, px = Math.round(x + sway), py = Math.round(y + t * 7), big = p.size > 2.2;
        ctx.fillStyle = 'rgba(70, 100, 140, 0.4)'; ctx.fillRect(px - (big ? 2 : 1), py, big ? 5 : 3, 1); ctx.fillRect(px, py - (big ? 2 : 1) + 1, 1, big ? 5 : 3);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(px - (big ? 2 : 1), py - 1, big ? 5 : 3, 1); ctx.fillRect(px, py - (big ? 3 : 2), 1, big ? 5 : 3);
        if (big) { ctx.fillStyle = '#dff1ff'; ctx.fillRect(px - 1, py - 2, 1, 1); ctx.fillRect(px + 1, py - 2, 1, 1); ctx.fillRect(px - 1, py, 1, 1); ctx.fillRect(px + 1, py, 1, 1); }
        break;
      }
      // 선물 뿌리기 (2026-12-03 건의, 크리스마스 한정): 밝은 바닥·눈 위에서도 보이게 상자 밑에 옅은 그림자를 깐다
      case 'giftfx': {
        const gp = giftAt(p, now);
        ctx.globalAlpha = gp.a * 0.3; ctx.fillStyle = '#14202a'; ctx.fillRect(gp.x, gp.y, gp.cv.width, 1);
        ctx.globalAlpha = gp.a; ctx.drawImage(gp.cv, gp.x, gp.y - gp.cv.height);
        break;
      }
      // 폭죽 (2026-12-07, 새해 한정): 밝은 바닥에서도 보이게 점마다 옅은 그림자를 깐다
      case 'fireworkfx': {
        const fp = popAt(p, now);
        if (!fp.r) {
          ctx.globalAlpha = 0.35; ctx.fillStyle = '#14202a'; ctx.fillRect(fp.x, fp.y + 1, 1, 2);
          ctx.globalAlpha = 1; ctx.fillStyle = '#fff6c2'; ctx.fillRect(fp.x, fp.y, 1, 1);
          break;
        }
        for (const [dx, dy, inner] of popDots(fp.r)) {
          if (!inner) { ctx.globalAlpha = fp.a * 0.3; ctx.fillStyle = '#14202a'; ctx.fillRect(fp.x + dx, fp.y + dy + 1, 1, 1); }
          ctx.globalAlpha = inner ? fp.a * 0.75 : fp.a; ctx.fillStyle = inner ? '#fff6c2' : POP_COLORS[fp.c]; ctx.fillRect(fp.x + dx, fp.y + dy, 1, 1);
        }
        if (fp.a > 0.8) { ctx.globalAlpha = fp.a; ctx.fillStyle = '#ffffff'; ctx.fillRect(fp.x, fp.y, 1, 1); } // 터지는 순간의 한가운데
        break;
      }
      default: ctx.fillStyle = `hsl(${p.hue}, 95%, 65%)`; ctx.beginPath(); ctx.arc(x, y, p.size, 0, Math.PI * 2); ctx.fill(); break;
    }
  }
  ctx.globalAlpha = 1;
}
// 밤에 빛나는 별가루 (2026-11-23 건의): 낮밤 덧칠을 한 뒤에 별가루 알갱이만 한 번 더 얹는다. 어둠에 묻히지 않고 둘레가 옅게 밝다.
// 눈송이도 같은 세기로 빛난다 (2026-12-01 건의, 저장소 주인 결정: 별가루만큼. 빛깔은 흰빛). 이미 가진 사람의 눈송이도 그대로 바뀐다 (그리기만 달라진다).
// 선물 뿌리기도 빛난다 (2026-12-03, 저장소 주인 요청: 밤에 빨강·초록으로 은은하게). 세기는 별가루보다 조금 약하다 (GIFT_GLOW)
// 화면 좌표(캔버스 px)로 그린다: camX·camY 카메라(월드 px), k 확대 배율, lamp 밤의 세기 0~1 (낮에는 아무것도 하지 않는다)
export const GLOW_FX: ReadonlySet<string> = new Set(['stardust', 'snowfx', 'giftfx', 'fireworkfx']);
export function drawFxGlow(ctx: CanvasRenderingContext2D, now: number, camX: number, camY: number, k: number, lamp: number): void {
  if (lamp <= 0.02) return;
  let any = false;
  for (const p of parts) {
    if (!GLOW_FX.has(p.kind)) continue;
    const t = (now - p.born) / p.life;
    if (t >= 1) continue;
    if (!any) { any = true; ctx.globalCompositeOperation = 'lighter'; }
    if (p.kind === 'giftfx') {
      // 선물 상자: 둘레에 빨강·초록 빛을 번갈아 깔고, drawFx 와 같은 자리에 상자를 제 빛깔 그대로 다시 그린다
      // (상자까지 더해서 그리면 빨강이 분홍으로, 초록이 민트로 뜬다: 불 켜진 상자처럼 덮어 그린다)
      const gp = giftAt(p, now), w = gp.cv.width, h = gp.cv.height, a = gp.a * lamp;
      const sx = (gp.x + w / 2 - camX) * k, sy = (gp.y - h / 2 - camY) * k, halo = (w + 5) * k, tone = p.hue % 2 ? '255, 84, 72' : '84, 226, 128';
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, halo);
      g.addColorStop(0, `rgba(${tone}, ${GIFT_GLOW * a})`); g.addColorStop(1, `rgba(${tone}, 0)`);
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(sx - halo, sy - halo, halo * 2, halo * 2);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(gp.cv, (gp.x - camX) * k, (gp.y - h - camY) * k, w * k, h * k);
      ctx.globalCompositeOperation = 'lighter';
      continue;
    }
    if (p.kind === 'fireworkfx') {
      // 폭죽: drawFx 와 같은 자리에 같은 점들을 제 빛깔로 더하고, 둘레에 그 빛깔의 빛을 옅게 깐다 (세기는 선물 뿌리기와 같다)
      const fp = popAt(p, now), a = fp.a * lamp, sx = (fp.x + 0.5 - camX) * k, sy = (fp.y + 0.5 - camY) * k, halo = (fp.r + 4) * k, tone = POP_RGB[fp.c];
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, halo);
      g.addColorStop(0, `rgba(${tone}, ${POP_GLOW * a})`); g.addColorStop(1, `rgba(${tone}, 0)`);
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(sx - halo, sy - halo, halo * 2, halo * 2);
      // 점은 더하지 않고 제 빛깔로 덮어 그린다 (더해서 그리면 둘레 빛과 섞여 전부 흰색이 된다)
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
      if (!fp.r) { ctx.fillStyle = '#fff6c2'; ctx.fillRect((fp.x - camX) * k, (fp.y - camY) * k, k, k); }
      else for (const [dx, dy, inner] of popDots(fp.r)) { ctx.globalAlpha = inner ? a * 0.75 : a; ctx.fillStyle = inner ? '#fff6c2' : POP_COLORS[fp.c]; ctx.fillRect((fp.x + dx - camX) * k, (fp.y + dy - camY) * k, k, k); }
      ctx.globalCompositeOperation = 'lighter';
      continue;
    }
    if (p.kind === 'snowfx') {
      // 눈송이: drawFx 와 같은 자리(살랑이며 내려앉는다)에 같은 십자 모양을 흰빛으로 얹고, 둘레에 별가루와 같은 세기의 흰 빛을 깐다
      const sway = Math.sin((now - p.born) / 140 + p.hue) * 2.5, big = p.size > 2.2, arm = big ? 2 : 1;
      const wx = Math.round(p.x + p.vx * (now - p.born) + sway), wy = Math.round(p.y + p.vy * (now - p.born) + t * 7);
      const sx = (wx + 0.5 - camX) * k, sy = (wy - 0.5 - camY) * k, a = (1 - t) * lamp, halo = (arm + 1.5) * 2.6 * k;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, halo);
      g.addColorStop(0, `rgba(215, 235, 255, ${0.4 * a})`); g.addColorStop(1, 'rgba(215, 235, 255, 0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(sx - halo, sy - halo, halo * 2, halo * 2);
      ctx.globalAlpha = a; ctx.fillStyle = '#ffffff';
      ctx.fillRect((wx - arm - camX) * k, (wy - 1 - camY) * k, (arm * 2 + 1) * k, k);
      ctx.fillRect((wx - camX) * k, (wy - 1 - arm - camY) * k, k, (arm * 2 + 1) * k);
      continue;
    }
    const x = (p.x + p.vx * (now - p.born) - camX) * k, y = (p.y + p.vy * (now - p.born) - camY) * k;
    const r = p.size * (1.6 - t) * k, halo = r * 2.6, a = (1 - t) * lamp;
    const g = ctx.createRadialGradient(x, y, 0, x, y, halo);
    g.addColorStop(0, `rgba(255, 224, 130, ${0.4 * a})`); g.addColorStop(1, 'rgba(255, 224, 130, 0)');
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x - halo, y - halo, halo * 2, halo * 2);
    ctx.globalAlpha = a; ctx.fillStyle = t < 0.5 ? '#fff6c2' : '#ffd84d';
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const an = (Math.PI / 5) * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); } ctx.closePath(); ctx.fill();
  }
  if (any) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
}

// 펫에게 모자·안경을 입혀 본 그림 (상점 카드)
export function petLookCanvas(id: string, look: PetLook, zoom = 3): HTMLCanvasElement {
  const base = document.createElement('canvas'); base.width = 32; base.height = 32;
  const c = base.getContext('2d')!; c.imageSmoothingEnabled = false;
  drawPet(c, id, 0, 0, 32, 0, false, 0, -1e9, 2, 1.7, false, look);
  const out = document.createElement('canvas'); out.width = 32 * zoom; out.height = 26 * zoom;
  const o = out.getContext('2d')!; o.imageSmoothingEnabled = false;
  o.drawImage(base, 0, 6, 32, 26, 0, 0, out.width, out.height);
  return out;
}
