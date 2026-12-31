// 펫의 특성: 언제 무엇을 하는가 (그리는 것은 game/cosmetics.ts drawPet 과 game/petart.ts).
// 처음 여덟 마리는 2026-11-20 부터 있었고, 나머지 열여섯 마리는 2026-12-29 에 넣었다 (저장소 주인 요청: "나중에 나온 펫들은 특성이 없다. 조금 겹쳐도 된다"). 반딧불이는 2026-12-30.
// 보는 재미뿐이다. 종류별 능력 차이는 밸런스 때문에 2026-11-10 에 없앴고 되살리지 않는다: 여기서 걸음·채집·방어를 바꾸지 말 것.
// 화면마다 이미 아는 것(멈춰 있는가 · 맞았는가 · 밤인가 · 비가 오는가)으로 스스로 정한다. 남의 주인에게 일어난 일을 아는 법은 petseen.ts (2026-12-30: 그전에는 밀치기·끌기·낚시에 대한 반응이 주인에게만 보였다)
// 두 가지로 나뉜다:
//  ① petTrait: 주인에게 일어난 일이나 때에 따라 하는 것. 데리고 다니는 펫만 한다 (world.petLook)
//  ② petMotion: 종류만으로 정해지는 몸짓. 집 안을 돌아다니는 펫 · 밭을 맡은 펫 · 클럽의 펫도 한다
// 그 밖의 둘은 다른 곳에 있다: 앵무새의 따라 말하기(shop.ts parrotEcho · render.ts), 슬라임의 빛깔(cosmetics.ts slimeCanvas).
// 펫을 더하면 특성도 하나 넣을 것 (tests/pettrait.test.mjs 가 특성 없는 펫을 찾는다)

export interface PetMood {
  idle: number;    // 주인이 멈춰 있은 시간 (ms)
  hit: number;     // 주인이 맞거나 밀린 뒤 흐른 시간 (ms. 없으면 아주 큰 값)
  block: number;   // 갑옷이나 펫이 막은 뒤 흐른 시간 (ms)
  cheer: number;   // 주인이 낚은 뒤 흐른 시간 (ms). 남이 낚은 것은 전송되지 않아서 어림한다 (petseen.ts seenCheer)
  moving: boolean; // 주인이 걷는 중
  perch: boolean;  // 앉은 주인의 머리 위에 올라앉아 있다
  clock: number;   // 가끔 하는 짓의 시계 (petClock: 사람마다 어긋난다. 서버 시각이라 모든 화면에서 같은 때에 한다)
  night: boolean;
  rain: boolean;   // 비 (눈은 아니다)
  snow: boolean;   // 눈이 내리는 중
}
// act: 특성이 시작된 뒤 흐른 시간 (ms). 하고 있지 않으면 없다. 무엇을 하는지는 펫의 종류로 안다
export interface PetAct { act?: number; say?: string; sleep?: boolean; hide?: boolean; puff?: boolean; awake?: boolean } // awake: 밤의 부엉이

export const PET_QUIET_MS = 4000; // 주인이 이만큼 멈춰 있으면 저마다의 짓을 시작한다
export const PET_HURT_MS = 2500;  // 주인이 맞았을 때의 반응이 이어지는 시간

export const PET_ALARM: readonly string[] = ['pethedgehog', 'petoctopus', 'petbone']; // 막았을 때도 반응하는 펫 (petTrait 의 alarm)

// 사람마다 다른 시계: 여럿이 같은 펫을 데리고 있어도 한꺼번에 울지 않게
export function petClock(uid: string, now: number): number {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) % 600000;
  return now + h;
}

