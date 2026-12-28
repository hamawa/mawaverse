// 클럽 DJ 화면 (2026-11-19): 클럽 벽 쪽(화면 오른쪽 위)에 작게 붙는 유튜브 플레이어.
// - 모두가 같은 지점을 듣게 튼 서버 시각(at)에 맞춰 감는다. 3초 넘게 어긋나면 다시 맞춘다 (광고가 끼면 그 사람만 잠깐 늦는다)
// - 게임 소리(🔇/🔊)와 음악 음량을 따른다: 소리를 꺼 두면 영상만 소리 없이 나온다
// - 유튜브 약관(개발자 정책): 화면에 보이지 않는 플레이어로 재생하는 기능을 두면 안 된다. 그래서 창은 닫으면 재생이 멈추고(다시 켜면 지금 지점부터 이어진다),
//   끌어 옮겨도 영상의 절반은 화면 안에 남는다. 덜 가리고 싶으면 최소화한다
// - 플레이어 크기는 200×200 이상이어야 한다 (약관). 쿠키를 덜 쓰는 주소(youtube-nocookie.com)로 싣는다
// - 아이폰은 자동 재생이 안 돼서 영상을 한 번 눌러야 한다 (안내를 띄운다)
// 2026-11-20 (사용자 요청):
// - 제목 줄을 잡고 끌어 옮기고, 오른쪽 아래 손잡이를 끌어 크기를 바꾼다 (16:9 를 지킨다. 가장 작게는 200×200). 전체 화면 단추(지원하는 브라우저만).
//   자리와 크기는 어디에도 적지 않는다: 다시 접속하면 처음 자리로 돌아온다 (화면 밖으로 끌려 나갔을 때를 대비. 끌 때도 화면 안에 가둔다)
// - 영상이 끝나면 스스로 꺼진다 (2026-11-20 밤부터: 클럽에 있는 아무 화면이 다음 예약으로 넘긴다. game/dj.ts). 전에는 끝난 영상에 재생을 다시 걸어 첫 부분이 0.5초씩 되풀이됐다:
//   끝난 플레이어(상태 0)에 playVideo 를 부르면 처음부터 다시 틀고, 다음 맞추기가 끝 지점으로 감아 또 끝나는 일이 이어졌다
// 2026-11-24 (사용자 요청): 접기 단추를 없애고 최소화 · 전체 화면 · 닫기 단추로 바꿨다. 켜고 끄는 것은 Y 키(폰은 📺 버튼)이고 world 가 맡는다 (마와폰이 있으면 클럽 밖에서도).
// - 최소화: PC 는 가장 작은 크기(200×200)로 처음 자리에. 폰은 화면 위에 붙이고 게임 화면을 그만큼 내린다 (영상이 게임을 덮지 않는다. shared/youtube.ts djDockFrame)
// - 전체 화면: 창 전체(제목 줄 포함)를 화면에 채운다. 제목 줄의 단추·Esc·Y 로 돌아온다. 아이폰은 브라우저가 전체 화면을 주지 않아 페이지 안에서만 채운다
// - 모양(보통·최소화)은 이 브라우저에 기억한다. 자리와 크기는 전처럼 기억하지 않는다
// 2026-12-23 (저장소 주인 요청. game/phone.ts): 창 하나로 셋을 본다. 클럽 방송과 다른 사람 영상은 조작 줄이 없고 정해진 지점에 맞춘다. 따로 보기는 유튜브의 조작 줄이 보이고
//   지점을 맞추지 않는다: 내가 멈추고 넘긴 지점을 알리기만 한다 (onProgress). 예약해 둔 다음 영상은 창을 닫지 않고 같은 플레이어에 싣는다 (onNext, v108: 전체 화면이 풀리지 않고 폰에서 영상을 또 누르지 않아도 된다). 소리가 꺼진 영상은 창이 안 보이는 동안 브라우저가 멈췄다가 돌아오면 잇는다: 그동안은 같이 보는 화면도 멈춰 있다. 조작 줄은 플레이어를 만들 때만 정할 수 있어 둘 사이를 오가면 플레이어를 새로 만든다
// 2026-12-28 (건의): 이 창 위에는 아무것도 겹치지 않는다 (유튜브 약관. shared/youtube.ts "유튜브 창을 가리지 않기"). 창(게시판·상점 …)이 떠 있는 동안 PC 는 창이 영상 옆으로 비키고,
//   폰은 영상을 화면 위에 붙이고 창을 그 아래에 둔다. 폰에서 채팅을 치는 동안에는 키보드 위에 보이는 자리에 영상과 채팅을 같이 놓는다. 자리가 없으면(폰에서 게시판 글을 쓸 때 등) 그동안만 멈추고 치운다 (layout · hold)
// - 영상 아래에 같이 보는 사람들의 닉네임 한 줄 (같은 날 건의. phone.ts mates)
// 이 환경에서는 소리를 들어 볼 수 없다: 상태가 맞게 바뀌는지와 플레이어가 만들어지는지만 확인했다
import { el } from '../shared/util';
import { serverNow } from '../firebase/db';
import { soundOn, soundPrefs, setMusicHold } from './audio';
import type { DjState } from './dj';
import { DJ_MIN_EDGE, DJ_PAD, ROOM_GAP, ROOM_MIN_H, sameSong, djFrameHeight, djClampWidth, djClampY, djDockFrame, djEnded, djTypingFrame, roomBeside, tvAt, type Box } from '../shared/youtube';

