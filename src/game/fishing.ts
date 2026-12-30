import { ref, update, push, set, runTransaction, serverTimestamp, increment, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, onNewChild, readOwn, rememberOwn, forgetOwn } from '../firebase/db';
import { isWater, isFishable } from './map';
import { AUTO_REST_MS, ROD_BOOST, ROD_JUNK, rodTierOf, pondRodFamily, starFactor, kingChance, awakenMythMul } from '../shared/shop';
import { pickPondFish, pondFishById, isGrudge, grudgeAt, grudgeNews, grudgeCaught } from '../shared/pond';
import type { RodFamily } from '../shared/shop';
import type { Net } from './net';
import type { WorldCtx } from './state';
import {
  pickFish, rollSize, rollKingSize, fmtSize, reactWindowMs, fishPoints, weekKey, fishById, setFishDefs, defsFromDb, RARITY_NAME, ANNOUNCE_RARITY, BOBBER_FIX_GAP_MS,
  BITE_WAIT_MIN_MS, BITE_WAIT_MAX_MS, type FishDef, type FishBookEntry, type FishBest, type FishFeed,
} from '../shared/fish';
import { MYTHIC, mythicNews } from '../shared/collection';
import { sfx } from './audio';
import { dropChristmasMaterial } from './christmas';
import { dropText, dropTag } from '../shared/christmas';

