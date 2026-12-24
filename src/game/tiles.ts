// 바닥/오브젝트 타일을 코드로 그려 캐시한다.
import { PixelBuf, shade, mix } from './pixel';
import { G_MARBLE, MANSION_WALL_BASE, O_MFRONT, O_MFRONT_WIN, O_MFRONT_PILLAR, O_MDOOR, O_GATE_LAMP, O_ROYAL_BED, O_ROYAL_CHEST, O_TOPIARY } from './map';
import { G, G_GOLD, G_ICE, G_ICE_HOLE, G_SNOW, O, O_BED, O_CHEST, O_FIREPLACE, O_AQUARIUM, O_PIANO, O_TV, O_GOLD_VASE, O_GOLD_STATUE, O_SPEAKER, O_DJ, O_ARCADE_ZOO, O_XMAS_TREE, O_FARM_PLOT, WALLPAPER_BASE, WALLPAPER_COUNT } from './map';
import { TILE } from '../shared/config';
import { drawHuman } from './sprites/human';
import { FRAME_W, FRAME_H, OUTLINE, type HumanParams } from './sprites/types';
import { O_GUARD, O_SERVANT_L, O_SERVANT_R, G_PODIUM, O_SHOWCAR, SHOWCAR_W } from './map';
import { O_GOLD_AXE, O_GOLD_AXE_GONE, O_MELON, O_MELON_PICKED, O_SCARECROW, O_SCARECROW_BARE } from './map';
import { seededRandom } from '../shared/hash';

const P = {
  grass: '#7ec850', grass2: '#6cb544', grassDark: '#5aa23a', flower1: '#ff7eb3', flower2: '#ffd84d', flower3: '#ffffff',
  path: '#d9c38f', pathDark: '#c4ac76', path2: '#bdb7a6', path2Dark: '#a39d8c',
  water: '#4aa3df', waterLight: '#7cc4f0', waterDark: '#3a8cc5',
  wood: '#c99a5b', woodDark: '#b3864a', tile: '#e8e2d2', tileDark: '#d8d1be', plaza: '#cfc9bd', plazaDark: '#bfb8aa',
  sand: '#eadcaa', sandDark: '#d9c88f', carpet: '#c0504d', carpetDark: '#a8403e', darkFloor: '#5b5b66', darkFloorDark: '#4a4a55',
  outline: '#2b2b2b', trunk: '#8b5a2b', trunkDark: '#6e4620', leaf: '#3e9b3e', leafLight: '#5fc45f', leafDark: '#2f7a2f',
  pine: '#2f8a4a', pineLight: '#48a862', pineDark: '#236b3a',
  wall: '#e5d6b8', wallDark: '#c9b894', wallTop: '#b7523f', wallTopDark: '#8e3e30', window: '#8ad4ff', windowFrame: '#6b4b2a',
  fence: '#b98a4c', fenceDark: '#8e6836', benchWood: '#b77a3f', benchDark: '#8f5d2d', metal: '#777', metalDark: '#555',
  table: '#a86f3c', tableTop: '#d19a5c', chair: '#c48a4e', coffee: '#444', coffeeLight: '#666', coffeeRed: '#d64545',
  board: '#8b5e34', boardPaper: '#fff6d8', boardPin: '#e04040', lampPost: '#3d3d44', lampGlow: '#ffe28a',
  bush: '#4ca34c', bushLight: '#6fc06f', bushDark: '#357a35', pot: '#c86f3c', potDark: '#9c552c', rock: '#9a9a9a', rockDark: '#777',
  fountain: '#cfd8dc', fountainDark: '#a7b4ba', sign: '#b07d45', signDark: '#845c30',
  mat: '#8c6d4d', book1: '#d85', book2: '#58a', book3: '#8a5', book4: '#a58', shelf: '#8b5e34', sofa: '#6f8fd8', sofaDark: '#5774b5',
  vending: '#e04b4b', vendingDark: '#b63a3a', vendingGlass: '#9fd8ff', hedge: '#3f8f3f', hedgeDark: '#2e6e2e', counter: '#8d6b4b', counterTop: '#e9dcc5',
  stump: '#a2703e', stumpDark: '#7c5530', stumpRing: '#c9955a', umbrella1: '#e85a5a', umbrella2: '#ffffff', plant: '#45a24d', plantPot: '#b85c3c',
};

const groundCache = new Map<string, HTMLCanvasElement>();
const objectCache = new Map<number, { cv: HTMLCanvasElement; h: number; dx?: number }>();

export function groundTile(id: number, variant: number, frame = 0): HTMLCanvasElement {
  const key = `${id}:${variant}:${frame}`;
  let cv = groundCache.get(key);
  if (cv) return cv;
  cv = drawGround(id, variant, frame).toCanvas();
  groundCache.set(key, cv);
  return cv;
}

function speckle(b: PixelBuf, rnd: () => number, count: number, colors: string[], w = 1, h = 1): void {
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rnd() * TILE), y = Math.floor(rnd() * TILE);
    b.rect(x, y, w, h, colors[Math.floor(rnd() * colors.length)]);
  }
}

function drawGround(id: number, variant: number, frame: number): PixelBuf {
  const b = new PixelBuf(TILE, TILE);
  const rnd = seededRandom(`g${id}-${variant}`);
  switch (id) {
    case G_SNOW:
      b.rect(0, 0, TILE, TILE, '#f4f8fa');
      speckle(b, rnd, 9, ['#e0ebf2', '#ffffff'], 2, 1);
      b.rect(4, 24, 6, 1, '#d8e6ee');
      break;
    case G_ICE:
      b.rect(0, 0, TILE, TILE, '#c9eaf3');
      speckle(b, rnd, 8, ['#eafaff', '#a9d7e8'], 3, 1);
      b.rect(5, 7, 9, 1, '#f3fcff');
      b.rect(14, 8, 1, 6, '#a9d7e8');
      break;
    case G_ICE_HOLE:
      b.rect(0, 0, TILE, TILE, '#c9eaf3');
      b.rect(5, 3, 22, 26, '#f2fcff');
      b.rect(3, 7, 26, 18, '#f2fcff');
      b.rect(7, 6, 18, 20, '#173b55');
      b.rect(5, 10, 22, 12, '#173b55');
      b.rect(10, 12, 10, 1, '#39718a');
      break;
    case G.GRASS:
      b.rect(0, 0, TILE, TILE, P.grass);
      speckle(b, rnd, 14, [P.grass2, P.grassDark], 2, 1);
      speckle(b, rnd, 6, [P.grassDark], 1, 2);
      break;
    case G.GRASS2:
      b.rect(0, 0, TILE, TILE, P.grass2);
      speckle(b, rnd, 16, [P.grassDark, P.grass], 2, 1);
      break;
    case G.FLOWER:
      b.rect(0, 0, TILE, TILE, P.grass);
      speckle(b, rnd, 10, [P.grass2, P.grassDark], 2, 1);
      for (let i = 0; i < 4; i++) {
        const x = 3 + Math.floor(rnd() * 24), y = 3 + Math.floor(rnd() * 24);
        const c = [P.flower1, P.flower2, P.flower3][Math.floor(rnd() * 3)];
        b.px(x, y - 1, c); b.px(x - 1, y, c); b.px(x + 1, y, c); b.px(x, y + 1, c); b.px(x, y, '#ffe9a8');
      }
      break;
    case G.PATH:
      b.rect(0, 0, TILE, TILE, P.path);
      speckle(b, rnd, 12, [P.pathDark], 2, 1);
      speckle(b, rnd, 5, ['#e6d3a4'], 1, 1);
      break;
    case G.PATH2:
      b.rect(0, 0, TILE, TILE, P.path2);
      speckle(b, rnd, 14, [P.path2Dark, '#cfc9b8'], 2, 2);
      break;
    case G.WATER: {
      b.rect(0, 0, TILE, TILE, P.water);
      const off = frame * 3;
      for (let i = 0; i < 4; i++) {
        const y = (6 + i * 8 + off) % TILE;
        const x = Math.floor(rnd() * 20);
        b.hline(x, y, 6, P.waterLight); b.hline(x + 8, y + 2, 4, P.waterDark);
      }
      break;
    }
    case G.WOOD:
      b.rect(0, 0, TILE, TILE, P.wood);
      for (let y = 0; y < TILE; y += 8) {
        b.hline(0, y, TILE, P.woodDark);
        const off = (y / 8) % 2 === 0 ? 10 : 22;
        b.vline(off, y, 8, P.woodDark);
      }
      speckle(b, rnd, 6, ['#d6a86a'], 3, 1);
      break;
    case G.TILE_FLOOR:
      b.rect(0, 0, TILE, TILE, P.tile);
      for (let y = 0; y < TILE; y += 16) for (let x = 0; x < TILE; x += 16) {
        b.hline(x, y, 16, P.tileDark); b.vline(x, y, 16, P.tileDark);
        if ((x + y) % 32 === 16) b.rect(x + 1, y + 1, 15, 15, '#f0ebdd');
      }
      break;
    case G.PLAZA:
      b.rect(0, 0, TILE, TILE, P.plaza);
      b.hline(0, 0, TILE, P.plazaDark); b.vline(0, 0, TILE, P.plazaDark);
      b.hline(0, 16, TILE, P.plazaDark); b.vline(16, 0, 16, P.plazaDark); b.vline(8, 16, 16, P.plazaDark); b.vline(24, 16, 16, P.plazaDark);
      speckle(b, rnd, 5, ['#dcd6ca'], 2, 1);
      break;
    case G.SAND:
      b.rect(0, 0, TILE, TILE, P.sand);
      speckle(b, rnd, 12, [P.sandDark], 1, 1);
      break;
    case G.CARPET:
      b.rect(0, 0, TILE, TILE, P.carpet);
      for (let y = 2; y < TILE; y += 6) for (let x = (y / 6) % 2 === 0 ? 2 : 5; x < TILE; x += 6) b.px(x, y, P.carpetDark);
      break;
    case G_MARBLE: { // 저택의 대리석: 흰 돌과 푸른 잿빛 돌을 엇갈려 깔고 모서리마다 금빛 징
      b.rect(0, 0, TILE, TILE, '#f6f6f9'); b.rect(16, 0, 16, 16, '#d6dbe7'); b.rect(0, 16, 16, 16, '#d6dbe7');
      for (let i = 0; i < 5; i++) {
        const x = Math.floor(rnd() * 26), y = Math.floor(rnd() * 27);
        for (const [dx, dy] of [[0, 0], [1, 1], [2, 1], [3, 2], [4, 2]]) b.px(x + dx, y + dy, (x + dx < 16) !== (y + dy < 16) ? '#c3c9d9' : '#e4e6ee');
      }
      b.rect(15, 15, 2, 2, M.gold); b.px(0, 0, M.gold); b.px(31, 0, M.gold); b.px(0, 31, M.gold); b.px(31, 31, M.gold);
      break;
    }
    case G_PODIUM: { // 저택 앞마당의 전시대: 흰 대리석 판. variant = 이웃 전시대 칸 (map.ts edgeMask: 1 위 · 2 오른쪽 · 4 아래 · 8 왼쪽): 이어지지 않는 쪽에 금테와 돌 턱
      b.rect(0, 0, TILE, TILE, '#f1f1f5');
      b.hline(0, 15, TILE, '#dfe2ea'); b.vline(15, 0, TILE, '#dfe2ea'); b.hline(0, 16, TILE, '#cfd4e0'); b.vline(16, 0, TILE, '#cfd4e0');
      for (let i = 0; i < 4; i++) {
        const x = Math.floor(rnd() * 26), y = Math.floor(rnd() * 27);
        for (const [dx, dy] of [[0, 0], [1, 1], [2, 1], [3, 2]]) b.px(x + dx, y + dy, '#d9dde8');
      }
      if (!(variant & 8)) { b.vline(0, 0, TILE, M.stoneBase); b.vline(1, 0, TILE, M.goldDark); b.vline(2, 0, TILE, M.gold); b.vline(3, 0, TILE, M.goldLight); }
      if (!(variant & 2)) { b.vline(31, 0, TILE, M.stoneBase); b.vline(30, 0, TILE, M.goldDark); b.vline(29, 0, TILE, M.gold); b.vline(28, 0, TILE, M.goldLight); }
      if (!(variant & 1)) { b.hline(0, 0, TILE, M.stoneBase); b.hline(0, 1, TILE, M.goldDark); b.hline(0, 2, TILE, M.gold); b.hline(0, 3, TILE, M.goldLight); }
      if (!(variant & 4)) { b.hline(0, 28, TILE, M.goldLight); b.hline(0, 29, TILE, M.gold); b.hline(0, 30, TILE, M.goldDark); b.hline(0, 31, TILE, M.stoneBase); }
      break;
    }
    case G_GOLD: // 금덩어리 아래 바닥: 큰 그림이 덮으므로 어두운 바닥과 같게
    case G.DARK_FLOOR:
      b.rect(0, 0, TILE, TILE, P.darkFloor);
      b.hline(0, 0, TILE, P.darkFloorDark); b.vline(0, 0, TILE, P.darkFloorDark);
      break;
    default:
      b.rect(0, 0, TILE, TILE, '#ff00ff');
  }
  return b;
}

