// 채팅 목소리와 확성기 (2026-12-23, v107). 앞쪽은 글을 소리의 차례로 바꾸는 계산과 소리 파일, 뒤쪽은 진짜 게임 화면 둘을 메모리 데이터베이스에 붙이고(world-lib.mjs)
// 가짜 소리 장치를 끼워서, 한 사람이 친 글이 다른 사람의 화면에서 소리로 나는지까지 본다. 실제로 들리는 소리는 여기서 볼 수 없다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { DB, enter, field, pres, reset, settle, sleep } from './world-lib.mjs';

const V = await import('../src/shared/voice.ts');
const M = await import('../src/shared/mega.ts');
const S = await import('../src/shared/shop.ts');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ---- 가짜 소리 장치: 무엇을 언제 틀었는지만 적는다 ----
const HEARD = []; // { at 시작, off 파일에서의 자리, len 읽은 길이, rate 높낮이, src }
let CLOCK = 10;
const param = (v = 0) => ({ value: v, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, exponentialRampToValueAtTime() {} });
const node = (more = {}) => ({ out: null, connect(n) { this.out = n; return n; }, disconnect() {}, ...more });
class FakeAudio {
  constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = node(); FakeAudio.last = this; }
  get currentTime() { return CLOCK; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  createGain() { return node({ gain: param(1) }); }
  createDynamicsCompressor() { return node({ threshold: param(), ratio: param(), knee: param(), attack: param(), release: param() }); }
  createConvolver() { return node({ buffer: null }); }
  createBiquadFilter() { return node({ type: '', frequency: param(), Q: param(), gain: param() }); }
  createOscillator() { return node({ type: '', frequency: param(), detune: param(), start() {}, stop() {}, setPeriodicWave() {} }); }
  createBuffer(ch, n, rate) { const d = Array.from({ length: ch }, () => new Float32Array(n)); return { duration: n / rate, sampleRate: rate, length: n, getChannelData: (i) => d[i] }; }
  createBufferSource() {
    return node({ playbackRate: param(1), buffer: null, stopped: false,
      start(at = 0, off = 0, len) { if (this.buffer?.length !== 1) HEARD.push({ at, off, len, rate: this.playbackRate.value, src: this }); }, // 한 표본짜리는 소리 장치를 깨우는 빈 소리다
      stop() { this.stopped = true; } });
  }
  async decodeAudioData(data, ok) { // 받은 파일의 이름이 데이터에 들어 있다
    const b = this.createBuffer(1, 48000 * 28, 48000); b.name = Buffer.from(data).toString();
    b.getChannelData(0)[Math.round(48000 * 0.125)] = 0.9; // 신호음이 0.125초에 있다 (기기마다 밀리는 만큼)
    ok?.(b); return b;
  }
}
globalThis.window.AudioContext = FakeAudio;
const FETCHED = [];
let broken = false;
globalThis.fetch = async (u) => { FETCHED.push(String(u)); return broken ? { ok: false, status: 503 } : { ok: true, arrayBuffer: async () => Uint8Array.from(Buffer.from(String(u))).buffer }; };
const audio = await import('../src/game/audio.ts');
const voice = await import('../src/game/voice.ts');
const { prefs } = await import('../src/game/prefs.ts');
const busOf = (h) => h.src.out.out ?? h.src.out; // 조각 → 봉투 → 그 사람의 길
const hush = () => { HEARD.length = 0; };

// ───────────── 글 → 소리 ─────────────
test('글자: 받침은 빼고 비슷한 소리는 묶어서, 어떤 한글이든 조각 하나로 간다', () => {
  assert.equal(V.VOICE_PIECES, 168);
  const at = (c, v) => V.VOICE_CHO.indexOf(c) * V.VOICE_JUNG.length + V.VOICE_JUNG.indexOf(v);
  assert.equal(V.pieceOf('안'), at('ㅇ', 'ㅏ'));
  assert.equal(V.pieceOf('녕'), at('ㄴ', 'ㅕ'));
  assert.equal(V.pieceOf('쌩'), at('ㅅ', 'ㅐ'));
  assert.equal(V.pieceOf('와'), at('ㅇ', 'ㅘ'));
  assert.equal(V.pieceOf('뭐'), at('ㅁ', 'ㅓ'));
  const used = new Set();
  for (let c = 0xac00; c <= 0xd7a3; c++) { const p = V.pieceOf(String.fromCharCode(c)); assert.ok(p >= 0 && p < 168, String.fromCharCode(c)); used.add(p); }
  assert.equal(used.size, 168, '쓰이지 않는 조각이 없다');
});

