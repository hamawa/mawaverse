// 마와폰의 세 가지 보기 (2026-12-23, v107, 저장소 주인 요청: 각자 보고 싶은 것을 따로 보고, 남이 보는 것을 같이 보기도 하게).
//  - club 다 같이 보기: 전부터 있던 클럽 방송 (game/dj.ts)
//  - own  따로 보기: 내가 고른 영상. 유튜브의 조작 줄이 보이고(멈추기·넘기기·배속) 나만 움직인다.
//         보는 동안 접속 표시의 yt 에 "어떤 영상을 어느 지점에서"를 싣는다: 남이 같이 볼 수 있다. "나만 보기"면 싣지 않는다 (남에게 아무것도 안 보인다)
//  - with 다른 사람 영상: 남의 yt 를 읽어 같은 영상을 같은 지점에서 튼다. 그 사람이 멈추거나 넘기거나 다른 영상을 틀면 1~2초 안에 따라간다
// 영상과 소리는 각자의 브라우저가 유튜브에서 직접 받는다. 서버로 가는 것은 영상을 켜고 끄고 멈추고 넘길 때의 한 줄뿐이다 (200B 안팎이 접속자마다).
// 규칙은 고치지 않았다: 접속 표시는 모르는 칸을 막지 않는다. 표시용이라 받는 쪽이 모양을 거른다 (shared/youtube.ts tvShare).
// 멈추기·넘기기를 튼 사람만 하는 것은 창이 지킨다 (같이 보는 창에는 조작 줄이 없고, 멈춰도 다시 맞춘다: djui.ts).
// 유튜브 약관은 그대로다 (djui.ts 머리말): 창을 닫으면 재생도 멈추고, 보이지 않는 채로 트는 길이 없다
import { serverNow } from '../firebase/db';
import { TV_TITLE_MAX, djCleanTitle, tvAt, tvShare, youtubeId, type TvShare } from '../shared/youtube';
import { videoInfo, type DjResult } from './dj';
import type { TvState } from './djui';
import type { World } from './world';

const TICK_MS = 1000;    // 같이 보는 동안 그 사람의 영상이 바뀌었는지 보는 간격 (접속 표시는 이미 받고 있다: 서버에 묻지 않는다)
const OFF_MS = 2500;     // 그 사람이 접속해 있는데 영상을 내렸으면 이만큼 뒤에 끝낸다
const LOST_MS = 15000;   // 접속 표시가 통째로 사라졌으면 이만큼 기다린다 (끊겼다 다시 붙는 동안 영상이 꺼지지 않게)
const ALONE_KEY = 'mv-phone-alone'; // '1' 이면 나만 보기 (이 브라우저에 기억한다)
const HINT_KEY = 'mv-phone-hint';   // 다른 보기가 있다고 알려 준 횟수 (골라 보면 더 알리지 않는다)
const HINTS = 3;

export type TvMode = 'club' | 'own' | 'with';
// 빈 칸은 아예 없앤다 (Firebase 는 undefined 를 받지 않는다)
const clip = (v: string, t: string | undefined, at: number, p?: number, r = 1): TvShare => ({ v, at: Math.round(at), ...(p !== undefined ? { p: Math.round(p * 10) / 10 } : {}), ...(r !== 1 ? { r } : {}), ...(t ? { t } : {}) });
const short = (title: string): string => { const t = djCleanTitle(title); return t.length > TV_TITLE_MAX ? `${t.slice(0, TV_TITLE_MAX - 1).trimEnd()}…` : t; };

