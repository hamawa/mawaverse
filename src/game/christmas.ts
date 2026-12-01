import { ref, onValue, update, get, query, orderByChild, limitToLast, increment, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, serverTimeReady } from '../firebase/db';
import {
  seasonAt, nextSeasonEdge, rollMaterial, matKeyOf, cleanMats, emptyMats, matTotal, treeProgress, treeFeatures, nearTree, inTree, checkDeposit, TREE_MAP_ID,
  invPath, treePath, contribRoot, contribPath, type ChristmasSeason, type Mats, type XmasMaterial, type TreeSpot,
} from '../shared/christmas';
import { objectAt, O, type MapData } from './map';

// 트리 자리: 기본 맵의 분수(2×2) 발자국의 왼쪽 위 칸 (shared/christmas.ts "트리 자리"). 분수 네 칸이 제 모양으로 놓인 곳을 맵에서 찾는다: 없으면 null.
// 라이브 기본 맵은 관리자 편집본이라 좌표를 코드에 적지 않는다 (분수를 옮기면 트리도 따라간다)
export function fountainSpot(map: MapData): TreeSpot | null {
  for (let y = 0; y < map.h - 1; y++) for (let x = 0; x < map.w - 1; x++) {
    if (objectAt(map, x, y) === O.FOUNTAIN_TL && objectAt(map, x + 1, y) === O.FOUNTAIN_TR && objectAt(map, x, y + 1) === O.FOUNTAIN_BL && objectAt(map, x + 1, y + 1) === O.FOUNTAIN_BR) return { x, y };
  }
  return null;
}
// 그 맵에 트리를 세울 수 없는 이유 (세울 수 있으면 null). mapId 는 논리 id (기본 맵은 'main')
export function treeSpotProblem(map: MapData, mapId: string): string | null {
  if (mapId !== TREE_MAP_ID) return '이 맵에는 트리가 없어요.';
  return fountainSpot(map) ? null : '광장에 분수가 없어 트리를 세울 수 없어요.';
}

// 그 맵(목적지)의 데이터와 서버 시각만으로 지금 트리가 서는 자리를 정한다 (지금 있는 맵의 ChristmasMgr 상태와 무관). 시즌이 아니거나 트리가 없는 맵이면 null
export function treeSpotFor(map: MapData, mapId: string, now: number): TreeSpot | null {
  return seasonAt(now) && mapId === TREE_MAP_ID ? fountainSpot(map) : null;
}
// 도착·시작 자리를 고를 때: 트리 발자국에는 사람을 놓지 않는다 (taken 조건에 이어 붙이는 용도. 분수 칸이라 원래도 설 수 없다)
export function treeTaken(map: MapData, mapId: string, now: number): (x: number, y: number) => boolean {
  const t = treeSpotFor(map, mapId, now);
  return (x, y) => inTree(t, x, y);
}

// 크리스마스 트리의 저장·구독 (경로와 규칙은 shared/christmas.ts 머리말). 네트워크는 전부 "내가 한 행동" 또는 "한 칸 구독"이다:
//  - 구독은 내 재료 칸 하나(inv/{uid})와 지금 있는 맵의 트리 칸 하나(tree/{맵})뿐. christmas/ 전체나 기여자 목록은 구독하지 않는다. 프레임마다 보내는 것도 없다
//  - 기여자 목록은 창을 열 때와 넣은 뒤에 한 번씩 읽는다 (get, 5명)

// ---- 낚시 훅 (fishing.ts 가 부른다) ----
// 꽝이 아닌 물고기를 낚은 뒤(기록이 저장된 뒤) 한 번 부른다. 독립 15% 로 재료 하나를 내 보관함에 +1 (시즌이 아니면 굴리지도 않는다).
// 쓰기는 낚시 기록과 따로 보낸다: 규칙이 거부하거나 실패해도 낚시 기록은 그대로다. 받았으면 그 재료, 아니면 null (실패 포함: 재시도하지 않으므로 한 번 낚시에 최대 한 개)
export async function dropChristmasMaterial(uid: string, junk: boolean, rand: () => number = Math.random): Promise<XmasMaterial | null> {
  if (junk) return null;
  const s = seasonAt(serverNow());
  if (!s) return null;
  const mat = rollMaterial(rand);
  if (!mat) return null;
  const inv = invPath(s.id, uid);
  try {
    await update(ref(db), { [`${inv}/${matKeyOf(mat)}`]: increment(1), [`${inv}/at`]: serverTimestamp() });
    return mat;
  } catch (e) {
    console.warn('christmas drop failed', e);
    return null;
  }
}