// 뒤쪽 탭에서도 멈추지 않는 주기 타이머 (워커). 워커를 못 만들면 setInterval 로 대신한다
function makeTicker(ms: number, fn: () => void): () => void {
  try {
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
    const wk = new Worker(url);
    wk.onmessage = () => fn();
    return () => { wk.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const id = window.setInterval(fn, ms);
    return () => clearInterval(id);
  }
}

// 렌더러에 넘기는 낚시 상태 (내 캐릭터와 다른 사람 모두 같은 형태)
export interface FishingView { x: number; y: number; bite: boolean; since: number; auto?: boolean; rod?: number; stars?: number; aw?: number } // rod: 낚싯대 등급 0~3 (색이 다르다. 3 = 킹 낚싯대: 왕관), stars: 강화 성 (찌 옆에 ★n. 킹 낚싯대면 킹 성), aw: 킹 낚싯대의 각성 단계 (낚싯대·왕관의 빛깔. 2026-12-14)

// 낚시: 물가에 서서 물을 바라보고 F → 찌를 던지고 3~10초 기다림 → "!" 가 뜨면 제한시간 안에 F.
// 서버 코드가 없으므로 어떤 물고기가 걸렸는지는 클라이언트가 정한다 (작은 모임용이라 이 정도로).
export class Fishing {
  private state: 'idle' | 'cast' | 'bite' = 'idle';
  private target = { x: 0, y: 0 };
  private fish: FishDef | null = null;
  private castAt = 0;
  private timer = 0;
  private feedUnsub: (() => void) | null = null;
  private defsUnsub: (() => void) | null = null;
  private saving = false;
  // 자동 낚시(버프): 워커 타이머가 0.5초마다 autoTick 을 불러 던지기·입질·회수를 시각으로 판단한다.
  // rAF 나 setTimeout 은 뒤쪽 탭에서 멈추거나 늦어지지만 워커 타이머는 그대로 돈다.
  private autoNextCast = 0;
  private biteAt = 0;
  private catchAt = 0;
  private stopTicker: (() => void) | null = null;
  // 지금 presence(players/{uid}/f)에 올라가 있는 찌. 자동 낚시 중에는 잡을 때마다 거두고 다시 던지는 걸 알리지 않고 그대로 둔다:
  // 낚시의 90% 가 자동이라, 매번 알리면 그것만으로 전체 전송의 5분의 1 이었다 (2026-11-10). 남의 화면에서는 찌가 계속 떠 있다
  private shown: string | null = null;
  private shownAt: { x: number; y: number; auto: boolean; rod: number; stars: number; aw: number } | null = null; // shown 의 내용 (어긋났을 때 다시 쓰려고)
  private from = { x: 0, y: 0 }; // 던질 때 서 있던 자리
  private drift = 0;             // 서버의 내 찌가 내 상태와 다르게 보인 횟수 (autoTick 마다)
  private lastFix = -1e9;
  // 종류별 서버 최고 기록 중 내가 마지막으로 본 값: 이보다 클 때만 트랜잭션을 건다 (안 그러면 잡을 때마다 왕복 3번을 쓰고 취소된다)
  private bestSeen = new Map<string, number>();

  constructor(private w: WorldCtx, private net: Net) {}

  start(): void {
    this.stopTicker = makeTicker(500, () => this.autoTick());
    // 물고기 목록: DB 에 있으면 그걸 쓰고(관리자가 수정), 없으면 코드 기본값. 바뀌면 바로 반영
    this.defsUnsub = onValue(ref(db, 'fish/defs'), (s) => setFishDefs(defsFromDb(s.val())), () => {});
    // 영웅 이상 낚은 공지. 들어온 뒤의 것만
    this.feedUnsub = onNewChild('fish/feed', serverNow(), 5, (s) => {
      const e = s.val() as FishFeed;
      const f = fishById(e.f) ?? pondFishById(e.f);
      if (!f) return;
      // 남의 대어 소식: 전설 토스트는 없앴다 (2026-11-18 사용자 요청: 누가 무엇을 낚았다는 알림은 띄우지 않는다). 신화만 모두에게 큰 배너와 채팅창 한 줄 (2026-12-22)
      if (f.rarity < MYTHIC) return;
      const news = isGrudge(f.id) ? grudgeNews(e, f) : mythicNews(e, f, '낚았습니다', fmtSize(e.s));
      this.w.banner(news.title, news.sub);
      this.w.events.emit('log', { channel: 'notice', from: '', text: news.line, ts: e.ts || serverNow() });
    });
  }
  stop(): void {
    this.stopTicker?.(); this.stopTicker = null;
    this.feedUnsub?.(); this.feedUnsub = null;
    this.defsUnsub?.(); this.defsUnsub = null;
    this.cancel();
  }

  get active(): boolean { return this.state !== 'idle'; }
  view(): FishingView | null {
    const fam = this.family();
    return this.state === 'idle' ? null : { x: this.target.x, y: this.target.y, bite: this.state === 'bite', since: this.castAt, auto: this.w.wallet.autoReelActive(), rod: rodTierOf(this.w.profile.own, fam), stars: this.w.wallet.shownStarsFor(fam), aw: this.awakenShown(fam) };
  }
  // 남에게 보이는 각성 단계: 킹 낚싯대로 낚을 때만 (수상한 낚싯대로 낚거나 낚싯대가 부서진 동안에는 0)
  private awakenShown(fam: RodFamily): number { return fam !== 'ice' && rodTierOf(this.w.profile.own, fam) >= 3 ? this.w.wallet.awaken || 0 : 0; }
  // 수상한 낚시터에서는 수상한 낚싯대와 내 낚싯대 가운데 나은 것으로 낚는다 (2026-12-24. 전에는 누구나 정해진 성능으로만 낚여서 좋은 낚싯대를 가진 사람은 광장의 절반도 못 벌었다).
  // 그 밖의 맵은 언제나 내 낚싯대
  private family(): RodFamily { return this.w.map.pond ? pondRodFamily(this.w.profile.own, this.w.wallet.fishStarsFor()) : 'normal'; }
  private castPond = false; // 수상한 낚시터에서 던진 낚시인가 (잡을 때까지 유지. 여기서는 킹 사이즈가 없다)

  // 지금 던질 수 있는 물 타일: 땅(물이 아닌 타일)에 서서 바라보는 칸이 물일 때
  targetTile(): { x: number; y: number } | null {
    const me = this.w.me;
    if (me.moving || me.locked || me.roomId) return null;
    if (isWater(this.w.map, me.x, me.y)) return null;
    const dx = me.dir === 2 ? 1 : me.dir === 1 ? -1 : 0, dy = me.dir === 0 ? 1 : me.dir === 3 ? -1 : 0;
    const fx = me.x + dx, fy = me.y + dy;
    return isFishable(this.w.map, fx, fy) ? { x: fx, y: fy } : null;
  }

  cast(auto = false): boolean {
    if (this.active || this.saving || this.w.switching) return false; // 맵을 옮기는 중: 옛 맵 물에 던지지 않는다
    const t = this.targetTile();
    if (!t) return false;
    const pond = this.w.map.pond, fam = this.family();
    if (pond && !rodTierOf(this.w.profile.own, 'ice')) { if (!auto) this.w.toast('수상한 낚시터에서는 수상한 낚싯대가 있어야 낚을 수 있어요. 상점 장비 탭에서 살 수 있습니다.', true); return false; }
    this.castPond = !!pond;
    this.target = t;
    this.from = { x: this.w.me.x, y: this.w.me.y };
    const wallet = this.w.wallet;
    // 미끼: 가지고 있고 자동 사용이 켜져 있으면 하나 쓴다
    const baited = wallet.bait > 0 && wallet.baitOn;
    // 낚싯대 등급(상점): 희귀 이상 가중치 ×ROD_BOOST, 꽝 ×ROD_JUNK. 명품 낚싯대 강화 성(2026-11-10): 등급 r 가중치에 starFactor^r 을 더 곱한다 (높은 등급일수록 크게)
    const rod = rodTierOf(this.w.profile.own, fam);
    // 확률에 쓰는 성: 킹 낚싯대(2026-11-11)는 킹 성과 상관없이 명품 35성으로 고정. 남에게 보이는 성(찌 옆 ★)은 킹 성. 수상한 낚싯대는 성이 고정이고 표시 성이 없다
    const stars = wallet.fishStarsFor(fam);
    // 미끼: 꽝·일반 제외(희귀 이상 확정)만. 영웅·전설 배수는 없다 (2026-11-09 두 번째 조정). 신화는 장비·미끼·강화와 무관 (collection.ts)
    // 킹 낚싯대 각성 (2026-12-14): 킹 낚싯대로 낚을 때 신화가 나올 확률만 올린다 (수상한 낚싯대로 낚거나 낚싯대가 부서진 동안에는 없다)
    const opt = { boost: ROD_BOOST[rod], junkMul: ROD_JUNK[rod], tierMul: starFactor(stars), ...(fam !== 'ice' && rod >= 3 ? { mythMul: awakenMythMul(wallet.awaken) } : {}), ...(baited ? { noJunk: true, minRarity: 1 } : {}) };
    // 벌칙을 받는 30분 동안에는 당한 쪽이 따지러 올라올 수 있다 (shared/pond.ts 의 "따지러 온 신화")
    this.fish = pond ? pickPondFish(pond, undefined, opt, this.w.snowPenaltyActive() ? grudgeAt(this.w.snowBrokenAt) : null) : pickFish(undefined, undefined, { contest: !!this.w.contest.active(), rain: this.w.raining(), snow: this.w.snowing(), ...opt });
    this.state = 'cast';
    this.castAt = performance.now();
    this.show(t, wallet.autoReelActive(), rod, wallet.shownStarsFor(fam), this.awakenShown(fam));
    if (!auto) sfx('cast'); // 자동 낚시는 던질 때마다 소리를 내지 않는다 (잡을 때만 작게)
    if (baited) {
      const left = wallet.bait - 1;
      void wallet.takeBait();
      this.w.catchNote('fish', `🐛 미끼를 달았다 (남은 ${left}개)`);
    }
    const wait = BITE_WAIT_MIN_MS + Math.random() * (BITE_WAIT_MAX_MS - BITE_WAIT_MIN_MS);
    this.biteAt = this.castAt + wait;
    this.timer = window.setTimeout(() => this.bite(), wait);
    return true;
  }

  // 자동 낚시 버프 중: 물가에 서 있으면 알아서 던지고, 입질·회수 시각이 지났으면 처리한다 (타이머가 늦어도 여기서 잡힌다)
  private autoTick(): void {
    if (this.w.switching) return; // 포탈로 맵을 옮기는 중 (목적지를 읽는 동안 옛 맵에 다시 던지지 않게). 끝나면 다음 주기에 새 맵 기준으로
    this.guard();
    const auto = this.w.wallet.autoReelActive();
    // 띄워 둔 찌 정리: 자동 버프가 끝났거나, 자리를 뜨거나 돌아서서 다음에 던질 곳이 달라졌으면 거둔다
    if (this.state === 'idle' && this.shown && !this.saving) { const t = auto ? this.targetTile() : null; if (!t || t.x !== this.target.x || t.y !== this.target.y) this.show(null); }
    if (!auto) return;
    const now = performance.now();
    if (this.state === 'cast' && this.biteAt && now >= this.biteAt) this.bite();
    else if (this.state === 'bite' && this.catchAt && now >= this.catchAt) void this.catchFish();
    else if (this.state === 'idle' && !this.saving && now >= this.autoNextCast && this.targetTile()) this.cast(true);
  }

  // 찌 지킴이 (2026-11-18, 제보: 물에서 멀리 떨어진 사람의 낚싯대가 물까지 뻗어 보였다). 0.5초마다, 뒤쪽 탭에서도 두 가지를 본다
  // ① 던져 둔 채로 서 있는 자리가 바뀌었으면 거둔다. 걸음·밀림은 world 가 거두지만, 그 길을 거치지 않고 자리가 바뀌는 경우(순간이동을 기다리는 사이 자동으로 다시 던진 찌 등)도 여기서 잡힌다
  // ② 서버에 올라가 있는 내 찌(net.seenFishing)가 내가 띄운 것과 1초 넘게 다르면 다시 쓴다: 쓰기가 거부됐거나, 재등록으로 노드가 새로 쓰이며 찌가 빠졌을 때. 다시 쓰기는 BOBBER_FIX_GAP_MS 에 한 번까지만
  private guard(): void {
    const me = this.w.me;
    if (this.active && (me.x !== this.from.x || me.y !== this.from.y)) this.cancel();
    const seen = this.net.seenFishing(), s = this.shownAt;
    if (seen === undefined || seen === (s ? `${s.x},${s.y}` : null)) { this.drift = 0; return; }
    const now = performance.now();
    if (++this.drift < 3 || now - this.lastFix < BOBBER_FIX_GAP_MS) return;
    this.drift = 0; this.lastFix = now;
    this.net.setFishing(s ? { x: s.x, y: s.y } : null, s?.auto, s?.rod, s?.stars, s?.aw);
  }

  private bite(): void {
    if (this.state !== 'cast' || !this.fish) return;
    clearTimeout(this.timer);
    const auto = this.w.wallet.autoReelActive();
    // 글을 치는 동안에는 입질이 기다린다 (2026-12-30, v120, 제보: 직접 낚시하다 채팅을 켜면 끊긴다. 그동안에는 F 가 글자로 들어가서 전에는 찌를 아예 거뒀다).
    // 다 치면 1~2초 뒤에 온다. 더 빨리 낚이지는 않는다: 던질 때 정한 시간이 지난 뒤부터 기다리는 것이다
    if (!auto && this.w.typing()) { this.timer = window.setTimeout(() => this.bite(), 250 + Math.random() * 750); return; }
    this.state = 'bite';
    // 자동 회수 버프: 입질 직후 알아서 당긴다
    if (auto) { this.catchAt = performance.now() + 250; this.timer = window.setTimeout(() => { void this.catchFish(); }, 250); return; }
    sfx('bite');
    this.timer = window.setTimeout(() => this.miss(), reactWindowMs(this.fish));
  }

  // F: 입질 중이면 잡고, 기다리는 중이면 너무 일찍 당긴 것
  reel(): void {
    if (this.state === 'bite') { void this.catchFish(); return; }
    if (this.state === 'cast') {
      if (performance.now() - this.castAt < 400 || this.w.typing()) return; // 연타 방지 · 폰에서 채팅칸을 닫으려고 누른 F (일찍 당긴 것으로 치지 않는다. 2026-12-30)
      this.cancel();
      this.w.toast('너무 일찍 당겼어요. 찌가 흔들릴 때(!) F 를 누르세요.', true);
    }
  }

  // 낚시를 그만둔다 (이동·밀림·너무 일찍 당김 등). 던져 둔 게 없어도 띄워 둔 찌(자동 낚시 사이)가 있으면 거둔다
  cancel(): void {
    if (!this.active) { this.show(null); return; }
    clearTimeout(this.timer); this.timer = 0;
    this.state = 'idle'; this.fish = null;
    this.biteAt = 0; this.catchAt = 0; this.autoNextCast = performance.now() + AUTO_REST_MS;
    this.show(null);
  }

  // 찌 표시를 presence 에 맞춘다: 이미 같은 내용이 올라가 있으면 쓰지 않는다
  private show(t: { x: number; y: number } | null, auto = false, rod = 0, stars = 0, aw = 0): void {
    const key = t ? `${t.x},${t.y},${auto ? 1 : 0},${rod},${stars},${aw}` : null;
    if (key === this.shown) return;
    this.shown = key;
    this.shownAt = t ? { x: t.x, y: t.y, auto, rod, stars, aw } : null;
    this.net.setFishing(t, auto, rod, stars, aw);
  }

  private miss(): void {
    const f = this.fish;
    this.cancel();
    if (!f) return;
    sfx('miss');
    const big = !f.junk && f.rarity >= 1;
    this.w.catchNote('fish', big ? '🎣 큰 녀석이었는데… 놓쳤다!' : '🎣 놓쳤다…');
  }

  private async catchFish(): Promise<void> {
    const f = this.fish;
    if (!f) return;
    clearTimeout(this.timer); this.timer = 0;
    this.state = 'idle'; this.fish = null;
    this.biteAt = 0; this.catchAt = 0; this.autoNextCast = performance.now() + AUTO_REST_MS;
    if (!this.w.wallet.autoReelActive()) this.show(null); // 자동 낚시 중에는 곧 같은 자리에 다시 던지므로 찌를 그대로 둔다 (자리를 뜨면 cancel·autoTick 이 거둔다)
    const w = this.w;
    // 킹 사이즈 (킹 낚싯대, 2026-11-11): 1% + 킹 성마다 조금씩(30성 5%) 확률로 최대 크기 × 1.5~2.0. 꽝은 해당 없음. 등급·코인·점수는 그대로 (크기와 무관)
    const king = !f.junk && !this.castPond && rodTierOf(w.profile.own) >= 3 && Math.random() < kingChance(w.wallet.kingStars, w.wallet.awaken); // 수상한 낚시터에는 킹 사이즈가 없다
    const size = king ? rollKingSize(f) : rollSize(f);
    const contest = this.w.contest.active(), grudge = isGrudge(f.id);
    const counted = grudge ? null : contest; // 따지러 온 신화는 대회 점수에 넣지 않는다 (와는 2배를 그대로 받는다)
    const mult = this.w.contest.multiplier(); // 대회 중이거나 크리스마스 이틀이면 2배 (겹쳐도 2배: shared/contest.ts fishMult)
    const pts = fishPoints(f) * mult;
    const sizeTxt = size ? ` ${fmtSize(size)}` : '';
    // 채팅·말풍선 대신 화면 아래 한 줄 알림 + 내 기록 (2026-11-09)
    const caughtNote = f.junk ? `🎣 ${f.icon} ${f.name}… 꽝!` : `🎣 ${grudge ? grudgeCaught(f) : `${king ? '👑 킹 사이즈! ' : ''}${f.icon} ${RARITY_NAME[f.rarity]} 등급 ${f.name}${sizeTxt}를 낚았다!`} (+${pts}점 · 💰+${pts}${mult > 1 ? ` · ${contest ? '대회' : '크리스마스'} ${mult}배` : ''})`;
    w.catchNote('fish', caughtNote);
    if (size > 0) w.fishCaught(size); // 낚시 내기 중이면 내 최고 크기로 적힌다
    sfx(f.junk ? 'junk' : 'catch', { k: f.rarity, vol: w.wallet.autoReelActive() ? 0.45 : 1 });
    this.saving = true;
    try {
      const wk = weekKey();
      const bookPath = `fish/book/${w.uid}/${f.id}`, weekPath = `fish/week/${wk}/${w.uid}`;
      const contestPath = counted ? `fish/contest/${counted.key}/${w.uid}` : null;
      // 잡을 때마다 내 기록을 다시 읽지 않는다 (2026-11-10): 도감 칸은 세션 동안 기억해 두고(첫 등록 여부·최대 크기에 필요), 주간·대회 점수는 서버에서 더하게 한다(increment)
      const b = await readOwn<FishBookEntry>(bookPath);
      // k: 킹 사이즈로 잡은 마릿수 (킹 도감). 한 번이라도 잡은 종에만 칸이 생긴다
      const kings = (b?.k || 0) + (king ? 1 : 0);
      const book = { c: (b?.c || 0) + 1, m: Math.max(b?.m || 0, size), f: b?.f || serverTimestamp(), ...(kings ? { k: kings } : {}) };
      const tally = (path: string) => ({ [`${path}/n`]: w.profile.nick, [`${path}/p`]: increment(pts), [`${path}/c`]: increment(1), [`${path}/at`]: serverTimestamp() });
      const upd: Record<string, unknown> = { [bookPath]: book, ...tally(weekPath) };
      if (contestPath) Object.assign(upd, tally(contestPath)); // 대회 중 잡은 것만 집계
      try { await update(ref(db), upd); } catch (e) { forgetOwn(bookPath); throw e; } // 기억해 둔 값이 서버와 어긋났을 수 있다: 다음엔 다시 읽는다
      rememberOwn(bookPath, { ...book, f: b?.f || serverNow() });
      w.fishBooked();
      if (!f.junk) { w.events.emit('did', 'fish', 1); if (f.rarity >= 1) w.events.emit('did', 'rare', 1); } // 미션 · 첫걸음 (2026-12-30)
      // 재료를 얻으면 방금 낚은 한 줄 소식 끝에 덧붙이고 내 기록에 남긴다 (토스트는 띄우지 않는다: 자동 낚시에 하루 300번꼴로 뜬다)
      void dropChristmasMaterial(w.uid, !!f.junk).then((m) => { if (m) { w.note(`${caughtNote} · ${dropTag(m)}`); w.catchLog.add('fish', dropText(m)); } });
      if (counted) w.contest.noteCatch(pts); // 점수판을 보고 있으면 내 줄이 바로 오른다
      if (pts > 0) void w.wallet.earn(pts); // 점수만큼 코인
      if (!b) { const t = f.junk ? `${f.icon} 꽝 컬렉션에 추가: ${f.name}` : `${f.icon} 도감에 새로 등록: ${f.name}`; w.toast(t); w.catchLog.add('fish', t); }
      if (king && !b?.k) { const t = `👑 킹 도감에 새로 등록: ${f.name}`; w.toast(t); w.catchLog.add('fish', t); }
      // 종류별 서버 최고 기록 (더 클 때만). 킹 사이즈면 k 표시 (낚시 표지판에 👑)
      if (size > 0 && size > (this.bestSeen.get(f.id) ?? -1)) {
        runTransaction(ref(db, `fish/best/${f.id}`), (cur: FishBest | null) => (!cur || size > cur.s ? { u: w.uid, n: w.profile.nick, s: size, at: serverNow(), ...(king ? { k: 1 } : {}) } : undefined), { applyLocally: false })
          .then((res) => { this.bestSeen.set(f.id, (res.snapshot.val() as FishBest | null)?.s ?? size); if (res.committed) { const t = `🏆 ${f.name} 최고 기록 갱신! ${king ? '👑 ' : ''}${fmtSize(size)}`; w.toast(t); w.catchLog.add('fish', t); } })
          .catch(() => {});
      }
      // 소식은 지금처럼 영웅 이상만 (킹 사이즈를 전부 알리면 도배된다). 킹 사이즈면 왕관만 붙인다
      if (!f.junk && f.rarity >= ANNOUNCE_RARITY) {
        const feed: FishFeed = { u: w.uid, n: w.profile.nick, f: f.id, s: size, ts: serverTimestamp() as unknown as number, ...(king ? { k: 1 } : {}) };
        await set(push(ref(db, 'fish/feed')), feed);
      }
      this.net.stat('fish');
    } catch (e) {
      console.warn('fish save failed', e);
      w.toast('기록 저장에 실패했습니다.', true);
    } finally { this.saving = false; }
  }
}
