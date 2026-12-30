import { ref, push, update, remove, query, orderByChild, endAt, limitToFirst, get, onChildAdded, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, onNewChild } from '../firebase/db';
import { callServer, SERVER_URL } from '../firebase/server';
import { CHAT_MAX_LEN, MSG_MIN_INTERVAL_MS } from '../shared/config';
import type { ChatMsg, WhisperMsg, GhostMsg } from '../shared/types';
import type { LogEntry, WorldCtx } from './state';
import { MAIN_MAP_ID } from '../shared/maps';
import { canErase, eraseFailText } from '../shared/erase';
import { parseChat, typedCommand, closeNick, sameNick, WHISPER_KEEP_MS } from '../shared/whisper';

export interface Partner { uid: string; nick: string }
// 보내지 않은 까닭과 고를 것 (ui.ts 가 입력칸 바로 위에 띄운다. 친 글은 입력칸에 그대로 남는다). to: 이 사람에게 이 글을 귓속말로 · all: 모두에게 이 글을
export interface ChatStop { say: string; to?: Partner & { text: string }; all?: string }
type Reading = { drop: true } | { stop: ChatStop } | { text: string; to: Partner | null };

export class Chat {
  private unsubs: (() => void)[] = [];
  private lastSent = 0;
  private lastText = ''; // 마지막으로 보낸 글의 본문 (send 의 "끝 글자 되풀이" 확인용)
  private lastWhisperFrom: Partner | null = null;
  private trimTimer = 0;

  constructor(private w: WorldCtx) {}

  start(): void {
    const w = this.w;
    // 과거 기록은 불러오지 않는다: 내가 들어온 뒤에 쓰인 메시지만 받는다
    this.unsubs.push(onNewChild('chat/public', serverNow(), 30, (s) => this.onPublic(s.key!, s.val() as ChatMsg)));
    this.unsubs.push(onChildAdded(ref(db, `chat/whisper/${w.uid}`), (s) => {
      const m = s.val() as WhisperMsg;
      remove(s.ref).catch(() => {});
      this.onWhisper(s.key!, m);
    }));
    this.recall();
    this.trimTimer = window.setInterval(() => this.maybeTrim(), 10 * 60 * 1000);
    window.setTimeout(() => this.maybeTrim(), 20000);
  }

  stop(): void {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.ghostUnsub?.(); this.ghostUnsub = null;
    clearInterval(this.trimTimer);
  }

  // 말풍선을 띄울 보낸 사람 자리: 지금 나와 같은 맵에 있을 때만 (다른 맵 좌표가 내 화면에 겹쳐 보이지 않게)
  private senderTile(uid: string, fx: number, fy: number, sentOn?: { m?: string | null }): [number, number] | null {
    const w = this.w;
    if (sentOn && !w.onMyMap(sentOn)) return null;
    const p = w.players.get(uid);
    if (!p) return sentOn ? [fx, fy] : null;
    return w.onMyMap(p.st) ? [p.toX, p.toY] : null;
  }

  // 기본 채팅은 거리·맵과 상관없이 접속자 모두에게 보인다 (2026-11-03, 사용자 결정: 전체 채팅 채널을 따로 두지 않는다).
  // 말풍선은 보낸 사람이 같은 맵의 화면 안에 있을 때만. 옛 클라이언트가 보낸 c:'all' 도 같은 취급. m 이 없으면 기본 맵에서 보낸 것
  private onPublic(id: string, m: ChatMsg): void {
    const w = this.w;
    if (m.del) { w.events.emit('erase', { id: m.del, uid: m.u, admin: m.a === 1 }); return; } // 글이 아니라 지웠다는 표시
    const self = m.u === w.uid;
    w.events.emit('log', { channel: 'near', uid: m.u, from: m.n, text: m.t, ts: m.ts, self, id });
    const at = this.senderTile(m.u, m.x, m.y, m);
    if (!self && at && w.isTileVisible(at[0], at[1])) { w.setBubble(m.u, { text: m.t, kind: 'near', at: performance.now(), id }); w.speak(m.u, m.t); } // 목소리도 말풍선이 보이는 사람의 것만
  }