// dir: 가구 방향 (0 앞 · 1 왼쪽 · 2 오른쪽 · 3 뒤. 집 안에 놓은 가구만 돌릴 수 있다). 돌린 그림이 없는 것은 앞 그림을 쓴다
// dx: 칸의 왼쪽에서 그림을 얼마나 옮겨 그리는가 (칸보다 넓은 그림. 없으면 0)
// frame: 저택의 사람들의 동작 그림 번호 (staffFrame). 그 밖의 오브젝트는 0
export function objectSprite(id: number, dir = 0, frame = 0): { cv: HTMLCanvasElement; h: number; dx?: number } | null {
  if (id === O.NONE) return null;
  const key = id + dir * 1000 + frame * 100000;
  let s = objectCache.get(key);
  if (s) return s;
  if (id === O_GUARD || id === O_SERVANT_L || id === O_SERVANT_R) { s = staffSprite(id, frame); objectCache.set(key, s); return s; }
  const buf = (dir ? drawTurned(id, dir) : null) ?? drawObject(id);
  if (!buf) return null;
  s = { cv: buf.toCanvas(), h: buf.h };
  objectCache.set(key, s);
  return s;
}

function flipX(b: PixelBuf): PixelBuf {
  const o = new PixelBuf(b.w, b.h);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) o.data[y * b.w + (b.w - 1 - x)] = b.data[y * b.w + x];
  return o;
}
// 돌린 가구 (2026-11-19, 사용자 요청: 가구가 전부 앞만 봐서 꾸미기가 답답하다). 여기서는 "왼쪽을 본다"와 "뒤를 본다"만 그리고, 오른쪽은 왼쪽 그림을 뒤집는다.
// 앞 그림은 보는 사람 쪽(아래)을 향한 모습이다: 의자·소파의 등받이가 위쪽에 있다. 옆 그림은 등받이가 오른쪽, 뒤 그림은 등판이 앞을 가린다. 목록은 shared/home.ts TURNABLE
function drawTurned(id: number, dir: number): PixelBuf | null {
  if (dir === 2) { const l = drawTurned(id, 1); return l ? flipX(l) : null; }
  const back = dir === 3;
  const tall = new PixelBuf(TILE, TILE * 2);
  const one = new PixelBuf(TILE, TILE);
  switch (id) {
    case O.CHAIR:
      if (back) {
        one.rect(8, 6, 16, 17, P.chair); one.rect(10, 8, 12, 12, shade(P.chair, -0.12)); one.rect(15, 8, 2, 12, shade(P.chair, -0.25));
        one.rect(8, 21, 16, 2, shade(P.chair, -0.25)); one.rect(9, 23, 3, 5, P.chair); one.rect(20, 23, 3, 5, P.chair);
      } else {
        one.rect(19, 5, 4, 18, shade(P.chair, -0.2)); one.rect(20, 5, 2, 18, P.chair);
        one.rect(8, 15, 12, 6, shade(P.chair, 0.15)); one.rect(8, 20, 12, 2, shade(P.chair, -0.1));
        one.rect(9, 22, 3, 6, P.chair); one.rect(19, 22, 3, 6, P.chair);
      }
      return one.outline(P.outline);
    case O.BENCH:
      if (back) {
        one.rect(3, 9, 26, 4, P.benchWood); one.rect(3, 14, 26, 4, P.benchWood); one.rect(3, 13, 26, 1, P.benchDark); one.rect(3, 18, 26, 2, P.benchDark);
        one.rect(5, 9, 2, 12, P.metal); one.rect(25, 9, 2, 12, P.metal); one.rect(5, 20, 3, 7, P.metal); one.rect(24, 20, 3, 7, P.metal);
      } else {
        one.rect(8, 4, 12, 22, P.benchWood); for (let y = 9; y < 26; y += 6) one.hline(8, y, 12, P.benchDark);
        one.rect(8, 26, 12, 2, P.benchDark);
        one.rect(20, 2, 4, 25, shade(P.benchWood, -0.15)); one.rect(20, 2, 4, 2, P.benchWood);
        one.rect(9, 28, 2, 2, P.metal); one.rect(21, 27, 2, 3, P.metal);
      }
      return one.outline(P.outline);
    case O.SOFA:
      if (back) {
        one.rect(2, 6, 28, 20, P.sofaDark); one.rect(2, 6, 28, 3, P.sofa); one.rect(5, 11, 22, 11, shade(P.sofaDark, -0.1)); one.rect(4, 26, 24, 2, '#3a4b7a');
      } else {
        one.rect(4, 5, 24, 23, P.sofaDark); one.rect(4, 9, 17, 15, shade(P.sofa, 0.12));
        one.rect(21, 5, 7, 23, P.sofaDark); one.rect(22, 5, 5, 2, P.sofa);
        one.rect(4, 5, 18, 4, P.sofa); one.rect(4, 24, 18, 4, P.sofa); one.rect(4, 27, 24, 1, '#3a4b7a');
      }
      return one.outline(P.outline);
    case O.TABLE:
      if (back) return null; // 앞뒤가 같다
      one.rect(8, 3, 16, 21, P.tableTop); one.rect(8, 24, 16, 3, P.table); one.rect(9, 27, 3, 3, P.table); one.rect(20, 27, 3, 3, P.table);
      one.rect(12, 9, 8, 6, '#fff'); one.rect(13, 10, 6, 4, '#ffd27f');
      return one.outline(P.outline);
    case O.COUNTER:
      if (back) { // 안쪽: 선반이 보인다
        one.rect(1, 6, 30, 22, P.counter); one.rect(1, 6, 30, 6, P.counterTop); one.rect(1, 11, 30, 1, shade(P.counterTop, -0.2));
        one.rect(4, 14, 24, 12, shade(P.counter, -0.35)); one.hline(4, 20, 24, P.counter); one.rect(7, 16, 4, 4, '#fff'); one.rect(13, 17, 3, 3, '#ffd27f'); one.rect(20, 22, 5, 4, '#c97b4a');
      } else { // 세로로 놓인 모습
        one.rect(7, 1, 18, 22, P.counterTop); one.vline(7, 1, 22, shade(P.counterTop, 0.15)); one.rect(7, 22, 18, 1, shade(P.counterTop, -0.2));
        one.rect(7, 23, 18, 7, P.counter); one.rect(12, 25, 8, 3, shade(P.counter, -0.2));
      }
      return one.outline(P.outline);
    case O.BOOKSHELF:
      if (back) {
        tall.rect(2, 4, 28, 58, shade(P.shelf, -0.15)); for (let x = 9; x < 30; x += 7) tall.vline(x, 6, 54, shade(P.shelf, -0.3));
        tall.rect(2, 4, 28, 3, P.shelf); tall.rect(2, 59, 28, 3, shade(P.shelf, -0.3));
      } else { // 옆면: 왼쪽 모서리에 책등이 조금 보인다
        tall.rect(10, 4, 13, 58, P.shelf); tall.rect(18, 4, 5, 58, shade(P.shelf, -0.2)); tall.rect(10, 4, 13, 3, shade(P.shelf, 0.15));
        for (let s = 0; s < 3; s++) { const y = 8 + s * 18; tall.rect(10, y, 4, 14, '#4a3321'); tall.rect(10, y + 2, 2, 12, [P.book1, P.book2, P.book3][s]); tall.rect(12, y + 4, 2, 10, [P.book4, P.book1, P.book2][s]); tall.hline(10, y + 14, 13, shade(P.shelf, -0.25)); }
      }
      return tall.outline(P.outline);
    case O.VENDING:
      if (back) {
        tall.rect(4, 8, 24, 54, P.vendingDark); tall.rect(4, 8, 24, 3, P.vending); for (let y = 18; y < 36; y += 4) tall.hline(9, y, 14, shade(P.vendingDark, -0.3));
        tall.rect(13, 44, 6, 8, shade(P.vendingDark, -0.3)); tall.rect(15, 52, 2, 10, '#222');
      } else {
        tall.rect(9, 8, 15, 54, P.vending); tall.rect(17, 8, 7, 54, P.vendingDark); tall.rect(9, 8, 15, 3, shade(P.vending, 0.15));
        tall.rect(9, 12, 3, 28, P.vendingGlass); tall.rect(9, 44, 3, 8, '#333'); tall.rect(14, 22, 2, 14, shade(P.vending, 0.2));
      }
      return tall.outline(P.outline);
    case O.ARCADE:
      if (back) {
        tall.rect(4, 6, 24, 56, '#15215a'); tall.rect(4, 6, 24, 8, '#a3262c'); for (let y = 22; y < 40; y += 4) tall.hline(9, y, 14, '#0b1340');
        tall.rect(12, 46, 8, 8, '#0b1340'); tall.rect(15, 54, 2, 8, '#222');
      } else { // 옆면: 왼쪽으로 화면 빛과 조작판이 나와 있다
        tall.rect(11, 6, 14, 56, '#1f2d6b'); tall.rect(19, 6, 6, 56, '#15215a'); tall.rect(11, 6, 14, 8, '#d1343b');
        tall.rect(9, 17, 3, 15, '#2e9e4f'); tall.rect(6, 35, 7, 6, '#2c3f8f'); tall.rect(7, 32, 2, 4, '#222'); tall.rect(6, 30, 4, 3, '#ff6b6b');
        tall.rect(14, 46, 4, 10, '#ffd84d');
      }
      return tall.outline(P.outline);
    case O_TV:
      if (back) {
        one.rect(5, 22, 22, 7, P.benchDark); one.rect(5, 22, 22, 2, P.benchWood); one.rect(13, 19, 6, 3, '#333');
        one.rect(3, 5, 26, 15, '#22222a'); one.rect(9, 8, 14, 9, '#33333d'); for (let x = 11; x < 22; x += 3) one.vline(x, 10, 5, '#1a1a20'); one.px(25, 17, '#e74c3c');
      } else { // 옆면: 얇은 화면, 왼쪽으로 빛이 샌다
        one.rect(8, 22, 16, 7, P.benchDark); one.rect(8, 22, 16, 2, P.benchWood); one.rect(14, 19, 5, 3, '#333');
        one.rect(14, 5, 5, 15, '#22222a'); one.rect(13, 6, 1, 13, '#7fb7f2'); one.rect(19, 9, 2, 7, '#33333d');
      }
      return one.outline(P.outline);
    case O_FIREPLACE:
      if (back) { // 벽돌 뒷면과 굴뚝 밑동
        one.rect(3, 4, 26, 25, '#8f4433'); one.rect(1, 2, 30, 3, '#d9c7a0');
        for (let y = 9; y < 28; y += 5) { one.hline(3, y, 26, '#6b2e21'); const off = ((y - 9) / 5) % 2 ? 6 : 0; for (let x = 3 + off; x < 29; x += 12) one.vline(x, y - 4, 4, '#6b2e21'); }
        one.rect(12, 0, 8, 3, '#6b2e21');
      } else { // 옆면: 왼쪽으로 불빛이 새어 나온다
        one.rect(8, 4, 17, 25, '#a8503c'); one.rect(17, 4, 8, 25, '#8f4433'); one.rect(6, 2, 21, 3, '#d9c7a0'); for (let y = 9; y < 28; y += 5) one.hline(8, y, 17, '#7a3526');
        one.rect(8, 12, 3, 15, '#241512'); one.rect(8, 19, 2, 8, '#ff7b2e'); one.px(8, 17, '#ffb84d'); one.rect(5, 27, 6, 2, '#5a3a22'); one.px(6, 24, '#ffb84d');
      }
      return one.outline(P.outline);
    case O_AQUARIUM: {
      if (back) { const f = drawObject(id); return f ? flipX(f) : null; } // 유리라 뒤에서도 같은 것이 뒤집혀 보인다
      one.rect(9, 22, 14, 7, P.benchDark); one.rect(9, 22, 14, 2, P.benchWood);
      one.rect(9, 6, 14, 17, '#6fc3ec'); one.rect(9, 6, 14, 3, '#b9e6fb'); one.rect(9, 20, 14, 3, '#e8d9a0');
      one.rect(13, 13, 5, 3, '#ff8a3c'); one.px(12, 14, '#ff8a3c'); one.px(17, 14, '#222'); one.vline(20, 13, 7, '#3fa85c'); one.px(15, 9, '#ffffff');
      one.vline(9, 6, 17, '#dff4ff'); one.vline(22, 6, 17, '#4b9cc9');
      return one.outline(P.outline);
    }
    case O_PIANO:
      if (back) {
        one.rect(3, 6, 26, 22, '#1c1c24'); one.rect(3, 6, 26, 3, '#3a3a4a'); one.rect(6, 11, 20, 13, '#26262f'); one.vline(16, 11, 13, '#1c1c24');
        one.rect(5, 26, 3, 3, '#1c1c24'); one.rect(24, 26, 3, 3, '#1c1c24');
      } else { // 옆면: 건반이 왼쪽으로 나와 있다
        one.rect(12, 6, 13, 22, '#1c1c24'); one.rect(12, 6, 13, 3, '#3a3a4a'); one.rect(19, 9, 6, 19, '#15151b');
        one.rect(6, 16, 7, 4, '#f6f1e4'); one.hline(6, 19, 7, '#b9b2a0'); one.rect(6, 16, 2, 2, '#1c1c24'); one.rect(10, 16, 2, 2, '#1c1c24'); one.rect(6, 20, 7, 3, '#2a2a36');
        one.rect(7, 23, 2, 6, '#1c1c24'); one.rect(13, 27, 3, 2, '#1c1c24'); one.rect(21, 27, 3, 2, '#1c1c24');
      }
      return one.outline(P.outline);
    case O_GOLD_STATUE:
      tall.rect(6, 52, 20, 9, '#8a8a8a'); tall.rect(6, 52, 20, 2, '#b5b5b5'); tall.rect(4, 59, 24, 3, '#6b6b6b');
      if (back) { // 뒷모습: 얼굴이 없고 낚싯대는 반대쪽 어깨 너머로
        tall.rect(12, 34, 8, 18, '#ffd84d'); tall.rect(11, 44, 4, 8, '#ffd84d'); tall.rect(17, 44, 4, 8, '#ffd84d'); tall.circle(16, 27, 6, '#ffd84d');
        tall.rect(9, 34, 3, 8, '#ffd84d'); tall.rect(8, 20, 2, 15, '#c9952a'); tall.rect(20, 36, 3, 9, '#ffd84d');
        tall.rect(6, 14, 8, 5, '#fff2a8'); tall.px(14, 16, '#fff2a8'); tall.px(5, 14, '#fff2a8'); tall.px(5, 18, '#fff2a8');
        tall.rect(18, 34, 2, 18, '#c9952a'); tall.rect(13, 23, 6, 2, '#c9952a');
      } else { // 옆모습: 왼쪽을 보고 낚싯대를 앞으로 든다
        tall.rect(13, 34, 6, 18, '#ffd84d'); tall.circle(15, 27, 6, '#ffd84d'); tall.px(8, 27, '#ffd84d'); tall.px(12, 26, '#c9952a');
        tall.rect(8, 36, 6, 3, '#ffd84d'); tall.rect(7, 18, 2, 20, '#c9952a'); tall.rect(2, 13, 8, 5, '#fff2a8'); tall.px(10, 15, '#fff2a8'); tall.px(4, 14, '#c9952a');
        tall.rect(13, 34, 2, 18, '#fff2a8'); tall.rect(17, 36, 2, 16, '#c9952a');
      }
      return tall.outline(P.outline);
    default: return null;
  }
}