export function petTrait(id: string, m: PetMood): PetAct {
  const hurt = m.hit >= 0 && m.hit < PET_HURT_MS;
  // 맞았거나 막았다. 8레벨부터는 펫이 전부 막아서, 맞았을 때만 하면 다 키운 펫의 특성은 영영 볼 수 없다
  const struck = Math.min(m.hit >= 0 ? m.hit : Infinity, m.block >= 0 ? m.block : Infinity), alarm: PetAct = struck < PET_HURT_MS ? { act: struck } : {};
  const since = (ms: number): PetAct => (m.idle >= ms ? { act: m.idle - ms } : {});
  // every 마다 ms 동안. 지금 하는 중이면 시작한 뒤 흐른 시간, 아니면 -1
  const turn = (every: number, ms: number): number => { const t = m.clock % every; return t < ms ? t : -1; };
  switch (id) {
    // ---- 2026-11-20 ----
    case 'petcat': return { sleep: m.idle > 6000 };                                       // 주인이 가만히 있으면 존다
    case 'petturtle': return { hide: hurt };                                              // 주인이 맞으면 등껍질 속으로
    case 'pethamster': return { puff: m.cheer >= 0 && m.cheer < 3000 };                   // 주인이 낚으면 볼 빵빵
    case 'petdog': return m.cheer >= 0 && m.cheer < 1200 ? { say: '멍!' } : {};            // 주인이 낚으면 멍! (폴짝 뛰는 것은 world.petLook)
    case 'petchick': return !m.moving && turn(11000, 1200) >= 0 ? { say: '삐약' } : {};    // 가끔 삐약
    // ---- 2026-12-29 ----
    case 'petmole': return m.perch ? {} : since(PET_QUIET_MS);                            // 땅을 파고 들어가 머리만 내민다 (digDepth). 주인 머리 위에서는 안 판다
    case 'pethedgehog': return alarm;                                                     // 주인이 맞거나 막으면 가시를 세우고 몸을 만다
    case 'petoctopus': return alarm;                                                      // 주인이 맞거나 막으면 먹물을 뿜는다
    case 'petraccoon': return m.cheer >= 0 && m.cheer < 3200 ? { act: m.cheer, say: m.cheer > 300 && m.cheer < 2900 ? '냠냠' : undefined } : {}; // 주인이 낚으면 한 마리 얻어먹는다
    case 'petbat': return m.idle > 5000 ? (m.perch ? { sleep: true } : { sleep: true, act: m.idle - 5000 }) : {}; // 거꾸로 매달려 잔다
    case 'petpanda': return since(PET_QUIET_MS);                                          // 대나무를 먹는다
    case 'petfox': return since(PET_QUIET_MS);                                            // 여우불 둘이 둘레를 돈다
    case 'petsheep': {                                                                    // 양을 세다가 잠든다
      const n = Math.floor((m.idle - 3000) / 1500);
      return n < 0 ? {} : n < SHEEP_COUNT.length ? { say: SHEEP_COUNT[n] } : { sleep: true };
    }
    case 'petowl': {                                                                      // 낮에는 졸고 밤에는 눈을 빛내며 가끔 운다
      if (!m.night) return { sleep: m.idle > PET_QUIET_MS };
      return turn(13000, 1300) >= 0 ? { awake: true, say: '부엉' } : { awake: true };
    }
    case 'petrobot': { const t = turn(12000, 1300); return t >= 0 ? { act: t, say: '삐빅' } : {}; }  // 가끔 삐빅 (안테나 불이 빨리 깜빡인다)
    case 'petdragon': { const t = turn(9000, 1600); return t >= 0 ? { act: t } : {}; }              // 가끔 작은 불을 뿜는다
    case 'petfrog': {                                                                     // 가끔 개굴, 비가 오면 자주 개굴개굴
      if (m.moving) return {};
      const t = m.rain ? turn(4500, 1800) : turn(12000, 1200);
      return t >= 0 ? { act: t, say: m.rain ? '개굴개굴' : '개굴' } : {};
    }
    // ---- 2026-12-30 ----
    case 'petfirefly': return m.night ? since(PET_QUIET_MS) : {};                         // 밤에 주인이 가만히 있으면 작은 불빛 친구들이 모여든다
    // ---- 2026-12-31 ----
    case 'petbone': return alarm.act !== undefined ? { act: alarm.act, say: alarm.act >= 300 && alarm.act < 2000 ? '와르르' : undefined } : {}; // 맞거나 막으면 와르르 무너졌다가 다시 일어선다
    case 'petpig': return m.cheer >= 0 && m.cheer < 1600 ? { act: m.cheer, say: m.cheer >= 700 ? '짤랑' : undefined } : {};                   // 주인이 낚으면 머리에 동전이 떨어지고 짤랑
    case 'petmushroom': return (m.rain || m.snow) && !m.perch && !m.moving ? since(1500) : {}; // 비나 눈이 올 때 가만히 있으면 작은 버섯 셋이 돋아난다 (머리 위에서는 안 돋는다)
  }
  return {};
}
export const SHEEP_COUNT: readonly string[] = ['양 한 마리', '양 두 마리', '양 세 마리'];