test('글 → 소리의 차례: 글자마다 하나, 낱자·숫자·영어도 읽고, 이모지만 있는 글은 소리가 없다', () => {
  const say = (t) => V.voiceNotes(t, 0.08).map((n) => n.ch).join('');
  assert.equal(say('안녕하세요!'), '안녕하세요');
  assert.equal(say('ㅋㅋㅋ'), '키키키');
  assert.equal(say('ㅠㅠ ㅎㅎ'), '유유히히');
  assert.equal(say('ㄱㄱ'), '고고');
  assert.equal(say('10시 ok'), '이여시오크');
  for (const t of ['', '   ', '🎄🎄', '!!!', '...', '👍']) assert.deepEqual(V.voiceNotes(t, 0.08), [], JSON.stringify(t));
  for (const c of '가힣ㄱㅎㅏㅣ0９9azAZ漢あ🧌\n\t') for (const n of V.voiceNotes(c, 0.08)) assert.ok(n.p >= 0 && n.p < 168, c);
});

test('글 → 소리의 차례: 갈수록 뒤에 나고, 긴 글은 40글자까지, 느낌표를 여러 번 쳐도 한 번만 쉰다', () => {
  const long = V.voiceNotes('가나다라마바사아자차카타파하'.repeat(9), 0.08);
  assert.equal(long.length, V.VOICE_MAX_NOTES);
  assert.ok(long.at(-1).at < 3.5, `${long.at(-1).at}초`);
  for (let i = 1; i < long.length; i++) assert.ok(long[i].at > long[i - 1].at);
  const gap = (t) => { const n = V.voiceNotes(t, 0.08); return n.at(-1).at; };
  assert.ok(Math.abs(gap('야! 가자') - gap('야!!!!!! 가자')) < 1e-9);
  assert.ok(gap('야! 가자') > gap('야 가자'));
  for (const t of ['안녕하세요! 하마와입니다!', '뭐해?', 'ㅋㅋㅋㅋㅋㅋㅋㅋ', '어어어어어어?!']) for (const n of V.voiceNotes(t, 0.08)) assert.ok(n.bend > 0.75 && n.bend < 1.35, `${t} ${n.bend}`);
  const last = (t) => V.voiceNotes(t, 0.08).at(-1).bend;
  assert.ok(last('뭐해?') > last('뭐해!') && last('뭐해!') > last('뭐해'), '물음표는 끝을 올린다');
  assert.deepEqual(V.voiceNotes('같은 글', 0.08), V.voiceNotes('같은 글', 0.08), '같은 글은 같은 소리');
  // 저장소 주인이 들은 샘플(목소리마다 4.0~4.4초)과 같은 빠르기다
  const sample = V.voiceNotes('안녕하세요! 하마와입니다! 오늘 저녁 여덟 시에 마피아 하실 분, 광장으로 모이세요!', 0.082);
  assert.equal(sample.length, 33);
  assert.ok(sample.at(-1).at > 3.5 && sample.at(-1).at < 4.2, `${sample.at(-1).at}`);
});

test('목소리 팩: 접속 표시의 이상한 값은 거르고, 모르는 팩은 없는 것으로 본다', () => {
  assert.deepEqual(V.voiceOf({ vo: 'vo-cute', vt: 2 }), { pack: 'vo-cute', tone: 2 });
  assert.deepEqual(V.voiceOf({ vo: 'vo-game' }), { pack: 'vo-game', tone: 0 });
  for (const vt of [-1, 3, 99, 1.5, '1', null, NaN, {}]) assert.deepEqual(V.voiceOf({ vo: 'vo-game', vt }), { pack: 'vo-game', tone: 0 });
  for (const st of [null, undefined, {}, { vo: null }, { vo: 'tt-fish' }, { vo: 'constructor' }, { vo: 7 }]) assert.equal(V.voiceOf(st), null);
  assert.deepEqual([V.voiceTones('vo-cute').length, V.voiceTones('vo-game').length], [4, 3]);
});