// 창에 띄울 영상. club 클럽 방송(모두 같은 지점) · own 내가 따로 보는 것 · with 남이 따로 보는 것을 같이 보기. p: 멈춰 있는 지점(초. 있으면 멈춘 채다) · r: 배속
export interface TvState extends DjState { kind: 'club' | 'own' | 'with'; p?: number; r?: number }
// 같은 영상을 이어 보는 중인가 (지점만 달라졌으면 다시 싣지 않는다)
// 따로 보기의 k 는 몇 번째로 튼 것인지다: 같은 영상을 또 예약했으면 처음부터 다시 싣는다
const sameVideo = (a: TvState | null, b: TvState | null): boolean => !!a && !!b && a.kind === b.kind && (a.kind === 'club' ? sameSong(a, b) : a.v === b.v && a.u === b.u && a.k === b.k);

interface YTPlayer {
  playVideo(): void; pauseVideo(): void; stopVideo(): void; mute(): void; unMute(): void; setVolume(v: number): void;
  seekTo(sec: number, allowSeekAhead: boolean): void; getCurrentTime(): number; getDuration(): number; getPlayerState(): number;
  loadVideoById(o: { videoId: string; startSeconds?: number }): void; destroy(): void;
  isMuted?(): boolean; getPlaybackRate?(): number; setPlaybackRate?(rate: number): void; getVideoData?(): { video_id?: string; title?: string } | undefined;
  // 문서에 없는 기능이라 없을 수도 있다 (자막 끄기에만 쓴다: captionsOff)
  getOptions?(): string[] | undefined; setOption?(module: string, key: string, value: unknown): void;
}
interface YTApi { Player: new (el: HTMLElement, opt: Record<string, unknown>) => YTPlayer }
const yt = (): YTApi | undefined => (window as unknown as { YT?: YTApi }).YT;
let apiWait: Promise<YTApi> | null = null;
function loadApi(): Promise<YTApi> {
  if (apiWait) return apiWait;
  apiWait = new Promise<YTApi>((res, rej) => {
    const have = yt();
    if (have?.Player) { res(have); return; }
    const g = window as unknown as { onYouTubeIframeAPIReady?: () => void };
    const prev = g.onYouTubeIframeAPIReady;
    g.onYouTubeIframeAPIReady = () => { prev?.(); const api = yt(); if (api) res(api); else rej(new Error('YT 없음')); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiWait = null; rej(new Error('유튜브를 불러오지 못했습니다')); };
    document.head.append(s);
  });
  return apiWait;
}
const MODE_KEY = 'mv-dj-mode'; // 'min' 이면 최소화해 둔 것 (그 밖은 보통)
type Mode = 'normal' | 'min' | 'max';
const DRIFT_SEC = 3;      // 이보다 더 어긋나면 다시 맞춘다
const PAD = DJ_PAD;
const ERR: Record<number, string> = { 2: '링크가 올바르지 않아요.', 5: '이 기기에서는 재생할 수 없는 영상이에요.', 100: '없는 영상이거나 비공개예요.', 101: '다른 사이트에서 재생이 막힌 영상이에요.', 150: '다른 사이트에서 재생이 막힌 영상이에요.' };
export { sameSong };

export interface DjPanelHost {
  isAdmin: boolean; myUid: string;
  onError(msg: string, mine: boolean, code: number): void; // code: 유튜브 플레이어의 오류 번호 (없는 영상·막힌 영상이면 world 가 다음 곡으로 넘긴다)
  onEnded?(song: TvState): void; // 영상이 끝났다: 클럽 방송이면 다음 예약으로 넘긴다 (world → DjMgr.ended)
  onNext?(): boolean;            // 따로 보기: 예약해 둔 다음 영상을 튼다 (없으면 false: 창을 닫는다)
  onProgress?(playing: boolean, sec: number, rate: number): void; // 따로 보기: 지금 지점 · 재생 중인지 · 배속
  onSwitched?(v: string, title: string): void;      // 따로 보기: 창 안에서 다른 영상으로 넘어갔다
  phone?(): boolean;             // 마와폰이 있나: 예약 단추가 마와폰 단추(📱)가 된다
  alone?(): boolean;             // 나만 보기인가 (제목 줄에 적는다)
  cover?(): 'none' | 'window' | 'all'; // 지금 화면에 떠 있는 것: 창 · 화면을 통째로 덮는 안내 (ui.ts cover)
  mates?(): string[];            // 나와 같은 영상을 보고 있는 사람들의 닉네임
  onClose(): void;               // 닫기 단추: 내 화면에서 끈다 (Y 키와 같다)
  onReserve(): void;             // 예약 단추: 예약 창을 연다
  canReserve(): boolean;         // 지금 여기서 예약할 수 있나 (예약 단추를 보일지)
}

// 글자를 치는 칸인가 (누르면 폰의 키보드가 올라온다)
const isTextBox = (e: Element | null): boolean => e instanceof HTMLElement && (e.isContentEditable || e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !/^(checkbox|radio|range|file|color|button|submit)$/.test((e as HTMLInputElement).type)));

