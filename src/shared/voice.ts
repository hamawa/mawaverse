// 채팅 목소리 (2026-12-23, v107, 저장소 주인 요청: 글자마다 웅얼웅얼하는 소리를 목소리 팩으로 판다. 소리는 우리가 만든 것이다: 만드는 법은 tools/gen-voice.py).
// 팩을 사서 쓰면 일반 채팅을 칠 때마다 글자 수만큼 짧은 소리가 이어진다. 무슨 말인지는 알아들을 수 없고 글(말풍선)로 읽는다.
//  - 품목은 shop.ts 의 VOICES (착용 칸 vo). 팩 안의 목소리는 산 뒤에 공짜로 바꾼다: 프로필 users/{uid}/vt = { 팩 id: 번호 }, 접속 표시 players/{uid}/vt = 번호.
//    vo 는 규칙이 "가진 것만"을 본다. vt 는 고르는 값일 뿐이라 규칙이 보지 않고, 읽는 쪽이 voiceOf 로 모양을 거른다.
//  - 서버로 더 가는 것이 없다: 소리는 이미 받은 채팅 글과 그 사람의 접속 표시로 저마다의 화면이 만든다.
//  - 귀여운 목소리 팩의 소리 조각은 미리 만들어 둔 파일이다(public/voice/v1/{file}.mp3. 첫소리 14 × 가운뎃소리 12 = 168조각). 게임기 소리 팩은 파일 없이 그 자리에서 만든다 (game/voice.ts).
//  - 순서(조각 번호)를 바꾸면 파일도 다시 만들어야 한다. 파일을 바꾸면 폴더 이름(VOICE_DIR)을 올릴 것: 브라우저가 1년 동안 기억한다 (firebase.json).

export const VOICE_CUTE_ID = 'vo-cute';
export const VOICE_GAME_ID = 'vo-game';
export const VOICE_DIR = '/voice/v1';

// step: 글자와 글자 사이(초). file: 소리 조각 파일. hz: 그 자리에서 만드는 소리의 높이
export interface VoiceTone { name: string; step: number; file?: string; hz?: number }
export const VOICE_TONES: Readonly<Record<string, readonly VoiceTone[]>> = {
  [VOICE_CUTE_ID]: [
    { name: '여자 1', step: 0.082, file: 'f1' }, { name: '여자 2', step: 0.08, file: 'f2' },
    { name: '남자 1', step: 0.082, file: 'm1' }, { name: '남자 2', step: 0.086, file: 'm2' },
  ],
  [VOICE_GAME_ID]: [{ name: '높은 음', step: 0.076, hz: 470 }, { name: '중간 음', step: 0.08, hz: 350 }, { name: '낮은 음', step: 0.085, hz: 235 }],
};
export const voiceTones = (pack: string): readonly VoiceTone[] => (Object.hasOwn(VOICE_TONES, pack) ? VOICE_TONES[pack] : []);
/** 고른 번호가 이상하면(옛 값·손으로 고친 값) 첫 목소리 */
export function toneIndex(pack: string, n: unknown): number { const list = voiceTones(pack); return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < list.length ? n : 0; }

export interface Voice { pack: string; tone: number }
/** 접속 표시에서 그 사람의 목소리를 읽는다. 팩을 쓰지 않으면 null */
export function voiceOf(st: { vo?: string | null; vt?: number | null } | null | undefined): Voice | null {
  const pack = st?.vo;
  return typeof pack === 'string' && voiceTones(pack).length ? { pack, tone: toneIndex(pack, st?.vt) } : null;
}

// ---------- 글 → 소리 ----------
// 소리 조각의 차례: 첫소리(CHO) × 가운뎃소리(JUNG). 된소리는 예사소리로, 비슷한 모음은 하나로 묶었고 받침은 읽지 않는다
export const VOICE_CHO = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ';
export const VOICE_JUNG = 'ㅏㅐㅑㅓㅕㅗㅘㅛㅜㅠㅡㅣ';
export const VOICE_PIECES = VOICE_CHO.length * VOICE_JUNG.length;
const ALL_CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const ALL_JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const SAME: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ', ㅒ: 'ㅐ', ㅔ: 'ㅐ', ㅖ: 'ㅐ', ㅙ: 'ㅐ', ㅚ: 'ㅐ', ㅞ: 'ㅐ', ㅝ: 'ㅓ', ㅟ: 'ㅣ', ㅢ: 'ㅣ' };
const isSyllable = (c: string): boolean => c >= '가' && c <= '힣';
/** 한글 한 글자의 소리 조각 번호 (0 ~ VOICE_PIECES-1) */
export function pieceOf(ch: string): number {
  const n = ch.charCodeAt(0) - 0xac00, cho = ALL_CHO[Math.floor(n / 588)], jung = ALL_JUNG[Math.floor(n / 28) % 21];
  return VOICE_CHO.indexOf(SAME[cho] ?? cho) * VOICE_JUNG.length + VOICE_JUNG.indexOf(SAME[jung] ?? jung);
}
// 한글이 아닌 글자를 읽는 법: 채팅에서 자주 쓰는 낱자(ㅋㅋ → 키키, ㄱㄱ → 고고, ㅇㅇ → 으으), 숫자, 영어 글자
const READ: Record<string, string> = {
  ㅋ: '키', ㅎ: '히', ㅇ: '으', ㄱ: '고', ㄲ: '고', ㄴ: '노', ㄷ: '더', ㄸ: '더', ㄹ: '르', ㅁ: '므', ㅂ: '바', ㅃ: '바', ㅅ: '스', ㅆ: '스', ㅈ: '즈', ㅉ: '쯔', ㅊ: '추', ㅌ: '티', ㅍ: '푸',
  '0': '여', '1': '이', '2': '이', '3': '사', '4': '사', '5': '오', '6': '유', '7': '치', '8': '파', '9': '구',
  a: '아', b: '브', c: '크', d: '드', e: '에', f: '프', g: '그', h: '흐', i: '이', j: '즈', k: '크', l: '르', m: '므', n: '느', o: '오', p: '프', q: '크', r: '르', s: '스', t: '트', u: '우', v: '브', w: '우', x: '스', y: '이', z: '즈',
};
function readAs(c: string): string {
  if (isSyllable(c)) return c;
  if (c >= 'ㅏ' && c <= 'ㅣ') return String.fromCharCode(0xac00 + (11 * 21 + (c.charCodeAt(0) - 0x314f)) * 28); // 낱모음: ㅠㅠ → 유유
  return READ[c.toLowerCase()] ?? '';
}

