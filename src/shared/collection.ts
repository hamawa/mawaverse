// 수집 도감 공용 (물고기·곤충). 종류 목록은 DB(`{base}/defs`)가 우선이고 비어 있으면 코드 기본값. DOM/Firebase 의존 없음
export type Rarity = 0 | 1 | 2 | 3 | 4; // 일반, 희귀, 영웅, 전설, 신화
export const RARITY_NAME = ['일반', '희귀', '영웅', '전설', '신화'] as const;
// 신화는 2026-12-21(v101)에 1,000 → 10,000 으로 올렸다 (저장소 주인 결정: 확률에 비해 보상이 너무 작다. 물고기·곤충 모두).
//  규칙의 "한 마리에 느는 점수" 한도(fish/week · fish/contest · bug/week 의 p)는 가장 높은 등급 × 낚시 배수(2배) = 20,000 이다: 여기를 올리면 그 한도도 같이 (tests/ambience.test.mjs 가 본다)
export const RARITY_POINTS = [1, 5, 20, 100, 10000] as const;
export const RARITY_COLOR = ['#cfd8d2', '#6fb6ff', '#c58bff', '#ffd84d', '#ff6b9d'] as const;
export const MYTHIC: Rarity = 4;
// 신화(2026-11-09): 극악 확률. 낚싯대·잠자리채·미끼 같은 장비 배수와 무관하게 "w ÷ 그 시각 풀의 w 합계" 확률로만 뽑힌다 (관리자 화면의 확률 표시와 같다).
// 코인 보상 1000(대회 2000)은 지갑 규칙의 md 분기(하루 한 번, 10분 창 상한 제외)로 지급된다 (tools/gen-rules.cjs)

// dawn·rain (2026-11-18): 새벽(5시~7시 반: 낮밤 효과에서 동이 트는 시간)과 비 오는 동안(shared/weather.ts)
// snow (2026-11-23, 건의 반영): 눈이 오는 동안. 눈 오는 철(shared/season.ts snowSeason)의 비가 눈이다. 비 한정(rain)은 눈이 올 때도 나오지만 눈 한정은 눈일 때만 나온다.
// 곤충의 눈 한정은 그 가운데 크리스마스 철에만 나온다 (2026-12-30, bugs.ts bugSnow)
export type DefTime = 'lunch' | 'night' | 'contest' | 'dawn' | 'rain' | 'snow';
export const TIME_LABEL: Record<DefTime, string> = { lunch: '점심시간(12~13시)에만', night: '퇴근 후(18시 이후)에만', contest: '낚시 대회 중에만', dawn: '새벽(5시~7시 반)에만', rain: '비·눈이 오는 동안에만', snow: '눈이 오는 동안에만' };
export const DEF_TIMES: readonly DefTime[] = ['lunch', 'night', 'contest', 'dawn', 'rain', 'snow'];

export interface CollDef {
  id: string;
  name: string;
  icon: string;        // 이모지
  rarity: Rarity;
  junk?: boolean;      // 꽝: 점수 0, 크기 없음
  min: number;         // 크기 범위 (물고기 cm, 곤충 mm)
  max: number;
  w: number;           // 뽑힐 가중치
  time?: DefTime;      // 시간대 한정
  desc: string;
  on?: boolean;        // false 면 비활성: 뽑히지 않고, 이미 잡은 사람의 도감에만 남는다
}
// DB 형태: {base}/defs/{id}
export interface CollDefRecord { name: string; icon: string; rarity: Rarity; junk?: boolean; min: number; max: number; w: number; time?: DefTime; desc: string; on?: boolean; ord: number }
// pick 옵션: noJunk 꽝 제외, minRarity 그 등급 미만 제외(미끼: 희귀 이상만), boost 희귀 이상 가중치 배수(낚싯대), heroMul 영웅 이상 가중치 배수(지금은 안 씀), junkMul 꽝 가중치 배수(낚싯대),
// tierMul 등급 거듭제곱 배수(낚싯대 강화: 등급 r 의 가중치 × tierMul^r, 2026-11-10), contest 대회 한정 종 포함. 신화에는 어느 배수도 안 붙는다
export interface PickOpt { noJunk?: boolean; minRarity?: number; boost?: number; heroMul?: number; junkMul?: number; tierMul?: number; mythMul?: number; contest?: boolean; rain?: boolean; snow?: boolean } // rain: 지금 비가 온다 (비 한정 종 포함), snow: 지금 눈이 온다 (눈 한정 종 포함)