  private onWhisper(id: string, m: WhisperMsg): void {
    const w = this.w;
    if (m.del) { w.events.emit('erase', { id: m.del, uid: m.f, admin: false }); return; }
    this.lastWhisperFrom = { uid: m.f, nick: m.fn };
    w.events.emit('log', { channel: 'w', uid: m.f, from: m.fn, to: w.profile.nick, text: m.t, ts: m.ts, id });
    const at = this.senderTile(m.f, m.x, m.y);
    if (at && w.isTileVisible(at[0], at[1])) w.setBubble(m.f, { text: m.t, kind: 'w', at: performance.now(), id });
  }

  // 지우기 (2026-12-22): 내가 보낸 글·귓속말, 관리자는 모두에게 보이는 남의 글도. 확인하고 지우는 일은 서버 도우미가 한다 (shared/erase.ts)
  canErase(e: LogEntry): boolean { return !!SERVER_URL && canErase(e, this.w.isAdmin); }
  async erase(e: LogEntry): Promise<boolean> {
    const w = this.w;
    if (!e.id || !e.uid) return false;
    const r = await callServer('chatDelete', { k: e.id });
    if (!r.ok) { w.toast(eraseFailText(r.code), true); return false; }
    w.events.emit('erase', { id: e.id, uid: e.uid, admin: e.uid !== w.uid }); // 모두에게 보이는 글은 표시로도 온다 (두 번 와도 같다). 내가 보낸 귓속말은 표시가 상대에게만 간다
    return true;
  }

  // ---- 귓속말의 받는 사람 (2026-12-30. 글을 푸는 것은 shared/whisper.ts) ----
  // 받는 사람을 글에서 떼어 따로 들고 있고, 화면은 입력칸 앞의 칩으로 늘 보여 준다. 정해져 있는 동안에는 치는 글이 그 사람에게만 간다: 상대가 나가도 모두에게 새지 않고, 보내지 않은 채 남는다.
  // 정하는 길: 이름을 누르거나 메뉴의 귓속말 · "/w 닉 " · "/r " · 귓속말을 보냄. 푸는 길: 칩의 ✕ · Alt+1 · "/all 글". 받은 귓속말로는 바뀌지 않는다 (일반 채팅을 치려다 귓속말로 나가지 않게)
  private partner: Partner | null = null;
  private drawn = '';                 // 지금 칩에 그려진 것 (달라졌을 때만 다시 그린다)
  onPartner: () => void = () => {};   // 칩을 다시 그린다 (world 가 HUD 에 잇는다)
  whom(): { nick: string; here: boolean } | null { const p = this.partner; return p && { nick: this.nickNow(p), here: this.w.players.has(p.uid) }; }
  private nickNow(p: Partner): string { return this.w.players.has(p.uid) ? this.w.nickOf(p.uid) : p.nick; } // 닉네임을 바꿨으면 지금 이름으로
  setPartner(p: Partner | null): void {
    this.partner = p;
    try { if (p) sessionStorage.setItem(this.keep, JSON.stringify({ ...p, at: Date.now() })); else sessionStorage.removeItem(this.keep); } catch { /* ignore */ }
    this.showPartner();
  }
  private get keep(): string { return `mv-whisper-${this.w.uid}`; }
  private showPartner(): void { const v = JSON.stringify(this.whom()); if (v !== this.drawn) { this.drawn = v; this.onPartner(); } }
  // 새로고침(새 버전이 나와 저절로 하는 것 포함)한 뒤에도 하던 귓속말의 상대를 이어 간다. 같은 탭에서만, 10분 안에만
  private recall(): void {
    try {
      const v = JSON.parse(sessionStorage.getItem(this.keep) || 'null') as (Partner & { at: number }) | null;
      if (v && typeof v.uid === 'string' && typeof v.nick === 'string' && Date.now() - v.at < WHISPER_KEEP_MS) this.partner = { uid: v.uid, nick: v.nick };
    } catch { /* ignore */ }
    this.showPartner();
  }
  // 접속자가 바뀔 때마다 (걸음마다 온다): 상대가 나갔거나 돌아왔으면 칩을 고친다
  private seen = new Map<string, string>(); // 이번 접속에서 본 사람들 (uid → 닉네임). 방금 나간 사람의 이름도 알아보려고
  private seenAt = -1e9;
  seePlayers(): void {
    if (this.partner) this.showPartner();
    const now = performance.now();
    if (now - this.seenAt < 3000) return;
    this.seenAt = now;
    for (const p of this.w.players.values()) if (p.st?.n) this.seen.set(p.uid, p.st.n);
  }
  private online(nick: string): Partner | null { for (const p of this.w.players.values()) if (p.st?.n && sameNick(p.st.n, nick)) return { uid: p.uid, nick: p.st.n }; return null; }
  private near(nick: string): Partner | null { const n = closeNick(nick, [...this.w.players.values()].map((p) => p.st?.n ?? '')); return n ? this.online(n) : null; }
  // 치는 도중: "/w 닉 " 까지 쳤고 그 사람이 접속해 있으면 칩으로 옮기고 남은 글을 돌려준다. 아니면 null (입력칸을 건드리지 않는다)
  typed(value: string): string | null {
    const c = typedCommand(value);
    if (!c) return null;
    const p = 'to' in c ? this.online(c.to) : this.lastWhisperFrom && this.w.players.has(this.lastWhisperFrom.uid) ? this.lastWhisperFrom : null;
    if (!p) return null;
    this.setPartner(p);
    return c.rest;
  }

