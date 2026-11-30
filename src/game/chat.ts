import { ref, push, update, remove, query, orderByChild, endAt, limitToFirst, get, onChildAdded, serverTimestamp } from 'firebase/database';
import { db } from '../firebase/app';
import { serverNow, onNewChild } from '../firebase/db';
import { uidByNick } from '../firebase/auth';
import { CHAT_MAX_LEN, MSG_MIN_INTERVAL_MS } from '../shared/config';
import type { ChatMsg, WhisperMsg, GhostMsg } from '../shared/types';
import type { WorldCtx } from './state';
import { MAIN_MAP_ID } from '../shared/maps';

export class Chat {
  private unsubs: (() => void)[] = [];
  private lastSent = 0;
  private lastText = ''; // 마지막으로 보낸 글의 본문 (send 의 "끝 글자 되풀이" 확인용)
  private lastWhisperFrom: string | null = null;
  private whisperTo: string | null = null; // 마지막으로 귓속말을 보낸 상대 uid. 일반 채팅을 보내면 풀린다 (2026-11-12)
  private trimTimer = 0;

  constructor(private w: WorldCtx) {}

  start(): void {
    const w = this.w;
    // 과거 기록은 불러오지 않는다: 내가 들어온 뒤에 쓰인 메시지만 받는다
    this.unsubs.push(onNewChild('chat/public', serverNow(), 30, (s) => this.onPublic(s.val() as ChatMsg)));
    this.unsubs.push(onChildAdded(ref(db, `chat/whisper/${w.uid}`), (s) => {
      const m = s.val() as WhisperMsg;
      remove(s.ref).catch(() => {});
      this.onWhisper(m);
    }));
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
  private onPublic(m: ChatMsg): void {
    const w = this.w;
    const self = m.u === w.uid;
    w.events.emit('log', { channel: 'near', uid: m.u, from: m.n, text: m.t, ts: m.ts, self });
    const at = this.senderTile(m.u, m.x, m.y, m);
    if (!self && at && w.isTileVisible(at[0], at[1])) w.setBubble(m.u, { text: m.t, kind: 'near', at: performance.now() });
  }

  private onWhisper(m: WhisperMsg): void {
    const w = this.w;
    this.lastWhisperFrom = m.fn;
    w.events.emit('log', { channel: 'w', uid: m.f, from: m.fn, to: w.profile.nick, text: m.t, ts: m.ts });
    const at = this.senderTile(m.f, m.x, m.y);
    if (at && w.isTileVisible(at[0], at[1])) w.setBubble(m.f, { text: m.t, kind: 'w', at: performance.now() });
  }

  // 채팅창을 열 때 미리 넣어 둘 글: 마지막에 보낸 것이 귓속말이고 그 상대가 아직 접속해 있으면 "/w 닉 " (2026-11-12, 귓속말로 대화를 이어 가기 불편하다는 요청)
  // 받은 귓속말로는 바뀌지 않는다: 일반 채팅을 치려다 귓속말로 나가지 않게, 내가 보냈을 때만
  stickyPrefix(): string | null {
    const uid = this.whisperTo;
    if (!uid) return null;
    if (!this.w.players.has(uid)) { this.whisperTo = null; return null; }
    return `/w ${this.w.nickOf(uid)} `;
  }

  async send(raw: string): Promise<void> {
    const w = this.w;
    let text = raw.trim();
    if (!text) return;
    const now = Date.now();
    if (now - this.lastSent < MSG_MIN_INTERVAL_MS) {
      // 한글을 조합하던 중에 Enter 를 누르면 기기에 따라 입력창의 Enter 처리가 한 번 더 돈다: 처음엔 글 전체, 그다음엔 조합 중이던 끝 글자만.
      // 그 끝 글자는 안내 없이 버린다 (2026-11-17)
      if (text.length === 1 && this.lastText.endsWith(text)) return;
      w.toast('너무 빠르게 보내고 있습니다.', true); return;
    }
    let channel: 'near' | 'w' = 'near';
    let targetNick = '';
    const m = /^\/(w|all|r)\b\s*(.*)$/s.exec(text);
    if (m) {
      const cmd = m[1];
      const rest = m[2].trim();
      if (cmd === 'all') { text = rest; } // 예전 명령: 이제 기본 채팅이 모두에게 보이므로 그냥 보낸다
      else if (cmd === 'r') {
        if (!this.lastWhisperFrom) { w.toast('답장할 귓속말이 없습니다.', true); return; }
        channel = 'w'; targetNick = this.lastWhisperFrom; text = rest;
      } else {
        const sp = rest.indexOf(' ');
        if (sp < 0) { w.toast('사용법: /w 닉네임 메시지', true); return; }
        channel = 'w'; targetNick = rest.slice(0, sp).trim(); text = rest.slice(sp + 1).trim();
      }
    } else if (text.startsWith('/')) { w.toast('알 수 없는 명령어입니다. (/w /r)', true); return; }
    if (!text) return;
    // 포탈로 맵을 옮기는 중: 공개 채팅의 m 이 presence 의 맵과 어긋날 수 있어(규칙이 거부) 보내지 않는다. 귓속말은 맵과 무관
    if (channel === 'near' && w.switching) { w.toast('맵을 옮기는 중이라 보내지 않았습니다. 잠시 후 다시 보내 주세요.', true); return; }
    if (text.length > CHAT_MAX_LEN) text = text.slice(0, CHAT_MAX_LEN);
    // 보낸 시각은 기다리는 일(await) 앞에서 적는다. 귓속말은 아래에서 닉네임을 찾느라 서버를 한 번 다녀오는데, 그 뒤에 적던 때에는
    // 그 사이에 들어온 두 번째 전송(위의 끝 글자)이 간격 제한에 안 걸리고 "/w" 없이 공개 채팅으로 나갔다 (2026-11-17, 채팅 로그에서 하루 6건)
    this.lastSent = now; this.lastText = text;
    const base = { u: w.uid, n: w.profile.nick, ts: serverTimestamp() };
    const logKey = push(ref(db, 'logs/chat')).key!;
    const upd: Record<string, unknown> = {};

    // 그림방 안: 일반 채팅은 방 채팅(= 정답 입력)으로 간다. 방 사람에게만 보인다 (draw.ts chatUpdate. 글이면 못 보내는 까닭이다)
    const room = channel === 'near' ? this.roomChat(text, logKey) : null;
    if (typeof room === 'string') { w.toast(room, true); return; }
    if (room) {
      Object.assign(upd, room);
      this.whisperTo = null;
    } else if (channel === 'near' && this.isGhost()) {
      // 마피아 유령: 유령끼리만 보이는 채팅 (mafia/chat, 규칙이 죽은 참가자만 쓰게 한다)
      const key = push(ref(db, 'mafia/chat')).key!;
      upd[`mafia/chat/${key}`] = { ...base, t: text };
      upd[`logs/chat/${logKey}`] = { ...base, c: 'g', t: text };
      this.whisperTo = null;
      w.setBubble(w.uid, { text, kind: 'near', at: performance.now() });
    } else if (channel === 'near') {
      const key = push(ref(db, 'chat/public')).key!;
      upd[`chat/public/${key}`] = { ...base, t: text, c: channel, x: w.me.x, y: w.me.y, ...(w.mapId === MAIN_MAP_ID ? {} : { m: w.mapId }) }; // m: 규칙이 내 presence 의 맵과 대조 (없으면 기본 맵)
      upd[`logs/chat/${logKey}`] = { ...base, c: channel, t: text };
      upd[`users/${w.uid}/lastMsg`] = serverTimestamp();
      this.whisperTo = null; // 일반 채팅을 보냈다: 다음에 채팅창을 열 때 귓속말 상대를 미리 넣지 않는다
      // 내 말풍선은 즉시 표시
      w.setBubble(w.uid, { text, kind: channel, at: performance.now() });
    } else {
      const toUid = await uidByNick(targetNick);
      if (!toUid) { w.toast(`'${targetNick}' 닉네임을 찾을 수 없습니다.`, true); return; }
      if (toUid === w.uid) { w.toast('자기 자신에게는 귓속말을 보낼 수 없습니다.', true); return; }
      if (!w.players.has(toUid)) { w.toast(`'${targetNick}' 님은 지금 접속 중이 아닙니다.`, true); return; }
      // 마피아 유령은 게임이 끝날 때까지 살아 있는 참가자에게 귓속말을 못 보낸다 (2026-11-30: 유령에게 모두의 직업을 보여 주게 되면서. 화면이 막는다: 규칙은 그대로)
      if (this.ghostMute(toUid)) { w.toast('👻 유령은 게임이 끝날 때까지 살아 있는 참가자에게 귓속말을 보낼 수 없어요.', true); return; }
      const toNick = w.nickOf(toUid);
      const key = push(ref(db, `chat/whisper/${toUid}`)).key!;
      upd[`chat/whisper/${toUid}/${key}`] = { f: w.uid, fn: w.profile.nick, t: text, ts: serverTimestamp(), x: w.me.x, y: w.me.y };
      upd[`logs/chat/${logKey}`] = { ...base, c: 'w', to: toUid, toNick, t: text };
      upd[`users/${w.uid}/lastMsg`] = serverTimestamp();
      w.events.emit('log', { channel: 'w', uid: w.uid, from: w.profile.nick, to: toNick, text, ts: serverNow(), self: true });
      this.whisperTo = toUid;
      w.setBubble(w.uid, { text, kind: 'w', at: performance.now() });
    }
    try {
      await update(ref(db), upd);
    } catch (e) {
      console.warn('chat send failed', e);
      if (room) this.roomChatFailed();
      w.toast('메시지를 보내지 못했습니다.', true);
    }
  }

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