test('게임기 소리: 작은 소리에서 시작해 소리 없이 끝나고, 크기가 고르다', () => {
  const shapes = new Set();
  for (let p = 0; p < V.VOICE_PIECES; p++) shapes.add(V.gameShape(p).key);
  assert.equal(shapes.size, 14, '모음 일곱 가지 × 바람 소리가 있고 없고');
  for (const t of V.voiceTones('vo-game')) for (const p of [0, 1, 5, 80, 167]) {
    const y = V.gameNote(t.hz, t.step, V.gameShape(p), 44100);
    assert.equal(y.length, Math.floor(44100 * t.step * 1.25));
    let sum = 0, top = 0, jump = 0;
    for (let i = 0; i < y.length; i++) { sum += y[i] ** 2; top = Math.max(top, Math.abs(y[i])); if (i) jump = Math.max(jump, Math.abs(y[i] - y[i - 1])); assert.ok(Number.isFinite(y[i])); }
    assert.ok(Math.abs(y[0]) < 0.01 && Math.abs(y.at(-1)) < 0.01, '딱 하고 튀지 않는다');
    const rms = Math.sqrt(sum / y.length);
    assert.ok(rms > 0.08 && rms < 0.14, `크기 ${rms}`);
    assert.ok(top < 0.7 && jump < 0.35, `${top} ${jump}`);
  }
});

// ───────────── 소리 파일 ─────────────
// MP3 의 길이(초): 토막(프레임)을 세어서 안다
function mp3Seconds(b) {
  const RATE = [44100, 48000, 32000], KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  let i = b.subarray(0, 3).toString() === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0, n = 0, rate = 44100;
  while (i + 4 < b.length) {
    assert.ok(b[i] === 0xff && (b[i + 1] & 0xfe) === 0xfa, `MP3 토막이 아니다 (${i})`);
    rate = RATE[(b[i + 2] >> 2) & 3];
    i += Math.floor((144000 * KBPS[b[i + 2] >> 4]) / rate) + ((b[i + 2] >> 1) & 1);
    n++;
  }
  return (n * 1152) / rate;
}
const file = (p) => new URL(`../public${p}`, import.meta.url);

test('소리 파일: 귀여운 목소리 넷의 조각 묶음이 짜임보다 짧지 않다', () => {
  const need = 0.1 + voice.PIECE_FROM + voice.PIECE_GAP * V.VOICE_PIECES;
  for (const t of V.voiceTones('vo-cute')) {
    const f = file(`${V.VOICE_DIR}/${t.file}.mp3`), b = readFileSync(f);
    assert.ok(mp3Seconds(b) > need, `${t.file}: ${mp3Seconds(b)}초 (${need}초보다 길어야 한다)`);
    assert.ok(b.length < 300 * 1024, `${t.file}: ${b.length}바이트`);
  }
  assert.ok(voice.PIECE_LEN < voice.PIECE_GAP, '조각끼리 겹치지 않는다');
});

test('소리 파일: 확성기는 대사 20개 × 목소리 넷이 전부 있고, 저마다 4초를 넘지 않는다', () => {
  assert.deepEqual([M.MEGA_LINES.length, M.MEGA_VOICES.length], [20, 4]);
  let all = 0;
  M.MEGA_LINES.forEach((line, l) => M.MEGA_VOICES.forEach((v, i) => {
    const b = readFileSync(file(M.megaFile(l, i))), s = mp3Seconds(b);
    assert.ok(s > 0.6 && s < 4, `${line} (${v.name}) ${s}초`);
    all += b.length;
  }));
  assert.ok(all < 2 * 1024 * 1024, `모두 ${all}바이트`);
  assert.equal(readdirSync(file(`${V.VOICE_DIR}/mega`)).length, 80, '쓰지 않는 파일이 없다');
  const host = JSON.parse(read('../firebase.json')).hosting.headers.find((h) => h.source === '/voice/**');
  assert.match(host.headers[0].value, /max-age=31536000/, '한 번 받은 소리는 브라우저가 기억한다');
});

