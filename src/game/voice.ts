// 목소리 틀기 (2026-12-23, v107): 목소리 팩의 채팅 소리와 확성기. 무엇을 어떤 차례로 내는지는 shared/voice.ts · shared/mega.ts 가 정하고, 여기서는 소리를 받아서 튼다.
//  - 게임 소리가 켜져 있고 화면이 앞에 있을 때만 난다 (audio.ts voiceOut). 상점의 들어보기만 꺼 두었어도 난다.
//  - 소리 파일은 처음 쓸 때 한 번 받아 기억한다. 못 받으면 조용히 넘어가고 30초 뒤부터 다시 받아 본다.
//  - 한 사람의 목소리는 한 번에 하나다: 새 글을 치면 앞의 것을 끊는다. 여럿이 한꺼번에 떠들어도 넷까지만 난다.
// 모듈을 읽을 때는 아무것도 만들지 않는다 (Node 의 테스트에서도 불러온다).
import { voiceDone, voiceOut } from './audio';
import { VOICE_DIR, gameNote, gameShape, voiceNotes, voiceTones, type Voice } from '../shared/voice';
import { megaFile } from '../shared/mega';

// ---------- 파일 받기 ----------
interface Clip { buf: AudioBuffer; t0: number } // t0: 조각이 시작하는 자리(초. 조각 묶음의 신호음을 찾아 정한다)
const clips = new Map<string, Promise<Clip | null>>();
const failedAt = new Map<string, number>();
const RETRY_MS = 30000;
// 옛 사파리는 약속(Promise)을 돌려주지 않고 콜백으로만 알려 준다: 두 방식을 다 받는다
const decode = (ac: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> => new Promise((ok, no) => { void ac.decodeAudioData(data, ok, no)?.catch?.(no); });
/** 조각 묶음의 맨 앞에 넣어 둔 짧은 신호음을 찾는다: MP3 는 기기마다 앞에 붙는 빈 자리의 길이가 달라서, 그만큼 밀린 것을 바로잡는다 */
export function findMark(d: Float32Array, rate: number): number {
  const end = Math.min(d.length, Math.floor(rate * 0.5));
  let top = 0;
  for (let i = 0; i < end; i++) top = Math.max(top, Math.abs(d[i]));
  for (let i = 0; i < end; i++) if (Math.abs(d[i]) > top * 0.5) return i / rate;
  return 0;
}
function clip(ac: AudioContext, url: string, marked: boolean): Promise<Clip | null> {
  const have = clips.get(url);
  if (have) return have;
  if (performance.now() - (failedAt.get(url) ?? -1e9) < RETRY_MS) return Promise.resolve(null);
  const p = fetch(url).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }).then((b) => decode(ac, b))
    .then((buf): Clip => ({ buf, t0: marked ? findMark(buf.getChannelData(0), buf.sampleRate) : 0 }))
    .catch((e) => { console.warn('소리 파일을 받지 못했습니다', e); clips.delete(url); failedAt.set(url, performance.now()); return null; });
  clips.set(url, p);
  if (clips.size > 40) clips.delete(clips.keys().next().value!); // 확성기 파일이 끝없이 쌓이지 않게 (다시 쓰면 브라우저가 기억한 것을 꺼내 온다)
  return p;
}

// ---------- 웅얼웅얼 ----------
// 조각 묶음의 짜임 (만드는 도구와 같은 숫자여야 한다): 신호음에서 PIECE_FROM 초 뒤부터 PIECE_GAP 초마다 하나씩
export const PIECE_FROM = 0.2, PIECE_GAP = 0.16, PIECE_LEN = 0.135;
interface Talk { stop(): void; until: number }
const talking = new Map<string, Talk>();
const MAX_TALKERS = 4;
const gameBufs = new Map<string, AudioBuffer>();
function gameBuf(ac: AudioContext, hz: number, step: number, p: number): AudioBuffer {
  const s = gameShape(p), key = `${hz}-${s.key}-${ac.sampleRate}`;
  let b = gameBufs.get(key);
  if (!b) { const y = gameNote(hz, step, s, ac.sampleRate); b = ac.createBuffer(1, y.length, ac.sampleRate); b.getChannelData(0).set(y); gameBufs.set(key, b); }
  return b;
}
/** 글을 소리로 이어 붙여 예약한다. 끝나는 시각(맥락 시각)과 끊는 함수를 돌려준다. 소리를 재는 시험(OfflineAudioContext)도 이것을 부른다 */
export function schedule(ac: BaseAudioContext, out: AudioNode, v: Voice, text: string, sound: Clip | null, from: number, vol = 1): Talk | null {
  const tone = voiceTones(v.pack)[v.tone];
  if (!tone) return null;
  const notes = voiceNotes(text, tone.step);
  if (!notes.length || (tone.file && !sound)) return null;
  const bus = ac.createGain(); bus.gain.value = vol; bus.connect(out);
  const srcs: AudioBufferSourceNode[] = [];
  let end = from;
  for (const n of notes) {
    const t = from + n.at, s = ac.createBufferSource(), g = ac.createGain();
    s.playbackRate.value = n.bend; s.connect(g); g.connect(bus);
    if (tone.file) {
      const dur = Math.min(tone.step * 1.65, PIECE_LEN / n.bend);
      s.buffer = sound!.buf;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.003); g.gain.setValueAtTime(1, t + dur - 0.03); g.gain.linearRampToValueAtTime(0, t + dur);
      s.start(t, sound!.t0 + PIECE_FROM + n.p * PIECE_GAP, (dur + 0.01) * n.bend);
      end = Math.max(end, t + dur);
    } else {
      s.buffer = gameBuf(ac as AudioContext, tone.hz!, tone.step, n.p);
      s.start(t);
      end = Math.max(end, t + s.buffer.duration / n.bend);
    }
    srcs.push(s);
  }
  srcs[srcs.length - 1].onended = () => bus.disconnect();
  return { until: end, stop: () => { const t = ac.currentTime; bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + 0.03); for (const s of srcs) try { s.stop(t + 0.04); } catch { /* 이미 끝났다 */ } } };
}
const fileOf = (v: Voice): string | null => { const f = voiceTones(v.pack)[v.tone]?.file; return f ? `${VOICE_DIR}/${f}.mp3` : null; };