// 종류만으로 정해지는 몸짓
export interface PetMotion {
  hop: number;     // 걸을 때 통통 튀는 높이 (px)
  dx: number;      // 옆으로 비킨 거리 (px)
  lift: number;    // 떠 있는 높이 (px)
  lean: number;    // 기울기 (머리 쪽이 옆으로 밀리는 비율)
  alpha: number;   // 또렷함
  up: boolean;     // 날개를 든 그림
  sx?: number;     // 가로 늘이기 (두부)
  sy?: number;     // 세로 늘이기 (두부)
}
// step: 지금 걷는 칸의 번호 (한 칸마다 번갈아 기울게). now 0 은 멈춘 그림(상점 · 프로필 카드)이다: 또렷하고 비키지 않은 모습이 나온다
export function petMotion(id: string, now: number, moving: boolean, moveT: number, step: number): PetMotion {
  const o: PetMotion = { hop: 2, dx: 0, lift: 0, lean: 0, alpha: 1, up: false };
  switch (id) {
    case 'petrabbit': case 'petfrog': o.hop = 6; break;                                    // 높이 깡충깡충 · 폴짝폴짝
    case 'petpenguin': if (moving) { o.hop = 1; o.lean = Math.sin(moveT * Math.PI) * (step % 2 ? 0.34 : -0.34); } break; // 뒤뚱뒤뚱
    case 'petghost': o.hop = 0; o.lift = 3 + 2 * Math.sin(now / 700); o.alpha = 0.7 + 0.3 * Math.cos(now / 900); break;  // 둥둥 떠서 흐려졌다 또렷해졌다
    case 'petbee': o.hop = 0; o.dx = 4 * Math.sin(now / 420); o.lift = 4 + 2 * Math.sin(now / 210); o.up = Math.floor(now / 70) % 2 === 1; break; // 8자로 붕붕
    case 'petfirefly': o.hop = 0; o.dx = 3.5 * Math.sin(now / 1100); o.lift = 4 + 2 * Math.sin(now / 640); o.up = Math.floor(now / 80) % 2 === 1; break; // 느릿느릿 떠다닌다
    case 'petbat': o.hop = 0; o.lift = 3 + 1.5 * Math.sin(now / 280); o.up = Math.floor(now / 150) % 2 === 1; break;     // 파닥파닥
    case 'petsnow': o.hop = 0; break;                                                      // 뛰지 않고 땅을 굴러간다
    case 'petdice': o.hop = 4; break;                                                      // 튀면서 굴러간다 (어느 쪽으로 도는지는 diceRoll)
    case 'pettofu': o.hop = 0; if (moving) { const s = Math.sin(moveT * Math.PI * 2); o.sx = 1 + s * 0.13; o.sy = 1 - s * 0.16; } break; // 걸을 때 말랑말랑 출렁인다
  }
  return o;
}

// 반딧불이의 불: 확 켜졌다가 천천히 꺼진다 (0 꺼짐 ~ 1 가장 밝음). 시각 0(상점 · 프로필 카드의 멈춘 그림)은 가장 밝을 때다
export const FIREFLY_MS = 2600, FIREFLY_ON_MS = 260, FIREFLY_FADE_MS = 1700;
export function fireflyGlow(now: number): number {
  const t = (((now + FIREFLY_ON_MS) % FIREFLY_MS) + FIREFLY_MS) % FIREFLY_MS;
  return t < FIREFLY_ON_MS ? t / FIREFLY_ON_MS : Math.max(0, 1 - (t - FIREFLY_ON_MS) / FIREFLY_FADE_MS);
}