test('조각의 자리: 기기마다 앞에 붙는 빈 자리가 달라도 신호음을 찾아 맞춘다', () => {
  for (const at of [0, 0.025, 0.1, 0.153]) {
    const d = new Float32Array(48000); const k = Math.round(at * 48000);
    for (let i = Math.max(0, k - 30); i < k; i++) d[i] = 0.2;       // MP3 는 신호음 앞에 작은 떨림이 생긴다
    for (let i = k; i < k + 400; i++) d[i] = 0.9;
    for (let i = k + 9600; i < Math.min(d.length, k + 12000); i++) d[i] = 0.5; // 첫 조각
    assert.ok(Math.abs(voice.findMark(d, 48000) - at) < 0.001, `${at}`);
  }
  assert.equal(voice.findMark(new Float32Array(100), 48000), 0);
});

// ───────────── 품목 ─────────────
test('품목: 목소리 팩 둘은 30만와이고 한 번에 하나만 쓴다. 확성기는 한 번에 1만와이고 보관함에 남지 않는다', () => {
  assert.deepEqual(S.VOICES.map((i) => [i.id, i.kind, i.price]), [['vo-cute', 'voice', 300000], ['vo-game', 'voice', 300000]]);
  assert.equal(S.EQUIP_KEY.voice, 'vo');
  for (const i of S.VOICES) { assert.ok(S.isOwnItem(i.id) && S.canSell(i) && S.itemById(i.id) === i); assert.ok(V.voiceTones(i.id).length); }
  assert.deepEqual([S.MEGAPHONE.id, S.MEGAPHONE.price, S.isOwnItem('megaphone'), S.canSell(S.MEGAPHONE)], [M.MEGA_ID, 10000, false, false]);
  assert.ok(S.itemById('megaphone'), '관리자 가격표에서 값을 바꿀 수 있다');
  // 소리를 켠 사람에게만 들린다는 것과 AI 목소리라는 것을 파는 자리에 적는다
  const ui = read('../src/game/shopui.ts');
  assert.match(ui, /id: 'voice', label: '목소리 팩', note: '[^']*게임 소리를 켠 사람/);
  assert.match(ui, /id: 'mega', label: '확성기', note: '[^']*게임 소리를 켠 사람[^']*AI로 만든 목소리/);
  assert.ok(S.itemById('vo-cute').desc.includes('AI로 만든 목소리'));
  // 기기에 들어 있는 읽어 주는 목소리는 쓰지 않는다 (저장소 주인 결정)
  for (const f of ['../src/game/voice.ts', '../src/game/mega.ts', '../src/game/shopui.ts', '../src/game/world.ts']) assert.ok(!/speechSynthesis|SpeechSynthesisUtterance/.test(read(f)), f);
});

test('규칙: 가진 팩만 쓸 수 있고(프로필·접속 표시), 확성기 자리는 읽기만 된다', () => {
  const rules = read('../database.rules.json').replace(/\r/g, '');
  const line = `"vo": { ".validate": "newData.isString() && root.child('users/' + $uid + '/own/' + newData.val()).val() === true" }`;
  assert.equal(rules.split(line).length - 1, 2);
  assert.ok(read('../tools/gen-rules.cjs').includes('"vo": { ".validate": ${q(ownsStr(pre))} },'));
  assert.deepEqual(JSON.parse(rules).rules.srv, { pub: { '.read': 'auth != null' }, u: { $uid: { '.read': 'auth != null && auth.uid == $uid' } } }, '쓰기 규칙이 없다. u 는 그 사람만 읽는다 (2026-12-30 미션·첫걸음)');
});

// ───────────── 화면 둘 ─────────────
const chatter = async (uid, x, more = {}) => { const w = await enter(uid, more.map ?? MAP, x, 4, 0, more); w.isTileVisible = () => true; w.chat.start(); return w; };
const MAP = field();