function tree(b: PixelBuf, leaf: string, light: string, dark: string, round: boolean, spark = '#9be28a'): void {
  // 64 높이: 위 32px 캐노피, 아래 트렁크
  b.rect(13, 44, 6, 16, P.trunk); b.rect(16, 44, 3, 16, P.trunkDark);
  b.rect(10, 58, 12, 2, P.trunkDark);
  if (round) {
    b.circle(16, 26, 13, leaf);
    b.circle(10, 20, 7, light); b.circle(21, 18, 8, light);
    b.circle(20, 32, 8, dark);
    b.circle(11, 33, 6, dark);
    b.circle(9, 19, 3, spark);
  } else {
    for (let i = 0; i < 3; i++) {
      const top = 6 + i * 11, w = 10 + i * 6, y = top;
      for (let j = 0; j < 14; j++) {
        const ww = Math.floor((w * (j + 2)) / 14);
        b.hline(16 - ww / 2, y + j, ww, j < 10 ? leaf : dark);
      }
      b.hline(16 - w / 4, top + 3, w / 4, light);
    }
  }
}

// 계절 나무 (2026-11-19, 사용자 요청): 단풍(11/15~1/31)과 벚꽃(4~5월). 칸마다 빛깔을 조금씩 달리한다 (v: 칸에서 뽑은 수). 언제인지는 shared/season.ts
type SeasonLook = 'autumn' | 'blossom' | 'bloom';
type SeasonTree = readonly [leaf: string, light: string, dark: string, spark: string, bloom?: readonly [petal: string, center: string]]; // bloom: 가지 위에 얹을 작은 꽃송이 (꽃잎 · 가운데)
const SEASON_TREES: Record<SeasonLook, readonly SeasonTree[]> = {
  autumn: [['#d9482b', '#f2814f', '#a8321f', '#ffb38a'], ['#e8882c', '#f7b55a', '#b9611c', '#ffd89a'], ['#e2b83a', '#f6dd72', '#b08a24', '#fff0a8'], ['#c9612e', '#e58a52', '#964320', '#f7b98a']],
  blossom: [['#f7a9c9', '#ffd3e4', '#e07ba8', '#ffffff'], ['#fbc6da', '#ffe6ef', '#ea97b8', '#ffffff'], ['#f190b8', '#ffc0d9', '#d1659a', '#ffe9f2']],
  // 수상한 낚시터의 봄 (2026-12-24, 저장소 주인 요청: 벚꽃 말고 다른 꽃도 알록달록하게). 벚꽃 셋 사이에 다른 꽃나무가 섞인다
  bloom: [
    ['#f7a9c9', '#ffd3e4', '#e07ba8', '#ffffff'], ['#fbc6da', '#ffe6ef', '#ea97b8', '#ffffff'], ['#f190b8', '#ffc0d9', '#d1659a', '#ffe9f2'], // 벚꽃
    ['#ffd94a', '#fff0a0', '#e8b52e', '#fffbe0', ['#fffbe0', '#d99a1a']], // 개나리
    ['#bb95ea', '#e0ccfb', '#9670cc', '#f8f2ff', ['#f3e9ff', '#8a5fc4']], // 라일락
    ['#f5efe8', '#ffffff', '#dccdd0', '#ffffff', ['#f7bfd2', '#ffffff']], // 목련
    ['#e862b6', '#f89cd6', '#c4489c', '#ffe0f1', ['#ffd3ea', '#a8307c']], // 진달래
    ['#ffab95', '#ffd3c5', '#ea8a74', '#fff3ee', ['#fff3ee', '#e0604a']], // 복사꽃
    ['#a5da63', '#cff094', '#7fb947', '#f4ffdc', ['#ffffff', '#ff9cc0']], // 사과꽃 (연둣빛 새잎 사이로 핀 흰 꽃)
  ],
};
const BLOOMS: readonly (readonly [number, number])[] = [[16, 16], [24, 20], [7, 26], [15, 25], [24, 29], [12, 34], [19, 36]]; // 꽃송이의 자리
// 봄꽃 나무는 같은 꽃끼리 모여 있다: 세 칸쯤씩 한 무리가 같은 꽃이고(무리 셋에 하나는 벚꽃), 다른 꽃 무리에도 벚꽃이 군데군데 섞인다
export function bloomAt(x: number, y: number): number {
  const h = (a: number, b: number, s: number) => { let n = Math.imul(a + 17, 73856093) ^ Math.imul(b + 5, 19349663) ^ Math.imul(s, 83492791); n = Math.imul(n ^ (n >>> 13), 1274126177); return (n ^ (n >>> 16)) >>> 0; };
  const row = Math.floor(y / 3), group = h(Math.floor((x + (row % 2) * 2) / 3), row, 1) % 9, own = h(x, y, 2);
  return group < 3 || own % 4 === 0 ? own % 3 : group;
}
const seasonTreeCache = new Map<string, { cv: HTMLCanvasElement; h: number }>();
export function seasonTree(look: SeasonLook, v: number): { cv: HTMLCanvasElement; h: number } {
  const list = SEASON_TREES[look], k = ((v % list.length) + list.length) % list.length, key = look + k;
  let s = seasonTreeCache.get(key);
  if (!s) {
    const [leaf, light, dark, spark, bloom] = list[k];
    const b = new PixelBuf(TILE, TILE * 2);
    tree(b, leaf, light, dark, true, spark);
    if (bloom) for (const [x, y] of BLOOMS) { b.hline(x - 1, y, 3, bloom[0]); b.vline(x, y - 1, 3, bloom[0]); b.px(x, y, bloom[1]); }
    const o = b.outline(P.outline);
    s = { cv: o.toCanvas(), h: o.h };
    seasonTreeCache.set(key, s);
  }
  return s;
}