// 두더지가 땅속으로 들어간 깊이 (펫 그림의 칸). 0.5초에 파고 들어가 머리만 내밀고, 5.2초마다 쏙 들어갔다가 다시 올라온다 (두더지 잡기의 두더지처럼)
export const DIG_PEEK = 2, DIG_ALL = 10, DIG_CYCLE_MS = 5200;
export function digDepth(t: number): number {
  if (t < 500) return Math.max(0.01, (DIG_PEEK * t) / 500);
  const c = (t - 500) % DIG_CYCLE_MS;
  if (c < 3400) return DIG_PEEK;
  if (c < 3580) return DIG_PEEK + ((DIG_ALL - DIG_PEEK) * (c - 3400)) / 180;
  if (c < 4400) return DIG_ALL;
  if (c < 4580) return DIG_ALL - ((DIG_ALL - DIG_PEEK) * (c - 4400)) / 180;
  return DIG_PEEK;
}

// 진저브레드의 과자 부스러기: 걷는 동안 지나온 자리에 떨어뜨리고 CRUMB_LIFE_MS 동안 남는다 (칸 좌표)
export interface Crumb { x: number; y: number; at: number }
export const CRUMB_GAP_MS = 90, CRUMB_LIFE_MS = 1100;
export function dropCrumbs(list: readonly Crumb[], x: number, y: number, moving: boolean, now: number): Crumb[] {
  const out = list.filter((c) => now - c.at < CRUMB_LIFE_MS && now >= c.at);
  if (moving && (!out.length || now - out[out.length - 1].at >= CRUMB_GAP_MS)) out.push({ x, y, at: now });
  return out;
}

// 눈덩이 크기 변화: 걸으면 20칸에 걸쳐 커지고, 멈추면 30초에 걸쳐 작아진다 (순간이동은 걸음으로 치지 않는다)
export interface SnowState { g: number; x: number; y: number; at: number; stillMs: number }
export const SNOW_GROW_TILES = 20, SNOW_MELT_MS = 30000, SNOW_PUDDLE_WAIT_MS = 1000, SNOW_TELEPORT_TILES = 2;
export function stepSnow(prev: SnowState | undefined, x: number, y: number, moving: boolean, now: number): SnowState {
  if (!prev) return { g: 0, x, y, at: now, stillMs: 0 };
  const dist = Math.hypot(x - prev.x, y - prev.y), dt = Math.max(0, now - prev.at);
  if (dist > SNOW_TELEPORT_TILES) return { g: Math.max(0, prev.g - dt / SNOW_MELT_MS), x, y, at: now, stillMs: 0 }; // 한참 안 보이다가 다른 자리에 나타난 것도 여기로 온다: 그동안 녹았다
  if (dist > 1e-4 || moving) return { g: Math.min(1, prev.g + dist / SNOW_GROW_TILES), x, y, at: now, stillMs: 0 };
  return { g: Math.max(0, prev.g - dt / SNOW_MELT_MS), x, y, at: now, stillMs: prev.stillMs + dt };
}

// 주사위: 멈춘 칸으로 눈이 정해진다 (모든 화면이 같은 눈을 본다. 미리 알 수 있으니 와가 오가는 곳에 쓰지 말 것)
function mix(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export function diceFace(x: number, y: number): number { return 1 + (mix(Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) % 6); }
// 구르는 동안의 한 장면. axis 0 옆으로 돈다 · 1 앞뒤로 넘어간다 · 2 팽이처럼 돈다. a · b 보이는 면 (멈출 눈과 관계없다) · k 그 바퀴의 몇째 장면
export interface DiceRoll { axis: 0 | 1 | 2; dir: 1 | -1; a: number; b: number; k: number }
export const DICE_FRAME_MS = 70, DICE_TURN = 3, DICE_SETTLE_MS = 180; // SETTLE: 걸음 사이의 틈에 눈이 비치지 않게 이만큼 더 굴린다
export function diceRoll(clock: number): DiceRoll {
  const f = Math.floor(clock / DICE_FRAME_MS), turn = Math.floor(f / DICE_TURN), k = f - turn * DICE_TURN, r = mix(turn), axis = (((turn % 3) + 3) % 3) as 0 | 1 | 2;
  const a = axis ? r % 6 : mix(f + 7919) % 6; // 옆으로 돌 때는 면이 통째로 보여서 장면마다 바꾼다
  return { axis, dir: r & 64 ? 1 : -1, a: a + 1, b: ((a + 1 + ((r >>> 8) % 5)) % 6) + 1, k };
}