  // 친 글을 어디로 보낼지 정한다. 기다리는 일(await)이 없다: 서버에 묻지 않고 접속자 목록만 본다
  private read(raw: string): Reading {
    const w = this.w, text = raw.trim();
    if (!text) return { drop: true };
    if (Date.now() - this.lastSent < MSG_MIN_INTERVAL_MS) {
      // 한글을 조합하던 중에 Enter 를 누르면 기기에 따라 입력창의 Enter 처리가 한 번 더 돈다: 처음엔 글 전체, 그다음엔 조합 중이던 끝 글자만.
      // 그 끝 글자는 안내 없이 버린다 (2026-11-17)
      return text.length === 1 && this.lastText.endsWith(text) ? { drop: true } : { stop: { say: '너무 빠르게 보내고 있습니다.' } };
    }
    const known = (x: string): boolean => !!this.online(x) || !!this.near(x) || [...this.seen.values()].some((n) => sameNick(n, x));
    const p = parseChat(text, known);
    if (p.kind === 'bad') return { stop: { say: '알 수 없는 명령이에요. 귓속말은 이름을 누르거나 /w 닉네임 글, 답장은 /r 글이에요.' } };
    if (p.kind === 'all') return { text: p.text, to: null };
    if (p.kind === 'say') return this.partner ? this.aim(this.partner, p.text) : { text: p.text, to: null };
    if (p.kind === 'reply') return this.lastWhisperFrom ? this.aim(this.lastWhisperFrom, p.text) : { stop: { say: '답장할 귓속말이 없어요.' } };
    if (p.kind === 'to' && !p.nick) return { stop: { say: '누구에게 보낼지 적어 주세요. 예: /w 닉네임 안녕하세요' } };
    if (p.kind === 'to' && sameNick(p.nick, w.profile.nick)) return { stop: { say: '자기 자신에게는 귓속말을 보낼 수 없어요.' } };
    const exact = this.online(p.nick), to = exact ?? this.near(p.nick);
    if (p.kind === 'to' && exact) return this.aim(exact, p.text);
    if (to && p.text && !this.ghostMute(to.uid)) return { stop: { say: `${to.nick} 님에게 귓속말로 보낼까요?`, to: { ...to, text: p.text }, ...(p.kind === 'maybe' ? { all: text } : {}) } };
    if (p.kind === 'to') return { stop: { say: `'${p.nick}' 님은 지금 접속해 있지 않아서 보내지 않았어요.` } };
    return { stop: { say: '귓속말 같아서 보내지 않았어요. 모두에게 보낼까요?', all: text } };
  }
  private aim(p: Partner, text: string): Reading {
    const to = { uid: p.uid, nick: this.nickNow(p) };
    if (!this.w.players.has(to.uid)) return { stop: { say: `${to.nick} 님이 나가서 보내지 않았어요. 글은 그대로 있어요.` } };
    // 마피아 유령은 게임이 끝날 때까지 살아 있는 참가자에게 귓속말을 못 보낸다 (2026-11-30: 유령에게 모두의 직업을 보여 주게 되면서. 화면이 막는다: 규칙은 그대로)
    if (this.ghostMute(to.uid)) return { stop: { say: '👻 유령은 게임이 끝날 때까지 살아 있는 참가자에게 귓속말을 보낼 수 없어요.' } };
    return { text, to };
  }
  // 입력칸이 보내기 전에 묻는다: 보내면 안 되는 글이면 까닭과 고를 것 (글은 입력칸에 그대로 남는다). 보내도 되면 null
  check(raw: string): ChatStop | null { const r = this.read(raw); return 'stop' in r ? r.stop : null; }