// 벽지 빛깔: 기본 벽 그림의 색을 이 빛깔 쪽으로 섞는다 (벽돌 줄눈·창문 모양은 그대로)
const WALLPAPER_TINT: readonly [string, number][] = [['#ff9ec4', 0.45], ['#7fe0c0', 0.45], ['#2b3a6b', 0.6]];
// ---- 저택의 사람들: 보이기만 한다. 캐릭터 그리기(sprites/human.ts)로 만든다 ----
const STAFF_LOOK: Record<number, HumanParams> = {
  [O_GUARD]: { kind: 'human', female: false, skin: '#e0a982', hair: 0, hairColor: '#1b1b1f', eye: '#222222', top: 4, topColor: '#22232b', topColor2: '#22232b', bottom: 0, bottomColor: '#22232b', shoe: '#111111', acc: 6, accColor: '#111111' },
  [O_SERVANT_L]: { kind: 'human', female: false, skin: '#f1c4a0', hair: 11, hairColor: '#9a9aa6', eye: '#222222', top: 4, topColor: '#2b2b33', topColor2: '#7f1d2c', bottom: 0, bottomColor: '#2b2b33', shoe: '#111111', acc: 0, accColor: '#ffffff' },
  [O_SERVANT_R]: { kind: 'human', female: true, skin: '#f8d7b8', hair: 5, hairColor: '#4a3324', eye: '#222222', top: 3, topColor: '#2b2b33', topColor2: '#ffffff', bottom: 2, bottomColor: '#2b2b33', shoe: '#111111', acc: 7, accColor: '#ffffff' },
};
const BOW_ANGLE = (40 * Math.PI) / 180, BOW_HIP = 25; // 인사: 허리(그림의 25번째 줄) 위를 이만큼 숙인다
// 동작 (서버와 무관하다: 화면마다 제 시계로 돈다). 집사·메이드는 3초마다 인사한다: 0.3초에 숙이고 1.6초 머문 뒤 0.3초에 일어나 0.8초 서 있는다.
// 경호원은 9초에 한 번씩 왼쪽·오른쪽을 본다 (두 사람이 같이 돌지 않게 선 자리로 때를 어긋나게 한다)
export const BOW_STEPS = 3, BOW_CYCLE_MS = 3000;
export function staffFrame(id: number, x: number, now: number): number {
  if (id === O_SERVANT_L || id === O_SERVANT_R) {
    const t = ((now % BOW_CYCLE_MS) + BOW_CYCLE_MS) % BOW_CYCLE_MS;
    return t < 300 ? 1 + Math.floor(t / 100) : t < 1900 ? BOW_STEPS : t < 2200 ? BOW_STEPS - 1 - Math.floor((t - 1900) / 100) : 0;
  }
  if (id === O_GUARD) { const t = (((now + x * 1700) % 9000) + 9000) % 9000; return t >= 5000 && t < 6200 ? 1 : t >= 7500 && t < 8700 ? 2 : 0; }
  return 0;
}
// frame: 집사·메이드는 숙인 정도 (0 서 있음 … BOW_STEPS 깊이 숙임), 경호원은 보는 쪽 (0 앞 · 1 왼쪽 · 2 오른쪽)
function staffSprite(id: number, frame: number): { cv: HTMLCanvasElement; h: number; dx?: number } {
  const p = STAFF_LOOK[id];
  const top = TILE * 2 - FRAME_H - 3;
  if (id === O_GUARD) {
    const body = drawHuman(p, frame ? 1 : 0, 0, 'none').autoShade(-0.16).outline(OUTLINE);
    const tall = new PixelBuf(TILE, TILE * 2); tall.blit(frame === 2 ? body.mirrorX() : body, 4, top);
    return { cv: tall.toCanvas(), h: tall.h };
  }
  // 집사·메이드: 길 쪽을 보고 선다 (왼쪽에 선 사람은 오른쪽을 본다). 다리는 그대로 두고 허리 위만 숙인다.
  // 그림 칸 단위로 돌려 붙이고 외곽선은 다 붙인 뒤에 한 번 두른다: 외곽선까지 그린 두 토막을 겹치면 허리가 끊겨 보인다 (시안에서 겪었다)
  const right = id === O_SERVANT_L;
  const raw = drawHuman(p, 1, 0, 'none').autoShade(-0.16);
  const src = right ? raw.mirrorX() : raw;
  const out = new PixelBuf(TILE * 2, TILE * 2);
  const ox = right ? 4 : TILE + 4;
  // 허리 줄에서 몸의 너비를 재서 그 가운데를 축으로 삼는다
  let xl = FRAME_W, xr = -1;
  for (let x = 0; x < FRAME_W; x++) if (src.get(x, BOW_HIP)) { xl = Math.min(xl, x); xr = Math.max(xr, x); }
  if (xr < 0) { xl = 8; xr = 15; }
  const cx = (xl + xr + 1) / 2, r = (xr - xl + 1) / 2, px0 = ox + cx, py0 = top + BOW_HIP;
  for (let y = BOW_HIP; y < FRAME_H; y++) for (let x = 0; x < FRAME_W; x++) { const c = src.get(x, y); if (c) out.px(ox + x, top + y, c); }
  // 허리 이음: 숙이면 등 쪽에 벌어지는 틈을 옷 빛깔의 둥근 마디로 메운다
  const cloth = src.get(Math.floor(cx), BOW_HIP - 1) || src.get(Math.floor(cx), BOW_HIP) || p.topColor;
  for (let Y = Math.floor(py0 - r); Y <= Math.ceil(py0 + r); Y++) for (let X = Math.floor(px0 - r); X <= Math.ceil(px0 + r); X++) {
    if ((X + 0.5 - px0) ** 2 + (Y + 0.5 - py0) ** 2 <= r * r) out.px(X, Y, cloth);
  }
  // 허리 위: 축을 중심으로 돌린 자리마다 원래 그림의 칸을 거꾸로 찾아 옮긴다 (빈 칸이 생기지 않는다)
  const th = (right ? 1 : -1) * BOW_ANGLE * (Math.max(0, Math.min(BOW_STEPS, frame)) / BOW_STEPS), cs = Math.cos(th), sn = Math.sin(th);
  for (let Y = 0; Y < out.h; Y++) for (let X = 0; X < out.w; X++) {
    const dx = X + 0.5 - px0, dy = Y + 0.5 - py0;
    const sx = cs * dx + sn * dy + cx, sy = -sn * dx + cs * dy + BOW_HIP;
    if (sy < 0 || sy >= BOW_HIP) continue;
    const c = src.get(Math.floor(sx), Math.floor(sy));
    if (c) out.px(X, Y, c);
  }
  const done = out.outline(OUTLINE);
  return { cv: done.toCanvas(), h: done.h, dx: right ? 0 : -TILE };
}
// 앞마당 전시대 위의 차 (가로 다섯 칸 · 두 칸 높이. 차는 가운데 네 칸쯤이고 양 끝은 여백): 옆에서 본 낮은 스포츠카, 앞이 왼쪽(길 쪽). 실제 차종을 닮지 않게 그린다 (공개 저장소)
function fillPoly(b: PixelBuf, pts: readonly (readonly [number, number])[], c: string): void {
  let y0 = Infinity, y1 = -Infinity;
  for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.ceil(y0); y <= Math.floor(y1); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [xa, ya] = pts[i], [xb, yb] = pts[(i + 1) % pts.length];
      if (ya === yb) continue;
      if ((y >= ya && y < yb) || (y >= yb && y < ya)) xs.push(xa + ((y - ya) / (yb - ya)) * (xb - xa));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) { const a = Math.round(xs[k]), e = Math.round(xs[k + 1]); b.rect(a, y, Math.max(1, e - a + 1), 1, c); }
  }
}
function seg(b: PixelBuf, x0: number, y0: number, x1: number, y1: number, c: string): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) b.px(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
}
let showCar: PixelBuf | null = null;
function showCarPart(i: number): PixelBuf {
  if (!showCar) {
    const b = new PixelBuf(TILE * 4, TILE * 2);
    const C = '#d8262c', CD = '#9c1a21', CL = '#f4675f', GL = '#16202f', TIRE = '#15161b', CARBON = '#2a2d38';
    // 차체: 낮은 코 → 보닛 → 앞유리 → 지붕 → 엔진 덮개 → 꼬리
    fillPoly(b, [[4, 52], [10, 49], [24, 46], [40, 44], [54, 35], [70, 33], [84, 35], [100, 41], [118, 42], [123, 44], [124, 54], [121, 59], [8, 59], [4, 56]], C);
    fillPoly(b, [[4, 54], [124, 53], [124, 54], [121, 59], [8, 59], [4, 56]], CD);          // 아래쪽 그늘
    seg(b, 11, 49, 24, 46, CL); seg(b, 24, 46, 40, 44, CL); seg(b, 55, 35, 70, 33, CL); seg(b, 70, 33, 83, 35, CL); seg(b, 100, 41, 118, 42, CL); // 윗면의 빛
    seg(b, 30, 51, 96, 50, CL);                                                             // 옆면의 선
    // 유리 (앞유리 + 옆 창)와 기둥
    fillPoly(b, [[44, 44], [56, 36], [70, 35], [82, 37], [91, 44]], GL);
    b.rect(67, 36, 2, 8, C);
    seg(b, 48, 42, 55, 37, '#6f93bd'); seg(b, 51, 42, 57, 38, '#3c5676'); seg(b, 72, 37, 79, 37, '#3c5676');
    // 문 · 옆 흡입구 · 등 · 앞뒤 아래 날
    b.vline(62, 45, 9, CD); b.rect(72, 46, 4, 1, CD);
    fillPoly(b, [[80, 47], [91, 45], [91, 54], [83, 53]], TIRE); seg(b, 80, 47, 91, 45, CD);
    fillPoly(b, [[7, 51], [19, 47], [21, 48], [9, 53]], '#fff6c4'); seg(b, 9, 52, 19, 48, '#ffd84d');
    b.rect(120, 45, 4, 2, '#ff6a5c'); b.rect(121, 47, 3, 1, '#7a0f15');
    b.rect(5, 56, 13, 2, TIRE); b.rect(110, 56, 12, 2, TIRE);
    // 뒷날개
    b.rect(108, 38, 17, 2, CARBON); b.hline(108, 38, 17, '#4a4f60'); b.rect(112, 40, 2, 2, CARBON); b.rect(120, 40, 2, 2, CARBON);
    // 바퀴: 차체 안쪽의 그늘(휠 하우스) → 타이어 → 휠
    for (const wx of [28, 98]) {
      for (let y = 42; y < 64; y++) for (let x = wx - 11; x <= wx + 11; x++) if (b.get(x, y) && (x - wx) ** 2 + (y - 54) ** 2 <= 110) b.px(x, y, '#3a0c10');
      b.circle(wx, 54, 8, TIRE); b.circle(wx, 54, 5, '#d5d8e0'); b.circle(wx, 54, 3, '#9a9eac'); b.circle(wx, 54, 1, '#4d5160');
      for (const [dx, dy] of [[0, -4], [4, -1], [2, 4], [-2, 4], [-4, -1]]) b.px(wx + dx, 54 + dy, '#9a9eac'); // 다섯 갈래 살
    }
    const car = b.outline(OUTLINE);
    showCar = new PixelBuf(TILE * 5, TILE * 2);
    showCar.ellipse(80, 62, 60, 2, '#c4c8d4');                                              // 전시대 위의 그림자
    showCar.blit(car, 16, 0);
  }
  const q = new PixelBuf(TILE, TILE * 2);
  for (let y = 0; y < q.h; y++) for (let x = 0; x < TILE; x++) q.data[y * TILE + x] = showCar.data[y * showCar.w + i * TILE + x];
  return q;
}