export function timeActive(t: DefTime | undefined, d = new Date(), contest = false, rain = false, snow = false): boolean {
  if (!t) return true;
  if (t === 'contest') return contest;
  if (t === 'rain') return rain;
  if (t === 'snow') return snow;
  const h = d.getHours();
  if (t === 'dawn') { const m = h * 60 + d.getMinutes(); return m >= 300 && m < 450; }
  if (t === 'lunch') return h === 12;
  return h >= 18 || h < 5; // 퇴근 후 (새벽 포함)
}

export class Collection {
  private defs: CollDef[];
  private byIdMap: Map<string, CollDef>;
  private defaultMap: Map<string, CollDef>;

  constructor(public readonly defaults: CollDef[]) {
    this.defs = defaults;
    this.byIdMap = new Map(defaults.map((f) => [f.id, f]));
    this.defaultMap = new Map(defaults.map((f) => [f.id, f]));
  }
  // 현재 목록 (비활성 포함)
  list(): CollDef[] { return this.defs; }
  active(): CollDef[] { return this.defs.filter((f) => f.on !== false); }
  set(list: CollDef[] | null): void {
    this.defs = list && list.length ? list : this.defaults;
    this.byIdMap = new Map(this.defs.map((f) => [f.id, f]));
  }
  byId(id: string): CollDef | undefined { return this.byIdMap.get(id); }
  isDefault(id: string): boolean { return this.defaultMap.has(id); }
  defaultById(id: string): CollDef | undefined { return this.defaultMap.get(id); }

  // 그 시각에 뽑힐 수 있는 목록
  pool(d = new Date(), list = this.active(), contest = false, rain = false, snow = false): CollDef[] { return list.filter((f) => timeActive(f.time, d, contest, rain, snow)); }
  // 관리자 화면용: 그 풀에서 id 가 뽑힐 확률 (0~1)
  chance(id: string, pool: CollDef[]): number {
    const total = pool.reduce((s, x) => s + x.w, 0);
    const f = pool.find((x) => x.id === id);
    return f && total > 0 ? f.w / total : 0;
  }
  // 가중치로 하나 고른다. 관리자가 전부 꺼 두었으면 기본 목록에서
  pick(rand = Math.random, d = new Date(), opt?: PickOpt): CollDef {
    let pool = this.pool(d, this.active(), !!opt?.contest, !!opt?.rain, !!opt?.snow);
    if (!pool.length || pool.every((f) => f.w <= 0)) pool = this.pool(d, this.defaults, !!opt?.contest, !!opt?.rain, !!opt?.snow);
    // 신화는 장비·미끼 배수를 타지 않도록 먼저 따로 굴린다 (확률 = w / 풀 전체 w)
    const myth = pool.filter((f) => !f.junk && f.rarity >= MYTHIC);
    if (myth.length) {
      let r = rand() * pool.reduce((s, f) => s + f.w, 0);
      const mm = opt?.mythMul && opt.mythMul > 0 ? opt.mythMul : 1; // 킹 낚싯대 각성 (2026-12-14): 신화만 이 배수를 탄다. 그 밖의 장비·미끼 배수는 전처럼 신화에 붙지 않는다
      for (const f of myth) { r -= f.w * mm; if (r <= 0) return f; }
      pool = pool.filter((f) => f.junk || f.rarity < MYTHIC);
    }
    if (opt?.noJunk && pool.some((f) => !f.junk)) pool = pool.filter((f) => !f.junk);
    if (opt?.minRarity && pool.some((f) => !f.junk && f.rarity >= opt.minRarity!)) pool = pool.filter((f) => !f.junk && f.rarity >= opt.minRarity!);
    const wOf = (f: CollDef) => (f.junk ? f.w * (opt?.junkMul ?? 1) : f.w * (opt?.boost && f.rarity >= 1 ? opt.boost : 1) * (opt?.heroMul && f.rarity >= 2 ? opt.heroMul : 1) * (opt?.tierMul && opt.tierMul !== 1 && f.rarity >= 1 ? Math.pow(opt.tierMul, f.rarity) : 1));
    const total = pool.reduce((s, f) => s + wOf(f), 0);
    let r = rand() * total;
    for (const f of pool) { r -= wOf(f); if (r <= 0) return f; }
    return pool[pool.length - 1];
  }
  // 크기. 작은 쪽으로 치우친 분포라 큰 놈은 드물다. 최대 10 미만 종은 소수점 한 자리
  rollSize(f: CollDef, rand = Math.random): number {
    if (f.junk) return 0;
    const v = f.min + (f.max - f.min) * Math.pow(rand(), 1.6);
    return f.max < 10 ? Math.round(v * 10) / 10 : Math.round(v);
  }