export const VOICE_MAX_NOTES = 40; // 긴 글은 앞의 이만큼만 (3초 남짓). 말이 끝없이 이어지지 않게
export interface VoiceNote { p: number; ch: string; at: number; bend: number } // p: 소리 조각 번호 · at: 시작(초) · bend: 높낮이(1 = 그대로)
/** 글을 소리의 차례로 바꾼다. 문장마다 조금씩 내려가고, 느낌표는 끝을 살짝, 물음표는 더 올린다. 읽을 글자가 없으면(이모지만 있는 글) 빈 목록 */
export function voiceNotes(text: string, step: number): VoiceNote[] {
  const out: VoiceNote[] = [];
  let t = 0.02;
  for (const part of text.match(/[^.!?~…]+[.!?~…]*|[.!?~…]+/g) ?? []) {
    const said = [...part].map(readAs), many = said.filter(Boolean).length, up = part.includes('?') ? 0.16 : part.includes('!') ? 0.1 : 0;
    let i = 0, rested = false;
    [...part].forEach((c, k) => {
      const ch = said[k];
      if (ch) {
        if (out.length >= VOICE_MAX_NOTES) return;
        const wobble = (((i * 37 + ch.charCodeAt(0)) % 101) / 101 - 0.5) * 0.07; // 사람마다·때마다 다르지 않아도 되는 작은 떨림: 같은 글은 같은 소리
        out.push({ p: pieceOf(ch), ch, at: t, bend: 1 + 0.05 * Math.sin(i * 1.7) + wobble - (0.1 * i) / Math.max(1, many) + (i >= many - 2 ? up : 0) });
        t += step; i++; rested = false;
      } else if (c === ' ') t += step * 0.4;
      else if (c === ',') t += 0.14;
      else if (/[.!?~…]/.test(c) && !rested) { t += 0.22; rested = true; } // "!!!" 는 한 번만 쉰다
    });
  }
  return out;
}

// ---------- 게임기 소리 ----------
// 모음마다 울림이 센 두 높이(Hz). 이 둘이 "아"와 "이"를 다르게 들리게 한다
const FORMANT: Record<string, readonly [number, number]> = {
  ㅏ: [800, 1250], ㅑ: [800, 1250], ㅘ: [800, 1250], ㅐ: [560, 1850], ㅓ: [600, 1000], ㅕ: [600, 1000], ㅗ: [450, 800], ㅛ: [450, 800], ㅜ: [330, 850], ㅠ: [330, 850], ㅡ: [350, 1400], ㅣ: [300, 2300],
};
const HISS = 'ㅅㅈㅊㅋㅌㅍㅎ'; // 앞에 바람 소리가 섞이는 첫소리
/** 조각 번호마다의 소리 모양. 같은 모양은 한 번만 만들게 key 를 붙인다 */
export function gameShape(p: number): { key: string; a: number; b: number; hiss: boolean } {
  const [a, b] = FORMANT[VOICE_JUNG[p % VOICE_JUNG.length]], hiss = HISS.includes(VOICE_CHO[Math.floor(p / VOICE_JUNG.length)]);
  return { key: `${a}-${b}-${hiss ? 1 : 0}`, a, b, hiss };
}
/** 짧은 소리 하나를 만든다 (모노 표본). 높이 hz 의 배음을 모음의 울림에 맞춰 더하고 금방 잦아들게 한다 */
export function gameNote(hz: number, step: number, shape: { a: number; b: number; hiss: boolean }, rate: number): Float32Array {
  const n = Math.floor(rate * step * 1.25), y = new Float32Array(n), top = Math.floor(4200 / hz);
  const amp: number[] = [];
  for (let k = 1; k <= top; k++) amp.push(Math.exp(-(((k * hz - shape.a) / 220) ** 2)) + 0.55 * Math.exp(-(((k * hz - shape.b) / 330) ** 2)) + 0.1 / k);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    ph += (2 * Math.PI * hz * (1 + 0.06 * Math.exp(-t / 0.02))) / rate;
    let v = 0;
    for (let k = 1; k <= top; k++) v += amp[k - 1] * Math.sin(k * ph);
    y[i] = v * Math.exp(-t / (step * 0.75));
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += y[i] * y[i];
  const g = 0.12 / Math.sqrt(sum / n), puff = shape.hiss ? Math.floor(rate * 0.022) : 0, a = Math.floor(rate * 0.003), z = Math.floor(rate * 0.02);
  let seed = 7, last = 0;
  for (let i = 0; i < n; i++) {
    y[i] *= g;
    if (i < puff) { seed = (seed * 16807) % 2147483647; const r = seed / 1073741824 - 1; y[i] = y[i] * 0.3 + (r - last) * 0.045; last = r; } // 앞뒤 표본의 차이라 높은 바람 소리가 된다
    if (i < a) y[i] *= i / a;
    if (i >= n - z) y[i] *= ((n - 1 - i) / z) ** 1.5;
  }
  return y;
}