// ---- 저택 (집 4단계)의 벽·정면 ----
const M = {
  slate: '#4a4f63', slateLight: '#6c7290', slateDark: '#33374a', gold: '#e3b341', goldLight: '#fff2a8', goldDark: '#b8860b',
  wood: '#7a4a2a', woodLight: '#a06c3e', woodDark: '#573218', curtain: '#b23a48', curtainDark: '#8a2a36', curtainLight: '#d56a76',
  stone: '#ded7c8', stoneLight: '#f1ece1', stoneDark: '#beb5a3', stoneBase: '#978e7d', red: '#a3293a', redDark: '#7f1d2c', white: '#f7f3ea', whiteDark: '#d6cfbf',
};
// 벽 맨 위의 띠: 짙은 돌림띠 아래 금줄
function mansionCornice(b: PixelBuf): void {
  b.rect(0, 0, TILE, 7, M.slate); b.hline(0, 0, TILE, M.slateLight); b.hline(0, 6, TILE, M.slateDark);
  b.hline(0, 7, TILE, M.gold); b.hline(0, 8, TILE, M.goldDark);
}
// 방 안의 벽. k = 벽지(0 기본 · 1~3) * 3 + 종류(0 벽 · 1 옆 벽 · 2 창문 벽). 벽지는 벽면의 빛깔만 바꾼다 (띠·판벽·커튼은 그대로)
function mansionWall(k: number): PixelBuf {
  const n = Math.floor(k / 3), kind = k % 3, b = new PixelBuf(TILE, TILE);
  const face = n ? mix(P.wall, WALLPAPER_TINT[n - 1][0], WALLPAPER_TINT[n - 1][1]) : P.wall, stripe = shade(face, 0.1);
  b.rect(0, 0, TILE, TILE, face);
  if (kind === 1) {
    for (let x = 8; x < TILE; x += 8) b.vline(x, 0, TILE, stripe);
    b.rect(0, 0, 4, TILE, M.wood); b.rect(28, 0, 4, TILE, M.wood); b.vline(0, 0, TILE, M.woodDark); b.vline(31, 0, TILE, M.woodDark);
    b.vline(4, 0, TILE, M.gold); b.vline(27, 0, TILE, M.gold);
    return b;
  }
  for (let x = 4; x < TILE; x += 8) b.vline(x, 9, 12, stripe);
  mansionCornice(b);
  b.rect(0, 22, TILE, 10, M.wood); b.hline(0, 21, TILE, M.woodLight); b.hline(0, 22, TILE, M.woodDark); b.hline(0, 31, TILE, M.woodDark);
  for (const x of [2, 18]) { b.rect(x, 24, 12, 6, M.woodDark); b.rect(x + 1, 25, 10, 4, M.woodLight); b.rect(x + 2, 26, 8, 2, M.wood); }
  if (kind === 2) {
    b.rrect(9, 9, 13, 13, 3, M.woodDark); b.rrect(11, 11, 9, 9, 2, P.window); b.vline(15, 11, 9, M.woodDark); b.hline(11, 15, 9, M.woodDark); b.rect(12, 12, 2, 2, '#d8f0ff');
    for (const x of [5, 22]) { b.rect(x, 9, 4, 13, M.curtain); b.vline(x + 1, 9, 13, M.curtainLight); b.vline(x + 3, 9, 13, M.curtainDark); b.hline(x, 17, 4, M.gold); }
    b.rect(5, 9, 21, 2, M.curtain); for (let x = 5; x < 26; x++) if ((x - 5) % 4 !== 3) b.px(x, 11, M.curtainDark);
    b.hline(4, 9, 23, M.gold);
  }
  return b;
}
// 마당에서 보이는 정면 벽. kind: 0 돌벽 · 1 창(꽃 상자) · 2 문 옆 기둥(등)
function mansionFront(kind: number): PixelBuf {
  const b = new PixelBuf(TILE, TILE);
  b.rect(0, 0, TILE, TILE, M.stone);
  for (const y of [15, 21]) b.hline(0, y, TILE, M.stoneDark);
  for (const x of [10, 26]) { b.vline(x, 9, 6, M.stoneDark); b.vline(x, 22, 4, M.stoneDark); }
  for (const x of [2, 18]) b.vline(x, 16, 5, M.stoneDark);
  b.rect(0, 27, TILE, 5, M.stoneBase); b.hline(0, 26, TILE, M.stoneLight); b.hline(0, 27, TILE, shade(M.stoneBase, -0.2));
  mansionCornice(b);
  if (kind === 1) {
    b.rrect(9, 10, 13, 13, 3, M.white); b.rrect(11, 12, 9, 9, 2, P.window); b.vline(15, 12, 9, M.white); b.hline(11, 16, 9, M.white); b.rect(12, 13, 2, 2, '#d8f0ff');
    b.rect(8, 22, 15, 4, M.wood); b.hline(8, 22, 15, M.woodLight);
    for (let i = 0; i < 5; i++) { b.px(9 + i * 3, 21, '#4ca34c'); b.px(10 + i * 3, 21, i % 2 ? P.flower1 : P.flower2); b.px(10 + i * 3, 20, i % 2 ? P.flower1 : P.flower2); b.px(11 + i * 3, 21, '#4ca34c'); }
  }
  if (kind === 2) {
    b.rect(10, 9, 12, 23, M.white); b.vline(10, 9, 23, '#ffffff'); b.rect(19, 9, 3, 23, M.whiteDark); b.vline(14, 13, 14, M.whiteDark); b.vline(17, 13, 14, M.whiteDark);
    b.rect(8, 9, 16, 3, M.white); b.hline(8, 11, 16, M.whiteDark); b.rect(8, 28, 16, 4, M.white); b.hline(8, 28, 16, M.whiteDark);
    b.rect(13, 15, 6, 8, P.lampPost); b.rect(14, 16, 4, 6, P.lampGlow); b.px(15, 17, '#fff6c4'); b.rect(14, 14, 4, 1, P.lampPost); b.rect(15, 13, 2, 1, M.gold);
  }
  return b;
}