  async send(raw: string): Promise<void> {
    const r = this.read(raw);
    if ('drop' in r) return;
    if ('stop' in r) { this.w.toast(r.stop.say, true); return; }
    if (!r.to && this.guide(r.text)) { this.lastSent = Date.now(); this.lastText = r.text; return; } // "?각성": 답을 나에게만 보여 주고 보내지 않는다
    await this.post(r.text, r.to);
  }
  // 물음에 답했다 (ChatStop): 그 사람에게(to) 또는 모두에게(null)
  // 묻는 사이에 그 사람이 나갔을 수 있다: 그러면 보내지 않고 까닭을 돌려준다 (입력칸은 친 글을 지우지 않는다)
  choose(text: string, to: Partner | null): ChatStop | null {
    const r = to ? this.aim(to, text) : null;
    if (r && 'stop' in r) return r.stop;
    void this.post(text, to);
    return null;
  }

  private async post(text: string, to: Partner | null): Promise<void> {
    const w = this.w, now = Date.now(), channel: 'near' | 'w' = to ? 'w' : 'near';
    if (!text) { this.setPartner(to); return; } // "/w 닉" 만 쳤다: 받는 사람만 정한다. "/all" 만 쳤다: 모두에게로 돌아간다
    // 포탈로 맵을 옮기는 중: 공개 채팅의 m 이 presence 의 맵과 어긋날 수 있어(규칙이 거부) 보내지 않는다. 귓속말은 맵과 무관
    if (channel === 'near' && w.switching) { w.toast('맵을 옮기는 중이라 보내지 않았습니다. 잠시 후 다시 보내 주세요.', true); return; }
    if (text.length > CHAT_MAX_LEN) text = text.slice(0, CHAT_MAX_LEN);
    // 보낸 시각은 기다리는 일(await) 앞에서 적는다. 전에는 귓속말이 닉네임을 찾느라 서버를 한 번 다녀온 뒤에 적어서, 그 사이에 들어온 두 번째 전송(read 의 끝 글자)이
    // 간격 제한에 안 걸리고 "/w" 없이 공개 채팅으로 나갔다 (2026-11-17, 채팅 로그에서 하루 6건)
    this.lastSent = now; this.lastText = text;
    const base = { u: w.uid, n: w.profile.nick, ts: serverTimestamp() };
    const logKey = push(ref(db, 'logs/chat')).key!; // 일반 채팅·귓속말은 글도 이 열쇠로 적는다: 지울 때 서버 도우미가 기록으로 누가 누구에게 쓴 글인지 안다
    const upd: Record<string, unknown> = {};
    let told = false; // 모두에게 보이는 글인가

    // 그림방 안: 일반 채팅은 방 채팅(= 정답 입력)으로 간다. 방 사람에게만 보인다 (draw.ts chatUpdate. 글이면 못 보내는 까닭이다)
    const room = channel === 'near' ? this.roomChat(text, logKey) : null;
    if (typeof room === 'string') { w.toast(room, true); return; }
    if (room) {
      Object.assign(upd, room);
    } else if (channel === 'near' && this.isGhost()) {
      // 마피아 유령: 유령끼리만 보이는 채팅 (mafia/chat, 규칙이 죽은 참가자만 쓰게 한다)
      const key = push(ref(db, 'mafia/chat')).key!;
      upd[`mafia/chat/${key}`] = { ...base, t: text };
      upd[`logs/chat/${logKey}`] = { ...base, c: 'g', t: text };
      w.setBubble(w.uid, { text, kind: 'near', at: performance.now() });
    } else if (channel === 'near') {
      upd[`chat/public/${logKey}`] = { ...base, t: text, c: channel, x: w.me.x, y: w.me.y, ...(w.mapId === MAIN_MAP_ID ? {} : { m: w.mapId }) }; // m: 규칙이 내 presence 의 맵과 대조 (없으면 기본 맵)
      upd[`logs/chat/${logKey}`] = { ...base, c: channel, t: text };
      upd[`users/${w.uid}/lastMsg`] = serverTimestamp();
      told = true;
      // 내 말풍선은 즉시 표시
      w.setBubble(w.uid, { text, kind: channel, at: performance.now(), id: logKey });
      w.speak(w.uid, text);
    } else {
      const { uid: toUid, nick: toNick } = to!;
      upd[`chat/whisper/${toUid}/${logKey}`] = { f: w.uid, fn: w.profile.nick, t: text, ts: serverTimestamp(), x: w.me.x, y: w.me.y };
      upd[`logs/chat/${logKey}`] = { ...base, c: 'w', to: toUid, toNick, t: text };
      upd[`users/${w.uid}/lastMsg`] = serverTimestamp();
      w.events.emit('log', { channel: 'w', uid: w.uid, from: w.profile.nick, to: toNick, text, ts: serverNow(), self: true, id: logKey });
      w.setBubble(w.uid, { text, kind: 'w', at: performance.now(), id: logKey });
    }
    this.setPartner(to); // 귓속말을 보냈으면 그 사람에게 이어 가고, 모두에게 보냈으면 풀린다
    try {
      await update(ref(db), upd);
      if (told) w.events.emit('did', 'chat', 1); // 미션 · 첫걸음 (2026-12-30): 모두에게 보이는 채팅만
    } catch (e) {
      console.warn('chat send failed', e);
      if (room) this.roomChatFailed();
      w.toast('메시지를 보내지 못했습니다.', true);
    }
  }