test('채팅: 목소리 팩을 쓰는 사람이 글을 치면 옆 사람의 화면에서 글자 수만큼 소리가 난다. 멀수록 작다', async () => {
  reset(); hush(); FETCHED.length = 0;
  audio.setSoundOn(true); hush();
  const a = await chatter('a', 3, { own: { 'vo-cute': true }, eq: { vo: 'vo-cute' }, more: { vt: { 'vo-cute': 3 } } }), b = await chatter('b', 7);
  assert.deepEqual([pres('a').vo, pres('a').vt, pres('b').vo], ['vo-cute', 3, undefined], '접속 표시에 실린다');
  const mine = []; a.speak = (u, t) => mine.push([u, t]); // 이 시험에서는 b 의 화면만 듣는다
  await a.chat.send('안녕하세요! 반가워요');
  await settle(30);
  assert.deepEqual(mine, [['a', '안녕하세요! 반가워요']], '내가 친 글은 내 화면에서도 난다');
  const want = V.voiceNotes('안녕하세요! 반가워요', 0.086);
  assert.equal(HEARD.length, want.length);
  assert.deepEqual(FETCHED, ['/voice/v1/m2.mp3'], '그 사람이 고른 목소리의 파일만 받는다');
  want.forEach((n, i) => {
    assert.ok(Math.abs(HEARD[i].off - (0.125 + voice.PIECE_FROM + n.p * voice.PIECE_GAP)) < 0.001, `${n.ch} 의 자리`);
    assert.ok(Math.abs(HEARD[i].at - (CLOCK + 0.02 + n.at)) < 1e-6 && HEARD[i].rate === n.bend);
    assert.ok(HEARD[i].len / HEARD[i].rate <= voice.PIECE_GAP, '옆 조각까지 읽지 않는다');
  });
  assert.ok(Math.abs(busOf(HEARD[0]).gain.value - 0.6 * (1 - 4 / 16)) < 1e-9, '네 칸 떨어진 만큼 작다');
  // 또 치면 앞의 것을 끊는다. 파일은 다시 받지 않는다
  const before = [...HEARD]; hush();
  await a.chat.send('응'); await settle(30);
  assert.equal(HEARD.length, 0, '너무 빠르게 보낸 글은 나가지 않는다');
  a.chat.lastSent = 0; await a.chat.send('응'); await settle(30);
  assert.equal(HEARD.length, 1);
  assert.ok(before.every((h) => h.src.stopped));
  assert.equal(FETCHED.length, 1);
  a.chat.stop(); b.chat.stop();
});

test('채팅: 팩이 없거나, 설정에서 껐거나, 말풍선이 안 보이거나, 게임 소리를 끈 화면에서는 나지 않는다', async () => {
  reset(); hush();
  const own = { own: { 'vo-game': true }, eq: { vo: 'vo-game' } };
  const a = await chatter('a', 3, own), b = await chatter('b', 7), c = await chatter('c', 9, { own: {}, eq: { vo: 'vo-game' } });
  a.speak = () => {};
  const send = async (w, t) => { w.chat.lastSent = 0; hush(); await w.chat.send(t); await settle(30); return HEARD.length; };
  c.chat.stop();
  assert.equal(await send(a, '들려?'), 2);
  assert.equal(pres('c').vo, undefined, '가지지 않은 팩은 접속 표시에 싣지 않는다');
  c.speak = () => {}; assert.equal(await send(c, '나는 팩이 없다'), 0);
  prefs().voice = false; assert.equal(await send(a, '들려?'), 0); prefs().voice = true;
  b.isTileVisible = () => false; assert.equal(await send(a, '들려?'), 0); b.isTileVisible = () => true;
  b.mafia.fogged = () => true; b.me.x = 4; assert.equal(await send(a, '들려?'), 2, '안개 속에서도 바로 곁은 보인다');
  b.me.x = 7; assert.equal(await send(a, '들려?'), 0, '안개에 가린 사람이 가까이 있다는 것이 소리로 새지 않는다'); b.mafia.fogged = () => false;
  audio.setSoundOn(false); assert.equal(await send(a, '들려?'), 0); audio.setSoundOn(true);
  document.visibilityState = 'hidden'; assert.equal(await send(a, '들려?'), 0); document.visibilityState = 'visible';
  assert.equal(await send(a, '들려?'), 2, '다시 난다');
  // 귓속말은 소리가 없다
  a.players.set('b', { uid: 'b', st: { n: 'b' } }); hush();
  const said = []; b.speak = (...x) => said.push(x);
  DB.data.nicknames = {}; b.chat.onWhisper('k', { f: 'a', fn: 'a', t: '비밀', ts: 1, x: 3, y: 4 });
  assert.deepEqual(said, []);
  a.chat.stop(); b.chat.stop();
});

