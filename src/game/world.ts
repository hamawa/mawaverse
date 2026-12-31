import { ref, get, set, onValue } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow } from '../firebase/db';
import { changeNick, changePassword, logout, idPathKey, withdraw } from '../firebase/auth';
import { hoursState, clientBlocked, WARN_MESSAGE } from '../shared/hours';
import { HOLIDAYS, BREAKS, BLOCK_MESSAGE } from '../shared/schedule';
import { planKick, kickBlock, kickWaveTargets, KICK_SPEND_POINTS, KICK_EMOTE, type KickTile, type KickState, type KickPlan } from '../shared/flyingkick';
import { TILE, STEP_MS, HOOK_SLIDE_MS, BELL_COOLDOWN_MS, PUSH_COOLDOWN_MS, PUSH_STUN_MS, WATER_TURN_HOLD_MS, DEFAULT_CONFIG, normalizeRaceHours, raceHoursOf } from '../shared/config';
import type { RaceHours } from '../shared/derby/time';
import type { Dir, PlayerState, UserProfile, ServerConfig, RoomState } from '../shared/types';
import { randomId, el, lerp } from '../shared/util';
import { Engine } from './engine';
import { Input } from './input';
import { Emitter } from './emitter';
import { render, poseForEmote, TEND_PET_DX, TEND_PET_DY, type Entity, type Bubble } from './render';
import { faceChairs, buildDefaultMap, buildPortalGarden, buildGoldMine, buildPondMap, fishSpots, PRANK_DONE, objectAt, buildClubMap, buildRaceParkMap, CLUB_FLOOR, CLUB_DANCERS, djDeckFor, RACE_STANDS, buildHomeMap, HOME_EXIT_ZONE, portalNear, portalDests, sanitizeMap, isWalkable, isWater, roomAt, roomSeat, findFreeTile, isSeatAt, startSpot, homeYardTop, nearZone, type MapData, type Zone, type PortalDest } from './map';
import { MAIN_MAP_ID, GOLD_MINE_MAP_ID, WINTER_MAP_ID, CLUB_MAP_ID, RACE_PARK_MAP_ID, playerMapId, isHomeMapId, homeMapId, homeOwnerOf } from '../shared/maps';
import { mapSource, parseSavedMap, arrivalTile, savedMapId, portalBlock, portalYields, primaryOnlyRoom, destView, whereLabel, MAP_INFO, PRIMARY_ONLY_ROOM_MSG } from './portal';
import { openPortalPicker } from './portalui';
import { derbyFrame, derbyCaption, derbySoundEvents, derbyHoofActive, derbyFocusAt, snapshotInput, DERBY_CYCLE_MS, DERBY_HOOF_INTERVAL_MS, type DerbyShowInput, type DerbyFrame, type DerbyFieldSnapshot } from './derbyshow';
import { DerbyView, DerbyLive, derbyRaceCap } from './derbyview';
import type { DerbyWhere } from './derbyui';
import { Net } from './net';
import { Chat } from './chat';
import { Rooms } from './rooms';
import { Hud, toast, catchNote, banner, contextMenu, modal, modalOpen, cover, onWindows, enterTaken, promptModal, confirmModal, avatarPicker, closeMenu, type MenuItem } from './ui';
import { CatchLog } from './catchlog';
import { Pets } from './pets';
import { PetRide } from './petride';
import { SlotPanel } from './slotui';
import { DuelMgr } from './duel';
import { PokerMgr } from './poker';
import { PokerPanel } from './pokerui';
import { DrawMgr } from './draw';
import { DrawPanel } from './drawui';
import { DRAW_ROOM } from '../shared/draw';
import { MafiaMgr } from './mafia';
import { MafiaHud, openMafiaLobby } from './mafiaui';
import { openBoard } from './boardui';
import { openFishBook } from './fishui';
import { WalletMgr } from './wallet';
import { ContestMgr } from './contest';
import { WeekTopMgr } from './weektop';
import { BugHunt } from './bugs';
import { TossMgr } from './toss';
import { openMole } from './moleui';
import { gameLinkOf } from '../shared/links';
import { CampfireMgr } from './campfire';
import { CAMPFIRE_WOOD } from '../shared/campfire';
import { SnowmenMgr } from './snowmen';
import { DigMgr } from './dig';
import { MineMgr } from './mine';
import { HomeMgr, homeOpen } from './home';
import { openHome, openFurniturePicker, openFurnitureEdit, openGuestbook } from './homeui';
import { FarmMgr } from './farm';
import { farmInteract } from './farmui';
import { ChristmasMgr, treeTaken, fountainSpot } from './christmas';
import { BELL_EMOTE, bellSpot, inBell, nearBell, bellCenter, bellVolume, WAVE_MS, WAVE_MAX, type BellView } from './bell';
import { openChristmasPanel } from './christmasui';
import { StockMgr } from './stock';
import { DjMgr } from './dj';
import { DjPanel } from './djui';
import { PhoneTv, type TvMode } from './phone';
import { openPhone } from './phoneui';
import { ContestBoard } from './contestui';
import { pinLearned, keyHint } from './pressui';
import { UsePanel } from './usepanel';
import { StockMini } from './stockmini';
import { DJ_DEAD_CODES, tvShare } from '../shared/youtube';
import { openStock } from './stockui';
import { TreeMgr } from './trees';
import { type HomeData, homeTier, furnitureOf, canTurn, CHOP_SWINGS, SLEEP_MS } from '../shared/home';
import { bobberNear } from '../shared/fish';
import { PONDS, pondThemeAt, prankAt, grudgeAt, grudgeHint } from '../shared/pond';
import { trophyView } from '../shared/trophy';
import { fmtGold } from '../shared/mine';
import { openDigMap } from './digui';
import { MiniMap, type MiniView } from './minimap';
import { fmtLeft } from '../shared/contest';
import { openShop } from './shopui';
import { fishDuelMarked } from '../shared/duel';
import { MAWAPHONE_ID, batModeText, batResultText, BAT_CHECK_MS, type BatKind, PET_NAME_FEE, PET_NAME_MAX, cleanPetName, fmtCoins, AVATAR_FEE, NICK_FEE, AVATAR_TICKET, NICK_TICKET, priceOf, PUSH_COOLDOWN_BY_TIER, pushTierOf, itemById, PET_IDS, guardedOf, kickCostText, guardBrokenOf, assignBats, GUARD_BREAK_MS, SKI_GLOVES_ID, SKI_GLOVES_EQ, CUSTOM_TITLE_ID, TITLE_NAME_FEE, TITLE_NAME_MAX, cleanTitleName, titleNameError } from '../shared/shop';
import { SnowfightState, snowGateAt, snowfightAction, SNOW_PACK_HINT, SNOW_THROW_HINT, type SnowGate } from './snowfight';
import { TASK_FOOTPRINT, FOG_RADIUS, MAFIA_VIEW } from '../shared/mafia';
import { dirVec, frontTiles, seatPullTiles } from './area';
import { openRoulette, watchRouletteFeed } from './rouletteui';
import { MissionMgr } from './mission';
import { FirstMgr } from './first';
import { FirstCard, openFirstEnd } from './firstui';
import { openMissions } from './missionui';
import { openGuide } from './guideui';
import { askInChat, type GuideCtx } from '../shared/guide';
import { WinterPlay } from './winterplay';
import { SnowPenaltyMgr } from './snowpenalty';
import { snowActive } from '../shared/snowpenalty';
import { Fishing } from './fishing';
import { sfx, setScene, setRain, stopSound, soundOn, setSoundOn, type Scene } from './audio';
import { shootPhoto, showPhoto, photoFlash } from './photo';
import { AchMgr } from './achieve';
import { FishTitleMgr } from './fishtitle';
import { MegaMgr } from './mega';
import { BdayMgr } from './birthday';
import { openCake, openMyBday } from './bdayui';
import { hushVoices, sayChat, warmVoice } from './voice';
import { voiceOf, type Voice } from '../shared/voice';
import { FISH_TITLE_ID, stageName } from '../shared/fishtitle';
import { openAchievements } from './achieveui';
import { openProfile } from './cardui';
import { SellMgr } from './sell';
import { GiveMgr } from './give';
import { GIVE_MIN, parseGive, giveProblem, giveFullText, giveAskText, gaveText } from '../shared/give';
import { cardOf, encodeCard, type CardPick } from '../shared/card';
import { PHOTO_COUNT_FROM, PHOTO_COUNT_MS } from '../shared/photo';
import { fireworkLevel, fireworkBursts, newYearCount, newYearGreeting, FW_RISE_MS } from '../shared/newyear';
import { ACH_TOTAL } from '../shared/achieve';
import { weatherLevel } from '../shared/weather';
import { snowSeason, treeLook, xmasSeason, xmasEvent, arborDay, type TreeLook } from '../shared/season';
import { dayTint, isNight, kstMinuteOfDay, type DayTint } from '../shared/daylight';
import { petTrait, petClock, dropCrumbs, stepSnow, SNOW_PUDDLE_WAIT_MS, diceFace, DICE_SETTLE_MS, PET_ALARM, type Crumb, type SnowState } from '../shared/pettrait';
import { petSeen, seenCheer } from '../shared/petseen';
import { HomePets, ownedPets, type RoamPet } from './homepets';
import { startWakeLock } from './wakelock';
import { openHelp, setHelpLinks, toggleHelp } from './helpui';
import { openSettings } from './settingsui';
import { applyPrefs, prefs, setPrefs, stealthOn, type NamesMode } from './prefs';
import { CrowdLabels } from '../shared/overlap';
import { StealthPanel } from './stealth';
import type { WorldCtx, WorldEvents, RemotePlayer, LocalPlayer } from './state';

export async function loadActiveMap(): Promise<MapData> {
  const fallback = buildDefaultMap();
  try {
    const cfg = (await get(ref(db, 'config/activeMap'))).val() as string | null;
    const id = cfg || 'default';
    // 맵은 42KB 라 접속할 때마다 받으면 아깝다: 수정 시각(updatedAt)만 먼저 읽고, 브라우저에 둔 사본과 같으면 그걸 쓴다 (2026-11-10).
    // 관리자 맵 편집기는 저장할 때 updatedAt 을 올린다. admin SDK 로 맵을 고칠 때도 꼭 같이 올릴 것 (안 올리면 사본을 가진 사람에게 반영되지 않는다)
    const cacheKey = `mv-map-${id}`;
    const stamp = (await get(ref(db, `maps/${id}/updatedAt`))).val() as number | null;
    if (typeof stamp === 'number') {
      try {
        const c = JSON.parse(localStorage.getItem(cacheKey) || 'null') as { at?: number; v?: unknown } | null;
        if (c && c.at === stamp && c.v) { const m = sanitizeMap(c.v as Parameters<typeof sanitizeMap>[0], fallback); if (m !== fallback) return m; }
      } catch { /* 사본이 깨졌으면 새로 받는다 */ }
    }
    const s = await get(ref(db, `maps/${id}`));
    if (s.exists()) {
      const raw = s.val();
      if (typeof raw?.updatedAt === 'number') { try { localStorage.setItem(cacheKey, JSON.stringify({ at: raw.updatedAt, v: raw })); } catch { /* 저장 공간이 없으면 캐시 없이 */ } }
      return sanitizeMap(raw, fallback);
    }
  } catch (e) { console.warn('map load failed, using default', e); }
  return fallback;
}

// 포탈 목적지 맵: main 은 위의 활성 맵, 포탈 정원은 코드에 든 맵, 그 밖의 id 는 저장된 maps/{id} 를 엄격하게 (없거나 깨졌으면 오류. 기본 맵으로 바꿔치지 않는다).
// 저장된 맵도 활성 맵과 같은 updatedAt 사본(localStorage)을 쓴다
async function loadSavedMap(id: string): Promise<MapData> {
  const cacheKey = `mv-map-${id}`;
  const stamp = (await get(ref(db, `maps/${id}/updatedAt`))).val() as number | null;
  if (typeof stamp === 'number') {
    try {
      const c = JSON.parse(localStorage.getItem(cacheKey) || 'null') as { at?: number; v?: unknown } | null;
      if (c && c.at === stamp && c.v) return parseSavedMap(c.v, id);
    } catch { /* 사본이 깨졌으면 새로 받는다 */ }
  }
  const raw = (await get(ref(db, `maps/${id}`))).val();
  const m = parseSavedMap(raw, id);
  if (typeof raw?.updatedAt === 'number') { try { localStorage.setItem(cacheKey, JSON.stringify({ at: raw.updatedAt, v: raw })); } catch { /* 저장 공간이 없으면 캐시 없이 */ } }
  return m;
}

const FX_PREVIEW_MS = 12000;  // 이펙트 미리보기 시간
const SIT_STEP_MS = 140;      // 앉으러 가구 칸에 오르고 내려서는 걸음의 길이
const LABEL_SHOW_MS = 5000;   // 누른 사람의 이름표가 보이는 시간 (이름표 설정이 "누를 때만"·"자동"일 때)
const PLAQUE_SHOW_MS = 3000;  // 집 벽의 박제를 눌렀을 때 이름·크기가 보이는 시간
const CLUB_BPM = 126;        // 클럽의 바닥·춤추는 펫이 맞추는 박자 (곡은 124~128 이라 거의 맞는다)
const EMOTE_HOLD_MS = 500;   // 숫자 키를 이만큼 누르고 있으면 그 이모트가 고정된다 (2026-12-22)
const HOLD_RING_BACK_MS = 300; // 일찍 뗐을 때 차던 고리가 줄어드는 시간 (다 찬 것 기준). 다 찼을 때 퍼지며 사라지는 시간도 같다
const CLUB_DANCE_MS = 8000;  // 클럽에서 이모트 한 번에 춤추는 시간
const SMASH_CONFIRM_MS = 6000; // 눈사람 부수기: 첫 F 뒤 이 시간 안에 두 번째 F 를 눌러야 한다
export class World implements WorldCtx {
  sessionId = randomId(16);
  map: MapData = buildDefaultMap();
  mapId = MAIN_MAP_ID;
  mainMap: MapData = this.map;
  switching = false; // 포탈로 맵을 옮기는 중 (이동·밀림·순간이동·낚시·행동·채팅을 막는다)
  onMyMap(st: { m?: string | null }): boolean { return playerMapId(st) === this.mapId; }
  config: ServerConfig = DEFAULT_CONFIG;
  players = new Map<string, RemotePlayer>();
  me: LocalPlayer;
  rooms: Record<string, RoomState> = {};
  engine!: Engine;
  input = new Input();
  events = new Emitter<WorldEvents>();
  joinedAt = 0;
  online = false;
  net = new Net(this);
  chat = new Chat(this);
  roomMgr = new Rooms(this);
  fishing = new Fishing(this, this.net);
  wallet = new WalletMgr(this);
  contest = new ContestMgr(this);
  weekTop = new WeekTopMgr(this); // 지난 주 랭킹 1위 표시 (2026-11-21)
  first = new FirstMgr(this);     // 첫걸음 (2026-12-30. shared/first.ts)
  private firstCard: FirstCard | null = null;
  missions = new MissionMgr(this); // 일일 · 주간 미션 (2026-12-30. shared/mission.ts)
  ach = new AchMgr(this);         // 업적 수첩 (2026-12-07. shared/achieve.ts)
  fishTitle = new FishTitleMgr(this); // 낚시 칭호 7단계 · 강태공 (2026-12-23. shared/fishtitle.ts)
  sell = new SellMgr(this);       // 캔 것 팔기 (2026-12-14. shared/sell.ts)
  give = new GiveMgr(this);       // 코인 주기 (2026-12-17. shared/give.ts)
  bugs = new BugHunt(this, this.net, { swing: () => this.doEmote(11), petHop: () => this.pets.hop(this.uid, performance.now()), calm: () => this.petRide.calm(), petXp: () => this.petRide.xp() });
  pets = new Pets();
  petRide = new PetRide(this, this.net);
  duel = new DuelMgr(this, (on) => this.net.setNoDuel(on), (until) => this.net.setFishDuel(until)); // 1:1 내기 (주사위 대결)
  poker = new PokerMgr(this);                               // 인디언 포커 (포커 방)
  slotPanel = new SlotPanel(this);     // 슬롯 방 판 (슬롯·홀짝)
  pokerPanel = new PokerPanel(this);   // 포커 방 판 (인디언 포커)
  draw = new DrawMgr(this);            // 그림 퀴즈 (그림방. 판이 열려 있는 동안만 구독한다)
  drawPanel = new DrawPanel(this);     // 그림방 판
  mafia = new MafiaMgr(this);
  mafiaHud = new MafiaHud(this); // uid·nick(getter)·mafia·toast
  toss = new TossMgr(this, this.net, { cancelFishing: () => this.fishing.cancel() });
  dig = new DigMgr(this, this.net);
  stock = new StockMgr(this); // 거래소: 가격 굴리기·사고팔기 (shared/stock.ts)
  dj = new DjMgr(this);       // 클럽 DJ: 유튜브 링크로 노래 틀기 (game/dj.ts)
  bday = new BdayMgr(this);   // 생일 파티 (2026-12-28. shared/birthday.ts)
  mega = new MegaMgr(this);   // 확성기 (2026-12-23. shared/mega.ts)
  phone = new PhoneTv(this);  // 마와폰의 따로 보기 · 다른 사람 영상 (2026-12-23. phone.ts)
  private djPanel: DjPanel | null = null;
  private offWindows: (() => void) | null = null;
  mine = new MineMgr(this, this.net);
  private sentStars = 0; // presence 에 실은 낚싯대 성 (입장할 때 실은 값과 같으면 한 번 더 쓸 뿐이다)
  campfire!: CampfireMgr;      // 모닥불 (shared/campfire.ts)
  snowmen!: SnowmenMgr;        // 모두에게 보이는 눈사람 (game/snowmen.ts)
  private lastSnowSync = 0;
  trees = new TreeMgr(); // 벤 나무 (그루터기 → 덤불 → 5분 뒤 다시 나무. shared/home.ts)
  home = new HomeMgr(this, this.net, { leave: (why) => this.leaveHome(why), swing: () => this.doEmote(13), refresh: () => this.refreshHome(), trees: this.trees }); // 내 집: 나무·창고·겨울잠 (shared/home.ts)
  farm = new FarmMgr(this, this.home); // 앞마당 농장 (shared/farm.ts).
  christmas!: ChristmasMgr;    // 크리스마스 공용 트리 (shared/christmas.ts)
  winter = new WinterPlay(this.map); // 겨울의 수상한 낚시터에서 굴리는 눈덩이 (이 브라우저에만 있는 장난감. 맵에 들어올 때마다 새로: resetWinter)
  private lastCoinTick = 0;
  private lastMafiaHud = 0;
  private lastUiSync = 0;
  private board: ContestBoard | null = null; // 낚시 대회 점수판 (TAB · 🏁 버튼)
  private usePanel: UsePanel | null = null; // 사용 설정 판: 미끼·빠따 자동 사용 · 날라차기 장착 (대회 중이 아닐 때의 TAB. usepanel.ts)
  private minimap: MiniMap | null = null; // 광장의 미니맵 (minimap.ts)
  private stockMini: StockMini | null = null; // 거래소 시세 창 (마와폰. 거래소 판의 단추로 켠다)
  // 유튜브 화면을 꺼 두었나 (Y 키 · 📺 버튼 · 창의 닫기. 이 브라우저에 기억한다). 켜 두면 클럽에서, 마와폰이 있으면 어디서나 노래가 나올 때 창이 뜬다
  tvOff = ((): boolean => { try { return localStorage.getItem('mv-tv-off') === '1'; } catch { return false; } })();
  private tvAsk = false; // 방금 켰다: 나오는 노래가 없으면 한 번 알려 준다 (구독한 뒤 첫 값을 받아야 알 수 있다)
  private rouletteUnsub: (() => void) | null = null;
  private lastCoinText = '';
  // 붙잡아 둔 코인 표시 (슬롯이 도는 동안: 그림이 멈추기 전에 결과가 코인으로 먼저 보이지 않게). 풀리지 않는 일이 없게 기한을 둔다
  private coinHold: { text: string; until: number } | null = null;
  hud!: Hud;
  private stopped = false;
  private lastTickAt = 0;   // 마지막으로 화면을 갱신한 시각 (뒤쪽 탭에서는 멈춘다)
  private waterHoldUntil = 0; // 물가에서 물 쪽으로 돌아선 직후에는 이 시각(performance.now)까지 물로 안 들어간다 (바라보기만)
  private reloading = false;
  private lastHint: string | null = null;
  private boardZone: Zone | undefined;
  private fishZone: Zone | undefined;
  private arcadeZone: Zone | undefined;
  private derbyTellers: Zone[] = []; // 경마공원 발매소 창구 둘 (옆에서 F → 마권 구매 판)
  private linkZones: Zone[] = []; // 바깥 게임으로 가는 오락기 (shared/links.ts)

  constructor(private root: HTMLElement, public uid: string, public profile: UserProfile, public isAdmin: boolean) {
    this.me = { x: 0, y: 0, fromX: 0, fromY: 0, dispX: 0, dispY: 0, moveStart: 0, moveDur: STEP_MS, moving: false, dir: 0, pose: 'none', poseAt: 0, emoteId: 0, bubble: null, pushAt: -1, pushDir: 0, hitAt: -1e9, blockAt: -1e9, pushMore: null, stunUntil: 0, lastPushAt: -1e9, locked: false, roomId: null };
    this.catchLog = new CatchLog(uid);
    // 눈사람 부순 벌칙: 서버에 적힌 시각이 바뀔 때마다 (내 쓰기·다른 기기·복원) 값을 받아 presence 에 싣는다. 시작은 net.join 뒤 (start)
    this.snowPenalty = new SnowPenaltyMgr(uid, (brokenAt) => { this.snowBrokenAt = brokenAt; this.net.setSnowPenalty(brokenAt); }, () => this.toast(prankAt(serverNow()).notice)); // 알림은 모든 맵에 한 번씩 (저지른 사람 자신 포함. 글은 철마다 다르다: shared/pond.ts): breakSnowman 이 쓰는 이벤트에서만 나온다
  }
  snowPenalty: SnowPenaltyMgr;
  snowBrokenAt = 0; // 눈사람을 부순(다른 철에는 금도끼·수박·허수아비를 건드린) 서버 시각 (벌칙 SNOW_PENALTY_MS). 맵을 옮겨도 이어진다

  toast(msg: string, err = false): void { toast(msg, err); }
  catchLog: CatchLog;
  get nick(): string { return this.profile.nick; }
  catchNote(kind: 'fish' | 'bug' | 'etc', text: string): void { catchNote(text); this.catchLog.add(kind, text); }
  fishCaught(size: number): void { this.duel.onCatch(size); this.home.onCatch(); this.petCheerAt = performance.now(); }
  fishBooked(): void { this.ach.onFish(); this.fishTitle.onFish(); }
  // 펫 꾸미기·특성 (2026-11-20, cosmetics.ts PetLook. 언제 무엇을 하는지는 shared/pettrait.ts). 특성은 보는 재미뿐이다.
  // 남의 펫도 주인이 밀리거나 막거나 낚으면 반응한다 (2026-12-30. 전에는 그 주인의 화면에서만 했다. 무엇을 보고 아는지는 shared/petseen.ts)
  private petIdle = new Map<string, number>();
  private petCrumbs = new Map<string, Crumb[]>(); // 진저브레드가 떨어뜨린 과자 부스러기 (사람마다)
  private petSnow = new Map<string, SnowState>(); // 눈덩이가 굴러 커진 크기·녹는 상태 (사람마다)
  private petCheerAt = -1e9;
  private petBlockAt = -1e9; // 내가 방어로 막은 것을 미는 쪽이 알려 온 시각 (bk)
  // 방어 중인 사람을 빠따 없이 밀거나 끌었다: 🛡 는 내 화면에만, 막을 때 반응하는 펫은 모두에게 (net.showBlock)
  private blocked(list: readonly RemotePlayer[], now: number): void {
    for (const rp of list) rp.blockAt = now;
    this.net.showBlock(list.filter((rp) => rp.st.pt && PET_ALARM.includes(rp.st.pt)).map((rp) => rp.uid));
  }
  petBlocked(uids: unknown, now: number): void {
    for (const uid of typeof uids === 'string' ? uids.split(',') : []) {
      const rp = this.players.get(uid);
      if (uid === this.uid) this.petBlockAt = now; else if (rp && this.onMyMap(rp.st)) (rp.pet ??= petSeen()).blockAt = now;
    }
  }
  private petLook(e: Entity, now: number): import('./cosmetics').PetLook {
    const p = e.pet!, mine = e.uid === this.uid, rp = mine ? null : this.players.get(e.uid), st = rp?.st, seen = rp?.pet, server = serverNow();
    const eq = this.profile.eq, own = this.profile.own || {};
    const look: import('./cosmetics').PetLook = {
      hat: mine ? (eq?.ph && own[eq.ph] ? eq.ph : null) : st?.ph ?? null,
      glass: mine ? (eq?.pg && own[eq.pg] ? eq.pg : null) : st?.pg ?? null,
      name: (mine ? cleanPetName(eq?.pns?.[p.id]) : cleanPetName(st?.pn)) || null,
    };
    if (e.moving || !this.petIdle.has(e.uid)) this.petIdle.set(e.uid, now);
    const cheer = mine ? now - this.petCheerAt : seen ? seenCheer(seen, e.uid, st?.f, now, server, rp!.fishAt) : 1e9;
    Object.assign(look, petTrait(p.id, {
      idle: now - (this.petIdle.get(e.uid) ?? now), hit: Math.min(now - e.hitAt, now - (e.pushAt < 0 ? -1e9 : e.pushAt), now - (seen?.hitAt ?? -1e9)), block: Math.min(now - e.blockAt, now - (mine ? this.petBlockAt : seen?.blockAt ?? -1e9)), cheer, moving: e.moving, perch: !!e.sit, clock: petClock(e.uid, server),
      night: isNight(kstMinuteOfDay(server)), rain: this.raining() && !this.snowing(), snow: this.rainHere() > 0 && this.snowy(),
    }));
    if (p.id === 'petdog' && cheer >= 0 && cheer < 350) p.hopAt = now - cheer; // 주인이 낚으면 폴짝
    if (p.id === 'petginger') { const c = dropCrumbs(this.petCrumbs.get(e.uid) ?? [], p.x, p.y, p.moving, now); this.petCrumbs.set(e.uid, c); look.crumbs = c; }
    if (p.id === 'petsnow' && !isHomeMapId(this.mapId)) { // 집 안에서는 풀려나 돌아다니는 펫과 같은 크기 (앉을 때마다 크기가 튀지 않게)
      const s = stepSnow(this.petSnow.get(e.uid), p.x, p.y, e.moving || p.moving, now);
      this.petSnow.set(e.uid, s); look.snow = s.g;
      if (s.g > 0 && s.stillMs >= SNOW_PUDDLE_WAIT_MS && !e.sit) look.act = s.stillMs - SNOW_PUDDLE_WAIT_MS;
    } else this.petSnow.delete(e.uid);
    if (p.id === 'petdice') look.dice = { face: diceFace(Math.round(e.x), Math.round(e.y)), roll: !e.sit && (p.moving || now - this.petIdle.get(e.uid)! < DICE_SETTLE_MS) ? petClock(e.uid, now) : undefined }; // 눈은 주인이 선 칸으로: 펫의 자리는 방금 들어온 화면에서 다를 수 있다
    return look;
  }
  note(text: string): void { catchNote(text); } // 한 줄 알림만 (기록 없음): 말랑이 결과 등
  banner(title: string, sub = '', ms?: number): void { banner(title, sub, ms); }