function drawObject(id: number): PixelBuf | null {
  if (id >= MANSION_WALL_BASE && id < MANSION_WALL_BASE + (WALLPAPER_COUNT + 1) * 3) return mansionWall(id - MANSION_WALL_BASE);
  if (id === O_MFRONT || id === O_MFRONT_WIN || id === O_MFRONT_PILLAR) return mansionFront(id - O_MFRONT);
  if (id >= O_SHOWCAR && id < O_SHOWCAR + SHOWCAR_W) return showCarPart(id - O_SHOWCAR);
  if (id >= WALLPAPER_BASE && id < WALLPAPER_BASE + WALLPAPER_COUNT * 3) {
    const k = id - WALLPAPER_BASE, base = drawObject([O.WALL, O.WALL_SIDE, O.WALL_WINDOW][k % 3]);
    if (!base) return null;
    const [tint, amt] = WALLPAPER_TINT[Math.floor(k / 3)];
    base.data = base.data.map((c) => (c ? mix(c, tint, amt) : c));
    return base;
  }
  const tall = new PixelBuf(TILE, TILE * 2);
  const one = new PixelBuf(TILE, TILE);
  const rnd = seededRandom('obj' + id);
  switch (id) {
    case O.TREE: tree(tall, P.leaf, P.leafLight, P.leafDark, true); return tall.outline(P.outline);
    case O.PINE: tree(tall, P.pine, P.pineLight, P.pineDark, false); return tall.outline(P.outline);
    case O_XMAS_TREE: // 꼬마 트리 (크리스마스 한정 가구): 화분에 심은 작은 소나무. 전구와 별은 render.ts 가 얹는다 (자리: XMAS_MINI_BULBS)
      tall.rect(15, 49, 3, 4, P.trunk);
      tall.rect(10, 52, 12, 2, P.pot); tall.rect(11, 54, 10, 6, P.pot); tall.rect(11, 58, 10, 2, P.potDark); tall.vline(20, 54, 4, P.potDark);
      for (let i = 0; i < 3; i++) {
        const top = 21 + i * 9, w = 10 + i * 5;
        for (let j = 0; j < 12; j++) { const ww = Math.max(2, Math.floor((w * (j + 2)) / 12)); tall.hline(16 - ww / 2, top + j, ww, j < 9 ? P.pine : P.pineDark); }
        tall.hline(16 - w / 4, top + 3, w / 4, P.pineLight);
      }
      return tall.outline(P.outline);
    case O.WALL:
      one.rect(0, 0, TILE, TILE, P.wall);
      for (let y = 8; y < TILE; y += 8) { one.hline(0, y, TILE, P.wallDark); const off = (y / 8) % 2 ? 8 : 0; for (let x = off; x < TILE; x += 16) one.vline(x, y, 8, P.wallDark); }
      one.rect(0, 0, TILE, 8, P.wallTop); one.hline(0, 7, TILE, P.wallTopDark); one.hline(0, 0, TILE, '#d9705a');
      return one;
    case O.WALL_SIDE:
      one.rect(0, 0, TILE, TILE, P.wall);
      for (let y = 0; y < TILE; y += 8) { one.hline(0, y, TILE, P.wallDark); const off = (y / 8) % 2 ? 8 : 0; for (let x = off; x < TILE; x += 16) one.vline(x, y, 8, P.wallDark); }
      one.vline(0, 0, TILE, P.wallTopDark); one.vline(TILE - 1, 0, TILE, P.wallTopDark);
      return one;
    case O.WALL_WINDOW:
      one.rect(0, 0, TILE, TILE, P.wall);
      for (let y = 8; y < TILE; y += 8) one.hline(0, y, TILE, P.wallDark);
      one.rect(0, 0, TILE, 8, P.wallTop); one.hline(0, 7, TILE, P.wallTopDark); one.hline(0, 0, TILE, '#d9705a');
      one.rect(8, 11, 16, 14, P.windowFrame); one.rect(10, 13, 12, 10, P.window); one.vline(16, 13, 10, P.windowFrame); one.hline(10, 18, 12, P.windowFrame);
      one.rect(11, 14, 3, 2, '#d8f0ff');
      return one;
    case O.FENCE:
      one.rect(2, 10, 28, 3, P.fence); one.rect(2, 20, 28, 3, P.fence);
      for (const x of [4, 15, 26]) { one.rect(x, 6, 3, 22, P.fence); one.rect(x + 1, 6, 1, 22, P.fenceDark); one.px(x + 1, 5, P.fence); }
      return one.outline(P.outline);
    case O.HEDGE:
      one.rect(1, 6, 30, 24, P.hedge);
      one.rrect(1, 4, 30, 22, 4, P.hedge);
      for (let i = 0; i < 12; i++) one.rect(2 + Math.floor(rnd() * 27), 6 + Math.floor(rnd() * 20), 2, 2, i % 2 ? P.hedgeDark : P.bushLight);
      one.rect(1, 26, 30, 4, P.hedgeDark);
      return one.outline(P.outline);
    case O.BUSH:
      one.circle(16, 20, 10, P.bush); one.circle(10, 18, 6, P.bushLight); one.circle(22, 17, 6, P.bushLight); one.circle(16, 25, 7, P.bushDark);
      one.px(12, 15, '#a6e0a6'); one.px(20, 14, '#a6e0a6');
      return one.outline(P.outline);
    case O.BENCH:
      one.rect(3, 10, 26, 4, P.benchWood); one.rect(3, 16, 26, 5, P.benchWood); one.rect(3, 20, 26, 1, P.benchDark);
      one.rect(5, 21, 3, 6, P.metal); one.rect(24, 21, 3, 6, P.metal); one.rect(5, 14, 2, 2, P.metal); one.rect(25, 14, 2, 2, P.metal);
      return one.outline(P.outline);
    case O.TABLE:
      one.rect(3, 8, 26, 14, P.tableTop); one.rect(3, 20, 26, 3, P.table); one.rect(5, 23, 4, 6, P.table); one.rect(23, 23, 4, 6, P.table);
      one.rect(12, 11, 8, 6, '#fff'); one.rect(13, 12, 6, 4, '#ffd27f');
      return one.outline(P.outline);
    case O.TABLE_ROUND:
      one.ellipse(16, 14, 12, 7, P.tableTop); one.ellipse(16, 17, 12, 7, P.table); one.ellipse(16, 14, 12, 7, P.tableTop);
      one.rect(14, 20, 4, 8, P.table); one.rect(10, 27, 12, 2, P.table);
      one.rect(13, 11, 6, 5, '#fff'); one.rect(14, 12, 4, 3, '#6b3f1d');
      return one.outline(P.outline);
    case O.CHAIR:
      one.rect(8, 6, 16, 10, P.chair); one.rect(8, 16, 16, 7, shade(P.chair, 0.15)); one.rect(9, 23, 3, 5, P.chair); one.rect(20, 23, 3, 5, P.chair);
      one.rect(10, 8, 12, 6, shade(P.chair, -0.2));
      return one.outline(P.outline);
    case O.SOFA:
      one.rect(2, 8, 28, 18, P.sofa); one.rect(2, 8, 28, 6, P.sofaDark); one.rect(2, 14, 4, 12, P.sofaDark); one.rect(26, 14, 4, 12, P.sofaDark);
      one.rect(6, 16, 20, 8, shade(P.sofa, 0.12)); one.rect(4, 26, 24, 2, '#3a4b7a');
      return one.outline(P.outline);
    case O.COFFEE:
      one.rect(6, 4, 20, 26, P.coffee); one.rect(8, 6, 16, 6, P.coffeeLight); one.rect(10, 14, 12, 5, '#222');
      one.rect(13, 20, 6, 6, '#fff'); one.rect(14, 21, 4, 3, '#7a4a1e'); one.rect(9, 7, 4, 3, P.coffeeRed); one.px(22, 8, '#6f6');
      return one.outline(P.outline);
    case O.VENDING:
      tall.rect(4, 8, 24, 54, P.vending); tall.rect(6, 12, 20, 28, P.vendingGlass); tall.rect(8, 16, 4, 6, '#ff7'); tall.rect(14, 16, 4, 6, '#7ff'); tall.rect(20, 16, 4, 6, '#f7f');
      tall.rect(8, 26, 4, 6, '#7f7'); tall.rect(14, 26, 4, 6, '#fa7'); tall.rect(20, 26, 4, 6, '#77f');
      tall.rect(6, 44, 20, 8, P.vendingDark); tall.rect(8, 46, 16, 4, '#333');
      tall.rect(22, 12, 2, 20, P.vendingDark);
      return tall.outline(P.outline);
    case O.ARCADE:
      // 아케이드 캐비닛: 남색 몸통, 빨간 상단, 녹색 화면에 두더지 구멍 3개, 조이스틱과 버튼
      tall.rect(4, 6, 24, 56, '#1f2d6b'); tall.rect(4, 6, 24, 8, '#d1343b'); tall.rect(7, 8, 18, 4, '#ffd84d');
      tall.rect(7, 17, 18, 15, '#0b3d1f'); tall.rect(9, 19, 14, 11, '#2e9e4f');
      tall.rect(10, 26, 3, 2, '#3b2411'); tall.rect(15, 26, 3, 2, '#3b2411'); tall.rect(20, 26, 3, 2, '#3b2411'); tall.rect(15, 23, 3, 3, '#a26a3a');
      tall.rect(6, 35, 20, 7, '#2c3f8f'); tall.rect(9, 37, 3, 3, '#ff6b6b'); tall.rect(14, 37, 3, 3, '#ffd84d'); tall.rect(19, 36, 2, 5, '#222'); tall.rect(18, 34, 4, 3, '#ff6b6b');
      tall.rect(6, 46, 20, 12, '#15215a'); tall.rect(9, 50, 14, 3, '#0b1340');
      return tall.outline(P.outline);
    case O.BOOKSHELF:
      tall.rect(2, 4, 28, 58, P.shelf);
      for (let s = 0; s < 3; s++) {
        const y = 8 + s * 18;
        tall.rect(4, y, 24, 14, '#4a3321');
        let x = 5;
        while (x < 26) { const w = 2 + Math.floor(rnd() * 3); const c = [P.book1, P.book2, P.book3, P.book4][Math.floor(rnd() * 4)]; tall.rect(x, y + 2 + Math.floor(rnd() * 3), w, 12, c); x += w + 1; }
        tall.hline(2, y + 14, 28, shade(P.shelf, -0.25));
      }
      return tall.outline(P.outline);
    case O.COUNTER:
      one.rect(1, 6, 30, 22, P.counter); one.rect(1, 6, 30, 6, P.counterTop); one.rect(1, 11, 30, 1, shade(P.counterTop, -0.2));
      one.rect(6, 16, 6, 8, shade(P.counter, -0.2)); one.rect(20, 16, 6, 8, shade(P.counter, -0.2));
      return one.outline(P.outline);
    case O.BOARD_L:
    case O.BOARD_R: {
      const isL = id === O.BOARD_L;
      tall.rect(isL ? 2 : 0, 12, isL ? 30 : 30, 36, P.board);
      tall.rect(isL ? 5 : 0, 15, isL ? 27 : 27, 30, '#4b7a4b');
      const papers = isL ? [[7, 18, 10, 12], [19, 20, 9, 10], [9, 32, 12, 9]] : [[3, 17, 11, 10], [16, 19, 9, 13], [5, 31, 10, 10]];
      for (const [x, y, w, h] of papers) { tall.rect(x, y, w, h, P.boardPaper); tall.px(x + Math.floor(w / 2), y, P.boardPin); for (let l = 2; l < h - 1; l += 3) tall.hline(x + 1, y + l, w - 3, '#bbb'); }
      tall.rect(isL ? 6 : 24, 48, 4, 14, P.signDark);
      if (isL) tall.rect(2, 12, 30, 3, shade(P.board, 0.2)); else tall.rect(0, 12, 30, 3, shade(P.board, 0.2));
      return tall.outline(P.outline);
    }
    case O.LAMP:
      tall.rect(14, 20, 4, 40, P.lampPost); tall.rect(10, 58, 12, 4, P.lampPost);
      tall.rect(10, 8, 12, 12, P.lampGlow); tall.rect(8, 6, 16, 3, P.lampPost); tall.rect(12, 20, 8, 2, P.lampPost); tall.rect(12, 10, 4, 4, '#fff6c4');
      return tall.outline(P.outline);
    case O.SIGN:
      tall.rect(14, 40, 4, 22, P.signDark); tall.rect(4, 22, 24, 18, P.sign); tall.rect(6, 24, 20, 14, shade(P.sign, 0.25));
      tall.hline(8, 28, 16, P.signDark); tall.hline(8, 32, 12, P.signDark);
      return tall.outline(P.outline);
    case O.POT:
      one.rect(9, 14, 14, 14, P.pot); one.rect(7, 12, 18, 4, P.pot); one.rect(9, 24, 14, 4, P.potDark);
      one.circle(16, 9, 7, P.bush); one.circle(12, 7, 4, P.bushLight); one.px(19, 5, '#ff7eb3'); one.px(13, 11, '#ffd84d');
      return one.outline(P.outline);
    case O.PLANT:
      one.rect(11, 20, 10, 9, P.plantPot); one.rect(10, 19, 12, 2, shade(P.plantPot, 0.2));
      for (const [x, y] of [[16, 10], [10, 13], [22, 13], [13, 6], [20, 6]]) one.ellipse(x, y, 3, 5, P.plant);
      one.rect(15, 12, 2, 8, '#2f7a2f');
      return one.outline(P.outline);
    case O.ROCK:
      one.ellipse(16, 20, 11, 7, P.rock); one.ellipse(13, 17, 6, 4, shade(P.rock, 0.2)); one.ellipse(18, 23, 8, 3, P.rockDark);
      return one.outline(P.outline);
    // ---- 고급 가구 (2026-11-18) ----
    case O_FIREPLACE:
      // 벽난로: 벽돌 틀 안에서 불이 탄다
      one.rect(3, 4, 26, 25, '#a8503c'); one.rect(3, 4, 26, 3, '#7a3526'); one.rect(1, 2, 30, 3, '#d9c7a0');
      for (let y = 9; y < 28; y += 5) one.hline(3, y, 26, '#7a3526');
      one.rect(8, 12, 16, 15, '#241512'); one.rect(10, 20, 12, 7, '#ff7b2e'); one.rect(12, 17, 8, 9, '#ffb84d'); one.rect(14, 21, 4, 5, '#fff2a8'); one.px(11, 18, '#ff7b2e'); one.px(20, 17, '#ff7b2e');
      one.rect(8, 27, 16, 2, '#5a3a22');
      return one.outline(P.outline);
    case O_AQUARIUM:
      // 어항: 받침 위 유리 수조에 물고기 두 마리
      one.rect(4, 22, 24, 7, P.benchDark); one.rect(4, 22, 24, 2, P.benchWood);
      one.rect(4, 6, 24, 17, '#6fc3ec'); one.rect(4, 6, 24, 3, '#b9e6fb'); one.rect(4, 20, 24, 3, '#e8d9a0');
      one.rect(9, 12, 5, 3, '#ff8a3c'); one.px(8, 13, '#ff8a3c'); one.px(13, 13, '#222'); one.rect(18, 15, 5, 3, '#ffd84d'); one.px(23, 16, '#ffd84d'); one.px(19, 16, '#222');
      one.vline(24, 13, 7, '#3fa85c'); one.vline(7, 15, 5, '#3fa85c'); one.px(12, 9, '#ffffff'); one.px(20, 11, '#ffffff');
      one.vline(4, 6, 17, '#dff4ff'); one.vline(27, 6, 17, '#4b9cc9');
      return one.outline(P.outline);
    case O_PIANO:
      // 피아노: 검은 몸체, 흰 건반
      one.rect(3, 6, 26, 22, '#1c1c24'); one.rect(3, 6, 26, 3, '#3a3a4a'); one.rect(5, 10, 22, 6, '#2a2a36');
      one.rect(4, 17, 24, 6, '#f6f1e4'); for (let x = 6; x < 28; x += 3) one.vline(x, 17, 6, '#b9b2a0');
      for (const x of [5, 8, 14, 17, 20, 26]) one.rect(x, 17, 2, 4, '#1c1c24');
      one.rect(5, 26, 3, 3, '#1c1c24'); one.rect(24, 26, 3, 3, '#1c1c24'); one.rect(13, 11, 6, 3, '#e8c15a');
      return one.outline(P.outline);
    case O_TV:
      // 텔레비전: 낮은 장 위의 화면
      one.rect(5, 22, 22, 7, P.benchDark); one.rect(5, 22, 22, 2, P.benchWood); one.rect(13, 19, 6, 3, '#333');
      one.rect(3, 5, 26, 15, '#22222a'); one.rect(5, 7, 22, 11, '#3d7bd9'); one.rect(5, 7, 22, 4, '#7fb7f2'); one.rect(8, 13, 6, 5, '#5fc45f'); one.rect(18, 11, 5, 7, '#ffd84d'); one.px(25, 18, '#e74c3c');
      return one.outline(P.outline);
    case O_GOLD_VASE:
      // 황금 화분: 금빛 항아리에 붉은 꽃
      one.circle(12, 8, 3, '#e74c3c'); one.circle(19, 6, 3, '#ff7eb3'); one.circle(16, 10, 3, '#ffd84d'); one.vline(15, 11, 5, '#3e9b3e'); one.vline(12, 10, 5, '#3e9b3e'); one.vline(19, 9, 6, '#3e9b3e');
      one.rect(10, 14, 12, 3, '#fff2a8'); one.rect(8, 17, 16, 10, '#ffd84d'); one.rect(10, 27, 12, 2, '#c9952a'); one.rect(8, 17, 3, 10, '#fff2a8'); one.rect(21, 17, 3, 10, '#c9952a'); one.rect(13, 20, 6, 3, '#c9952a');
      return one.outline(P.outline);
    case O_GOLD_STATUE:
      // 황금 동상: 받침 위에 물고기를 든 낚시꾼 (두 칸 높이)
      tall.rect(6, 52, 20, 9, '#8a8a8a'); tall.rect(6, 52, 20, 2, '#b5b5b5'); tall.rect(4, 59, 24, 3, '#6b6b6b');
      tall.rect(12, 34, 8, 18, '#ffd84d'); tall.rect(11, 44, 4, 8, '#ffd84d'); tall.rect(17, 44, 4, 8, '#ffd84d'); tall.circle(16, 27, 6, '#ffd84d');
      tall.rect(20, 34, 3, 8, '#ffd84d'); tall.rect(22, 20, 2, 15, '#c9952a'); tall.rect(9, 36, 3, 9, '#ffd84d');
      tall.rect(18, 14, 8, 5, '#fff2a8'); tall.px(17, 16, '#fff2a8'); tall.px(26, 14, '#fff2a8'); tall.px(26, 18, '#fff2a8'); tall.px(20, 15, '#c9952a');
      tall.rect(12, 34, 2, 18, '#fff2a8'); tall.rect(18, 36, 2, 16, '#c9952a'); tall.px(14, 26, '#c9952a'); tall.px(18, 26, '#c9952a');
      return tall.outline(P.outline);
    case O_SPEAKER:
      // 스피커 (클럽): 검은 통에 큰 울림판 둘
      tall.rect(5, 10, 22, 52, '#17171d'); tall.rect(5, 10, 22, 3, '#2c2c38'); tall.rect(5, 10, 2, 52, '#2c2c38');
      tall.circle(16, 24, 7, '#33333f'); tall.circle(16, 24, 4, '#0c0c10'); tall.circle(16, 24, 1, '#55556a');
      tall.circle(16, 46, 9, '#33333f'); tall.circle(16, 46, 6, '#0c0c10'); tall.circle(16, 46, 2, '#55556a');
      tall.px(8, 14, '#ff5ce1'); tall.px(24, 14, '#5cf2ff');
      return tall.outline(P.outline);
    case O_ARCADE_ZOO:
      // 동물원 탈출 오락기: 주황 몸통, 초록 상단, 하늘빛 화면에 동물 얼굴(곰), 조이스틱과 버튼 (두더지 오락기와 같은 틀에 빛깔만 다르게)
      tall.rect(4, 6, 24, 56, '#e07a2c'); tall.rect(4, 6, 24, 8, '#3f9b4a'); tall.rect(7, 8, 18, 4, '#fff2a8');
      tall.rect(7, 17, 18, 15, '#1d4a66'); tall.rect(9, 19, 14, 11, '#8fd3ff');
      tall.circle(16, 25, 4, '#a26a3a'); tall.rect(12, 20, 2, 2, '#a26a3a'); tall.rect(18, 20, 2, 2, '#a26a3a'); tall.px(14, 24, '#222'); tall.px(17, 24, '#222'); tall.rect(15, 26, 2, 1, '#f4d7b0'); tall.px(15, 27, '#222');
      tall.rect(6, 35, 20, 7, '#f2a654'); tall.rect(9, 37, 3, 3, '#5cc8ff'); tall.rect(14, 37, 3, 3, '#ffd84d'); tall.rect(19, 36, 2, 5, '#222'); tall.rect(18, 34, 4, 3, '#3f9b4a');
      tall.rect(6, 46, 20, 12, '#b85e1c'); tall.rect(9, 50, 14, 3, '#8a4412');
      return tall.outline(P.outline);
    case O_DJ:
      // 디제이 탁자 (클럽): 턴테이블 둘과 불빛
      one.rect(1, 10, 30, 19, '#2a2238'); one.rect(1, 10, 30, 3, '#463a5e'); one.rect(1, 26, 30, 3, '#1a1524');
      one.circle(9, 9, 6, '#111118'); one.circle(9, 9, 2, '#ff5ce1'); one.circle(23, 9, 6, '#111118'); one.circle(23, 9, 2, '#5cf2ff');
      for (let x = 4; x < 28; x += 4) one.rect(x, 17, 2, 5, ['#ff5ce1', '#5cf2ff', '#ffd84d', '#8fd45a'][(x / 4) % 4]);
      return one.outline(P.outline);
    case O_BED:
      // 침대 (집 안): 나무 틀, 흰 베개, 붉은 이불
      one.rect(3, 5, 26, 24, P.benchDark); one.rect(5, 7, 22, 20, '#f4ead2'); one.rect(8, 8, 16, 6, '#ffffff'); one.rect(8, 13, 16, 1, '#d8d0bc');
      one.rect(5, 16, 22, 11, '#d9655a'); one.rect(5, 16, 22, 2, '#f0a59c'); one.rect(5, 24, 22, 3, '#b84d44');
      return one.outline(P.outline);
    case O_CHEST:
      // 창고 상자 (집 안): 물고기 꼬리가 삐져나온 나무 궤짝
      one.rect(10, 6, 5, 6, '#7fb7e6'); one.rect(8, 4, 3, 4, '#5a9bd4'); one.rect(13, 4, 3, 4, '#5a9bd4'); one.rect(18, 8, 4, 4, '#f2a35e');
      one.rect(4, 11, 24, 17, P.benchWood); one.rect(4, 11, 24, 4, P.benchDark); one.rect(4, 20, 24, 2, P.benchDark); one.rect(4, 26, 24, 2, P.benchDark);
      one.rect(14, 15, 4, 6, '#e8c15a'); one.px(15, 18, '#8a6a1e'); one.px(16, 18, '#8a6a1e');
      return one.outline(P.outline);
    // ---- 수상한 낚시터의 건드리면 벌칙인 것 (2026-12-24, shared/pond.ts). 뒤엣것은 당한 뒤의 모습 ----
    case O_GOLD_AXE: case O_GOLD_AXE_GONE: {
      // 그루터기에 박아 둔 산신령의 금도끼 (옛날이야기). 훔쳐 가면 도끼 자국과 금가루만 남는다
      one.ellipse(15, 26, 10, 3, P.stumpDark); one.rect(5, 20, 21, 6, P.stump); one.rect(20, 21, 6, 5, P.stumpDark); one.ellipse(15, 20, 10, 4, P.stumpRing); one.ellipse(15, 20, 7, 2, P.stump); one.ellipse(15, 20, 4, 1, P.stumpRing);
      if (id === O_GOLD_AXE) {
        for (let i = 0; i < 13; i++) { const y = 10 - Math.round(i * 0.7); one.px(15 + i, y, '#a86f3c'); one.px(15 + i, y + 1, P.trunk); one.px(15 + i, y + 2, P.trunkDark); } // 자루
        const head: readonly (readonly [number, number])[] = [[13, 16], [12, 17], [12, 18], [11, 18], [11, 17], [10, 16], [10, 15], [9, 15], [8, 15], [7, 15], [6, 16], [5, 16]]; // 날 (y 7 부터 한 줄씩. 아래로 벌어진다)
        head.forEach(([x0, x1], i) => { const y = 7 + i; one.hline(x0, y, x1 - x0 + 1, '#ffd84d'); one.rect(x1 - 1, y, 2, 1, '#d99a1e'); one.px(x0, y, '#fff6c2'); if (i >= 4) one.px(x0 + 1, y, '#fff2a8'); });
        one.hline(6, 18, 9, '#fff6c2');
      } else one.hline(8, 20, 8, '#4a2f16');
      one.hline(6, 19, 10, '#4a2f16'); // 도끼가 박힌 자국
      const r = one.outline(P.outline);
      const glints: readonly (readonly [number, number])[] = id === O_GOLD_AXE ? [[3, 11], [22, 12], [20, 2]] : [];
      for (const [x, y] of glints) { r.hline(x - 1, y, 3, '#ffe88a'); r.vline(x, y - 1, 3, '#ffe88a'); r.px(x, y, '#ffffff'); } // 반짝임 (외곽선을 두르지 않는다)
      if (id === O_GOLD_AXE_GONE) for (const [x, y] of [[10, 18], [17, 21], [20, 18], [12, 22], [27, 28], [3, 28]]) r.px(x, y, '#ffd84d');
      return r;
    }
    case O_MELON: case O_MELON_PICKED:
      // 옆으로 누운 둥근 수박과 잘라 놓은 한 조각. 서리당하면 덩굴과 먹고 버린 껍질만 남는다
      one.hline(2, 27, 10, '#3f7a2f'); one.hline(1, 26, 5, '#3f7a2f');
      if (id === O_MELON) {
        const skin = '#56b558';
        one.ellipse(14, 16, 12, 10, skin);
        for (let k = -2; k <= 2; k++) for (let y = 6; y <= 26; y++) { // 둥글게 휜 지그재그 줄무늬
          const x = Math.round(14 + k * 5.2 * Math.sqrt(Math.max(0, 1 - ((y - 16) / 10.5) ** 2))) + (y % 4 < 2 ? 0 : 1);
          for (const q of [x, x + 1]) if (one.get(q, y) === skin) one.px(q, y, '#1b5428');
        }
        one.ellipse(9, 10, 2, 1, '#b9e8b0'); one.rect(13, 4, 2, 3, '#7a8f3c'); one.rect(15, 3, 3, 1, '#7a8f3c');
        for (let i = 0; i < 9; i++) one.hline(24 - Math.floor(i * 0.75), 19 + i, 1 + Math.floor(i * 1.5), '#ee4b52'); // 빨간 속살
        one.rect(18, 28, 13, 1, '#e8f7d8'); one.rect(18, 29, 13, 1, '#2f8a3c');
        for (const [x, y] of [[24, 23], [22, 26], [26, 26]]) one.px(x, y, '#1a1a1a');
      } else {
        for (let i = 0; i < 4; i++) one.hline(12 + i, 23 + i, 13 - i * 2, i < 1 ? '#f2a0a0' : i < 2 ? '#e8f7d8' : '#2f8a3c'); // 먹고 버린 껍질
        one.px(9, 24, '#1a1a1a'); one.px(27, 26, '#1a1a1a'); one.px(24, 28, '#1a1a1a');
      }
      for (const [x, y] of [[4, 25], [7, 28]]) { one.circle(x, y, 3, P.bush); one.px(x - 1, y - 1, P.bushLight); one.px(x, y - 1, P.bushLight); }
      return one.outline(P.outline);
    case O_SCARECROW: case O_SCARECROW_BARE: {
      // 허수아비. 옷을 빼앗기면 나무 막대만 남아 얼굴을 붉힌다
      const bare = id === O_SCARECROW_BARE, face = '#ecd9a8', straw = '#e6c766', shirt = '#b8483f', dark = '#8a322c';
      tall.rect(15, 24, 3, 37, P.trunk); tall.vline(17, 24, 37, P.trunkDark); tall.rect(3, 33, 26, 3, P.trunk); tall.hline(3, 35, 26, P.trunkDark);
      for (const x of [1, 2, 29, 30]) { tall.vline(x, 32, 5, straw); }
      if (!bare) {
        tall.rect(9, 31, 14, 17, shirt); tall.rect(4, 31, 6, 7, shirt); tall.rect(22, 31, 6, 7, shirt);
        for (const y of [34, 39, 44]) tall.hline(9, y, 14, dark); for (const x of [12, 19]) tall.vline(x, 31, 17, dark);
        tall.rect(10, 40, 4, 4, '#f0c070'); tall.rect(9, 48, 14, 2, straw); for (const x of [10, 13, 16, 19, 22]) tall.vline(x, 49, 3, straw);
        tall.rect(12, 28, 8, 3, '#4a78c0');
      }
      tall.circle(16, 22, 7, face);
      if (bare) { tall.rect(12, 20, 2, 3, '#222222'); tall.rect(19, 20, 2, 3, '#222222'); tall.rect(15, 25, 3, 2, '#222222'); tall.rect(10, 24, 2, 1, '#ff8a7a'); tall.rect(21, 24, 2, 1, '#ff8a7a'); for (const x of [13, 16, 19]) tall.vline(x, 13, 3, straw); }
      else {
        tall.rect(12, 21, 2, 2, '#222222'); tall.rect(19, 21, 2, 2, '#222222'); tall.hline(13, 26, 7, '#8a5a2e'); for (const x of [14, 16, 18]) tall.px(x, 25, '#8a5a2e');
        tall.ellipse(16, 16, 12, 2, '#d9b45a'); tall.rect(11, 8, 11, 8, '#d9b45a'); tall.rect(11, 13, 11, 2, dark); tall.hline(12, 8, 9, '#f0d48a');
      }
      return tall.outline(P.outline);
    }
    case O.STUMP:
      one.ellipse(16, 14, 11, 6, P.stumpRing); one.rect(5, 14, 22, 10, P.stump); one.ellipse(16, 24, 11, 4, P.stumpDark); one.ellipse(16, 14, 11, 6, P.stumpRing);
      one.ellipse(16, 14, 7, 3, P.stump); one.ellipse(16, 14, 3, 1, P.stumpRing);
      return one.outline(P.outline);
    case O.FOUNTAIN_TL: case O.FOUNTAIN_TR: case O.FOUNTAIN_BL: case O.FOUNTAIN_BR: {
      const b = new PixelBuf(64, 64);
      b.circle(32, 32, 30, P.fountain); b.circle(32, 32, 25, P.fountainDark); b.circle(32, 32, 22, P.water);
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; b.px(32 + Math.cos(a) * 15, 32 + Math.sin(a) * 15, P.waterLight); }
      b.circle(32, 32, 7, P.fountain); b.circle(32, 32, 4, P.fountainDark); b.rect(30, 14, 4, 18, P.fountain); b.circle(32, 12, 5, P.waterLight); b.px(28, 10, '#fff'); b.px(36, 11, '#fff');
      const ob = b.outline(P.outline);
      const ox = id === O.FOUNTAIN_TR || id === O.FOUNTAIN_BR ? 32 : 0;
      const oy = id === O.FOUNTAIN_BL || id === O.FOUNTAIN_BR ? 32 : 0;
      const q = new PixelBuf(TILE, TILE);
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) q.data[y * TILE + x] = ob.data[(oy + y) * 64 + ox + x];
      return q;
    }
    case O_MDOOR:
      // 저택의 정문: 양쪽으로 열어 둔 문짝과 금테 두른 붉은 깔개
      one.rect(0, 0, 3, TILE, M.woodDark); one.rect(29, 0, 3, TILE, M.woodDark); one.vline(2, 0, TILE, M.woodLight); one.vline(29, 0, TILE, M.woodLight);
      one.rect(2, 15, 1, 3, M.gold); one.rect(29, 15, 1, 3, M.gold);
      one.rect(5, 3, 22, 26, M.red); one.hline(5, 3, 22, M.gold); one.hline(5, 28, 22, M.gold); one.vline(5, 3, 26, M.gold); one.vline(26, 3, 26, M.gold);
      one.hline(8, 6, 16, M.redDark); one.hline(8, 25, 16, M.redDark); one.vline(8, 6, 20, M.redDark); one.vline(23, 6, 20, M.redDark);
      one.rect(15, 13, 2, 6, M.gold); one.rect(13, 15, 6, 2, M.gold); one.rect(14, 14, 4, 4, M.gold); one.rect(15, 15, 2, 2, M.goldLight);
      return one;
    case O_GATE_LAMP:
      // 대문 기둥: 돌기둥 위에 등 (두 칸 높이)
      tall.rect(7, 57, 18, 5, M.stoneBase); tall.rect(9, 32, 14, 25, M.stone); tall.rect(9, 32, 3, 25, M.stoneLight); tall.rect(20, 32, 3, 25, M.stoneDark);
      tall.hline(9, 40, 14, M.stoneDark); tall.hline(9, 48, 14, M.stoneDark);
      tall.rect(7, 28, 18, 4, M.stoneLight); tall.hline(7, 31, 18, M.stoneDark);
      tall.rect(11, 14, 10, 14, P.lampPost); tall.rect(12, 16, 8, 10, P.lampGlow); tall.rect(13, 17, 3, 4, '#fff6c4'); tall.vline(16, 16, 10, P.lampPost);
      tall.rect(9, 12, 14, 3, P.lampPost); tall.rect(13, 9, 6, 3, P.lampPost); tall.rect(15, 7, 2, 2, M.gold);
      return tall.outline(P.outline);
    case O_TOPIARY:
      // 다듬은 정원수: 흰 돌 화분에 둥근 잎 뭉치 둘 (두 칸 높이)
      tall.rect(10, 53, 12, 8, M.stone); tall.rect(9, 51, 14, 3, M.stoneLight); tall.rect(10, 59, 12, 2, M.stoneDark); tall.vline(21, 54, 5, M.stoneDark);
      tall.rect(15, 30, 2, 22, P.trunk);
      tall.circle(16, 41, 8, P.hedge); tall.circle(13, 38, 3, P.bushLight); tall.circle(19, 45, 3, P.hedgeDark); tall.px(11, 43, P.bushLight); tall.px(20, 37, P.bushLight);
      tall.circle(16, 24, 6, P.hedge); tall.circle(14, 22, 2, P.bushLight); tall.circle(18, 27, 2, P.hedgeDark);
      return tall.outline(P.outline);
    case O_ROYAL_BED:
      // 저택의 침대: 금빛 틀과 머리판, 베개 둘, 보랏빛 이불
      one.rect(3, 4, 26, 25, M.goldDark); one.rect(3, 3, 26, 5, M.gold); one.hline(3, 3, 26, M.goldLight); one.rect(13, 2, 6, 1, M.gold); one.rect(15, 1, 2, 1, M.goldLight);
      one.rect(5, 8, 22, 19, '#f7f1e3'); one.rect(7, 9, 8, 5, '#ffffff'); one.rect(17, 9, 8, 5, '#ffffff'); one.hline(7, 13, 8, '#d8d0bc'); one.hline(17, 13, 8, '#d8d0bc');
      one.rect(5, 15, 22, 12, '#6b3fa0'); one.rect(5, 15, 22, 2, '#e9dcff'); one.hline(5, 17, 22, M.gold); one.rect(5, 24, 22, 3, '#4f2c7c');
      one.rect(15, 19, 2, 4, M.gold); one.rect(14, 20, 4, 2, M.gold); one.rect(15, 20, 2, 2, M.goldLight);
      return one.outline(P.outline);
    case O_ROYAL_CHEST:
      // 저택의 창고 상자: 금띠 두른 궤짝 (물고기 꼬리는 그대로)
      one.rect(10, 6, 5, 6, '#7fb7e6'); one.rect(8, 4, 3, 4, '#5a9bd4'); one.rect(13, 4, 3, 4, '#5a9bd4'); one.rect(18, 8, 4, 4, '#f2a35e');
      one.rect(4, 11, 24, 17, '#8a4a2b'); one.rect(4, 11, 24, 4, '#6e3620'); one.hline(4, 11, 24, M.gold); one.hline(4, 15, 24, M.goldDark); one.rect(4, 26, 24, 2, M.goldDark);
      for (const x of [7, 23]) { one.rect(x, 11, 2, 17, M.gold); one.vline(x + 1, 11, 17, M.goldDark); }
      one.rect(13, 14, 6, 7, M.gold); one.hline(13, 14, 6, M.goldLight); one.rect(15, 17, 2, 2, '#c0392b');
      return one.outline(P.outline);
    case O.MAT:
      one.rect(2, 8, 28, 18, P.mat); one.rect(4, 10, 24, 14, shade(P.mat, 0.25)); one.rect(10, 14, 12, 6, P.mat);
      return one;
    case O.FLOWERBED:
      one.rect(1, 4, 30, 26, '#6b4a2b'); one.rect(3, 6, 26, 22, '#8a5f3a');
      for (let i = 0; i < 9; i++) { const x = 5 + (i % 3) * 9, y = 8 + Math.floor(i / 3) * 7; const c = [P.flower1, P.flower2, P.flower3, '#b57bee'][i % 4]; one.px(x, y - 1, c); one.px(x - 1, y, c); one.px(x + 1, y, c); one.px(x, y + 1, c); one.px(x, y, '#ffe9a8'); one.px(x, y + 2, '#2f7a2f'); }
      return one.outline(P.outline);
    case O_FARM_PLOT:
      // 앞마당 밭: 둑으로 둘러싼 맨 흙. 간 이랑과 작물은 render.ts 가 얹는다
      one.rect(1, 4, 30, 26, '#6b4a2b'); one.rect(3, 6, 26, 22, '#8a5f3a');
      for (const [x, y] of [[7, 10], [19, 13], [11, 20], [23, 22], [6, 24]]) { one.px(x, y, '#6b4a2b'); one.px(x + 1, y, '#6b4a2b'); }
      one.px(24, 9, '#4f9a3e'); one.px(25, 8, '#4f9a3e'); one.px(10, 26, '#4f9a3e');
      return one.outline(P.outline);
    case O.UMBRELLA:
      for (let j = 0; j < 14; j++) { const w = 4 + j * 2; tall.hline(16 - w / 2, 6 + j, w, j % 4 < 2 ? P.umbrella1 : P.umbrella2); }
      tall.rect(15, 20, 2, 42, P.metal); tall.rect(14, 4, 4, 3, P.metal);
      return tall.outline(P.outline);
    default:
      return null;
  }
}

export const DECOR_IDS_GROUND = Object.values(G);
export const DECOR_IDS_OBJECT = Object.values(O).filter((v) => v !== 0);