  // "?낱말" 로 물었나 (world 가 잇는다. 2026-12-30, shared/guide.ts askInChat): 답을 보여 줬으면 true
  guide: (text: string) => boolean = () => false;
  // 마피아 유령 채팅: 유령일 때만 구독한다 (world 가 켜고 끈다)
  isGhost: () => boolean = () => false;
  ghostMute: (toUid: string) => boolean = () => false; // 유령이 그 사람에게 귓속말을 보낼 수 없나 (world 가 잇는다: MafiaMgr.ghostMuted)
  // 그림방 채팅 (world 가 잇는다): 방 안이 아니면 null, 보낼 수 있으면 한 번에 쓸 칸들, 못 보내면 그 까닭
  roomChat: (text: string, logKey: string) => Record<string, unknown> | string | null = () => null;
  roomChatFailed: () => void = () => {};
  private ghostUnsub: (() => void) | null = null;
  watchGhostChat(on: boolean): void {
    if (!on) { this.ghostUnsub?.(); this.ghostUnsub = null; return; }
    if (this.ghostUnsub) return;
    this.ghostUnsub = onNewChild('mafia/chat', serverNow() - 60000, 30, (s) => {
      const m = s.val() as GhostMsg;
      if (!m) return;
      this.w.events.emit('log', { channel: 'g', uid: m.u, from: m.n, text: m.t, ts: m.ts, self: m.u === this.w.uid });
      if (m.u !== this.w.uid) this.w.setBubble(m.u, { text: m.t, kind: 'near', at: performance.now() });
    });
  }
  systemMessage(text: string): void {
    this.w.events.emit('log', { channel: 'sys', from: '', text, ts: serverNow() });
  }

  // 가장 오래 접속한 사람이 오래된 공개 채팅을 정리 (2시간 이전, 최대 100개씩)
  private async maybeTrim(): Promise<void> {
    const w = this.w;
    let oldest = w.joinedAt, oldestUid = w.uid;
    for (const p of w.players.values()) if (p.st.j && p.st.j < oldest) { oldest = p.st.j; oldestUid = p.uid; }
    if (oldestUid !== w.uid) return;
    try {
      const cutoff = serverNow() - 2 * 60 * 60 * 1000;
      const q = query(ref(db, 'chat/public'), orderByChild('ts'), endAt(cutoff), limitToFirst(100));
      const s = await get(q);
      if (!s.exists()) return;
      const upd: Record<string, null> = {};
      s.forEach((c) => { upd[`chat/public/${c.key}`] = null; });
      await update(ref(db), upd);
    } catch { /* 권한/네트워크 오류는 무시 */ }
  }
}