test('채팅: 여럿이 한꺼번에 떠들어도 넷까지만 난다', async () => {
  hush(); voice.hushVoices();
  for (const who of ['p', 'q', 'r', 's', 't', 'u']) await voice.sayChat(who, { pack: 'vo-game', tone: 0 }, '가', 0.5);
  assert.equal(HEARD.length, 4);
  CLOCK += 5; hush(); // 앞의 말이 끝난 뒤
  await voice.sayChat('u', { pack: 'vo-game', tone: 0 }, '가', 0.5);
  assert.equal(HEARD.length, 1);
  voice.hushVoices();
});

test('채팅: 소리 파일을 못 받으면 조용히 넘어가고, 게임기 소리는 파일 없이 난다', async () => {
  hush(); FETCHED.length = 0; broken = true;
  await voice.sayChat('p', { pack: 'vo-cute', tone: 0 }, '안녕', 0.5);
  await voice.sayChat('p', { pack: 'vo-cute', tone: 0 }, '안녕', 0.5);
  assert.deepEqual([HEARD.length, FETCHED.length], [0, 1], '30초 안에는 다시 받지 않는다');
  await voice.sayChat('p', { pack: 'vo-game', tone: 2 }, '안녕', 0.5);
  assert.deepEqual([HEARD.length, FETCHED.length], [2, 1]);
  broken = false; voice.hushVoices();
});

test('목소리 바꾸기: 산 팩 안에서 공짜로 바꾸고, 쓰는 중이면 남에게도 바로 바뀐다', async () => {
  reset();
  const w = await enter('a', MAP, 3, 4, 0, { own: { 'vo-cute': true, 'vo-game': true }, eq: {} });
  assert.equal(await w.wallet.setVoiceTone('vo-cute', 2), true);
  assert.deepEqual([DB.data.users.a.vt, pres('a').vt], [{ 'vo-cute': 2 }, undefined], '쓰지 않는 팩은 프로필에만');
  await w.wallet.equip('voice', 'vo-cute');
  assert.deepEqual([pres('a').vo, pres('a').vt], ['vo-cute', 2]);
  await w.wallet.setVoiceTone('vo-cute', 0);
  assert.deepEqual([pres('a').vo, pres('a').vt], ['vo-cute', undefined], '첫 목소리는 번호를 싣지 않는다');
  await w.wallet.setVoiceTone('vo-cute', 3); await w.wallet.equip('voice', 'vo-game');
  assert.deepEqual([pres('a').vo, pres('a').vt], ['vo-game', undefined], '팩을 바꾸면 그 팩에서 고른 목소리로');
  await w.wallet.equip('voice', null);
  assert.deepEqual([pres('a').vo, pres('a').vt], [undefined, undefined]);
  const n = DB.writes.length;
  assert.equal(await (await enter('z', MAP, 9, 4)).wallet.setVoiceTone('vo-cute', 1), false, '팩이 없으면 못 바꾼다');
  assert.ok(!DB.writes.slice(n).some((x) => Object.keys(x).some((k) => k.includes('/vt/'))));
});