// ---- 화면에 넘기는 모양 ----
// 트리 그림에 필요한 전부 (render 쪽). x·y = 발자국(2×2. 분수 자리)의 왼쪽 위 칸, features = 단계마다 켜지는 것 (shared/christmas.ts TREE_FEATURES).
// 전구·방울·리본이 몇 개 보이는지는 mats 로 정한다 (xmastree.ts ornamentsShown)
export interface TreeView {
  mapId: string; x: number; y: number;
  stage: number; total: number; shown: number; cap: number; next: number | null;
  mats: Mats; features: readonly string[];
}
export interface BoardRow { uid: string; n: string; t: number }
export interface Board { mine: (Mats & { t: number }) | null; top: BoardRow[] }
// view 는 시즌이 끝났거나 맵이 바뀌어 트리가 사라진 순간 null (그 호출이 창도 닫는다). 창은 null 이면 그리지 않는다
export interface PanelState { view: TreeView | null; inv: Mats; busy: boolean }
// 넣기 창(christmasui.ts)이 쓰는 기능. deposit 은 실패 문구 또는 성공이면 null
export interface PanelApi {
  state(): PanelState;
  deposit(mat: XmasMaterial, count: number): Promise<string | null>;
  loadBoard(): Promise<Board>;
}
export interface PanelHandle { close(): void; refresh(): void }

export interface ChristmasDeps {
  uid: string;
  nick: () => string;
  toast: (msg: string, err?: boolean) => void;
  openPanel: (api: PanelApi, onClose: () => void) => PanelHandle; // christmasui.openChristmasPanel
  setInput?: (on: boolean) => void;                                // 창이 떠 있는 동안 게임 키 입력을 끈다
  newOp?: () => string;
}

const randomOp = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// 생명주기 (world 가 쥔다): start() 접속 직후 한 번 → enterMap(맵 id) 맵을 정할 때마다 (처음 입장·포탈) → view()/near()/interact() → stop() 접속 종료.
// enterMap(logicalMapId, map) 의 map 은 실제로 불러온 맵 데이터다: 기본 맵이고 분수가 있어야만 트리가 선다 (아니면 view() null · near/blocks false · 구독 없음. 이유는 spotProblem()).
// 시즌은 새로고침 없이 따라간다: 서버 시각(serverNow)만으로 시즌의 시작·끝 시각에 맞춘 타이머가 있고, view/near/interact/deposit/enterMap 도 부를 때마다 먼저 확인한다 (타이머가 늦어도 끝난 시즌에는 쓰지 않는다).
// 시즌에 들어가면 그 시즌의 내 재료·트리를 구독하고, 나오면(끝나면) 구독을 거두고 창을 닫고 화면에서 트리를 지운다. 쓰는 경로는 언제나 지금 시즌의 것 하나뿐이라 끝난 시즌 기록은 건드리지 못한다
export class ChristmasMgr {
  private season: ChristmasSeason | null = null;
  private started = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private mapId: string | null = null;
  private spot: TreeSpot | null = null; // 지금 맵의 트리 발자국 (없으면 null)
  private problem: string | null = null;
  private inv: Mats = emptyMats();
  private tree: Mats = emptyMats();
  private treeReady = false;
  private cached: TreeView | null = null;
  private invUnsub: (() => void) | null = null;
  private treeUnsub: (() => void) | null = null;
  private panel: PanelHandle | null = null;
  private busy = false;
  private gen = 0;

  constructor(private d: ChristmasDeps) {}

  async start(): Promise<void> {
    this.stop();
    const gen = ++this.gen;
    await serverTimeReady();
    if (gen !== this.gen) return;
    this.started = true;
    this.sync(false);
  }

  stop(): void {
    this.gen++;
    this.started = false;
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    this.panel?.close(); // onClose 가 panel 을 비운다
    this.leaveSeason();
  }

  private leaveSeason(): void {
    this.invUnsub?.(); this.invUnsub = null;
    this.treeUnsub?.(); this.treeUnsub = null;
    this.season = null; this.cached = null; this.treeReady = false;
    this.tree = emptyMats(); this.inv = emptyMats();
  }

