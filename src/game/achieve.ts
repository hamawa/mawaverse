// 업적 수첩 (2026-12-07, v83. 목록과 판정은 shared/achieve.ts). 내 기록을 모아 달성한 표시를 프로필에 적고 알린다.
//  - 이미 구독하고 있는 값(지갑·집·텃밭·거래소·보관함)은 2분마다 다시 본다 (서버에 묻지 않는다).
//  - 도감(낚시·채집 마릿수와 종 수)과 이번 주 두더지 기록은 서버에서 읽어야 한다 (합쳐 3KB 안팎): 하루에 한 번, 그리고 수첩을 열 때 읽는다.
//  - 새로 달성한 것이 있을 때만 쓴다: users/{uid}/ach/{표시 id} = true (한 번의 update)
import { isNewcomer } from '../shared/first';
import { ref, get, update } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { dayKey } from '../shared/util';
import { fishById, weekKey } from '../shared/fish';
import { pondFishById } from '../shared/pond';
import { MYTHIC, type BookEntry } from '../shared/collection';
import { PET_IDS, PET_MAX_LEVEL, petLevel } from '../shared/shop';
import { DIG_SPOTS } from './dig';
import { ACHS, achCount, achLine, achNew, achRows, type AchFlag, type AchRow, type AchStats } from '../shared/achieve';
import { sfx } from './audio';
import type { World } from './world';

const FIRST_MS = 15000;      // 접속하고 이만큼 뒤에 처음 본다 (지갑·집·텃밭이 다 온 뒤)
const CHECK_MS = 120000;     // 그 뒤로 다시 보는 간격
const BOOK_KEEP_MS = 60000;  // 수첩을 연달아 열 때 도감을 다시 읽지 않는 시간
const FISH_STEPS = ACHS.find((a) => a.id === 'fish')!.steps;

type BookStats = Pick<AchStats, 'fish' | 'fishKinds' | 'king' | 'mythic' | 'bug' | 'bugKinds' | 'mole'>;

export class AchMgr {
  private books: BookStats = {};
  private booksAt = 0;
  private flags: Partial<Record<AchFlag, number>> = {};
  private timers: number[] = [];
  private offs: (() => void)[] = [];
  private busy = false;
  private stopped = false;
  private listeners = new Set<() => void>();

  constructor(private w: World) {}

  start(): void {
    this.timers.push(window.setTimeout(() => { void this.check(this.dueFull()); }, FIRST_MS));
    this.timers.push(window.setInterval(() => { void this.check(false); }, CHECK_MS));
    this.offs.push(this.w.events.on('ach', (flag) => this.unlock(flag)));
  }
  stop(): void { this.stopped = true; for (const t of this.timers) { clearTimeout(t); clearInterval(t); } this.timers = []; for (const off of this.offs) off(); this.offs = []; this.listeners.clear(); }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  private saved(): Record<string, unknown> { return (this.w.profile.ach as Record<string, unknown> | undefined) || {}; }
  count(): number { return achCount(this.saved()); }
  rows(): AchRow[] { return achRows(this.stats(), this.saved()); }

  // 그 일이 일어난 순간에만 알 수 있는 업적 (마피아 승리·그림 퀴즈 1등·경마 적중): 바로 적는다
  unlock(flag: AchFlag): void { this.flags[flag] = 1; void this.check(false); }
  // 도감에 한 마리 적었다 (꽝 포함: 도감의 합계와 같은 셈이다): 읽어 둔 마릿수를 같이 올려, 문턱을 넘는 순간에 알린다 (도감을 다시 읽지 않는다)
  onFish(): void {
    if (this.books.fish === undefined) return;
    this.books.fish++;
    if (FISH_STEPS.includes(this.books.fish)) void this.check(false);
  }

  /** 내 도감의 낚시 마릿수 합계 (이번 접속에서 아직 안 읽었으면 undefined). 낚시 칭호(fishtitle.ts)가 같이 쓴다 */
  fishTotal(): number | undefined { return this.books.fish; }
  /** 합계가 필요한 쪽이 부른다: 아직 안 읽었으면 도감을 읽는다 (못 읽으면 undefined) */
  async needFish(): Promise<number | undefined> { if (this.books.fish === undefined) { try { await this.loadBooks(); } catch { /* 다음 접속에 */ } } return this.books.fish; }

  // 오늘 도감을 아직 안 읽었거나, 수첩에 적힌 것이 하나도 없으면(처음) 도감까지 읽는다
  private dayStamp(): string { return `mv-ach-day-${this.w.uid}`; }
  private dueFull(): boolean {
    if (!Object.keys(this.saved()).length) return true;
    try { return localStorage.getItem(this.dayStamp()) !== dayKey(serverNow()); } catch { return true; }
  }