  // 킹 사이즈 (킹 낚싯대, 2026-11-11): 그 종의 최대 크기 × 1.5~2.0. 큰 쪽일수록 드물다. 보통 낚시로는 최대 크기를 넘지 못하므로 항상 기존 기록보다 크다
  rollKingSize(f: CollDef, rand = Math.random): number {
    if (f.junk) return 0;
    const v = f.max * (1.5 + 0.5 * Math.pow(rand(), 1.6));
    return f.max < 10 ? Math.round(v * 10) / 10 : Math.round(v);
  }

  toRecord(f: CollDef, ord: number): CollDefRecord {
    const r: CollDefRecord = { name: f.name, icon: f.icon, rarity: f.rarity, min: f.min, max: f.max, w: f.w, desc: f.desc, ord };
    if (f.junk) r.junk = true;
    if (f.time) r.time = f.time;
    if (f.on === false) r.on = false;
    return r;
  }
  // DB 값 → 목록 (ord 순). 비어 있거나 쓸 수 있는 항목이 없으면 null (= 기본 목록 사용)
  fromDb(v: Record<string, Partial<CollDefRecord>> | null | undefined): CollDef[] | null {
    if (!v || typeof v !== 'object') return null;
    const out: CollDef[] = [];
    for (const [id, r] of Object.entries(v)) {
      if (!r || typeof r.name !== 'string' || !r.name || typeof r.w !== 'number') continue;
      const rarity = (typeof r.rarity === 'number' && r.rarity >= 0 && r.rarity <= MYTHIC ? Math.floor(r.rarity) : 0) as Rarity;
      const f: CollDef = {
        id, name: r.name, icon: typeof r.icon === 'string' && r.icon ? r.icon : '❔', rarity,
        min: Number(r.min) || 0, max: Number(r.max) || 0, w: Math.max(0, r.w), desc: typeof r.desc === 'string' ? r.desc : '',
      };
      if (r.junk) f.junk = true;
      if (DEF_TIMES.includes(r.time as DefTime)) f.time = r.time as DefTime;
      if (r.on === false) f.on = false;
      out.push(f);
    }
    const ord = (id: string) => Number(v[id]?.ord) || 0;
    out.sort((a, b) => (ord(a.id) - ord(b.id)) || a.id.localeCompare(b.id));
    return out.length ? out : null;
  }
  // 기본 목록을 DB 형태로 (관리자 "기본 목록" 버튼)
  defaultRecord(): Record<string, CollDefRecord> {
    const o: Record<string, CollDefRecord> = {};
    this.defaults.forEach((f, i) => { o[f.id] = this.toRecord(f, i); });
    return o;
  }
}

export function pointsOf(f: CollDef): number { return f.junk ? 0 : RARITY_POINTS[f.rarity]; }

// ---- DB 레코드 (물고기·곤충 공용) ----
export interface BookEntry { c: number; m: number; f: number; k?: number }   // {base}/book/{uid}/{id}: 마릿수, 최대 크기, 처음 잡은 시각, k: 킹 사이즈로 잡은 마릿수(물고기만, 2026-11-11)
export interface WeekEntry { n: string; p: number; c: number; at: number }   // {base}/week/{weekKey}/{uid}: 닉, 점수, 마릿수, 마지막 시각
export interface BestEntry { u: string; n: string; s: number; at: number; k?: number }   // {base}/best/{id}: 서버 최고 기록. k=1 이면 킹 사이즈
export interface FeedEntry { u: string; n: string; f: string; s: number; ts: number; k?: number } // {base}/feed/{pushId}: 영웅 이상 공지. k=1 이면 킹 사이즈
// 신화 등급 소식의 글: 화면 가운데 배너(title · sub)와 채팅창 한 줄(line). 채팅창에도 남기는 것은 2026-12-22 (v104, 저장소 주인 요청: 배너는 잠깐 떴다 사라져서 놓치는 사람이 생긴다)
export function mythicNews(e: Pick<FeedEntry, 'n' | 'k'>, f: { icon: string; name: string }, verb: string, size: string): { title: string; sub: string; line: string } {
  const say = (particle: string) => `${f.icon} ${e.n} 님이 신화 등급 ${f.name}${particle} ${verb}!`, big = `${e.k ? '👑 킹 사이즈 ' : ''}${size}`;
  const c = f.name.charCodeAt(f.name.length - 1) - 0xac00; // 채팅에 남는 줄은 받침에 맞는 조사로 (한글이 아닌 글자로 끝나면 배너처럼 둘 다 적는다)
  return { title: say('을(를)'), sub: `${big} · 서버 전체에 단 하나의 순간`, line: `${say(c < 0 || c > 11171 ? '을(를)' : c % 28 ? '을' : '를')} (${big})` };
}