export class DjPanel {
  private root: HTMLElement | null = null;
  private head: HTMLElement | null = null;
  private frame: HTMLElement | null = null;
  private title: HTMLElement | null = null;
  private note: HTMLElement | null = null;
  private who: HTMLElement | null = null;   // 같이 보는 사람들 한 줄 (누르면 다 보인다)
  private minBtn: HTMLButtonElement | null = null;
  private maxBtn: HTMLButtonElement | null = null;
  private bookBtn: HTMLButtonElement | null = null;
  private player: YTPlayer | null = null;
  private ready = false;
  private state: TvState | null = null;
  private done: TvState | null = null; // 끝까지 본 노래 (같은 노래가 다시 와도 창을 띄우지 않는다)
  private timer = 0;
  private mode: Mode = 'normal';
  private back: 'normal' | 'min' = 'normal'; // 전체 화면에서 돌아갈 모양
  private maxAt = 0;         // 전체 화면을 누른 때 (performance.now)
  private error = '';
  private creating = false;  // 플레이어를 만드는 중 (유튜브 스크립트를 기다린다). 그동안 또 만들지 않는다
  private loadedId = '';     // 플레이어에 실려 있는 영상
  private sentVol = -1;      // 플레이어에 마지막으로 넣은 음량 (따로 볼 때 유튜브의 소리 단추로 바꾼 것을 덮지 않으려고)
  private settleTimer = 0;   // 멈추거나 넘긴 것이 가라앉기를 기다리는 중 (따로 보기)
  private loadedAt = 0;      // 영상을 실은 때 (막 실었을 때는 플레이어가 앞 영상의 값을 돌려준다)
  private fresh = false;     // 실은 영상이 아직 움직이지 않았다 (이때 오는 "끝났다"는 앞 영상의 것이다)
  private heldAt = -1;       // 같이 보는 영상을 멈춰 세운 지점 (한 번만 감는다)
  // 끌어 옮긴 자리·바꾼 크기: 이 접속 동안만 기억한다 (다시 접속하면 처음 자리). 최소화한 창의 자리는 따로 둔다
  private pos: { x: number; y: number } | null = null;
  private fw: number | null = null;
  private minPos: { x: number; y: number } | null = null;
  private dockH = 0; // 폰에서 위에 붙인 창의 높이 (게임 화면이 이만큼 내려가 있다. 0 = 안 붙임)
  private held = false;      // 가려지지 않게 둘 자리가 없어서 멈추고 치워 둔 중
  private resume = false;    // 치우기 전에 재생 중이었나 (내가 멈춰 둔 영상을 저절로 틀지 않게)
  private late = false;      // 치워 둔 사이에 실어야 할 영상이 왔다
  private calmTimer = 0;     // 창이 닫힌 뒤 원래 배치로 돌아가기까지
  private typeSig = '';      // 채팅을 치는 배치로 맞춰 둔 자리
  private typeTimer = 0;     // 글을 치는 동안 키보드를 살핀다 (알림이 안 오는 기기)
  private focusAt = -1e9;    // 글 칸을 누른 때 (키보드는 조금 뒤에 올라온다)
  private onResize = (): void => this.layout();
  private onFocus = (): void => {
    if (!document.body.classList.contains('mobile')) return;
    if (isTextBox(document.activeElement)) { this.focusAt = performance.now(); this.layout(); } else this.calm(); // 칸에서 칸으로 옮길 때는 떠남과 들어옴이 이어서 온다
    if (!this.typeTimer) this.typeTimer = window.setInterval(() => { this.layout(); if (!isTextBox(document.activeElement)) { clearInterval(this.typeTimer); this.typeTimer = 0; } }, 300);
  };
  // 브라우저가 전체 화면을 풀었다 (Esc 등): 창도 원래 모양으로
  private onFs = (): void => { if (this.mode === 'max' && this.root && document.fullscreenEnabled && document.fullscreenElement !== this.root) this.setMode(this.back); };
  constructor(private host: DjPanelHost) {
    try { if (localStorage.getItem(MODE_KEY) === 'min') this.mode = this.back = 'min'; } catch { /* ignore */ }
  }
  get shown(): boolean { return !!this.root; }