  async start(): Promise<void> {
    this.root.innerHTML = '';
    const gameDiv = el('div', { id: 'game' });
    const canvas = document.createElement('canvas');
    gameDiv.append(canvas);
    this.root.append(gameDiv);
    this.engine = new Engine(canvas);
    this.mainMap = await loadActiveMap();
    // 빠따에 맞아 방어가 깨진 채로 새로고침했으면 남은 시간만큼 이어진다
    try { const gb = Number(localStorage.getItem(`mv-gb-${this.uid}`)) || 0; if (gb > serverNow()) this.guardUntil = gb; } catch { /* ignore */ }
    // 마지막에 있던 맵으로 돌아간다. 그 맵을 못 읽으면 기본 맵의 시작 지점
    const lp0 = this.profile.lastPos;
    let mapId = savedMapId(lp0), map = this.mainMap;
    if (isHomeMapId(mapId) && homeOwnerOf(mapId) !== this.uid) mapId = MAIN_MAP_ID; // 남의 집에서 끊겼으면 광장에서 다시 시작한다 (내 집이면 집 안에서)
    if (mapId !== MAIN_MAP_ID) { try { map = await this.loadMap(mapId); } catch (e) { console.warn('last map load failed', e); mapId = MAIN_MAP_ID; } }
    this.mapId = mapId;
    this.setMap(map);
    const lastHere = lp0 && savedMapId(lp0) === mapId ? lp0 : null;

    // 스폰 위치: 마지막 위치 (의자였으면 그 의자에 다시 앉는다) → 기본 스폰. 같은 맵의 다른 사람과 겹치지 않게 (map.ts startSpot)
    const snap = await get(ref(db, 'players'));
    const occupied = new Set<string>();
    if (snap.exists()) for (const [uid, st] of Object.entries(snap.val() as Record<string, { x: number; y: number; m?: string }>)) if (uid !== this.uid && st && this.onMyMap(st)) occupied.add(`${st.x},${st.y}`);
    const tree = treeTaken(this.map, this.mapId, serverNow());
    const spawn = startSpot(this.map, lastHere, (x, y) => occupied.has(`${x},${y}`) || tree(x, y) || inBell(this.map, this.mapId, x, y));
    // 마지막 자리로 돌아왔으면 바라보던 방향도 되살린다 (자동 새로고침 뒤에도 자동 낚시가 이어지게)
    const lp = lastHere;
    const dir: Dir = spawn.sit ? this.seatFace(spawn) : lp && lp.x === spawn.x && lp.y === spawn.y && (lp.d === 1 || lp.d === 2 || lp.d === 3) ? lp.d : 0;
    Object.assign(this.me, { x: spawn.x, y: spawn.y, fromX: spawn.x, fromY: spawn.y, dispX: spawn.x, dispY: spawn.y, dir });
    this.sitAt = spawn.sit ? { x: spawn.x, y: spawn.y } : null; this.sitFrom = null; // 앉아 있던 사람은 앉은 채로 들어간다 (net.join 이 si 를 같이 싣는다)
    this.resetWinter();

    this.wallet.fixSlots(); // 모자 칸에 들어가 있던 풍선·머리핀·날개를 제 칸으로 (접속 표시를 올리기 전에)
    await this.first.load(); // 처음 온 사람이면 접속 표시에 🌱 를 같이 싣는다
    await this.net.join(spawn.x, spawn.y, dir);
    this.joinedAt = serverNow();
    this.online = true;
    this.chat.start();
    this.roomMgr.start();
    this.fishing.start();

    this.hud = new Hud(this.root, {
      sendChat: (t) => this.chat.send(t),
      chatCheck: (t) => this.chat.check(t), chatChoose: (t, to) => this.chat.choose(t, to), chatTyped: (v) => this.chat.typed(v), chatTo: (to) => this.chat.setPartner(to),
      canErase: (e) => this.chat.canErase(e),
      eraseChat: (e) => this.chat.erase(e),
      openMyMenu: (x, y) => this.openMyMenu(x, y),
      openPlayerMenu: (uid, x, y) => this.openPlayerMenu(uid, x, y),
      onlineList: () => [{ uid: this.uid, nick: this.profile.nick, where: this.whereOf(this.uid, this.mapId) }, ...[...this.players.values()].map((p) => ({ uid: p.uid, nick: p.st.n, where: this.whereOf(p.uid, playerMapId(p.st)) }))],
      emote: (id) => this.userEmote(id),
      emoteHold: (id) => this.pinEmote(id),
      emoteFree: () => this.freeEmote(),
      interact: () => this.input.trigger('interact'),
      openShop: () => this.openShop(), openMissions: () => this.openMissions(),
      toss: () => this.throwToss(),
      sound: () => this.toggleSound(),
      help: () => openHelp(this.hud.mobile),
      tv: () => this.toggleTv(),
      batCycle: () => void this.cycleBat(),
      useSettings: () => this.toggleUse(),
      boardHold: (on) => this.board?.hold(on),
      boardPin: () => this.board?.pin(),
      soundOn: soundOn(),
      input: this.input,
      myUid: this.uid,
    });
    this.wireEvents(canvas);
    applyPrefs(); this.syncStealth(); // 화면 설정 (밝기·채팅창·몰컴 모드. prefs.ts)
    this.board = new ContestBoard({ contest: this.contest, uid: this.uid, mobile: this.hud.mobile, toast: (t, bad) => this.toast(t, bad) });
    this.usePanel = new UsePanel({
      wallet: this.wallet, mobile: this.hud.mobile,
      kick: { on: () => this.kickOn, set: (on) => this.setKick(on), left: () => Math.floor(this.farm.points / KICK_SPEND_POINTS), listen: (f) => this.farm.listen(f) },
    });
    this.wallet.listen(() => this.hud.setBatBtn(this.wallet.batBtn())); // 폰의 빠따 버튼: 빠따·미끼가 있을 때만 보인다
    this.wallet.listen(() => this.syncTv()); // 마와폰을 샀다
    this.mafia.listen(() => this.syncTv());  // 마피아 게임이 시작됐다 (참가 중에는 못 본다)
    // 거래소 시세 창 (2026-11-30): 마와폰이 있고 켜 두었으면 뜬다. 마피아 게임에 낀 동안에는 유튜브 화면처럼 숨긴다
    this.stockMini = new StockMini({ stock: this.stock, mobile: this.hud.mobile, owns: () => this.wallet.owns(MAWAPHONE_ID), usable: () => !this.stopped && this.wallet.owns(MAWAPHONE_ID) && !this.tvBlocked(), open: () => this.openStock() });
    this.minimap = new MiniMap(this.hud.mobile, () => this.miniView(), (x, y, how) => {
      if (how === 'menu') { this.onContext(x, y); return; }
      const uid = this.playerAtScreen(x, y);
      if (uid) this.poke(uid, x, y);
    });
    this.wallet.listen(() => this.stockMini?.sync());
    this.mafia.listen(() => this.stockMini?.sync());
    this.stockMini.sync();
    this.wallet.listen(() => this.hud.setCoins(this.coinText()));
    this.wallet.listen(() => this.petRide.sync());
    // 낚싯대 강화 성이 바뀌면 presence 에 싣는다 (남들이 프로필에서 본다. 2026-11-20)
    this.wallet.listen(() => { const s = this.wallet.shownStars; if (s !== this.sentStars) { this.sentStars = s; this.net.setStars(s); } });
    this.wallet.start(); this.give.start();
    this.home.start(); this.home.entered(this.mapId); this.farm.start(); this.farm.entered(this.mapId); this.trees.watch(this.mapId);
    this.christmas = new ChristmasMgr({ uid: this.uid, nick: () => this.profile.nick, toast: (m, e) => this.toast(m, e), openPanel: openChristmasPanel, setInput: (on) => { this.input.enabled = on; } });
    this.christmas.enterMap(this.mapId, this.map); void this.christmas.start();
    this.campfire = new CampfireMgr(this); this.campfire.watch(this.mapId);
    if (this.sitAt && !this.net.holdsTile) { this.standUp(); void this.teleportTo(spawn.x, spawn.y); } // 들어오는 사이에 누가 그 의자에 앉았다: 의자 옆의 빈 칸으로
    this.snowmen = new SnowmenMgr(this.uid); this.snowmen.onChange = () => this.syncSnowmen(); this.snowmen.watch(this.mapId);
    this.loadGuestPets();
    startWakeLock();
    // 화면 갱신이 멈춰 있는 동안(다른 창·탭) 하던 곡괭이질을 이어 간다 (2026-11-18. 나무 캐기는 HomeMgr.slowTick 이 같은 일을 한다)
    this.bgTimer = window.setInterval(() => { if (this.stopped) return; if (this.framesStalled()) this.mine.tick(performance.now()); void this.pondTick(); }, 1000);
    document.addEventListener('click', this.onUiClick, true);
    // 소리가 생겼다는 안내는 이 기기에서 한 번만 (처음에는 꺼져 있다)
    try { if (!soundOn() && !this.first.newcomer && !localStorage.getItem('mv-sound-seen')) { localStorage.setItem('mv-sound-seen', '1'); window.setTimeout(() => { if (!this.stopped) this.toast('🔊 소리가 생겼어요! 화면 위 🔇 버튼을 누르면 배경음악과 효과음이 켜집니다.'); }, 6000); } } catch { /* ignore */ }
    // 그날 첫 접속이면 2초 뒤 룰렛 창. 지갑이 한 번 읽힌 뒤에 판단한다
    const offW = this.wallet.listen(() => { if (!this.wallet.loaded) return; offW(); if (!this.wallet.rouletteDoneToday()) window.setTimeout(() => { if (!this.stopped && !stealthOn() && !this.first.busy) this.openRoulette(); }, 2000); }); // 몰컴 모드에서는 저절로 띄우지 않는다 (화면 가운데에 룰렛이 뜬다. 내 메뉴에서는 열 수 있다)
    this.rouletteUnsub = watchRouletteFeed(this);
    this.contest.start();
    this.weekTop.start();
    this.ach.start();
    this.first.start();
    this.firstCard = new FirstCard(this.first, () => this.quietNow() || stealthOn());
    this.missions.start();
    const pill = (): void => { const { daily } = this.missions.rows(); this.hud.setMission(daily.filter((r) => r.done).length, daily.length, this.missions.state().spins); };
    this.missions.listen(pill); pill();
    this.fishTitle.start();
    this.mega.start();
    this.bday.start();
    warmVoice(this.myVoice());
    this.ach.listen(() => this.net.syncCard()); // 업적이 늘면 프로필 카드의 달성 수·뱃지 단계도 따라간다
    this.snowPenalty.start();
    this.bugs.start();
    this.dig.start();
    this.stock.start();
    this.djPanel = new DjPanel({ isAdmin: this.isAdmin, myUid: this.uid, onError: (msg, mine, code) => { if (mine) this.toast(`🎧 ${msg}`, true); if (this.phone.mode === 'own') this.phone.failed(DJ_DEAD_CODES.includes(code)); else if (this.phone.mode === 'club' && DJ_DEAD_CODES.includes(code) && this.dj.state) this.dj.ended(this.dj.state, 6000); }, // 재생이 막혔거나 없는 영상: 안내를 읽을 시간을 두고 다음 곡으로 (따로 보기는 예약이 없으면 창을 닫는다)
      // 영상이 끝났다: 다음 예약으로 넘긴다. 클럽에 있는 아무 화면이나 할 수 있다 (2026-11-20 밤. 전에는 끌 수 있는 사람의 화면이 지우기만 했다)
      onEnded: (song) => { if (song.kind === 'club') this.dj.ended(song); else this.phone.quit('📺 영상이 끝났어요.'); },
      onNext: () => this.phone.next(), onProgress: (playing, sec, rate) => this.phone.progress(playing, sec, rate), onSwitched: (v, title) => this.phone.switched(v, title), phone: () => this.wallet.owns(MAWAPHONE_ID), alone: () => this.phone.alone,
      cover, mates: () => this.phone.mates(),
      onClose: () => this.closeTv(), onReserve: () => { this.input.releaseAll(); this.openDj(); }, canReserve: () => this.dj.canReserve() });
    this.offWindows = onWindows(() => this.djPanel?.windowsChanged()); // 창이 뜨면 영상이 가려지지 않게 자리를 다시 잡는다
    this.dj.listen(() => this.syncTv());
    this.syncTv(); // 클럽에서 시작했으면 구독이 먼저 걸려 있다: 이미 받은 상태를 한 번 그린다
    this.duel.start();
    void this.poker.recover(); // 지난번에 정산하지 못한 포커 판이 있으면 마무리한다
    this.mafia.start();
    this.chat.isGhost = () => this.mafia.isGhost(this.uid);
    this.chat.ghostMute = (toUid) => this.mafia.ghostMuted(toUid); // 유령은 게임 중에 살아 있는 참가자에게 귓속말을 못 보낸다
    this.chat.roomChat = (text, logKey) => (this.me.roomId === DRAW_ROOM && this.draw.active ? this.draw.chatUpdate(text, logKey) : null); // 그림방 안의 채팅은 방 채팅(정답 입력)으로
    this.chat.roomChatFailed = () => this.draw.chatFailed();
    this.chat.guide = (t) => this.answer(t);
    setHelpLinks({ faq: () => this.openGuide(), first: () => { this.input.releaseAll(); this.first.open(); } });
    // 리스너 등록 전에 들어온 초기 상태 반영
    this.hud.setOnline(this.players.size + 1);
    this.hud.setAnnouncement(this.config.announcement?.text || null, this.config.announcement?.ts || 0);
    if (this.first.newcomer) this.chat.systemMessage(`🌱 ${this.profile.nick} 님, 어서 오세요! 위쪽 카드에 적힌 대로 해 보면 저절로 다음으로 넘어가요. 궁금한 것은 ❔ 버튼에서 찾아보세요.`); // 처음 온 사람에게는 짧게 (조작키를 한꺼번에 늘어놓지 않는다)
    else this.chat.systemMessage(`${this.profile.nick} 님, MawaVerse에 오신 것을 환영합니다! Enter 로 채팅, F 로 상호작용, 물가에서 F 로 낚시, 풀밭 벌레 옆에서 F 로 채집, E 로 밀치기, R 로 끌기, T 로 앞사람에게 말랑이 던지기, 우클릭(모바일은 캐릭터 터치)으로 메뉴, 도움말 버튼이나 Space 로 도움말.`);
    this.checkPatchNote(false);
    this.engine.start((dt, now) => this.tick(dt, now));
    // 평일 근무시간 차단(관리자 설정으로 켰을 때): 차단이 시작되기 5분 전(08:55, 쉬는 시간이 끝나기 5분 전)에 안내하고 그 시각에 내보낸다 (관리자 제외). 그 5분 사이에 들어온 사람도 바로 안내를 본다
    // 차단 설정은 따로 구독한다: 이 칸은 누구나 읽을 수 있어서, 관리자가 차단을 켜는 순간에도 값이 확실히 온다 (config 전체는 차단되면 읽을 수 없다)
    if (!this.isAdmin) {
      this.hoursUnsub = onValue(ref(db, 'config/hoursBlock'), (s) => { this.hoursBlock = s.val() === true; this.checkHours(); this.derby?.changed(); }, () => {});
      this.hoursTimer = window.setInterval(() => this.checkHours(), 1000);
    }
  }

  // 새 패치 노트 알림 (2026-11-12): 게시판에 패치 노트가 올라오면 config/patchNote 에 그 글의 id·제목이 적힌다. 이 브라우저에서 아직 알리지 않은 글이면 채팅창에 한 줄.
  // live: 접속해 있는 동안 올라왔다 (새 버전이 막 배포됐을 테니 새로고침도 안내한다). 글 id(push 키)는 시간순이라 크기 비교로 새 글을 가린다
  private greeted = new Set<string>(); // 첫인사를 알린 사람
  private patchSeen: string | null = null;
  private checkPatchNote(live: boolean): void {
    const pn = this.config.patchNote;
    if (!pn || typeof pn.id !== 'string' || typeof pn.t !== 'string') return;
    const key = `mv-patch-seen-${this.uid}`;
    if (this.patchSeen === null) { this.patchSeen = ''; try { this.patchSeen = localStorage.getItem(key) || ''; } catch { /* ignore */ } }
    if (pn.id <= this.patchSeen) return;
    this.patchSeen = pn.id;
    try { localStorage.setItem(key, pn.id); } catch { /* ignore */ }
    this.chat.systemMessage(`📢 새 패치 노트: ${pn.t} · 광장 게시판(F)의 '패치 노트' 탭에서 볼 수 있어요.${live ? ' 새로고침하면 새 버전이 적용됩니다.' : ''}`);
    if (live) this.toast('📢 새 패치 노트가 올라왔습니다. 새로고침하면 적용돼요.');
  }

  // 이용 시간 확인 (1초마다, 서버 시각 기준). 실제 차단은 보안 규칙이 하고, 여기는 안내와 퇴장 처리
  private hoursTimer = 0;
  private hoursWarned = false;
  private hoursBlock = false;                    // 관리자 설정 config/hoursBlock
  private hoursUnsub: (() => void) | null = null;
  private checkHours(): void {
    if (this.stopped) return;
    if (!this.hoursBlock) { this.hoursWarned = false; return; } // 관리자 설정에서 차단을 켰을 때만
    const now = serverNow();
    if (clientBlocked(now, HOLIDAYS, BREAKS)) { void this.forceLogout(BLOCK_MESSAGE); return; }
    if (hoursState(now, HOLIDAYS, BREAKS) !== 'warn') { this.hoursWarned = false; return; }
    if (this.hoursWarned) return;
    this.hoursWarned = true;
    this.banner(`⏰ ${WARN_MESSAGE}`, '평일 오전 9시~오후 6시에는 이용할 수 없어요.');
    this.chat.systemMessage(`⏰ ${WARN_MESSAGE}.`);
  }