// ───────────── 확성기 ─────────────
test('확성기 자리: 이상한 값은 버리고, 10분이 지난 사용 기록은 남기지 않는다', () => {
  const ok = { at: 5, u: 'a', n: '가', l: 0, v: 3 };
  assert.deepEqual(M.megaOf({ ...ok, q: { a: 5 } }), ok);
  for (const bad of [null, 'x', [], {}, { ...ok, l: 20 }, { ...ok, l: -1 }, { ...ok, l: 1.5 }, { ...ok, v: 4 }, { ...ok, v: '0' }, { ...ok, n: null }, { ...ok, at: 'x' }]) assert.equal(M.megaOf(bad), null, JSON.stringify(bad));
  const now = 1e12, raw = { q: { a: now - 1000, b: now - M.MEGA_GAP_MS, c: now - M.MEGA_GAP_MS + 1, d: 'x' } };
  assert.deepEqual(M.megaUses(raw, now), { a: now - 1000, c: now - M.MEGA_GAP_MS + 1 });
  assert.deepEqual([M.megaLeft(raw, 'a', now), M.megaLeft(raw, 'b', now), M.megaLeft(raw, 'zz', now), M.megaLeft(null, 'a', now)], [M.MEGA_GAP_MS - 1000, 0, 0, 0]);
  assert.equal(M.megaFile(0, 0), '/voice/v1/mega/01-f1.mp3');
  assert.equal(M.megaFile(19, 3), '/voice/v1/mega/20-m2.mp3');
});

test('확성기: 채팅창 한 줄 · 띠 · 목소리로 나가고, 이어서 외치면 차례로 나온다', async () => {
  reset(); hush(); FETCHED.length = 0; audio.setSoundOn(true); hush();
  const old = window.setTimeout, timers = []; window.setTimeout = (f, ms) => { timers.push([f, ms]); return timers.length; };
  try {
    DB.data.srv = { pub: { mega: { at: Date.now() - 60000, u: 'z', n: '옛사람', l: 1, v: 0 } } };
    const w = await enter('a', MAP, 3, 4), strip = []; w.hud.showMega = (n, t) => strip.push(n === null ? null : `${n}: ${t}`);
    w.mega.start(); await settle();
    assert.deepEqual([w.lines, strip, HEARD.length], [[], [], 0], '접속하기 전의 방송은 알리지 않는다');
    const shout = async (x) => { await globalThis.__rtdb.set(globalThis.__rtdb.ref(null, M.MEGA_PATH), x); await settle(30); };
    const t = Date.now();
    await shout({ at: t, u: 'b', n: '하마와', l: 0, v: 3, q: { b: t } });
    assert.deepEqual(w.lines.map((e) => [e.channel, e.from, e.text, e.self, e.id]), [['mg', '하마와', M.MEGA_LINES[0], false, undefined]]);
    assert.deepEqual(strip, [`하마와: ${M.MEGA_LINES[0]}`]);
    assert.deepEqual([FETCHED, HEARD.length], [['/voice/v1/mega/01-m2.mp3'], 1]);
    // 둘째: 채팅창에는 바로, 띠와 목소리는 앞의 것이 끝난 뒤에
    await shout({ at: t + 5, u: 'a', n: 'a', l: 6, v: 0, q: { b: t, a: t + 5 } });
    assert.deepEqual([w.lines.length, w.lines[1].self, strip.length, HEARD.length], [2, true, 1, 1]);
    assert.ok(w.mega.leftMs() > M.MEGA_GAP_MS - 5000 && w.mega.leftMs() <= M.MEGA_GAP_MS + 10, '내가 다시 쓰기까지 남은 시간');
    const [go, ms] = timers.at(-1); assert.ok(ms >= 4500, `${ms}`);
    go(); await settle(30);
    assert.deepEqual([strip.at(-1), HEARD.length], [`a: ${M.MEGA_LINES[6]}`, 2]);
    timers.at(-1)[0](); await settle();
    assert.equal(strip.at(-1), null, '다 나오면 띠를 거둔다');
    // 소리를 끄면 글만. 뒤늦게 받은 것은 채팅창에만
    prefs().mega = false; hush();
    await shout({ at: t + 9, u: 'c', n: 'c', l: 2, v: 1 });
    assert.deepEqual([w.lines.length, strip.at(-1), HEARD.length], [3, `c: ${M.MEGA_LINES[2]}`, 0]);
    prefs().mega = true; timers.at(-1)[0](); await settle();
    const n = strip.length;
    await shout({ at: t - 30000, u: 'd', n: 'd', l: 3, v: 1 });
    assert.deepEqual([w.lines.length, strip.length], [4, n]);
    // 마피아 게임에 낀 사람은 못 쓴다 (서버에 보내기 전에 막는다)
    w.inMafia = () => true; assert.equal(await w.mega.shout(0, 0), 'mafia');
    w.mega.stop();
    await shout({ at: t + 20, u: 'e', n: 'e', l: 3, v: 1 });
    assert.equal(w.lines.length, 4, '나간 뒤에는 받지 않는다');
  } finally { window.setTimeout = old; }
});