  // 지금 틀어져 있는 영상 (없으면 null): 패널을 띄우거나 치운다
  set(state: TvState | null): void {
    const prev = this.state, same = sameVideo(state, prev);
    this.state = state;
    if (!state) { this.done = null; this.close(); return; }
    if (state.kind === 'club' && sameSong(state, this.done)) { if (this.root) this.close(); return; } // 이미 끝까지 본 노래: 창을 다시 띄우지 않는다
    if (prev && (prev.kind === 'own') !== (state.kind === 'own')) this.dropPlayer(); // 조작 줄이 있는 플레이어와 없는 플레이어
    if (!this.root) this.build();
    if (!same) { this.error = ''; this.load(); }
    else if (state.kind === 'with') this.sync(); // 튼 사람이 멈추거나 넘겼다
    this.paint();
  }
  private dropPlayer(): void {
    clearTimeout(this.settleTimer);
    try { this.player?.destroy(); } catch { /* ignore */ }
    this.player = null; this.ready = false; this.loadedId = ''; this.creating = false; this.sentVol = this.heldAt = -1;
    if (this.frame) this.frame.innerHTML = '';
  }
  close(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = 0; }
    clearTimeout(this.calmTimer); clearInterval(this.typeTimer); this.typeTimer = 0;
    window.removeEventListener('resize', this.onResize); document.removeEventListener('fullscreenchange', this.onFs);
    for (const ev of ['focusin', 'focusout']) document.removeEventListener(ev, this.onFocus);
    for (const ev of ['resize', 'scroll']) window.visualViewport?.removeEventListener(ev, this.onResize);
    if (document.fullscreenElement && this.root && document.fullscreenElement === this.root) void document.exitFullscreen().catch(() => {});
    if (this.mode === 'max') this.mode = this.back;
    this.dropPlayer();
    this.root?.remove(); this.root = this.head = this.frame = this.title = this.note = this.who = null; this.minBtn = this.maxBtn = this.bookBtn = null;
    this.held = this.late = false;
    this.setRoom(null);
    this.dock(0, this.setTyping(null));
    setMusicHold(false);
  }
  // 영상이 끝났다: 창을 닫고(같은 노래로는 다시 안 뜬다) 끌 수 있는 사람이면 서버에서도 지운다
  private finish(): void {
    const song = this.state;
    if (!song || (song.kind === 'own' && this.host.onNext?.())) return; // 다음 예약이 이 창에 실렸다
    this.done = song.kind === 'club' ? song : null;
    this.close();
    this.host.onEnded?.(song);
  }

  private build(): void {
    this.title = el('div', { class: 'dj-title' });
    const btn = (text: string, fn: () => void): HTMLButtonElement => { const b = el('button', { class: 'btn small', text }); b.dataset.quiet = '1'; b.onclick = fn; return b; };
    this.bookBtn = btn('🎵', () => { if (this.mode === 'max') this.setMode(this.back); this.host.onReserve(); }); // 전체 화면에서는 예약 창이 가려지므로 먼저 돌아온다
    this.bookBtn.title = '노래 예약';
    this.minBtn = btn('─', () => this.setMode(this.mode === 'min' ? 'normal' : 'min'));
    this.maxBtn = btn('□', () => this.setMode(this.mode === 'max' ? this.back : 'max'));
    const closeBtn = btn('✕', () => this.host.onClose());
    closeBtn.title = '닫기 (Y 키 · 📺 버튼으로 다시 켠다)';
    this.head = el('div', { class: 'dj-head', title: '끌어서 옮기기' }, [this.title, el('div', { class: 'dj-btns' }, [this.bookBtn, this.minBtn, this.maxBtn, closeBtn])]);
    this.frame = el('div', { class: 'dj-frame' });
    this.frame.addEventListener('pointerleave', () => this.unfocus());
    this.note = el('div', { class: 'dj-note' });
    this.who = el('div', { class: 'tv-who', title: '누르면 모두 보여요', style: 'display:none' });
    this.who.onclick = () => { this.who?.classList.toggle('open'); this.layout(); };
    const grip = el('div', { class: 'dj-grip', title: '끌어서 크기 바꾸기' });
    this.root = el('div', { id: 'dj-panel' }, [this.head, this.frame, this.who, this.note, grip]);
    document.body.append(this.root); // 게임 화면(#app) 밖에 둔다: 그 안에 있으면 창·메뉴(body 에 붙는다)보다 앞에 그릴 수 없다
    this.dragging(this.head, grip);
    window.addEventListener('resize', this.onResize); document.addEventListener('fullscreenchange', this.onFs);
    for (const ev of ['focusin', 'focusout']) document.addEventListener(ev, this.onFocus);
    for (const ev of ['resize', 'scroll']) window.visualViewport?.addEventListener(ev, this.onResize);
    this.timer = window.setInterval(() => this.tick(), 2000);
    this.layout();
  }
  // 창의 모양을 바꾼다: 보통 · 최소화 · 전체 화면. 보통·최소화는 이 브라우저에 기억한다 (전체 화면은 기억하지 않는다)
  private setMode(m: Mode): void {
    const root = this.root;
    if (!root || m === this.mode) return;
    const was = this.mode;
    this.mode = m;
    if (m !== 'max') { this.back = m; try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ } } else if (was !== 'max') this.back = was;
    if (was === 'max' && document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
    // 아이폰은 브라우저가 전체 화면을 주지 않는다(fullscreenEnabled 가 없다): 그때는 CSS 로 페이지를 채운다
    if (m === 'max') this.maxAt = performance.now();
    if (m === 'max' && document.fullscreenEnabled) void root.requestFullscreen?.().catch(() => {});
    this.paint();
    this.layout();
  }
  // 전체 화면이 브라우저의 것이 아니라 페이지를 채운 것인가: 아이폰, 또는 브라우저가 거절했거나 1초가 지나도 답이 없을 때
  private filled(): boolean { return document.fullscreenElement !== this.root && (!document.fullscreenEnabled || performance.now() - this.maxAt > 1000); }
  // 제목 줄을 끌면 옮기고, 손잡이를 끌면 크기를 바꾼다 (마우스·터치 공통). 위에 붙였거나 전체 화면이면 끌 수 없고, 크기는 보통 모양에서만 바꾼다
  private dragging(head: HTMLElement, grip: HTMLElement): void {
    let mode: 'move' | 'size' | null = null, sx = 0, sy = 0, ox = 0, oy = 0, ow = 0;
    const put = (p: { x: number; y: number }): void => { if (this.mode === 'min') this.minPos = p; else this.pos = p; };
    const start = (m: 'move' | 'size') => (e: PointerEvent) => {
      if (!this.root || !this.frame || (m === 'move' && (e.target as HTMLElement).closest('button'))) return;
      if (this.mode === 'max' || this.dockH > 0 || (m === 'size' && this.mode !== 'normal')) return;
      const r = this.root.getBoundingClientRect();
      mode = m; sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; ow = this.frame.getBoundingClientRect().width || DJ_MIN_EDGE;
      put({ x: r.left, y: r.top }); // 처음 끌 때 지금 보이는 자리를 기준으로 삼는다 (CSS 의 오른쪽 위·가운데 정렬에서 벗어난다)
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      e.preventDefault();
      this.layout();
    };
    const move = (e: PointerEvent) => {
      if (!mode) return;
      if (mode === 'move') put({ x: ox + e.clientX - sx, y: oy + e.clientY - sy });
      else this.fw = ow + e.clientX - sx;
      this.layout();
    };
    const end = () => { mode = null; };
    head.addEventListener('pointerdown', start('move'));
    grip.addEventListener('pointerdown', start('size'));
    for (const t of [head, grip]) { t.addEventListener('pointermove', move); t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end); }
  }
  // 폰에서 위에 붙인 창의 높이만큼 게임 화면(#app)을 내린다 (styles.css 의 body.dj-dock). 0 이면 되돌린다. 바뀌면 게임 화면이 새 크기로 다시 그리게 알린다
  private dock(h: number, moved = false): void {
    h = Math.round(h);
    if (h === this.dockH && !moved) return;
    this.dockH = h;
    document.body.classList.toggle('dj-dock', h > 0);
    document.body.style.setProperty('--dj-dock', `${h}px`);
    window.dispatchEvent(new Event('resize'));
  }
  // 창(.modal-bg)이 비켜야 하는 너비를 네 변마다 알린다 (styles.css 의 --tv-…). null 이면 비킬 것이 없다
  private setRoom(r: Box | null): void {
    document.body.classList.toggle('tv-room', !!r);
    for (const k of ['left', 'top', 'right', 'bottom'] as const) document.body.style.setProperty(`--tv-${k}`, `${r ? Math.ceil(r[k]) : 0}px`);
  }
  // 폰에서 채팅을 치는 동안의 배치 (styles.css 의 body.tv-typing): 키보드 위에 보이는 자리의 위쪽 끝과 높이. 달라졌으면 true
  private setTyping(box: { top: number; height: number } | null): boolean {
    const sig = box ? `${Math.round(box.top)}|${Math.round(box.height)}` : '';
    if (sig === this.typeSig) return false;
    this.typeSig = sig;
    document.body.classList.toggle('tv-typing', !!box);
    document.body.style.setProperty('--tt-top', `${box ? Math.round(box.top) : 0}px`);
    document.body.style.setProperty('--tt-h', `${box ? Math.round(box.height) : 0}px`);
    window.setTimeout(() => { const log = document.getElementById('chat-log'); if (log) log.scrollTop = log.scrollHeight; }, 0); // 채팅창의 높이가 달라졌다: 가장 새 글을 보여 준다
    return true;
  }
  // 폰에서 글을 치는 중인가. chat: 게임 채팅칸 · other: 창 안의 칸, 또는 그림방의 채팅칸(그쪽이 화면을 다 쓴다: drawui.ts syncTyping). 키보드가 올라와 있지 않으면 null
  private typingIn(): 'chat' | 'other' | null {
    const a = document.activeElement, vv = window.visualViewport;
    if (!vv || !isTextBox(a)) return null;
    const up = window.innerHeight - vv.height * (vv.scale || 1) > 100;
    if (a!.id === 'chat-input' && !document.body.classList.contains('in-draw')) return up ? 'chat' : null;
    return up || performance.now() - this.focusAt < 1200 ? 'other' : null; // 키보드가 올라오기 전에 먼저 비킨다: 그래야 누른 칸이 제자리에서 보인다
  }
  /** 창이 뜨거나 닫혔다 (ui.ts onWindows). 뜬 것은 바로, 닫힌 것은 잠깐 뒤에 맞춘다 (창이 닫히고 바로 다음 창이 뜰 때 영상이 오르내리지 않게) */
  windowsChanged(): void { if (this.host.cover?.() !== 'none') this.layout(); else this.calm(); }
  private calm(): void { clearTimeout(this.calmTimer); this.calmTimer = window.setTimeout(() => this.layout(), 150); }
  // 모양·자리·크기를 화면에 맞춰 적용한다. 손대지 않았으면 CSS 의 처음 자리 그대로.
  // 창이 떠 있거나 폰에서 글을 치는 동안에는 영상이 가려지지 않는 배치로 바꾸고, 그럴 자리가 없으면 멈추고 치운다
  private layout(): void {
    const root = this.root, frame = this.frame;
    if (!root || !frame) return;
    clearTimeout(this.calmTimer);
    const mobile = document.body.classList.contains('mobile'), W = window.innerWidth, H = window.innerHeight, vv = window.visualViewport;
    const cover = this.host.cover?.() ?? 'none', open = cover === 'window', max = this.mode === 'max', typing = mobile && !max ? this.typingIn() : null;
    if (cover !== 'none' && max && this.filled()) { this.setMode(this.back); return; } // 페이지를 채운 전체 화면에서는 뜬 창이 영상 뒤에 숨는다: 원래 모양으로 돌아간다
    const headH = this.head?.getBoundingClientRect().height || 28;
    let dock: { w: number; h: number } | null = null, room: Box | null = null, gone = !max && (cover === 'all' || typing === 'other');
    if (typing === 'chat') { dock = gone ? null : djTypingFrame(W, vv!.height, headH); gone = !dock; }
    // 폰에서 최소화했거나 창이 떠 있을 때: 화면 위에 붙이고 게임 화면을 내린다. 그 아래가 너무 좁아지면 붙이지 않고 떠 있는 창으로 둔다
    else if (mobile && !max && !gone && (this.mode === 'min' || (open && W <= 700))) dock = djDockFrame(W, H, headH, open ? ROOM_MIN_H + ROOM_GAP * 2 : undefined);
    root.classList.toggle('dock', !!dock);
    root.classList.toggle('max', max);
    const moved = this.setTyping(dock && typing === 'chat' ? { top: vv!.offsetTop, height: vv!.height } : null);
    if (dock) {
      root.classList.toggle('min', false);
      root.style.left = root.style.right = root.style.transform = root.style.width = '';
      root.style.top = typing === 'chat' ? `${Math.round(vv!.offsetTop)}px` : '';
      frame.style.width = `${dock.w}px`; frame.style.height = `${dock.h}px`;
      const h = root.getBoundingClientRect().height;
      this.dock(h, moved);
      if (open) room = { left: 0, top: h, right: 0, bottom: 0 };
    } else {
      this.dock(0, moved);
      frame.style.width = '';
      if (max) { root.style.left = root.style.top = root.style.right = root.style.transform = root.style.width = frame.style.height = ''; }
      else {
        const at = this.float(this.mode === 'min');
        if (open && !gone) {
          room = roomBeside(at, W, H) ?? roomBeside(this.float(true, true), W, H); // 크게 키웠거나 가운데로 옮겨 둔 창: 떠 있는 동안만 가장 작게 처음 자리로
          gone = !room;
        }
      }
    }
    this.setRoom(room);
    this.hold(gone);
  }
  // 떠 있는 창의 크기와 자리를 입힌다. small: 가장 작은 크기로 · corner: 끌어 옮긴 자리 대신 처음 자리에. 돌려주는 것: 놓인 자리
  private float(small: boolean, corner = false): Box {
    const root = this.root!, frame = this.frame!, headH = this.head?.getBoundingClientRect().height || 28;
    root.classList.toggle('min', small);
    const want = small ? DJ_MIN_EDGE : this.fw, pos = corner ? null : small ? this.minPos : this.pos;
    if (want !== null) {
      const w = djClampWidth(want, window.innerWidth, window.innerHeight, headH);
      if (!small) this.fw = w;
      root.style.width = `${w + PAD}px`;
      frame.style.height = `${djFrameHeight(w)}px`;
    } else { root.style.width = ''; frame.style.height = ''; }
    if (!pos) { root.style.left = root.style.top = root.style.right = root.style.transform = ''; return root.getBoundingClientRect(); }
    const r = root.getBoundingClientRect();
    // 위로는 화면 위 버튼 줄 아래까지만: 이 창은 다른 화면 요소보다 앞에 그려서(styles.css) 제목 줄이 가려지는 일은 없지만, 버튼 줄을 덮으면 그 버튼을 못 누른다.
    // 아래로는 영상의 절반이 화면 안에 남는 데까지 (djClampY)
    const top = (document.getElementById('topbar')?.getBoundingClientRect().bottom ?? 0) + 4;
    const p = { x: Math.max(0, Math.min(pos.x, window.innerWidth - Math.min(r.width, window.innerWidth))), y: djClampY(pos.y, window.innerHeight, headH, top, frame.getBoundingClientRect().height) };
    if (small) this.minPos = p; else this.pos = p;
    root.style.left = `${Math.round(p.x)}px`; root.style.top = `${Math.round(p.y)}px`;
    root.style.right = 'auto'; root.style.transform = 'none';
    return root.getBoundingClientRect();
  }
  // 영상을 멈추고 치우거나(둘 자리가 없다), 다시 꺼내 이어 튼다. 클럽 방송과 다른 사람 영상은 지금 나와야 하는 지점으로 맞춘다
  private hold(on: boolean): void {
    if (!this.root || on === this.held) return;
    this.held = on;
    this.root.classList.toggle('away', on);
    const p = this.player;
    try {
      if (on) { const st = p && this.ready ? p.getPlayerState() : -1; this.resume = st === 1 || st === 3; if (this.resume) p!.pauseVideo(); }
      else if (this.late) { this.late = false; this.load(); }
      else if (this.state?.kind !== 'own') this.sync(true);
      else if (this.resume && p && this.ready) p.playVideo();
    } catch { /* ignore */ }
  }
  private offset(): number { return this.state ? tvAt(this.state, serverNow()) : 0; }
  private load(): void {
    const st = this.state;
    if (!st || !this.frame) return;
    if (this.held) { this.late = true; return; } // 치워 둔 채로는 틀지 않는다: 다시 꺼낼 때 싣는다 (hold)
    this.loadedAt = performance.now(); this.heldAt = -1; this.fresh = true;
    if (this.player && this.ready) { try { this.loadedId = st.v; this.player.loadVideoById({ videoId: st.v, startSeconds: this.offset() }); } catch { /* ignore */ } return; }
    if (this.player || this.creating) return; // 만드는 중: 준비되면 그때의 상태로 맞춘다 (onReady)
    this.creating = true;
    void loadApi().then((api) => {
      this.creating = false;
      if (!this.root || !this.state || !this.frame || this.player) return;
      const holder = el('div');
      this.frame.innerHTML = ''; this.frame.append(holder); // 화면에 붙어 있는 자리에 만들어야 한다 (떼어 낸 자리에 만들면 영영 준비되지 않는다)
      this.loadedId = this.state.v; this.loadedAt = performance.now();
      const pl: YTPlayer = new api.Player(holder, {
        host: 'https://www.youtube-nocookie.com', videoId: this.state.v, width: '100%', height: '100%',
        playerVars: { autoplay: 1, ...(this.state.kind === 'own' ? { controls: 1 } : { controls: 0 }), disablekb: 1, playsinline: 1, rel: 0, fs: 0, start: Math.floor(this.offset()), origin: location.origin },
        events: {
          onReady: () => {
            if (this.player !== pl) return; // 만드는 사이에 치운 플레이어
            this.ready = true; this.volume(); this.captionsOff();
            if (this.held) { this.resume = true; pl.pauseVideo(); } // 만드는 사이에 치워졌다
            else if (this.state && this.state.v !== this.loadedId) this.load(); // 만드는 사이에 노래가 바뀌었다
            else if (this.state?.kind === 'own') pl.playVideo(); // 어디서부터 볼지는 만들 때(start) 정했다
            else if (this.state) this.sync(true);
            this.paint();
          },
          onStateChange: (e: { data: number }) => { if (this.player !== pl) return; if (this.held && (e.data === 1 || e.data === 3)) { this.resume = true; pl.pauseVideo(); return; } if (e.data === 0) this.ended(); else { this.fresh = false; if (e.data === 1) this.captionsOff(); if (this.state?.kind === 'with' && this.state.p !== undefined) this.sync(); this.settle(); this.paint(); } },
          onApiChange: () => this.captionsOff(), // 자막 모듈이 실렸다 (영상이 바뀔 때마다 다시 온다)
          onError: (e: { data: number }) => { if (this.player !== pl) return; this.error = ERR[e.data] || '재생하지 못했어요.'; this.host.onError(this.error, this.state?.u === this.host.myUid, e.data); this.paint(); },
        },
      });
      this.player = pl;
    }).catch(() => { this.creating = false; this.error = '유튜브를 불러오지 못했어요.'; this.paint(); });
  }
  // 자막은 꺼 둔다 (2026-11-23, 사용자 요청). 조작 줄을 숨겨 둬서(controls: 0) 보는 사람이 자막을 끌 방법이 없는데, 유튜브는 자막을 켰던 것을 브라우저마다 기억해 켜진 채로 굳는다.
  // 끄는 공식 설정이 없어서(cc_load_policy 는 켜는 쪽만 있다) 플레이어의 자막 모듈에 "트랙 없음"을 넣는다. 문서에 없는 기능이라 사라지면 아무 일도 하지 않는다 (그때는 자막이 전처럼 나온다).
  // 부르는 때: 준비됐을 때 · 자막 모듈이 실렸을 때(onApiChange) · 재생이 시작됐을 때. 여러 번 불러도 같은 일이다
  // 따로 보기에서는 끄지 않는다: 조작 줄에 자막 단추가 있어 보는 사람이 고른다
  private captionsOff(): void {
    const p = this.player;
    if (!p || !this.ready || this.state?.kind === 'own') return;
    try { if (typeof p.setOption === 'function' && (p.getOptions?.() || []).includes('captions')) p.setOption('captions', 'track', {}); } catch { /* ignore */ }
  }
  private volume(): void {
    const p = this.player;
    if (!p || !this.ready) return;
    const vol = soundOn() ? Math.round(soundPrefs().music * 100) : 0;
    if (this.state?.kind === 'own' && vol === this.sentVol) return; // 따로 볼 때는 유튜브의 소리 단추도 쓴다: 게임 소리를 바꿨을 때만 맞춘다
    this.sentVol = vol;
    try { if (vol > 0) { p.unMute(); p.setVolume(vol); } else p.mute(); } catch { /* ignore */ }
  }
  // 플레이어가 "끝났다"(상태 0)고 알렸다: 재생 지점이 정말 끝 근처면 끈다. 아니면(영상 앞 광고가 끝난 경우 등) 다음 맞추기에 맡긴다
  private ended(): void {
    const p = this.player, kind = this.state?.kind;
    if (!p || !this.ready || (kind === 'own' && this.fresh)) return;
    // 같이 보는 영상은 튼 사람의 화면이 끝을 알릴 때까지 그대로 둔다 (처음부터 다시 틀 수도 있다). 따로 보는 영상은 재생 지점만 본다
    try { if (kind !== 'with' && djEnded(kind === 'own' ? 0 : this.offset(), p.getDuration(), p.getCurrentTime(), true)) { this.finish(); return; } } catch { /* ignore */ }
    this.paint();
  }
  // 튼 시각에 맞춰 재생 지점을 맞춘다. force: 조금 어긋나 있어도 맞춘다. 따로 보는 영상은 맞추지 않는다 (내가 움직인다)
  private sync(force = false): void {
    const p = this.player, cur = this.state;
    if (!p || !this.ready || !cur || this.error || this.held || cur.kind === 'own') return;
    try {
      const want = this.offset(), dur = p.getDuration(), st = p.getPlayerState();
      if (cur.kind === 'with') {
        const rate = cur.r || 1;
        if (p.getPlaybackRate?.() !== rate) p.setPlaybackRate?.(rate);
        if (cur.p !== undefined) { // 튼 사람이 멈춰 두었다. 감는 것은 지점마다 한 번 (딱 그 지점에 못 서는 영상에서 되풀이하지 않게)
          if (this.heldAt !== want) { this.heldAt = want; p.seekTo(want, true); }
          if (st === 1 || st === 3) p.pauseVideo();
          return;
        }
        this.heldAt = -1;
        if (dur > 0 && want >= dur - 0.3) return; // 끝까지 봤다: 튼 사람의 화면이 알릴 때까지 기다린다
      }
      // 끝났으면 끈다. 끝난 플레이어에 재생을 다시 걸면 처음부터 다시 틀어 버린다 (2026-11-20 제보: 첫 부분이 0.5초씩 되풀이됐다)
      if (cur.kind === 'club' && djEnded(want, dur, p.getCurrentTime(), st === 0)) { this.finish(); return; }
      if (force || st === 0 || Math.abs(p.getCurrentTime() - want) > DRIFT_SEC) p.seekTo(want, true);
      if (st !== 1 && st !== 3) p.playVideo(); // 1 재생 중 · 3 버퍼링
    } catch { /* ignore */ }
  }
  private tick(): void {
    this.volume();
    this.sync();
    this.report();
    this.paint();
  }
  // 멈추기·넘기기를 누른 뒤 잠깐 기다렸다가 알린다: 넘기는 동안에는 멈춤 → 불러오기 → 재생이 한꺼번에 지나간다
  private settle(): void {
    if (this.state?.kind !== 'own') return;
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => { this.report(); this.unfocus(); this.paint(); }, 500);
  }
  // 영상을 누르면 키 입력이 영상 쪽으로 가서 캐릭터가 안 움직인다: 멈추거나 넘긴 뒤와 마우스가 영상을 벗어났을 때 게임으로 돌려놓는다
  private unfocus(): void {
    const a = document.activeElement;
    if (a instanceof HTMLElement && this.frame?.contains(a)) { a.blur(); window.focus(); }
  }
  // 따로 볼 때: 지금 지점을 알린다
  private report(): void {
    const p = this.player, cur = this.state;
    if (!p || !this.ready || cur?.kind !== 'own' || performance.now() - this.loadedAt < 2000) return;
    try {
      const d = p.getVideoData?.();
      if (d?.video_id && d.video_id !== this.loadedId) { this.loadedId = d.video_id; this.state = { ...cur, v: d.video_id }; this.host.onSwitched?.(d.video_id, d.title || ''); }
      const st = p.getPlayerState();
      if (st === 1 || st === 2) { this.fresh = false; this.host.onProgress?.(st === 1, p.getCurrentTime(), p.getPlaybackRate?.() || 1); } // 그 밖(불러오는 중·광고)은 지나가는 상태다
    } catch { /* ignore */ }
  }
  // 영상이 나오는 동안(오류가 없으면) 그 맵의 배경음악은 멈춘다
  private paint(): void {
    const st = this.state;
    if (!this.root || !st) return;
    setMusicHold(!this.error);
    if (this.title) this.title.textContent = st.kind === 'own' ? `📺 ${st.t || '따로 보는 영상'}${this.host.alone?.() ? ' · 나만 보기' : ''}` : st.kind === 'with' ? `👥 ${st.n}${st.t ? ` · ${st.t}` : ' 님이 보는 영상'}`
      : st.t ? `🎧 ${st.t} · ${st.n}` : `🎧 ${st.n} 님이 튼 노래`; // 제목은 예약할 때 읽어 둔 것 (2026-11-20 밤)
    if (this.minBtn) { const on = this.mode === 'min'; this.minBtn.textContent = on ? '▣' : '─'; this.minBtn.title = on ? '원래 크기로' : '최소화'; }
    if (this.maxBtn) { const on = this.mode === 'max'; this.maxBtn.textContent = on ? '▣' : '□'; this.maxBtn.title = on ? '전체 화면 끝내기 (Esc)' : '전체 화면'; }
    if (this.bookBtn) { const ph = !!this.host.phone?.(); this.bookBtn.textContent = ph ? '📱' : '🎵'; this.bookBtn.title = ph ? '마와폰: 다 같이 보기 · 따로 보기 · 다른 사람 영상' : '노래 예약'; this.bookBtn.style.display = ph || this.host.canReserve() ? '' : 'none'; }
    let at = -1, quiet = !soundOn();
    try { if (this.player && this.ready) { at = this.player.getPlayerState(); if (st.kind === 'own') quiet = this.player.isMuted?.() ?? quiet; } } catch { /* ignore */ }
    const text = this.error ? `⚠ ${this.error}`
      : !this.ready ? '불러오는 중…'
      : st.kind === 'with' && st.p !== undefined ? `⏸ ${st.n} 님의 영상이 멈춰 있어요.`
      : at !== 1 && !(st.kind === 'own' && at === 2) && !(st.kind === 'with' && at === 0) ? '▶ 재생이 안 되면 영상을 한 번 눌러 주세요.'
      : quiet ? (st.kind === 'own' ? '🔇 영상의 소리 단추나 화면 위 🔇 버튼을 누르면 들려요.' : '🔇 게임 소리를 켜면 들려요 (화면 위 🔇 버튼).') : '';
    const mates = this.host.mates?.() ?? [], who = mates.length ? `👥 같이 보는 사람 ${mates.length}명 · ${mates.join(', ')}` : '';
    let changed = false;
    for (const [e, t] of [[this.note, text], [this.who, who]] as const) if (e && e.textContent !== t) { e.textContent = t; e.style.display = t ? '' : 'none'; changed = true; }
    if (changed && this.dockH) this.layout(); // 폰에서 위에 붙여 둔 창: 줄이 생기고 없어진 만큼 게임 화면을 다시 내린다 (안 그러면 위쪽 버튼 줄이 가려진다)
  }
}