/** 누가(who) 채팅을 쳤다. vol: 거리에 따른 크기 (0~1) */
export async function sayChat(who: string, v: Voice, text: string, vol: number): Promise<void> {
  const o = voiceOut();
  if (!o || vol <= 0.02) return;
  const asked = performance.now(), url = fileOf(v), sound = url ? await clip(o.ac, url, true) : null;
  if (performance.now() - asked > 1500 || !voiceOut()) return; // 파일을 받느라 늦었으면 이번 글은 넘어간다 (한참 뒤에 엉뚱하게 떠들지 않게)
  const now = o.ac.currentTime;
  talking.get(who)?.stop(); talking.delete(who);
  for (const [k, t] of talking) if (t.until <= now) talking.delete(k);
  if (talking.size >= MAX_TALKERS) return;
  const t = schedule(o.ac, o.bus, v, text, sound, now + 0.02, vol);
  if (t) talking.set(who, t);
}
/** 채팅 목소리를 껐다: 지금 나는 것도 멈춘다 */
export function hushVoices(): void { for (const t of talking.values()) t.stop(); talking.clear(); }
/** 내가 쓰는 목소리의 파일을 미리 받아 둔다 (첫 글부터 소리가 나게) */
export function warmVoice(v: Voice | null): void { const url = v && fileOf(v), o = url ? voiceOut() : null; if (url && o) void clip(o.ac, url, true); }

// ---------- 확성기 ----------
let mega: AudioBufferSourceNode | null = null;
/** 확성기 한 번을 튼다. 돌려주는 값은 길이(ms). 낼 수 없으면(소리를 껐거나 파일을 못 받음) 0 */
export async function playMega(l: number, v: number): Promise<number> {
  const o = voiceOut();
  if (!o) return 0;
  const c = await clip(o.ac, megaFile(l, v), false);
  if (!c || !voiceOut()) return 0;
  hushMega();
  mega = o.ac.createBufferSource(); mega.buffer = c.buf; mega.connect(o.bus); mega.start();
  return c.buf.duration * 1000;
}
export function hushMega(): void { try { mega?.stop(); } catch { /* 이미 끝났다 */ } mega = null; }

// ---------- 들어보기 (상점) ----------
// 누른 그 순간에 부른다. 한 번에 하나만 나고, 게임 소리를 꺼 두었어도 들린다. 들려준 길이(ms)를 돌려준다 (못 틀었으면 0)
let trying: { stop(): void } | null = null, tryId = 0;
export function stopTry(): void { trying?.stop(); trying = null; tryId++; }
async function tryOut(start: (o: { ac: AudioContext; bus: AudioNode }) => Promise<Talk | null>): Promise<number> {
  stopTry();
  const id = tryId, o = voiceOut(true);
  if (!o) return 0;
  const t = await start(o).catch(() => null);
  if (!t) { if (id === tryId) voiceDone(); return 0; }
  if (id !== tryId) { t.stop(); return 0; } // 받는 사이에 다른 것을 눌렀다
  trying = t;
  const ms = Math.max(0, (t.until - o.ac.currentTime) * 1000);
  window.setTimeout(() => { if (id === tryId) { trying = null; voiceDone(); } }, ms + 250);
  return ms;
}
export function tryVoice(v: Voice, text: string): Promise<number> {
  return tryOut(async (o) => { const url = fileOf(v), sound = url ? await clip(o.ac, url, true) : null; return schedule(o.ac, o.bus, v, text, sound, o.ac.currentTime + 0.05); });
}
export function tryMega(l: number, v: number): Promise<number> {
  return tryOut(async (o) => {
    const c = await clip(o.ac, megaFile(l, v), false);
    if (!c) return null;
    const s = o.ac.createBufferSource(), at = o.ac.currentTime + 0.05; s.buffer = c.buf; s.connect(o.bus); s.start(at);
    return { until: at + c.buf.duration, stop: () => { try { s.stop(); } catch { /* 이미 끝났다 */ } } };
  });
}