  // 서버 시각의 시즌과 지금 따르는 시즌을 맞춘다: 같으면 아무것도 하지 않는다. 다르면 (들어가거나 나왔거나 시즌이 바뀜) 열린 창을 닫고 옛 구독을 거두고 새 시즌 것을 건다.
  // announce: 열어 둔 탭이 시즌을 넘나들 때만 알린다 (접속할 때 이미 시즌 안이면 알리지 않는다)
  private sync(announce = true): void {
    if (!this.started) return;
    const now = serverNow(), cur = seasonAt(now);
    if ((cur?.id ?? null) !== (this.season?.id ?? null)) {
      this.panel?.close();
      this.leaveSeason();
      this.season = cur;
      if (cur) {
        const sid = cur.id;
        this.invUnsub = onValue(ref(db, invPath(sid, this.d.uid)), (s) => { if (this.season?.id !== sid) return; this.inv = cleanMats(s.val()); this.panel?.refresh(); }, () => {});
        this.subscribeTree();
      }
      if (announce) this.d.toast(cur ? '🎄 크리스마스 트리 이벤트가 시작됐어요! 낚시를 하면 장식 재료를 얻을 수 있어요.' : '🎄 크리스마스 이벤트가 끝났어요.');
    }
    if (this.timer === null) {
      const edge = nextSeasonEdge(now);
      if (edge !== null) this.timer = setTimeout(() => { this.timer = null; this.sync(); }, Math.min(edge - now + 1, 2 ** 31 - 1)); // 너무 먼 시각은 여러 번에 나눠 기다린다
    }
  }

  // 지금 있는 맵을 알린다 (맵을 옮길 때마다, 처음 입장도). map 은 그 맵의 실제 데이터: 기본 맵의 분수 자리에만 트리를 둔다.
  // 열린 창을 닫고 옛 맵의 트리 구독을 거두고 새 맵의 것을 건다
  enterMap(mapId: string, map: MapData): void {
    this.panel?.close();
    this.mapId = mapId;
    this.problem = treeSpotProblem(map, mapId);
    this.spot = this.problem === null ? fountainSpot(map) : null;
    if (this.problem && mapId === TREE_MAP_ID) console.warn(`christmas tree skipped on ${mapId}: ${this.problem}`);
    this.treeUnsub?.(); this.treeUnsub = null;
    this.tree = emptyMats(); this.treeReady = false; this.cached = null;
    this.sync();
    this.subscribeTree(); // 시즌이 막 바뀌었으면 sync 가 이미 걸었다 (중복이면 아무것도 안 한다)
  }
  // 이 맵에 트리가 없는 이유 (트리가 서 있으면 null)
  spotProblem(): string | null { return this.problem; }

  private subscribeTree(): void {
    const s = this.season, map = this.mapId;
    if (!s || !map || !this.spot || this.treeUnsub) return;
    const sid = s.id;
    this.treeUnsub = onValue(ref(db, treePath(sid, map)), (snap) => {
      if (this.mapId !== map || this.season?.id !== sid) return;
      const before = treeProgress(matTotal(this.tree)).stage;
      this.tree = cleanMats(snap.val());
      this.cached = null;
      const after = treeProgress(matTotal(this.tree)).stage;
      // 처음 받은 값은 알리지 않는다 (들어올 때마다 알림이 뜨지 않게). 그 뒤 단계가 오를 때만
      if (this.treeReady && after > before) this.d.toast(after >= 5 ? '🎄 트리가 완성됐어요! 모두 고마워요!' : `🎄 트리가 ${after}단계로 반짝여요!`);
      this.treeReady = true;
      this.panel?.refresh();
    }, () => {});
  }

  // 지금 맵의 트리 (그리는 쪽이 프레임마다 불러도 된다: 시즌이 그대로면 값이 바뀔 때만 새로 만든다). 시즌이 아니거나 트리를 둘 수 없는 맵이면 null
  view(): TreeView | null {
    this.sync();
    const spot = this.spot;
    if (!this.mapId || !this.season || !spot) return null;
    if (!this.cached) {
      const total = matTotal(this.tree), p = treeProgress(total);
      this.cached = { mapId: this.mapId, x: spot.x, y: spot.y, stage: p.stage, total, shown: p.shown, cap: p.cap, next: p.next, mats: { ...this.tree }, features: treeFeatures(p.stage) };
    }
    return this.cached;
  }
  inventory(): Mats { return { ...this.inv }; }