test('들어보기: 게임 소리를 꺼 두었어도 들리고, 끝나면 소리 장치를 다시 재운다', async () => {
  audio.setSoundOn(false); hush();
  const old = window.setTimeout, timers = []; window.setTimeout = (f, ms) => { timers.push([f, ms]); return timers.length; };
  try {
    const ms = await voice.tryVoice({ pack: 'vo-game', tone: 1 }, '안녕하세요! 하마와입니다!');
    assert.ok(ms > 500 && ms < 4000, `${ms}`);
    assert.equal(HEARD.length, 11);
    assert.equal(FakeAudio.last.state, 'running');
    timers.at(-1)[0](); await settle();
    assert.equal(FakeAudio.last.state, 'suspended');
    hush(); assert.ok((await voice.tryMega(4, 1)) > 0); assert.equal(HEARD.length, 1);
    const first = HEARD[0].src; await voice.tryMega(5, 1); assert.ok(first.stopped, '다른 것을 누르면 앞의 것을 끊는다');
    voice.stopTry();
  } finally { window.setTimeout = old; audio.setSoundOn(true); }
});

// ───────────── 남의 동작 소리 ─────────────
// 유령은 산 사람에게 안 보이는데 잠자리채를 휘두르거나 나무를 캐는 소리는 들려서, 소리로 신호를 보낼 수 있었다 (2026-12-30 저장소 주인 결정)
test('마피아: 유령이 낸 동작 소리는 유령에게만 들린다. 안 그려지는 사람의 소리는 나지 않는다', async () => {
  audio.setSoundOn(true); await settle();
  const real = audio.Synth.prototype.sfx, out = [];
  audio.Synth.prototype.sfx = (name) => { out.push(name); };
  // b 가 한 동작 다섯이 uid 의 화면에서 어떤 소리로 나는가. y 는 참가하지 않은 구경꾼이다
  const hears = async (uid, dead) => {
    reset();
    const m = Object.assign(field(), { id: 'main' }), b = await enter('b', m, 3, 3), v = await enter(uid, m, 6, 5);
    const players = Object.fromEntries(['a', 'b', 'c', 'd', 'g'].map((u, j) => [u, { n: u, a: 'm01', alive: !dead.includes(u), j: j + 1 }]));
    await globalThis.__rtdb.update({ path: '' }, { 'mafia/game': { st: 'play', host: 'a', at: Date.now() - 60_000, players } });
    b.mafia.start(); v.mafia.start(); await settle();
    await sleep(65); out.length = 0; // 같은 소리는 0.06초에 한 번만 난다
    for (const id of [10, 11, 12, 13, 14]) { b.net.emote(id); await settle(); await sleep(3); }
    assert.equal(v.entities(performance.now()).some((e) => e.uid === 'b'), out.length > 0, `${uid}: 보이는 사람의 소리만 들린다`);
    return out.join(' ');
  };
  const all = 'push swing toss chop pull';
  try {
    assert.equal(await hears('a', ['b']), '', '유령 → 산 참가자');
    assert.equal(await hears('y', ['b']), '', '유령 → 구경꾼');
    assert.equal(await hears('g', ['b', 'g']), all, '유령끼리');
    assert.equal(await hears('g', ['g']), all, '산 사람 → 유령');
    assert.equal(await hears('a', []), all, '산 사람끼리');
  } finally { audio.Synth.prototype.sfx = real; }
});