  // 지금 알 수 있는 내 기록
  stats(): AchStats {
    const w = this.w, own = w.profile.own || {}, wl = w.wallet.wallet, home = w.home.data, farm = w.farm.data;
    const mine = Object.keys(own).filter((id) => own[id] === true);
    const pets = PET_IDS.filter((id) => own[id] === true);
    const box = w.dig.spots.find((s) => s.box);
    const medal = w.contest.medal(w.uid);
    const gain = Object.values(w.stock.holds).reduce((s, h) => s + (h?.r || 0), 0);
    return {
      ...this.books,
      mafiaWin: 0, drawTop: 0, derbyHit: 0, duelWin: 0, photoShot: 0, campfire: 0, djBook: 0, guest: 0, gift: 0, // 그 일이 일어난 순간에만 아는 것: 아직이면 0 (수첩에 "기록을 읽는 중"으로 남지 않게)
      ...this.flags,
      rodStars: w.wallet.stars, kingRod: own.rod3 === true ? 1 : 0, kingStars: w.wallet.kingStars, pick: w.wallet.pickLevel, gold: w.wallet.gold, iceRod: own.iceRod === true ? 1 : 0, awaken: w.wallet.awaken,
      earned: wl.e || 0, vault: home?.vc || 0,
      homeTier: w.home.tier, furniture: Object.keys(home?.fu || {}).length, trophy: Object.keys(home?.tr || {}).length ? 1 : 0, photo: Object.keys(home?.ph || {}).length ? 1 : 0, wood: home?.w || 0, shield: home?.sh || 0,
      harvests: farm?.fh || 0, expand: farm?.xn || 0, petPlot: Object.values(farm?.pl || {}).filter((p) => !!p?.p).length, farmPoints: farm?.fp || 0,
      pets: pets.length, maxPets: pets.filter((id) => petLevel(w.wallet.petXp(id)) >= PET_MAX_LEVEL).length,
      digAll: w.dig.dug.size >= DIG_SPOTS ? 1 : 0, chest: box && w.dig.dug.has(box.i) ? 1 : 0,
      weekTop: w.weekTop.marks(w.uid) ? 1 : 0, medal: medal ? 1 : 0, champ: medal === '🏆' ? 1 : 0, stockGain: Math.max(0, gain),
      items: mine.length, titles: mine.filter((id) => id.startsWith('tt-')).length,
    };
  }

  // 도감과 이번 주 두더지 기록을 읽는다
  private async loadBooks(): Promise<void> {
    if (this.booksAt && performance.now() - this.booksAt < BOOK_KEEP_MS) return;
    const uid = this.w.uid;
    const [fs, bs, ms] = await Promise.all([get(ref(db, `fish/book/${uid}`)), get(ref(db, `bug/book/${uid}`)), get(ref(db, `arcade/mole/week/${weekKey(serverNow())}/${uid}/s`))]);
    const fish = (fs.val() as Record<string, BookEntry> | null) || {}, bug = (bs.val() as Record<string, BookEntry> | null) || {};
    const sum = (b: Record<string, BookEntry>, k: 'c' | 'k'): number => Object.values(b).reduce((s, e) => s + (e?.[k] || 0), 0);
    const mole = Number(ms.val()) || 0;
    this.books = {
      fish: sum(fish, 'c'), fishKinds: Object.keys(fish).length, king: sum(fish, 'k'),
      mythic: Object.keys(fish).some((id) => (fishById(id) ?? pondFishById(id))?.rarity === MYTHIC) ? 1 : 0,
      bug: sum(bug, 'c'), bugKinds: Object.keys(bug).length,
      mole: Math.max(mole, this.books.mole || 0),
    };
    this.booksAt = performance.now();
    try { localStorage.setItem(this.dayStamp(), dayKey(serverNow())); } catch { /* ignore */ }
  }

  // 기록을 보고 새로 달성한 것을 적는다. full 이면 도감까지 읽는다
  async check(full: boolean): Promise<void> {
    if (this.stopped || this.busy) return;
    this.busy = true;
    try {
      if (full) { try { await this.loadBooks(); } catch { /* 못 읽었으면 아는 것만 본다 */ } }
      if (this.stopped) return;
      const saved = this.saved(), first = !Object.keys(saved).length;
      const fresh = achNew(this.stats(), saved);
      if (fresh.length) {
        const patch: Record<string, true> = {};
        for (const id of fresh) patch[id] = true;
        await update(ref(db, `users/${this.w.uid}/ach`), patch);
        this.w.profile.ach = { ...(this.w.profile.ach || {}), ...patch }; // 구독으로 돌아오기 전에 또 알리지 않게
        this.announce(fresh, first);
      }
    } catch { /* 다음 주기에 다시 */ } finally { this.busy = false; for (const f of this.listeners) f(); }
  }

  private announce(ids: string[], first: boolean): void {
    const where = '(내 메뉴 → 🏅 업적 수첩)';
    if (first && !isNewcomer(this.w.profile.createdAt)) this.w.toast(`🏅 업적 수첩이 생겼어요! 지금까지의 기록으로 ${ids.length}개를 이미 달성했습니다. ${where}`);
    else if (ids.length > 3) this.w.toast(`🏅 업적 ${ids.length}개 달성! ${where}`);
    else for (const id of ids) this.w.toast(`🏅 업적 달성: ${achLine(id)}`);
    sfx('on');
  }
}