  // (x,y) 가 트리 옆(발자국 둘레 한 칸, 대각선 포함)인가: F 안내·우선순위 판단용
  near(x: number, y: number): boolean { return !!this.view() && nearTree(this.spot, x, y); }
  // (x,y) 가 지금 서 있는 트리의 발자국인가: 걷기·도착 자리 판정에 쓴다 (트리가 없는 맵·시즌 밖에서는 항상 false. 분수 칸이라 원래도 지나갈 수 없다)
  blocks(x: number, y: number): boolean { return !!this.view() && inTree(this.spot, x, y); }

  // F: 트리 옆이면 넣기 창을 열고 true (이미 열려 있으면 그대로 true). 아니면 false
  interact(x: number, y: number): boolean {
    if (!this.near(x, y)) return false;
    if (this.panel) return true;
    if (!this.treeReady) { this.d.toast('트리 정보를 불러오는 중이에요. 잠시 뒤에 다시 눌러 주세요.'); return true; }
    this.d.setInput?.(false);
    this.panel = this.d.openPanel({
      state: () => ({ view: this.view(), inv: this.inventory(), busy: this.busy }),
      deposit: (mat, count) => this.deposit(mat, count),
      loadBoard: () => this.loadBoard(),
    }, () => { this.panel = null; this.d.setInput?.(true); });
    return true;
  }
  closePanel(): void { this.panel?.close(); }

  // 재료를 트리에 넣는다: 내 재료 −n · 맵 합계 +n · 내 기여 +n 을 쓰기 한 번에 (셋 중 하나만 반영되는 일이 없다). 성공이면 null, 아니면 안내 문구.
  // 같은 요청의 재시도로 두 번 들어가지 않게: 요청마다 작업 번호(o)를 기여 칸에 같이 쓰고 규칙은 직전과 같은 번호를 거절한다.
  // 쓰기가 에러로 돌아오면 내 기여 칸의 o 가 이 번호인지 읽어, 실제로 반영됐으면 성공으로 본다. 처리 중에는 다른 넣기를 받지 않는다
  async deposit(mat: XmasMaterial, count: number): Promise<string | null> {
    this.sync();
    const s = this.season, map = this.mapId;
    if (!s || !map || !this.spot) return '크리스마스 이벤트 기간이 아니에요.';
    if (this.busy) return '처리 중이에요. 잠시만 기다려 주세요.';
    const bad = checkDeposit(this.inv, mat, count);
    if (bad) return bad;
    const key = matKeyOf(mat), op = (this.d.newOp ?? randomOp)(), mine = contribPath(s.id, map, this.d.uid);
    this.busy = true; this.panel?.refresh();
    try {
      await update(ref(db), {
        [`${invPath(s.id, this.d.uid)}/${key}`]: increment(-count),
        [`${invPath(s.id, this.d.uid)}/dm`]: map, // 이 쓰기가 건드린 맵·칸 (규칙이 트리·기여 칸이 정확히 이 하나만 바뀌었는지 대조한다)
        [`${invPath(s.id, this.d.uid)}/dk`]: key,
        [`${treePath(s.id, map)}/${key}`]: increment(count),
        [`${mine}/n`]: this.d.nick(),
        [`${mine}/${key}`]: increment(count),
        [`${mine}/t`]: increment(count),
        [`${mine}/o`]: op,
        [`${mine}/at`]: serverTimestamp(),
      });
      return null;
    } catch {
      try { if ((await get(ref(db, mine))).val()?.o === op) return null; } catch { /* 확인도 못 하면 실패로 안내한다 */ }
      return '장식을 달지 못했어요. 잠시 뒤에 다시 해 주세요.';
    } finally { this.busy = false; this.panel?.refresh(); }
  }

  // 창을 열 때 한 번: 내 기여와 이 맵의 기여 상위 5명 (t = 낸 개수 합. 규칙의 indexOn t 필요)
  async loadBoard(): Promise<Board> {
    const s = this.season, map = this.mapId;
    if (!s || !map) return { mine: null, top: [] };
    const [mine, top] = await Promise.all([
      get(ref(db, contribPath(s.id, map, this.d.uid))),
      get(query(ref(db, contribRoot(s.id, map)), orderByChild('t'), limitToLast(5))),
    ]);
    const rows: BoardRow[] = [];
    top.forEach((c) => { const v = c.val() as { n?: unknown; t?: unknown }; rows.push({ uid: c.key!, n: typeof v.n === 'string' ? v.n : '?', t: Number(v.t) || 0 }); });
    const m = mine.val() as Record<string, unknown> | null;
    return { mine: m ? { ...cleanMats(m), t: Number(m.t) || 0 } : null, top: rows.sort((a, b) => b.t - a.t) };
  }
}