export class PhoneTv {
  mode: TvMode = 'club';
  own: TvShare | null = null;          // 따로 보는 영상
  host = '';                           // 같이 보고 있는 영상을 튼 사람의 uid
  hostNick = '';
  alone = false;                       // 나만 보기
  private cast: TvShare | null = null; // 그 사람이 마지막으로 싣던 영상
  private on = false;                  // 지금 창에 보이는 중인가 (닫기·마피아·몰컴 모드로 가려지면 false)
  private back = false;                // 클럽 방송에서 넘어오기 전에 유튜브 화면을 꺼 두었었나 (끝나면 그대로 돌아간다)
  private sent = 'null';               // 접속 표시에 실어 둔 것
  private lastSec = -1;
  private timer = 0;
  private goneAt = 0;
  private listeners = new Set<() => void>();
  constructor(private w: World) { try { this.alone = localStorage.getItem(ALONE_KEY) === '1'; } catch { /* ignore */ } }

  /** 창에 안 보이는 중인가 (닫기 · 마피아 · 몰컴 모드) */
  get hidden(): boolean { return !this.on; }
  listen(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private emit(): void { for (const f of this.listeners) f(); }
  stop(): void { clearInterval(this.timer); this.timer = 0; this.listeners.clear(); }

  /** 창에 띄울 것 (클럽 방송이면 null: 그건 dj.ts 의 상태를 쓴다) */
  state(): TvState | null {
    if (this.mode === 'own' && this.own) return { kind: 'own', ...this.own, u: this.w.uid, n: this.w.profile.nick };
    if (this.mode === 'with' && this.cast) return { kind: 'with', ...this.cast, u: this.host, n: this.hostNick };
    return null;
  }
  /** 지금 영상을 따로 보고 있는 사람들 (나만 보기로 보는 사람은 나오지 않는다) */
  list(): { uid: string; nick: string; t: string }[] {
    const out: { uid: string; nick: string; t: string }[] = [];
    for (const rp of this.w.players.values()) { const s = tvShare(rp.st.yt); if (s) out.push({ uid: rp.uid, nick: rp.st.n, t: s.t || '유튜브 영상' }); }
    return out.sort((a, b) => a.nick.localeCompare(b.nick, 'ko'));
  }
  /** 클럽 방송을 켰을 때: 다른 보기도 있다고 세 번까지 알려 준다 (이 기기에서 골라 본 적이 있으면 그만) */
  hint(): void {
    try {
      const n = Number(localStorage.getItem(HINT_KEY)) || 0;
      if (n >= HINTS) return;
      localStorage.setItem(HINT_KEY, String(n + 1));
      this.w.toast('📱 영상 위의 📱 단추에서 따로 보기 · 다른 사람 영상도 고를 수 있어요.');
    } catch { /* ignore */ }
  }

  // ---- 따로 보기 ----
  async watch(text: string): Promise<DjResult> {
    const id = youtubeId(text);
    if (!id) return 'bad';
    const info = await videoInfo(id);
    if (info === 'blocked' || info === 'missing') return info;
    if (this.w.gone()) return 'fail';
    this.enter('own', () => { this.own = clip(id, short(info ? info.title : ''), serverNow()); });
    return 'ok';
  }
  setAlone(on: boolean): void {
    this.alone = on;
    try { if (on) localStorage.setItem(ALONE_KEY, '1'); else localStorage.removeItem(ALONE_KEY); } catch { /* ignore */ }
    this.w.syncTv(); // 접속 표시에 싣거나 내리고, 창의 제목 줄도 바꾼다
    this.emit();
  }
  /** 따로 보는 창이 지금 지점을 알린다 (2초마다, 그리고 멈추거나 이어 틀거나 넘긴 뒤). 적어 둔 것과 어긋났을 때만 고쳐 싣는다 */
  progress(playing: boolean, sec: number, rate = 1): void {
    const o = this.own, stuck = playing && (sec <= 0 || sec === this.lastSec); // 재생 중이라는데 지점이 그대로면 광고가 나오거나 불러오는 중이다: 다시 움직이면 한 번에 고친다
    this.lastSec = sec;
    if (!o || this.mode !== 'own' || !this.on || stuck) return;
    const now = serverNow();
    if ((o.r || 1) === rate && (playing ? o.p === undefined && Math.abs(tvAt(o, now) - sec) <= 1 : o.p !== undefined && Math.abs(o.p - sec) <= 1)) return;
    this.own = clip(o.v, o.t, now - (sec / rate) * 1000, playing ? undefined : sec, rate);
    this.w.syncTv();
    this.emit();
  }
  /** 창 안에서 다른 영상으로 넘어갔다 (유튜브가 추천한 영상을 눌렀을 때) */
  switched(v: string, title: string): void {
    if (!this.own || this.mode !== 'own') return;
    this.own = clip(v, short(title), serverNow());
    this.w.syncTv();
    this.emit();
  }

  // ---- 다른 사람 영상 ----
  follow(uid: string): boolean {
    const rp = this.w.players.get(uid), s = tvShare(rp?.st.yt);
    if (!rp || !s) { this.w.toast('지금은 같이 볼 영상이 없어요.', true); return false; }
    this.enter('with', () => { this.host = uid; this.hostNick = rp.st.n; this.cast = s; this.goneAt = 0; });
    return true;
  }
  private tick(): void {
    const rp = this.w.players.get(this.host), s = tvShare(rp?.st.yt);
    if (s) {
      this.goneAt = 0;
      if (JSON.stringify(s) === JSON.stringify(this.cast) && rp!.st.n === this.hostNick) return;
      this.cast = s;
      this.hostNick = rp!.st.n;
      this.w.syncTv();
      this.emit();
      return;
    }
    const now = performance.now();
    if (!this.goneAt) this.goneAt = now;
    else if (now - this.goneAt >= (rp ? OFF_MS : LOST_MS)) this.quit(rp ? `👥 ${this.hostNick} 님의 영상이 끝났어요.` : `👥 ${this.hostNick} 님이 나갔어요.`);
  }

  // ---- 켜고 끄기 ----
  private enter(mode: 'own' | 'with', put: () => void): void {
    if (this.mode === 'club') this.back = this.w.tvOff;
    this.clear();
    put();
    this.mode = mode;
    if (mode === 'with') this.timer = window.setInterval(() => this.tick(), TICK_MS);
    try { localStorage.setItem(HINT_KEY, String(HINTS)); } catch { /* ignore */ }
    this.w.setTvOff(false); // 창을 켠다 (syncTv 가 setOn 을 부른다)
    this.emit();
  }
  private clear(): void { clearInterval(this.timer); this.timer = 0; this.own = null; this.host = ''; this.cast = null; this.lastSec = -1; }
  /** 따로 보기·같이 보기를 끝내고 클럽 방송으로 돌아간다. 유튜브 화면은 넘어오기 전에 꺼 두었으면 꺼진 채로 둔다 */
  quit(msg = ''): void {
    if (this.mode === 'club') return;
    const seen = this.on;
    this.clear();
    this.mode = 'club';
    this.w.setTvOff(this.back || this.w.tvOff); // 창을 닫아 둔 채로 끝났으면 클럽 방송도 저절로 켜지 않는다
    if (msg && seen) this.w.toast(msg);
    this.emit();
  }
  /** 창에 보이기 시작했거나 가려졌다 (닫기 · 마피아 · 몰컴 모드). 따로 보는 영상은 가려진 동안 멈춰 있고 남에게도 안 보인다. 다시 보이면 멈춘 데부터 이어진다 */
  setOn(on: boolean): void {
    const o = this.own, now = serverNow();
    if (o && !on && o.p === undefined) this.own = clip(o.v, o.t, o.at, tvAt(o, now));
    else if (o && on && !this.on && o.p !== undefined) this.own = clip(o.v, o.t, now - o.p * 1000);
    this.on = on;
    // 남이 같이 볼 수 있게 접속 표시에 싣는다. 달라졌을 때만
    const s = on && this.mode === 'own' && !this.alone ? this.own : null, key = JSON.stringify(s);
    if (key === this.sent) return;
    this.sent = key;
    this.w.net.setTv(s);
  }
}