  private wireEvents(canvas: HTMLCanvasElement): void {
    this.events.on('log', (e) => this.hud.appendLog(e));
    // 처음 온 사람의 첫 채팅: 받은 화면마다 한 줄 (따로 보내는 것이 없다: 접속 표시의 nb 가 1 이면 아직 인사 전이다. 2026-12-30)
    this.events.on('log', (e) => {
      if (e.channel !== 'near' || e.self || !e.uid || this.greeted.has(e.uid) || this.players.get(e.uid)?.st.nb !== 1) return;
      this.greeted.add(e.uid);
      this.chat.systemMessage(`🌱 ${e.from} 님의 첫인사예요. 반갑게 맞아 주세요!`);
    });
    this.events.on('erase', (e) => this.onErased(e));
    // 탭이 뒤로 가는 순간 걷던 중이었으면 화면 갱신이 멈춰 걸음이 안 끝난다: 잠시 뒤 마무리
    document.addEventListener('visibilitychange', () => { if (!this.stopped && document.visibilityState !== 'visible') this.missions.save(true); });
    document.addEventListener('visibilitychange', () => { if (!this.stopped && document.visibilityState !== 'visible') window.setTimeout(() => this.settleIfStalled(), 400); });
    this.events.on('players', () => { const n = this.players.size + 1; this.hud.setOnline(n); this.net.recordPeak(n); this.chat.seePlayers(); });
    this.chat.onPartner = () => this.hud.setWhisper(this.chat.whom()); // 귓속말의 받는 사람 (입력칸 앞의 칩)
    this.chat.onPartner();
    this.events.on('config', (c) => this.hud.setAnnouncement(c.announcement?.text || null, c.announcement?.ts || 0));
    this.events.on('config', () => this.checkPatchNote(true));
    this.events.on('profile', () => { this.checkGiftMark(); this.petRide.sync(); });
    this.events.on('rooms', () => this.updateHint());
    this.events.on('toss', (target, m) => { if (target === this.uid) this.toss.onHitMe(m); else this.toss.onRemote(target, m); });
    this.events.on('wave', (fx, fy, tx, ty) => this.toss.wave(fx, fy, tx, ty)); // 장풍이 나에게 날아오면 💨
    this.events.on('hook', (fx, fy, tx, ty) => this.toss.hook(fx, fy, tx, ty)); // 갈고리가 나에게 날아오면 ⚓
    this.events.on('ghost', (on) => { this.chat.watchGhostChat(on); if (on) this.toast('👻 유령이 되었습니다. 유령끼리만 보이고, 채팅도 유령끼리만 들립니다. 미션은 계속 할 수 있어요.'); });
    // 마피아 회의 중 채팅은 회의 판의 얼굴 옆 말풍선으로도 (2026-11-10)
    this.events.on('log', (e) => { if ((e.channel === 'near' || e.channel === 'g') && e.uid) this.mafiaHud.chat(e.uid, e.text, e.id); });
    // 마피아 알림 (2026-11-20 건의): 방이 열리면 화면 가운데에 2초, 사보타지가 걸리면 참가자에게
    this.events.on('mafiaLobby', (e) => banner('🕵 마피아 방이 열렸습니다', `${e.nick} 님이 모집 중 · 내 메뉴 → 🕵 마피아`, 2000));
    this.events.on('mafiaSab', (e) => {
      if (e.kind === 2) { banner('🔥 불이야!', '60초 안에 두 곳의 불을 꺼야 해요. 화살표를 따라가 불 옆에서 F 3초', 3500); sfx('alarm'); }
      else { banner('🌫 안개가 꼈습니다', e.mafia ? `시민은 ${this.mafia.fogSeconds()}초 동안 자기 둘레만 봐요` : `${this.mafia.fogSeconds()}초 동안 내 둘레만 보여요`, 2500); sfx('horn'); }
    });
    // 게임이 시작되면 내 직업을 화면 가운데에 알린다 (2026-11-30 건의: 마피아에게는 동료도. 전에는 위쪽 바의 작은 글씨뿐이었다)
    this.events.on('mafiaRole', (e) => {
      if (e.mafia) banner('🔪 당신은 마피아입니다', e.mates.length ? `동료 마피아: ${e.mates.join(', ')} (이름표에 🔪)` : '이번 판의 마피아는 혼자예요', 4500);
      else banner('👤 당신은 시민입니다', '미션을 끝내거나 마피아를 찾아내세요', 3000);
    });
    this.mafia.onInvite = (nick) => this.showMafiaInvite(nick);
    this.input.onAction = (a) => {
      if (a === 'chat') { if (!enterTaken()) this.hud.focusChat(); return; } // 확인 창이 떠 있으면 Enter 는 그 창의 "확인"이다
      if (a === 'escape') { closeMenu(); this.hud.blurChat(); return; }
      if (a === 'interact') { this.interact(); return; }
      if (a === 'toss') { this.throwToss(); return; }
      if (a === 'tv') { this.toggleTv(); return; }
      if (a === 'bat') { void this.cycleBat(); return; }
      if (a === 'minimap') { this.toggleMinimap(); return; }
      if (typeof a === 'object' && 'board' in a) { this.tabKey(a.board); return; }
      if (a === 'help') { toggleHelp(this.hud.mobile); return; }
      if (typeof a === 'object' && 'chatPrefix' in a) { if (a.chatPrefix) this.hud.focusChat(a.chatPrefix); else { this.chat.setPartner(null); this.hud.focusChat(); } return; }
      if (typeof a === 'object' && 'emoteUp' in a) { if (!a.emoteUp || a.emoteUp === this.keyEmote) this.emoteKeyUp(); return; }
      if (typeof a === 'object' && 'emote' in a) { if (a.emote <= 9) this.emoteKey(a.emote); else this.userEmote(a.emote); }
    };
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onContext(e.clientX, e.clientY); });
    // 모바일: 다른 캐릭터를 짧게 톡 치면 그 사람 메뉴 (길게 누르면 브라우저가 contextmenu 를 보내 위와 같이 처리)
    let tap: { id: number; x: number; y: number; t: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault(); // 호환용 mousedown 을 막아 방금 연 메뉴가 바로 닫히지 않게
      tap = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
    });
    canvas.addEventListener('pointermove', (e) => { if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 12) tap = null; });
    canvas.addEventListener('pointerup', (e) => {
      if (!tap || tap.id !== e.pointerId) return;
      const t = tap; tap = null;
      if (performance.now() - t.t > 300) return;
      const uid = this.playerAtScreen(t.x, t.y);
      if (uid) this.poke(uid, t.x, t.y);
      else if (this.namesMode() === 'tap' && this.onMe(t.x, t.y)) this.showLabel(this.uid); // 내 이름표도 눌러서 본다
      else this.photoClick(t.x, t.y); // 집 벽의 사진을 톡 치면 크게 본다 (박제면 이름·크기를 잠깐 띄운다)
    });
    // 집 벽의 사진을 누르면 크게 본다 (2026-11-20 사용자 요청. 터치는 위의 톡 치기가 처리한다)
    canvas.addEventListener('click', (e) => {
      if ((e as PointerEvent).pointerType === 'touch') return;
      const uid = this.namesMode() === 'tap' ? this.playerAtScreen(e.clientX, e.clientY) ?? (this.onMe(e.clientX, e.clientY) ? this.uid : null) : null; // "누를 때만": 왼쪽 단추로도 누른다
      if (uid) this.poke(uid, e.clientX, e.clientY); else this.photoClick(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerleave', () => { this.mouse = null; });
    canvas.addEventListener('pointercancel', () => { tap = null; });
    // 탭 종료 시에는 아무것도 하지 않는다: 서버에 예약된 onDisconnect 가 presence 를 지운다.
    // (여기서 leave() 를 부르면 취소 요청만 전달되고 삭제는 유실되어 유령 캐릭터가 남는다)
  }

  // ---------- 매 프레임 ----------
  private tick(_dt: number, now: number): void {
    if (this.stopped) return;
    this.checkSmash(now);
    this.lastTickAt = performance.now();
    // 행선지 창이 떠 있는데 밀려나거나 끌려갔으면 닫는다
    if (this.portalPick && (this.me.moving || this.me.x !== this.portalPick.x || this.me.y !== this.portalPick.y)) this.portalPick.close();
    const me = this.me;
    if (me.moving) {
      const t = Math.min(1, (now - me.moveStart) / me.moveDur);
      me.dispX = lerp(me.fromX, me.x, t); me.dispY = lerp(me.fromY, me.y, t);
      if (t >= 1) { me.moving = false; me.dispX = me.x; me.dispY = me.y; this.afterStep(); }
    }
    if (!me.moving && !me.locked && !this.kicking && !this.switching && now >= me.stunUntil && !this.mafia.frozen()) {
      const d = this.input.heldDir();
      if (d !== null) {
        this.fishing.cancel(); // 이동하면 낚시 취소 (자동 낚시 사이에 띄워 둔 찌도 거둔다)
        const nx = me.x + (d === 2 ? 1 : d === 1 ? -1 : 0), ny = me.y + (d === 0 ? 1 : d === 3 ? -1 : 0);
        // 물가에서 물 쪽으로 방향을 바꾸는 순간은 돌아서기만 한다 (2026-11-09: 옆을 보다가 물을 보려다 바로 빠지던 문제).
        // 같은 방향을 WATER_TURN_HOLD_MS 이상 계속 누르고 있어야 들어간다. 이미 물을 보고 있으면 지금처럼 바로 들어간다
        const toWater = !isWater(this.map, me.x, me.y) && isWater(this.map, nx, ny);
        let turnOnly = false, turned = false;
        if (me.dir !== d) {
          me.dir = d; turned = true;
          if (toWater) { this.waterHoldUntil = now + WATER_TURN_HOLD_MS; turnOnly = true; }
        }
        // 방향은 걸음에 같이 실려 간다. 걸음이 나가지 않을 때(돌아서기만 했거나 막혔을 때)만 방향을 따로 알린다.
        // 예전엔 방향을 먼저 쓰고 바로 걸음을 또 써서, 방향 쓰기의 98% 가 겹쳤다 (2026-11-10)
        if (!turnOnly && !(toWater && now < this.waterHoldUntil) && this.canStep(nx, ny)) {
          // 눈덩이 쪽으로 걸어 들어가는 걸음이면 눈덩이도 한 칸 밀린다. 걸음이 나간 뒤에 밀고, 서버가 그 걸음을 거부하면 되돌린다
          const push = this.winter.pushPlan(me.x, me.y, d, this.winterBlockedFn);
          let undo: (() => void) | null = null;
          void this.tryMove(nx, ny, turned, push ? (ok) => { if (!ok) undo?.(); } : undefined);
          if (push && me.moving && me.x === nx && me.y === ny) { undo = this.winter.applyPush(push, now, this.winterBlockedFn); if (push.kind === 'snowman') void this.snowmen.add(push.x, push.y); }
        } else if (turned) this.net.setDir(d);
      }
    }
    this.checkSeat();
    // 밀려났으면 거둔다. 채팅칸을 여는 것으로는 거두지 않는다 (2026-12-30, v120, 제보: 직접 낚시하다 채팅을 켜면 끊긴다): 글을 치는 동안 입질이 기다린다 (fishing.ts bite).
    // 그 밖에 키 입력을 막는 창(행선지 고르기 등)이 뜨면 전처럼 거둔다 (자동 낚시 중에는 그대로)
    if (me.moving || (this.fishing.active && !this.input.enabled && !this.hud.isChatFocused() && !this.wallet.autoReelActive())) this.fishing.cancel();
    this.contest.tick(now);
    this.bugs.tick(now);
    this.dig.tick(now);
    this.minimap?.tick(now, me.moving);
    this.mine.tick(now);
    this.home.tick(now);
    this.syncCasinoPanel();
    this.mafia.tick(now);
    this.hud.setKillBtn(!!this.mafia.killTarget()); // 폰: 처치할 수 있을 때만 밀치기 버튼이 🔪 로 바뀐다
    this.engine.setViewCap(this.mafia.inPlay() ? MAFIA_VIEW : null); // 마피아 게임 중의 살아 있는 참가자: 보이는 범위에 한도 (브라우저 배율을 줄여 맵 전체를 보지 못하게. 2026-11-28 건의)
    if (this.winter.active && now - this.lastSnowSync > 5000) { this.lastSnowSync = now; this.syncSnowmen(); }
    if (now - this.lastMafiaHud > 250) { this.lastMafiaHud = now; this.mafiaHud.update(); }
    if (now - this.lastUiSync > 1000) { this.lastUiSync = now; this.board?.tick(); if (!this.hud.mobile && this.usePanel?.shown && this.contest.active()) this.usePanel.close(); this.hud.setScoreBtn(!!this.contest.active()); } // 🏁 버튼은 대회 중에만 보인다
    if (now - this.lastCoinTick > 1000) { this.lastCoinTick = now; const t = this.coinText(); if (t !== this.lastCoinText) { this.lastCoinText = t; this.hud.setCoins(t); } }
    for (const rp of this.players.values()) {
      if (rp.moveStart) {
        const t = Math.min(1, (now - rp.moveStart) / rp.moveDur);
        rp.x = lerp(rp.fromX, rp.toX, t); rp.y = lerp(rp.fromY, rp.toY, t);
        if (t >= 1) { rp.moveStart = 0; rp.x = rp.toX; rp.y = rp.toY; }
      }
    }
    this.derbyTick(); // 경마공원: 쇼 출전표 채우기·마권 판 갱신 (공원을 벗어나면 판을 거둔다)
    // 경마공원 관람석: 앉아 있으면 경주 40초 동안 선두 무리를 따라가고 끝나면 돌아온다
    const derbyCam = this.derbyCamera();
    if (derbyCam) this.engine.follow(derbyCam.x * TILE + TILE / 2, derbyCam.y * TILE + TILE / 2, this.map.w, this.map.h);
    else this.engine.follow(me.dispX * TILE + TILE / 2, me.dispY * TILE + TILE / 2, this.map.w, this.map.h);
    this.snowfight.sync(this.snowGate()); // 장갑을 빼거나 겨울의 수상한 낚시터를 벗어나면 뭉친 눈이 사라진다
    this.updateHint();
    render(this.engine, { map: this.map, entities: this.entities(now), rooms: this.rooms, now, serverNow: serverNow(), hint: this.shownHint(), bugs: this.bugs.views(), tosses: this.toss.views(now), bodies: this.bodyViews(), marks: this.taskMarks(), snow: this.winter.views(now), objAt: this.objShown, plaques: this.homePlaques(), crops: this.farm.views(serverNow()), xmasTree: this.christmas.view(), cake: this.bday.view(), bell: this.bellView(now), roamers: this.roamers(), night: this.nightTint(), rain: this.rainView(), treeLook: this.treeTint, xmas: this.xmasOn, snowCover: this.snowCover, club: this.clubView(), derby: this.derbyView(), fog: this.fogView(), fires: this.fireViews(), alerts: this.fireAlerts(), guide: this.guideView(), noPetNames: this.namesMode() === 'off' || this.namesMode() === 'tap', fireworks: this.fireworksView() });
    this.derbyPoll(serverNow()); // 경마 쇼 자막·소리 (공원에 있을 때만)
    this.newYearTick(now);       // 새해 초읽기·인사·불꽃 소리 (그날에만 일이 있다)
    if (now - this.sceneAt > 1000) { this.sceneAt = now; setScene(this.sceneNow(), isNight(kstMinuteOfDay(serverNow())), xmasSeason(serverNow())); this.weatherTick(); } // 배경음악: 지금 상황에 맞는 곡 (1초에 한 번 본다)
  }

  // 마피아 미션 자리 표시 (2026-11-10): 시민·유령은 내 미완료 미션(금색 테두리 + 화면 밖 화살표), 마피아는 모든 자리(흐린 테두리)
  private taskMarks(): import('./render').RenderState['marks'] {
    const m = this.mafia.marks();
    if (!m) return null;
    return { mine: m.mine, spots: m.spots.map((s) => { const fp = TASK_FOOTPRINT[s.def.obj] || [1, 1]; return { x: s.x, y: s.y, w: fp[0], h: fp[1], label: s.def.verb }; }) };
  }
  // 마피아 사보타지 (2026-11-20): 안개는 살아 있는 시민의 화면만 가린다. 불은 기본 맵의 두 자리에 그리고, 참가자에게는 화면 밖이면 화살표로 가리킨다
  private fogView(): { x: number; y: number; r: number } | null { return this.mafia.fogged() ? { x: this.me.dispX, y: this.me.dispY, r: FOG_RADIUS } : null; }
  private fireViews(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = this.campfire.views();
    if (this.mapId === MAIN_MAP_ID) for (const f of this.mafia.fireSpots()) if (!f.out) out.push({ x: f.spot.x, y: f.spot.y });
    return out;
  }
  private fireAlerts(): { x: number; y: number; label: string }[] | undefined {
    if (this.mapId !== MAIN_MAP_ID || !this.mafia.isParticipant(this.uid)) return undefined;
    return this.mafia.fireSpots().filter((f) => !f.out).map((f) => ({ x: f.spot.x, y: f.spot.y, label: '🔥 불 끄기' }));
  }
  // 마피아 초대를 받았다: 화면 위에 작은 카드로 20초 (하던 일을 막지 않는다)
  private inviteEl: HTMLElement | null = null;
  private showMafiaInvite(nick: string): void {
    this.inviteEl?.remove();
    const join = el('button', { class: 'btn small primary', text: '참가' }), no = el('button', { class: 'btn small', text: '닫기' });
    const box = el('div', { id: 'mafia-invite' }, [el('span', { text: `🕵 ${nick} 님이 마피아에 초대했어요` }), join, no]);
    const close = () => { box.remove(); if (this.inviteEl === box) this.inviteEl = null; };
    join.onclick = async () => {
      close();
      if (this.mapId !== MAIN_MAP_ID) { this.toast('마피아는 광장이 있는 기본 맵에서만 참가할 수 있어요.', true); return; }
      const r = await this.mafia.join();
      this.toast(r === 'ok' ? '🕵 마피아에 참가했어요. 시작을 기다려 주세요.' : r === 'full' ? '꽉 찼어요.' : '참가하지 못했어요. (모집이 끝났을 수 있어요)', r !== 'ok');
    };
    no.onclick = close;
    (document.getElementById('app') || document.body).append(box);
    this.inviteEl = box; sfx('ui');
    window.setTimeout(close, 20000);
  }
  // 마피아 이름표 표시 (2026-11-28 건의: 참가자와 구경꾼을 구별): 게임 중에 살아 있는 참가자는 🕵, 유령은 👻 (유령은 유령에게만 보인다). 모두의 화면에 뜬다
  private mafiaMark(uid: string, ghost: boolean): string { return ghost ? '👻 ' : this.mafia.playing && this.mafia.isAlive(uid) ? '🕵 ' : ''; }
  // 마피아 시체 (모두에게 보임)
  private bodyViews(): import('./render').BodyView[] {
    const g = this.mafia.game;
    if (!g || g.st === 'lobby' || !g.bodies || this.mapId !== MAIN_MAP_ID) return []; // 마피아는 기본 맵에서만
    return Object.entries(g.bodies).map(([uid, b]) => ({ uid, avatar: b.a, nick: b.n, x: b.x, y: b.y }));
  }
  private entities(now: number): Entity[] {
    const me = this.me;
    const iGhost = this.mafia.isGhost(this.uid);
    const watching = this.mafia.playing && this.mafia.isParticipant(this.uid); // 게임 중인 참가자의 화면 (살았든 유령이든)
    const loose = isHomeMapId(this.mapId); // 집 안: 데리고 온 펫은 풀려나 돌아다닌다 (roamers). 따라다니지도 타지도 않는다
    const mySeat = this.sitAt;
    const myDance = this.danceOf(me.emoteId, me.poseAt, now, this.emoteHeld);
    const list: Entity[] = [{
      // 이름표: 닉네임과 그 앞뒤의 표시를 따로 넘긴다 (이름표 효과는 닉네임에만 입힌다. render.ts drawLabel 의 side)
      uid: this.uid, nickPre: this.mafiaMark(this.uid, iGhost) + this.nickMarks(this.uid), nick: this.profile.nick, nickPost: (this.mafia.game?.st === 'end' && this.mafia.knowsMafia(this.uid) ? ' 🔪' : '') + (this.home.sleeping ? ' 😴' : '') + (this.home.shield > 0 ? ` 🐟${this.home.shield}` : '') + (this.guardBroken() ? ' 💥' : ''), avatar: this.profile.avatar, x: me.dispX, y: me.dispY, dir: mySeat ? this.seatFace(mySeat) : me.dir, moving: me.moving, sit: !!mySeat && !me.moving,
      moveT: me.moving ? Math.min(1, (now - me.moveStart) / me.moveDur) : 0, pose: myDance ? 'dance' : me.pose, poseAt: myDance ? now : me.poseAt, emoteId: myDance ? 0 : me.emoteId, hold: this.emoteHeld || undefined, holdP: this.holdRing(now), dance: myDance || undefined, bubble: me.bubble,
      isMe: true, pushAt: me.pushAt, pushDir: me.pushDir, hitAt: me.hitAt, blockAt: me.blockAt,
      fishing: this.fishing.view(), hat: this.profile.eq?.h || null, pin: this.wearing('hp'), wing: this.wearing('wg'), hand: this.wearing('bl'), nameColor: this.profile.eq?.nc || null, fx: this.myFx(now), title: this.profile.eq?.tt && this.profile.own?.[this.profile.eq.tt] ? this.profile.eq.tt : null, titleText: this.profile.eq?.tt === CUSTOM_TITLE_ID ? this.wallet.titleName() || null : this.profile.eq?.tt === FISH_TITLE_ID ? stageName(this.fishTitle.shown) : null, bubbleSkin: this.profile.eq?.bb && this.profile.own?.[this.profile.eq.bb] ? this.profile.eq.bb : null,
      pet: this.pets.view(this.uid, loose ? null : this.myPet(), { x: me.x, y: me.y, fromX: me.fromX, fromY: me.fromY, moveStart: me.moveStart, moveDur: me.moveDur, moving: me.moving, dir: me.dir }, now, this.petRide.xp()),
      ghost: iGhost, mining: this.mine.active, snowBrokenAt: this.snowBrokenAt, snowReady: this.snowfight.packed,
      progress: this.home.chopProgress(now) ?? this.mine.progress(now) ?? this.farm.progress(), // 나무·금을 캐는 중, 밭을 갈거나 물을 주는 중: 머리 위 진행 막대 (2026-11-18 · 2026-12-01)
    }];
    const sNow = serverNow(); // 방어가 깨진 사람은 이름 옆에 💥 (빠따 gb 또는 눈사람 벌칙 sn. 내 이름은 guardBroken() 이 둘 다 본다)
    for (const rp of this.players.values()) {
      if (!this.onMyMap(rp.st)) continue; // 다른 맵에 있는 사람은 그리지 않는다
      // 마피아 유령은 유령에게만 보인다 (산 사람·비참가자 화면에는 아예 안 그린다)
      const ghost = this.mafia.isGhost(rp.uid);
      if (ghost && !iGhost) continue;
      const onSeat = !!rp.st.si && this.isSeat(rp.toX, rp.toY); // 새 방식: 가구 칸에 실제로 올라가 있다
      const seat = !rp.st.si ? null : onSeat ? { x: rp.toX, y: rp.toY } : this.seatOf(rp.toX, rp.toY, rp.st.d ?? 0); // 앉아 있는 사람: 바라보는 쪽 옆 칸의 가구 위에 그린다
      const hold = !!rp.st.e?.h && rp.st.e.t === rp.emoteId; // 이어지고 있는 이모트
      const dance = this.danceOf(rp.emoteId, rp.poseAt, now, hold);
      list.push({
        uid: rp.uid, nickPre: this.mafiaMark(rp.uid, ghost) + this.nickMarks(rp.uid), nick: rp.st.n, nickPost: (this.mafia.knowsMafia(rp.uid) ? ' 🔪' : '') + (rp.st.z ? ' 💤' : '') + (rp.st.hz ? ' 😴' : '') + (rp.st.sd ? ` 🐟${rp.st.sd}` : '') + (guardBrokenOf(rp.st, sNow) || snowActive(rp.st.sn, sNow) ? ' 💥' : ''), avatar: rp.st.a, x: seat && !onSeat ? seat.x : rp.x, y: seat && !onSeat ? seat.y : rp.y, dir: seat ? this.seatFace(seat) : rp.st.d ?? 0, sit: !!seat && !(onSeat && rp.moveStart > 0), moving: rp.moveStart > 0, moveT: rp.moveStart ? Math.min(1, (now - rp.moveStart) / rp.moveDur) : 0,
        pose: dance ? 'dance' : rp.pose, poseAt: dance ? now : rp.poseAt, emoteId: dance ? 0 : rp.emoteId, hold: hold || undefined, dance: dance || undefined, bubble: rp.bubble, isMe: false,
        pushAt: rp.pushAt, pushDir: rp.pushDir, hitAt: rp.hitAt, blockAt: rp.blockAt,
        fishing: rp.st.f && bobberNear(rp.toX, rp.toY, rp.st.f.x, rp.st.f.y) ? { x: rp.st.f.x, y: rp.st.f.y, bite: false, since: rp.fishAt, auto: !!rp.st.f.a, rod: rp.st.f.r || 0, stars: rp.st.f.s || 0, aw: rp.st.f.w || 0 } : null,
        hat: rp.st.h || null, pin: rp.st.hp || null, wing: rp.st.wg || null, hand: rp.st.bl || null, nameColor: rp.st.nc || null, fx: rp.st.fx || null, title: rp.st.tt || null, titleText: rp.st.tt === CUSTOM_TITLE_ID ? this.titleTextOf(rp.st.ttn) : rp.st.tt === FISH_TITLE_ID ? stageName(rp.st.tl) : null, bubbleSkin: rp.st.bb || null,
        pet: this.pets.view(rp.uid, loose ? null : rp.st.pt, { x: rp.toX, y: rp.toY, fromX: rp.prevX, fromY: rp.prevY, moveStart: rp.moveStart, moveDur: rp.moveDur, moving: rp.moveStart > 0, dir: rp.st.d ?? 0 }, now, rp.st.pl || 0),
        ghost, mining: !!rp.st.mn, snowBrokenAt: rp.st.sn || 0,
        faint: watching && !this.mafia.isParticipant(rp.uid), // 내가 마피아 게임에 끼어 있는 동안 구경꾼은 흐리게 그린다 (2026-11-28 건의)
      });
    }
    for (const e of list) {
      // 앉은 사람의 펫은 머리 위에 올라앉는다 (2026-11-20 사용자 요청). 집 안에서는 돌아다니던 펫이 올라온다 (roamers 에서 그동안 뺀다)
      if (loose && e.sit && !e.pet) { const id = e.uid === this.uid ? this.myPet() : this.players.get(e.uid)?.st.pt; if (id) e.pet = { id, x: e.x, y: e.y, moving: false, moveT: 0, hopAt: -1e9, dir: e.dir, scale: 1 }; }
      if (e.pet) { e.pet.look = this.petLook(e, now); if (e.sit) e.pet.look.perch = true; }
    }
    this.quietLabels(list, now);
    return list;
  }
  // ---- 이름표 줄이기 (2026-12-30. 설정의 "이름표": prefs.ts names, 겹쳤는지는 shared/overlap.ts) ----
  private crowd = new CrowdLabels();
  private labelOn: { uid: string; until: number } | null = null; // 방금 누른 사람: 잠깐 이름표를 전부 보인다
  private mouse: { x: number; y: number } | null = null;         // PC 의 마우스 자리 ("자동"에서 마우스를 올린 사람)
  // 마피아 게임을 하는 동안에는 설정과 상관없이 전부 보인다: 이름을 못 보면 누가 누구인지 모른다
  private namesMode(): NamesMode { return this.mafia.game?.st === 'play' && this.mafia.isParticipant(this.uid) ? 'all' : prefs().names; }
  private labelShown(uid: string, now = performance.now()): boolean { return this.labelOn?.uid === uid && now < this.labelOn.until; }
  private showLabel(uid: string): void { this.labelOn = { uid, until: performance.now() + LABEL_SHOW_MS }; }
  private quietLabels(list: Entity[], now: number): void {
    const mode = this.namesMode();
    if (mode === 'all') return;
    if (mode !== 'auto') { for (const e of list) if (mode === 'tap' && this.labelShown(e.uid, now)) e.loud = true; else e.quiet = 2; return; }
    const level = this.crowd.update(list, now), over = this.mouse && this.playerAtScreen(this.mouse.x, this.mouse.y);
    for (const e of list) { const q = level(e.uid); if (q && (e.uid === over || this.labelShown(e.uid, now))) e.loud = true; else if (q) e.quiet = e.isMe ? 1 : q; } // 내 이름은 남긴다
  }
  // 캐릭터를 눌렀다 (폰은 톡 치기, PC 는 오른쪽 단추. "누를 때만"에서는 왼쪽 단추도). "누를 때만"이면 먼저 이름표를 보이고, 보이는 동안 또 누르면 메뉴
  private poke(uid: string, x: number, y: number): void {
    const wait = this.namesMode() === 'tap' && !this.labelShown(uid);
    this.showLabel(uid);
    if (wait) return;
    if (uid === this.uid) this.openMyMenu(x, y); else this.openPlayerMenu(uid, x, y);
  }
  // 내가 데리고 다니는 펫 (가진 것일 때만)
  private myPet(): string | null { const pt = this.profile.eq?.pt; return pt && this.profile.own?.[pt] ? pt : null; }
  // 남의 작명 칭호의 글자 (2026-11-27): 접속 표시의 글자를 다듬어 쓴다. 화면을 그릴 때마다 불리므로 다듬은 것을 적어 둔다
  private titleTexts = new Map<string, string | null>();
  private titleTextOf(raw: unknown): string | null {
    if (typeof raw !== 'string' || !raw) return null;
    let t = this.titleTexts.get(raw);
    if (t === undefined) { if (this.titleTexts.size > 200) this.titleTexts.clear(); t = cleanTitleName(raw) || null; this.titleTexts.set(raw, t); }
    return t;
  }
  // 머리핀 · 날개 · 손에 드는 것 (2026-11-26): 착용했고 가지고 있는 것만
  private wearing(key: 'hp' | 'wg' | 'bl'): string | null { const id = this.profile.eq?.[key]; return id && this.profile.own?.[id] ? id : null; }

  // ---------- 이동 ----------
  occupied(x: number, y: number): boolean {
    for (const rp of this.players.values()) if (rp.toX === x && rp.toY === y && this.onMyMap(rp.st) && !this.mafia.passThrough(rp.uid)) return true;
    return false;
  }
  playerAt(x: number, y: number): RemotePlayer | null {
    for (const rp of this.players.values()) if (Math.round(rp.x) === x && Math.round(rp.y) === y && this.onMyMap(rp.st) && !this.mafia.passThrough(rp.uid)) return rp;
    return null;
  }
  passThrough(uid: string): boolean { return this.mafia.passThrough(uid); }
  ghostHidden(uid: string): boolean { return this.mafia.isGhost(uid) && !this.mafia.isGhost(this.uid); } // entities() 가 그리지 않는 유령과 같은 조건
  // pushed: 밀치기·끌기로 움직이는 걸음. 밀려서는 방(카지노)에 들어가지 않는다: 들어가면 자리에 고정되고 모바일은 화면이 덮여, 문 앞에서 밀어 넣는 장난이 된다
  canStep(nx: number, ny: number, pushed = false): boolean {
    if (this.me.locked || this.switching) return false;
    // 카지노 안: 자리에 고정. 판의 나가기 버튼으로만 나간다 (2026-11-12).
    // 실제로 그 방 안에 서 있을 때만 막는다: 재접속 때 자리를 뺏겨 방 밖으로 옮겨진 경우(net.ts reclaim)에는 걸어서 빠져나올 수 있어야 한다 (첫 걸음의 afterStep 이 퇴장 처리)
    if (this.me.roomId && roomAt(this.map, this.me.x, this.me.y)?.id === this.me.roomId) return false;
    // 눈덩이·눈사람은 이 화면에서만 길을 막는다 (서버 점유와 무관). 밀 수 있는 눈덩이는 걸어 들어가 미는 것이라 막지 않는다 (밀려 나간 걸음은 눈덩이를 못 민다)
    if (!isWalkable(this.map, nx, ny) || this.occupied(nx, ny) || this.campfire.burningAt(nx, ny) || this.christmas.blocks(nx, ny) || inBell(this.map, this.mapId, nx, ny) || (pushed ? this.winter.toyAt(nx, ny) : this.winter.stepBlocked(this.me.x, this.me.y, nx, ny, this.winterBlockedFn))) return false;
    const cur = roomAt(this.map, this.me.x, this.me.y);
    const target = roomAt(this.map, nx, ny);
    if (target && target !== cur) {
      if (pushed) return false;
      if (primaryOnlyRoom(this.mapId, target)) return false; // 다른 맵의 카지노에는 못 들어간다
      const rs = this.rooms[target.id];
      if (rs && rs.state !== 'open') return false;
      if (rs && rs.members && Object.keys(rs.members).length >= (target.cap || 2)) return false;
    }
    return true;
  }
  private entering = false;
  private mapGen = 0; // 맵을 옮길 때마다 +1. 비동기 응답이 옮기기 전 맵 좌표로 이어 가지 않게 대조한다
  // turned: 이번에 방향도 바뀌었다. 걸음이 나가면 방향이 같이 가고, 못 나가면 방향만 따로 알린다
  private async tryMove(nx: number, ny: number, turned = false, onDone?: (ok: boolean) => void): Promise<void> {
    const faceOnly = () => { if (turned) this.net.setDir(this.me.dir); };
    if (this.entering) { faceOnly(); return; }
    const cur = roomAt(this.map, this.me.x, this.me.y);
    const target = roomAt(this.map, nx, ny);
    if (target && target !== cur) {
      this.entering = true;
      const gen = this.mapGen;
      const ok = await this.roomMgr.tryEnter(target).finally(() => { this.entering = false; });
      if (gen !== this.mapGen || this.switching) { if (ok) this.roomMgr.leave(target.id); return; } // 그 사이 맵이 바뀌었다
      if (!ok) { this.toast('방이 가득 찼거나 추첨 중입니다.', true); faceOnly(); return; }
      if (this.me.moving || this.me.locked) { this.roomMgr.leave(target.id); faceOnly(); return; }
      this.me.roomId = target.id;
      this.net.setRoom(target.id);
    }
    this.startStep(nx, ny, undefined, onDone ? { onDone } : undefined);
  }
  startStep(nx: number, ny: number, pushedDir?: Dir, opts?: { dur?: number; onDone?: (ok: boolean) => void }): void {
    const me = this.me;
    const ox = me.x, oy = me.y;
    this.freeEmote(); // 움직이면 고정해 둔 이모트가 풀린다
    me.fromX = me.x; me.fromY = me.y; me.x = nx; me.y = ny; me.moveStart = performance.now(); me.moving = true;
    // Shift 를 누른 채 이동하면 2배 속도. 펫이 있으면 레벨마다 걷기가 빨라진다 (Lv10 25%. 2026-11-10). 밀려난 경우는 보통 속도. 갈고리처럼 여러 칸이면 dur 로 받는다
    me.moveDur = opts?.dur ?? (pushedDir === undefined ? (this.mafia.inPlay() ? STEP_MS : this.input.running ? STEP_MS / 2 : this.petRide.walkMs()) : STEP_MS); // 펫 레벨마다 걷기 2.5% 빠름 (Lv10 128ms). 마피아 게임 중의 살아 있는 참가자는 모두 같은 걸음이다 (달리기·펫 속도 없음. 2026-11-28 건의)
    this.net.step(nx, ny, me.dir, ox, oy).then((ok) => {
      if (!ok && me.x === nx && me.y === ny) {
        // 점유 실패: 되돌리기
        me.x = ox; me.y = oy; me.fromX = ox; me.fromY = oy; me.dispX = ox; me.dispY = oy; me.moving = false;
        const z = roomAt(this.map, ox, oy);
        if (me.roomId && (!z || z.id !== me.roomId)) { this.roomMgr.leave(me.roomId); me.roomId = null; this.net.setRoom(null); }
        this.net.setDir(me.dir); // 걸음에 실어 보낸 방향도 같이 거부됐으니 따로 알린다
      } else if (ok && me.moving && me.x === nx && me.y === ny && this.framesStalled()) this.finishMove(); // 뒤쪽 탭: 애니메이션 없이 바로 도착 처리
      opts?.onDone?.(ok);
    });
  }
  // 밀치기·끌기를 당했다: 도착(moveMs 뒤)하고 PUSH_STUN_MS 동안 못 움직인다. 😵 는 도착 시점부터 1초 (render 가 hitAt 이 미래여도 그때부터 그린다)
  stunAfter(moveMs: number): void {
    const now = performance.now();
    this.me.stunUntil = Math.max(this.me.stunUntil, now + moveMs + PUSH_STUN_MS);
    this.me.hitAt = now + moveMs;
  }
  // 펫 방어 (Lv8 이상): 밀치기·장풍·말랑이·끌기·갈고리를 갑옷처럼 막는다. 막은 보통 밀치기·말랑이는 80% 로 되받아친다 (net.ts, toss.ts)
  petGuard(): boolean { return !this.snowPenaltyActive() && this.petRide.guard(); }
  // ---- 빠따에 맞아 방어가 깨진 상태 (2026-11-11) ----
  // 풀리는 서버 시각. 새로고침으로 풀리지 않게 브라우저에도 적어 둔다 (start 에서 되살린다)
  // 눈사람 벌칙(snowBrokenAt)은 같은 효과(갑옷·펫 방어·되받아치기 없음)를 SNOW_PENALTY_MS 동안 주지만 guardUntil 은 건드리지 않는다: 60초 빠따가 30분 벌칙을 줄이거나 늘리지 못한다
  guardUntil = 0;
  snowPenaltyActive(): boolean { return snowActive(this.snowBrokenAt, serverNow()); }
  guardBroken(): boolean { return serverNow() < this.guardUntil || this.snowPenaltyActive(); }
  // 이름표 앞의 표시: 낚시 대회 우승 🏆 · 지난 주 랭킹 1위 🎣🐛🧸 (2026-11-21. 여럿이면 붙여 쓰고 한 칸 띈다)
  sprout(): 0 | 1 | 2 { return this.first.sprout(); }
  typing(): boolean { return this.hud.typing(); }
  quietNow(): boolean { return this.tvBlocked(); } // 마피아 게임에 낀 동안에는 첫걸음을 숨긴다
  // 첫걸음의 화살표 (2026-12-30). 화면 밖이면 가장자리에 그리는데, 위쪽 카드와 아래쪽 채팅·버튼에 가리지 않게 여백을 넘긴다
  private guideView(): import('./render').RenderState['guide'] {
    const g = this.first.goal;
    if (!g || this.photoHide) return null;
    // 화살표가 비켜 갈 것들: 카드 · 채팅창 · 폰의 조이스틱과 버튼 (화면 가운데에서 잰 자리에 여유 16px)
    const c = this.engine.canvas.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    const avoid = ['first-card', 'chat', 'joy', 'mbtns', 'mbtn-emote', 'mbtn-bat'].flatMap((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r?.width && r.height ? [{ l: r.left - cx - 16, t: r.top - cy - 16, r: r.right - cx + 16, b: r.bottom - cy + 16 }] : []; });
    return { ...g, avoid };
  }
  fReady(): boolean { return !!this.canvasHint()?.text; } // 지금 F 를 누르면 되는 것이 있나
  // 자주 묻는 질문 (2026-12-30. shared/guide.ts)
  private guideCtx(): GuideCtx { return { prices: this.config.prices, contest: this.contest.cfg(), touch: this.hud.mobile }; }
  openGuide(q = ''): void { this.input.releaseAll(); openGuide({ ctx: this.guideCtx(), say: (t) => this.hud.focusChat(t) }, q); }
  // 채팅에 "?각성" 처럼 쳤다: 답을 나에게만 보여 준다. 그림방에서는 정답을 치는 칸이라 하지 않는다
  private answer(text: string): boolean {
    const c = this.guideCtx(), found = this.me.roomId === DRAW_ROOM ? null : askInChat(text, c);
    if (!found) return false;
    this.chat.systemMessage(`❔ ${found[0].q} ${found[0].a(c)}${found.length > 1 ? ` 비슷한 질문이 ${Math.min(9, found.length - 1)}개 더 있어요(❔ 버튼).` : ''} 이 답은 나에게만 보여요.`);
    return true;
  }
  // 첫걸음(stage 0)이나 장비 갖추기(1)를 다 했다. 처음 온 사람은 창을 닫으면 오늘의 룰렛이 뜬다 (첫걸음을 하는 동안에는 띄우지 않았다). more: 2단계가 이어진다
  firstEnd(gift: boolean, stage: 0 | 1 = 0, more = false): void {
    this.input.releaseAll();
    openFirstEnd({ gift, stage, prices: this.config.prices, more: more ? () => this.first.fold(false) : null, faq: () => this.openGuide(), closed: () => { if (gift && !this.wallet.rouletteDoneToday()) window.setTimeout(() => { if (!this.stopped && !stealthOn()) this.openRoulette(); }, 600); } });
  }
  private nickMarks(uid: string): string { const m = ((uid === this.uid ? this.sprout() : this.players.get(uid)?.st.nb) ? '🌱' : '') + this.bday.mark(uid) + this.contest.medal(uid) + this.weekTop.marks(uid); return m ? `${m} ` : ''; } // 오늘 생일 🎂 + 대회 1~3등 🏆 · 🥈 · 🥉 + 주간 1위
  breakGuard(byNick: string, dark = false): void {
    if (this.home.useShield(byNick, dark)) return; // 겨울잠으로 쌓은 든든함: 빠따 한 번을 막는다 (방어가 안 깨지니 갑옷·펫이 그대로 막는다. 상대 빠따는 소모됐다)
    this.guardUntil = serverNow() + GUARD_BREAK_MS;
    try { localStorage.setItem(`mv-gb-${this.uid}`, String(this.guardUntil)); } catch { /* ignore */ }
    this.net.setGuardBroken(this.guardUntil);
    sfx('bat');
    // 어둠의 빠따(dark)는 byNick 이 "누군가"로 온다: 누가 쳤는지 알림에도 기록에도 남기지 않는다
    const bat = dark ? `🌑 ${byNick}의 어둠의 빠따` : `🏏 ${byNick} 의 빠따`;
    this.toast(`${bat}에 방어가 깨졌다! ${GUARD_BREAK_MS / 1000}초 동안 갑옷·펫이 막아 주지 않는다.`, true);
    this.events.emit('log', { channel: 'sys', from: '', text: `${bat}에 방어가 깨졌다 (${GUARD_BREAK_MS / 1000}초)`, ts: serverNow() });
  }
  petReflect(): boolean { return !this.snowPenaltyActive() && this.petRide.rollReflect(); }
  // 순간이동 전 정리: 낚시 중이면 취소, 방에 있으면 나간다 (리스폰·관리자 이동 공용)
  leaveForTeleport(): void {
    const me = this.me;
    this.fishing.cancel();
    this.mine.cancel();
    if (me.roomId) { const left = me.roomId; me.roomId = null; this.seat = null; this.net.setRoom(null); this.roomMgr.leave(left); }
  }
  // 화면 갱신(rAF)이 멈춰 있나: 탭이 뒤에 있거나 창이 가려지거나 PC 가 잠겨 있으면 tick 이 돌지 않는다.
  // 그동안에도 밀치기는 통해야 하므로(자리 비운 자동 낚시꾼을 밀어낼 수 있게) 걸음을 애니메이션 없이 끝낸다 (2026-11-06)
  private framesStalled(): boolean { return document.visibilityState !== 'visible' || performance.now() - this.lastTickAt > 500; }
  private finishMove(): void {
    const me = this.me;
    me.moving = false; me.dispX = me.x; me.dispY = me.y;
    this.checkSeat();
    this.fishing.cancel(); // 밀려났으니 던져 둔 찌는 거둔다 (tick 이 돌 때와 같은 동작)
    this.afterStep();
  }
  settleIfStalled(): void {
    const me = this.me;
    if (me.moving && this.framesStalled() && performance.now() - me.moveStart >= me.moveDur) this.finishMove();
  }
  // 관리자가 config/minVersion 을 올렸다: 이 클라이언트는 옛 버전이므로 위치를 저장하고 새로고침한다 (로그인은 유지되어 같은 자리로 돌아온다)
  reloadForUpdate(min: number): void {
    if (this.reloading || this.stopped) return;
    let tried = 0;
    try { tried = Number(sessionStorage.getItem('mv-reload-for')) || 0; } catch { /* ignore */ }
    // 새로고침했는데도 옛 버전(캐시)이면 반복하지 않고 안내만 한다
    if (tried >= min) { this.toast('새 버전이 나왔습니다. Ctrl+F5 로 새로고침해 주세요.', true); return; }
    this.reloading = true;
    try { sessionStorage.setItem('mv-reload-for', String(min)); } catch { /* ignore */ }
    this.toast('새 버전이 나와 곧 새로고침합니다.');
    void this.net.savePos().then(() => window.setTimeout(() => location.reload(), 1500));
  }
  private afterStep(): void {
    const me = this.me;
    const z = roomAt(this.map, me.x, me.y);
    if (me.roomId && (!z || z.id !== me.roomId)) {
      const left = me.roomId;
      me.roomId = null; this.seat = null;
      this.net.setRoom(null);
      this.roomMgr.leave(left);
    } else if (z && !me.roomId) {
      // 등록 없이 방 안에 서 있게 된 경우(순간이동 등): 등록 시도, 실패하면 밖으로
      me.roomId = z.id;
      this.net.setRoom(z.id);
      const gen = this.mapGen;
      this.roomMgr.tryEnter(z).then((ok) => { if (gen !== this.mapGen) { if (ok) this.roomMgr.leave(z.id); return; } if (!ok) { const exit = z.exit || { x: z.x, y: z.y + z.h }; this.teleportTo(exit.x, exit.y); me.roomId = null; this.net.setRoom(null); } else void this.seatInRoom(z); });
    } else if (z && me.roomId === z.id) void this.seatInRoom(z); // 걸어서 들어왔다: 빈 자리에 앉힌다
    // 장풍에 밀렸으면 한 칸 더 (벽·사람·방 정원이면 거기서 멈춤)
    if (me.pushMore && !me.moving) {
      const pm = me.pushMore; me.pushMore = null;
      const nx = me.x + pm.dx, ny = me.y + pm.dy;
      if (this.canSeat(nx, ny)) { me.pushAt = performance.now(); me.pushDir = pm.dir; this.seatBy(nx, ny, pm.dir, STEP_MS); } // 그 칸이 빈 의자면 앉는다
      else if (this.canStep(nx, ny, true)) { me.pushAt = performance.now(); me.pushDir = pm.dir; this.startStep(nx, ny, pm.dir); }
    }
  }
  // ---- 카지노: 들어오면 빈 자리에 앉혀 고정한다 (2026-11-12, 사용자 요청) ----
  // 안에서는 걸어 다닐 수 없고(canStep), 밀치기·끌기·말랑이도 주고받지 않는다: 받는 쪽(net.ts·toss.ts)이 무시하고, 보내는 쪽은 상대의 st.r 을 보고 미리 건너뛴다.
  // 나갈 때는 경마 판의 나가기 버튼(leaveCasino). 리스폰·관리자 이동은 그대로 통한다(leaveForTeleport)
  private seat: { x: number; y: number } | null = null;
  private seating = false;
  private async seatInRoom(z: Zone): Promise<void> {
    const me = this.me;
    if (this.seat || this.seating) return;
    this.seating = true;
    try {
      const tried = new Set<string>();
      for (let i = 0; i < 6; i++) {
        if (me.roomId !== z.id || this.switching) return; // 그새 나갔다
        const t = roomSeat(this.map, z, (x, y) => this.occupied(x, y) || tried.has(`${x},${y}`));
        if (!t) break;
        tried.add(`${t.x},${t.y}`);
        const ox = me.x, oy = me.y;
        if (await this.net.step(t.x, t.y, 0, ox, oy)) {
          if (me.roomId !== z.id) return;
          me.dir = 0; me.x = t.x; me.y = t.y; me.fromX = t.x; me.fromY = t.y; me.dispX = t.x; me.dispY = t.y; me.moving = false;
          this.seat = t;
          return;
        }
      }
      // 앉을 자리를 못 잡았다(자리 정보가 어긋난 드문 경우): 문을 막고 서 있지 않게 내보낸다
      this.toast('카지노에 앉을 자리가 없어 밖으로 나왔습니다.', true);
      await this.leaveCasino();
    } finally { this.seating = false; }
  }
  private leavingRoom = false;
  // 경마 판의 나가기 버튼: 문 앞(차 있으면 가장 가까운 빈 칸)으로 나온다
  async leaveCasino(): Promise<void> {
    const me = this.me;
    const id = me.roomId;
    if (!id || this.leavingRoom || this.switching) return;
    this.leavingRoom = true;
    try {
      const z = this.roomMgr.zoneOf(id);
      const exit = z ? (z.exit || { x: z.x, y: z.y + z.h }) : this.map.spawn;
      const ox = me.x, oy = me.y;
      await this.teleportTo(exit.x, exit.y); // 방 안의 칸은 고르지 않는다 (findFreeTile avoidRooms)
      if (me.x === ox && me.y === oy) { this.toast('나갈 자리를 잡지 못했습니다. 잠시 후 다시 눌러 주세요.', true); return; }
      me.roomId = null; this.seat = null;
      this.net.setRoom(null);
      void this.roomMgr.leave(id);
    } finally { this.leavingRoom = false; }
  }
  // 순간이동: 점유 선점에 실패하면(동시 퇴장 등) 다른 빈 타일로 재시도
  async teleportTo(x: number, y: number): Promise<void> {
    const me = this.me;
    if (this.switching) return; // 맵을 옮기는 중: 옛 맵 좌표로 걸음을 보내지 않는다
    this.freeEmote();
    const tried = new Set<string>();
    const tree = treeTaken(this.map, this.mapId, serverNow());
    for (let i = 0; i < 8; i++) {
      const t = findFreeTile(this.map, x, y, (a, b) => this.occupied(a, b) || this.campfire.burningAt(a, b) || tree(a, b) || inBell(this.map, this.mapId, a, b) || tried.has(`${a},${b}`), true);
      tried.add(`${t.x},${t.y}`);
      const ox = me.x, oy = me.y;
      if (await this.net.step(t.x, t.y, me.dir, ox, oy)) {
        me.x = t.x; me.y = t.y; me.fromX = t.x; me.fromY = t.y; me.dispX = t.x; me.dispY = t.y; me.moving = false;
        this.checkSeat(); // 앉은 채로 옮겨졌으면 바로 일어난 것으로 (화면 갱신이 멈춘 뒤쪽 탭에서도)
        return;
      }
    }
  }

  // ---------- 수상한 낚시터 (철마다 모습과 물고기가 바뀌는 맵. shared/pond.ts · map.ts buildPondMap) ----------
  // 철이 바뀌는 순간 그 안에 있으면 맵을 갈아 끼운다 (1초에 한 번 본다. 뒤쪽 탭에서도 돈다). 서 있는 자리는 그대로고, 설 수 없는 칸이 됐으면(겨울의 얼음 구멍) 옆 칸으로 옮긴다
  private async pondTick(): Promise<void> {
    if (this.mapId !== WINTER_MAP_ID || this.switching) return;
    const theme = pondThemeAt(serverNow()), me = this.me;
    if (theme === this.map.pond) return;
    const auto = this.wallet.autoReelActive() && !!this.fishing.targetTile(); // 자동 낚시를 켜 두고 낚던 사람
    this.fishing.cancel(); this.bugs.clear();
    this.setMap(buildPondMap(theme));
    this.resetWinter();
    this.toast(`수상한 낚시터에 ${PONDS[theme].name}이 왔습니다. 물고기도 바뀌었어요!`);
    // 연못이 얼거나 녹아서 던질 곳이 없어졌으면 가장 가까운 빈 낚시 자리로 옮겨 이어 낚게 한다 (밤새 켜 둔 자동 낚시가 멈추지 않게. 여럿이 한꺼번에 옮기다 자리를 뺏기면 그다음 자리로)
    if (auto) for (const s of fishSpots(this.map, me.x, me.y)) {
      if (this.stopped || this.fishing.targetTile()) break;
      if (this.occupied(s.x, s.y)) continue;
      me.dir = s.dir; await this.teleportTo(s.x, s.y);
    }
    if (!this.sitAt && !isWalkable(this.map, me.x, me.y)) void this.teleportTo(me.x, me.y);
  }
  // 그 칸에 지금 보이는 오브젝트: 벤 나무는 그루터기·덤불로(trees.ts), 낚시터의 금도끼·수박·허수아비는 당한 뒤 한 시간 동안 당한 모습으로
  private objShown = (x: number, y: number, id: number): number => {
    const o = this.trees.shown(x, y, id), done = PRANK_DONE[o];
    return done !== undefined && this.snowmen?.taken(x, y) ? done : o;
  };
  // ---- 겨울의 눈놀이 (눈덩이. winterplay.ts) ----
  private resetWinter(): void { this.winter = new WinterPlay(this.map, this.winterBlockedFn); this.smash = null; this.snowfight.reset(); this.syncSnowmen(); }
  // 모두에게 보이는 눈사람을 눈놀이에 맞춘다 (목록이 바뀔 때, 그리고 녹거나 다시 서는 시각을 넘기려고 5초에 한 번)
  private syncSnowmen(): void {
    if (!this.winter?.active || !this.snowmen) return;
    const list = this.snowmen.list();
    this.winter.setMen(list.filter((m) => !this.winterBlocked(m.x, m.y)), list.filter((m) => m.mine).length); // 부서진 자리에 누가 서 있으면 그 사람 위에 서지 않고, 비킨 뒤에 다시 선다
  } // 뭉친 눈도 맵을 옮기면 사라진다
  // ---- 스키 장갑 눈싸움 (snowfight.ts): 눈 위에서 F 로 뭉치고 다음 F 로 던진다. 뭉친 눈은 이 브라우저에만 있다 ----
  private snowfight = new SnowfightState();
  private glovesOn(): boolean { return !!this.profile.eq?.[SKI_GLOVES_EQ] && !!this.profile.own?.[SKI_GLOVES_ID]; } // 가지고 있고 직접 낀 것만
  private snowGate(): SnowGate {
    const me = this.me;
    const busy = this.switching || !this.input.enabled || me.moving || me.locked || !!me.roomId || performance.now() < me.stunUntil || this.mafia.frozen();
    return snowGateAt(this.map, me.x, me.y, this.glovesOn(), busy);
  }
  private snowfightF(): void {
    const a = this.snowfight.press(this.snowGate(), this.input.interactRepeat); // 키를 누르고 있어 반복된 F 는 뭉치기·던지기 어느 쪽도 하지 않는다
    if (a === 'throw' && this.toss.throwSnow()) { this.snowfight.consume(); this.doEmote(12); }
  }
  // 사람이 서 있는(또는 걸어 들어오는) 칸: 눈덩이를 놓거나 굴려 넣지 않는다
  private winterBlocked(x: number, y: number): boolean {
    const me = this.me;
    return (me.x === x && me.y === y) || (me.moving && me.fromX === x && me.fromY === y) || this.occupied(x, y) || !!this.playerAt(x, y);
  }
  private winterBlockedFn = (x: number, y: number): boolean => this.winterBlocked(x, y);
  // ---- 건드리면 벌칙인 것: F 두 번 (처음엔 확인만, 두 번째가 벌칙을 서버에 쓴다) ----
  // 맵에 늘 셋이 놓여 있다: 봄 금도끼 · 여름 수박 · 가을 허수아비 옷 · 겨울 눈사람. 겨울에는 사람들이 만든 눈사람도 부술 수 있다 (2026-12-24, 저장소 주인 요청. 글과 칭호는 shared/pond.ts 의 prank)
  // 서 있는 자리·방향·건드릴 것이 그대로이고 SMASH_CONFIRM_MS 안일 때만 두 번째 F 가 이어진다. 움직이거나 돌아서거나 다른 F 를 쓰면 처음부터
  private smash: { mx: number; my: number; px: number; py: number; dir: number; until: number } | null = null;
  private smashing = false; // 벌칙을 쓰는 중 (끝날 때까지 F 무시)
  // 바로 앞의 건드릴 것 (없거나 이미 당했으면 null)
  private prankAhead(): { x: number; y: number } | null {
    const me = this.me;
    if (!this.map.pond || me.moving) return null;
    if (this.winter.active) return this.winter.manAhead(me.x, me.y, me.dir);
    const x = me.x + (me.dir === 2 ? 1 : me.dir === 1 ? -1 : 0), y = me.y + (me.dir === 0 ? 1 : me.dir === 3 ? -1 : 0);
    return objectAt(this.map, x, y) in PRANK_DONE && !this.snowmen.taken(x, y) ? { x, y } : null;
  }
  private checkSmash(now: number): void {
    const s = this.smash, me = this.me;
    if (!s || this.smashing) return;
    const man = this.prankAhead();
    if (!man || man.x !== s.mx || man.y !== s.my || me.x !== s.px || me.y !== s.py || me.dir !== s.dir || now > s.until) this.smash = null;
  }
  private smashStep(man: { x: number; y: number }): void {
    if (this.input.interactRepeat || this.smashing) return; // 키를 누르고 있어 반복된 F 는 세지 않는다
    const me = this.me;
    if (!this.smash) {
      // 직전에 건드린 지 얼마 안 됐으면 확인(첫 F)도 시작하지 않는다: 남은 시간을 알리고, 지난 뒤에 F 두 번을 처음부터 다시 누르게 한다 (규칙의 연타 간격과 같다)
      const wait = this.snowPenalty.waitMs();
      if (wait > 0) { this.toast(prankAt(serverNow()).wait(Math.ceil(wait / 1000)), true); return; }
      this.smash = { mx: man.x, my: man.y, px: me.x, py: me.y, dir: me.dir, until: performance.now() + SMASH_CONFIRM_MS }; return; }
    void this.doPrank(man);
  }
  // 벌칙(서버 쓰기)이 성공한 뒤에만 눈사람이 사라지고 금도끼·수박·허수아비가 당한 모습이 된다. 실패하면 그대로. 전체 알림은 breakSnowman 이 낸다
  private async doPrank(man: { x: number; y: number }): Promise<void> {
    this.smashing = true;
    const play = this.winter;
    let ok = false;
    try { ok = await this.snowPenalty.breakSnowman(this.snowmen.hitUpdate(man.x, man.y)); } catch (e) { console.warn('snowman penalty failed', e); }
    this.smashing = false; this.smash = null;
    if (!ok) { this.toast(prankAt(serverNow()).fail, true); return; }
    play.removeMan(man.x, man.y);
    this.toast(grudgeHint(grudgeAt(this.snowBrokenAt || serverNow()))); // 저지른 사람에게만: 무엇을 잃었고 무엇을 노릴 수 있는지
  }

  // ---------- 포탈 (맵 이동) ----------
  private setMap(map: MapData): void {
    this.syncTv(); // 클럽 안이거나 마와폰으로 유튜브 화면을 켜 둔 동안에만 DJ 상태를 구독한다
    this.map = map;
    if (!isHomeMapId(this.mapId)) faceChairs(map); // 탁자 옆 의자는 탁자를 본다 (집 안은 주인이 정한 방향 그대로)
    if (isHomeMapId(this.mapId)) this.homePets.setMap(map); else this.homePets.clear();
    this.boardZone = map.zones.find((z) => z.kind === 'board');
    this.fishZone = map.zones.find((z) => z.kind === 'fish');
    this.arcadeZone = map.zones.find((z) => z.kind === 'arcade');
    this.derbyTellers = map.zones.filter((z) => z.kind === 'teller');
    this.linkZones = map.zones.filter((z) => z.kind === 'link' && !!gameLinkOf(z.id));
  }
  private builtinMaps = new Map<string, MapData>(); // 코드에 든 맵은 한 번 만들어 두고 다시 쓴다
  // ---- 집 안을 돌아다니는 펫 (2026-11-18, homepets.ts): 집 주인이 가진 펫 전부 + 손님들이 데리고 온 펫. 집 안에서는 아무도 펫을 달고 다니지 않는다 (entities 가 따라다니는 펫을 그리지 않는다) ----
  private homePets = new HomePets();
  private guestPets: string[] = []; // 남의 집: 들어갈 때 한 번 읽어 온 그 집 주인의 펫
  private loadGuestPets(): void {
    this.guestPets = [];
    if (!isHomeMapId(this.mapId)) return;
    const owner = homeOwnerOf(this.mapId);
    if (owner === this.uid) return; // 내 집은 내 보관함을 그대로 본다
    const gen = this.mapGen;
    get(ref(db, `users/${owner}/own`)).then((s) => { if (gen === this.mapGen) this.guestPets = ownedPets(s.val() as Record<string, unknown> | null); }).catch(() => {});
  }
  private roamers(): import('./render').PetView[] | undefined {
    if (!isHomeMapId(this.mapId)) return undefined;
    const owner = homeOwnerOf(this.mapId), mine = owner === this.uid;
    const rp = mine ? null : this.players.get(owner);
    const here = rp && this.onMyMap(rp.st) ? rp : null;
    // 집 안에서는 레벨과 상관없이 전부 기본(작은) 크기로 돌아다닌다 (2026-11-18 사용자 요청: 데리고 온 펫만 큰 것이 어색했다)
    const led = mine ? this.myPet() : here?.st.pt ?? null;
    // 밭을 맡은 펫은 돌아다니지 않고 그 밭에 있다 (2026-12-07. shared/farm.ts 의 "펫이 맡은 밭")
    const tend = this.farm.tendSpots(), tending = new Set(tend.map((t) => t.id));
    const ids = (mine ? ownedPets(this.profile.own) : this.guestPets).filter((id) => !tending.has(id));
    const ownerSits = mine ? this.sitting() : !!here?.st.si; // 앉은 사람의 펫은 머리 위에 있다: 돌아다니는 쪽에서 뺀다
    const pets: RoamPet[] = ids.filter((id) => !(ownerSits && id === led)).map((id) => ({ key: `${owner}|${id}`, id }));
    if (led && !ids.includes(led) && !tending.has(led) && !ownerSits) pets.push({ key: `${owner}|${led}`, id: led }); // 주인의 펫 목록을 아직 못 읽었어도 데리고 온 펫은 보인다
    // 손님이 데리고 온 펫 (나 포함). 손님마다 열쇠가 달라 같은 종류라도 따로 돌아다닌다
    const myPet = mine ? null : this.myPet();
    if (myPet && !this.sitting()) pets.push({ key: `${owner}|${this.uid}|${myPet}`, id: myPet });
    for (const g of this.players.values()) if (g.uid !== owner && g.st.pt && this.onMyMap(g.st) && !g.st.si) pets.push({ key: `${owner}|${g.uid}|${g.st.pt}`, id: g.st.pt });
    const out = pets.length ? this.homePets.views(pets, serverNow()) : [];
    for (const t of tend) out.push({ id: t.id, x: t.x + TEND_PET_DX, y: t.y + TEND_PET_DY, moving: false, moveT: 0, hopAt: -1e9, dir: 1, scale: 1 });
    return out.length ? out : undefined;
  }
  // ---- 낮과 밤 (2026-11-18, shared/daylight.ts): 바깥 맵만. 집 안과 금광은 실내라 그대로. 내 메뉴에서 끌 수 있다 (이 브라우저에만 적는다) ----
  private dayOff = ((): boolean => { try { return localStorage.getItem('mv-daylight-off') === '1'; } catch { return false; } })();
  private nightTint(): DayTint | null {
    if (this.dayOff || isHomeMapId(this.mapId) || this.mapId === GOLD_MINE_MAP_ID || this.mapId === CLUB_MAP_ID) return null;
    return dayTint(kstMinuteOfDay(serverNow()));
  }
  // ---- 새해 맞이 (2026-12-07, shared/newyear.ts): 광장 분수 위의 불꽃놀이 · 초읽기 · 새해 인사. 전부 서버 시각에서 계산한다 (서버로 가는 것이 없다) ----
  nyShift = 0; // 시험용: 콘솔에서 이 값(ms)을 바꾸면 새해 연출의 시각만 그만큼 밀린다 (평소에는 0. 상점의 한정 판매와는 무관하다)
  private nyAt = 0; private nyCount = 0; private nyGreeted = 0; private nyLevel = 0; private nyBoom = 0;
  private nySpot: { map: MapData; x: number; y: number } | null = null;
  private nyNow(): number { return serverNow() + this.nyShift; }
  // 쏘아 올리는 자리 (칸): 분수(2×2)의 한가운데. 분수가 없으면 맵의 한가운데
  private fireworkSpot(): { x: number; y: number } {
    if (this.nySpot?.map !== this.map) { const f = fountainSpot(this.map); this.nySpot = { map: this.map, x: f ? f.x + 1 : this.map.w / 2, y: f ? f.y + 1 : this.map.h / 2 }; }
    return this.nySpot;
  }
  private skyLevel(at: number): number { return Math.max(fireworkLevel(at), this.bday.popping ? 1 : 0); } // 새해 불꽃놀이 또는 생일 케이크의 촛불을 끈 뒤의 폭죽
  private fireworksView(): { x: number; y: number; level: number; at: number } | undefined {
    if (this.mapId !== MAIN_MAP_ID) return undefined;
    const at = this.nyNow(), level = this.skyLevel(at);
    if (level <= 0) return undefined;
    const s = this.fireworkSpot();
    return { x: s.x, y: s.y, level, at };
  }
  private newYearTick(now: number): void {
    if (now - this.nyAt < 200) return;
    this.nyAt = now;
    const t = this.nyNow(), quiet = this.tvBlocked(), plaza = this.mapId === MAIN_MAP_ID; // 마피아 게임에 낀 동안에는 알림을 띄우지 않는다
    const n = newYearCount(t);
    if (n !== this.nyCount) { this.nyCount = n; if (n && !quiet) { banner(`${n}`, '🎉 새해까지', 950); sfx('tick'); } }
    const year = newYearGreeting(t);
    if (year && year !== this.nyGreeted) { this.nyGreeted = year; if (!quiet) { banner(`${year}년 새해 복 많이 받으세요!`, plaza ? '🎉 분수 위로 불꽃놀이가 시작됐어요' : '🎉 광장 분수 위에서 불꽃놀이가 한창이에요', 7000); sfx('fanfare'); } }
    const level = fireworkLevel(t);
    if (level !== this.nyLevel) { if (level === 0.5 && this.nyLevel === 0 && !plaza && !quiet) this.toast('🎉 광장 분수 위에서 불꽃놀이가 시작됐어요! (1분 동안)'); this.nyLevel = level; }
    const sky = this.skyLevel(t);
    if (sky <= 0 || !plaza) return;
    // 터지는 소리: 방금 터진 한 발마다 작게 (분수에서 멀수록 더 작게)
    if (this.nyBoom > t + 1000) this.nyBoom = 0;
    for (const b of fireworkBursts(t, sky)) {
      const pop = b.at + FW_RISE_MS;
      if (pop <= this.nyBoom || pop > t) continue;
      this.nyBoom = pop;
      const s = this.fireworkSpot(), far = Math.hypot(this.me.x - s.x, this.me.y - s.y);
      sfx('firework', { vol: Math.max(0.2, 1 - far / 30) * 0.7, k: b.hue });
      break;
    }
  }
  private bgTimer = 0;
  // 단추를 누를 때 딸깍 (소리 단추 자신은 켜짐 알림음이 난다)
  private onUiClick = (e: MouseEvent): void => { const b = (e.target as HTMLElement | null)?.closest?.('button'); if (b && !b.hasAttribute('data-quiet')) sfx('ui', { vol: 0.6 }); };
  // ---- 클럽 (2026-11-18, 사용자 제안): 춤추는 펫(선글라스), 색 조명, 이모트 1~9 가 전부 춤 ----
  private clubPets: import('./render').PetView[] = CLUB_DANCERS.map((p, i) => ({ id: PET_IDS[i % PET_IDS.length], x: p.x, y: p.y, moving: false, moveT: 0, hopAt: -1e9, dir: 0, scale: 1.3 }));
  private clubView(): { x: number; y: number; w: number; h: number; bpm: number; dancers: import('./render').PetView[] } | null {
    return this.mapId === CLUB_MAP_ID ? { ...CLUB_FLOOR, bpm: CLUB_BPM, dancers: this.clubPets } : null;
  }
  // 클럽에서 이모트 1~9 를 쓰면 CLUB_DANCE_MS 동안 그 번호의 춤을 춘다 (그 밖의 맵에서는 0 = 평소 이모트)
  private danceOf(emoteId: number, poseAt: number, now: number, hold: boolean): number {
    return this.mapId === CLUB_MAP_ID && emoteId >= 1 && emoteId <= 9 && (hold || now - poseAt < CLUB_DANCE_MS) ? emoteId : 0;
  }
  // ---- 앉기 (2026-11-18, 사용자 요청): 벤치·의자·소파를 보고 F. 보이는 모습만 그 가구 위로 옮긴다: 실제 자리는 그대로라 밀치기·끌기는 평소처럼 통하고, 움직이거나 돌아서면 일어난다 ----
  // ---- 이펙트 미리보기 (2026-11-19, 건의 반영): 사기 전에 내 캐릭터에 잠깐 입혀 본다. 이 화면에만 그린다 (서버로 가는 것은 없어 남에게는 안 보인다) ----
  private fxTry: { id: string; until: number } | null = null;
  previewFx(id: string): void {
    this.fxTry = { id, until: performance.now() + FX_PREVIEW_MS };
    this.note(`✨ ${itemById(id)?.name ?? '이펙트'} 미리보기: ${FX_PREVIEW_MS / 1000}초 동안 걸어 보세요 (내 화면에만 보여요)`);
  }
  private myFx(now: number): string | null {
    const t = this.fxTry;
    if (t && now < t.until) return t.id;
    if (t) { this.fxTry = null; this.note('✨ 미리보기가 끝났어요.'); }
    return this.profile.eq?.fx || null;
  }
  // 앉으면 그 가구 칸으로 실제로 옮겨 간다 (2026-11-19 수정, 사용자 제보). 전에는 모습만 가구 위로 옮기고 자리는 가구 앞에 그대로 둬서,
  // 앉은 사람이 서 있던 칸을 남들이 지나갈 수 없었다. sitAt: 내가 앉은 가구 칸, sitFrom: 앉기 전에 서 있던 칸 (일어날 때 먼저 그리로 돌아간다)
  private sitAt: { x: number; y: number } | null = null;
  private sitFrom: { x: number; y: number } | null = null;
  private isSeat(x: number, y: number): boolean { return isSeatAt(this.map, x, y); }
  // 앉은 자리를 떠났거나(걸어 나감·밀려남·걸음 거부) 그 가구가 없어졌으면 앉은 상태를 푼다
  private checkSeat(): void { const s = this.sitAt; if (s && (this.me.x !== s.x || this.me.y !== s.y || !this.isSeat(s.x, s.y))) this.standUp(); }
  // 앉은 사람이 보는 쪽 = 그 가구가 보는 쪽 (집 안에서 돌려 놓은 의자·소파·벤치. 그 밖에는 앞)
  private seatFace(s: { x: number; y: number }): Dir { return (this.map.dirs?.[s.y * this.map.w + s.x] ?? 0) as Dir; }
  sitting(): boolean { return !!this.sitAt; }
  // (x, y)에서 dir 쪽 옆 칸이 앉을 수 있는 가구면 그 칸
  private seatOf(x: number, y: number, dir: number): { x: number; y: number } | null {
    const [dx, dy] = dirVec(dir as Dir), sx = x + dx, sy = y + dy;
    return this.isSeat(sx, sy) ? { x: sx, y: sy } : null;
  }
  private seatAhead(): { x: number; y: number } | null {
    const me = this.me;
    if (me.moving || me.locked || me.roomId || this.switching || this.sitAt) return null;
    const s = this.seatOf(me.x, me.y, me.dir);
    if (!s || this.occupied(s.x, s.y)) return null; // 누가 이미 앉아 있는 자리는 비켜 준다
    // 옛 화면(v39 이하)으로 앉은 사람: 가구 앞에 서서 표시만 켜 둔다
    for (const rp of this.players.values()) if (rp.st.si && this.onMyMap(rp.st) && !this.isSeat(rp.toX, rp.toY)) { const o = this.seatOf(rp.toX, rp.toY, rp.st.d ?? 0); if (o && o.x === s.x && o.y === s.y) return null; }
    return s;
  }
  private sit(): void {
    const s = this.seatAhead();
    if (!s) return;
    this.seatBy(s.x, s.y, undefined, SIT_STEP_MS);
    sfx('door', { vol: 0.5 });
  }
  // 밀치기·끌기로 앉힐 수 있는 자리인가 (2026-12-22, v104, 저장소 주인 요청: 의자에 붙어 선 사람을 밀거나 당겨서 앉힌다): 빈 벤치·의자·소파.
  // 카지노 방 안의 의자는 뺀다 (밀려서는 방에 들어가지 않는다: canStep 과 같다)
  canSeat(x: number, y: number): boolean {
    const me = this.me;
    return !me.locked && !me.roomId && !this.switching && this.isSeat(x, y) && !this.occupied(x, y) && !this.campfire.burningAt(x, y) && !roomAt(this.map, x, y);
  }
  // 의자 (x, y) 로 옮겨 앉는다. pushedDir: 밀리거나 끌려서 앉는 것이면 그 방향 (F 로 앉으면 undefined)
  seatBy(x: number, y: number, pushedDir: Dir | undefined, dur: number): void {
    const me = this.me, s = { x, y }, was = this.sitAt, face = me.dir;
    this.fishing.cancel(); this.mine.cancel();
    this.sitAt = s; this.sitFrom = { x: me.x, y: me.y };
    me.dir = this.seatFace(s); // 가구가 보는 쪽을 본다 (걸음에 실려 간다)
    // 가구 칸은 걸어서는 못 들어가는 칸이라 canStep 을 거치지 않고 바로 옮긴다. 누가 먼저 앉았으면 걸음이 거부돼 제자리로 돌아온다 (의자에서 의자로 밀리던 중이었으면 앉아 있던 그대로)
    this.startStep(x, y, pushedDir, { dur, onDone: (ok) => {
      if (this.sitAt !== s) return;
      if (ok) { this.net.setSit(true); void this.net.savePos(); return; } // 앉은 자리는 바로 저장한다 (걸을 때의 저장은 15초에 한 번이라, 앉자마자 새로고침하면 의자 앞에서 시작했다)
      me.dir = face; this.net.setDir(face);
      if (was) { this.sitAt = was; this.sitFrom = null; } else this.standUp();
    } });
  }
  // 앉은 상태를 푼다 (자리는 건드리지 않는다: 이미 자리를 떠났거나 가구가 없어진 뒤에 부른다)
  private standUp(): void { if (!this.sitAt) return; this.sitAt = null; this.sitFrom = null; this.net.setSit(false); }

  // ---------- 경마공원 쇼 (derbyshow.ts 는 순수 계산, 여기는 묶기·자막·소리·카메라만) ----------
  private derbySnaps = new Map<number, DerbyFieldSnapshot>(); // n → 라운드 출전표 (코어·티켓 판이 채운다. 목 데이터는 dev 미리보기 전용)
  private derbyCaptionShown = '';
  private derbyPrevMs = 0;
  private derbyHoofAt = 0;
  private derbyFresh = true; // 공원에 들어온 첫 프레임: 지나간 단계 자막·소리를 반복하지 않는다
  // 차후 클라이언트 로직이 DB 출전표·res 를 여기서 넘긴다 (라운드 범위 스냅샷. result null = 아직 결과 없음)
  setDerbySnapshot(snap: DerbyFieldSnapshot): void {
    this.derbySnaps.set(snap.n, snap);
    for (const k of [...this.derbySnaps.keys()]) if (k < snap.n - 1) this.derbySnaps.delete(k);
  }
  private derbyInput(): DerbyShowInput | null {
    return this.mapId === RACE_PARK_MAP_ID ? this.derbyShowInput() : null;
  }
  // 지금 경주의 쇼 입력 (공원 맵 쇼와 분점 미니 중계가 같이 쓴다)
  private derbyShowInput(): DerbyShowInput | null {
    const nowMs = serverNow();
    const n = Math.floor(nowMs / DERBY_CYCLE_MS);
    const snap = this.derbySnaps.get(n);
    if (!snap) return null; // 목 데이터를 실전에 띄우지 않는다 (dev 미리보기만 목 출전표)
    return snapshotInput(snap, nowMs - n * DERBY_CYCLE_MS);
  }
  private derbyView(): DerbyFrame | null {
    const input = this.derbyInput();
    return input ? derbyFrame(input) : null;
  }
  // 관람석에 앉아 있으면 경주 40초 동안 선두 무리를 따라간다 (끝나면 평소 카메라로)
  private derbyCamera(): { x: number; y: number } | null {
    if (this.mapId !== RACE_PARK_MAP_ID || !this.sitAt) return null;
    const s = this.sitAt;
    if (s.x < RACE_STANDS.x || s.x >= RACE_STANDS.x + RACE_STANDS.w || s.y < RACE_STANDS.y || s.y >= RACE_STANDS.y + RACE_STANDS.h) return null;
    const view = this.derbyView();
    if (!view || view.phase !== 'race') return null;
    return derbyFocusAt(view);
  }
  // 마권 판(derbyview.ts)은 공원(창구 옆 판)과 광장 경마분점(카지노 방에 앉아 보는 판)에 묶여 있다: 그곳에 있는 동안 처음 필요할 때 만들고,
  // 맵을 옮기거나 방을 나가거나 종료하면 판·구독을 거둔다.
  // 운영 시간은 config/raceHours, 한도는 config/raceMax/{park|branch} 를 그곳에 있는 동안만 구독하고(첫 값이 오기 전·읽기 실패 때는 로그인 때 읽은 config 값), 운영 시간 값이 없으면 휴장이다
  private derby: DerbyView | null = null;
  private derbyWhere: DerbyWhere | null = null;
  private raceHoursLive: RaceHours | null | undefined = undefined;
  private raceHoursUnsub: (() => void) | null = null;
  private raceCapLive: { v: unknown } | null = null; // config/raceMax/{where} 구독 값 (null = 아직 안 읽음 → 로그인 때 읽은 config 값). 한도 검사는 derbyRaceCap 이 한다
  private raceCapUnsub: (() => void) | null = null;
  private derbyCtl(where: DerbyWhere = 'park'): DerbyView {
    if (this.derby && this.derbyWhere === where) return this.derby;
    this.derbyLeave();
    const now = () => serverNow();
    const hours = () => (this.raceHoursLive !== undefined ? this.raceHoursLive : raceHoursOf(this.config));
    const env = () => ({ holidays: HOLIDAYS, breaks: BREAKS, hoursBlock: this.isAdmin ? this.config.hoursBlock === true : this.hoursBlock });
    const cap = () => derbyRaceCap(this.raceCapLive ? this.raceCapLive.v : (this.config as unknown as { raceMax?: Partial<Record<DerbyWhere, unknown>> }).raceMax?.[where], where);
    const d = new DerbyView({
      where, now, hours, env,
      ...(where === 'branch' ? { showInput: () => this.derbyShowInput(), leaveBranch: () => this.leaveCasino() } : {}),
      balance: () => this.wallet.balance,
      raceCap: cap,
      hasField: (n) => this.derbySnaps.has(n),
      setField: (s) => this.setDerbySnapshot(s),
      toast: (m, e) => this.toast(m, e),
    });
    this.raceHoursUnsub = onValue(ref(db, 'config/raceHours'), (s) => { this.raceHoursLive = normalizeRaceHours(s.val()); d.changed(); }, () => {});
    this.raceCapUnsub = onValue(ref(db, `config/raceMax/${where}`), (s) => { this.raceCapLive = { v: s.val() }; d.changed(); }, () => {});
    // 발매 연결: 지금 경주의 결과 칸만 구독하고, 구매·결과 청하기·환급 청하기는 지갑(buyDerby · revealDerby · settleDerby: 서버 도우미를 부른다)으로 (derbyview.ts DerbyLive 머리말)
    d.attachLive(new DerbyLive({
      where, uid: this.uid, now, hours, env, cap,
      watch: (path, cb) => onValue(ref(db, path), (s) => cb(s.val()), () => {}),
      read: async (path) => (await get(ref(db, path))).val(),
      wallet: this.wallet,
      toast: (m, e) => this.toast(m, e),
    }));
    this.derby = d; this.derbyWhere = where;
    return d;
  }
  private derbyLeave(): void {
    if (!this.derby) return;
    this.derby.dispose();
    this.derby = null; this.derbyWhere = null;
    this.raceHoursUnsub?.(); this.raceHoursUnsub = null;
    this.raceHoursLive = undefined;
    this.raceCapUnsub?.(); this.raceCapUnsub = null;
    this.raceCapLive = null;
  }
  // 판이 있을 곳: 공원 맵이면 공원, 광장 카지노 방(경마분점. 기본 맵에만 있다: primaryOnlyRoom)에 앉아 있으면 분점, 그 밖에는 없음
  private derbyPlace(): DerbyWhere | null {
    if (this.mapId === RACE_PARK_MAP_ID) return 'park';
    return this.me.roomId === 'casino' && this.mapId === MAIN_MAP_ID ? 'branch' : null;
  }
  private derbyTick(): void {
    const where = this.derbyPlace();
    if (!where) { this.derbyLeave(); return; }
    this.derbyCtl(where).sync();
  }
  // F 발매소 창구 옆 → 마권 판 (출마표·배당·다음 경주 시각·구매·내 마권. 발매 상태는 DerbyLive 가 경주표·결과표 범위·공개 칸에서 정한다)
  openDerbyTeller(): void {
    if (this.mapId !== RACE_PARK_MAP_ID) return;
    this.input.releaseAll();
    this.derbyCtl().openTeller();
  }
  // 장내 방송 자막(단계가 바뀔 때) + 소리(경계에서 한 번씩) + 경주 중 말발굽
  // 공원에 늦게 들어오면 지나간 단계 cues 를 반복하지 않는다 (같은 라운드의 진짜 전환만 낸다)
  private derbyPoll(nowMs: number): void {
    if (this.mapId !== RACE_PARK_MAP_ID) return;
    const n = Math.floor(nowMs / DERBY_CYCLE_MS);
    const ms = nowMs - n * DERBY_CYCLE_MS;
    const input = this.derbyInput();
    if (this.derbyFresh || !input) { // 첫 프레임·데이터 없음: 기준만 맞추고 조용히
      this.derbyFresh = false;
      this.derbyPrevMs = ms;
      if (input) this.derbyCaptionShown = derbyCaption(ms, input);
      return;
    }
    for (const s of derbySoundEvents(this.derbyPrevMs, ms, !!input.result)) sfx(s);
    if (derbyHoofActive(ms) && nowMs - this.derbyHoofAt >= DERBY_HOOF_INTERVAL_MS) { this.derbyHoofAt = nowMs; sfx('hoof', { vol: 0.5 }); }
    const cap = derbyCaption(ms, input);
    if (cap !== this.derbyCaptionShown) {
      this.derbyCaptionShown = cap;
      this.note(cap);
    }
    this.derbyPrevMs = ms;
  }
  // F 로 일어나기: 가구 칸에서 옆 칸으로 내려선다. 앉기 전에 서 있던 칸 → 가구가 보는 쪽 → 그 밖의 옆 칸 순서로 빈 곳을 찾는다
  private leaveSeat(): void {
    const me = this.me, s = this.sitAt;
    if (!s || me.moving || me.locked) return;
    const [fx, fy] = dirVec(this.seatFace(s));
    const around = [this.sitFrom, { x: s.x + fx, y: s.y + fy }, { x: s.x, y: s.y + 1 }, { x: s.x - 1, y: s.y }, { x: s.x + 1, y: s.y }, { x: s.x, y: s.y - 1 }];
    const t = around.find((p) => !!p && Math.abs(p.x - s.x) + Math.abs(p.y - s.y) === 1 && this.canStep(p.x, p.y));
    if (!t) { this.toast('일어설 자리가 없어요. 둘레가 막혀 있어요.', true); return; }
    me.dir = t.x < s.x ? 1 : t.x > s.x ? 2 : t.y < s.y ? 3 : 0;
    this.startStep(t.x, t.y, undefined, { dur: SIT_STEP_MS }); // 자리를 떠나면 checkSeat 이 앉은 상태를 푼다
  }
  // ---- 날씨 (2026-11-18, shared/weather.ts): 바깥 맵에만 비가 온다. 집 안과 금광은 실내. 겨울의 수상한 낚시터에서는 언제나 눈이고 비 한정 곤충은 없다 ----
  private outdoors(): boolean { return !isHomeMapId(this.mapId) && this.mapId !== GOLD_MINE_MAP_ID && this.mapId !== CLUB_MAP_ID; }
  private rainHere(): number { return this.outdoors() ? weatherLevel(serverNow()) : 0; }
  raining(): boolean { return this.map.pond !== 'winter' && this.rainHere() > 0; }
  snowing(): boolean { return this.raining() && snowSeason(serverNow()); } // 눈 오는 철의 비는 눈이다 (눈 한정 채집, 2026-11-23)
  // 눈이 오는 철(11/15~1/31)에는 어느 맵에서나 비를 눈으로 그린다 (겨울의 수상한 낚시터는 언제나 눈)
  private snowy(): boolean { return this.map.pond === 'winter' || snowSeason(serverNow()); }
  // 집의 앞마당도 바깥이라 눈·비가 온다 (2026-12-22, v104, 저장소 주인 제보). 방 안에는 안 온다: 그리는 범위(yard)를 앞마당으로 좁힌다.
  // 모습만이다: 눈·비 한정 곤충은 전처럼 앞마당에 안 나온다 (raining·snowing 은 rainHere 를 본다)
  private rainView(): { level: number; snow: boolean; yard?: { x: number; y: number; w: number; h: number } } | null {
    const top = isHomeMapId(this.mapId) ? homeYardTop(this.map) : null;
    const level = this.dayOff ? 0 : top !== null ? weatherLevel(serverNow()) : this.rainHere();
    if (level <= 0) return null;
    return { level, snow: this.snowy(), ...(top !== null ? { yard: { x: 0, y: top, w: this.map.w, h: this.map.h - top } } : {}) };
  }
  // 집에서 들리는 빗소리: 앞마당은 바깥과 같고 방 안은 절반 크기
  private homeRainSound(): number {
    const top = isHomeMapId(this.mapId) ? homeYardTop(this.map) : null;
    return top === null ? 0 : weatherLevel(serverNow()) * (this.me.y >= top ? 1 : 0.5);
  }
  private treeTint: TreeLook = null; // 지금 나무의 빛깔 (단풍·벚꽃·봄꽃. 1초에 한 번 본다)
  private xmasOn = false;            // 크리스마스 철의 바깥 맵인가 (소나무 전구와 별. 수상한 낚시터 포함. 1초에 한 번 본다)
  private snowCover = false;         // 크리스마스 이틀의 바깥 맵(집 앞마당 포함)인가: 풀밭·꽃밭을 눈밭으로 그린다 (겨울의 수상한 낚시터는 원래 눈밭이라 뺀다. 1초에 한 번 본다)
  private wasRaining: boolean | null = null;
  // 1초에 한 번: 빗소리를 맞추고, 비가 시작하고 그칠 때 한 줄 알린다 (처음 들어왔을 때는 알리지 않는다)
  private weatherTick(): void {
    const level = this.rainHere(), pond = this.map.pond, winterMap = pond === 'winter', snow = this.snowy();
    setRain(snow ? 0 : Math.max(level, this.homeRainSound())); // 눈은 소리 없이 내린다
    this.treeTint = !this.outdoors() || winterMap ? null : pond ? (pond === 'spring' ? 'bloom' : pond === 'autumn' ? 'autumn' : null) : treeLook(serverNow()); // 수상한 낚시터의 나무는 그 철의 모습 그대로
    this.xmasOn = this.outdoors() && xmasSeason(serverNow());
    this.snowCover = (this.outdoors() || isHomeMapId(this.mapId)) && !winterMap && xmasEvent(serverNow()); // 집은 앞마당의 풀밭만 눈밭이 된다 (방 바닥재에는 풀밭이 없다)
    const now = weatherLevel(serverNow()) > 0;
    if (this.wasRaining !== null && now !== this.wasRaining && this.outdoors() && !winterMap) {
      const w = snow ? '눈' : '비', more = pond ? '' : ` ${w} 오는 동안에만 낚이는 물고기가 있어요.`; // 수상한 낚시터에는 날씨 한정 물고기가 없다
      this.toast(now ? `${snow ? '❄ 눈이' : '🌧 비가'} 내리기 시작합니다.${more}` : `🌤 ${snow ? '눈이' : '비가'} 그쳤습니다.`);
    }
    this.wasRaining = now;
  }
  // ---- 배경음악이 달라지는 상황 (audio.ts) ----
  private sceneAt = 0;
  private sceneNow(): Scene {
    const room = this.me.roomId;
    if (room === 'casino') return 'race';
    if (room === 'slots') return 'slots';
    if (room === 'poker') return 'poker';
    const g = this.mafia.game;
    if (g && g.st !== 'lobby' && g.players?.[this.uid]) return 'mafia';
    if (isHomeMapId(this.mapId)) return 'home';
    if (this.mapId === GOLD_MINE_MAP_ID) return 'mine';
    if (this.map.pond === 'winter') return 'winter'; // 다른 철의 수상한 낚시터는 광장과 같은 곡
    if (this.mapId === CLUB_MAP_ID) return 'club';
    if (this.mapId === RACE_PARK_MAP_ID) return 'race'; // 경마공원: 공원 곡 + 경마장 곡
    return 'main';
  }
  // 화면 위 소리 버튼: 켜기·끄기 (누른 그 순간에 불러야 브라우저가 소리를 허락한다)
  toggleSound(): boolean {
    const on = !soundOn();
    setSoundOn(on);
    if (on) { this.sceneAt = 0; this.toast('🔊 소리를 켰습니다. 음량은 내 메뉴 → 설정에서 조절해요.'); } else this.toast('🔇 소리를 껐습니다.');
    return on;
  }
  // 설정 창 (2026-12-21, settingsui.ts): 내 메뉴에 흩어져 있던 설정을 한곳에. 소리 설정 창(2026-11-18)도 여기로 옮겼다
  private openSettingsWin(): void {
    openSettings({
      mobile: this.hud.mobile,
      dayOff: () => this.dayOff,
      setDayOff: (off) => {
        this.dayOff = off;
        try { localStorage.setItem('mv-daylight-off', off ? '1' : '0'); } catch { /* ignore */ }
        this.toast(off ? '🌙 낮밤 효과를 껐습니다. 언제나 낮처럼 보여요.' : '🌙 낮밤 효과를 켰습니다. 실제 시각에 따라 하늘빛이 바뀌어요.');
      },
      toggleSound: () => { const on = this.toggleSound(); this.hud.setSound(on); return on; },
      duelOff: () => this.duel.optedOut(),
      setDuelOff: (off) => { this.duel.setOptOut(off); this.toast(off ? '🚫 내기 신청을 받지 않습니다.' : '🎲 내기 신청을 다시 받습니다.'); },
      logout: () => { void this.logoutFlow(); },
      changePassword: () => { void this.changePasswordFlow(); },
      withdraw: () => { void this.withdrawFlow(); },
      ...(this.hud.mobile ? {} : { setStealth: (on: boolean) => this.setStealth(on) }),
      toast: (m, e) => this.toast(m, e),
    });
  }
  // 몰컴 모드 (2026-12-21, stealth.ts. PC 만): 채팅창과 작은 판만 남기고 화면을 가린다. 켠 것은 이 브라우저에 기억한다
  private stealthPanel: StealthPanel | null = null;
  setStealth(on: boolean): void { setPrefs({ stealth: on }); this.syncStealth(); }
  private syncStealth(): void {
    const on = !this.stopped && stealthOn();
    if (on && !this.stealthPanel) this.stealthPanel = new StealthPanel(this, this.hud.chatBox, () => this.setStealth(false), () => !!this.stockMini?.usable);
    else if (!on && this.stealthPanel) { this.stealthPanel.dispose(); this.stealthPanel = null; }
    this.syncTv(); // 가려진 채로 영상을 틀지 않는다 (유튜브 약관: 보이지 않는 플레이어로 재생하지 않는다)
  }
  private async loadMap(id: string): Promise<MapData> {
    const src = mapSource(id);
    if (src === 'active') return this.mainMap;
    if (id === WINTER_MAP_ID) return buildPondMap(pondThemeAt(serverNow())); // 수상한 낚시터: 지금 철의 모습 (철이 바뀌므로 만들어 두지 않는다)
    if (src === 'builtin') {
      let m = this.builtinMaps.get(id);
      if (!m) { m = id === GOLD_MINE_MAP_ID ? buildGoldMine() : id === CLUB_MAP_ID ? buildClubMap() : id === RACE_PARK_MAP_ID ? buildRaceParkMap() : buildPortalGarden(); this.builtinMaps.set(id, m); }
      return m;
    }
    if (src === 'home') {
      // 누군가의 집 안: 그 집의 단계로 방을 만든다. 단계가 바뀔 수 있어 만들어 두지 않는다
      const owner = homeOwnerOf(id), mine = owner === this.uid;
      const h = mine && this.home.data ? this.home.data : ((await get(ref(db, `homes/${owner}`))).val() as HomeData | null);
      const t = homeTier(h?.t);
      if (!t) throw new Error('no home');
      return buildHomeMap(id, t.tier, `${mine ? this.profile.nick : this.nickOf(owner)}의 ${t.name}`, h);
    }
    if (src === 'saved') return loadSavedMap(id);
    throw new Error(`invalid map id ${String(id)}`);
  }
  // 지금 포탈을 못 타는 이유 (탈 수 있으면 null)
  private portalWhy(target: unknown): string | null {
    const me = this.me;
    return portalBlock({ from: this.mapId, target, switching: this.switching, entering: this.entering, locked: me.locked || this.kicking, moving: me.moving || this.net.stepping, mafia: !!this.mafia.game && this.mafia.isParticipant(this.uid) });
  }
  // F 로 포탈: 행선지가 하나면 바로 이동, 둘 이상이면 고르는 창. 못 타는 상태면 창을 열지 않고 안내만
  private portalPick: { close: () => void; x: number; y: number } | null = null;
  private openPortal(z: Zone): void {
    if (z.id === HOME_EXIT_ZONE && this.home.inHome()) { void this.leaveHome(); return; } // 집 문: 들어오기 전에 있던 자리로
    const dests = portalDests(z);
    if (dests.length <= 1) { void this.usePortal(dests[0] ?? { map: '' }); return; }
    if (this.portalPick) return;
    const me = this.me;
    const why = this.portalWhy(dests.find((d) => mapSource(d.map) && d.map !== this.mapId)?.map);
    if (why) { this.toast(why, true); return; }
    const count = (id: string) => { let n = 0; for (const rp of this.players.values()) if (playerMapId(rp.st) === id) n++; return n; };
    this.input.releaseAll(); this.input.enabled = false; // 창이 떠 있는 동안 방향키는 고르는 데 쓴다
    const pick = openPortalPicker(dests.map((d) => destView(d, this.mapId, count(d.map))), (i) => {
      // 고른 뒤에 한 번 더: 아직 그 포탈 옆에 서 있어야 한다 (이동 가능 여부는 usePortal 이 다시 본다)
      if (portalNear(this.map, me.x, me.y) !== z) { this.toast('포탈에서 멀어져 이동하지 않았습니다.', true); return; }
      void this.usePortal(dests[i]);
    }, () => { this.portalPick = null; this.input.enabled = true; });
    this.portalPick = { close: pick.close, x: me.x, y: me.y };
  }
  // 목적지 맵을 읽고, 빈 땅을 골라 자리·맵·위치를 쓰기 한 번에 옮긴다. 어느 단계든 실패하면 원래 맵·자리 그대로
  private async usePortal(dest: PortalDest): Promise<void> {
    const me = this.me;
    const why = this.portalWhy(dest.map);
    if (why) { this.toast(why, true); return; }
    const target = dest.map;
    this.switching = true;
    try {
      this.leaveForTeleport(); // 낚시는 active 와 상관없이 거두고(띄워 둔 자동 찌), 방·카지노는 나간다
      this.dig.cancel(); this.mafia.cancelTask();
      let map: MapData;
      try { map = await this.loadMap(target); } catch (e) { console.warn('portal map load failed', e); this.toast('갈 곳을 불러오지 못했습니다. 잠시 후 다시 시도하세요.', true); return; }
      const tried = new Set<string>();
      const tree = treeTaken(map, target, serverNow());
      const taken = (x: number, y: number) => tried.has(`${x},${y}`) || tree(x, y) || inBell(map, target, x, y) || [...this.players.values()].some((rp) => playerMapId(rp.st) === target && rp.toX === x && rp.toY === y);
      const want = dest.spawn ?? map.spawn;
      for (let i = 0; i < 4; i++) {
        if (this.stopped) return;
        const t = arrivalTile(map, want, taken);
        if (!t) { this.toast('도착할 빈 자리가 없습니다.', true); return; }
        tried.add(`${t.x},${t.y}`);
        if (me.moving || me.locked) { this.toast('멈춘 뒤에 다시 시도하세요.', true); return; }
        if (await this.net.changeMap(target, t.x, t.y, me.dir)) {
          if (this.stopped) return;
          if (!isHomeMapId(target) && !isHomeMapId(this.mapId)) this.events.emit('did', 'travel', 1); // 미션 · 첫걸음 (2026-12-30): 포탈만. 집에 드나드는 것은 세지 않는다
          this.enterMap(target, map, t.x, t.y);
          this.toast(`🌀 ${dest.label || MAP_INFO[target]?.name || map.name || '다른 곳'}(으)로 이동했습니다.`);
          return;
        }
      }
      this.toast('포탈로 이동하지 못했습니다. 잠시 후 다시 시도하세요.', true);
    } finally { this.switching = false; }
  }
  // ---------- 내 집 (2026-11-17) ----------
  // 집에 들어간다: 내 집이면 언제나, 남의 집은 초가집이거나 잠겨 있지 않을 때 (규칙도 같은 조건). 포탈과 같은 길로 옮긴다
  async goHome(owner: string): Promise<void> {
    const mine = owner === this.uid, nick = this.nickOf(owner);
    if (this.mapId === homeMapId(owner)) { this.toast('이미 그 집 안에 있어요.'); return; }
    let h: HomeData | null = null;
    if (mine) h = this.home.data; else { try { h = (await get(ref(db, `homes/${owner}`))).val() as HomeData | null; } catch { h = null; } }
    const open = homeOpen(h);
    if (open === 'none') { this.toast(mine ? '아직 집이 없어요. 내 메뉴의 🏠 내 집에서 지을 수 있어요.' : `${nick} 님은 아직 집이 없어요.`, true); return; }
    if (!mine && open === 'locked') { this.toast(`🔒 ${nick} 님의 집은 문이 잠겨 있어요.`, true); return; }
    const back = isHomeMapId(this.mapId) ? this.home.returnTo : { map: this.mapId, x: this.me.x, y: this.me.y };
    await this.usePortal({ map: homeMapId(owner), label: mine ? '내 집' : `${nick}의 ${homeTier(h?.t)?.name ?? '집'}` });
    if (this.mapId === homeMapId(owner)) this.home.returnTo = back; // enterMap 이 비운 뒤에 다시 적는다
    if (!mine && this.mapId === homeMapId(owner)) window.setTimeout(() => { if (!this.stopped && this.mapId === homeMapId(owner)) this.note('📖 방명록을 남길 수 있어요: 내 메뉴 → 이 집 방명록 쓰기'); }, 2500);
  }
  // 집에서 나간다: 들어오기 전에 있던 자리로, 모르면 광장으로
  async leaveHome(why?: string): Promise<void> {
    if (!isHomeMapId(this.mapId)) return;
    if (why) this.toast(why);
    const r = this.home.returnTo;
    await this.usePortal(r && !isHomeMapId(r.map) && mapSource(r.map) ? { map: r.map, spawn: { x: r.x, y: r.y }, label: '밖' } : { map: MAIN_MAP_ID });
  }
  // 집 안에 있는 동안 그 집의 가구·바닥·박제가 바뀌었다: 같은 크기의 방을 다시 만들어 바꿔 끼운다 (서 있는 자리는 그대로)
  private refreshHome(): void {
    if (!isHomeMapId(this.mapId) || this.switching) return;
    const h = this.home.here(), t = homeTier(h?.t);
    if (!t) return;
    const m = buildHomeMap(this.mapId, t.tier, this.map.name, h);
    if (m.w !== this.map.w || m.h !== this.map.h) return; // 단계가 바뀐 것은 밖으로 나가는 쪽이 처리한다
    this.setMap(m);
  }
  // 박제의 이름·크기는 그 액자를 눌렀을 때만 PLAQUE_SHOW_MS 동안 보인다 (2026-11-20 사용자 요청. 늘 떠 있으면 벽 바로 아래에 선 캐릭터를 가린다). 이 화면에만 있는 상태다
  private plaqueShown: { map: string; slot: number; until: number } | null = null;
  // 집 벽에 건 박제(물고기·곤충)와 사진 (그리기용)
  private homePlaques(): import('./render').RenderState['plaques'] {
    if (!isHomeMapId(this.mapId)) return undefined;
    const h = this.home.here(), t = homeTier(h?.t);
    if (!t || (!h?.tr && !h?.ph)) return undefined;
    const out: NonNullable<import('./render').RenderState['plaques']> = [];
    const owner = homeOwnerOf(this.mapId);
    t.trophyX.forEach((x, i) => {
      const ph = h.ph?.[String(i)];
      if (ph) { out.push({ x, y: 0, icon: '🖼', text: '', img: this.home.photo(owner, i, ph.at), frame: ph.k }); return; } // 사진 액자 (2026-11-20)
      const tv = trophyView(h.tr?.[String(i)]), ps = this.plaqueShown;
      if (tv) out.push({ x, y: 0, icon: tv.icon, text: tv.name, sub: tv.size || undefined, show: !!ps && ps.map === this.mapId && ps.slot === i && performance.now() < ps.until }); // 이름과 크기는 두 줄로 (2026-11-20)
    });
    return out;
  }
  // 바로 앞 벽의 사진 액자 (위쪽 벽 바로 아래 칸에서 벽을 보고 섰을 때)
  private photoAhead(): { x: number; slot: number } | null {
    if (!isHomeMapId(this.mapId)) return null;
    const h = this.home.here(), t = homeTier(h?.t), me = this.me;
    if (!t || !h?.ph || me.moving || me.dir !== 3 || me.y !== 1) return null;
    const i = t.trophyX.indexOf(me.x);
    return i >= 0 && h.ph[String(i)] ? { x: me.x, slot: i } : null;
  }
  // 화면의 그 자리에 사진 액자가 있으면 크게 보고, 박제면 이름·크기를 잠깐 띄운다 (서 있는 자리와 무관)
  private photoClick(cx: number, cy: number): void {
    if (!isHomeMapId(this.mapId)) return;
    const rect = this.engine.canvas.getBoundingClientRect();
    const [tx, ty] = this.engine.screenToTile(cx - rect.left, cy - rect.top);
    const h = this.home.here(), t = homeTier(h?.t);
    if (!t || ty !== 0) return;
    const i = t.trophyX.indexOf(tx);
    if (i < 0) return;
    if (h?.ph?.[String(i)]) this.openPhotoSlot(i);
    else if (h?.tr?.[String(i)]) this.plaqueShown = { map: this.mapId, slot: i, until: performance.now() + PLAQUE_SHOW_MS };
  }
  private openPhoto(): void { const pa = this.photoAhead(); if (pa) this.openPhotoSlot(pa.slot); }
  private openPhotoSlot(slot: number): void {
    const pa = { slot };
    const owner = homeOwnerOf(this.mapId), ph = this.home.here()?.ph?.[String(pa.slot)]; if (!ph) return;
    const img = this.home.photo(owner, pa.slot, ph.at);
    if (!img) { this.toast('사진을 불러오는 중이에요. 잠시 뒤에 다시 눌러 주세요.'); return; }
    this.input.releaseAll();
    const body = el('div', { style: 'text-align:center' }, [el('img', { src: img.src, alt: '벽에 건 사진', style: 'max-width:100%;max-height:76vh;border-radius:8px' })]);
    const acts: import('./ui').ModalAction[] = [{ label: '닫기', onClick: () => {} }];
    if (owner === this.uid || this.isAdmin) acts.unshift({ label: '사진 내리기', danger: true, onClick: async () => { this.toast((await this.home.removePhoto(owner, pa.slot)) ? '사진을 내렸어요.' : '내리지 못했습니다.'); } });
    modal('🖼 사진', body, acts, true);
  }
  // 낚시 내기 중 (수락 뒤 5분. 2026-12-07 저장소 주인 결정): 나는 밀치기·끌기·말랑이·빠따·날라차기·눈덩이를 맞지도 쓰지도 않는다. 받는 쪽(net.ts · toss.ts)이 이것으로 무시한다
  duelSafe(): boolean { return this.duel.fishing(); }
  // 그 사람은 건드릴 수 없다: 카지노 안에 있거나(st.r) 낚시 내기 중이다(st.fd). 보내는 쪽이 미리 건너뛴다 (빠따·쿨타임을 헛쓰지 않게)
  untouchable(st: PlayerState): boolean { return !!st.r || fishDuelMarked(st.fd, serverNow()); }
  // 벽돌집 안: 밀치기·끌기·말랑이가 안 통한다
  homeSafe(): boolean { return this.home.safeHere(); }
  homeMarks(): { sd?: number; hz?: boolean } { return this.home.marksNow(); }

  // 맵 이동이 서버에 반영됐다: 옛 맵에 묶인 화면 상태(벌레·말랑이·펫 자리·말풍선·장풍 예약)를 비우고 새 맵으로
  private enterMap(id: string, map: MapData, x: number, y: number): void {
    const me = this.me;
    sfx(isHomeMapId(id) || isHomeMapId(this.mapId) ? 'door' : 'portal');
    this.mapGen++;
    this.mapId = id;
    this.setMap(map);
    this.loadGuestPets();
    this.sitAt = null;
    this.derbyLeave(); // 마권 판은 공원에 묶여 있다: 맵을 옮기면 거두고, 공원으로 들어오면 다음 프레임에 새로 만든다
    this.derbyCaptionShown = ''; this.derbyPrevMs = 0; this.derbyFresh = true; // 경마 쇼 자막·소리 기준 초기화 (맵을 옮기면 처음부터. 지나간 단계는 반복하지 않는다)
    if (id === CLUB_MAP_ID) window.setTimeout(() => { if (!this.stopped && this.mapId === CLUB_MAP_ID) this.note('💃 클럽에서는 이모트(1~9)가 전부 춤이 돼요!'); }, 1500);
    Object.assign(me, { x, y, fromX: x, fromY: y, dispX: x, dispY: y, moving: false, pushMore: null, bubble: null, pose: 'none', emoteId: 0 });
    clearTimeout(this.holdTimer); this.keyEmote = 0; this.markHeld(false); // 고정해 둔 이모트: 서버의 이모트 칸은 맵을 옮기는 쓰기가 비웠다
    this.waterHoldUntil = 0;
    this.resetWinter(); // 눈덩이는 맵을 나가면 사라지고 들어올 때 새로 놓인다
    this.fishing.cancel(); // 맵을 읽는 사이 자동 낚시가 옛 맵 물에 다시 던졌을 수 있다
    this.bugs.clear(); this.toss.clear(); this.pets.forget(this.uid); this.petCrumbs.clear(); this.petSnow.clear(); this.petIdle.delete(this.uid); this.mine.left(); this.home.entered(id); this.farm.entered(id); this.christmas.enterMap(id, map); this.trees.watch(id); this.campfire.watch(id); this.snowmen.watch(id);
    for (const rp of this.players.values()) rp.bubble = null;
    // lastHint 는 그대로 둔다: 여기서 비우면 화면의 '이동 중…' 안내와 어긋나, 도착한 칸에 안내가 없을 때 그 문구가 지워지지 않는다. 다음 프레임의 updateHint 가 새 맵 기준으로 맞춘다
    this.events.emit('players');
  }

  isTileVisible(x: number, y: number): boolean { return this.engine.isTileVisible(x, y, 0); }
  nickOf(uid: string): string {
    if (uid === this.uid) return this.profile.nick;
    return this.players.get(uid)?.st.n || '(오프라인)';
  }
  // 접속자 목록에 보이는 그 사람의 위치 (맵 이름. 2026-11-20 건의). 모든 맵의 접속 표시를 이미 받고 있어 서버에 따로 묻지 않는다
  private whereOf(uid: string, mapId: string): string {
    return whereLabel(mapId, uid, (owner) => (owner === this.uid ? this.profile.nick : this.players.get(owner)?.st.n || ''), mapId === this.mapId ? this.map.name : '');
  }
  // 채팅 글이 지워졌다 (shared/erase.ts): 채팅창의 줄, 떠 있던 말풍선, 마피아 회의 판의 말풍선
  private onErased(e: { id: string; uid: string; admin: boolean }): void {
    this.hud.eraseLog(e.id, e.uid, e.admin);
    const who = e.uid === this.uid ? this.me : this.players.get(e.uid);
    if (who?.bubble?.id === e.id) who.bubble = null;
    this.mafiaHud.erase(e.uid, e.id);
  }
  setBubble(uid: string, bubble: Bubble): void {
    if (uid === this.uid) this.me.bubble = bubble;
    else { const rp = this.players.get(uid); if (rp) rp.bubble = bubble; }
  }
  // 채팅 목소리 (2026-12-23. shared/voice.ts): 말풍선과 함께 소리가 난다. 남의 것은 말풍선이 보일 때만 부르고(chat.ts), 멀수록 작다. 몰컴 모드에서는 말풍선이 없으니 소리도 없다
  speak(uid: string, text: string): void {
    if (!prefs().voice || stealthOn()) return;
    const self = uid === this.uid, rp = self ? undefined : this.players.get(uid), v = self ? this.myVoice() : voiceOf(rp?.st);
    if (!v) return;
    const far = rp ? Math.hypot(rp.toX - this.me.x, rp.toY - this.me.y) : 0, fog = this.fogView();
    if (fog && far > fog.r) return; // 마피아의 안개: 안 보이는 사람이 가까이 있다는 것이 소리로 새지 않게
    void sayChat(uid, v, text, 0.6 * Math.max(0.25, 1 - far / 16));
  }
  private myVoice(): Voice | null { const id = this.wallet.equipped('voice'); return id && this.wallet.owns(id) ? voiceOf({ vo: id, vt: this.wallet.voiceTone(id) }) : null; }

  // ---------- 상호작용 ----------
  // F 로 할 수 있는 것과 그 안내 위치. 우선순위: 게시판 → 낚시 중 → 물가(낚시 시작) → 낚시 표지판
  private canvasHint(): { x: number; y: number; text: string; kind: 'board' | 'fishing' | 'cast' | 'sign' | 'bug' | 'arcade' | 'dig' | 'digging' | 'mafia' | 'portal' | 'mine' | 'mining' | 'prank' | 'snowfight' | 'chop' | 'chopping' | 'bed' | 'sleeping' | 'chest' | 'decoPlace' | 'decoRemove' | 'sit' | 'sitting' | 'dj' | 'link' | 'photo' | 'fire' | 'teller' | 'farm' | 'cake' | 'xmastree' | 'bell' } | null {
    const me = this.me;
    if (me.roomId) return null;
    if (this.switching) return { x: me.x, y: me.y - 1, text: '🌀 이동 중…', kind: 'portal' };
    if (this.sitAt) {
      // 물가 벤치에 앉아 있으면 앉은 채로 낚시한다 (2026-11-20 사용자 요청). 낚는 중이면 그 안내, 물을 보고 있으면 던지기. 이때 일어나려면 움직이면 된다 (걸어 나가면 풀린다)
      const sv = this.fishing.view();
      if (sv) return sv.auto ? null : { x: sv.x, y: sv.y, text: sv.bite ? 'F 당겨!' : '찌를 기다리는 중… (이동하면 취소)', kind: 'fishing' };
      const st = this.fishing.targetTile();
      if (st) return { x: st.x, y: st.y, text: 'F 낚시 (일어나려면 이동)', kind: 'cast' };
      return { x: this.sitAt.x, y: this.sitAt.y - 1, text: 'F 일어나기', kind: 'sitting' };
    }
    if (this.mapId === CLUB_MAP_ID && this.dj.atBooth()) { const d = djDeckFor(me.x, me.y) || { x: me.x, y: me.y + 1 }; return { x: d.x, y: d.y, text: 'F 노래 예약', kind: 'dj' }; } // DJ 기계의 사방에서 (2026-11-20 밤)
    // 마피아 게임 중 참가자: 미션·신고·소집이 F 를 우선 차지한다 (처치는 E 키다: 그 안내는 shownHint 가 따로 얹는다)
    const ma = this.mafia.action();
    if (ma) {
      if (ma.kind === 'report') return { x: me.x, y: me.y - 1, text: `F 시체 신고 (${ma.nick})`, kind: 'mafia' };
      if (ma.kind === 'button') return { x: me.x, y: me.y - 1, text: 'F 긴급 소집 (1회)', kind: 'mafia' };
      if (ma.kind === 'fire') return { x: ma.spot.x, y: ma.spot.y - 1, text: this.mafia.holdingFire() ? '불 끄는 중… 움직이지 마세요' : 'F 불 끄기 (3초 버티기)', kind: 'mafia' };
      return { x: ma.spot.x, y: ma.spot.y - 1, text: this.mafia.holding() ? `${ma.spot.def.verb} 중… 움직이지 마세요` : `F ${ma.spot.def.verb} (5초 버티기)`, kind: 'mafia' };
    }
    if (this.boardZone && nearZone(this.boardZone, me.x, me.y, 1)) return { x: this.boardZone.x + 1, y: this.boardZone.y - 1, text: 'F 게시판 보기', kind: 'board' };
    // 금광: 금덩어리를 보고 서 있으면 채광. 캐는 자리는 포탈 범위와 겹치지 않게 놓여 있다 (tests/maps.test.mjs)
    if (this.mine.active) return { x: me.x, y: me.y - 1, text: '⛏ 금을 캐는 중… (움직이면 허탕)', kind: 'mining' };
    if (this.mine.target()) return { x: me.x, y: me.y - 1, text: 'F 금 캐기', kind: 'mine' };
    // 내 집 (2026-11-17): 하던 도끼질·겨울잠 안내가 먼저, 그다음 침대·창고 상자 (주인만). 나무 캐기 시작은 맨 아래 (다른 F 가 전부 먼저)
    const cv = this.home.chopView();
    if (cv) return { x: me.x, y: me.y - 1, text: '', kind: 'chopping' }; // 안내는 띄우지 않는다 (2026-11-18 사용자 요청. 몇 번째인지는 왼쪽 위 알림에 나온다). 치는 동안 다른 F 를 막는 것은 그대로
    if (this.home.sleeping) { const s = Math.ceil(this.home.sleepLeftMs() / 1000); return { x: me.x, y: me.y - 1, text: `😴 겨울잠 중… ${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60} (움직이면 깨요)`, kind: 'sleeping' }; }
    const hf = this.home.facing();
    if (hf === 'bed') return { x: me.x, y: me.y - 1, text: `F 겨울잠 (${SLEEP_MS / 60000}분)`, kind: 'bed' };
    if (hf === 'chest') return { x: me.x, y: me.y - 1, text: 'F 창고 열기', kind: 'chest' };
    // 꾸미기 모드: 놓은 가구를 보면 치우기, 놓을 수 있는 빈 칸을 보면 놓기 (문 옆에서도 포탈보다 먼저)
    const fd = this.home.facingDeco();
    if (fd) return fd.kind === 'remove' ? { x: fd.x, y: fd.y, text: `F ${furnitureOf(fd.o)?.name ?? '가구'} ${canTurn(fd.o) ? '돌리기·치우기' : '치우기'}`, kind: 'decoRemove' } : { x: fd.x, y: fd.y, text: `F 가구 놓기 (${this.home.decoCount}/${this.home.decoLimit})`, kind: 'decoPlace' };
    const fm = this.farm.facing();
    if (fm) return { x: fm.x, y: fm.y - 1, text: this.farm.hintText(fm.i), kind: 'farm' };
    const fv = this.fishing.view();
    const bug = this.bugs.targetView();
    // 포탈 옆이라도 하던 낚시·바로 옆 벌레·삽질·발밑 보물 자리가 먼저다 (2026-11-11: 포탈 옆에 잡힌 보물 자리를 팔 수 없던 문제). 그 일이 끝나면 다시 포탈 안내가 뜬다
    const yields = portalYields({ fishing: !!fv, autoFishing: !!fv?.auto, bug: !!bug, digging: this.dig.active, digSpot: !!this.dig.spotHere() });
    const portal = yields ? undefined : portalNear(this.map, me.x, me.y);
    if (portal) return { x: portal.x, y: portal.y - 1, text: `F 포탈 이동${portal.label ? `: ${portal.label}` : ''}`, kind: 'portal' };
    if (!yields && this.bday.near(me.x, me.y)) return { x: me.x, y: me.y - 1, text: 'F 생일 케이크', kind: 'cake' }; // 트리와 같은 자리다: 케이크 창에서 트리 창으로 넘어갈 수 있다
    if (!yields && this.christmas.near(me.x, me.y)) return { x: me.x, y: me.y - 1, text: 'F 크리스마스 트리 꾸미기', kind: 'xmastree' };
    // 경마공원: 발매소 창구 옆에서 마권 구매 판 (포탈 다음. 포탈 옆에서는 포탈이 먼저다).
    //  대기장 옆에서 F 로 말 정보를 보던 것은 맵을 줄이면서 없앴다 (2026-11-24 저장소 주인 결정: 대기장이 주로 안쪽이라 옆에 설 자리가 없다. 말 정보는 마권 판의 '정보' 단추)
    if (this.mapId === RACE_PARK_MAP_ID) {
      const teller = this.derbyTellers.find((z) => nearZone(z, me.x, me.y, 1));
      // 관람석 앞에서는 앉기가 먼저 (발매소 창구가 앉기를 가리지 않게)
      if (teller && this.seatAhead()) { const st = this.seatAhead()!; return { x: st.x, y: st.y, text: 'F 앉기', kind: 'sit' }; }
      // 안내 글자의 자리: 창구가 내 아래 줄이면 창구 칸을 가리킨다 (render 가 내 이름표 아래로 내린다). 창구 위 칸에 그리면 그 칸에 선 내 머리를 덮는다.
      //  줄인 맵의 창구는 둘 다 북쪽 칸에 서서 쓴다. 그 밖(창구가 내 위나 옆)에는 전처럼 창구 위 칸
      if (teller) return { x: teller.x, y: teller.y > me.y ? teller.y : teller.y - 1, text: 'F 마권 구매', kind: 'teller' };
    }
    const room = this.map.zones.find((z) => primaryOnlyRoom(this.mapId, z) && nearZone(z, me.x, me.y, 1));
    if (room) return { x: room.x, y: room.y - 1, text: PRIMARY_ONLY_ROOM_MSG, kind: 'sign' };
    if (fv) {
      if (fv.auto) return null; // 자동 낚시 중에는 안내를 띄우지 않는다 (2026-11-09, 사용자: 두 군데 뜨는 게 거슬림)
      // 찌를 기다리는 중(입질 전)에 옆에 벌레가 있으면 F 는 벌레를 잡는다 (2026-11-23 제보). 전에는 그 F 가 "너무 일찍 당김"이 되어 던져 둔 낚시가 취소되고 단 미끼도 사라졌다. 입질('!')이 오면 F 는 당기기다
      if (bug && !fv.bite) return { x: bug.x, y: bug.y, text: 'F 채집', kind: 'bug' };
      return { x: fv.x, y: fv.y, text: fv.bite ? 'F 당겨!' : '찌를 기다리는 중… (이동하면 취소)', kind: 'fishing' };
    }
    if (bug) return { x: bug.x, y: bug.y, text: 'F 채집', kind: 'bug' };
    // 수상한 낚시터: 바로 앞의 건드리면 벌칙인 것. 포탈·하던 낚시·벌레 다음, 새로 던지는 낚시보다 먼저
    const man = this.prankAhead();
    if (man) { const p = prankAt(serverNow()); return { x: man.x, y: man.y, text: this.smashing ? p.doing : this.smash ? p.sure : p.ask, kind: 'prank' }; }
    // 스키 장갑 눈싸움: 포탈·눈사람 확인·하던 낚시·벌레 다음. 뭉친 눈이 있으면 던지기가 새 낚시보다 먼저고, 뭉치기는 낚시를 던질 수 있는 자리면 양보한다 (얼음 구멍 낚시가 그대로 되게)
    const t = this.fishing.targetTile();
    const sf = snowfightAction(this.snowfight.packed, this.snowGate());
    if (sf === 'throw' || (sf === 'pack' && !t)) return { x: me.x, y: me.y - 1, text: sf === 'pack' ? SNOW_PACK_HINT : SNOW_THROW_HINT, kind: 'snowfight' };
    if (t) return { x: t.x, y: t.y, text: 'F 낚시', kind: 'cast' };
    if (this.fishZone && nearZone(this.fishZone, me.x, me.y, 1)) return { x: this.fishZone.x, y: this.fishZone.y - 1, text: 'F 낚시 기록 보기', kind: 'sign' };
    // 오락기 둘이 붙어 있다: 둘 다 닿는 자리에서는 더 가까운 쪽(바로 앞에 선 쪽)을 연다
    const az = this.arcadeZone && nearZone(this.arcadeZone, me.x, me.y, 1) ? this.arcadeZone : null, lz = this.nearLink();
    const zd = (z: Zone) => Math.abs(z.x - me.x) + Math.abs(z.y - me.y);
    if (lz && (!az || zd(lz) < zd(az))) return { x: lz.x, y: lz.y - 1, text: gameLinkOf(lz.id)!.hint, kind: 'link' };
    if (az) return { x: az.x, y: az.y - 1, text: 'F 두더지 잡기', kind: 'arcade' };
    if (this.dig.active) return { x: me.x, y: me.y, text: '삽질 중… (이동하면 취소)', kind: 'digging' };
    const spot = this.dig.spotHere();
    if (spot) return { x: spot.x, y: spot.y, text: 'F 땅 파기', kind: 'dig' };
    const pa = this.photoAhead();
    if (pa) return { x: pa.x, y: 0, text: 'F 사진 보기', kind: 'photo' };
    const tree = this.home.chopTarget();
    if (tree) return { x: tree.x, y: tree.y, text: arborDay(serverNow()) ? '🌱 오늘은 식목일' : `F 나무 캐기 (${CHOP_SWINGS}번)`, kind: 'chop' };
    const seat = this.seatAhead();
    if (seat) return { x: seat.x, y: seat.y, text: 'F 앉기', kind: 'sit' };
    if (!this.mafia.isGhost(this.uid) && nearBell(this.map, this.mapId, me.x, me.y)) return { x: me.x, y: me.y - 1, text: 'F 종 치기', kind: 'bell' }; // 맨 마지막: 옆의 벤치에 앉기 등 다른 F 를 가리지 않게
    return null;
  }
  // ---- 광장의 종 (bell.ts) ----
  private bellHits: number[] = []; private bellMine = -1e9; // 최근에 울린 때들 · 내가 친 때 (performance.now)
  private bellView(now: number): BellView | null {
    const s = bellSpot(this.map, this.mapId);
    return s && { x: s.x, y: s.y, since: now - (this.bellHits.at(-1) ?? -1e9), waves: this.bellHits.map((t) => now - t).filter((t) => t < WAVE_MS) };
  }
  bellHeard(uid: string, x: number, y: number): void { if (!this.mafia.isGhost(uid) && nearBell(this.map, this.mapId, x, y)) this.bellRang(); } // 종 옆에서 친 것만. 유령이 친 것은 받는 쪽에서도 버린다 (죽는 순간에 친 것)
  private bellRang(): void {
    const s = bellSpot(this.map, this.mapId);
    if (!s) return;
    this.bellHits = [...this.bellHits, performance.now()].slice(-WAVE_MAX);
    const c = bellCenter(s);
    sfx('bell', { vol: bellVolume(Math.hypot(this.me.x - c.x, this.me.y - c.y)) });
  }
  private ringBell(): void {
    const now = performance.now(), left = this.bellMine + BELL_COOLDOWN_MS - now;
    if (left > 0) { this.toast(`🔔 종은 ${Math.ceil(left / 1000)}초 후에 다시 칠 수 있어요.`, true); return; }
    this.bellMine = now;
    this.doEmote(BELL_EMOTE);
    this.bellRang();
  }
  // 화면에 그릴 안내: 글이 없는 것(나무 캐는 중)은 그리지 않는다
  // 화면에 그릴 안내 글자. 사진을 찍는 그 한 장에는 그리지 않는다
  private shownHint(): { x: number; y: number; text: string; sub?: string } | null { return this.photoHide ? null : this.hintNow(); }
  // 지금의 안내 글자 (캔버스의 글자와 화면 아래 안내 줄이 같이 쓴다).
  // 마피아의 처치 안내("E 처치: 닉")는 여기서 얹는다 (2026-12-10): canvasHint 에 넣으면 F 가 그쪽으로 가 버린다. F 안내가 같이 있으면 둘째 줄(sub)로, 없으면 혼자 내 머리 위에
  private hintNow(): { x: number; y: number; text: string; sub?: string } | null {
    const ch = this.canvasHint(), main = ch && ch.text ? ch : null;
    const kt = this.mafia.killTarget();
    if (!kt) return main;
    const kill = `${this.hud.mobile ? '🔪' : 'E'} 처치: ${kt.nick}`;
    return main ? { x: main.x, y: main.y, text: main.text, sub: kill } : { x: this.me.x, y: this.me.y - 1, text: kill };
  }
  private updateHint(): void {
    let hint: string | null = null;
    const me = this.me;
    if (me.roomId) {
      const rs = this.rooms[me.roomId];
      const z = this.roomMgr.zoneOf(me.roomId);
      const n = rs?.members ? Object.keys(rs.members).length : 1;
      hint = this.hud.mobile ? null : `${z?.label || '방'} ${n}/${z?.cap || '?'} · 오른쪽 판에서 ${me.roomId === DRAW_ROOM ? '진행 · 정답은 채팅으로' : '배팅'} · 나가려면 판의 나가기${me.roomId === 'poker' || me.roomId === DRAW_ROOM ? '' : ' (F 로 판 열기/닫기)'}`; // 모바일은 판이 화면을 덮는다
    } else { const h = this.hintNow(); if (h) hint = h.sub ? `${h.sub} · ${h.text}` : h.text; }
    if (hint !== this.lastHint) { this.lastHint = hint; this.hud.setHint(hint); }
  }
  // 방 안에 있는 동안 그 방의 판을 띄운다 (나가면 닫힘). F 로 잠깐 닫을 수 있다. 방 id 마다 판이 정해져 있다: casino 경마분점(마권 판 분점 모드) · slots 슬롯 방 · poker 포커 방
  private casinoHidden = false;
  private syncCasinoPanel(): void {
    const room = this.me.roomId;
    // 포커 방은 F 로 접지 않는다: 판을 닫으면 진행 중인 판이 다이 처리되기 때문이다
    // 그림방도 접지 않는다: 판을 닫으면 참가가 풀리고 그림이 안 보인다
    const want = !room ? null : room === 'poker' ? this.pokerPanel : room === DRAW_ROOM ? this.drawPanel : this.casinoHidden ? null : room === 'slots' ? this.slotPanel : null;
    for (const p of [this.slotPanel, this.pokerPanel, this.drawPanel]) if (p !== want && p.open) p.hide();
    if (want && !want.open) want.show();
    // 경마분점: 판·발매 연결은 방에 있는 동안 derbyTick 이 쥐고, 여기서는 판을 열고 닫기만 한다
    if (this.derbyPlace() === 'branch') {
      const d = this.derbyCtl('branch');
      if (this.casinoHidden) { if (d.open) d.closePanel(); } else if (!d.open) d.openTeller();
    }
    if (!room) this.casinoHidden = false;
  }
  interact(): void {
    if (this.switching) return; // 목적지를 읽는 동안 옛 맵에서 낚시·채집·삽질 등을 시작하지 않는다
    if (this.me.roomId) { this.casinoHidden = !this.casinoHidden; this.syncCasinoPanel(); return; }
    const ch = this.canvasHint();
    if (ch?.kind !== 'prank') this.smash = null; // 확인은 연달아 누른 F 두 번만 이어진다: 다른 F 가 끼면 처음부터
    if (!ch) return;
    // 창을 여는 F 는 다른 창이 떠 있으면 하지 않는다 (2026-12-03, 제보: 집의 사진 창을 띄워 둔 채 F 를 계속 누르면 같은 창이 겹겹이 떴다. 22개까지).
    // 창이 떠 있어도 키 입력은 살아 있어서 같은 자리의 F 가 그 창을 또 열었다 (게시판·도감 표지판·바깥 게임 오락기의 창도 여는 쪽에 막는 것이 없어 같은 길이다). F 로 창을 여는 일을 더하면 이 목록에 넣을 것
    if (modalOpen() && ['board', 'cake', 'xmastree', 'dj', 'chest', 'decoPlace', 'arcade', 'sign', 'link', 'photo'].includes(ch.kind)) return;
    if (ch.kind === 'mafia') { void this.mafiaInteract(); return; }
    if (ch.kind === 'portal') { const z = portalNear(this.map, this.me.x, this.me.y); if (z) this.openPortal(z); return; }
    if (ch.kind === 'board') { this.input.releaseAll(); openBoard({ uid: this.uid, nick: this.profile.nick, isAdmin: this.isAdmin }); }
    else if (ch.kind === 'fishing') this.fishing.reel();
    else if (ch.kind === 'cast') this.fishing.cast();
    else if (ch.kind === 'bug') { if (this.bugs.swing()) this.doEmote(11); } // 잠자리채 휘두르기 (남들에게도 보임)
    else if (ch.kind === 'dig') { if (this.dig.begin()) this.doEmote(13); }
    else if (ch.kind === 'mine') { if (!this.input.interactRepeat) this.mine.begin(); } // 키를 누르고 있어 반복된 F 로는 치지 않는다 (한 번 누르면 한 번)
    else if (ch.kind === 'chop') { if (!this.input.interactRepeat && this.home.beginChop()) this.doEmote(13); } // 도끼질은 삽질 동작으로 남에게도 보인다
    else if (ch.kind === 'bed') this.home.beginSleep();
    else if (ch.kind === 'cake') { this.input.releaseAll(); openCake(this); }
    else if (ch.kind === 'xmastree') { this.input.releaseAll(); this.christmas.interact(this.me.x, this.me.y); }
    else if (ch.kind === 'farm') { const fm = this.farm.facing(); if (fm && !this.input.interactRepeat) { this.input.releaseAll(); farmInteract(this, fm.i); } } // 밭의 상태에 맞는 일을 바로 한다 (farmui.ts). 누르고 있어 반복된 F 로는 하지 않는다
    else if (ch.kind === 'dj') { this.input.releaseAll(); this.openDj('club'); }
    else if (ch.kind === 'sit') this.sit();
    else if (ch.kind === 'sitting') this.leaveSeat();
    else if (ch.kind === 'bell') { if (!this.input.interactRepeat) this.ringBell(); } // 누르고 있어 반복된 F 로는 치지 않는다
    else if (ch.kind === 'chest') { this.input.releaseAll(); openHome(this, 'store'); }
    else if (ch.kind === 'decoPlace') { this.input.releaseAll(); openFurniturePicker(this); }
    else if (ch.kind === 'decoRemove') {
      // 돌릴 수 있는 가구는 방향 고르기·치우기 창을 띄우고, 방향이 없는 가구(화분 등)는 전처럼 바로 치운다
      const fd = this.home.facingDeco();
      if (fd && fd.kind === 'remove' && canTurn(fd.o)) { this.input.releaseAll(); openFurnitureEdit(this, fd.x, fd.y, fd.o); }
      else void this.home.removeFront().then((ok) => { if (!ok) this.toast('치우지 못했습니다.', true); });
    }
    else if (ch.kind === 'prank') this.smashStep(ch);
    else if (ch.kind === 'snowfight') this.snowfightF();
    else if (ch.kind === 'arcade') { this.input.releaseAll(); openMole({ uid: this.uid, nick: this.profile.nick, wallet: this.wallet, input: this.input, toast: (m, e) => this.toast(m, e), stat: (k) => this.net.stat(k), played: () => this.events.emit('did', 'mole', 1) }); }
    else if (ch.kind === 'sign') { this.input.releaseAll(); this.openFishBook(); }
    else if (ch.kind === 'link') this.openGameLink();
    else if (ch.kind === 'photo') this.openPhoto();
    else if (ch.kind === 'teller') this.openDerbyTeller(); // 차후 클라이언트 로직이 구매 판으로 잇는다
  }
  // 바깥 게임 오락기 가운데 가장 가까운 것 (옆 1칸, 대각선 포함)
  private nearLink(): Zone | null {
    const me = this.me;
    let best: Zone | null = null, bd = 9;
    for (const z of this.linkZones) { if (!nearZone(z, me.x, me.y, 1)) continue; const d = Math.abs(z.x - me.x) + Math.abs(z.y - me.y); if (d < bd) { bd = d; best = z; } }
    return best;
  }
  // 확인 창의 링크를 직접 눌러 새 탭으로 연다 (F 에서 바로 열면 폰 브라우저가 팝업으로 보고 막을 때가 있다). 이 탭의 게임은 그대로 켜져 있다
  private openGameLink(): void {
    const z = this.nearLink(), g = gameLinkOf(z?.id);
    if (!g) return;
    this.input.releaseAll();
    const a = el('a', { class: 'btn primary', href: g.url, target: '_blank', rel: 'noopener noreferrer', text: '새 탭에서 열기', style: 'display:inline-block;text-decoration:none;margin-top:6px' });
    const body = el('div', {}, [el('p', { text: g.desc }), el('p', { class: 'muted', style: 'font-size:12px', text: '다른 사이트라 새 탭에서 열려요. MawaVerse 는 이 탭에 그대로 켜져 있어요.' }), a]);
    const m = modal(`🎮 ${g.name}`, body, [{ label: '닫기', onClick: () => {} }]);
    a.addEventListener('click', () => m.close());
  }
  // 마피아 F: 미션 시작(누르고 있는 동안 tick 이 진행) / 불 끄기 / 신고 / 긴급 소집. 처치는 E (mafiaKill)
  private async mafiaInteract(): Promise<void> {
    const a = this.mafia.action(); if (!a) return;
    if (a.kind === 'task') this.mafia.beginTask(a.spot, a.fake);
    else if (a.kind === 'fire') this.mafia.beginFire(a.spot, a.i);
    else if (a.kind === 'report') { if (await this.mafia.report(a.uid)) this.toast('🩸 시체를 신고했습니다! 회의가 열립니다.'); }
    else if (a.kind === 'button') { if (modalOpen()) return; if (await confirmModal('긴급 소집을 할까요? 한 게임에 한 번만 쓸 수 있어요.')) { if (await this.mafia.callMeeting()) this.toast('🚨 긴급 소집!'); } }
  }
  // 마피아 처치 (2026-12-10 건의 반영: F 에서 E 로 옮겼다. 폰은 밀치기 버튼이 🔪 로 바뀐다). 누를 사람은 MafiaMgr.killTarget 이 정한다
  private async mafiaKill(): Promise<void> {
    const t = this.mafia.killTarget(); if (!t) return;
    if (await this.mafia.kill(t.uid)) { this.doEmote(10); this.toast(`🔪 ${t.nick} 처치`); }
  }
  // 밀치기 키·버튼: 살아 있는 마피아이고 옆에 처치할 참가자가 있으면 처치 (대기 시간 중이면 안내만 하고 밀치기로 넘어가지 않는다).
  // 그 밖에는 날라차기를 장착해 두었으면 그것으로, 아니면 보통 밀치기. 다른 곳이 부르는 doEmote(10)(마피아 처치 등)은 그대로 보통 동작이다
  private userEmote(id: number): void {
    if (id === 10 && this.mafia.killTarget()) { void this.mafiaKill(); return; }
    if (id === 10 && this.kickOn) void this.kick(); else this.doEmote(id);
  }
  kickOn = (() => { try { return localStorage.getItem('mv-kick') === '1'; } catch { return false; } })();
  setKick(on: boolean): void {
    this.kickOn = on;
    try { localStorage.setItem('mv-kick', on ? '1' : '0'); } catch { /* ignore */ }
    this.usePanel?.sync(); // 상점에서 바꿔도 사용 설정 판의 체크가 따라 바뀐다
    this.toast(on ? `🦶 날라차기를 장착했습니다. ${kickCostText(KICK_SPEND_POINTS)}` : '👊 날라차기를 해제했습니다. 밀치기로 돌아왔습니다.');
  }
  private kicking = false;
  // 마피아 게임에 낀 사람인가 (기본: 나. 유령 포함. 대기실에 모인 사람은 아니다)
  inMafia(uid: string = this.uid): boolean { const g = this.mafia.game; return !!g && g.st !== 'lobby' && this.mafia.isParticipant(uid); }
  // 마피아 게임 중에도 참가자는 날라차기를 쓰고 맞는다 (2026-12-24 저장소 주인 결정: 길이 막혔을 때 밀고 나갈 수 있게. 밀치기·장풍·끌기는 원래 됐다. 2026-12-01 에는 쓰지도 맞지도 않게 했었다).
  // 막는 것은 하나만 남겼다: 구경꾼이 참가자를 차는 것 (일곱 칸을 날려 판을 흔들지 못하게). 참가자가 길을 막은 구경꾼을 차는 것은 된다
  kickBarred(by: string, to: string): boolean { return this.inMafia(to) && !this.inMafia(by); }
  // 남의 자리는 서버에 적힌 도착 칸(toX·toY: occupied 와 같은 기준)으로 본다. 화면에서 걷는 중인 모습(x·y)이 아니다
  private playerAtDest(x: number, y: number): RemotePlayer | null {
    for (const rp of this.players.values()) if (rp.toX === x && rp.toY === y && this.onMyMap(rp.st) && !this.mafia.passThrough(rp.uid)) return rp;
    return null;
  }
  private kickProbe = (x: number, y: number): KickTile => {
    const rp = this.playerAtDest(x, y);
    if (rp) return this.untouchable(rp.st) ? 'blocked' : 'enemy'; // st.r: 카지노 안의 사람은 건드릴 수 없다. 갑옷·펫 방어는 여기서 보지 않는다: kick() 이 값을 내기 전에 따로 본다
    return this.canStep(x, y, true) ? 'open' : 'blocked'; // 실제 이동·밀림과 같은 충돌 (벽·점유·모닥불·눈 장난감·방)
  };
  private kickState(): KickState {
    const me = this.me;
    return { inputEnabled: this.input.enabled, switching: this.switching, moving: me.moving, locked: me.locked, stunned: performance.now() < me.stunUntil, mafiaFrozen: this.mafia.frozen(), inRoom: !!me.roomId, homeSafe: this.home.safeHere() };
  }
  // 날라차기의 달리기: 동작(남들에게는 불꽃)을 알리고 갈 수 있는 데까지 미끄러진다. 맞혔을 때도 빗나갔을 때도 같은 길이다
  private async kickDash(plan: KickPlan, dx: number, dy: number): Promise<void> {
    const me = this.me;
    me.pose = poseForEmote(KICK_EMOTE); me.poseAt = performance.now(); me.emoteId = KICK_EMOTE;
    this.markHeld(false); this.net.emote(KICK_EMOTE);
    sfx('push');
    const travel = Math.min(plan.travel, planKick(me.x, me.y, dx, dy, this.kickProbe).travel); // 그 사이 길이 막혔으면 거기까지만
    if (travel) { const [tx, ty] = plan.path[travel - 1]; await new Promise<boolean>((done) => this.startStep(tx, ty, undefined, { dur: HOOK_SLIDE_MS * travel, onDone: done })); }
  }
  // 앞에 찰 사람이 없을 때: 값 없이 달리기만 한다 (2026-12-03 저장소 주인 결정). 서버에는 보통 걸음과 동작만 간다: 포인트·표식(farms/…/k)을 보내지 않는다.
  // 쿨타임은 밀치기와 같이 돈다 (안 돌면 연달아 눌러 동작이 모두에게 계속 간다). 달리기 키(칸당 80ms)가 이것(칸당 90ms)보다 빨라서 이동 수단으로 얻는 것은 없다
  private async kickMiss(plan: KickPlan, dx: number, dy: number, now: number): Promise<void> {
    this.kicking = true;
    this.me.lastPushAt = now;
    try { await this.kickDash(plan, dx, dy); } finally { this.kicking = false; }
  }
  // 날라차기: 포인트·표식·이벤트를 쓰기 한 번으로 먼저 보내고(net.kick), 받아들여지면 앞으로 달려(최대 3칸) 첫 상대 앞에서 멈춘다. 드는 것은 농사 포인트 5P 뿐이다.
  // 앞에 찰 사람이 없으면 값 없이 달리기만 한다 (kickMiss. 2026-12-03 저장소 주인 결정: 그날 처음에는 장풍처럼 알리기만 했다가 달리기를 되살렸다. 그 전에는 빗나가도 5P 와 코인 3,000 을 냈다).
  // 정면으로 맞힌 발동만 맞은 칸 둘레의 사람들(충격파)을 같은 쓰기에 싣는다. 받는 쪽이 맞은 사람이 정말 날아간 것을 본 뒤에 밀린다 (net.ts kickWave)
  private async kick(): Promise<void> {
    if (this.kicking) return;
    const me = this.me, now = performance.now();
    this.settleIfStalled();
    const block = kickBlock(this.kickState());
    if (block === 'room') { this.toast('🎰 카지노 안에서는 밀치기·끌기를 쓸 수 없습니다.', true); return; }
    if (block === 'home') { this.toast('🧱 벽돌집 안에서는 밀치기·끌기를 쓸 수 없습니다.', true); return; }
    if (block) return;
    if (this.duelSafe()) { this.toast('🎣 낚시 내기 중에는 날라차기를 쓸 수 없습니다.', true); return; }
    const cd = PUSH_COOLDOWN_BY_TIER[pushTierOf(this.profile.own)] ?? PUSH_COOLDOWN_MS;
    if (now - me.lastPushAt < cd) { this.toast(`밀치기는 ${Math.ceil((cd - (now - me.lastPushAt)) / 1000)}초 후에 가능합니다.`, true); return; }
    const [dx, dy] = dirVec(me.dir);
    const plan = planKick(me.x, me.y, dx, dy, this.kickProbe);
    if (plan.outcome === 'blocked') { const near = this.playerAtDest(me.x + dx, me.y + dy); this.toast(near && fishDuelMarked(near.st.fd, serverNow()) ? '🎣 낚시 내기 중인 사람은 건드릴 수 없습니다.' : '앞이 막혀 있습니다.', true); return; }
    if (!plan.target) { await this.kickMiss(plan, dx, dy, now); return; } // 값 없이 달리기만 한다 (포인트가 없어도 된다)
    if (this.farm.points < KICK_SPEND_POINTS) { this.toast(`농사 포인트가 모자랍니다. 날라차기는 한 번에 ${KICK_SPEND_POINTS}P 가 듭니다. (가진 것 ${this.farm.points}P)`, true); return; }
    // 방어는 밀치기와 같다 (2026-12-01 저장소 주인 결정. PR 의 처음 안은 맞은 사람의 갑옷·펫 방어를 뚫었다): 방어 중인 사람은 빠따가 있으면 하나 써서 깨고 차고
    //  (2026-12-03. 어둠의 빠따가 먼저: 밀치기·장풍과 같다), 없으면 찰 수 없다. 그때는 값도 쿨타임도 쓰지 않는다. 이미 방어가 깨져 있는 동안(60초)에는 빠따 없이 통한다.
    //  든든함이 있으면 빠따에도 안 깨져 막힌다 (빠따와 포인트는 나간다). 받는 쪽(net.ts kickLands)이 닿는 순간에 같은 판정을 한다. 충격파에는 빠따를 쓰지 않는다 (방어 중인 사람은 안 밀린다)
    const front = plan.target ? this.playerAtDest(plan.target[0], plan.target[1]) : null;
    if (front && this.kickBarred(this.uid, front.uid)) { this.toast('🕵 마피아 게임 중인 사람은 찰 수 없습니다.', true); return; }
    const guarded = !!front && !front.st.r && guardedOf(front.st, 'push', serverNow());
    const bat: BatKind = guarded ? this.wallet.nextBat() : 0; // 어둠의 빠따가 있으면 그것부터 (2)
    if (front && guarded && !bat) { this.blocked([front], now); this.toast(`🛡 ${front.st.n} 은(는) 방어 중이라 날라차기가 통하지 않습니다. (상점의 빠따로 깰 수 있어요)`, true); return; }
    this.kicking = true;
    const gen = this.mapGen;
    try {
      // 포인트를 낸 쓰기가 받아들여지기 전에는 움직이지도 불꽃도 내지도 때리지도 않는다. 맞는 사람은 내가 도착해 바로 옆이 된 뒤에야 밀린다 (net.ts 받는 쪽이 그때 다시 확인)
      // 기다리는 동안 걷기·포탈·리스폰은 this.kicking 이 막는다 (me.locked 는 다른 곳의 것이라 건드리지 않는다)
      const rp = plan.target ? this.playerAtDest(plan.target[0], plan.target[1]) : null;
      const hit = rp && !rp.st.r ? { uid: rp.uid, dx, dy } : null;
      if (!rp || !hit) return; // 찰 사람이 없는 발동은 보내지 않는다 (위에서 이미 갈랐다: kickMiss)
      me.lastPushAt = now;
      const wave = kickWaveTargets([rp.toX, rp.toY], [...this.players.values()].filter((o) => o !== rp && this.onMyMap(o.st) && !this.untouchable(o.st) && !this.mafia.passThrough(o.uid) && !this.kickBarred(this.uid, o.uid) && !guardedOf(o.st, 'push', serverNow())).map((o) => ({ uid: o.uid, x: o.toX, y: o.toY })));
      const paid = await this.net.kick(hit, wave, bat);
      if (!paid) { this.toast('날라차기가 나가지 않았습니다.', true); return; }
      if (bat) this.batReport(Promise.resolve(true), [{ rp, kind: bat }], HOOK_SLIDE_MS * plan.travel); // 빠따 결과는 달려가 닿은 뒤의 상대 모습으로 알린다
      this.settleIfStalled();
      if (gen !== this.mapGen || kickBlock(this.kickState())) return; // 그 사이 스턴·마피아 회의·맵 이동으로 멈췄으면 포인트만 쓰고 달리지 않는다
      await this.kickDash(plan, dx, dy);
    } finally { this.kicking = false; }
  }
  // ---- 이모트 고정 (2026-12-22, v104, 저장소 주인 요청) ----
  // PC: 숫자 키를 0.5초 꾹 누르면 고정되고(손을 떼도 이어진다), 같은 숫자를 한 번 더 누르면 풀린다. 폰: 이모트 버튼을 아래로 끌었다 떼면 고정되고, 그 버튼을 톡 치면 풀린다.
  // (v104 에서 PC 는 누르고 있는 동안만 이어졌다: "안 된다"는 말이 나와 같은 날 저장소 주인이 "완전히 고정"으로 정했다. v105)
  // 움직이거나(걷기·밀림·앉기) 다른 동작을 하면 저절로 풀린다. 서버에는 이모트 칸의 표시 하나(players/{uid}/e/h)를 켜고 끄는 쓰기만 간다
  private emoteHeld = false;
  private keyEmote = 0;  // 누르고 있고 아직 고정되지 않은 숫자 키의 이모트 (PC. 없으면 0)
  private holdTimer = 0;
  // 숫자 키를 누르고 있는 동안 내 이모트 둘레에 차오르는 고리 (PC 의 내 화면에만. 2026-12-22, v105, 저장소 주인 요청: 누르고 있으면 뭔가 된다는 것이 보이게).
  // 0~1: 찬 정도 (일찍 떼면 차던 데서 줄어든다) · 1~2: 다 차서 고정되는 순간 퍼지며 사라지는 중. 그 뒤에는 이모트 옆의 📌 만 남는다 (render.ts)
  private keyAt = 0;
  private ringLeft = 0;
  private ringAt = -1e9;
  private popAt = -1e9;
  private holdRing(now: number): number | undefined {
    if (this.keyEmote) return this.me.emoteId === this.keyEmote ? Math.max(0, Math.min(1, (now - this.keyAt) / EMOTE_HOLD_MS)) : undefined;
    const pop = (now - this.popAt) / HOLD_RING_BACK_MS;
    if (pop < 1 && this.emoteHeld) return 1 + Math.max(0, pop);
    const p = this.ringLeft - (now - this.ringAt) / HOLD_RING_BACK_MS;
    return p > 0 ? p : undefined;
  }
  heldEmote(): number { return this.emoteHeld ? this.me.emoteId : 0; }
  private markHeld(on: boolean): void { this.emoteHeld = on; this.hud?.setEmoteHeld(on); } // 이 화면의 상태만
  private freeEmote(): boolean {
    clearTimeout(this.holdTimer); this.keyEmote = 0;
    if (!this.emoteHeld) return false;
    this.markHeld(false); this.net.holdEmote(false);
    return true;
  }
  // 숫자 키를 눌렀다. 고정해 둔 것과 같은 숫자면 풀고 만다. 그 밖에는 그 이모트를 하고, 누른 채 0.5초가 지나면 고정한다
  private emoteKey(id: number): void {
    if (this.emoteHeld && this.me.emoteId === id) { this.freeEmote(); return; }
    this.userEmote(id);
    clearTimeout(this.holdTimer); this.keyEmote = id; this.keyAt = performance.now();
    this.holdTimer = window.setTimeout(() => {
      if (this.stopped || this.keyEmote !== id || this.me.emoteId !== id || this.me.moving) return;
      this.keyEmote = 0; this.popAt = performance.now(); // 고정됐다: 이제 손을 떼도 된다
      this.markHeld(true); this.net.holdEmote(true); pinLearned();
      this.note('📌 이모트를 고정했어요. 같은 숫자를 한 번 더 누르거나 움직이면 풀려요.');
    }, EMOTE_HOLD_MS);
  }
  // 숫자 키를 뗐다 (창이 뒤로 간 것도). 고정되기 전이면 거기서 그만두고, 고정된 뒤면 아무 일도 없다
  private emoteKeyUp(): void {
    if (!this.keyEmote) return;
    const now = performance.now();
    this.ringLeft = this.holdRing(now) ?? 0; this.ringAt = now;
    clearTimeout(this.holdTimer); this.keyEmote = 0;
    const hint = keyHint();
    if (hint) this.note(hint);
  }
  private pinEmote(id: number): void {
    if (this.me.moving || this.switching) { this.doEmote(id); return; } // 걷는 중: 한 번만
    this.doEmote(id, true);
    this.note('📌 이모트를 고정했어요. 이모트 버튼을 누르거나 움직이면 풀려요.');
  }
  // hold: 이어지는 이모트로 보낸다 (폰의 고정)
  doEmote(id: number, hold = false): void {
    if (this.switching) return; // 맵을 옮기는 중에는 밀치기·끌기·이모트를 보내지 않는다
    const me = this.me;
    const now = performance.now();
    if ((id === 10 || id === 14) && me.roomId) { this.toast('🎰 카지노 안에서는 밀치기·끌기를 쓸 수 없습니다.', true); return; }
    if ((id === 10 || id === 14) && this.home.safeHere()) { this.toast('🧱 벽돌집 안에서는 밀치기·끌기를 쓸 수 없습니다.', true); return; }
    if ((id === 10 || id === 14) && this.duelSafe()) { this.toast('🎣 낚시 내기 중에는 밀치기·끌기를 쓸 수 없습니다.', true); return; }
    if (id === 10) {
      const cd = PUSH_COOLDOWN_BY_TIER[pushTierOf(this.profile.own)] ?? PUSH_COOLDOWN_MS; // 상점 업그레이드로 단축
      if (now - me.lastPushAt < cd) { this.toast(`밀치기는 ${Math.ceil((cd - (now - me.lastPushAt)) / 1000)}초 후에 가능합니다.`, true); return; }
      const [dx, dy] = dirVec(me.dir);
      if (this.profile.own?.wave) {
        // 장풍(상점 장비): 앞 4칸 × 옆 4칸 안의 모두를 두 칸. 철벽 갑옷은 건너뛴다 (🛡 만)
        const all: RemotePlayer[] = [];
        for (const [x, y] of frontTiles(me.x, me.y, dx, dy)) { const rp = this.playerAt(x, y); if (rp && !this.untouchable(rp.st) && !all.includes(rp)) all.push(rp); } // st.r: 카지노 안에 앉아 있는 사람은 건드릴 수 없다
        if (!all.length) { this.toast('앞 4칸 안에 아무도 없습니다. 상대 쪽을 바라보고 쓰세요.', true); return; }
        // 방어 중인 사람에게는 빠따가 있으면 한 개씩 써서 깨고 민다. 빠따가 모자라면 그 사람은 막힌다 (🛡 만)
        const plan = assignBats(all.map((rp) => guardedOf(rp.st, 'push', serverNow())), this.wallet.batsReady(), this.wallet.darksReady());
        this.blocked(all.filter((_, i) => plan[i].blocked), now);
        const targets = all.filter((_, i) => !plan[i].blocked).map((rp) => ({ rp, bat: plan[all.indexOf(rp)].kind }));
        if (!targets.length) { this.toast('🛡 모두 방어 중이라 밀리지 않습니다. (상점의 빠따로 깰 수 있어요)', true); return; }
        me.lastPushAt = now;
        this.batReport(this.net.pushMany(targets.map((t) => ({ uid: t.rp.uid, bat: t.bat })), dx, dy), targets.map((t) => ({ rp: t.rp, kind: t.bat })));
        for (const t of targets) this.toss.wave(me.x, me.y, Math.round(t.rp.x), Math.round(t.rp.y));
      } else {
        const target = this.playerAt(me.x + dx, me.y + dy);
        if (!target) { this.toast('앞에 밀 사람이 없습니다. 상대를 바라보고 붙어서 사용하세요.', true); return; }
        if (target.st.r) { this.toast('🎰 카지노 안에 있는 사람은 건드릴 수 없습니다.', true); return; }
        if (this.untouchable(target.st)) { this.toast('🎣 낚시 내기 중인 사람은 건드릴 수 없습니다.', true); return; }
        // 철벽 갑옷을 입은 상대는 안 밀린다: 보내지 않고 🛡 만 (쿨타임도 안 씀)
        // 다만 빠따가 있으면 하나 써서 방어를 깨고 민다 (2026-11-11)
        const guarded = guardedOf(target.st, 'push', serverNow());
        const bat = guarded ? this.wallet.nextBat() : 0; // 어둠의 빠따가 있으면 그것부터 (2)
        if (guarded && !bat) { this.blocked([target], now); this.toast(`🛡 ${target.st.n} 은(는) ${target.st.pa ? '철벽 갑옷을 입고 있어' : '펫이 지켜 줘서'} 밀리지 않습니다. (상점의 빠따로 깰 수 있어요)`, true); return; }
        me.lastPushAt = now;
        this.batReport(this.net.push(target.uid, dx, dy, bat), [{ rp: target, kind: bat }]);
      }
    }
    if (id === 14 && !this.pull(now)) return;
    me.pose = poseForEmote(id); me.poseAt = now; me.emoteId = id;
    this.markHeld(hold); this.net.emote(id, hold);
    if (id === 10 && !this.profile.own?.wave) sfx('push'); else if (id === 14) sfx('pull'); // 장풍·갈고리·말랑이 소리는 날아가는 그림(toss.ts)이 낸다
  }
  // 빠따를 쓴 결과를 한 줄로 알린다 (2026-11-20 고침). 전에는 보내자마자 "방어를 깼다"고 알렸다: 쓰기가 거부됐거나 상대 화면이 멈춰 있어 아무 일이 없었어도 그렇게 떴다.
  // 지금은 BAT_CHECK_MS 뒤에 상대의 접속 표시를 보고 정한다: 방어 깨짐(gb)이 켜졌으면 깨짐, 든든함(sd)이 줄었으면 든든함에 막힘, 둘 다 아니면 통하지 않음.
  // ok: 그 쓰기가 받아들여졌나 (Net 의 보내기 함수가 돌려준다). hits: 겨냥한 사람과 쓴 빠따 종류 (0 은 빠따 없이 보낸 사람)
  // wait: 닿을 때까지 걸리는 시간 (말랑이가 날아가는 시간)
  batReport(ok: Promise<boolean>, hits: { rp: RemotePlayer; kind: BatKind }[], wait = 0): void {
    const used = hits.filter((h) => h.kind).map((h) => ({ uid: h.rp.uid, sd: h.rp.st.sd || 0 }));
    if (!used.length) return;
    const dark = hits.every((h) => !h.kind || h.kind === 2);
    void ok.then((sent) => {
      if (this.stopped) return;
      if (!sent) { this.note(batResultText({ dark, failed: true, n: used.length, left: 0 })); return; }
      window.setTimeout(() => {
        if (this.stopped) return;
        const now = serverNow();
        let broke = 0, shielded = 0;
        for (const u of used) { const st = this.players.get(u.uid)?.st; if (st && (st.sd || 0) < u.sd) shielded++; else if (st && guardBrokenOf(st, now)) broke++; }
        this.note(batResultText({ dark, n: used.length, broke, shielded, left: dark ? this.wallet.darks : this.wallet.bats }));
      }, BAT_CHECK_MS + wait);
    });
  }
  // 끌기(R): 바로 앞사람을 내가 서 있던 칸으로 당기고 나는 한 칸 물러난다(뒤가 막혔으면 옆으로). 구석에 박힌 사람을 꺼내는 용도.
  // 앞 칸이 빈 의자이고 그 의자에 붙어 선 사람이 있으면 그 사람을 의자로 끌어 앉힌다 (나는 물러서지 않는다. 2026-12-22).
  // 앞에 아무도 없고 갈고리(상점 장비)가 있으면 앞 4칸 × 옆 4칸 안의 한 명을 무작위로 내 앞 칸까지 끌어온다 (그 칸이 빈 의자면 앉는다).
  // 밀치기와 쿨타임을 같이 쓰고, 철벽 갑옷을 입은 사람은 못 끈다. 끌려온 사람은 잠깐 스턴 (받는 쪽 net.ts 가 처리)
  private pull(now: number): boolean {
    const me = this.me;
    if (me.locked || me.moving) return false;
    const cd = PUSH_COOLDOWN_BY_TIER[pushTierOf(this.profile.own)] ?? PUSH_COOLDOWN_MS;
    if (now - me.lastPushAt < cd) { this.toast(`끌기는 ${Math.ceil((cd - (now - me.lastPushAt)) / 1000)}초 후에 가능합니다.`, true); return false; }
    const [dx, dy] = dirVec(me.dir);
    const myRoom = roomAt(this.map, me.x, me.y);
    const front = this.playerAt(me.x + dx, me.y + dy);
    if (front) {
      if (front.st.r) { this.toast('🎰 카지노 안에 있는 사람은 건드릴 수 없습니다.', true); return false; }
      if (this.untouchable(front.st)) { this.toast('🎣 낚시 내기 중인 사람은 건드릴 수 없습니다.', true); return false; }
      const guarded = guardedOf(front.st, 'push', serverNow());
      const bat = guarded ? this.wallet.nextBat() : 0; // 빠따가 있으면 하나 써서 방어를 깨고 끈다 (어둠의 빠따가 먼저)
      if (guarded && !bat) { this.blocked([front], now); this.toast(`🛡 ${front.st.n} 은(는) ${front.st.pa ? '철벽 갑옷을 입고 있어' : '펫이 지켜 줘서'} 끌리지 않습니다. (상점의 빠따로 깰 수 있어요)`, true); return false; }
      // 물러설 자리: 뒤 → 옆(두 방향). 방 안팎을 넘나들지는 않는다
      const back: [number, number][] = dx !== 0 ? [[me.x - dx, me.y], [me.x, me.y - 1], [me.x, me.y + 1]] : [[me.x, me.y - dy], [me.x - 1, me.y], [me.x + 1, me.y]];
      const spot = back.find(([x, y]) => this.canStep(x, y) && roomAt(this.map, x, y) === myRoom);
      if (!spot) { this.toast('물러설 자리가 없어 끌 수 없습니다.', true); return false; }
      me.lastPushAt = now;
      const ox = me.x, oy = me.y, uid = front.uid;
      // 내 걸음(점유 이동)이 서버에 반영된 뒤에 끌기를 보낸다: 상대가 내 옛 자리로 올 때 점유가 비어 있어야 한다
      this.startStep(spot[0], spot[1], undefined, { onDone: (ok) => { if (ok) this.batReport(this.net.pull(uid, ox, oy, false, bat), [{ rp: front, kind: bat }]); } });
      return true;
    }
    const fx = me.x + dx, fy = me.y + dy, chair = this.canSeat(fx, fy);
    // 의자에 붙어 선 사람: 이미 다른 의자에 앉아 있는 사람은 옮기지 않는다
    const beside = chair ? seatPullTiles(fx, fy, dx, dy).map(([x, y]) => this.playerAt(x, y)).filter((rp): rp is RemotePlayer => !!rp && !rp.st.si && !this.untouchable(rp.st)) : [];
    if (beside.length) {
      const rp = beside.find((p) => this.wallet.nextBat() > 0 || !guardedOf(p.st, 'push', serverNow()));
      if (!rp) { this.blocked(beside, now); this.toast('🛡 방어 중이라 끌리지 않습니다. (상점의 빠따로 깰 수 있어요)', true); return false; }
      const bat = guardedOf(rp.st, 'push', serverNow()) ? this.wallet.nextBat() : 0;
      me.lastPushAt = now;
      this.batReport(this.net.pull(rp.uid, fx, fy, false, bat), [{ rp, kind: bat }]);
      return true;
    }
    if (!this.profile.own?.hook) { this.toast('앞에 끌 사람이 없습니다. 상대를 바라보고 붙어서 사용하세요. (갈고리가 있으면 앞 4칸 안에서 끌어옵니다)', true); return false; }
    if ((!chair && !this.canStep(fx, fy)) || roomAt(this.map, fx, fy) !== myRoom) { this.toast('앞 칸이 막혀 있어 끌어올 수 없습니다.', true); return false; }
    const all: RemotePlayer[] = [];
    for (const [x, y] of frontTiles(me.x, me.y, dx, dy)) { const rp = this.playerAt(x, y); if (rp && !this.untouchable(rp.st) && !all.includes(rp)) all.push(rp); }
    if (!all.length) { this.toast('앞 4칸 안에 끌어올 사람이 없습니다. 상대 쪽을 바라보고 쓰세요.', true); return false; }
    // 방어 중인 사람은 빠따가 있을 때만 후보에 든다 (걸리면 빠따 하나를 써서 깨고 끌어온다)
    const hasBat = this.wallet.nextBat() > 0;
    const targets = all.filter((rp) => hasBat || !guardedOf(rp.st, 'push', serverNow()));
    if (!targets.length) { this.blocked(all, now); this.toast('🛡 모두 방어 중이라 끌리지 않습니다. (상점의 빠따로 깰 수 있어요)', true); return false; }
    const target = targets[Math.floor(Math.random() * targets.length)];
    const hookBat = guardedOf(target.st, 'push', serverNow()) ? this.wallet.nextBat() : 0;
    me.lastPushAt = now;
    this.batReport(this.net.pull(target.uid, fx, fy, true, hookBat), [{ rp: target, kind: hookBat }]);
    this.toss.hook(me.x, me.y, Math.round(target.x), Math.round(target.y));
    return true;
  }

  // ---------- 메뉴 ----------
  private onContext(cx: number, cy: number): void {
    const rect = this.engine.canvas.getBoundingClientRect();
    const [tx, ty] = this.engine.screenToTile(cx - rect.left, cy - rect.top);
    const rp = this.playerAt(tx, ty);
    if (rp) this.poke(rp.uid, cx, cy);
    else if (this.onMe(cx, cy)) this.poke(this.uid, cx, cy);
  }
  private onMe(cx: number, cy: number): boolean {
    const rect = this.engine.canvas.getBoundingClientRect(), [tx, ty] = this.engine.screenToTile(cx - rect.left, cy - rect.top);
    return tx === Math.round(this.me.dispX) && ty === Math.round(this.me.dispY);
  }
  // 화면 좌표 아래에 있는 다른 캐릭터 (모바일 톡 치기 메뉴)
  private playerAtScreen(cx: number, cy: number): string | null {
    const rect = this.engine.canvas.getBoundingClientRect();
    const [tx, ty] = this.engine.screenToTile(cx - rect.left, cy - rect.top);
    return this.playerAt(tx, ty)?.uid ?? null;
  }
  openPlayerMenu(uid: string, x: number, y: number): void {
    const nick = this.nickOf(uid);
    const items: MenuItem[] = [{ label: '💬 귓속말', onClick: () => this.hud.whisper({ uid, nick }) }];
    items.push({ label: '🎲 주사위 대결 신청', onClick: () => this.duel.openChallenge(uid, 'dice') });
    items.push({ label: '🎣 낚시 내기 신청', onClick: () => this.duel.openChallenge(uid, 'fish') });
    items.push({ label: '💰 와 주기', onClick: () => { void this.giveFlow(uid); } });
    items.push({ label: '🏡 집 구경 가기', onClick: () => void this.goHome(uid) });
    if (tvShare(this.players.get(uid)?.st.yt)) items.push({ label: '📱 보고 있는 영상 같이 보기', onClick: () => this.followTv(uid) }); // 마와폰으로 따로 보는 중인 사람 (2026-12-23)
    items.push({ label: 'ℹ 프로필 보기', onClick: () => this.showProfile(uid) });
    // 관리자: 구석에 숨어 자리 비운 사람을 광장(시작 지점)으로 보낸다. 상대 클라이언트가 players/{uid}/tp 를 보고 순간이동한다
    // 지금은 같은 맵에 있는 사람만 (좌표가 내 맵 기준이고, 규칙도 같은 맵만 허용)
    const rp = this.players.get(uid);
    if (this.isAdmin && rp && this.onMyMap(rp.st)) items.push({ label: '🏠 광장으로 보내기 (관리자)', danger: true, onClick: async () => {
      if (!(await confirmModal(`${nick} 을(를) 광장으로 보낼까요?`))) return;
      try { await this.net.sendTo(uid, this.map.spawn.x, this.map.spawn.y); this.toast(`🏠 ${nick} 을(를) 광장으로 보냈습니다.`); } catch { this.toast('보내지 못했습니다.', true); }
    } });
    // 관리자: 남의 작명 칭호의 글자를 지운다 (2026-11-27. 그 사람은 다시 지을 수 있다. 칭호 자체는 그대로 가진다)
    if (this.isAdmin && rp && rp.st.tt === CUSTOM_TITLE_ID && rp.st.ttn) items.push({ label: '✏ 작명 칭호 지우기 (관리자)', danger: true, onClick: async () => {
      if (!(await confirmModal(`${nick} 의 작명 칭호 “${cleanTitleName(rp.st.ttn)}” 을(를) 지울까요? 그 사람은 다시 지을 수 있습니다.`))) return;
      try { await this.net.clearTitleName(uid); this.toast(`✏ ${nick} 의 작명 칭호를 지웠습니다.`); } catch { this.toast('지우지 못했습니다.', true); }
    } });
    contextMenu(x, y, nick, items);
  }
  // 사람을 누른 메뉴 → 코인 주기 (2026-12-17, 저장소 주인 요청): 금액을 적고 → 한 번 묻고 → 준다. 하루 한도와 저장 방식은 shared/give.ts
  private async giveFlow(uid: string): Promise<void> {
    const nick = this.nickOf(uid), num = (n: number) => n.toLocaleString('ko-KR');
    const left = this.give.left();
    if (left < GIVE_MIN) { this.toast(giveFullText(), true); return; }
    this.input.releaseAll();
    const v = await promptModal(`💰 ${nick} 님에게 와 주기`, `얼마를 줄까요? (${num(GIVE_MIN)}와부터)\n가진 와: ${num(this.wallet.balance)}\n오늘 더 줄 수 있는 와: ${num(left)}`, '', 11, false, true);
    if (v === null || this.stopped) return;
    const n = parseGive(v), why = giveProblem(n, this.wallet.balance, this.give.left());
    if (n === null || why) { this.toast(why || '', true); return; }
    if (!(await confirmModal(giveAskText(nick, n), '주기')) || this.stopped) return;
    if (!this.players.has(uid)) { this.toast(`${nick} 님이 접속해 있지 않아서 주지 않았어요.`, true); return; }
    const r = await this.give.send(uid, nick, n);
    if (r === 'busy') return;
    const text = r === 'ok' ? gaveText(nick, n, this.give.left()) : '와를 주지 못했습니다. 와는 나가지 않았어요. 잠시 뒤에 다시 해 주세요.';
    this.toast(text, r !== 'ok');
    if (r === 'ok') this.chat.systemMessage(text); // 채팅창에도 남긴다: 얼마를 줬는지 나중에 볼 수 있게
  }
  // TAB 을 눌렀다(on)/뗐다 (2026-12-22, v103): 낚시 대회 중이면 점수판, 아니면 사용 설정 판을 켜고 끈다.
  // 폰의 🏁 버튼은 대회 중에만 보이고 점수판만 연다 (boardHold). 다른 창이 떠 있을 때는 새로 열지 않는다 (닫는 것은 된다)
  private tabKey(on: boolean): void {
    if (this.contest.active()) { this.usePanel?.close(); this.board?.hold(on); return; }
    if (!on) { this.board?.hold(false); return; }
    this.toggleUse();
  }
  // 사용 설정 판 켜고 끄기 (PC 는 TAB, 폰은 빠따 버튼을 길게). 다른 창이 떠 있으면 새로 열지 않는다
  private toggleUse(): void { if (this.usePanel && (this.usePanel.shown || !modalOpen())) this.usePanel.toggle(); }
  // 미니맵 (2026-12-29, v118): 광장에서만. 카지노 방 안 · 몰컴 모드 · 마피아 게임에 낀 동안에는 숨기고, 구경하는 사람에게는 참가자의 점을 뺀다
  private miniView(): MiniView | null {
    if (this.mapId !== MAIN_MAP_ID || this.me.roomId || this.tvBlocked() || stealthOn()) return null;
    const others = [...this.players.values()].filter((rp) => rp.uid !== this.uid && this.onMyMap(rp.st) && !this.inMafia(rp.uid)).map((rp) => ({ x: rp.x, y: rp.y }));
    return { map: this.mainMap, me: { x: this.me.dispX, y: this.me.dispY }, others, spots: this.dig.spots, dug: this.dig.dug, goal: this.first.goal };
  }
  // M 키: 계속 보기를 켜고 끈다. 지금 안 보이는 곳이면 까닭을 알린다
  private toggleMinimap(): void {
    if (!this.minimap || stealthOn()) return;
    const mode = this.minimap.toggle();
    const why = this.tvBlocked() ? ' (마피아 게임 중에는 안 보여요)' : this.mapId !== MAIN_MAP_ID ? ' (광장에서만 보여요)' : '';
    this.toast(mode === 'on' ? `🗺 미니맵을 계속 켜 둬요.${why}` : mode === 'walk' ? '🗺 미니맵은 걸을 때만 보여요.' : '🗺 미니맵을 껐어요.');
  }
  // 쓸 빠따 바꾸기 (2026-12-22, v104): 폰의 빠따 버튼을 짧게 · PC 의 B 키. 빠따 → 어둠의 빠따 → 안 쓰기 (다 떨어진 종류는 건너뛴다)
  private batBusy = false;
  private async cycleBat(): Promise<void> {
    const w = this.wallet;
    if (!w.bats && !w.darks) { if (this.hud.mobile) this.toggleUse(); else this.note('🏏 가진 빠따가 없어요. 상점의 용품 탭에서 살 수 있어요.'); return; } // 폰에서 미끼만 가진 사람: 그 버튼은 사용 설정 판을 연다
    if (this.batBusy) return; // 지갑 쓰기가 가는 중
    this.batBusy = true;
    try {
      const m = await w.cycleBat();
      if (m) this.note(batModeText(m, m === 'dark' ? w.darks : w.bats)); else this.toast('빠따를 바꾸지 못했어요. 잠시 뒤에 다시 해 주세요.', true);
    } finally { this.batBusy = false; }
  }

  openMyMenu(x: number, y: number): void {
    // 순서는 저장소 주인이 정했다 (2026-12-21 밤). 상황에 따라서만 뜨는 줄은 제 짝 바로 아래에 둔다: 방명록은 내 집 아래, 모닥불 끄기는 피우기 자리. 로그아웃은 설정 창으로 옮겼다
    const items: MenuItem[] = [
      { label: '👤 내 프로필 · 꾸미기', onClick: () => this.showProfile(this.uid) },
      { label: `✏ 닉네임 변경${this.wallet.owns(NICK_TICKET.id) ? ' (🎟 교환권 있음)' : ''}`, onClick: () => this.changeNickFlow() },
      { label: `🎨 외모 변경${this.wallet.owns(AVATAR_TICKET.id) ? ' (🎟 교환권 있음)' : ''}`, onClick: () => this.changeAvatarFlow() },
      { label: this.bday.menuText(), onClick: () => openMyBday(this) },
      { label: '📖 도감 · 내 기록', onClick: () => this.openFishBook() },
      { label: `🏅 업적 수첩 (${this.ach.count()} / ${ACH_TOTAL})`, onClick: () => openAchievements(this) },
      { label: '🛍 상점', onClick: () => this.openShop() },
      { label: '📈 거래소', onClick: () => this.openStock() },
      { label: this.home.tier ? `🏠 내 집 (${homeTier(this.home.tier)?.name})` : '🏠 내 집 짓기', onClick: () => openHome(this) },
      ...(isHomeMapId(this.mapId) ? [{ label: homeOwnerOf(this.mapId) === this.uid ? '📖 내 집 방명록' : '📖 이 집 방명록 쓰기', onClick: () => openGuestbook(this, homeOwnerOf(this.mapId)) }] : []),
      { label: this.wallet.rouletteDoneToday() ? '🎰 오늘의 룰렛 (돌렸음)' : '🎰 오늘의 룰렛', onClick: () => this.openRoulette() },
      { label: '🗺 오늘의 보물 지도', onClick: () => { if (this.mapId !== MAIN_MAP_ID) { this.toast('보물 지도는 광장 맵에서만 볼 수 있어요.', true); return; } openDigMap(this.mainMap, this.dig.spots, this.dig.dug, { x: this.me.x, y: this.me.y }); } },
      { label: this.mafia.game ? (this.mafia.game.st === 'lobby' ? '🕵 마피아 (모집 중!)' : '🕵 마피아 (진행 중)') : '🕵 마피아 모집', onClick: () => openMafiaLobby(this) },
      ...(this.campfire.burningMine() ? [{ label: '🔥 내 모닥불 끄기', onClick: async () => { const ok = await this.campfire.putOut(); this.toast(ok ? '모닥불을 껐어요.' : '끄지 못했습니다.', !ok); } }]
        : this.campfire.owns() ? [{ label: `🔥 모닥불 피우기 (나무 ${CAMPFIRE_WOOD}개)`, onClick: () => { void this.lightCampfire(); } }] : []),
      { label: '📷 사진 찍기', onClick: () => { void this.photoFlow(); } },
      { label: '🏠 리스폰 (시작 지점으로)', onClick: () => this.respawnFlow() },
      { label: '⚙ 설정', onClick: () => this.openSettingsWin() },
    ];
    contextMenu(x, y, `${this.profile.nick} (나)`, items);
  }
  // 내 메뉴 → 사진 찍기 (2026-12-07, v83, 저장소 주인 요청): 3초를 세고 지금 게임 화면을 찍어 날짜를 넣는다 (game/photo.ts).
  // 이 화면에서만 일어나는 일이다: 서버로 가는 것이 없고, 남에게는 아무것도 보이지 않는다. 위쪽 버튼·채팅창은 캔버스 밖이라 사진에 안 들어간다
  private photoBusy = false;
  private photoHide = false;
  async photoFlow(): Promise<void> {
    if (this.photoBusy || this.stopped) return;
    this.photoBusy = true;
    try {
      for (let n = PHOTO_COUNT_FROM; n >= 1; n--) {
        banner(`${n}`, '📷 곧 사진을 찍어요', PHOTO_COUNT_MS - 100);
        sfx('tick');
        await new Promise((r) => window.setTimeout(r, PHOTO_COUNT_MS));
        if (this.stopped) return;
      }
      this.photoHide = true;
      this.tick(0, performance.now()); // 지금 모습으로 한 번 그린다 (화면 갱신을 기다리지 않는다: 창이 가려져 있어도 찍힌다)
      const at = serverNow();
      const shot = shootPhoto(this.engine.canvas, at);
      this.photoHide = false;
      photoFlash();
      sfx('shutter');
      this.events.emit('ach', 'photoShot'); // 업적 수첩: 찰칵 (2026-12-14)
      this.events.emit('did', 'photo', 1);
      await showPhoto(shot, at);
    } catch { this.toast('사진을 찍지 못했습니다.', true); } finally { this.photoHide = false; this.photoBusy = false; }
  }
  // 내 메뉴 → 모닥불 피우기 (2026-11-20): 키트를 가진 사람이 바깥에서 자기 앞 칸에. 나무가 든다
  private async lightCampfire(): Promise<void> {
    if (this.mafia.isGhost(this.uid)) { this.toast('👻 유령은 게임이 끝날 때까지 모닥불을 피울 수 없어요.', true); return; } // 유령은 안 보여도 불은 산 사람에게 보인다: 자리로 마피아를 알려 줄 수 있다 (2026-12-30)
    const wood = this.home.wood;
    const r = await this.campfire.light(wood, this.outdoors());
    const msg: Record<string, string> = { ok: '🔥 모닥불을 피웠어요. 10분 동안 타요.', noitem: '모닥불 키트가 있어야 해요. (상점 → 장비)', nowood: `나무가 ${CAMPFIRE_WOOD}개 있어야 해요. (지금 ${wood}개. 나무를 보고 F 로 캘 수 있어요)`, indoor: '모닥불은 바깥에서만 피울 수 있어요.', blocked: '바로 앞 칸이 비어 있어야 해요. (물·벽·사람·다른 불이 없는 칸)', have: '내 모닥불이 이미 타고 있어요.', fail: '피우지 못했습니다.' };
    this.toast(msg[r], r !== 'ok');
    if (r === 'ok') { sfx('on'); this.events.emit('ach', 'campfire'); } // 업적 수첩: 모닥불 (2026-12-14)
  }
  // 내 메뉴 → 리스폰: 구석에서 다른 사람이 길을 막아 갇혔을 때 시작 지점으로 순간이동. 낚시 중이면 취소, 방에 있으면 나간다
  private async respawnFlow(): Promise<void> {
    if (!(await confirmModal('시작 지점으로 돌아갈까요?'))) return;
    const me = this.me;
    if (me.locked || this.kicking) { this.toast('지금은 이동할 수 없습니다.', true); return; }
    this.leaveForTeleport();
    await this.teleportTo(this.map.spawn.x, this.map.spawn.y);
    this.toast('🏠 시작 지점으로 돌아왔습니다.');
  }
  private async changeNickFlow(): Promise<void> {
    // 변경 요금 (2026-11-17): 바뀐 뒤에 낸다 (이미 있는 닉네임이라 실패했을 때 돈만 나가지 않게). 모자라면 시작하지 않는다
    // 선물받은 교환권이 있으면 요금 대신 그것을 쓴다 (2026-11-17)
    const ticket = this.wallet.owns(NICK_TICKET.id);
    const fee = ticket ? 0 : priceOf(NICK_FEE, this.config.prices);
    const n = await promptModal(ticket ? '닉네임 변경 (🎟 교환권 사용)' : fee > 0 ? `닉네임 변경 (${fmtCoins(fee)})` : '닉네임 변경', '새 닉네임 (2~12자, 공백 없이)', this.profile.nick, 12);
    if (n === null || n.trim() === this.profile.nick) return;
    if (this.wallet.balance < fee) { this.toast(`와가 모자랍니다. 닉네임 변경은 ${fmtCoins(fee)} 입니다.`, true); return; }
    try {
      const nn = await changeNick(this.uid, this.profile.nick, n, true);
      this.profile.nick = nn;
      if (ticket) await this.wallet.useTicket(NICK_TICKET.id); else if (fee > 0) await this.wallet.payFee(NICK_FEE.id, fee);
      this.toast(`닉네임이 '${nn}'(으)로 바뀌었습니다.${ticket ? ' (🎟 교환권 사용)' : fee > 0 ? ` (-${fmtCoins(fee)})` : ''}`);
    } catch (e) { this.toast((e as Error).message, true); }
  }
  // T / 모바일 🧸: 말랑이 던지기 (던지는 동작은 이모트 12 로 남들에게도 보인다)
  throwToss(): void { if (!this.switching && this.toss.throwAt()) this.doEmote(12); }
  // 선물을 받았으면(users/{uid}/gift 가 새로 바뀜) 한 번 알린다. 본 것은 브라우저에 기억해, 접속해 있지 않을 때 받은 것도 다음에 들어오면 뜬다
  private giftSeen = -1;
  private checkGiftMark(): void {
    const g = this.profile.gift;
    if (!g || typeof g.at !== 'number' || typeof g.i !== 'string') return;
    const key = `mv-gift-item-${this.uid}`;
    if (this.giftSeen < 0) { this.giftSeen = 0; try { this.giftSeen = Number(localStorage.getItem(key)) || 0; } catch { /* ignore */ } }
    if (g.at <= this.giftSeen) return;
    this.giftSeen = g.at;
    try { localStorage.setItem(key, String(g.at)); } catch { /* ignore */ }
    const it = itemById(g.i);
    const text = `🎁 ${g.fn || '누군가'} 님이 ${it ? `${it.icon} ${it.name}` : g.i}을(를) 선물했어요!${g.m ? ` “${g.m}”` : ''} ${it?.kind === 'ticket' ? '(내 메뉴의 외모·닉네임 변경에서 쓸 수 있어요)' : '(상점에서 착용)'}`;
    this.toast(text);
    this.events.emit('log', { channel: 'notice', from: '', text, ts: g.at });
  }
  openFishBook(): void { openFishBook({ uid: this.uid, nick: this.profile.nick, contest: this.contest, catchLog: this.catchLog }); }
  openRoulette(bonus = false): void { // bonus: 미션으로 모아 둔 룰렛 (2026-12-30)
    this.input.releaseAll();
    openRoulette({ uid: this.uid, nick: this.profile.nick, wallet: this.wallet, toast: (m, e) => this.toast(m, e), log: (t) => this.chat.systemMessage(t), stat: (k) => this.net.stat(k) },
      bonus ? { left: () => this.missions.state().spins, roll: () => this.missions.spin(), hold: (on) => this.holdCoins(on) } : undefined);
  }
  openMissions(): void { this.input.releaseAll(); openMissions({ missions: this.missions, spin: () => this.openRoulette(true) }); }
  // ---- 유튜브 화면 켜고 끄기 (2026-11-24, 사용자 요청): Y 키 · 폰의 📺 버튼 · 창의 닫기 단추 ----
  // 클럽 안에서는 누구나, 밖에서는 마와폰을 가진 사람만 본다. 켜 둔 동안에는 노래가 나오면 창이 뜨고, 끄면 다시 켤 때까지 뜨지 않는다
  private tvUsable(): boolean { return this.mapId === CLUB_MAP_ID || this.wallet.owns(MAWAPHONE_ID); }
  private tvBlocked(): boolean { return this.mafia.active && this.mafia.isParticipant(this.uid); } // 마피아 게임에 낀 동안에는 못 본다 (같이 보는 화면이 딴짓과 단서가 된다)
  syncTv(): void {
    if (this.stopped) return; // 나간 게임은 창을 다시 띄우지도, 구독을 다시 걸지도 않는다 (나가는 중에 DJ·마피아 쪽이 "바뀌었다"고 알려 온다)
    const usable = this.tvUsable(), want = !this.tvOff && usable && !this.tvBlocked() && !stealthOn();
    const club = this.phone.mode === 'club'; // 아니면 마와폰으로 따로 보거나 다른 사람 영상을 같이 보는 중이다
    this.phone.setOn(want && !club, want && club);
    this.dj.setActive(this.mapId === CLUB_MAP_ID || (want && club) || this.phoneOpen); // 클럽 안에서는 창을 꺼 두어도 구독한다 (DJ 기계의 예약 창, 다음 곡 넘기기)
    this.djPanel?.set(!want ? null : club ? this.dj.state && { kind: 'club', ...this.dj.state } : this.phone.state());
    this.hud?.setTvBtn(usable);
    if (this.tvAsk && (!club || this.dj.loaded)) {
      this.tvAsk = false;
      if (want && club && !this.dj.state) { this.toast('📺 지금 나오는 노래가 없어요.'); if (this.dj.canReserve()) { this.input.releaseAll(); this.openDj(); } }
      else if (want && club && this.wallet.owns(MAWAPHONE_ID)) this.phone.hint();
    }
  }
  setTvOff(off: boolean): void {
    this.tvOff = off;
    if (this.phone.mode === 'club') try { localStorage.setItem('mv-tv-off', off ? '1' : '0'); } catch { /* ignore */ } // 기억하는 것은 클럽 방송을 켜고 끈 것뿐이다 (따로 보기는 다시 접속하면 없다)
    this.syncTv();
  }
  private closeTv(): void {
    this.setTvOff(true);
    const key = this.hud.mobile ? '📺 버튼으로' : 'Y 키로';
    this.toast(this.phone.mode === 'own' ? `📺 영상을 멈추고 화면을 껐어요. ${key} 켜면 보던 데부터 이어져요.` : `📺 유튜브 화면을 껐어요. ${key} 다시 켤 수 있어요.`);
  }
  get tvShown(): boolean { return !!this.djPanel?.shown; } // 유튜브 화면이 떠 있나
  // 지금 유튜브 화면을 띄울 수 없는 까닭 (띄울 수 있으면 null)
  tvDenied(): string | null { return this.tvBlocked() ? '🕵 마피아 게임 중에는 유튜브 화면을 켤 수 없어요.' : stealthOn() ? '몰컴 모드에서는 유튜브 화면을 띄우지 않아요.' : null; }
  // 다른 사람이 마와폰으로 보는 영상을 같이 본다 (캐릭터 메뉴. 마와폰 창의 "다른 사람 영상"과 같다)
  private followTv(uid: string): void {
    const no = this.wallet.owns(MAWAPHONE_ID) ? this.tvDenied() : '📱 마와폰이 있으면 같이 볼 수 있어요. 상점의 장비 탭에 있어요.';
    if (no) this.toast(no, true); else this.phone.follow(uid);
  }
  toggleTv(): void {
    if (!this.tvUsable()) { this.toast('📱 마와폰이 있으면 어디서나 유튜브를 볼 수 있어요. 상점의 장비 탭에 있어요.', true); return; }
    if (this.tvBlocked()) { this.toast('🕵 마피아 게임 중에는 유튜브 화면을 켤 수 없어요.', true); return; }
    if (this.djPanel?.shown) { this.closeTv(); return; }
    this.tvAsk = true;
    this.setTvOff(false);
  }
  // 마와폰 창 (2026-12-23): 다 같이 보기(지금 곡과 예약) · 따로 보기 · 다른 사람 영상. 마와폰이 없으면 노래 예약만 있다 (phoneui.ts). 열어 둔 동안에는 클럽 방송을 구독한다 (예약 목록이 보여야 한다)
  // first: 처음 보일 탭 (안 주면 지금 보고 있는 것. DJ 기계 앞의 F 는 늘 예약이다)
  private phoneOpen = false;
  private openDj(first: TvMode = this.phone.mode): void {
    if (modalOpen()) return; // 다른 창 위에 또 열지 않는다 (예약 창을 띄워 둔 채 Y 를 누르면 하나 더 떴다)
    this.phoneOpen = true;
    this.syncTv();
    openPhone(this, first, () => { this.phoneOpen = false; this.syncTv(); });
  }
  // 지금 접속해 있지 않을 수도 있는 사람의 닉네임: 나·접속해 있는 사람은 가진 값으로, 그 밖은 프로필에서 한 번 읽는다 (없는 사람이면 null)
  async nickNow(uid: string): Promise<string | null> {
    const on = uid === this.uid ? this.profile.nick : this.players.get(uid)?.st.n;
    if (on) return on;
    const n = (await get(ref(db, `users/${uid}/nick`))).val();
    return typeof n === 'string' ? n : null;
  }
  // 거래소 (2026-11-19, 건의 반영): 내 메뉴에서 연다
  openStock(): void {
    this.input.releaseAll();
    openStock({
      stock: this.stock, uid: this.uid, balance: () => this.wallet.balance, toast: (m, e) => this.toast(m, e), onWallet: (fn) => this.wallet.listen(fn),
      nickOf: (uid) => this.nickNow(uid), // 손익 순위의 닉네임 (판이 닉네임을 기억해 둔다)
      // 시세 창 (2026-11-30): 마와폰이 있으면 거래소 판 아래의 단추로 켜고 끈다
      mini: { owns: () => this.wallet.owns(MAWAPHONE_ID), on: () => !!this.stockMini?.wanted, toggle: () => { this.stockMini?.toggle(); if (this.stockMini?.wanted && this.tvBlocked()) this.toast('🕵 마피아 게임이 끝나면 시세 창이 떠요.'); } },
    });
  }
  openShop(): void {
    this.input.releaseAll();
    openShop({
      uid: this.uid, profile: this.profile, wallet: this.wallet, config: this.config, toast: (m, e) => this.toast(m, e),
      onlineList: () => [...this.players.values()].map((p) => ({ uid: p.uid, nick: p.st.n })),
      previewFx: (id) => this.previewFx(id),
      kick: { on: () => this.kickOn, set: (on) => this.setKick(on), points: () => this.farm.points },
      sell: this.sell,
      watch: (f) => { const a = this.home.listen(f), b = this.fishTitle.listen(f), c = this.mega.listen(f); return () => { a(); b(); c(); }; },
      mega: this.mega,
      fishTitle: this.fishTitle, kingNick: async () => (this.fishTitle.king ? this.nickNow(this.fishTitle.king.u) : null),
      namePet: (id) => { void this.petNameFlow(id); },
      petTending: (id) => this.farm.tending().has(id),
      nameTitle: () => { void this.titleNameFlow(); },
      // 달성 칭호의 조건 (2026-11-25): 내 도감의 마릿수를 더한다. 칭호 탭을 처음 열 때 한 번 읽는다
      catchTotals: async () => {
        const sum = async (path: string): Promise<number> => Object.values(((await get(ref(db, path))).val() as Record<string, { c?: number }> | null) || {}).reduce((s, e) => s + (e?.c || 0), 0);
        const [fish, bug] = await Promise.all([sum(`fish/book/${this.uid}`), sum(`bug/book/${this.uid}`)]);
        return { fish, bug, ach: this.ach.count(), wood: this.home.woodTotal };
      },
      // 선물 받을 사람을 아이디로 찾기: ids/{키} → uid → 닉네임
      lookupId: async (id) => {
        const uid = (await get(ref(db, `ids/${idPathKey(id)}`))).val();
        if (typeof uid !== 'string') return null;
        const nick = (await get(ref(db, `users/${uid}/nick`))).val();
        return typeof nick === 'string' ? { uid, nick } : null;
      },
    });
  }
  // 위쪽 코인 표시를 지금 글자로 붙잡아 두거나(on) 푼다. 붙잡은 동안에는 지갑이 바뀌어도 표시가 그대로다 (가장 길게 15초)
  holdCoins(on: boolean): void {
    if (on) { this.coinHold = null; this.coinHold = { text: this.coinText(), until: performance.now() + 15000 }; return; }
    if (!this.coinHold) return;
    this.coinHold = null;
    const t = this.coinText(); this.lastCoinText = t; this.hud.setCoins(t);
  }
  private coinText(): string {
    if (this.coinHold) { if (performance.now() < this.coinHold.until) return this.coinHold.text; this.coinHold = null; }
    const a = this.contest.active();
    // 금광에 있는 동안은 금덩이 개수도 같이 보인다
    return fmtCoins(this.wallet.balance) + (this.mapId === GOLD_MINE_MAP_ID ? ` · ${fmtGold(this.wallet.gold)}` : '') + (this.wallet.autoReelActive() ? ` · 🤖 ${this.wallet.autoReelLeftText()}` : '') + (this.wallet.autoBugActive() ? ` · 🥅 ${this.wallet.autoBugLeftText()}` : '') + (a ? ` · 🏁 ${fmtLeft(a.end - serverNow())}` : '');
  }
  private changeAvatarFlow(): void {
    let sel = this.profile.avatar;
    const ticket = this.wallet.owns(AVATAR_TICKET.id); // 선물받은 교환권이 있으면 요금 대신 그것을 쓴다
    const fee = ticket ? 0 : priceOf(AVATAR_FEE, this.config.prices); // 변경 요금 (2026-11-17). 같은 외모를 그대로 두면 안 낸다
    const body = avatarPicker(sel, (id) => { sel = id; });
    modal(ticket ? '외모 변경 (🎟 교환권 사용)' : fee > 0 ? `외모 변경 (${fmtCoins(fee)})` : '외모 변경', body, [
      { label: '취소', onClick: () => {} },
      { label: ticket ? '적용 (🎟 교환권 사용)' : fee > 0 ? `적용 (${fmtCoins(fee)})` : '적용', primary: true, onClick: () => { // 누르는 단추에 값을 적는다 (2026-11-18: 값이 드는 줄 모르고 누른다는 말이 있었다)
        if (sel === this.profile.avatar) return;
        if (this.wallet.balance < fee) { this.toast(`와가 모자랍니다. 외모 변경은 ${fmtCoins(fee)} 입니다.`, true); return; }
        this.profile.avatar = sel; this.net.setAvatar(sel);
        if (ticket) void this.wallet.useTicket(AVATAR_TICKET.id); else if (fee > 0) void this.wallet.payFee(AVATAR_FEE.id, fee);
        this.toast(`외모를 바꿨습니다.${ticket ? ' (🎟 교환권 사용)' : fee > 0 ? ` (-${fmtCoins(fee)})` : ''}`);
      } },
    ]);
  }
  private async changePasswordFlow(): Promise<void> {
    const cur = await promptModal('비밀번호 변경', '현재 비밀번호', '', 100, true);
    if (cur === null) return;
    const nw = await promptModal('비밀번호 변경', '새 비밀번호', '', 100, true);
    if (nw === null) return;
    try { await changePassword(this.profile.id, cur, nw); this.toast('비밀번호를 변경했습니다.'); } catch (e) { this.toast((e as Error).message, true); }
  }
  // 내 메뉴 → 회원 탈퇴: 비밀번호를 다시 확인한 뒤 내 정보와 로그인 계정을 바로 지운다 (되돌릴 수 없다)
  private async withdrawFlow(): Promise<void> {
    if (!(await confirmModal('정말 탈퇴할까요? 계정과 개인정보, 와·도감이 바로 삭제되고 되돌릴 수 없습니다.', '탈퇴'))) return;
    const pw = await promptModal('회원 탈퇴', '비밀번호', '', 100, true);
    if (pw === null) return;
    let msg = '탈퇴가 완료되었습니다. 이용해 주셔서 감사합니다.';
    try {
      // 비밀번호가 맞으면 먼저 게임에서 나가고(접속 표시·자리 정리) 그다음 내 정보와 계정을 지운다
      await withdraw(this.uid, this.profile, pw, () => this.stop());
    } catch (e) {
      if (!this.stopped) { this.toast((e as Error).message || '탈퇴하지 못했습니다.', true); return; } // 비밀번호가 틀렸다: 게임은 그대로
      msg = (e as Error).message || '탈퇴하지 못했습니다.';
    }
    await logout().catch(() => {});
    this.events.emit('logout', msg);
  }
  // 펫 이름 짓기 (2026-11-20 건의): 상점의 펫 카드에서. 지을 때마다 요금, 이름을 없애는 것은 무료. 바뀐 뒤에 낸다 (실패했을 때 돈만 나가지 않게)
  private async petNameFlow(petId: string): Promise<void> {
    const it = itemById(petId);
    if (!it || !this.wallet.owns(petId)) return;
    const cur = this.wallet.petName(petId), fee = priceOf(PET_NAME_FEE, this.config.prices);
    const v = await promptModal(`✏ ${it.icon} ${it.name} 이름${fee > 0 ? ` (${fmtCoins(fee)})` : ''}`, `이름 (${PET_NAME_MAX}자까지. 비우면 이름을 없애요)`, cur, PET_NAME_MAX);
    if (v === null) return;
    const name = cleanPetName(v);
    if (name === cur) return;
    if (name && this.wallet.balance < fee) { this.toast(`와가 모자랍니다. 펫 이름 짓기는 ${fmtCoins(fee)} 입니다.`, true); return; }
    if (!(await this.wallet.setPetName(petId, name || null))) { this.toast('이름을 바꾸지 못했습니다.', true); return; }
    if (name && fee > 0) await this.wallet.payFee(PET_NAME_FEE.id, fee);
    this.toast(name ? `${it.icon} 이제 이름은 “${name}”!${fee > 0 ? ` (-${fmtCoins(fee)})` : ''}` : `${it.icon} 이름을 없앴어요.`);
  }
  // 작명 칭호의 글자 짓기 (2026-11-27): 상점의 작명 칭호 카드에서 (산 직후에도 바로 뜬다). 처음 짓는 것은 무료, 다시 바꿀 때마다 요금.
  // 바뀐 뒤에 낸다 (실패했을 때 돈만 나가지 않게: 닉네임·펫 이름과 같다). 틀리게 지으면 고치는 데 요금이 드니 지을 때도 한 번 묻는다
  private async titleNameFlow(): Promise<void> {
    if (!this.wallet.owns(CUSTOM_TITLE_ID)) return;
    const cur = this.wallet.titleName(), fee = cur ? priceOf(TITLE_NAME_FEE, this.config.prices) : 0;
    // 안 되는 글자면 까닭을 알리고 적던 글자 그대로 다시 묻는다 (창이 닫혀 상점부터 다시 열지 않게)
    let name = '', draft = cur;
    for (;;) {
      const v = await promptModal(cur ? `✏ 작명 칭호 바꾸기${fee > 0 ? ` (${fmtCoins(fee)})` : ''}` : '✏ 작명 칭호 짓기', `칭호 글자 (${TITLE_NAME_MAX}자까지. 이모지는 쓸 수 없어요)`, draft, TITLE_NAME_MAX);
      if (v === null || this.stopped) return;
      const err = titleNameError(v);
      if (!err) { name = cleanTitleName(v); break; }
      this.toast(err, true);
      draft = v;
    }
    if (name === cur) return;
    if (fee > 0 && this.wallet.balance < fee) { this.toast(`와가 모자랍니다. 작명 칭호의 글자를 바꾸는 데는 ${fmtCoins(fee)} 이 듭니다.`, true); return; }
    const next = fmtCoins(priceOf(TITLE_NAME_FEE, this.config.prices));
    if (!(await confirmModal(cur ? `칭호를 “${name}”(으)로 바꿀까요? ${fmtCoins(fee)} 이 듭니다.` : `칭호를 “${name}”(으)로 지을까요? 다음에 바꿀 때는 ${next} 이 듭니다.`))) return;
    if (!(await this.wallet.setTitleName(name))) { this.toast('칭호를 짓지 못했습니다. 잠시 후 다시 시도하세요.', true); return; }
    if (fee > 0) await this.wallet.payFee(TITLE_NAME_FEE.id, fee);
    this.toast(`✏ 이제 칭호는 “${name}”!${fee > 0 ? ` (-${fmtCoins(fee)})` : ''}`);
  }
  // 프로필 카드 (2026-12-14, v90. game/cardui.ts · shared/card.ts). 남의 캐릭터를 눌러 열거나 내 메뉴에서 내 것을 연다
  private showProfile(uid: string): void { void openProfile(this, uid); }
  gone(): boolean { return this.stopped; } // 게임에서 나갔다 (기다렸다가 창을 띄우는 쪽이 본다)
  // 지금 남에게 보일 내 카드를 접속 표시에 싣는 글자로 (전부 기본이면 빈 글자)
  cardNow(): string { return encodeCard(cardOf(this.profile.card, this.profile.ach, this.profile.own)); }
  // 내 카드에 고른 것을 저장한다: 내 프로필에 적고(주인만 읽는다) 접속 표시의 한 줄을 고친다
  async saveCard(pick: CardPick): Promise<boolean> {
    try { await set(ref(db, `users/${this.uid}/card`), pick); } catch (e) { console.warn('프로필 카드 저장 실패', e); return false; }
    this.profile.card = pick; // 구독으로 돌아오기 전에 바로 쓴다
    this.net.syncCard();
    return true;
  }

  // ---------- 종료 ----------
  private async stop(replaced = false): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.input.dispose(); // 나간 게임은 키 입력을 받지 않는다 (2026-11-24 밤: 안 끊으면 새로고침 없이 다시 들어온 뒤에도 옛 게임이 F·Y 에 반응했다. input.ts dispose)
    stopSound();
    this.stealthPanel?.dispose(); this.stealthPanel = null; document.body.classList.remove('stealth');
    clearInterval(this.bgTimer); document.removeEventListener('click', this.onUiClick, true);
    this.snowfight.reset();
    clearInterval(this.hoursTimer); this.hoursUnsub?.(); this.hoursUnsub = null;
    this.derbyLeave();
    this.engine.stop();
    this.first.stop(); this.firstCard?.dispose(); this.firstCard = null; this.missions.stop(); this.ach.stop(); this.fishTitle.stop(); this.mega.stop(); this.bday.stop(); hushVoices(); this.phone.stop(); this.chat.stop(); this.roomMgr.stop(); this.fishing.stop(); this.home.stop(); this.farm.stop(); this.christmas?.stop(); this.trees.stop(); this.campfire?.stop(); this.snowmen?.stop(); this.wallet.stop(); this.give.stop(); this.stock.stop(); this.dj.stop(); this.offWindows?.(); this.offWindows = null; this.djPanel?.close(); this.board?.dispose(); this.usePanel?.close(); this.minimap?.dispose(); this.stockMini?.dispose(); this.contest.stop(); this.weekTop.stop(); this.snowPenalty.stop(); this.bugs.stop(); this.dig.stop(); this.duel.stop(); this.slotPanel.hide(); this.pokerPanel.hide(); this.drawPanel.hide(); this.mafia.stop(); this.mafiaHud.clear(); this.rouletteUnsub?.();
    if (this.me.roomId && !replaced) await this.roomMgr.leave(this.me.roomId).catch(() => {});
    await this.net.leave(replaced);
    document.body.classList.remove('mobile');
  }
  async forceLogout(reason: string, replaced = false): Promise<void> {
    if (this.stopped) return;
    await this.stop(replaced);
    // 세션 교체는 같은 계정이 계속 쓰는 중이므로 Auth 로그아웃은 하지 않음 (같은 브라우저의 새 탭을 끊지 않기 위해)
    if (!replaced) await logout().catch(() => {});
    this.events.emit('logout', reason);
  }
  async logoutFlow(): Promise<void> {
    if (!(await confirmModal('로그아웃 할까요?'))) return;
    await this.forceLogout('');
  }
  async exitToMenu(): Promise<void> {
    await this.stop();
    this.events.emit('logout', '');
  }
}
