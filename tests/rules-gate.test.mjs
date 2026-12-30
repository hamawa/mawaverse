// 보안 규칙 시험 (로컬 에뮬레이터): 가입 승인·실명 보호·평일 근무시간 차단을 가짜 사용자와 주입한 시각으로 확인한다.
// 실행: npm run test:rules   (Java 와 firebase-tools 필요. 에뮬레이터를 띄워 이 파일을 돌린다. 실제 프로젝트는 건드리지 않는다)
// 시험용 규칙(database.rules.test.json)은 배포용과 조건식이 같고, 시각만 now 대신 _test/now 에서 읽는다 (tools/gen-gate.cjs).
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getDatabase, ServerValue } from 'firebase-admin/database';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
// 거래소 시험은 화면이 쓰는 계산식(src/shared/stock.ts)을 그대로 불러와 규칙과 맞는지 본다
registerHooks({
  resolve(spec, ctx, next) { try { return next(spec, ctx); } catch (e) { if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx); throw e; } },
  load(url, ctx, next) { if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx); return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true }; },
});

// 거부되는 쓰기마다 SDK 가 찍는 경고는 시험 결과를 가리므로 숨긴다
const warn = console.warn; console.warn = (...a) => { if (!String(a[0]).includes('FIREBASE WARNING')) warn(...a); };

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!HOST) { console.error('에뮬레이터 안에서만 돌린다: npm run test:rules'); process.exit(1); }
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-mawaverse';
const NS = `${PROJECT}-default-rtdb`;
const databaseURL = `http://${HOST}?ns=${NS}`;

// 시험용 규칙을 에뮬레이터에 올린다
const put = await fetch(`http://${HOST}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync(new URL('../database.rules.test.json', import.meta.url)) });
if (!put.ok) { console.error('규칙을 올리지 못했습니다:', put.status, await put.text()); process.exit(1); }

const root = getDatabase(initializeApp({ projectId: PROJECT, databaseURL }, 'root'));
const as = (uid) => getDatabase(initializeApp({ projectId: PROJECT, databaseURL, databaseAuthVariableOverride: uid ? { uid } : null }, 'as-' + (uid || 'anon')));
const admin = as('ADMIN'), ok = as('OK'), pend = as('PEND'), other = as('OTHER'), anon = as(null);

let pass = 0, fail = 0;
async function expect(label, want, fn) {
  let got = 'allow';
  try { await fn(); } catch (e) { got = /permission/i.test(String(e.message || e)) ? 'deny' : 'error: ' + (e.message || e); }
  if (got === want) pass++; else { fail++; console.log(`  ✖ ${label} → ${got} (기대 ${want})`); }
}
const kst = (s) => Date.parse(s.replace(' ', 'T') + '+09:00');
const setNow = (s) => root.ref('_test/now').set(kst(s));
const dayNo = (key) => Date.UTC(...key.split('-').map((n, i) => (i === 1 ? +n - 1 : +n))) / 86400000;
const presence = { n: '닉', a: 'm-1', x: 1, y: 1, d: 0, s: 'sess' };
const profile = (id, nick) => ({ id, nick, avatar: 'm-1', losses: 0, createdAt: 1 });

await root.ref().set({
  admins: { ADMIN: true },
  approved: { OK: true },
  users: { ADMIN: profile('admin', '관리자'), OK: profile('ok', '승인됨'), PEND: profile('pend', '대기중') },
  ids: { ok: 'OK', pend: 'PEND' },
  nicknames: { '승인됨': 'OK', '대기중': 'PEND' },
  signups: { OK: { name: '김승인', reason: '친구 소개', at: 1 }, PEND: { name: '이대기', reason: '궁금해서', at: 2 } },
  holidays: { [dayNo('2026-12-25')]: '2026-12-25 성탄절' },
  config: { maxPlayers: 50, hoursBlock: true }, // 시각별 시험은 차단 설정을 켠 상태로 한다
});

// ---------- 1. 시각별: 승인된 사용자 / 대기 중 / 관리자 ----------
const TIMES = [
  ['평일 08:54', '2026-11-11 08:54:00', true],
  ['평일 08:55', '2026-11-11 08:55:00', true],
  ['평일 08:59:59', '2026-11-11 08:59:59', true],
  ['평일 09:00', '2026-11-11 09:00:00', false],
  ['평일 10:29:59', '2026-11-11 10:29:59', false],
  ['평일 10:30 (쉬는 시간 시작)', '2026-11-11 10:30:00', true],
  ['평일 10:44:59', '2026-11-11 10:44:59', true],
  ['평일 10:45 (쉬는 시간 끝)', '2026-11-11 10:45:00', false],
  ['평일 11:59:59', '2026-11-11 11:59:59', false],
  ['평일 12:00 (점심 시작)', '2026-11-11 12:00:00', true],
  ['평일 12:59:59', '2026-11-11 12:59:59', true],
  ['평일 13:00 (점심 끝)', '2026-11-11 13:00:00', false],
  ['평일 14:00', '2026-11-11 14:00:00', false],
  ['평일 15:29:59', '2026-11-11 15:29:59', false],
  ['평일 15:30 (쉬는 시간 시작)', '2026-11-11 15:30:00', true],
  ['평일 15:44:59', '2026-11-11 15:44:59', true],
  ['평일 15:45 (쉬는 시간 끝)', '2026-11-11 15:45:00', false],
  ['평일 17:59', '2026-11-11 17:59:59', false],
  ['평일 18:00', '2026-11-11 18:00:00', true],
  ['평일 새벽', '2026-11-12 03:00:00', true],
  ['월요일 10:00', '2026-11-09 10:00:00', false],
  ['금요일 10:00', '2026-11-13 10:00:00', false],
  ['토요일 12:00', '2026-11-14 12:00:00', true],
  ['일요일 12:00', '2026-11-15 12:00:00', true],
  ['토요일 09:00 (주말의 첫 근무시간)', '2026-11-14 09:00:00', true],
  ['일요일 17:59:59', '2026-11-15 17:59:59', true],
  ['월요일 09:00 (주말이 끝난 뒤)', '2026-11-16 09:00:00', false],
  ['금요일 17:59:59 (주말 직전)', '2026-11-13 17:59:59', false],
  ['공휴일(금) 12:00', '2026-12-25 12:00:00', true],
  ['공휴일 다음 평일 11:00', '2026-12-28 11:00:00', false],
];
for (const [name, t, open] of TIMES) {
  await setNow(t);
  const w = open ? 'allow' : 'deny';
  await expect(`${name}: 승인된 사용자가 설정 읽기`, w, () => ok.ref('config').get());
  await expect(`${name}: 승인된 사용자가 접속 표시 쓰기`, w, () => ok.ref('players/OK').set({ ...presence, hb: ServerValue.TIMESTAMP }));
  await expect(`${name}: 승인된 사용자가 걸음(자리+위치) 쓰기`, w, () => ok.ref().update({ 'occ/2_2': 'OK', 'players/OK/x': 2, 'players/OK/y': 2, 'players/OK/d': 1 }));
  await expect(`${name}: 승인된 사용자가 접속자 목록 읽기`, w, () => ok.ref('players').get());
  await expect(`${name}: 대기 중인 사용자가 설정 읽기`, 'deny', () => pend.ref('config').get());
  await expect(`${name}: 대기 중인 사용자가 접속 표시 쓰기`, 'deny', () => pend.ref('players/PEND').set({ ...presence, hb: ServerValue.TIMESTAMP }));
  await expect(`${name}: 대기 중인 사용자가 자기 프로필 읽기`, w, () => pend.ref('users/PEND').get());
  await expect(`${name}: 대기 중인 사용자가 자기 승인 여부 읽기`, 'allow', () => pend.ref('approved/PEND').get());
  await expect(`${name}: 자기가 관리자인지 읽기`, 'allow', () => ok.ref('admins/OK').get());
  await expect(`${name}: 관리자가 설정 읽기`, 'allow', () => admin.ref('config').get());
  await expect(`${name}: 관리자가 접속 표시 쓰기`, 'allow', () => admin.ref('players/ADMIN').set({ ...presence, hb: ServerValue.TIMESTAMP }));
  await expect(`${name}: 관리자가 가입 신청 목록 읽기`, 'allow', () => admin.ref('signups').get());
  await expect(`${name}: 새 사람이 가입 신청서 쓰기`, w, async () => { await as('NEW' + kst(t)).ref(`signups/NEW${kst(t)}`).set({ name: '박신청', reason: '가입 사유', at: ServerValue.TIMESTAMP }); });
  await expect(`${name}: 로그인 안 한 사람이 설정 읽기`, 'deny', () => anon.ref('config').get());
  await root.ref('players').remove(); await root.ref('occ').remove();
}

// ---------- 2. 가입·승인·실명 보호 (이용 시간) ----------
await setNow('2026-11-14 12:00:00');
await expect('실명: 다른 사용자가 남의 신청서 읽기', 'deny', () => ok.ref('signups/PEND').get());
await expect('실명: 다른 사용자가 신청 목록 읽기', 'deny', () => ok.ref('signups').get());
await expect('실명: 대기 중인 사용자가 남의 신청서 읽기', 'deny', () => pend.ref('signups/OK').get());
await expect('실명: 본인은 자기 신청서 읽기', 'allow', () => pend.ref('signups/PEND').get());
await expect('실명: 관리자는 신청서 읽기', 'allow', () => admin.ref('signups/PEND').get());
await expect('실명: 로그인 안 한 사람', 'deny', () => anon.ref('signups/PEND').get());
await expect('프로필: 다른 사용자가 남의 프로필(아이디 포함) 읽기', 'deny', () => ok.ref('users/PEND').get());
await expect('프로필: 닉네임만은 승인된 사용자가 읽기', 'allow', () => ok.ref('users/PEND/nick').get());
await expect('프로필: 대기 중인 사용자는 남의 닉네임도 못 읽음', 'deny', () => pend.ref('users/OK/nick').get());
// 닉네임에 이모지·그림 기호 금지 (2026-11-25: 이모지로 이름표 앞의 표시를 흉내 낸 닉네임이 나왔다. 범위는 src/shared/util.ts NICK_RANGES 와 같다)
await expect('닉네임: 한글·영문·숫자·흔한 기호', 'allow', () => ok.ref('users/OK/nick').set('마와Verse_1.~'));
await expect('닉네임: 자모·한자·가나', 'allow', () => ok.ref('users/OK/nick').set('ㅋㅋ漢字かなカナ'));
for (const [why, nick] of [['그림 이모지(앞)', '🏆승인됨'], ['그림 이모지(뒤)', '승인됨🧸'], ['눈송이 U+2744', '승인❄'], ['별', '★승인됨'], ['하트', '승인♥'], ['숫자 키캡', '1\uFE0F\u20E3등승인'], ['국기', '🇰🇷승인'],
  ['폭 없는 글자', '승인\u200B됨'], ['이형 선택자만', '승인\uFE0F됨'], ['빈칸', '승인 됨'], ['저작권 기호', '승인©'], ['한자 이모지 ㊗', '㊗승인']]) {
  await expect(`닉네임: ${why} 거부`, 'deny', () => ok.ref('users/OK/nick').set(nick));
}
await expect('닉네임: 원래대로', 'allow', () => ok.ref('users/OK/nick').set('승인됨'));
await expect('승인: 본인이 자기를 승인', 'deny', () => pend.ref('approved/PEND').set(true));
await expect('승인: 다른 사용자가 승인', 'deny', () => ok.ref('approved/PEND').set(true));
await expect('승인: 다른 사용자가 승인 목록 읽기', 'deny', () => ok.ref('approved').get());
await expect('신청서: 이미 낸 신청서 고치기', 'deny', () => pend.ref('signups/PEND').set({ name: '바꾼이름', reason: '바꿈', at: ServerValue.TIMESTAMP }));
await expect('신청서: 남의 이름으로 쓰기', 'deny', () => other.ref('signups/SOMEONE').set({ name: '가짜', reason: '가짜', at: ServerValue.TIMESTAMP }));
await expect('신청서: 실명 21자', 'deny', () => other.ref('signups/OTHER').set({ name: '가'.repeat(21), reason: '사유', at: ServerValue.TIMESTAMP }));
await expect('신청서: 가입 사유 없음', 'deny', () => other.ref('signups/OTHER').set({ name: '홍길동', at: ServerValue.TIMESTAMP }));
await expect('신청서: 가입 사유 101자', 'deny', () => other.ref('signups/OTHER').set({ name: '홍길동', reason: '가'.repeat(101), at: ServerValue.TIMESTAMP }));
await expect('신청서: 시각을 마음대로', 'deny', () => other.ref('signups/OTHER').set({ name: '홍길동', reason: '사유', at: 12345 }));
await expect('가입: 프로필·아이디·신청서를 한 번에 쓰기', 'allow', () => other.ref().update({ 'users/OTHER': { id: 'other', nick: '새사람', avatar: 'm-1', losses: 0, createdAt: ServerValue.TIMESTAMP }, 'ids/other': 'OTHER', 'signups/OTHER': { name: '홍길동', reason: '사유', at: ServerValue.TIMESTAMP } }));
await expect('가입: 닉네임 예약', 'allow', () => other.ref('nicknames/새사람').set('OTHER'));
await expect('가입 직후: 게임 경로는 아직 못 씀', 'deny', () => other.ref('players/OTHER').set({ ...presence, hb: ServerValue.TIMESTAMP }));
await expect('승인: 관리자가 승인', 'allow', () => admin.ref('approved/OTHER').set(true));
await expect('승인 후: 게임 경로를 쓸 수 있음', 'allow', () => other.ref('players/OTHER').set({ ...presence, hb: ServerValue.TIMESTAMP }));
await expect('승인 후에도: 남의 신청서는 못 읽음', 'deny', () => other.ref('signups/PEND').get());

// ---------- 3. 거절·탈퇴 ----------
await expect('거절: 관리자가 신청서·프로필·아이디·닉네임을 한 번에 삭제', 'allow', () => admin.ref().update({ 'signups/PEND': null, 'approved/PEND': null, 'users/PEND': null, 'ids/pend': null, 'nicknames/대기중': null, 'players/PEND': null, 'sessions/PEND': null, 'wallet/PEND': null }));
const left = (await root.ref('signups/PEND').get()).exists() || (await root.ref('users/PEND').get()).exists();
if (left) { fail++; console.log('  ✖ 거절 뒤 개인정보가 남아 있음'); } else pass++;
await expect('탈퇴: 본인이 자기 정보와 승인 표시를 한 번에 삭제', 'allow', () => other.ref().update({ 'signups/OTHER': null, 'approved/OTHER': null, 'users/OTHER': null, 'ids/other': null, 'nicknames/새사람': null, 'players/OTHER': null, 'sessions/OTHER': null, 'wallet/OTHER': null, 'fish/book/OTHER': null, 'bug/book/OTHER': null }));
const left2 = (await root.ref('signups/OTHER').get()).exists() || (await root.ref('users/OTHER').get()).exists() || (await root.ref('approved/OTHER').get()).exists();
if (left2) { fail++; console.log('  ✖ 탈퇴 뒤 개인정보가 남아 있음'); } else pass++;
await expect('탈퇴: 남의 프로필 삭제', 'deny', () => ok.ref('users/ADMIN').remove());
await expect('탈퇴: 남의 신청서 삭제', 'deny', () => ok.ref('signups/OK2').remove().then(() => ok.ref('signups/PEND').remove()));
await root.ref('signups/X').set({ name: '남', reason: '남', at: 1 });
await expect('탈퇴: 남의 신청서 삭제(있는 것)', 'deny', () => ok.ref('signups/X').remove());

// ---------- 4. 공휴일 목록은 관리자만 읽고 아무도 못 쓴다 ----------
await expect('공휴일: 사용자가 쓰기', 'deny', () => ok.ref('holidays/1').set('x'));
await expect('공휴일: 관리자도 쓰기 불가(배포로만)', 'deny', () => admin.ref('holidays/1').set('x'));

// ---------- 5. 차단 설정(config/hoursBlock): 꺼져 있으면(기본) 평일 낮에도 이용할 수 있다. 가입 승인은 그대로 필요하다 ----------
await setNow('2026-11-11 14:00:00');
await expect('설정 켬: 평일 14:00 승인된 사용자 → 차단', 'deny', () => ok.ref('config').get());
await expect('설정: 일반 사용자가 차단 설정을 바꾸기', 'deny', () => ok.ref('config/hoursBlock').set(false));
await expect('설정: 로그인 안 한 사람도 차단 설정 여부는 읽는다', 'allow', () => anon.ref('config/hoursBlock').get());
await expect('설정: 로그인 안 한 사람이 다른 설정 읽기', 'deny', () => anon.ref('config/maxPlayers').get());
await expect('설정: 차단 시간에도 관리자는 설정을 끌 수 있다', 'allow', () => admin.ref('config/hoursBlock').set(false));
await expect('설정 끔: 평일 14:00 승인된 사용자가 설정 읽기', 'allow', () => ok.ref('config').get());
await expect('설정 끔: 평일 14:00 승인된 사용자가 접속 표시 쓰기', 'allow', () => ok.ref('players/OK').set({ ...presence, hb: ServerValue.TIMESTAMP }));
await expect('설정 끔: 평일 14:00 새 사람이 가입 신청서 쓰기', 'allow', () => as('NEWOFF').ref('signups/NEWOFF').set({ name: '박신청', reason: '가입 사유', at: ServerValue.TIMESTAMP }));
await expect('설정 끔: 승인 안 된 사용자는 여전히 못 들어옴', 'deny', () => as('NEWOFF').ref('players/NEWOFF').set({ ...presence, hb: ServerValue.TIMESTAMP }));
await expect('설정: 불리언이 아닌 값', 'deny', () => admin.ref('config/hoursBlock').set('yes'));
await root.ref('config/hoursBlock').remove();
await expect('설정 없음(기본): 평일 14:00 승인된 사용자가 설정 읽기', 'allow', () => ok.ref('config').get());
await expect('설정 없음(기본): 승인 안 된 사용자는 못 들어옴', 'deny', () => as('NEWOFF').ref('config').get());

// ---------- 6. 포탈 맵: 맵별 점유와 공간 상호작용 ----------
await root.ref().update({
  'approved/OTHER': true,
  'players/OK': { ...presence, m: 'main' },
  'players/OTHER': { ...presence, m: 'portal-garden' },
  'players/ADMIN': { ...presence, m: 'main' },
  'maps/island': { id: 'island', name: '섬' },
  occ: null,
});
await expect('맵: 기본 공간의 같은 좌표 점유', 'allow', () => ok.ref('occ/1_1').set('OK'));
await expect('맵: 다른 공간에서는 같은 좌표를 점유 가능', 'allow', () => other.ref('occ/portal-garden~1_1').set('OTHER'));
await expect('맵: 다른 사용자의 유효한 점유 삭제 거부', 'deny', () => ok.ref('occ/portal-garden~1_1').remove());
await expect('맵: 다른 공간의 점유 키를 위조', 'deny', () => ok.ref('occ/island~1_1').set('OK'));
await expect('맵: 다른 공간의 좌표로 점유 키를 위조', 'deny', () => other.ref('occ/portal-garden~9_9').set('OTHER'));
await expect('맵: 존재하지 않는 맵 이동', 'deny', () => ok.ref('players/OK/m').set('missing'));
await expect('맵: 잘못된 맵 ID', 'deny', () => ok.ref('players/OK/m').set('../island'));
await expect('맵: 저장된 맵 ID 허용', 'allow', () => ok.ref('players/OK/m').set('island'));
await expect('맵: 코드에 든 금광 맵 허용', 'allow', () => ok.ref('players/OK/m').set('gold-mine'));
await expect('맵: 겨울 맵(winter) 허용', 'allow', () => ok.ref('players/OK/m').set('winter'));
await expect('맵: 겨울 맵과 비슷한 이름은 저장된 맵이 없으면 거부', 'deny', () => ok.ref('players/OK/m').set('winter2'));
await expect('맵: 저장본 없이 내 경마공원 위치 갱신 허용', 'allow', () => ok.ref('players/OK/m').set('race-park'));
await expect('맵: 채광 중 표시는 true 만', 'allow', () => ok.ref('players/OK/mn').set(true));
await expect('맵: 채광 중 표시에 다른 값', 'deny', () => ok.ref('players/OK/mn').set(1));
await expect('맵: 채광 중 표시 지우기', 'allow', () => ok.ref('players/OK/mn').remove());
await root.ref('players/OK/m').set('main');
await expect('맵: 목적지 점유가 있으면 이동 거부', 'deny', () => ok.ref().update({
  'occ/1_1': null, 'occ/portal-garden~1_1': 'OK', 'players/OK/m': 'portal-garden',
}));
if ((await root.ref('players/OK/m').get()).val() !== 'main' || (await root.ref('occ/1_1').get()).val() !== 'OK') {
  fail++; console.log('  ✖ 거부된 맵 이동이 기존 접속/점유를 변경함');
} else pass++;
await expect('맵: 점유·맵·좌표를 한 번에 이동', 'allow', () => ok.ref().update({
  'occ/1_1': null, 'occ/portal-garden~2_1': 'OK', 'players/OK/m': 'portal-garden', 'players/OK/x': 2,
}));
await expect('맵: 새 맵에서 기존 맵으로 원자적 귀환', 'allow', () => ok.ref().update({
  'occ/portal-garden~2_1': null, 'occ/1_1': 'OK', 'players/OK/m': 'main', 'players/OK/x': 1,
}));
const spatial = {
  push: { f: 'OK', dx: 1, dy: 0, t: 1 },
  pull: { f: 'OK', x: 1, y: 1, t: 1 },
  toss: { f: 'OK', fx: 1, fy: 1, tx: 1, ty: 1, t: 1 },
};
for (const [kind, value] of Object.entries(spatial)) {
  await expect(`맵: 다른 맵 사용자에게 ${kind} 거부`, 'deny', () => ok.ref(`players/OTHER/${kind}`).set(value));
}
await root.ref('players/OK/m').set('portal-garden');
for (const [kind, value] of Object.entries(spatial)) {
  await expect(`맵: 같은 보조 맵 사용자에게 ${kind} 허용`, 'allow', () => ok.ref(`players/OTHER/${kind}`).set(value));
}
await expect('맵: 보조 맵의 근처 채팅 허용', 'allow', () => ok.ref('chat/public/garden-near').set({ u: 'OK', n: '닉', t: '정원', c: 'near', m: 'portal-garden', x: 1, y: 1, ts: 1 }));
await expect('맵: 보조 맵에서 기본 맵 채팅으로 위조 거부', 'deny', () => ok.ref('chat/public/garden-fake').set({ u: 'OK', n: '닉', t: '기본 공간 위조', c: 'near', x: 1, y: 1, ts: 1 }));
await root.ref('players/OK/m').set('main');
// ---------- 채팅 지우기 (2026-12-22): 지우는 일은 서버 도우미가 하고 규칙은 고치지 않았다. 화면이 기대는 것 — "쓴 사람은 늘 본인이다" — 만 확인한다 (src/shared/erase.ts) ----------
{
  await root.ref('users/OK/lastMsg').remove();
  const line = (over = {}) => ({ u: 'OK', n: '승인됨', t: '글', c: 'near', x: 1, y: 1, ts: 1, ...over }), wh = (over = {}) => ({ f: 'OK', fn: '승인됨', t: '속닥', ts: 1, x: 1, y: 1, ...over });
  await expect('채팅 지우기: 글과 기록을 같은 열쇠로 보내기', 'allow', () => ok.ref().update({ 'chat/public/ek1': line(), 'logs/chat/ek1': { u: 'OK', n: '승인됨', c: 'near', t: '글', ts: 1 }, 'users/OK/lastMsg': 1 }));
  await expect('채팅 지우기: 귓속말과 기록을 같은 열쇠로 보내기', 'allow', () => ok.ref().update({ 'chat/whisper/OTHER/ek2': wh(), 'logs/chat/ek2': { u: 'OK', n: '승인됨', c: 'w', to: 'OTHER', toNick: '다른이', t: '속닥', ts: 1 }, 'users/OK/lastMsg': 1 }));
  await root.ref('chat/public/ek3').set(line({ u: 'OTHER', ts: Date.now() }));
  await expect('채팅 지우기: 남이 쓴 것처럼 꾸민 표시는 못 적는다', 'deny', () => ok.ref('chat/public/ef1').set(line({ u: 'OTHER', del: 'ek3' })));
  await expect('채팅 지우기: 남이 보낸 것처럼 꾸민 귓속말 표시는 못 적는다', 'deny', () => ok.ref('chat/whisper/OTHER/ef2').set(wh({ f: 'ADMIN', del: 'ek2' })));
  await expect('채팅 지우기: 화면이 직접 남의 글을 지우기', 'deny', () => ok.ref('chat/public/ek3').remove());
  await expect('채팅 지우기: 기록에 지운 표시를 화면이 직접 적기', 'deny', () => ok.ref('logs/chat/ek1/x').set(1));
  await root.ref('chat/whisper/OTHER/es1').set({ f: 'OK', fn: '승인됨', t: '삭제', ts: 1, del: 'ek2' });
  await expect('채팅 지우기: 받은 사람이 제 칸의 표시를 치우기', 'allow', () => other.ref('chat/whisper/OTHER/es1').remove());
  await root.ref().update({ 'chat/public/ek1': null, 'chat/public/ek3': null, 'chat/whisper/OTHER': null, 'logs/chat/ek1': null, 'logs/chat/ek2': null, 'users/OK/lastMsg': null });
}
await expect('맵: 다른 맵 사용자에게 관리자 순간이동 거부', 'deny', () => admin.ref('players/OTHER/tp').set({ f: 'ADMIN', x: 1, y: 1, t: 1 }));
await root.ref('players/OTHER/m').remove();
for (const [kind, value] of Object.entries(spatial)) {
  await expect(`맵: 식별자 없는 기존 기본 공간 사용자에게 ${kind} 허용`, 'allow', () => ok.ref(`players/OTHER/${kind}`).set(value));
}
await expect('맵: 같은 맵 사용자에게 관리자 순간이동 허용', 'allow', () => admin.ref('players/OTHER/tp').set({ f: 'ADMIN', x: 1, y: 1, t: 1 }));
// 빠따 (2026-11-11): b=1 이 붙은 밀치기·말랑이·끌기는 보낸 사람의 지갑 bt 가 같은 쓰기에서 줄 때만
await root.ref('wallet/OK').set({ c: 0, e: 0, bt: 2 });
await expect('빠따: 지갑을 안 건드리고 b=1 밀치기', 'deny', () => ok.ref('players/OTHER/push').set({ ...spatial.push, b: 1 }));
await expect('빠따: 빠따 수를 그대로 둔 채 b=1 밀치기', 'deny', () => ok.ref().update({ 'players/OTHER/push': { ...spatial.push, b: 1 }, 'wallet/OK/bt': 2 }));
await expect('빠따: 하나를 쓰며 b=1 밀치기', 'allow', () => ok.ref().update({ 'players/OTHER/push': { ...spatial.push, b: 1 }, 'wallet/OK/bt': 1 }));
await expect('빠따: b=2(어둠의 빠따)인데 보통 빠따를 줄임', 'deny', () => ok.ref().update({ 'players/OTHER/toss': { ...spatial.toss, b: 2 }, 'wallet/OK/bt': 0 }));
await expect('빠따: b 에 모르는 값', 'deny', () => ok.ref().update({ 'players/OTHER/toss': { ...spatial.toss, b: 3 }, 'wallet/OK/bt': 0 }));
await expect('빠따: 하나를 쓰며 b=1 말랑이', 'allow', () => ok.ref().update({ 'players/OTHER/toss': { ...spatial.toss, b: 1 }, 'wallet/OK/bt': 0 }));
await expect('빠따: 남은 게 없는데 b=1 끌기', 'deny', () => ok.ref().update({ 'players/OTHER/pull': { ...spatial.pull, b: 1 }, 'wallet/OK/bt': 0 }));
await expect('빠따: b 없는 보통 끌기는 그대로', 'allow', () => ok.ref('players/OTHER/pull').set(spatial.pull));
await expect('빠따: 돈 안 내고 빠따 늘리기', 'deny', () => ok.ref('wallet/OK/bt').set(5));
// 어둠의 빠따 (2026-11-17): b=2 는 지갑 bd 가 같은 쓰기에서 줄 때만. 개수는 b='darkbat' 결제에서만 는다
await root.ref().update({ 'wallet/OK': { c: 10000, e: 10000, bt: 2 }, 'config/prices/darkbat': 3000, 'config/prices/bat': 1000 });
await expect('어둠의 빠따: 돈 안 내고 늘리기', 'deny', () => ok.ref('wallet/OK/bd').set(3));
await expect('어둠의 빠따: 2개를 1개 값에', 'deny', () => ok.ref('wallet/OK').update({ c: 7000, sp: 3000, b: 'darkbat', bd: 2 }));
await expect('어둠의 빠따: 값만 내고 개수는 그대로', 'deny', () => ok.ref('wallet/OK').update({ c: 7000, sp: 3000, b: 'darkbat' }));
await expect('어둠의 빠따: 사면서 보통 빠따 끼워 넣기', 'deny', () => ok.ref('wallet/OK').update({ c: 7000, sp: 3000, b: 'darkbat', bd: 1, bt: 5 }));
await expect('어둠의 빠따: 보통 빠따를 사면서 끼워 넣기', 'deny', () => ok.ref('wallet/OK').update({ c: 9000, sp: 1000, b: 'bat', bt: 3, bd: 1 }));
await expect('어둠의 빠따: 2개 구매', 'allow', () => ok.ref('wallet/OK').update({ c: 4000, sp: 6000, b: 'darkbat', bd: 2 }));
await expect('어둠의 빠따: 획득하면서 늘리기', 'deny', () => ok.ref('wallet/OK').update({ c: 4010, e: 10010, bd: 3 }));
await expect('어둠의 빠따: 지갑을 안 건드리고 b=2 밀치기', 'deny', () => ok.ref('players/OTHER/push').set({ ...spatial.push, b: 2 }));
await expect('어둠의 빠따: 보통 빠따만 줄이며 b=2 밀치기', 'deny', () => ok.ref().update({ 'players/OTHER/push': { ...spatial.push, b: 2 }, 'wallet/OK/bt': 1 }));
await expect('어둠의 빠따: 하나를 쓰며 b=2 밀치기', 'allow', () => ok.ref().update({ 'players/OTHER/push': { ...spatial.push, b: 2 }, 'wallet/OK/bd': 1 }));
await expect('어둠의 빠따: 하나를 쓰며 b=2 말랑이 + 관리자용 기록', 'allow', () => ok.ref().update({ 'players/OTHER/toss': { ...spatial.toss, b: 2 }, 'wallet/OK/bd': 0, 'logs/chat/darklog1': { u: 'OK', n: '승인됨', c: 'd', to: 'OTHER', toNick: '닉', t: '🌑 어둠의 빠따 (말랑이)', ts: { '.sv': 'timestamp' } } }));
await expect('어둠의 빠따: 남은 게 없는데 b=2 끌기', 'deny', () => ok.ref().update({ 'players/OTHER/pull': { ...spatial.pull, b: 2 }, 'wallet/OK/bd': 0 }));
await expect('어둠의 빠따: 기록은 관리자만 읽는다', 'deny', () => ok.ref('logs/chat/darklog1').get());
await expect('어둠의 빠따: 관리자는 기록을 읽는다', 'allow', () => admin.ref('logs/chat/darklog1').get());
await expect('어둠의 빠따: 남의 이름으로 기록 남기기', 'deny', () => ok.ref('logs/chat/darklog2').set({ u: 'OTHER', n: '닉', c: 'd', t: 'x', ts: 1 }));
await root.ref().update({ 'logs/chat/darklog1': null, 'wallet/OK': { c: 0, e: 0, bt: 0 } });
await expect('빠따: 방어 깨짐 표시(풀리는 시각)', 'allow', () => other.ref('players/OTHER/gb').set(Date.now() + 60000));
await expect('빠따: 방어 깨짐 표시가 너무 먼 미래', 'deny', () => other.ref('players/OTHER/gb').set(Date.now() + 3600000));
await expect('빠따: 방어 깨짐 표시에 숫자가 아닌 값', 'deny', () => other.ref('players/OTHER/gb').set(true));
// 펫 먹이 (px): 먹이 결제(b='petfood')에서 pp 의 펫만 오른다. 그 밖의 쓰기는 px 를 못 바꾼다 (지갑 규칙이 맨 위에서 한 번 묻는다)
await root.ref().update({ 'wallet/OK': { c: 10000, e: 10000, b: 'petfood', pp: 'petdog', px: { petdog: 2 } }, 'config/prices/petfood': 10, 'config/prices/bait': 5 });
await expect('펫 먹이: 돈 안 내고(b 는 petfood 그대로) 경험치 올리기', 'deny', () => ok.ref('wallet/OK/px/petdog').set(3));
await expect('펫 먹이: 획득하면서 경험치 올리기', 'deny', () => ok.ref('wallet/OK').update({ c: 10010, e: 10010, 'px/petdog': 3 }));
await expect('펫 먹이: 미끼를 사면서 경험치 끼워 넣기', 'deny', () => ok.ref('wallet/OK').update({ c: 9995, sp: 5, b: 'bait', bait: 1, 'px/petdog': 3 }));
await expect('펫 먹이: 먹이면서 다른 펫 경험치 끼워 넣기', 'deny', () => ok.ref('wallet/OK').update({ c: 9982, sp: 18, b: 'petfood', pp: 'petdog', 'px/petdog': 3, 'px/petcat': 5 }));
await expect('펫 먹이: 값이 모자람 (먹은 수만큼 오른 값)', 'deny', () => ok.ref('wallet/OK').update({ c: 9990, sp: 10, b: 'petfood', pp: 'petdog', 'px/petdog': 3 }));
await expect('펫 먹이: 1개 (10 + 4×2)', 'allow', () => ok.ref('wallet/OK').update({ c: 9982, sp: 18, b: 'petfood', pp: 'petdog', 'px/petdog': 3 }));
await expect('펫 먹이: 미끼 구매는 경험치를 그대로 두면 된다', 'allow', () => ok.ref('wallet/OK').update({ c: 9977, sp: 23, b: 'bait', bait: 1 }));
await root.ref().update({ 'config/prices/petfood': null, 'config/prices/bait': null });
await root.ref('wallet/OK').remove();
await root.ref().update({
  'mafia/game/st': 'day',
  'mafia/game/players/OK': { alive: false },
  'mafia/game/players/OTHER': { alive: true },
  'occ/1_1': 'OTHER',
});
await expect('맵: 마피아 유령과 산 사람이 겹친 자리에서도 걸음 가능', 'allow', () => ok.ref().update({
  'occ/1_1': null, 'occ/2_1': 'OK', 'players/OK/x': 2,
}));
await root.ref('mafia').remove();
await expect('맵: 근처 채팅의 맵 위조 거부', 'deny', () => ok.ref('chat/public/fake-map').set({ u: 'OK', n: '닉', t: '다른 공간', c: 'near', m: 'portal-garden', x: 1, y: 1, ts: 1 }));
await expect('맵: 기존 기본 공간의 맵 식별자 없는 채팅 허용', 'allow', () => ok.ref('chat/public/legacy-main').set({ u: 'OK', n: '닉', t: '기본 공간', c: 'near', x: 1, y: 1, ts: 1 }));

// ---------- 옛 5마리 경마는 걷어 냈다 (2026-12-01) ----------
// 판은 2026-11-24 에 없앴고 안 받은 배당이 없어서 규칙(casino 블록, 지갑의 배팅·배당 갈래)을 지웠다. 지갑에 남아 있는 옛 칸(cb·ch·ca·cr)은 그대로 두거나 지우기만 된다
await setNow('2026-11-14 12:00:00');
await root.ref().update({ 'wallet/OK': { c: 1000, e: 1000 }, 'casino/r/R1': { o: 1, by: 'OK' } });
await expect('옛 경마: 라운드 읽기 (경로가 없다)', 'deny', () => ok.ref('casino/r/R1').get());
await expect('옛 경마: 배팅 기록', 'deny', () => ok.ref('casino/r/R1/bets/OK').set({ h: 2, a: 300, n: '닉' }));
await expect('옛 경마: 배팅 결제 (b=race)', 'deny', () => ok.ref('wallet/OK').set({ c: 700, e: 1000, sp: 300, b: 'race', cb: 'R1', ch: 2, ca: 300 }));
await expect('옛 경마: 배당 수령 칸(cr)을 새로 만들기', 'deny', () => ok.ref('wallet/OK').set({ c: 1100, e: 1100, cr: 'R1' }));
await expect('옛 경마: 보통 획득은 그대로 된다', 'allow', () => ok.ref('wallet/OK').set({ c: 1100, e: 1100 }));
await root.ref('wallet/OK').set({ c: 1000, e: 1000, cb: 'R0', ch: 2, ca: 300, cr: 'R0' });
await expect('옛 경마: 옛 칸이 남은 지갑을 통째로 쓰는 획득 (칸은 그대로)', 'allow', () => ok.ref('wallet/OK').set({ c: 1010, e: 1010, cb: 'R0', ch: 2, ca: 300, cr: 'R0' }));
await expect('옛 경마: 옛 칸 바꾸기', 'deny', () => ok.ref('wallet/OK/cr').set('R9'));
await expect('옛 경마: 옛 칸 지우기', 'allow', () => ok.ref().update({ 'wallet/OK/cb': null, 'wallet/OK/ch': null, 'wallet/OK/ca': null, 'wallet/OK/cr': null }));
await root.ref('casino').remove();
await root.ref('wallet/OK').set({ c: 700, e: 1000, sp: 300 });

// ---------- 슬롯 방: 슬롯·홀짝 (2026-12-21 에 서버 도우미로 옮겼다) ----------
// 화면은 베팅·정산을 쓰지 못하고 잭팟 금액도 읽기만 한다(서버 도우미가 관리자 권한으로 쓴다. 그 검사는 tests/worker.test.mjs).
// 지갑에 남은 옛 칸(ik·ib·ip·it·ic)은 그대로 두거나 지우기만 된다
{
  const TS = ServerValue.TIMESTAMP;
  await setNow('2026-11-14 13:00:00');
  const fresh = (w = {}) => root.ref('wallet/OK').set({ c: 100000, e: 100000, ...w });
  await root.ref('slot/jp').set(12000);
  await fresh();
  await expect('슬롯: 옛 방식의 베팅 쓰기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 99500, 'wallet/OK/sp': 500, 'wallet/OK/b': 'slot', 'wallet/OK/ik': 's', 'wallet/OK/ib': 500, 'wallet/OK/it': TS }));
  await expect('슬롯: 옛 방식의 베팅 + 잭팟 3%', 'deny', () => ok.ref().update({ 'wallet/OK/c': 99500, 'wallet/OK/sp': 500, 'wallet/OK/b': 'slot', 'wallet/OK/ik': 's', 'wallet/OK/ib': 500, 'wallet/OK/it': TS, 'slot/jp': 12015 }));
  await expect('홀짝: 옛 방식의 베팅 쓰기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 99000, 'wallet/OK/sp': 1000, 'wallet/OK/b': 'oddeven', 'wallet/OK/ik': 'o', 'wallet/OK/ib': 1000, 'wallet/OK/ip': 1, 'wallet/OK/it': TS }));
  await expect('슬롯: 표시만 적고 코인 쓰기 (b=slot)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 99500, 'wallet/OK/sp': 500, 'wallet/OK/b': 'slot' }));
  await expect('잭팟 금액: 읽기', 'allow', () => ok.ref('slot/jp').get());
  await expect('잭팟 금액: 올리기', 'deny', () => ok.ref('slot/jp').set(99999));
  await expect('잭팟 금액: 시작 금액으로 되돌리기', 'deny', () => ok.ref('slot/jp').set(10000));
  await expect('잭팟 금액: 지우기', 'deny', () => ok.ref('slot/jp').remove());
  await expect('잭팟 금액: 받으며 되돌리기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 112000, 'wallet/OK/e': 112000, 'slot/jp': 10000 }));
  // 옛 칸이 남은 지갑 (정산 안 한 판이 있는 모양)
  const old = Date.now() - 60000;
  await fresh({ ik: 'o', ib: 1000, ip: 1, it: old, ic: old - 5000, sp: 1000 });
  await expect('옛 칸이 남은 지갑: 보통 획득', 'allow', () => ok.ref().update({ 'wallet/OK/c': 100010, 'wallet/OK/e': 100010 }));
  await expect('옛 칸: 정산 표시를 바꾸며 받기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 101910, 'wallet/OK/e': 101910, 'wallet/OK/ic': old }));
  await expect('옛 칸: 건 돈 바꾸기', 'deny', () => ok.ref('wallet/OK/ib').set(5000));
  await expect('옛 칸: 베팅 시각 바꾸기', 'deny', () => ok.ref('wallet/OK/it').set(TS));
  await expect('옛 칸: 지갑을 통째로 다시 쓰기 (옛 칸은 그대로)', 'allow', async () => { const w = (await root.ref('wallet/OK').get()).val(); return ok.ref('wallet/OK').set({ ...w, c: w.c + 5, e: w.e + 5 }); });
  await expect('옛 칸: 지우기', 'allow', () => ok.ref().update({ 'wallet/OK/ik': null, 'wallet/OK/ib': null, 'wallet/OK/ip': null, 'wallet/OK/it': null, 'wallet/OK/ic': null }));
  await expect('옛 칸: 지운 뒤 새로 만들기', 'deny', () => ok.ref('wallet/OK/it').set(old));
  await expect('옛 칸: 지운 뒤에도 보통 획득', 'allow', () => ok.ref().update({ 'wallet/OK/c': 100025, 'wallet/OK/e': 100025 }));
  await root.ref().update({ 'wallet/OK': null, 'slot/jp': null });
}

// ---------- 1:1 내기 · 인디언 포커 (2026-12-21 에 서버 도우미로 옮겼다) ----------
// 화면은 내기·초대·판·테이블을 쓰지 못한다(서버 도우미가 관리자 권한으로 쓴다. 그 검사는 tests/worker.test.mjs).
// 지갑에 남은 옛 칸(dl·dc · pk·ps·pc)은 그대로 두거나 지우기만 된다. 포커의 내 카드는 여전히 나만 못 읽는다
{
  const TS = ServerValue.TIMESTAMP;
  await setNow('2026-11-14 14:00:00');
  await root.ref().update({
    'approved/OTHER': true, 'approved/THIRD': true, 'wallet/OK': { c: 50000, e: 50000 }, 'wallet/OTHER': { c: 50000, e: 50000 }, 'players/OK': presence, 'players/OTHER': presence,
    'duel/D1': { a: 'OK', b: 'OTHER', an: '닉', bn: '닉2', k: 'dice', s: 1000, o: 1 }, 'duelInv/OTHER': { id: 'D1', f: 'OK', fn: '닉', s: 1000, k: 'dice', t: 1 },
  });
  const third = as('THIRD');
  await expect('내기: 읽기', 'allow', () => third.ref('duel/D1').get());
  await expect('내기: 옛 방식의 신청 쓰기 (내기 + 판돈 + 초대)', 'deny', () => ok.ref().update({ 'duel/D2': { a: 'OK', b: 'OTHER', an: '닉', bn: '닉2', k: 'dice', s: 1000, o: TS }, 'wallet/OK/c': 49000, 'wallet/OK/sp': 1000, 'wallet/OK/b': 'duel', 'wallet/OK/dl': 'D2', 'duelInv/OTHER': { id: 'D2', f: 'OK', fn: '닉', s: 1000, k: 'dice', t: TS } }));
  await expect('내기: 내기만 만들기', 'deny', () => ok.ref('duel/D2').set({ a: 'OK', b: 'OTHER', an: '닉', bn: '닉2', k: 'dice', s: 1000, o: TS }));
  await expect('내기: 옛 방식의 수락 쓰기', 'deny', () => other.ref().update({ 'duel/D1/acc': TS, 'wallet/OTHER/c': 49000, 'wallet/OTHER/sp': 1000, 'wallet/OTHER/b': 'duel', 'wallet/OTHER/dl': 'D1', 'duelInv/OTHER': null }));
  await expect('내기: 수락 시각만 적기', 'deny', () => other.ref('duel/D1/acc').set(TS));
  await expect('내기: 거절 표시 적기', 'deny', () => other.ref('duel/D1/no').set(true));
  await expect('내기: 낚시 기록 적기', 'deny', () => ok.ref('duel/D1/fa').set(99));
  await expect('내기: 정산 표시를 적으며 받기', 'deny', () => ok.ref().update({ 'duel/D1/paid': true, 'wallet/OK/c': 51900, 'wallet/OK/e': 51900, 'wallet/OK/dc': 'D1' }));
  await expect('내기: 지우기', 'deny', () => ok.ref('duel/D1').remove());
  await expect('내기 초대: 받는 사람이 읽기', 'allow', () => other.ref('duelInv/OTHER').get());
  await expect('내기 초대: 남이 읽기', 'deny', () => third.ref('duelInv/OTHER').get());
  await expect('내기 초대: 남에게 보내기', 'deny', () => ok.ref('duelInv/OTHER').set({ id: 'D9', f: 'OK', fn: '닉', s: 1000, k: 'dice', t: TS }));
  await expect('내기 초대: 남의 것을 지우기', 'deny', () => ok.ref('duelInv/OTHER').remove());
  await expect('내기 초대: 받은 사람이 고치기', 'deny', () => other.ref('duelInv/OTHER/s').set(1));
  await expect('내기 초대: 받은 사람이 지우기 (탈퇴 때)', 'allow', () => other.ref('duelInv/OTHER').remove());
  // 옛 칸이 남은 지갑
  await root.ref('wallet/OK').set({ c: 50000, e: 50000, sp: 2000, b: 'duel', dl: 'D1', dc: 'D0', pk: 'H0', ps: 'a', pc: 'H0' });
  await expect('옛 칸이 남은 지갑: 보통 획득', 'allow', () => ok.ref().update({ 'wallet/OK/c': 50010, 'wallet/OK/e': 50010 }));
  await expect('옛 칸: 지갑을 통째로 다시 쓰기 (옛 칸은 그대로)', 'allow', async () => { const w = (await root.ref('wallet/OK').get()).val(); return ok.ref('wallet/OK').set({ ...w, c: w.c + 5, e: w.e + 5 }); });
  await expect('옛 칸: 정산 표시를 바꾸며 받기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 51915, 'wallet/OK/e': 51915, 'wallet/OK/dc': 'D1' }));
  await expect('옛 칸: 내기 결제 표시 바꾸기', 'deny', () => ok.ref('wallet/OK/dl').set('D5'));
  await expect('옛 칸: 포커 판 바꾸기', 'deny', () => ok.ref().update({ 'wallet/OK/pk': 'H1', 'wallet/OK/ps': 'b' }));
  await expect('옛 칸: 포커 정산 표시를 바꾸며 받기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 55000, 'wallet/OK/e': 55000, 'wallet/OK/pc': 'H1' }));
  await expect('옛 표시로 코인 쓰기 (b=duel)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 49015, 'wallet/OK/sp': 3000, 'wallet/OK/b': 'duel' }));
  await expect('옛 표시로 코인 쓰기 (b=poker)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 49015, 'wallet/OK/sp': 3000, 'wallet/OK/b': 'poker' }));
  await expect('옛 칸: 지우기', 'allow', () => ok.ref().update({ 'wallet/OK/dl': null, 'wallet/OK/dc': null, 'wallet/OK/pk': null, 'wallet/OK/ps': null, 'wallet/OK/pc': null }));
  await expect('옛 칸: 지운 뒤 새로 만들기', 'deny', () => ok.ref('wallet/OK/pk').set('H0'));
  await expect('옛 칸: 지운 뒤에도 보통 획득', 'allow', () => ok.ref().update({ 'wallet/OK/c': 50025, 'wallet/OK/e': 50025 }));

  // 포커: 판 H1 (a = OK, b = OTHER). 카드는 서버 도우미가 적는다
  const hand = { t: 't1', A: 100, a: 'OK', an: '닉', b: 'OTHER', bn: '닉2', pa: 100, pb: 100, st: 'bet', o: 1, tj: 1, turn: 'b', n: 0, ta: 1 };
  await root.ref().update({ 'pkh/H1': hand, 'pkt/t1': { hid: 'H1' }, 'pkc/H1': { a: { at: 4000 }, b: { at: 5000 } } });
  await expect('포커: 판 읽기', 'allow', () => third.ref('pkh/H1').get());
  await expect('포커: 테이블 읽기', 'allow', () => third.ref('pkt').get());
  await expect('포커: 판 열기 쓰기', 'deny', () => ok.ref().update({ 'pkh/H2': { t: 't2', A: 100, a: 'OK', an: '닉', pa: 100, pb: 0, st: 'wait', o: TS }, 'pkt/t2': { hid: 'H2' } }));
  await expect('포커: 테이블만 바꾸기', 'deny', () => ok.ref('pkt/t1').set({ hid: 'H9' }));
  await expect('포커: 판 고치기 (차례 넘기기)', 'deny', () => other.ref('pkh/H1').update({ turn: 'a', n: 1, ta: TS }));
  await expect('포커: 건 돈 올리기', 'deny', () => other.ref('pkh/H1/pb').set(500));
  await expect('포커: 끝난 것으로 바꾸기', 'deny', () => ok.ref('pkh/H1').update({ st: 'done', w: 'a', why: 'fold', xa: true }));
  await expect('포커: 판 지우기', 'deny', () => ok.ref('pkh/H1').remove());
  await expect('포커 카드: 내 카드 읽기 (a)', 'deny', () => ok.ref('pkc/H1/a').get());
  await expect('포커 카드: 내 카드의 값만 읽기 (a)', 'deny', () => ok.ref('pkc/H1/a/at').get());
  await expect('포커 카드: 상대 카드 읽기 (a 가 b 의 것)', 'allow', () => ok.ref('pkc/H1/b/at').get());
  await expect('포커 카드: 내 카드 읽기 (b)', 'deny', () => other.ref('pkc/H1/b/at').get());
  await expect('포커 카드: 상대 카드 읽기 (b 가 a 의 것)', 'allow', () => other.ref('pkc/H1/a/at').get());
  await expect('포커 카드: 두 장을 한꺼번에 읽기', 'deny', () => ok.ref('pkc/H1').get());
  await expect('포커 카드: 구경꾼이 읽기', 'deny', () => third.ref('pkc/H1/a/at').get());
  await expect('포커 카드: 내 카드 적기', 'deny', () => ok.ref('pkc/H1/a/at').set(1234));
  await expect('포커 카드: 상대 카드 적기', 'deny', () => ok.ref('pkc/H1/b/at').set(1234));
  await expect('포커 카드: 지우기', 'deny', () => ok.ref('pkc/H1').remove());
  await root.ref('pkh/H1').update({ st: 'done', w: 'a', why: 'show', xa: true, xb: true });
  await expect('포커 카드: 끝난 판은 내 카드도 읽는다', 'allow', () => ok.ref('pkc/H1/a/at').get());
  await expect('포커 카드: 끝난 판은 구경꾼도 읽는다', 'allow', () => third.ref('pkc/H1/b/at').get());
  await expect('내기: 접속 표시에 신청 안 받음', 'allow', () => ok.ref('players/OK/nd').set(true));
  await expect('내기: 접속 표시에 이상한 값', 'deny', () => ok.ref('players/OK/nd').set('x'));
  await root.ref().update({ duel: null, duelInv: null, pkh: null, pkc: null, pkt: null, 'wallet/OK': null, 'wallet/OTHER': null, 'players/OK/nd': null, 'approved/THIRD': null });
}

// ---------- 게시판: 패치 노트 분류는 관리자만 (2026-11-12) ----------
const post = (u, cat) => ({ title: '제목', body: '내용', u, n: '닉', ts: 1, cc: 0, cat });
await expect('게시판: 일반 사용자가 똥글 쓰기', 'allow', () => ok.ref('board/posts/p-junk').set(post('OK', 'junk')));
await expect('게시판: 일반 사용자가 패치 노트 쓰기', 'deny', () => ok.ref('board/posts/p-fake').set(post('OK', 'patch')));
await expect('게시판: 없는 분류', 'deny', () => ok.ref('board/posts/p-bad').set(post('OK', 'notice')));
await expect('게시판: 관리자가 패치 노트와 알림 칸을 한 번에 쓰기', 'allow', () => admin.ref().update({ 'board/posts/p-patch': post('ADMIN', 'patch'), 'config/patchNote': { id: 'p-patch', t: '제목' } }));
await expect('게시판: 일반 사용자가 패치 노트 알림 칸 쓰기', 'deny', () => ok.ref('config/patchNote').set({ id: 'x', t: '가짜' }));
await expect('게시판: 일반 사용자가 패치 노트 알림 칸 읽기', 'allow', () => ok.ref('config/patchNote').get());
// 댓글 수 (2026-12-18: 건의 글의 댓글 수가 -1 로 내려가 있었다). 화면이 지키는 것(board.ts deleteComment)과 바로잡는 길(syncCommentCount)을 규칙이 어떻게 받는지
const cm = (u) => ({ u, n: '닉', t: '댓글', ts: 1 });
await expect('댓글 수: 댓글 달기와 수 +1', 'allow', () => ok.ref().update({ 'board/comments/p-junk/c1': cm('OK'), 'board/posts/p-junk/cc': 1 }));
await expect('댓글 수: 관리자는 없는 댓글을 지우며 수를 줄일 수 있다 (그래서 화면이 있는지 먼저 본다)', 'allow', () => admin.ref().update({ 'board/comments/p-junk/nope': null, 'board/posts/p-junk/cc': 0 }));
await expect('댓글 수: 글쓴이도 댓글 쓴 사람도 아닌 사람이 실제 수로 바로잡기', 'allow', () => other.ref('board/posts/p-junk/cc').set(1));
await expect('댓글 수: 없는 글의 수는 쓸 수 없다', 'deny', () => other.ref('board/posts/p-none/cc').set(1));
await expect('댓글 수: 남의 글에서 남의 댓글 지우기', 'deny', () => other.ref().update({ 'board/comments/p-junk/c1': null, 'board/posts/p-junk/cc': 0 }));
await expect('댓글 수: 글쓴이가 없는 댓글 지우기 (다른 댓글이 남아 있을 때)', 'deny', () => ok.ref().update({ 'board/comments/p-junk/nope': null, 'board/posts/p-junk/cc': 0 }));
await expect('댓글 수: 내 댓글 지우기와 수 -1', 'allow', () => ok.ref().update({ 'board/comments/p-junk/c1': null, 'board/posts/p-junk/cc': 0 }));
await expect('댓글 수: 글쓴이는 댓글이 하나도 없으면 없는 댓글을 지우며 수를 줄일 수 있다 (화면이 먼저 본다)', 'allow', () => ok.ref().update({ 'board/comments/p-junk/nope': null, 'board/posts/p-junk/cc': -1 }));
await root.ref().update({ 'board/comments': null, 'board/posts/p-junk/cc': 0 });

// ---------- 눈사람 부순 벌칙 (users/{uid}/snowBrokenAt · players/{uid}/sn · winter/events). 벌칙 30분 = 1800000ms ----------
// 저장된 시각은 관리자 권한(root)으로 직접 심는다. 규칙의 now 는 에뮬레이터의 실제 시각이라 심는 시각도 Date.now() 기준으로 잡는다.
// 클라이언트가 믿어지는 한계는 그대로다: 눈사람이 실제로 있었는지는 서버가 모른다. 아래 '알려진 한계' 시험이 그것을 적어 둔다
{
  await setNow('2026-11-14 12:00:00');
  const TS = ServerValue.TIMESTAMP;
  const active = () => Date.now() - 60000;       // 1분 전에 부숨 → 29분 남음
  const expired = () => Date.now() - 3600000;    // 1시간 전 → 끝남
  const userNode = (stamp, extra = {}) => ({ ...profile('ok', '승인됨'), ...(stamp ? { snowBrokenAt: stamp } : {}), ...extra });
  // 한 시험 전의 상태를 새로 깐다: 저장된 시각(stamp)과 presence(sn 이 undefined 면 presence 없음, null 이면 sn 없는 presence)
  const seed = async (stamp, sn, extra = {}) => {
    await root.ref().update({ 'users/OK': userNode(stamp), 'approved/OK': true, 'approved/OTHER': true, players: null, occ: null, winter: null, 'config/hoursBlock': null, ...extra });
    if (sn !== undefined) await root.ref('players/OK').set({ ...presence, hb: Date.now(), ...(sn ? { sn } : {}) });
  };
  const gone = async (label, path) => { if ((await root.ref(path).get()).exists()) { fail++; console.log(`  ✖ ${label}`); } else pass++; };
  const kept = async (label, path) => { if (!(await root.ref(path).get()).exists()) { fail++; console.log(`  ✖ ${label}`); } else pass++; };

  // --- users/{uid}/snowBrokenAt ---
  let S = active();
  await seed(null);
  await expect('벌칙(users): 처음 부수면 서버 시각으로 쓸 수 있다', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(TS));
  await seed(null);
  await expect('벌칙(users): 서버 시각이 아닌 값(과거)을 직접 쓰기', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(Date.now() - 1000));
  await expect('벌칙(users): 먼 미래 값', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(Date.now() + 3600000));
  await expect('벌칙(users): 숫자가 아닌 값', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(true));
  await expect('벌칙(users): 남이 내 벌칙 시각을 쓰기', 'deny', () => other.ref('users/OK/snowBrokenAt').set(TS));
  await seed(S);
  await expect('벌칙(users): 벌칙 중에 다시 부수면(10초 지난 뒤) 시각이 갱신된다', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(TS));
  // 재부수기 간격 10초 (shared/snowpenalty.ts SNOW_BREAK_GAP_MS). 에뮬레이터 시계와 시험 사이의 지연이 있어 경계가 아닌 분명히 안/밖인 값으로만 본다
  const R = Date.now() - 3000;
  await seed(R);
  await expect('벌칙(users): 3초 전에 부쉈는데 또 서버 시각으로 쓰기 (간격 미달)', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(TS));
  await expect('벌칙(users): 간격 미달에 프로필 통째로 덮어쓰며 새 시각', 'deny', () => ok.ref('users/OK').set(userNode(TS)));
  await expect('벌칙(users): 간격 미달에도 같은 값 다시 쓰기는 된다', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(R));
  await seed(Date.now() - 20000);
  await expect('벌칙(users): 20초 전에 부쉈다면 다시 부술 수 있다', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(TS));
  await seed(S);
  await expect('벌칙(users): 벌칙 중에 시각을 앞당겨(줄여) 쓰기', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(S - 1000));
  await expect('벌칙(users): 벌칙 중에 0 으로 쓰기', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(0));
  await expect('벌칙(users): 벌칙 중에 칸 지우기', 'deny', () => ok.ref('users/OK/snowBrokenAt').remove());
  await expect('벌칙(users): 벌칙 중에 null 로 쓰기', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': null }));
  await expect('벌칙(users): 벌칙 중에 같은 값 다시 쓰기', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(S));
  await expect('벌칙(users): 벌칙 중에 프로필 통째로 덮어쓰며 칸 빼기', 'deny', () => ok.ref('users/OK').set(userNode(null)));
  await expect('벌칙(users): 벌칙 중에 프로필 통째로 덮어쓰며 더 옛 시각', 'deny', () => ok.ref('users/OK').set(userNode(S - 600000)));
  await expect('벌칙(users): 벌칙 중에 프로필 통째로 덮어쓰되 칸 유지', 'allow', () => ok.ref('users/OK').set(userNode(S)));
  await expect('벌칙(users): 관리자는 벌칙을 지울 수 있다', 'allow', () => admin.ref('users/OK/snowBrokenAt').remove());
  await seed(S);
  await expect('벌칙(users): 관리자가 서버 시각으로 쓰기', 'allow', () => admin.ref('users/OK/snowBrokenAt').set(TS));
  await seed(expired());
  await expect('벌칙(users): 끝난 뒤에는 칸을 지울 수 있다', 'allow', () => ok.ref('users/OK/snowBrokenAt').remove());
  await seed(expired());
  await expect('벌칙(users): 끝난 뒤 프로필을 통째로 덮어써도 된다', 'allow', () => ok.ref('users/OK').set(userNode(null)));
  await seed(expired());
  await expect('벌칙(users): 끝난 뒤 옛 값보다 낮추는 직접 쓰기는 값 검증에 걸린다', 'deny', () => ok.ref('users/OK/snowBrokenAt').set(expired() - 1000));
  await expect('벌칙(users): 끝난 뒤 다시 부수면 새 벌칙', 'allow', () => ok.ref('users/OK/snowBrokenAt').set(TS));

  // 벌칙 중에도 평소 프로필 쓰기(닉네임·아바타·꾸미기·접속 시각·마지막 위치)는 그대로 된다 — 칸 하나만 쓰는 부분 쓰기라도 막지 않는다
  await seed(S);
  await expect('벌칙 중 프로필: 닉네임·아바타 바꾸기', 'allow', () => ok.ref().update({ 'users/OK/nick': '바뀐닉', 'users/OK/avatar': 'm-2' }));
  await expect('벌칙 중 프로필: 닉네임이 너무 짧음은 평소처럼 거부', 'deny', () => ok.ref('users/OK/nick').set('가'));
  await expect('벌칙 중 프로필: 꾸미기 착용 칸', 'allow', () => ok.ref('users/OK/eq/h').remove());
  await expect('프로필: 탑승 칸(eq.nr)은 없앴다 (모르는 칸)', 'deny', () => ok.ref('users/OK/eq/nr').set(true));
  await expect('벌칙 중 프로필: 접속 시각', 'allow', () => ok.ref('users/OK').update({ lastLoginAt: TS }));
  await expect('벌칙 중 프로필: 마지막 위치', 'allow', () => ok.ref('users/OK/lastPos').set({ x: 3, y: 4, d: 0 }));
  await expect('벌칙 중 프로필: 선물 받은 칸을 남이 쓰는 경로는 그대로 막힘', 'deny', () => other.ref('users/OK/own/hat1').set(true));
  await kept('벌칙 중 프로필 쓰기 뒤에도 벌칙 칸이 남아 있다', 'users/OK/snowBrokenAt');

  // 탈퇴·삭제: 벌칙 중에 프로필만 지워 벌칙을 없애고 다시 만드는 길을 막는다. 탈퇴(승인 표시까지 한 번에 지움)는 된다
  await seed(S, undefined, { 'signups/OK': { name: '김승인', reason: '친구 소개', at: 1 }, 'ids/ok': 'OK', 'nicknames/승인됨': 'OK' });
  await root.ref('winter/events/OK').set({ ts: S }); // 지워질 알림 기록 (seed 가 winter 를 비우므로 따로)
  await expect('벌칙(users): 남이 내 알림 기록을 지우기', 'deny', () => other.ref('winter/events/OK').remove());
  await expect('벌칙(users): 벌칙 중에 프로필만 지우기', 'deny', () => ok.ref('users/OK').remove());
  await kept('벌칙 중 프로필 삭제가 거부되면 프로필이 남는다', 'users/OK');
  await expect('벌칙(users): 지우고 벌칙 없이 다시 만들기(한 번에)', 'deny', () => ok.ref('users/OK').set(userNode(null)));
  await expect('벌칙(users): 벌칙 중 프로필 삭제 + 승인 표시는 그대로', 'deny', () => ok.ref().update({ 'users/OK': null, 'signups/OK': null }));
  await expect('벌칙(users): 벌칙 중에도 탈퇴(프로필·승인·신청서·아이디·닉네임을 한 번에 삭제)는 된다', 'allow', () => ok.ref().update({ 'signups/OK': null, 'approved/OK': null, 'users/OK': null, 'ids/ok': null, 'nicknames/승인됨': null, 'players/OK': null, 'sessions/OK': null, 'wallet/OK': null, 'fish/book/OK': null, 'bug/book/OK': null, 'winter/events/OK': null }));
  await gone('탈퇴 뒤 알림 기록(winter/events/OK)이 남아 있다', 'winter/events/OK');
  await gone('탈퇴 뒤 프로필이 남아 있다', 'users/OK');
  await gone('탈퇴 뒤 승인 표시가 남아 있다', 'approved/OK');
  await seed(expired());
  await expect('벌칙(users): 끝난 뒤에는 프로필만 지울 수 있다', 'allow', () => ok.ref('users/OK').remove());
  await seed(null);
  await expect('벌칙(users): 벌칙이 없던 사람의 프로필 삭제는 평소대로', 'allow', () => ok.ref('users/OK').remove());
  await seed(S);
  await expect('벌칙(users): 관리자 삭제(거절·강제 탈퇴)는 벌칙 중에도 된다', 'allow', () => admin.ref('users/OK').remove());

  // --- players/{uid}/sn ---
  await seed(S, S);
  await expect('presence: 벌칙 중 걸음(칸 하나 쓰기)', 'allow', () => ok.ref('players/OK/x').set(3));
  await expect('presence: 벌칙 중 하트비트', 'allow', () => ok.ref('players/OK').update({ hb: TS }));
  await expect('presence: 벌칙 중 맵 이동 쓰기(점유 + 맵·좌표)', 'allow', () => ok.ref().update({ 'occ/portal-garden~2_2': 'OK', 'players/OK/m': 'portal-garden', 'players/OK/x': 2, 'players/OK/y': 2 }));
  await expect('presence: 벌칙 중 sn 칸만 지우기', 'deny', () => ok.ref('players/OK/sn').remove());
  await expect('presence: 벌칙 중 sn 을 null 로 쓰기', 'deny', () => ok.ref('players/OK').update({ sn: null }));
  await expect('presence: 벌칙 중 sn 을 더 옛 값으로', 'deny', () => ok.ref('players/OK/sn').set(S - 1));
  await expect('presence: 벌칙 중 sn 을 서버 시각(저장값과 다름)으로', 'deny', () => ok.ref('players/OK/sn').set(TS));
  await kept('sn 거부 뒤에도 presence 의 sn 이 남는다', 'players/OK/sn');
  await expect('presence: 벌칙 중 다른 칸을 쓰며 sn 을 빼 통째로 덮어쓰기', 'deny', () => ok.ref('players/OK').set({ ...presence, hb: TS }));
  await expect('presence: 벌칙 중 통째로 덮어쓰며 sn 위조', 'deny', () => ok.ref('players/OK').set({ ...presence, hb: TS, sn: S - 1 }));
  await expect('presence: 벌칙 중 통째로 덮어쓰며 sn 이 저장값과 같음', 'allow', () => ok.ref('players/OK').set({ ...presence, hb: TS, sn: S }));
  await expect('presence: 벌칙 중 퇴장(presence 삭제)은 된다', 'allow', () => ok.ref('players/OK').remove());
  await expect('presence: 퇴장 뒤 sn 없이 다시 입장', 'deny', () => ok.ref().update({ 'occ/1_1': 'OK', 'players/OK': { ...presence, hb: TS } }));
  await expect('presence: 퇴장 뒤 sn 을 싣고 다시 입장', 'allow', () => ok.ref().update({ 'occ/1_1': 'OK', 'players/OK': { ...presence, hb: TS, sn: S } }));
  await expect('presence: 관리자는 sn 이 없는 presence 도 쓴다', 'allow', () => admin.ref('players/OK/sn').remove());
  await expect('presence: 남의 유령 정리(하트비트가 120초 넘게 없는 노드 삭제)는 그대로', 'allow', async () => { await root.ref('players/OK/hb').set(Date.now() - 300000); await other.ref('players/OK').remove(); });
  await seed(S, S);
  await expect('presence: 남이 벌칙 중인 사람의 sn 을 지우기', 'deny', () => other.ref('players/OK/sn').remove());
  await seed(null, 5);
  await expect('presence: 저장된 벌칙이 없는데 sn 을 만들어 올리기', 'deny', () => ok.ref('players/OK/sn').set(Date.now() - 1000));
  await seed(null, null);
  await expect('presence: 벌칙이 없는 사람의 평소 쓰기(sn 없음)', 'allow', () => ok.ref('players/OK/x').set(3));
  await expect('presence: 벌칙이 없는 사람이 통째로 입장(sn 없음)', 'allow', () => ok.ref('players/OK').set({ ...presence, hb: TS }));
  const E = expired();
  await seed(E, null);
  await expect('presence: 끝난 벌칙은 sn 없이도 쓰인다', 'allow', () => ok.ref('players/OK/x').set(3));
  await expect('presence: 끝난 벌칙은 통째로 입장도 sn 없이 된다', 'allow', () => ok.ref('players/OK').set({ ...presence, hb: TS }));
  await seed(E, E);
  await expect('presence: 끝난 뒤 sn 을 거두기(하트비트와 함께)', 'allow', () => ok.ref('players/OK').update({ hb: TS, sn: null }));

  // 부술 때: 벌칙 시각 + presence sn + 알림 항목을 쓰기 한 번에. 따로 쓰면 그 사이 걸음·하트비트가 거부된다 (아래 '따로 쓰면' 시험)
  // 알림 기록은 계정당 하나: winter/events/{uid} = { ts } (부술 때마다 덮어쓴다). 푸시 키로 쌓이는 길은 없다
  const brk = () => ({ 'users/OK/snowBrokenAt': TS, 'players/OK/sn': TS, 'winter/events/OK': { ts: TS } });
  await seed(null, null);
  await expect('부수기: 벌칙 시각 + sn + 알림을 한 번에 (처음)', 'allow', () => ok.ref().update(brk()));
  await expect('부수기: 곧바로 이어지는 걸음·하트비트', 'allow', () => ok.ref('players/OK').update({ hb: TS, x: 4 }));
  await expect('부수기: 10초 안에 연타 (벌칙 시각·sn·알림 기록 한 번에)', 'deny', () => ok.ref().update(brk()));
  await expect('부수기: 10초 안에 알림 기록만 덮어쓰기 (users 시각은 그대로)', 'deny', () => ok.ref('winter/events/OK').set({ ts: TS }));
  await seed(S, S);
  await expect('부수기: 10초 지난 뒤 다시 부수며 sn 도 갱신(한 번에) — 기록은 덮어쓴다', 'allow', () => ok.ref().update(brk()));
  await seed(null);
  await expect('부수기: presence 가 없으면(접속이 끊긴 순간) sn 만 있는 반쪽 노드가 되어 부모 검증이 쓰기를 통째로 거부', 'deny', () => ok.ref().update(brk()));
  await gone('presence 없는 거부 뒤에 벌칙 시각이 남았다', 'users/OK/snowBrokenAt');
  await gone('presence 없는 거부 뒤에 반쪽 presence 가 남았다', 'players/OK');
  await gone('presence 없는 거부 뒤에 알림 기록이 남았다', 'winter/events/OK');
  await seed(null, null);
  await expect('부수기: 벌칙 시각만 쓰고 presence 의 sn 은 안 올리면 (알림만 같이) 허용', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await expect('부수기: 그 뒤 sn 없이 걸으면 거부 — 부수는 쪽이 sn 을 같이 실어야 하는 이유', 'deny', () => ok.ref('players/OK/x').set(5));
  await expect('부수기: 그 뒤 sn 을 올리면 다시 걸을 수 있다', 'allow', async () => ok.ref('players/OK/sn').set((await root.ref('users/OK/snowBrokenAt').get()).val()));
  await expect('부수기: sn 이 올라간 뒤 걸음', 'allow', () => ok.ref('players/OK/x').set(5));
  await seed(S, S);
  await expect('부수기: 벌칙 중 다시 부수며 users 만 갱신하면 옛 sn 이 어긋나 걸음이 거부된다', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await expect('부수기: (위 이어서) 어긋난 sn 으로 걸음', 'deny', () => ok.ref('players/OK/x').set(6));

  // --- winter/events ---
  await seed(null, null);
  await expect('알림: 벌칙 시각과 한 번에 쓴 내 uid 기록', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await seed(null);
  await expect('알림: 벌칙 시각 없이 기록만 (저장된 벌칙 없음)', 'deny', () => ok.ref('winter/events/OK').set({ ts: TS }));
  await seed(S);
  await expect('알림: 같은 쓰기에서 갱신하지 않은 옛 벌칙 시각으로 기록만 (옛 시각 재사용)', 'deny', () => ok.ref('winter/events/OK').set({ ts: TS }));
  await expect('알림: 기록에 사람(u) 같은 추가 칸', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS, u: 'OK' } }));
  await expect('알림: 기록에 문구(t) 같은 추가 칸', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS, t: '가짜 공지' } }));
  await expect('알림: 기록 시각을 서버 시각이 아닌 값으로', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: Date.now() - 1000 } }));
  await expect('알림: 기록에 ts 가 없음', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { x: 1 } }));
  await expect('알림: 기록이 숫자 하나', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': TS }));
  await expect('알림: 남의 벌칙 시각과 묶으려 하기', 'deny', () => other.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await expect('알림: 내가 남의 uid 키에 쓰기 (내 벌칙 시각과 묶어도)', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OTHER': { ts: TS } }));
  await expect('알림: 벌칙 시각이 거부되는 쓰기는 기록도 통째로 거부', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': S - 1000, 'winter/events/OK': { ts: TS } }));
  await gone('거부된 쓰기에 알림 기록이 남았다', 'winter/events/OK');

  // 푸시 키 연타(fan-out): 한 번의 허용된 쓰기에 키를 여러 개 실어 알림을 부풀리는 길이 없다 — 내 uid 키 하나만 쓸 수 있다
  await seed(null, null);
  await expect('알림: 한 쓰기에 푸시 키 여러 개 (내 uid 키 없이)', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/p1': { ts: TS }, 'winter/events/p2': { ts: TS }, 'winter/events/p3': { ts: TS } }));
  await expect('알림: 한 쓰기에 내 uid 키 + 푸시 키 여러 개', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS }, 'winter/events/p1': { ts: TS }, 'winter/events/p2': { ts: TS } }));
  await expect('알림: 푸시 키 하나만', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/-Nabc': { ts: TS } }));
  await gone('거부된 fan-out 쓰기에 내 uid 기록이 남았다', 'winter/events/OK');
  await gone('거부된 fan-out 쓰기에 푸시 키 기록이 남았다', 'winter/events/p1');
  await gone('거부된 fan-out 쓰기에 벌칙 시각이 남았다', 'users/OK/snowBrokenAt');

  // 연타(속도 제한 SNOW_BREAK_GAP_MS = 10초): 부순 지 얼마 안 되면 새 기록도 못 쓴다. 이 간격은 users 값 검증과 기록 쓰기 양쪽이 같이 본다
  await expect('알림: 첫 번째 (벌칙 시각과 한 번에)', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await expect('알림: 바로 이어서 두 번째는 거부 (연타)', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await expect('알림: 연타 중 기록만 다시 쓰기', 'deny', () => ok.ref('winter/events/OK').set({ ts: TS }));
  await seed(Date.now() - 20000);
  await root.ref('winter/events/OK').set({ ts: Date.now() - 20000 });
  await expect('알림: 20초 뒤에는 같은 uid 기록을 덮어쓴다 (쌓이지 않고 갱신)', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  {
    const evs = (await root.ref('winter/events').get()).val() || {};
    if (Object.keys(evs).length === 1 && 'OK' in evs) pass++; else { fail++; console.log(`  ✖ 알림 저장은 계정당 하나여야 한다: ${Object.keys(evs).join(',')}`); }
  }
  await expect('알림: 내 기록 지우기', 'allow', () => ok.ref('winter/events/OK').remove());
  await root.ref('winter/events/OK').set({ ts: Date.now() - 5000 });
  await expect('알림: 남이 내 기록 지우기', 'deny', () => other.ref('winter/events/OK').remove());
  await expect('알림: 관리자가 기록 지우기', 'allow', () => admin.ref('winter/events/OK').remove());
  await expect('알림: 승인된 사용자가 읽기', 'allow', () => ok.ref('winter/events').get());
  await expect('알림: 로그인 안 한 사람이 읽기', 'deny', () => anon.ref('winter/events').get());
  await expect('알림: 승인 안 된 사용자가 기록 쓰기(프로필 생성 포함)', 'deny', () => as('NEWOFF').ref().update({ 'users/NEWOFF': { ...profile('newoff', '신규'), snowBrokenAt: TS }, 'winter/events/NEWOFF': { ts: TS } }));
  await expect('알림: 승인 안 된 사용자가 읽기', 'deny', () => as('NEWOFF').ref('winter/events').get());
  await seed(null, null);
  await root.ref('config/hoursBlock').set(true);
  await setNow('2026-11-11 14:00:00');
  await expect('알림: 이용 차단 시간에는 기록을 못 쓴다', 'deny', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));
  await root.ref('config/hoursBlock').remove();
  await setNow('2026-11-14 12:00:00');

  // 남은 한계 (서버 완전 증명이 아니다): 눈사람이 실제로 있었는지는 서버가 모른다. 10초마다 한 번, 계정당 기록 하나로 묶였을 뿐 눈사람 없이도 알림을 만들 수 있다.
  await seed(null, null);
  await expect('남은 한계: 눈사람 없이도 자기 벌칙과 묶으면 알림 기록을 쓸 수 있다 (계정당 10초에 한 번)', 'allow', () => ok.ref().update({ 'users/OK/snowBrokenAt': TS, 'winter/events/OK': { ts: TS } }));

  await seed(null);
  await root.ref().update({ winter: null, players: null, occ: null, 'config/hoursBlock': null });
}

// ---------- 내 집 (homes/{uid}, 집 맵 id h-{uid}. 2026-11-17, shared/home.ts) ----------
// 나무 한 번에 2개·2.5초, 초가집 30 / 통나무집 300 + house2 / 벽돌집 1000 + house3, 창고 한 번에 20마리·30초·칸당 100마리, 든든함 300마리
{
  const SV = { '.sv': 'timestamp' };
  const H = 'homes/OK';
  await root.ref().update({ homes: null, players: null, occ: null, 'approved/OTHER': true, 'users/OK/own': null });
  // 나무
  await expect('집: 나무 2개 캐기 (처음)', 'allow', () => ok.ref(H).update({ w: 2, wa: SV }));
  await expect('집: 바로 또 캐기 (간격 2.5초)', 'deny', () => ok.ref(H).update({ w: 4, wa: SV }));
  await root.ref(H).set({ w: 10, wa: 1 });
  await expect('집: 한 번에 3개', 'deny', () => ok.ref(H).update({ w: 13, wa: SV }));
  // 곡괭이 단계의 절반만큼 더 (2026-11-19): 지갑의 pi 로 상한을 본다
  await root.ref('wallet/OK/pi').set(4);
  await expect('집: 곡괭이 4단계면 한 번에 4개 (2 + 2)', 'allow', () => ok.ref(H).update({ w: 14, wa: SV }));
  await root.ref(H).set({ w: 10, wa: 1 });
  await expect('집: 곡괭이 4단계인데 한 번에 5개', 'deny', () => ok.ref(H).update({ w: 15, wa: SV }));
  await root.ref('wallet/OK/pi').set(5);
  await expect('집: 곡괭이 5단계도 보너스는 2개 (5개는 거부)', 'deny', () => ok.ref(H).update({ w: 15, wa: SV }));
  await root.ref('wallet/OK/pi').remove();
  await root.ref(H).set({ w: 10, wa: 1 });
  await expect('집: 시각 없이 나무 늘리기', 'deny', () => ok.ref(H).update({ w: 11 }));
  await expect('집: 남의 나무 늘리기', 'deny', () => other.ref(H).update({ w: 12, wa: SV }));
  await expect('집: 대기 중인 계정이 나무 캐기', 'deny', () => pend.ref('homes/PEND').update({ w: 1, wa: SV }));
  // 들 수 있는 나무 (2026-12-15: 2,000 → 99,999)
  await expect('집: 나무 2,000개를 넘겨 캐기', 'allow', () => root.ref(H).set({ w: 2000, wa: 1 }).then(() => ok.ref(H).update({ w: 2002, wa: SV })));
  await expect('집: 나무 99,999개까지 캐기', 'allow', () => root.ref(H).set({ w: 99998, wa: 1 }).then(() => ok.ref(H).update({ w: 99999, wa: SV })));
  await expect('집: 나무 100,000개', 'deny', () => root.ref(H).set({ w: 99999, wa: 1 }).then(() => ok.ref(H).update({ w: 100000, wa: SV })));
  // 짓기
  await root.ref(H).set({ w: 10, wa: 1 });
  await expect('집: 나무 10개로 초가집', 'deny', () => ok.ref(H).update({ t: 1, w: 0 }));
  await root.ref(H).set({ w: 400, wa: 1 });
  await expect('집: 나무를 안 내고 초가집', 'deny', () => ok.ref(H).update({ t: 1 }));
  await expect('집: 초가집 (나무 -30)', 'allow', () => ok.ref(H).update({ t: 1, w: 370 }));
  await expect('집: 코인 값을 안 내고 통나무집', 'deny', () => ok.ref(H).update({ t: 2, w: 70 }));
  await root.ref('users/OK/own/house2').set(true);
  await expect('집: 나무를 덜 내고 통나무집', 'deny', () => ok.ref(H).update({ t: 2, w: 369 }));
  await expect('집: 두 단계 한꺼번에', 'deny', () => ok.ref(H).update({ t: 3, w: 0 }));
  await expect('집: 값을 낸 뒤 통나무집 (나무 -300)', 'allow', () => ok.ref(H).update({ t: 2, w: 70 }));
  await expect('집: 단계 내리기', 'deny', () => ok.ref(H).update({ t: 1 }));
  await expect('집: 단계 칸 지우기', 'deny', () => ok.ref(H + '/t').remove());
  // 창고
  await expect('집: 물고기 20마리 넣기', 'allow', () => ok.ref(H).update({ f: 20, fa: SV }));
  await expect('집: 바로 또 넣기 (간격 30초)', 'deny', () => ok.ref(H).update({ f: 40, fa: SV }));
  await root.ref(H).update({ f: 100, fa: 1 });
  await expect('집: 한 번에 21마리', 'deny', () => ok.ref(H).update({ f: 121, fa: SV }));
  await expect('집: 시각 없이 물고기 늘리기', 'deny', () => ok.ref(H).update({ f: 101 }));
  await root.ref(H).update({ f: 395, fa: 1 });
  await expect('집: 창고 한도(4칸 400마리)를 넘기기', 'deny', () => ok.ref(H).update({ f: 405, fa: SV }));
  await expect('집: 한도까지 채우기', 'allow', () => ok.ref(H).update({ f: 400, fa: SV }));
  await root.ref('homes/NOHOME').set({ w: 5, wa: 1 });
  await root.ref('approved/NOHOME').set(true);
  await expect('집: 집 없이 창고에 넣기', 'deny', () => as('NOHOME').ref('homes/NOHOME').update({ f: 1, fa: SV }));
  // 칸
  await expect('집: 값을 안 내고 칸 늘리기', 'deny', () => ok.ref(H).update({ s: 1 }));
  await root.ref('users/OK/own/hslot1').set(true);
  await expect('집: 한 번에 두 칸', 'deny', () => ok.ref(H).update({ s: 2 }));
  await expect('집: 값을 낸 칸 늘리기', 'allow', () => ok.ref(H).update({ s: 1 }));
  await root.ref(H).update({ fa: 1 });
  await expect('집: 늘린 칸만큼 더 넣기', 'allow', () => ok.ref(H).update({ f: 420, fa: SV }));
  await root.ref().update({ 'users/OK/own/hslot2': true, 'users/OK/own/hslot3': true, 'users/OK/own/hslot4': true, [H + '/s']: 3 });
  await expect('집: 통나무집에서 4번째 칸 (상한 3)', 'deny', () => ok.ref(H).update({ s: 4 }));
  // 묶음 판매(줄이기)·겨울잠
  await expect('집: 물고기 줄이기 (묶음 판매)', 'allow', () => ok.ref(H).update({ f: 320 }));
  await expect('집: 물고기를 안 먹고 든든함', 'deny', () => ok.ref(H).update({ sh: 1 }));
  await expect('집: 덜 먹고 든든함', 'deny', () => ok.ref(H).update({ f: 21, sh: 1 }));
  await expect('집: 300마리 먹고 든든함 +1', 'allow', () => ok.ref(H).update({ f: 20, sh: 1 }));
  await root.ref(H).update({ f: 700 });
  await expect('집: 든든함 한 번에 +2', 'deny', () => ok.ref(H).update({ f: 100, sh: 3 }));
  await root.ref(H).update({ sh: 3 });
  await expect('집: 든든함 4', 'deny', () => ok.ref(H).update({ f: 400, sh: 4 }));
  await expect('집: 든든함 쓰기 (줄이기)', 'allow', () => ok.ref(H).update({ sh: 2 }));
  // 문 잠금·모르는 칸
  await expect('집: 통나무집 문 잠그기', 'allow', () => ok.ref(H).update({ lk: true }));
  await root.ref('homes/OTHER').set({ t: 1, w: 0 });
  await expect('집: 초가집 문 잠그기', 'deny', () => other.ref('homes/OTHER').update({ lk: true }));
  await expect('집: 모르는 칸', 'deny', () => ok.ref(H).update({ zz: 1 }));
  // ---- 꾸미기 (fu 가구 만들기 · d 놓기 · fl 바닥 · tr 박제. 2026-11-17 저녁) ----
  await root.ref().update({ [H]: { t: 2, w: 200, wa: 1 }, 'fish/book/OK': { dragonking: { c: 1, m: 150, f: 1 } } });
  await expect('꾸미기: 나무를 안 내고 가구 만들기', 'deny', () => ok.ref(H).update({ 'fu/22': true }));
  await expect('꾸미기: 값을 덜 내고 소파 만들기 (60)', 'deny', () => ok.ref(H).update({ 'fu/22': true, w: 150 }));
  await expect('꾸미기: 목록에 없는 가구', 'deny', () => ok.ref(H).update({ 'fu/2': true, w: 180 }));
  await expect('꾸미기: 소파 만들기 (나무 -60)', 'allow', () => ok.ref(H).update({ 'fu/22': true, w: 140 }));
  await expect('꾸미기: 의자 만들기 (나무 -20)', 'allow', () => ok.ref(H).update({ 'fu/6': true, w: 120 }));
  await expect('꾸미기: 만든 가구 놓기', 'allow', () => ok.ref(H + '/d').update({ '3_3': 22 }));
  await expect('꾸미기: 안 만든 가구 놓기', 'deny', () => ok.ref(H + '/d').update({ '4_3': 23 }));
  await expect('꾸미기: 이상한 자리 이름', 'deny', () => ok.ref(H + '/d').update({ 'abc': 22 }));
  // 가구 방향 (2026-11-19): homes/{uid}/dr/{x_y} = 1 왼쪽 · 2 오른쪽 · 3 뒤
  await expect('꾸미기: 놓은 가구 돌리기 (왼쪽)', 'allow', () => ok.ref(H + '/dr').update({ '3_3': 1 }));
  await expect('꾸미기: 없는 방향 번호', 'deny', () => ok.ref(H + '/dr').update({ '3_3': 4 }));
  await expect('꾸미기: 방향에 글자', 'deny', () => ok.ref(H + '/dr').update({ '3_3': 'x' }));
  await expect('꾸미기: 이상한 자리 이름의 방향', 'deny', () => ok.ref(H + '/dr').update({ abc: 1 }));
  await expect('꾸미기: 남의 집 가구 돌리기', 'deny', () => other.ref(H + '/dr').update({ '3_3': 2 }));
  await expect('꾸미기: 가구와 방향을 같이 치우기', 'allow', () => ok.ref(H).update({ 'd/3_3': null, 'dr/3_3': null }));
  await expect('꾸미기: 다시 놓으면서 옛 방향 지우기', 'allow', () => ok.ref(H).update({ 'd/3_3': 22, 'dr/3_3': null }));
  await expect('꾸미기: 놓은 가구 치우기', 'allow', () => ok.ref(H + '/d/3_3').remove());
  await expect('꾸미기: 남의 집에 가구 놓기', 'deny', () => other.ref(H + '/d').update({ '3_3': 22 }));
  await expect('꾸미기: 나무를 안 내고 바닥 바꾸기', 'deny', () => ok.ref(H).update({ fl: 8 }));
  await expect('꾸미기: 모르는 바닥', 'deny', () => ok.ref(H).update({ fl: 2, w: 90 }));
  await expect('꾸미기: 바닥 바꾸기 (나무 -30)', 'allow', () => ok.ref(H).update({ fl: 8, w: 90 }));
  await expect('꾸미기: 잡은 물고기 박제', 'allow', () => ok.ref(H + '/tr').update({ 0: { id: 'dragonking', s: 150 } }));
  await expect('꾸미기: 안 잡은 물고기 박제', 'deny', () => ok.ref(H + '/tr').update({ 1: { id: 'nothing', s: 10 } }));
  await expect('꾸미기: 통나무집의 3번째 박제 자리', 'deny', () => ok.ref(H + '/tr').update({ 2: { id: 'dragonking', s: 150 } }));
  await expect('꾸미기: 박제 내리기', 'allow', () => ok.ref(H + '/tr/0').remove());
  // 곤충 박제 (2026-12-24): b 가 있으면 곤충 도감에서 찾는다
  await root.ref('bug/book/OK').set({ goldbug: { c: 1, m: 8, f: 1 } });
  await expect('꾸미기: 잡은 곤충 박제', 'allow', () => ok.ref(H + '/tr').update({ 0: { id: 'goldbug', s: 8, b: 1 } }));
  await expect('꾸미기: 곤충 대신 물고기로 바꿔 걸기', 'allow', () => ok.ref(H + '/tr').update({ 0: { id: 'dragonking', s: 150 } }));
  await expect('꾸미기: 안 잡은 곤충 박제', 'deny', () => ok.ref(H + '/tr').update({ 1: { id: 'fairy', s: 100, b: 1 } }));
  await expect('꾸미기: 곤충 표시 없이 곤충 박제', 'deny', () => ok.ref(H + '/tr').update({ 1: { id: 'goldbug', s: 8 } }));
  await expect('꾸미기: 물고기에 곤충 표시', 'deny', () => ok.ref(H + '/tr').update({ 1: { id: 'dragonking', s: 150, b: 1 } }));
  await expect('꾸미기: 곤충 표시에 다른 값', 'deny', () => ok.ref(H + '/tr').update({ 1: { id: 'goldbug', s: 8, b: 2 } }));
  await expect('꾸미기: 통나무집의 3번째 자리에 곤충', 'deny', () => ok.ref(H + '/tr').update({ 2: { id: 'goldbug', s: 8, b: 1 } }));
  await expect('꾸미기: 남의 집에 곤충 걸기', 'deny', () => other.ref(H + '/tr').update({ 1: { id: 'goldbug', s: 8, b: 1 } }));
  await expect('꾸미기: 곤충 박제 내리기', 'allow', () => ok.ref(H + '/tr/0').remove());
  await root.ref('bug/book/OK').remove();
  // ---- 저택 (2026-12-14, v92): 단계 4 = 나무 −2000 + 저택 짓는 값(gghouse4). 박제·사진 자리 다섯째·여섯째는 저택부터, 창고 칸은 벽돌집과 같은 6칸 ----
  {
    const keep = (await root.ref(H).get()).val();
    const TR = { id: 'dragonking', s: 150 };
    await root.ref().update({ [H]: { t: 2, w: 2000, wa: 1 }, 'users/OK/own/gghouse4': true, 'users/OK/own/house3': true });
    await expect('저택: 통나무집에서 바로 짓기 (두 단계)', 'deny', () => ok.ref(H).update({ t: 4, w: 0 }));
    await root.ref().update({ [H]: { t: 3, w: 2000, wa: 1 }, 'users/OK/own/gghouse4': null });
    await expect('저택: 값을 안 내고 짓기', 'deny', () => ok.ref(H).update({ t: 4, w: 0 }));
    await root.ref('users/OK/own/gghouse4').set(false);
    await expect('저택: 판 품목(false)으로 짓기', 'deny', () => ok.ref(H).update({ t: 4, w: 0 }));
    await root.ref('users/OK/own/gghouse4').set(true);
    await expect('저택: 나무를 덜 내고 짓기', 'deny', () => ok.ref(H).update({ t: 4, w: 1 }));
    await expect('저택: 나무를 안 내고 짓기', 'deny', () => ok.ref(H).update({ t: 4 }));
    await expect('저택: 벽돌집의 넷째 박제 자리', 'allow', () => ok.ref(H + '/tr').update({ 3: TR }));
    await expect('저택: 벽돌집의 다섯째 박제 자리', 'deny', () => ok.ref(H + '/tr').update({ 4: TR }));
    await expect('저택: 벽돌집의 다섯째 사진 자리', 'deny', () => root.ref('users/OK/own/frame1').set(true).then(() => ok.ref(H + '/ph/4').set({ k: 1, at: SV })));
    // 대리석 바닥(17)은 저택 전용 (2026-12-14)
    await root.ref(H + '/w').set(100);
    await expect('저택: 벽돌집에서 대리석 바닥', 'deny', () => ok.ref(H).update({ fl: 17, w: 70 }));
    await root.ref(H + '/w').set(1999);
    await expect('저택: 나무 1,999개로 짓기', 'deny', () => ok.ref(H).update({ t: 4, w: 0 }));
    await root.ref(H + '/w').set(2000);
    await expect('저택: 남이 지어 주기', 'deny', () => other.ref(H).update({ t: 4, w: 0 }));
    await expect('저택: 값을 낸 뒤 짓기 (나무 -2000)', 'allow', () => ok.ref(H).update({ t: 4, w: 0 }));
    await root.ref(H + '/w').set(30);
    await expect('저택: 나무를 안 내고 대리석 바닥', 'deny', () => ok.ref(H).update({ fl: 17 }));
    await expect('저택: 대리석 바닥 (나무 -30)', 'allow', () => ok.ref(H).update({ fl: 17, w: 0 }));
    await root.ref(H + '/w').set(30);
    await expect('저택: 대리석에서 다른 바닥으로 (나무 -30)', 'allow', () => ok.ref(H).update({ fl: 5, w: 0 }));
    await expect('저택: 다섯째·여섯째 박제 자리', 'allow', () => ok.ref(H + '/tr').update({ 4: TR, 5: TR }));
    await expect('저택: 일곱째 박제 자리는 없다', 'deny', () => ok.ref(H + '/tr').update({ 6: TR }));
    await expect('저택: 여섯째 사진 자리', 'allow', () => ok.ref().update({ 'homepic/OK/5': 'data:image/jpeg;base64,' + 'A'.repeat(200), [H + '/ph/5']: { k: 1, at: SV } }));
    await expect('저택: 일곱째 사진 파일은 없다', 'deny', () => ok.ref('homepic/OK/6').set('data:image/jpeg;base64,' + 'A'.repeat(200)));
    await expect('저택: 다섯 번째 단계는 없다', 'deny', () => ok.ref(H).update({ t: 5 }));
    await expect('저택: 단계 내리기', 'deny', () => ok.ref(H).update({ t: 3 }));
    // 창고 칸: 저택도 6칸까지 (칸마다 hslot 품목)
    await root.ref().update({ [H + '/s']: 5, 'users/OK/own/hslot6': true });
    await expect('저택: 창고 여섯째 칸', 'allow', () => ok.ref(H).update({ s: 6 }));
    await expect('저택: 창고 일곱째 칸은 없다', 'deny', () => root.ref('users/OK/own/hslot7').set(true).then(() => ok.ref(H).update({ s: 7 })));
    await root.ref().update({ [H]: keep, homepic: null, 'users/OK/own/gghouse4': null, 'users/OK/own/house3': null, 'users/OK/own/hslot6': null, 'users/OK/own/hslot7': null, 'users/OK/own/frame1': null });
  }
  // ---- 벤 나무 (trees/{맵}/{x_y}): 나무를 받는 쓰기와 함께, 다 자란 뒤에만 다시 ----
  await root.ref().update({ trees: null, [H + '/wa']: 1, [H + '/w']: 10 });
  await expect('나무: 나무를 받지 않고 벤 표시만', 'deny', () => ok.ref('trees/main/5_7').set(SV));
  await expect('나무: 받으면서 벤 표시', 'allow', () => ok.ref().update({ [H + '/w']: 12, [H + '/wa']: SV, 'trees/main/5_7': SV }));
  await root.ref(H + '/wa').set(1);
  await expect('나무: 방금 베인 나무를 또 베기', 'deny', () => ok.ref().update({ [H + '/w']: 14, [H + '/wa']: SV, 'trees/main/5_7': SV }));
  await expect('나무: 다 자라지 않은 기록 지우기', 'deny', () => ok.ref('trees/main/5_7').remove());
  await root.ref('trees/main/5_7').set(Date.now() - 301000);
  await expect('나무: 다 자란 나무 다시 베기', 'allow', () => ok.ref().update({ [H + '/w']: 14, [H + '/wa']: SV, 'trees/main/5_7': SV }));
  await root.ref('trees/main/9_9').set(Date.now() - 400000);
  await expect('나무: 다 자란 기록 치우기', 'allow', () => ok.ref('trees/main/9_9').remove());
  await expect('나무: 과거 시각으로 벤 표시', 'deny', () => root.ref(H + '/wa').set(1).then(() => ok.ref().update({ [H + '/w']: 16, [H + '/wa']: SV, 'trees/main/6_7': 1 })));
  await expect('나무: 이상한 자리 이름', 'deny', () => ok.ref().update({ [H + '/w']: 16, [H + '/wa']: SV, 'trees/main/zz': SV }));
  await expect('나무: 대기 중인 계정은 못 읽는다', 'deny', () => pend.ref('trees/main').get());
  await expect('나무: 승인된 계정은 읽는다', 'allow', () => ok.ref('trees/main').get());
  await root.ref().update({ trees: null, 'fish/book/OK': null });
  await root.ref(H).set({ t: 2, w: 70, wa: 1, f: 20, s: 3, sh: 2, lk: true });
  // 집 맵 id (players/{uid}/m): 내 집은 언제나, 남의 집은 초가집이거나 잠겨 있지 않을 때
  await expect('집 맵: 내 집에 들어가기 (잠가 둔 채)', 'allow', () => ok.ref('players/OK').set({ ...presence, m: 'h-OK' }));
  await expect('집 맵: 잠긴 남의 집', 'deny', () => other.ref('players/OTHER').set({ ...presence, m: 'h-OK' }));
  await root.ref(H + '/lk').remove();
  await expect('집 맵: 열린 남의 집', 'allow', () => other.ref('players/OTHER').set({ ...presence, m: 'h-OK' }));
  await expect('집 맵: 집 안 자리 잡기', 'allow', () => other.ref('occ/h-OK~1_1').set('OTHER'));
  await expect('집 맵: 내가 없는 집의 자리 잡기', 'deny', () => other.ref('occ/h-OTHER~1_1').set('OTHER'));
  await expect('집 맵: 집이 없는 사람의 집', 'deny', () => ok.ref('players/OK').set({ ...presence, m: 'h-NOBODY' }));
  await expect('집 맵: 나무만 있고 집은 없는 사람의 집', 'deny', () => ok.ref('players/OK').set({ ...presence, m: 'h-NOHOME' }));
  await root.ref('homes/OTHER/lk').set(true); // 초가집에 잠금 표시가 들어가 있어도(규칙 밖에서 넣은 값) 누구나 들어간다
  await expect('집 맵: 초가집은 누구나', 'allow', () => ok.ref('players/OK').set({ ...presence, m: 'h-OTHER' }));
  await expect('집 맵: 이상한 id', 'deny', () => ok.ref('players/OK').set({ ...presence, m: 'h-OK/../x' }));
  // ---- 2026-11-18: 고급 가구·벽지·방명록·칭호·앉기·클럽 ----
  await root.ref().update({ 'players/OK': null, 'players/OTHER': null, occ: null, [H]: { t: 3, w: 100, lk: null } });
  await expect('고급 가구: 품목 없이', 'deny', () => ok.ref(H).update({ 'fu/36': true }));
  await root.ref('users/OK/own/fn36').set(true);
  await expect('고급 가구: 품목을 가졌으면 나무 없이', 'allow', () => ok.ref(H).update({ 'fu/36': true }));
  await expect('고급 가구: 가진 품목과 다른 가구', 'deny', () => ok.ref(H).update({ 'fu/37': true }));
  // 2026-11-21: 꼬마 트리 (크리스마스 한정 가구, 품목 fn54)
  await expect('꼬마 트리: 품목 없이', 'deny', () => ok.ref(H).update({ 'fu/54': true }));
  await root.ref('users/OK/own/fn54').set(true);
  await expect('꼬마 트리: 품목을 가졌으면', 'allow', () => ok.ref(H).update({ 'fu/54': true }));
  await expect('꼬마 트리 놓기', 'allow', () => ok.ref(H + '/d/4_4').set(54));
  await expect('목록에 없는 가구 번호', 'deny', () => ok.ref(H).update({ 'fu/55': true }));
  await expect('황금 가구: 품목 없이', 'deny', () => ok.ref(H).update({ 'fu/41': true }));
  await root.ref('users/OK/own/gg41').set(true);
  await expect('황금 가구: 품목을 가졌으면', 'allow', () => ok.ref(H).update({ 'fu/41': true }));
  await expect('고급 가구 놓기', 'allow', () => ok.ref(H + '/d/3_3').set(36));
  await expect('안 만든 고급 가구 놓기', 'deny', () => ok.ref(H + '/d/3_4').set(38));
  await expect('벽지: 품목 없이', 'deny', () => ok.ref(H + '/wl').set(2));
  await root.ref('users/OK/own/wall2').set(true);
  await expect('벽지: 가진 벽지', 'allow', () => ok.ref(H + '/wl').set(2));
  await expect('벽지: 가지지 않은 벽지', 'deny', () => ok.ref(H + '/wl').set(1));
  await expect('벽지: 없는 번호', 'deny', () => ok.ref(H + '/wl').set(4));
  await expect('벽지: 기본 벽으로', 'allow', () => ok.ref(H + '/wl').remove());
  const note = { n: '닉', t: '잘 놀다 갑니다', at: ServerValue.TIMESTAMP };
  await expect('방명록: 손님이 한 줄', 'allow', () => other.ref(H + '/gb/OTHER').set(note));
  await expect('방명록: 고쳐 쓰기', 'allow', () => other.ref(H + '/gb/OTHER').set({ ...note, t: '또 올게요' }));
  await expect('방명록: 남의 이름 자리에 쓰기', 'deny', () => other.ref(H + '/gb/OK').set(note));
  await expect('방명록: 너무 긴 글', 'deny', () => other.ref(H + '/gb/OTHER').set({ ...note, t: 'x'.repeat(61) }));
  await expect('방명록: 빈 글', 'deny', () => other.ref(H + '/gb/OTHER').set({ ...note, t: '' }));
  await expect('방명록: 지난 시각', 'deny', () => other.ref(H + '/gb/OTHER').set({ ...note, at: 1 }));
  await expect('방명록: 다른 칸 끼워 넣기', 'deny', () => other.ref(H + '/gb/OTHER').set({ ...note, x: 1 }));
  await expect('방명록: 집이 없는 사람에게', 'deny', () => other.ref('homes/NOBODY/gb/OTHER').set(note));
  await expect('방명록: 승인되지 않은 계정', 'deny', () => pend.ref(H + '/gb/PEND').set(note));
  await expect('방명록: 손님이 집의 다른 칸을 건드림', 'deny', () => other.ref(H + '/w').set(999));
  await expect('방명록: 주인이 손님 글을 고침', 'deny', () => ok.ref(H + '/gb/OTHER/t').set('바꿈'));
  await expect('방명록: 주인도 자기 집에 한 줄', 'allow', () => ok.ref(H + '/gb/OK').set(note));
  await expect('방명록: 남이 남의 글 지우기', 'deny', () => pend.ref(H + '/gb/OTHER').remove());
  await expect('방명록: 주인이 손님 글 지우기', 'allow', () => ok.ref(H + '/gb/OTHER').remove());
  await other.ref(H + '/gb/OTHER').set(note);
  await expect('방명록: 쓴 사람이 자기 글 지우기', 'allow', () => other.ref(H + '/gb/OTHER').remove());
  await expect('방명록이 있어도 주인의 다른 쓰기는 그대로', 'allow', () => ok.ref(H + '/lk').set(true));
  await ok.ref('players/OK').set(presence);
  await expect('칭호: 가지지 않은 것', 'deny', () => ok.ref('players/OK/tt').set('tt-legend'));
  await root.ref('users/OK/own/tt-angler').set(true);
  await expect('칭호: 가진 것', 'allow', () => ok.ref('players/OK/tt').set('tt-angler'));
  await expect('칭호: 프로필 착용 칸', 'allow', () => ok.ref('users/OK/eq/tt').set('tt-angler'));
  await expect('칭호: 프로필 착용 칸에 없는 것', 'deny', () => ok.ref('users/OK/eq/tt').set('tt-legend'));
  // 머리핀 · 날개 · 손에 드는 것 (2026-11-26): 모자와 따로 쓰는 칸. 가진 것만
  await root.ref().update({ 'users/OK/own/pinheart': true, 'users/OK/own/balloon': true });
  await expect('머리핀: 가진 것 (프로필)', 'allow', () => ok.ref('users/OK/eq/hp').set('pinheart'));
  await expect('머리핀: 가진 것 (접속 표시)', 'allow', () => ok.ref('players/OK/hp').set('pinheart'));
  await expect('날개: 갖지 않은 것 (프로필)', 'deny', () => ok.ref('users/OK/eq/wg').set('wingangel'));
  await expect('날개: 갖지 않은 것 (접속 표시)', 'deny', () => ok.ref('players/OK/wg').set('wingangel'));
  await expect('풍선: 가진 것 (프로필과 접속 표시를 한 번에)', 'allow', () => ok.ref().update({ 'users/OK/eq/bl': 'balloon', 'players/OK/bl': 'balloon' }));
  await expect('착용 칸: 모르는 칸', 'deny', () => ok.ref('users/OK/eq/zz').set('balloon'));
  // 작명 칭호의 글자 (2026-11-27): 작명 칭호를 가진 사람만, 8자까지, 닉네임과 같은 범위의 글자 + 낱말 사이 빈칸
  // 낚시 칭호와 강태공 (2026-12-23): 1등을 적는 자리는 서버 도우미만 쓴다. 규칙은 새로 넣지 않았다 (fish 의 규칙과 "가진 것만 단다"가 그대로 지킨다)
  await expect('강태공: 1등을 적는 자리에 화면이 쓰기', 'deny', () => ok.ref('fish/king').set({ u: 'OK', c: 1, d: 1 }));
  await expect('강태공: 누가 1등인지 읽기', 'allow', () => ok.ref('fish/king').get());
  await expect('강태공: 1등이 아닌 사람의 착용 (프로필)', 'deny', () => ok.ref('users/OK/eq/tt').set('tt-fisher'));
  await expect('강태공: 1등이 아닌 사람의 착용 (접속 표시)', 'deny', () => ok.ref('players/OK/tt').set('tt-fisher'));
  await expect('강태공: 스스로 보관함에 넣기', 'deny', () => ok.ref('users/OK/own/tt-fisher').set(true));
  await root.ref('users/OK/own/tt-fisher').set(true);
  await expect('강태공: 1등의 착용', 'allow', () => ok.ref().update({ 'users/OK/eq/tt': 'tt-fisher', 'players/OK/tt': 'tt-fisher' }));
  await root.ref('users/OK/own/tt-fisher').set(false); // 1등이 바뀌었다 (서버 도우미가 내린다)
  await expect('강태공: 내려간 사람이 다시 달기', 'deny', () => ok.ref('players/OK/tt').set('tt-fisher'));
  await root.ref().update({ 'users/OK/own/tt-fish': true, 'users/OK/own/tt-fisher': null, 'users/OK/eq/tt': null, 'players/OK/tt': null });
  await expect('낚시 칭호: 달면서 단계를 같이 싣기', 'allow', () => ok.ref().update({ 'users/OK/eq/tt': 'tt-fish', 'players/OK/tt': 'tt-fish', 'players/OK/tl': 2 }));
  await expect('낚시 칭호: 고른 이름 적기 (프로필)', 'allow', () => ok.ref('users/OK/ftt').set({ s: 1, k: 1 }));
  await expect('낚시 칭호: 남의 것 바꾸기', 'deny', () => other.ref('users/OK/ftt').set({ s: 7 }));
  await root.ref().update({ 'users/OK/own/tt-fish': null, 'users/OK/ftt': null, 'users/OK/eq/tt': null, 'players/OK/tt': null, 'players/OK/tl': null });
  await expect('작명 칭호: 갖지 않은 사람의 글자 (프로필)', 'deny', () => ok.ref('users/OK/eq/ttn').set('마와버스 주인'));
  await expect('작명 칭호: 갖지 않은 사람의 글자 (접속 표시)', 'deny', () => ok.ref('players/OK/ttn').set('마와버스 주인'));
  await root.ref('users/OK/own/tt-custom').set(true);
  await expect('작명 칭호: 착용', 'allow', () => ok.ref().update({ 'users/OK/eq/tt': 'tt-custom', 'players/OK/tt': 'tt-custom' }));
  await expect('작명 칭호: 글자 짓기 (프로필과 접속 표시를 한 번에)', 'allow', () => ok.ref().update({ 'users/OK/eq/ttn': '마와버스 주인', 'players/OK/ttn': '마와버스 주인' }));
  await expect('작명 칭호: 영문·숫자', 'allow', () => ok.ref('users/OK/eq/ttn').set('GM 1'));
  await expect('작명 칭호: 아홉 자', 'deny', () => ok.ref('users/OK/eq/ttn').set('아홉글자는안되는칭'));
  await expect('작명 칭호: 빈 글자', 'deny', () => ok.ref('users/OK/eq/ttn').set(''));
  await expect('작명 칭호: 빈칸으로 시작', 'deny', () => ok.ref('users/OK/eq/ttn').set(' 마와'));
  await expect('작명 칭호: 이모지 (프로필)', 'deny', () => ok.ref('users/OK/eq/ttn').set('🏆우승'));
  await expect('작명 칭호: 이모지 (접속 표시)', 'deny', () => ok.ref('players/OK/ttn').set('🏆우승'));
  await expect('작명 칭호: 그림 기호', 'deny', () => ok.ref('users/OK/eq/ttn').set('★별'));
  await expect('작명 칭호: 숫자 값', 'deny', () => ok.ref('users/OK/eq/ttn').set(123));
  await expect('작명 칭호: 남이 내 글자를 바꾸기', 'deny', () => other.ref('users/OK/eq/ttn').set('남이쓴글'));
  await expect('작명 칭호: 남이 내 접속 표시의 글자를 바꾸기', 'deny', () => other.ref('players/OK/ttn').set('남이쓴글'));
  await expect('작명 칭호: 남이 내 글자를 지우기', 'deny', () => other.ref().update({ 'users/OK/eq/ttn': null, 'players/OK/ttn': null }));
  await expect('작명 칭호: 관리자가 글자 지우기 (프로필과 접속 표시를 한 번에)', 'allow', () => admin.ref().update({ 'users/OK/eq/ttn': null, 'players/OK/ttn': null }));
  await expect('작명 칭호: 지워진 뒤에 다시 짓기', 'allow', () => ok.ref().update({ 'users/OK/eq/ttn': '다시 지음', 'players/OK/ttn': '다시 지음' }));
  await root.ref().update({ 'users/OK/eq/ttn': null, 'users/OK/eq/tt': null, 'players/OK/ttn': null, 'players/OK/tt': null, 'users/OK/own/tt-custom': null });
  await root.ref().update({ 'users/OK/eq/hp': null, 'users/OK/eq/bl': null, 'players/OK/hp': null, 'players/OK/bl': null });
  await expect('bubble skin: not owned', 'deny', () => ok.ref('players/OK/bb').set('bb-flame'));
  await root.ref('users/OK/own/bb-ink').set(true);
  await expect('bubble skin: owned', 'allow', () => ok.ref('players/OK/bb').set('bb-ink'));
  await expect('bubble skin: profile slot', 'allow', () => ok.ref('users/OK/eq/bb').set('bb-ink'));
  await expect('bubble skin: profile slot, not owned', 'deny', () => ok.ref('users/OK/eq/bb').set('bb-flame'));
  await expect('bubble skin: take off', 'allow', () => ok.ref().update({ 'users/OK/eq/bb': null, 'players/OK/bb': null }));
  // 목소리 팩 (2026-12-23): 말풍선과 같은 길이다. 팩 안에서 고른 번호는 표시용이라 규칙이 보지 않는다
  await expect('목소리 팩: 안 산 팩', 'deny', () => ok.ref('players/OK/vo').set('vo-cute'));
  await root.ref('users/OK/own/vo-cute').set(true);
  await expect('목소리 팩: 산 팩과 고른 목소리', 'allow', () => ok.ref().update({ 'users/OK/eq/vo': 'vo-cute', 'players/OK/vo': 'vo-cute', 'players/OK/vt': 2 }));
  await expect('목소리 팩: 고른 목소리를 프로필에', 'allow', () => ok.ref('users/OK/vt/vo-cute').set(2));
  await expect('목소리 팩: 남이 내 목소리를 바꾸기', 'deny', () => other.ref('users/OK/vt/vo-cute').set(0));
  await expect('목소리 팩: 프로필 칸에 안 산 팩', 'deny', () => ok.ref('users/OK/eq/vo').set('vo-game'));
  await expect('목소리 팩: 벗기', 'allow', () => ok.ref().update({ 'users/OK/eq/vo': null, 'players/OK/vo': null, 'players/OK/vt': null }));
  await root.ref().update({ 'users/OK/own/vo-cute': null, 'users/OK/vt': null });
  // 확성기 자리 (2026-12-23. 서버 도우미만 쓴다)
  await root.ref('srv/pub/mega').set({ at: 1, u: 'OTHER', n: '남', l: 0, v: 0, q: { OTHER: 1 } });
  await expect('확성기: 승인된 사람이 읽기', 'allow', () => ok.ref('srv/pub/mega').get());
  await expect('확성기: 승인 안 된 사람이 읽기', 'deny', () => as('NEWOFF').ref('srv/pub/mega').get());
  await expect('확성기: 화면이 바로 쓰기', 'deny', () => ok.ref('srv/pub/mega').set({ at: 2, u: 'OK', n: '나', l: 0, v: 0 }));
  await expect('확성기: 관리자 화면이 바로 쓰기', 'deny', () => admin.ref('srv/pub/mega').set({ at: 2, u: 'ADM', n: '나', l: 0, v: 0 }));
  await expect('확성기: 기다리는 시간 지우기', 'deny', () => ok.ref('srv/pub/mega/q/OTHER').remove());
  await expect('서버 도우미 자리 통째로 읽기', 'deny', () => ok.ref('srv').get());
  // 미션 · 첫걸음에서 받은 기록 (2026-12-30, v119): 그 사람만 읽고, 쓰는 것은 서버 도우미뿐이다
  await root.ref('srv/u').set({ OK: { mi: { d: 20816, x: { fish: 1 } }, st: { walk: 1 } }, OTHER: { mi: { d: 20816, sp: 1 } }, NEWOFF: { st: { walk: 1 } } });
  await expect('받은 기록: 내 것 읽기', 'allow', () => ok.ref('srv/u/OK').get());
  await expect('받은 기록: 내 미션만 읽기', 'allow', () => ok.ref('srv/u/OK/mi').get());
  await expect('받은 기록: 남의 것 읽기', 'deny', () => ok.ref('srv/u/OTHER').get());
  await expect('받은 기록: 모두의 것 읽기', 'deny', () => ok.ref('srv/u').get());
  await expect('받은 기록: 승인 안 된 사람이 제 것 읽기', 'deny', () => as('NEWOFF').ref('srv/u/NEWOFF').get());
  await expect('받은 기록: 로그인 없이 읽기', 'deny', () => anon.ref('srv/u/OK').get());
  await expect('받은 기록: 미션을 지워 다시 받기', 'deny', () => ok.ref('srv/u/OK/mi').remove());
  await expect('받은 기록: 룰렛 한 번 더 늘리기', 'deny', () => ok.ref('srv/u/OK/mi/sp').set(9));
  await expect('받은 기록: 첫걸음을 지워 다시 받기', 'deny', () => ok.ref('srv/u/OK/st').remove());
  await expect('받은 기록: 관리자 화면이 바로 쓰기', 'deny', () => admin.ref('srv/u/OK/st/walk').set(1));
  // 새내기 칭호는 가격표에 값이 없어 살 수 없고, 화면이 스스로 보관함에 넣을 수도 없다
  await root.ref('config/prices/tt-first').remove();
  await expect('새내기 칭호: 화면이 보관함에 넣기', 'deny', () => ok.ref('users/OK/own/tt-first').set(true));
  await root.ref('srv').remove();
  await expect('앉기 표시', 'allow', () => ok.ref('players/OK/si').set(true));
  await expect('앉기 표시에 다른 값', 'deny', () => ok.ref('players/OK/si').set(3));
  await expect('클럽 맵으로', 'allow', () => ok.ref('players/OK').set({ ...presence, m: 'club' }));
  await expect('클럽 맵의 자리', 'allow', () => ok.ref('occ/club~1_1').set('OK'));
  await expect('없는 맵 id', 'deny', () => ok.ref('players/OK').set({ ...presence, m: 'club2' }));
  // 지우기
  await expect('집: 남이 내 집 지우기', 'deny', () => other.ref(H).remove());
  await expect('집: 관리자가 지우기 (거절·정리)', 'allow', () => admin.ref('homes/OTHER').remove());
  await expect('집: 내가 지우기 (탈퇴)', 'allow', () => ok.ref(H).remove());
  await root.ref().update({ homes: null, players: null, occ: null, 'approved/OTHER': null, 'approved/NOHOME': null, 'users/OK/own': null });
}

// ---------- 거래소 (stock. 2026-12-21 에 서버 도우미로 옮겼다) ----------
// 가격 굴리기와 사고팔기는 서버 도우미가 한다(tests/worker.test.mjs). 화면은 가격·기록·보유를 읽기만 하고, 내 보유를 지우는 것만 된다(탈퇴·삭제 때)
{
  const TS = ServerValue.TIMESTAMP;
  await setNow('2026-11-14 15:00:00');
  await root.ref().update({
    'approved/OTHER': true, 'wallet/OK': { c: 100000, e: 100000 }, 'wallet/OTHER': { c: 100000, e: 100000 },
    'stock/p': { a: { v: 1000, at: 1, sa: 1 }, b: { v: 1200, at: 1, sa: 1 }, c: { v: 800, at: 1, sa: 1 } },
    'stock/hist/a/3': { v: 990, n: 3 }, 'stock/h/OK': { a: { q: 10, a: 10200 }, c: { iq: 3, ia: 3825 } }, 'stock/h/OTHER/b': { iq: 5, ia: 4250 },
  });
  await expect('거래소: 가격 읽기', 'allow', () => ok.ref('stock/p').get());
  await expect('거래소: 기록 읽기', 'allow', () => ok.ref('stock/hist/a').get());
  await expect('거래소: 남의 보유 읽기 (손익 순위)', 'allow', () => ok.ref('stock/h').get());
  await expect('거래소: 가격 굴리기 쓰기', 'deny', () => ok.ref('stock/p/a/at').set(TS));
  await expect('거래소: 가격 반영 쓰기', 'deny', () => ok.ref('stock/p/a').update({ v: 1010, sa: 1 }));
  await expect('거래소: 가격을 마음대로', 'deny', () => ok.ref('stock/p/a/v').set(100));
  await expect('거래소: 없는 종목 만들기', 'deny', () => ok.ref('stock/p/z').set({ v: 1000, at: TS, sa: 1 }));
  await expect('거래소: 기록 쓰기', 'deny', () => ok.ref('stock/hist/a/4').set({ v: 1000, n: 4 }));
  await expect('거래소: 옛 방식으로 사기 (보유 + 지갑)', 'deny', () => ok.ref().update({ 'stock/h/OK/a': { q: 11, a: 11220 }, 'wallet/OK/c': 98980 }));
  await expect('거래소: 옛 방식으로 팔기 (보유 + 지갑)', 'deny', () => ok.ref().update({ 'stock/h/OK/a': { q: 9, a: 9180 }, 'wallet/OK/c': 100980, 'wallet/OK/e': 100980 }));
  await expect('거래소: 보유만 늘리기', 'deny', () => ok.ref('stock/h/OK/a/q').set(1000));
  await expect('거래소: 실현 손익 적기', 'deny', () => ok.ref('stock/h/OK/a/r').set(999999));
  await expect('거래소: 남의 보유 지우기', 'deny', () => ok.ref('stock/h/OTHER').remove());
  await expect('거래소: 내 종목 하나만 지우기 (다른 종목이 남는다)', 'deny', () => ok.ref('stock/h/OK/a').remove());
  await expect('거래소: 내 보유를 통째로 지우기 (탈퇴 때)', 'allow', () => ok.ref('stock/h/OK').remove());
  await expect('거래소: 관리자가 남의 보유 지우기 (거절·삭제 때)', 'allow', () => admin.ref('stock/h/OTHER').remove());
  await root.ref().update({ stock: null, 'wallet/OK': null, 'wallet/OTHER': null, 'approved/OTHER': null });
}

// ---------- 클럽 DJ·노래 예약 (club/dj · club/q. 2026-11-19, 예약은 2026-11-20 밤) ----------
{
  const SV = { '.sv': 'timestamp' };
  await setNow('2026-11-14 12:00:00');
  const ID = 'dQw4w9WgXcQ', ID2 = 'aaaaaaaaaaa';
  const ent = (uid, extra = {}) => ({ v: ID, u: uid, n: '디제이', at: SV, ...extra });
  const promote = (k, e, at = SV) => ({ 'club/dj': { ...e, at, k }, [`club/q/${k}`]: null });
  await root.ref().update({ 'approved/OTHER': true, 'club': null, 'players/OK': { ...presence, m: 'club', x: 10, y: 1 }, 'players/OTHER': { ...presence, m: 'club', x: 5, y: 8 } });
  await expect('DJ: 승인된 사용자가 읽기', 'allow', () => other.ref('club').get());
  await expect('DJ: 대기 중인 사용자가 읽기', 'deny', () => pend.ref('club').get());
  await expect('DJ: 옛 방식으로 바로 틀기 (예약 없이)', 'deny', () => ok.ref('club/dj').set({ v: ID, at: SV, u: 'OK', n: '디제이' }));
  // 예약
  await expect('예약: 기계 옆이 아닌 사람', 'deny', () => other.ref('club/q/OTHER_0').set(ent('OTHER')));
  await expect('예약: 남의 열쇠에', 'deny', () => ok.ref('club/q/OTHER_0').set(ent('OK')));
  // 열쇠는 내 uid + '_' + 숫자 한 자리 (한 사람 열 곡. 2026-11-23 에 두 곡 → 열 곡)
  await expect('예약: 열한째 열쇠', 'deny', () => ok.ref('club/q/OK_10').set(ent('OK')));
  await expect('예약: 숫자가 아닌 열쇠', 'deny', () => ok.ref('club/q/OK_a').set(ent('OK')));
  await expect('예약: 내 uid 로 시작하지만 모양이 다른 열쇠', 'deny', () => ok.ref('club/q/OKX_1').set(ent('OK')));
  await expect('예약: 꼬리표가 없는 열쇠', 'deny', () => ok.ref('club/q/OK').set(ent('OK')));
  await expect('예약: 열째 열쇠', 'allow', () => ok.ref('club/q/OK_9').set(ent('OK', { v: ID2 })));
  await expect('예약: 셋째 열쇠', 'allow', () => ok.ref('club/q/OK_2').set(ent('OK', { v: ID2 })));
  await root.ref().update({ 'club/q/OK_9': null, 'club/q/OK_2': null });
  await expect('예약: 남의 이름으로', 'deny', () => ok.ref('club/q/OK_0').set(ent('OTHER')));
  await expect('예약: 시각을 내 마음대로', 'deny', () => ok.ref('club/q/OK_0').set({ ...ent('OK'), at: 123 }));
  await expect('예약: 영상 id 모양이 아님', 'deny', () => ok.ref('club/q/OK_0').set({ ...ent('OK'), v: 'https://x.y' }));
  await expect('예약: 제목이 너무 김', 'deny', () => ok.ref('club/q/OK_0').set(ent('OK', { t: 'x'.repeat(81) })));
  await expect('예약: 모르는 칸', 'deny', () => ok.ref('club/q/OK_0').set(ent('OK', { z: 1 })));
  await expect('예약: 기계 뒤에서', 'allow', () => ok.ref('club/q/OK_0').set(ent('OK', { t: '첫 곡' })));
  await expect('예약: 있는 예약에 덮어쓰기', 'deny', () => ok.ref('club/q/OK_0').set(ent('OK', { v: ID2 })));
  // 사방: 양옆·아래에서도 된다. 한 칸 더 떨어지면 안 된다
  for (const [x, y, want] of [[9, 2, 'allow'], [12, 2, 'allow'], [10, 3, 'allow'], [11, 3, 'allow'], [11, 1, 'allow'], [8, 2, 'deny'], [10, 4, 'deny'], [9, 1, 'deny'], [12, 3, 'deny']]) {
    await root.ref().update({ 'players/OK/x': x, 'players/OK/y': y, 'club/q/OK_1': null });
    await expect(`예약: (${x},${y}) 에서`, want, () => ok.ref('club/q/OK_1').set(ent('OK', { v: ID2 })));
  }
  await root.ref().update({ 'players/OK/x': 10, 'players/OK/y': 1, 'club/q/OK_1': null });
  // 다른 맵의 같은 좌표에 선 사람은 예약할 수 없다
  await root.ref('players/OTHER').update({ m: null, x: 10, y: 1 });
  await expect('예약: 기본 맵의 같은 좌표에서', 'deny', () => other.ref('club/q/OTHER_0').set(ent('OTHER')));
  await root.ref('players/OTHER').update({ m: 'club', x: 11, y: 3 });
  // 우선 예약: 한 사람이 한 번에 하나
  await expect('우선 예약', 'allow', () => ok.ref('club/q/OK_1').set(ent('OK', { v: ID2, p: 1 })));
  await root.ref('club/q/OK_0').remove();
  await expect('우선 예약: 둘째', 'deny', () => ok.ref('club/q/OK_0').set(ent('OK', { p: 1 })));
  await expect('우선 예약: 둘째 (멀리 있는 열쇠)', 'deny', () => ok.ref('club/q/OK_7').set(ent('OK', { p: 1 })));
  await expect('우선 예약: 한 번에 둘', 'deny', () => ok.ref().update({ 'club/q/OK_1': null, 'club/q/OK_3': ent('OK', { p: 1 }), 'club/q/OK_8': ent('OK', { p: 1 }) }));
  await expect('우선 예약이 있어도 보통 예약은 여러 곡', 'allow', () => ok.ref().update({ 'club/q/OK_4': ent('OK'), 'club/q/OK_5': ent('OK', { v: ID2 }) }));
  await root.ref().update({ 'club/q/OK_4': null, 'club/q/OK_5': null });
  await expect('우선 예약 표시에 다른 값', 'deny', () => ok.ref('club/q/OK_0').set(ent('OK', { p: 2 })));
  await expect('우선 예약이 있어도 보통 예약은 된다', 'allow', () => ok.ref('club/q/OK_0').set(ent('OK', { t: '첫 곡' })));
  // 취소: 건 사람만. 관리자는 아무거나
  await expect('취소: 남의 예약', 'deny', () => other.ref('club/q/OK_0').remove());
  await expect('예약: 다른 사람도 건다', 'allow', () => other.ref('club/q/OTHER_0').set(ent('OTHER', { v: ID2, n: '손님' })));
  await root.ref('players/OTHER').update({ x: 5, y: 8 });
  await expect('취소: 내 예약 (기계에서 멀어져도)', 'allow', () => other.ref('club/q/OTHER_0').remove());
  await root.ref('club/q/OTHER_0').set({ v: ID2, u: 'OTHER', n: '손님', at: Date.now() });
  await expect('취소: 관리자', 'allow', () => admin.ref('club/q/OTHER_0').remove());
  // 올리기: 예약을 지금 곡으로 올리는 쓰기 한 번. 예약에 있는 그대로여야 하고, 같은 쓰기에서 그 예약이 빠져야 한다
  const E0 = { v: ID, u: 'OK', n: '디제이', t: '첫 곡' }, E1 = { v: ID2, u: 'OK', n: '디제이' };
  await expect('올리기: 예약을 지우지 않고', 'deny', () => other.ref('club/dj').set({ ...E0, at: SV, k: 'OK_0' }));
  await expect('올리기: 영상을 바꿔서', 'deny', () => other.ref().update(promote('OK_0', { ...E0, v: ID2 })));
  await expect('올리기: 선곡한 사람을 바꿔서', 'deny', () => other.ref().update(promote('OK_0', { ...E0, u: 'OTHER' })));
  await expect('올리기: 제목을 바꿔서', 'deny', () => other.ref().update(promote('OK_0', { ...E0, t: '다른 제목' })));
  await expect('올리기: 제목을 빼고', 'deny', () => other.ref().update(promote('OK_0', { v: ID, u: 'OK', n: '디제이' })));
  await expect('올리기: 없는 예약', 'deny', () => other.ref().update(promote('OK_9', E0)));
  await expect('올리기: 시각을 내 마음대로', 'deny', () => other.ref().update(promote('OK_0', E0, 123)));
  await root.ref('players/OTHER/m').remove();
  await expect('올리기: 클럽 밖에서', 'deny', () => other.ref().update(promote('OK_0', E0)));
  await root.ref('players/OTHER/m').set('club');
  await expect('올리기: 아무것도 안 나올 때는 클럽의 누구나', 'allow', () => other.ref().update(promote('OK_0', E0)));
  await expect('올리기: 방금 올라간 예약을 또 (여럿이 한꺼번에 보낸 경우)', 'deny', () => ok.ref().update(promote('OK_0', E0)));
  // 지금 곡이 있을 때: 남이 선곡한 곡은 10초가 지나야 넘기거나 끌 수 있다. 선곡한 사람·관리자는 바로
  await expect('넘기기: 남의 곡을 10초 안에', 'deny', () => other.ref().update(promote('OK_1', E1)));
  await expect('끄기: 남의 곡을 10초 안에', 'deny', () => other.ref('club/dj').remove());
  await expect('넘기기: 선곡한 사람은 바로', 'allow', () => ok.ref().update(promote('OK_1', E1)));
  await root.ref().update({ 'club/dj/at': Date.now() - 20000, 'club/q/OTHER_0': { v: ID, u: 'OTHER', n: '손님', at: Date.now() } });
  await expect('넘기기: 10초가 지난 남의 곡', 'allow', () => other.ref().update(promote('OTHER_0', { v: ID, u: 'OTHER', n: '손님' })));
  await expect('끄기: 선곡한 사람', 'allow', () => other.ref('club/dj').remove());
  await root.ref('club/dj').set({ v: ID, at: Date.now(), u: 'OK', n: '디제이', k: 'OK_0' });
  await expect('끄기: 관리자', 'allow', () => admin.ref('club/dj').remove());
  await root.ref('club/dj').set({ v: ID, at: Date.now() - 20000, u: 'OK', n: '디제이', k: 'OK_0' });
  await expect('끄기: 10초가 지난 남의 곡 (예약이 없을 때 끝난 곡 치우기)', 'allow', () => other.ref('club/dj').remove());
  // 낡은 예약: 3시간이 지나면 누구든 지운다
  await root.ref('club/q/OK_0').set({ v: ID, u: 'OK', n: '디제이', at: Date.now() - 60000 });
  await expect('남의 예약 치우기: 아직 낡지 않음', 'deny', () => other.ref('club/q/OK_0').remove());
  await root.ref('club/q/OK_0/at').set(Date.now() - 3 * 3600000 - 1000);
  await expect('남의 예약 치우기: 3시간이 지남', 'allow', () => other.ref('club/q/OK_0').remove());
  await expect('DJ: 예약하면서 남기는 기록 (채팅 로그)', 'allow', () => ok.ref('logs/chat/djtest1').set({ u: 'OK', n: '디제이', c: 'dj', t: '🎧 예약 ' + ID, ts: SV }));
  // 마와폰 (2026-11-24): 가진 사람은 클럽 밖에서도 예약하고 다음 곡으로 넘긴다. 없는 사람은 전처럼 클럽의 DJ 기계 옆에서만
  await root.ref().update({ club: null, 'players/OK': { ...presence }, 'players/OTHER': { ...presence }, 'users/OK/own/mawaphone': true });
  await expect('마와폰: 광장에서 예약 (없는 사람)', 'deny', () => other.ref('club/q/OTHER_0').set(ent('OTHER')));
  await expect('마와폰: 광장에서 예약 (가진 사람)', 'allow', () => ok.ref('club/q/OK_0').set(ent('OK')));
  await expect('마와폰: 남의 열쇠에는 여전히 못 적는다', 'deny', () => ok.ref('club/q/OTHER_1').set(ent('OK')));
  await expect('마와폰: 없는 사람이 광장에서 예약을 올리기', 'deny', () => other.ref().update(promote('OK_0', { v: ID, u: 'OK', n: '디제이' })));
  await expect('마와폰: 가진 사람이 광장에서 예약을 올리기', 'allow', () => ok.ref().update(promote('OK_0', { v: ID, u: 'OK', n: '디제이' })));
  await root.ref('club/dj/at').set(Date.now() - 20000);
  await expect('마와폰: 없는 사람이 광장에서 끝난 곡 치우기', 'deny', () => other.ref('club/dj').remove());
  await expect('마와폰: 가진 사람이 광장에서 끝난 곡 치우기', 'allow', () => ok.ref('club/dj').remove());
  // 따로 보는 영상 (2026-12-23): 접속 표시의 표시용 칸. 새로 넣은 규칙이 없다
  await expect('따로 보기: 내 접속 표시에 싣기', 'allow', () => ok.ref('players/OK/yt').set({ v: ID, at: Date.now(), t: '제목' }));
  await expect('따로 보기: 멈춘 지점과 배속만 고치기', 'allow', () => ok.ref().update({ 'players/OK/yt/at': Date.now(), 'players/OK/yt/p': 12.5, 'players/OK/yt/r': 1.5 }));
  await expect('따로 보기: 남이 보는 영상을 바꾸기', 'deny', () => other.ref('players/OK/yt').set({ v: ID, at: 1 }));
  await expect('따로 보기: 남이 보는 영상을 읽기', 'allow', () => other.ref('players/OK/yt').get());
  await expect('따로 보기: 내리기', 'allow', () => ok.ref('players/OK/yt').remove());
  await root.ref().update({ club: null, players: null, 'logs/chat/djtest1': null, 'approved/OTHER': null, 'users/OK/own': null });
}

// ---------- 2026-11-20 묶음 (v43): 마피아 동료·사보타지·초대, 모닥불, 눈사람, 금고, 사진 액자, 펫 꾸미기 ----------
{
  const SV = { '.sv': 'timestamp' };
  await setNow('2026-11-14 12:00:00');
  const third = as('THIRD');
  const P = (n) => ({ n, a: 'm-1', alive: true, j: 1 });
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'approved/THIRD': true, players: { OK: presence, OTHER: presence, THIRD: presence }, occ: null, 'config/hoursBlock': null,
    mafia: { game: { st: 'play', host: 'OK', at: Date.now() - 120000, players: { OK: P('a'), OTHER: P('b'), ADMIN: P('c') } }, roles: { OK: 'm', OTHER: 'c', ADMIN: 'm' } } });
  await expect('마피아 동료: 마피아는 다른 참가자의 역할을 읽는다', 'allow', () => ok.ref('mafia/roles/ADMIN').get());
  await expect('마피아 동료: 시민은 남의 역할을 못 읽는다', 'deny', () => other.ref('mafia/roles/OK').get());
  // 유령에게 직업 공개 (2026-11-30, v69): 죽은 참가자는 전체 역할을 읽는다. 살아 있는 시민·참가자가 아닌 사람은 전처럼 못 읽는다
  await expect('유령 공개: 방장은 전체 역할을 읽는다 (전부터)', 'allow', () => ok.ref('mafia/roles').get());
  await expect('유령 공개: 살아 있는 시민은 전체 역할을 못 읽는다', 'deny', () => other.ref('mafia/roles').get());
  await expect('유령 공개: 참가자가 아닌 사람은 전체 역할을 못 읽는다', 'deny', () => third.ref('mafia/roles').get());
  await expect('유령 공개: 게임 중에는 제 칸을 죽은 것으로 써 넣을 수 없다', 'deny', () => third.ref('mafia/game/players/THIRD').set({ n: 'x', a: 'm-1', alive: false, j: 1 }));
  await expect('유령 공개: 살아 있는 시민이 제 칸을 죽은 것으로 바꿀 수 없다', 'deny', () => other.ref('mafia/game/players/OTHER/alive').set(false));
  await root.ref('mafia/game/players/OTHER/alive').set(false);
  await expect('유령 공개: 죽은 참가자는 전체 역할을 읽는다', 'allow', () => other.ref('mafia/roles').get());
  await expect('유령 공개: 죽은 참가자는 한 사람의 역할도 읽는다', 'allow', () => other.ref('mafia/roles/OK').get());
  await expect('유령 공개: 죽은 참가자도 역할을 고칠 수는 없다', 'deny', () => other.ref('mafia/roles/OTHER').set('m'));
  await expect('유령 공개: 참가자가 아닌 사람은 여전히 못 읽는다', 'deny', () => third.ref('mafia/roles/OK').get());
  await root.ref('mafia/game/players/OTHER/alive').set(true);
  await expect('사보타지: 누구나 읽는다', 'allow', () => other.ref('mafia/sab').get());
  await expect('사보타지: 시민이 걸기', 'deny', () => other.ref('mafia/sab').set({ k: 1, at: SV }));
  await expect('사보타지: 참가자가 아닌 사람이 걸기', 'deny', () => third.ref('mafia/sab').set({ k: 1, at: SV }));
  await expect('사보타지: 시각을 마음대로', 'deny', () => ok.ref('mafia/sab').set({ k: 1, at: 123 }));
  await expect('사보타지: 모르는 종류', 'deny', () => ok.ref('mafia/sab').set({ k: 3, at: SV }));
  await expect('사보타지: 꺼진 표시를 미리 넣기', 'deny', () => ok.ref('mafia/sab').set({ k: 2, at: SV, a: true }));
  await expect('사보타지: 누가 걸었는지 끼워 넣기', 'deny', () => ok.ref('mafia/sab').set({ k: 1, at: SV, by: 'OK' }));
  await expect('사보타지: 마피아가 안개', 'allow', () => ok.ref('mafia/sab').set({ k: 1, at: SV }));
  await expect('사보타지: 60초 안에 또 걸기', 'deny', () => ok.ref('mafia/sab').set({ k: 1, at: SV }));
  await expect('안개: 꺼짐 표시는 불에만', 'deny', () => other.ref('mafia/sab/a').set(true));
  await root.ref('mafia/sab/at').set(Date.now() - 61000);
  await expect('사보타지: 60초 뒤 불 지르기', 'allow', () => ok.ref('mafia/sab').set({ k: 2, at: SV }));
  await expect('불: 참가자가 아닌 사람이 끄기', 'deny', () => third.ref('mafia/sab/a').set(true));
  await expect('불: 시민이 끄기', 'allow', () => other.ref('mafia/sab/a').set(true));
  await expect('불: 꺼진 표시 지우기 (다시 켜기)', 'deny', () => ok.ref('mafia/sab/a').remove());
  await expect('불: 종류 바꾸기', 'deny', () => other.ref('mafia/sab/k').set(1));
  await expect('불: 시각 바꾸기', 'deny', () => other.ref('mafia/sab/at').set(SV));
  await expect('불: 불 뒤 90초 안에는 못 건다 (61초 지남)', 'deny', async () => { await root.ref('mafia/sab/at').set(Date.now() - 61000); await ok.ref('mafia/sab').set({ k: 1, at: SV }); });
  await expect('사보타지: 회의 없이 풀림 표시', 'deny', () => other.ref('mafia/sab/x').set(true));
  await expect('사보타지: 회의를 열며 풀기', 'allow', () => other.ref().update({ 'mafia/game/meet': { by: 'OTHER', kind: 'button', at: SV }, 'mafia/game/used/OTHER': true, 'mafia/sab/x': true }));
  await root.ref('mafia/sab/at').set(Date.now() - 200000);
  await expect('사보타지: 회의 중에는 못 건다', 'deny', () => ok.ref('mafia/sab').set({ k: 1, at: SV }));
  await expect('사보타지: 시민이 지우기', 'deny', () => other.ref('mafia/sab').remove());
  await expect('사보타지: 방장이 지우기', 'allow', () => ok.ref('mafia/sab').remove());
  await root.ref().update({ 'mafia/game/meet': null, 'mafia/game/at': Date.now() - 5000 });
  await expect('불: 게임 시작 직후에는 못 지른다', 'deny', () => ok.ref('mafia/sab').set({ k: 2, at: SV }));
  await expect('안개: 게임 시작 직후에도 된다', 'allow', () => ok.ref('mafia/sab').set({ k: 1, at: SV }));
  await root.ref('mafia/game/players/OK/alive').set(false);
  await root.ref('mafia/sab').remove();
  await expect('사보타지: 죽은 마피아는 못 건다', 'deny', () => ok.ref('mafia/sab').set({ k: 1, at: SV }));
  // 초대
  await root.ref().update({ 'mafia/sab': null, 'mafia/roles': null, 'mafia/game': { st: 'lobby', host: 'OK', at: Date.now(), players: { OK: P('a') } } });
  await expect('초대: 방에 있는 사람이 보내기', 'allow', () => ok.ref('mafia/inv/OTHER').set({ f: 'OK', n: '닉', at: SV }));
  await expect('초대: 10초 안에 같은 사람에게 또', 'deny', () => ok.ref('mafia/inv/OTHER').set({ f: 'OK', n: '닉', at: SV }));
  await expect('초대: 방에 없는 사람이 보내기', 'deny', () => other.ref('mafia/inv/THIRD').set({ f: 'OTHER', n: '닉', at: SV }));
  await expect('초대: 남의 이름으로', 'deny', () => ok.ref('mafia/inv/THIRD').set({ f: 'OTHER', n: '닉', at: SV }));
  await expect('초대: 모르는 칸 끼워 넣기', 'deny', () => ok.ref('mafia/inv/THIRD').set({ f: 'OK', n: '닉', at: SV, x: 1 }));
  await expect('초대: 남의 초대 읽기', 'deny', () => third.ref('mafia/inv/OTHER').get());
  await expect('초대: 받은 사람이 읽기', 'allow', () => other.ref('mafia/inv/OTHER').get());
  await expect('초대: 남이 지우기', 'deny', () => third.ref('mafia/inv/OTHER').remove());
  await expect('초대: 받은 사람이 지우기', 'allow', () => other.ref('mafia/inv/OTHER').remove());
  await root.ref('mafia').remove();

  // 모닥불
  await root.ref().update({ 'users/OK': profile('ok', '승인됨'), 'users/OTHER': profile('other', '다른이'), fires: null, 'homes/OK': { t: 1, w: 100 }, 'homes/OTHER': { t: 1, w: 100 } });
  await root.ref('users/OK/own/campfire').set(true);
  await expect('모닥불: 나무를 안 내고', 'deny', () => ok.ref('fires/main/5_5').set({ u: 'OK', at: SV }));
  await expect('모닥불: 나무를 덜 내고', 'deny', () => ok.ref().update({ 'fires/main/5_5': { u: 'OK', at: SV }, 'homes/OK/w': 90 }));
  await expect('모닥불: 키트 없는 사람', 'deny', () => other.ref().update({ 'fires/main/6_6': { u: 'OTHER', at: SV }, 'homes/OTHER/w': 70 }));
  await expect('모닥불: 다른 맵에', 'deny', () => ok.ref().update({ 'fires/winter/5_5': { u: 'OK', at: SV }, 'homes/OK/w': 70 }));
  await expect('모닥불: 남의 이름으로', 'deny', () => ok.ref().update({ 'fires/main/5_5': { u: 'OTHER', at: SV }, 'homes/OK/w': 70 }));
  await expect('모닥불: 나무 30개를 내고 피우기', 'allow', () => ok.ref().update({ 'fires/main/3_4': { u: 'OK', at: SV }, 'homes/OK/w': 70 }));
  await expect('모닥불: 타고 있는 자리에 또', 'deny', () => ok.ref().update({ 'fires/main/3_4': { u: 'OK', at: SV }, 'homes/OK/w': 40 }));
  await expect('모닥불: 누구나 본다', 'allow', () => other.ref('fires/main').get());
  await expect('모닥불: 남의 불 끄기', 'deny', () => other.ref('fires/main/3_4').remove());
  await root.ref('fires/main/3_4/at').set(Date.now() - 601000);
  await expect('모닥불: 다 탄 기록은 아무나 치운다', 'allow', () => other.ref('fires/main/3_4').remove());

  // 눈사람
  await root.ref().update({ 'players/OK': { ...presence, m: 'winter' }, 'players/OTHER': { ...presence, m: 'winter' }, 'winter/sm': null, 'winter/events': null });
  await expect('눈사람: 겨울 맵에서 세우기', 'allow', () => ok.ref('winter/sm/5_5').set({ u: 'OK', at: SV }));
  await expect('눈사람: 누구나 본다', 'allow', () => other.ref('winter/sm').get());
  await expect('눈사람: 남의 이름으로', 'deny', () => ok.ref('winter/sm/6_6').set({ u: 'OTHER', at: SV }));
  await expect('눈사람: 시각을 마음대로', 'deny', () => ok.ref('winter/sm/6_6').set({ u: 'OK', at: 5 }));
  await expect('눈사람: 있는 자리에 또', 'deny', () => other.ref('winter/sm/5_5').set({ u: 'OTHER', at: SV }));
  await expect('눈사람: 벌칙 없이 남의 것 지우기', 'deny', () => other.ref('winter/sm/5_5').remove());
  await expect('눈사람: 벌칙과 함께 부수기', 'allow', () => other.ref().update({ 'winter/sm/5_5': null, 'users/OTHER/snowBrokenAt': SV, 'players/OTHER/sn': SV, 'winter/events/OTHER': { ts: SV } }));
  await expect('눈사람: 내 것은 벌칙 없이 치운다', 'allow', async () => { await ok.ref('winter/sm/7_7').set({ u: 'OK', at: SV }); await ok.ref('winter/sm/7_7').remove(); });
  await root.ref('winter/sm/8_8').set({ u: 'OK', at: Date.now() - 3601000 });
  await expect('눈사람: 녹은 기록은 아무나 치운다', 'allow', () => third.ref('winter/sm/8_8').remove());
  await root.ref('players/OK/m').remove();
  await expect('눈사람: 다른 맵에서는 못 세운다', 'deny', () => ok.ref('winter/sm/9_9').set({ u: 'OK', at: SV }));
  await root.ref().update({ 'users/OTHER/snowBrokenAt': null, 'players/OTHER': presence, 'winter/sm': null, 'winter/events': null });

  // 수상한 낚시터의 다른 철 (2026-12-24, v112): 맵에 놓인 금도끼·수박·허수아비가 당한 표시를 눈사람과 같은 자리에, 벌칙과 한 번에 적는다 (game/snowmen.ts hitUpdate. 겨울에 늘 서 있는 눈사람 셋도 같은 쓰기다)
  await root.ref().update({ 'players/OK': { ...presence, m: 'winter' }, 'players/OTHER': { ...presence, m: 'winter' }, 'winter/sm/8_8': { u: 'OTHER', at: Date.now() - 3661000 } });
  const prank = (uid, pos) => ({ [`winter/sm/${pos}`]: { u: uid, at: SV }, [`users/${uid}/snowBrokenAt`]: SV, [`players/${uid}/sn`]: SV, [`winter/events/${uid}`]: { ts: SV } });
  await expect('낚시터: 당한 표시와 벌칙을 한 번에 (오래된 기록도 같이 치운다)', 'allow', () => ok.ref().update({ ...prank('OK', '19_14'), 'winter/sm/8_8': null }));
  await expect('낚시터: 한 시간 안에는 다른 사람도 같은 것을 못 건드린다', 'deny', () => other.ref().update(prank('OTHER', '19_14')));
  await root.ref('winter/sm/19_14/at').set(Date.now() - 3601000);
  await expect('낚시터: 한 시간이 지나면 다시', 'allow', () => other.ref().update(prank('OTHER', '19_14')));
  await expect('낚시터: 저지른 지 10초 안에 다른 것을 또', 'deny', () => other.ref().update(prank('OTHER', '21_15')));
  await root.ref().update({ 'users/OK/snowBrokenAt': null, 'users/OTHER/snowBrokenAt': null, 'players/OK': presence, 'players/OTHER': presence, 'winter/sm': null, 'winter/events': null });

  // 금고
  await root.ref().update({ 'wallet/OK': { c: 10000, e: 10000 }, 'wallet/THIRD': { c: 10000, e: 10000 }, 'homes/OK': { t: 1, w: 0 }, 'homes/THIRD': null });
  await expect('금고: 넣기', 'allow', () => ok.ref().update({ 'wallet/OK/c': 7000, 'homes/OK/vc': 3000 }));
  await expect('금고: 지갑은 그대로 두고 금고만 늘리기', 'deny', () => ok.ref('homes/OK/vc').set(9000));
  await expect('금고: 덜 내고 더 넣기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 6000, 'homes/OK/vc': 5000 }));
  await expect('금고: 소수', 'deny', () => ok.ref().update({ 'wallet/OK/c': 6999.5, 'homes/OK/vc': 3000.5 }));
  await expect('금고: 꺼내기', 'allow', () => ok.ref().update({ 'wallet/OK/c': 9000, 'wallet/OK/e': 12000, 'homes/OK/vc': 1000 }));
  await expect('금고: 넣은 것보다 많이 꺼내기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 12000, 'wallet/OK/e': 15000, 'homes/OK/vc': -2000 }));
  await expect('금고: 다 꺼내면 0', 'allow', () => ok.ref().update({ 'wallet/OK/c': 10000, 'wallet/OK/e': 13000, 'homes/OK/vc': 0 }));
  await expect('금고: 집이 없으면 못 쓴다', 'deny', () => third.ref().update({ 'wallet/THIRD/c': 9000, 'homes/THIRD/vc': 1000 }));

  // 캔 것 팔기 (2026-12-14, v91. shared/sell.ts): 금덩이는 보통 획득 쓰기에서 줄 수 있고(늘 수는 없다), 나무는 집 자료에서 줄며, 오늘 판 수는 내 프로필에 같은 쓰기로 적는다
  await root.ref().update({ 'wallet/OK': { c: 10000, e: 10000, gn: 500 }, 'homes/OK/w': 300, 'users/OK/sold': null });
  await expect('팔기: 금덩이 100개 → 코인 +500, 오늘 판 수를 프로필에', 'allow', () => ok.ref().update({ 'wallet/OK/c': 10500, 'wallet/OK/e': 10500, 'wallet/OK/gn': 400, 'users/OK/sold': { d: 1, g: 100, w: 0 } }));
  await expect('팔기: 가진 금덩이보다 많이', 'deny', () => ok.ref().update({ 'wallet/OK/c': 13000, 'wallet/OK/e': 13000, 'wallet/OK/gn': -100, 'users/OK/sold': { d: 1, g: 600, w: 0 } }));
  await expect('팔기: 금덩이 0.5개', 'deny', () => ok.ref().update({ 'wallet/OK/c': 10505, 'wallet/OK/e': 10505, 'wallet/OK/gn': 399.5 }));
  await expect('팔기: 획득 쓰기에 금덩이를 끼워 늘리기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 10510, 'wallet/OK/e': 10510, 'wallet/OK/gn': 401 }));
  await expect('팔기: 나무 200개 → 코인 +2,000', 'allow', () => ok.ref().update({ 'wallet/OK/c': 12500, 'wallet/OK/e': 12500, 'homes/OK/w': 100, 'users/OK/sold': { d: 1, g: 100, w: 200 } }));
  await expect('팔기: 가진 나무보다 많이', 'deny', () => ok.ref().update({ 'wallet/OK/c': 14500, 'wallet/OK/e': 14500, 'homes/OK/w': -100, 'users/OK/sold': { d: 1, g: 100, w: 400 } }));
  await expect('팔기: 남의 판매 기록은 못 읽는다', 'deny', () => other.ref('users/OK/sold').get());
  await expect('팔기: 남의 판매 기록은 못 쓴다', 'deny', () => other.ref('users/OK/sold').set({ d: 1, g: 0, w: 0 }));
  {
    const left = (await root.ref('wallet/OK').get()).val() || {}, wood = (await root.ref('homes/OK/w').get()).val();
    if (left.c === 12500 && left.gn === 400 && wood === 100) pass++; else { fail++; console.log('  ✖ 팔기 뒤 값이 다름 (코인·금덩이·나무)', left.c, left.gn, wood); }
  }
  await root.ref().update({ 'users/OK/sold': null, 'homes/OK/w': 0, 'wallet/OK': { c: 10000, e: 13000 } });

  // 사진 액자
  const PIC = 'data:image/jpeg;base64,' + 'A'.repeat(200);
  await root.ref().update({ homepic: null, 'users/OK/own/frame1': true });
  await expect('사진: 액자를 가진 사람이 걸기', 'allow', () => ok.ref().update({ 'homepic/OK/0': PIC, 'homes/OK/ph/0': { k: 1, at: SV } }));
  await expect('사진: 없는 액자로', 'deny', () => ok.ref('homes/OK/ph/0').set({ k: 2, at: SV }));
  await expect('사진: 초가집에 둘째 자리', 'deny', () => ok.ref('homes/OK/ph/1').set({ k: 1, at: SV }));
  await expect('사진: JPEG 가 아닌 글자', 'deny', () => ok.ref('homepic/OK/0').set('<script>alert(1)</script>'));
  await expect('사진: 너무 큰 사진', 'deny', () => ok.ref('homepic/OK/0').set('data:image/jpeg;base64,' + 'A'.repeat(120000)));
  await expect('사진: 없는 자리 번호', 'deny', () => ok.ref('homepic/OK/9').set(PIC));
  await expect('사진: 남의 집에 걸기', 'deny', () => other.ref('homepic/OK/0').set(PIC));
  await expect('사진: 집이 없는 사람', 'deny', () => third.ref('homepic/THIRD/0').set(PIC));
  await expect('사진: 승인된 사용자는 본다', 'allow', () => other.ref('homepic/OK/0').get());
  await expect('사진: 대기 중인 사용자는 못 본다', 'deny', () => pend.ref('homepic/OK/0').get());
  await expect('사진: 남이 내리기', 'deny', () => other.ref('homepic/OK/0').remove());
  await expect('사진: 관리자가 내리기', 'allow', () => admin.ref().update({ 'homepic/OK/0': null, 'homes/OK/ph/0': null }));

  // 펫 꾸미기·낚싯대 성 (presence 와 착용 칸)
  await root.ref().update({ 'users/OK/own/ph_crown': true, 'users/OK/own/petdog': true, 'players/OK': { ...presence, pt: 'petdog' } });
  await expect('펫 모자: 가진 것 착용', 'allow', () => ok.ref().update({ 'users/OK/eq/ph': 'ph_crown', 'players/OK/ph': 'ph_crown' }));
  await expect('펫 안경: 안 가진 것 (presence)', 'deny', () => ok.ref('players/OK/pg').set('pg_sun'));
  await expect('펫 안경: 안 가진 것 (착용 칸)', 'deny', () => ok.ref('users/OK/eq/pg').set('pg_sun'));
  await expect('펫 이름: 8자까지', 'allow', () => ok.ref().update({ 'users/OK/eq/pns/petdog': '멍멍이', 'players/OK/pn': '멍멍이' }));
  await expect('펫 이름: 9자 (presence)', 'deny', () => ok.ref('players/OK/pn').set('가나다라마바사아자'));
  await expect('펫 이름: 9자 (착용 칸)', 'deny', () => ok.ref('users/OK/eq/pns/petdog').set('가나다라마바사아자'));
  await expect('펫 이름: 지우기', 'allow', () => ok.ref().update({ 'users/OK/eq/pns/petdog': null, 'players/OK/pn': null }));
  await expect('낚싯대 성: 숫자', 'allow', () => ok.ref('players/OK/rs').set(12));
  await expect('낚싯대 성: 범위 밖', 'deny', () => ok.ref('players/OK/rs').set(99));
  await expect('펫 꾸미기: 남의 presence 에 쓰기', 'deny', () => other.ref('players/OK/ph').set('ph_crown'));
  await root.ref().update({ players: null, users: null, homes: null, homepic: null, fires: null, wallet: null, 'approved/THIRD': null, 'approved/OTHER': null });
}

// ---- 앞마당 농장 (farms/{uid}, shared/farm.ts): 갈기·심기·물주기·수확·쟁기·포인트 ----
{
  const SV = { '.sv': 'timestamp' };
  const inc = (n) => ServerValue.increment(n);
  const H = 3600000, third = as('THIRD');
  await setNow('2026-11-14 12:00:00');
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'approved/THIRD': true, 'config/hoursBlock': null,
    homes: { OK: { t: 2, w: 0 }, OTHER: { t: 1, w: 0 } }, wallet: { OK: { c: 100000, e: 100000 }, OTHER: { c: 100000, e: 100000 } }, farms: null });
  const reset = (v) => root.ref('farms/OK').set(v);
  // 쓰기는 늘 루트에서 칸마다 전체 경로로 (화면과 같다: FarmMgr.write)
  const farm = (db, upd) => db.ref().update(Object.fromEntries(Object.entries(upd).map(([k, v]) => [`farms/OK/${k}`, v])));
  const harvest = (plot, coins, points, extra = {}) => ok.ref().update({ [`farms/OK/pl/${plot}/d`]: SV, 'farms/OK/fp': inc(points), 'farms/OK/fh': inc(1), 'wallet/OK/c': inc(coins), 'wallet/OK/e': inc(coins), ...extra });
  // 갈기·물주기: 5초 일 (farms/{uid}/j). 시작 시각은 서버 시각이어야 하므로 끝난 일은 관리자 쓰기로 옛 시각을 넣어 만든다. 집 단계와 산 확장이 밭 수를 정한다
  const SEC = 1000;
  const seedJob = (i, k, ago) => root.ref('farms/OK/j').set({ i: String(i), k, s: Date.now() - ago });
  const tillDone = (i) => farm(ok, { [`pl/${i}/t`]: SV, j: null });
  const waterDone = (i) => farm(ok, { [`pl/${i}/w`]: SV, j: null });
  await expect('농장: 일 시작은 서버 시각으로', 'allow', () => farm(ok, { j: { i: '0', k: 't', s: SV } }));
  await expect('농장: 일 시작 시각을 과거로', 'deny', () => farm(ok, { j: { i: '0', k: 't', s: Date.now() - 60 * SEC } }));
  await expect('농장: 일 종류를 마음대로', 'deny', () => farm(ok, { j: { i: '0', k: 'x', s: SV } }));
  await expect('농장: 일 칸에 다른 값', 'deny', () => farm(ok, { j: { i: '0', k: 't', s: SV, z: 1 } }));
  await expect('농장: 남의 일 쓰기', 'deny', () => other.ref('farms/OK/j').set({ i: '0', k: 't', s: SV }));
  await expect('농장: 일 접기', 'allow', () => farm(ok, { j: null }));
  await expect('농장: 일 없이 밭 갈기', 'deny', () => farm(ok, { 'pl/0/t': SV }));
  await seedJob(0, 't', 0);
  await expect('농장: 5초가 안 찬 일로 갈기', 'deny', () => tillDone(0));
  await seedJob(0, 't', 60 * SEC);
  await expect('농장: 일을 지우지 않고 갈기', 'deny', () => farm(ok, { 'pl/0/t': SV }));
  await expect('농장: 다른 밭 번호로 끝내기', 'deny', () => tillDone(1));
  await expect('농장: 물주기 일로 갈기', 'deny', () => { return seedJob(0, 'w', 60 * SEC).then(() => tillDone(0)); });
  await seedJob(0, 't', 5 * SEC);
  await expect('농장: 한 일로 두 밭 갈기', 'deny', () => farm(ok, { 'pl/0/t': SV, 'pl/1/t': SV, j: null }));
  await expect('농장: 5초 일을 마치고 밭 한 칸 갈기', 'allow', () => tillDone(0));
  await expect('농장: 이미 간 밭을 또 갈기', 'deny', () => seedJob(0, 't', 60 * SEC).then(() => tillDone(0)));
  await seedJob(0, 't', 400 * SEC);
  await expect('농장: 버려진 일 (5분 넘음)', 'deny', () => tillDone(0));
  await seedJob(1, 't', 60 * SEC);
  await expect('농장: 간 시각을 마음대로', 'deny', () => farm(ok, { 'pl/1/t': 5, j: null }));
  await seedJob(4, 't', 60 * SEC);
  await expect('농장: 통나무집은 다섯째 밭이 없다', 'deny', () => tillDone(4));
  await root.ref('farms/OTHER/j').set({ i: '2', k: 't', s: Date.now() - 60 * SEC });
  await expect('농장: 초가집은 셋째 밭이 없다', 'deny', () => other.ref().update({ 'farms/OTHER/pl/2/t': SV, 'farms/OTHER/j': null }));
  await expect('농장: 남의 농장 갈기', 'deny', () => other.ref().update({ 'farms/OK/pl/1/t': SV, 'farms/OK/j': null }));
  await root.ref('farms/THIRD/j').set({ i: '0', k: 't', s: Date.now() - 60 * SEC });
  await expect('농장: 집 없는 사람', 'deny', () => third.ref().update({ 'farms/THIRD/pl/0/t': SV, 'farms/THIRD/j': null }));
  await root.ref('farms/THIRD').remove();
  await expect('농장: 손님은 읽는다', 'allow', () => other.ref('farms/OK').get());
  await expect('농장: 대기 중인 사용자는 못 읽는다', 'deny', () => pend.ref('farms/OK').get());
  await reset({ ps: 30, pa: 4 });
  await seedJob(0, 't', 60 * SEC);
  await expect('농장: 옛 쟁기 데이터가 남아도 한 번에 한 밭', 'deny', () => farm(ok, { 'pl/0/t': SV, 'pl/1/t': SV, j: null }));
  await expect('농장: 옛 쟁기 데이터가 남아도 갈기는 된다', 'allow', () => tillDone(0));
  await expect('농장: 쟁기 칸은 새로 못 쓴다', 'deny', () => farm(ok, { ps: 31 }));
  await expect('농장: 쟁기 시도 칸은 새로 못 쓴다', 'deny', () => farm(ok, { pa: 5 }));
  // 심기
  await reset({ pl: { 0: { t: Date.now() - H }, 1: { t: Date.now() - H } } });
  await expect('농장: 상추 심기', 'allow', () => farm(ok, { 'pl/0/c': 3, 'pl/0/at': SV }));
  await expect('농장: 자라는 밭에 다시 심기', 'deny', () => farm(ok, { 'pl/0/c': 1, 'pl/0/at': SV }));
  await expect('농장: 심은 시각을 마음대로', 'deny', () => farm(ok, { 'pl/1/c': 1, 'pl/1/at': 5 }));
  await expect('농장: 안 간 밭에 심기', 'deny', () => farm(ok, { 'pl/2/c': 1, 'pl/2/at': SV }));
  await expect('농장: 감자를 심으면서 포인트를 올리기', 'deny', () => farm(ok, { 'pl/1/c': 1, 'pl/1/at': SV, fp: 99 }));
  await expect('농장: 딸기는 숙련 전에 못 심는다', 'deny', () => root.ref('farms/OK').update({ fp: 10, fh: 9 }).then(() => farm(ok, { 'pl/1/c': 2, 'pl/1/at': SV, fp: inc(-4) })));
  await root.ref('farms/OK/fh').set(10);
  await expect('농장: 딸기를 포인트 없이 심기', 'deny', () => farm(ok, { 'pl/1/c': 2, 'pl/1/at': SV }));
  await expect('농장: 딸기를 4P 로 심기', 'allow', () => farm(ok, { 'pl/1/c': 2, 'pl/1/at': SV, fp: inc(-4) }));
  await reset({ fp: 10, fh: 10, pl: { 0: { t: Date.now() - H }, 1: { t: Date.now() - H } } });
  await expect('농장: 딸기 두 밭을 4P 한 번으로 심기', 'deny', () => farm(ok, { 'pl/0/c': 2, 'pl/0/at': SV, 'pl/1/c': 2, 'pl/1/at': SV, fp: inc(-4) }));
  await expect('농장: 감자 두 밭을 한 쓰기에 심기', 'deny', () => farm(ok, { 'pl/0/c': 1, 'pl/0/at': SV, 'pl/1/c': 1, 'pl/1/at': SV }));
  await expect('농장: 딸기 한 밭을 4P 로 심기 (한 번)', 'allow', () => farm(ok, { 'pl/0/c': 2, 'pl/0/at': SV, fp: inc(-4) }));
  await reset({ pl: { 0: { t: Date.now() - H }, 1: { t: Date.now() - H } } });
  // 물주기: 심고 6~12시간 사이 한 번
  await reset({ pl: { 1: { t: Date.now() - 2 * H, c: 2, at: Date.now() - H } } });
  await seedJob(1, 'w', 60 * SEC);
  await expect('농장: 1시간째 물주기', 'deny', () => waterDone(1));
  await reset({ pl: { 1: { t: Date.now() - 8 * H, c: 2, at: Date.now() - 7 * H } } });
  await expect('농장: 일 없이 7시간째 물주기', 'deny', () => farm(ok, { 'pl/1/w': SV }));
  await seedJob(1, 'w', 0);
  await expect('농장: 5초가 안 찬 물주기 일', 'deny', () => waterDone(1));
  await seedJob(1, 't', 60 * SEC);
  await expect('농장: 갈기 일로 물주기', 'deny', () => waterDone(1));
  await seedJob(1, 'w', 5 * SEC);
  await expect('농장: 일을 지우지 않고 물주기', 'deny', () => farm(ok, { 'pl/1/w': SV }));
  await expect('농장: 5초 일을 마치고 7시간째 물주기', 'allow', () => waterDone(1));
  await expect('농장: 한 번 더 물주기', 'deny', () => seedJob(1, 'w', 60 * SEC).then(() => waterDone(1)));
  await reset({ pl: { 1: { t: Date.now() - 14 * H, c: 2, at: Date.now() - 13 * H } } });
  await expect('농장: 12시간이 지난 뒤 물주기', 'deny', () => seedJob(1, 'w', 60 * SEC).then(() => waterDone(1)));
  await reset({ pl: { 0: { t: Date.now() - 8 * H, c: 1, at: Date.now() - 7 * H } } });
  await expect('농장: 감자는 물을 못 준다', 'deny', () => seedJob(0, 'w', 60 * SEC).then(() => waterDone(0)));
  // 수확: 시각·보상 숫자·지갑이 는 만큼이 한 번에 맞아야 한다
  const dup = Date.now();
  await reset({ fp: 0, fh: 0, pl: { 0: { t: dup - 22 * H, c: 1, at: dup - 21 * H }, 1: { t: dup - 22 * H, c: 1, at: dup - 21 * H } } });
  await expect('농장: 같은 감자 두 밭을 보상 한 번으로 수확', 'deny', () => harvest(0, 1600, 4, { 'farms/OK/pl/1/d': SV }));
  await expect('농장: 감자 한 밭 수확 (둘 중 하나만)', 'allow', () => harvest(0, 1600, 4));
  const now0 = Date.now();
  await reset({ fp: 0, fh: 0, pl: { 0: { t: now0 - 22 * H, c: 1, at: now0 - 21 * H }, 1: { t: now0 - 8 * H, c: 1, at: now0 - 7 * H }, 2: { t: now0 - 3 * H, c: 3, at: now0 - 2 * H }, 3: { t: now0 - 26 * H, c: 2, at: now0 - 25 * H, w: now0 - 18 * H }, 4: { t: now0 - 26 * H, c: 2, at: now0 - 25 * H, w: now0 - 2 * H } } });
  await expect('농장: 덜 자란 감자 수확', 'deny', () => harvest(1, 1600, 4));
  await expect('농장: 감자 코인을 더 받기', 'deny', () => harvest(0, 9999, 4));
  await expect('농장: 감자 포인트를 더 받기', 'deny', () => harvest(0, 1600, 40));
  await expect('농장: 지갑에 코인을 안 넣고 포인트만', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/d': SV, 'farms/OK/fp': inc(4), 'farms/OK/fh': inc(1) }));
  await expect('농장: 횟수를 올리지 않고 수확', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/d': SV, 'farms/OK/fp': inc(4), 'wallet/OK/c': inc(1600), 'wallet/OK/e': inc(1600) }));
  await expect('농장: 감자 수확 (3200코인 + 4P)', 'allow', () => harvest(0, 1600, 4));
  await expect('농장: 같은 감자를 또 수확', 'deny', () => harvest(0, 1600, 4));
  await expect('농장: 수확 표시를 지우기', 'deny', () => ok.ref('farms/OK/pl/0/d').remove());
  await expect('농장: 수확한 밭 통째로 지우기', 'deny', () => ok.ref('farms/OK/pl/0').remove());
  await expect('농장: 심은 시각을 지우기', 'deny', () => ok.ref('farms/OK/pl/0/at').remove());
  await expect('농장: 수확한 밭을 갈지 않고 심기', 'deny', () => farm(ok, { 'pl/0/c': 3, 'pl/0/at': SV }));
  await expect('농장: 수확하며 물 준 시각을 끼워 넣기', 'deny', () => harvest(3, 4500, 8, { 'farms/OK/pl/3/w': SV }));
  await expect('농장: 상추는 한 시간이면 수확 (800코인 + 2P)', 'allow', () => harvest(2, 400, 2));
  await expect('농장: 정성 딸기 수확 (9000코인 + 8P)', 'allow', () => harvest(3, 4500, 8));
  await expect('농장: 창을 줄이기 전(12~36시간)에 물 준 딸기도 정성 보상', 'allow', () => harvest(4, 4500, 8));
  await reset({ fp: 0, fh: 0, pl: { 3: { t: Date.now() - 26 * H, c: 2, at: Date.now() - 25 * H } } });
  await expect('농장: 물을 안 준 딸기가 정성 보상을 받기', 'deny', () => harvest(3, 4500, 8));
  await expect('농장: 물을 안 준 딸기 수확 (5500코인 + 2P)', 'allow', () => harvest(3, 2750, 2));
  await expect('농장: 수확한 밭을 갈지 않고 다시 심기', 'deny', () => farm(ok, { 'pl/3/c': 3, 'pl/3/at': SV }));
  await expect('농장: 수확한 밭 다시 갈기', 'allow', () => seedJob(3, 't', 60 * SEC).then(() => tillDone(3)));
  await expect('농장: 갈고 나서 다시 심기', 'allow', () => farm(ok, { 'pl/3/c': 3, 'pl/3/at': SV }));
  await expect('농장: 포인트만 마음대로 올리기', 'deny', () => ok.ref('farms/OK/fp').set(500));
  await expect('농장: 횟수만 올리기', 'deny', () => ok.ref('farms/OK/fh').set(50));
  // 밭 늘리기: 벽돌집만, 지갑 c 가 정확히 값만큼 줄면서 xn 이 한 단계씩 (250k · 500k · 1m)
  await reset({ xn: null });
  await root.ref('wallet/OK').update({ c: 5000000, e: 5000000 });
  const buy = (cost, xn, extra = {}) => ok.ref().update({ 'wallet/OK/c': inc(-cost), 'farms/OK/xn': xn, ...extra });
  await expect('농장: 통나무집은 밭을 못 늘린다', 'deny', () => buy(250000, 1));
  await root.ref('homes/OK/t').set(3);
  await expect('농장: 벽돌집 첫 확장 (250,000코인)', 'allow', () => buy(250000, 1));
  await expect('농장: 같은 값으로 또 첫 확장', 'deny', () => buy(250000, 1));
  await expect('농장: 둘째 확장을 첫째 값으로', 'deny', () => buy(250000, 2));
  await expect('농장: 둘째 확장을 더 내고', 'deny', () => buy(500001, 2));
  await expect('농장: 코인 없이 늘리기', 'deny', () => ok.ref('farms/OK/xn').set(2));
  await expect('농장: 코인이 늘면서 늘리기', 'deny', () => buy(-500000, 2));
  await expect('농장: 두 단계를 한 번에', 'deny', () => buy(1500000, 3));
  await root.ref('wallet/OK/c').set(100000);
  await expect('농장: 코인이 모자라 늘리기 (지갑이 음수)', 'deny', () => buy(500000, 2));
  await root.ref('wallet/OK/c').set(5000000);
  await expect('농장: 둘째 확장 (500,000코인)', 'allow', () => buy(500000, 2));
  await expect('농장: 셋째 확장 (1,000,000코인)', 'allow', () => buy(1000000, 3));
  await expect('농장: 네 번째 확장을 셋째 값으로', 'deny', () => buy(1000000, 4));
  // 저택 (2026-12-14, v92): 넷째 200만 · 다섯째 400만. 벽돌집에서는 못 산다
  await root.ref('wallet/OK/c').set(9000000);
  await expect('농장: 벽돌집의 네 번째 확장 (값을 다 내도)', 'deny', () => buy(2000000, 4));
  await root.ref('homes/OK/t').set(4);
  await expect('농장: 저택의 네 번째 확장을 덜 내고', 'deny', () => buy(1999999, 4));
  await expect('농장: 저택의 네 번째 확장 (2,000,000코인)', 'allow', () => buy(2000000, 4));
  await expect('농장: 다섯 번째 확장을 넷째 값으로', 'deny', () => buy(2000000, 5));
  await expect('농장: 저택의 다섯 번째 확장 (4,000,000코인)', 'allow', () => buy(4000000, 5));
  await expect('농장: 여섯 번째 확장은 없다', 'deny', () => root.ref('wallet/OK/c').set(9000000).then(() => buy(4000000, 6)));
  await root.ref().update({ 'homes/OK/t': 3, 'wallet/OK/c': 5000000 });
  await expect('농장: 남이 늘리기', 'deny', () => other.ref().update({ 'wallet/OK/c': inc(-1), 'farms/OK/xn': 4 }));
  // 산 자리만 쓴다: 벽돌집 6칸 + 확장 3번
  await reset({ xn: 1 });
  await expect('농장: 확장 한 번이면 일곱째 밭을 쓴다', 'allow', () => seedJob(6, 't', 60 * SEC).then(() => tillDone(6)));
  await expect('농장: 확장 한 번이면 아홉째 밭은 못 쓴다', 'deny', () => seedJob(8, 't', 60 * SEC).then(() => tillDone(8)));
  await reset({ xn: 3 });
  await expect('농장: 열두째 밭', 'allow', () => seedJob(11, 't', 60 * SEC).then(() => tillDone(11)));
  await expect('농장: 벽돌집에 열셋째 밭은 없다', 'deny', () => seedJob(12, 't', 60 * SEC).then(() => tillDone(12)));
  // 벽돌집에 xn 4·5 가 있는 경우는 시험하지 않는다: 넷째 확장은 저택에서만 살 수 있고 집 단계는 내려가지 않아서 생길 수 없는 상태다 (밭 규칙은 13번째부터 xn 만 본다)
  await root.ref('homes/OK/t').set(4);
  await reset({ xn: 4 });
  await expect('농장: 저택 확장 네 번이면 열넷째 밭', 'allow', () => seedJob(13, 't', 60 * SEC).then(() => tillDone(13)));
  await expect('농장: 저택 확장 네 번이면 열다섯째 밭은 못 쓴다', 'deny', () => seedJob(14, 't', 60 * SEC).then(() => tillDone(14)));
  await reset({ xn: 5 });
  await expect('농장: 저택의 열여섯째 밭', 'allow', () => seedJob(15, 't', 60 * SEC).then(() => tillDone(15)));
  await expect('농장: 열일곱째 밭은 없다', 'deny', () => seedJob(16, 't', 60 * SEC).then(() => tillDone(16)));
  // 저택의 윗줄 밭(13~16번째)에도 심고 수확한다 (2026-12-19 제보: 갈리기만 하고 심어지지 않았다. 심기·수확의 "한 쓰기에 한 밭" 합이 12칸에서 멈춰 있었다)
  const top = Date.now();
  await reset({ xn: 5, fp: 0, fh: 0, pl: { 0: { t: top - H }, 12: { t: top - H }, 13: { t: top - H }, 14: { t: top - 22 * H, c: 1, at: top - 21 * H }, 15: { t: top - 22 * H, c: 1, at: top - 21 * H } } });
  await expect('농장: 윗줄 두 밭을 한 쓰기에 심기', 'deny', () => farm(ok, { 'pl/12/c': 3, 'pl/12/at': SV, 'pl/13/c': 3, 'pl/13/at': SV }));
  await expect('농장: 첫 밭과 윗줄 밭을 한 쓰기에 심기', 'deny', () => farm(ok, { 'pl/0/c': 3, 'pl/0/at': SV, 'pl/13/c': 3, 'pl/13/at': SV }));
  await expect('농장: 열셋째 밭에 심기', 'allow', () => farm(ok, { 'pl/12/c': 3, 'pl/12/at': SV }));
  await expect('농장: 열넷째 밭에 심기', 'allow', () => farm(ok, { 'pl/13/c': 1, 'pl/13/at': SV }));
  await expect('농장: 윗줄 두 밭을 보상 한 번으로 수확', 'deny', () => harvest(14, 1600, 4, { 'farms/OK/pl/15/d': SV }));
  await expect('농장: 열다섯째 밭 수확', 'allow', () => harvest(14, 1600, 4));
  await expect('농장: 열여섯째 밭 수확', 'allow', () => harvest(15, 1600, 4));
  await root.ref('homes/OK/t').set(3);
  await reset({});
  await expect('농장: 확장하지 않은 벽돌집은 일곱째 밭이 없다', 'deny', () => seedJob(6, 't', 60 * SEC).then(() => tillDone(6)));
  await root.ref('homes/OK/t').set(2);
  // 킥이 쓰는 포인트: 줄기만 한다
  await reset({ fp: 12 });
  await expect('농장: 포인트 5P 쓰기 (킥)', 'allow', () => ok.ref('farms/OK/fp').set(7));
  await expect('농장: 포인트를 남는 것보다 많이 쓰기', 'deny', () => ok.ref('farms/OK/fp').set(-3));
  await expect('농장: 포인트 늘리기', 'deny', () => ok.ref('farms/OK/fp').set(20));
  // 탈퇴·삭제
  await expect('농장: 남이 지우기', 'deny', () => other.ref('farms/OK').remove());
  await expect('농장: 내 농장 지우기 (탈퇴)', 'allow', () => ok.ref('farms/OK').remove());
  await root.ref().update({ farms: null, homes: null, wallet: null, 'approved/THIRD': null, 'approved/OTHER': null });
}

// ---- 펫이 맡은 밭 (2026-12-07, farms/{uid}/pl/{i}/p · shared/farm.ts 머리말의 같은 제목): 맡기기·교대·작물 바꾸기·받기·풀기 ----
{
  const SV = { '.sv': 'timestamp' };
  const inc = (n) => ServerValue.increment(n);
  const H = 3600000, FEE = 1000;
  await setNow('2026-11-14 12:00:00');
  const keep = { own: (await root.ref('users/OK/own').get()).val(), eq: (await root.ref('users/OK/eq').get()).val() };
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'config/hoursBlock': null, 'homes/OK': { t: 3, w: 0 },
    'wallet/OK': { c: 100000, e: 100000, px: { petdog: 300, petcat: 300, petchick: 299, pethamster: 300 } },
    'users/OK/own': { petdog: true, petcat: true, petchick: true, pethamster: false }, 'users/OK/eq': null, farms: null });
  const T = Date.now();
  const reset = (pl, more = {}) => root.ref('farms/OK').set({ fp: 0, fh: 10, pl, ...more });
  const plots = () => ({ 0: { t: T - H }, 1: { t: T - H }, 2: { t: T - 3 * H, c: 3, at: T - 2 * H }, 4: { t: T - 9 * H, c: 3, at: T - 8 * H, d: T - 7 * H } });
  const tended = (id, c, at) => ({ t: T - 100 * H, p: { id, c, at } });
  const assign = (db, i, id, c, at = SV, fee = FEE) => db.ref().update({ [`farms/OK/pl/${i}/p`]: { id, c, at }, 'wallet/OK/c': inc(-fee) });
  const collect = (i, n, at, coins, points, extra = {}) => ok.ref().update({ [`farms/OK/pl/${i}/d`]: SV, [`farms/OK/pl/${i}/p/at`]: at, [`farms/OK/pl/${i}/p/n`]: n, 'farms/OK/fp': inc(points), 'wallet/OK/c': inc(coins), 'wallet/OK/e': inc(coins), ...extra });
  // 맡기기
  await reset(plots());
  await expect('펫 밭: 값을 안 내고 맡기기', 'deny', () => ok.ref('farms/OK/pl/0/p').set({ id: 'petdog', c: 3, at: SV }));
  await expect('펫 밭: 값이 다름', 'deny', () => assign(ok, 0, 'petdog', 3, SV, 999));
  await expect('펫 밭: 시작 시각을 과거로', 'deny', () => assign(ok, 0, 'petdog', 3, T - 8 * H));
  await expect('펫 밭: 만렙이 아닌 펫 (먹이 299)', 'deny', () => assign(ok, 0, 'petchick', 3));
  await expect('펫 밭: 가지지 않은 펫', 'deny', () => assign(ok, 0, 'pethamster', 3));
  await expect('펫 밭: 없는 펫', 'deny', () => assign(ok, 0, 'nopet', 3));
  await expect('펫 밭: 없는 작물', 'deny', () => assign(ok, 0, 'petdog', 4));
  await expect('펫 밭: 직접 심어 자라는 밭', 'deny', () => assign(ok, 2, 'petdog', 3));
  await expect('펫 밭: 안 간 밭', 'deny', () => assign(ok, 3, 'petdog', 3));
  await expect('펫 밭: 수확하고 아직 안 간 밭', 'deny', () => assign(ok, 4, 'petdog', 3));
  await expect('펫 밭: 모르는 칸', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/p': { id: 'petdog', c: 3, at: SV, z: 1 }, 'wallet/OK/c': inc(-FEE) }));
  await expect('펫 밭: 남의 밭에 맡기기', 'deny', () => other.ref().update({ 'farms/OK/pl/0/p': { id: 'petdog', c: 3, at: SV }, 'wallet/OTHER/c': inc(-FEE) }));
  await root.ref('users/OK/eq/pt').set('petdog');
  await expect('펫 밭: 지금 데리고 다니는 펫', 'deny', () => assign(ok, 0, 'petdog', 3));
  await root.ref('users/OK/eq/pt').set('petcat');
  await root.ref('farms/OK/fh').set(9);
  await expect('펫 밭: 숙련이 모자란 딸기', 'deny', () => assign(ok, 0, 'petdog', 2));
  await root.ref('farms/OK/fh').set(10);
  await expect('펫 밭: 강아지에게 상추 밭 맡기기 (값 1000)', 'allow', () => assign(ok, 0, 'petdog', 3));
  await expect('펫 밭: 이미 다른 밭을 맡은 펫', 'deny', () => assign(ok, 1, 'petdog', 3));
  await expect('펫 밭: 맡긴 밭에 직접 심기', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/c': 3, 'farms/OK/pl/0/at': SV }));
  await expect('펫 밭: 방금 맡긴 밭에서 받기 (쌓인 것 없음)', 'deny', () => collect(0, 1, SV, 400, 2));
  await root.ref('users/OK/eq/pt').remove();
  await expect('펫 밭: 다른 만렙 펫은 다른 밭을 맡는다 (딸기)', 'allow', () => assign(ok, 1, 'petcat', 2));
  // 받기: 3시간 반 전에 맡긴 상추 = 3번
  const at = T - 3.5 * H;
  const seed = (a = at) => reset({ 0: tended('petdog', 3, a), 1: tended('petcat', 3, a), 5: { t: T - 2 * H, c: 3, at: T - 1.5 * H } });
  await seed();
  await expect('펫 밭: 덜 자란 것까지 받기', 'deny', () => collect(0, 4, at + 4 * H, 1600, 8));
  await expect('펫 밭: 덜 받고 남겨 두기', 'deny', () => collect(0, 2, at + 2 * H, 800, 4));
  await expect('펫 밭: 가득 차지 않았는데 시작 시각을 지금으로', 'deny', () => collect(0, 3, SV, 1200, 6));
  await expect('펫 밭: 시작 시각을 그대로 두고 받기', 'deny', () => collect(0, 3, at, 1200, 6));
  await expect('펫 밭: 코인을 더', 'deny', () => collect(0, 3, at + 3 * H, 1300, 6));
  await expect('펫 밭: 포인트를 더', 'deny', () => collect(0, 3, at + 3 * H, 1200, 7));
  await expect('펫 밭: 반 번', 'deny', () => collect(0, 1.5, at + 1.5 * H, 600, 3));
  await expect('펫 밭: 시작 시각만 과거로 고치기', 'deny', () => ok.ref('farms/OK/pl/0/p/at').set(T - 100 * H));
  await expect('펫 밭: 받은 시각 없이 시작 시각 옮기기', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/p/at': at + 3 * H, 'farms/OK/pl/0/p/n': 3 }));
  await expect('펫 밭: 맡긴 밭을 보통 수확으로', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/d': SV, 'farms/OK/fp': inc(2), 'farms/OK/fh': inc(1), 'wallet/OK/c': inc(400), 'wallet/OK/e': inc(400) }));
  await expect('펫 밭: 한 쓰기에 두 밭 받기', 'deny', () => collect(0, 3, at + 3 * H, 2400, 12, { 'farms/OK/pl/1/d': SV, 'farms/OK/pl/1/p/at': at + 3 * H, 'farms/OK/pl/1/p/n': 3 }));
  await expect('펫 밭: 받으면서 펫 바꾸기', 'deny', () => collect(0, 3, at + 3 * H, 1200, 6, { 'farms/OK/pl/0/p/id': 'petcat' }));
  await expect('펫 밭: 남이 받기', 'deny', () => other.ref().update({ 'farms/OK/pl/0/d': SV, 'farms/OK/pl/0/p/at': at + 3 * H, 'farms/OK/pl/0/p/n': 3, 'farms/OK/fp': inc(6), 'wallet/OTHER/c': inc(1200), 'wallet/OTHER/e': inc(1200) }));
  await expect('펫 밭: 상추 3번 받기 (1200코인 + 6P, 덜 자란 몫은 이어서)', 'allow', () => collect(0, 3, at + 3 * H, 1200, 6));
  await root.ref('farms/OK/pl/15').set(tended('petcat', 3, at));
  await expect('펫 밭: 열여섯째 밭에서도 받기', 'allow', () => collect(15, 3, at + 3 * H, 1200, 6));
  await root.ref('farms/OK/pl/15').remove();
  await expect('펫 밭: 받은 것을 또 받기', 'deny', () => collect(0, 3, at + 6 * H, 1200, 6));
  await expect('펫 밭: 옆의 보통 밭은 전처럼 수확', 'allow', () => ok.ref().update({ 'farms/OK/pl/5/d': SV, 'farms/OK/fp': inc(2), 'farms/OK/fh': inc(1), 'wallet/OK/c': inc(400), 'wallet/OK/e': inc(400) }));
  // 가득 찼을 때: 8번, 시작 시각은 서버 시각
  const full = T - 20 * H;
  await seed(full);
  await expect('펫 밭: 가득 찼는데 넘친 시간을 살려 두기', 'deny', () => collect(0, 8, full + 8 * H, 3200, 16));
  await expect('펫 밭: 가득 찼는데 덜 받기', 'deny', () => collect(0, 7, full + 7 * H, 2800, 14));
  await expect('펫 밭: 9번 받기', 'deny', () => collect(0, 9, SV, 3600, 18));
  await expect('펫 밭: 가득 찬 상추 8번 받기 (3200코인 + 16P)', 'allow', () => collect(0, 8, SV, 3200, 16));
  await expect('펫 밭: 가득 받은 직후 또 받기', 'deny', () => collect(0, 1, SV, 400, 2));
  // 감자·딸기의 보상
  await reset({ 0: tended('petdog', 1, T - 17 * H), 1: tended('petcat', 2, T - 25 * H) });
  await expect('펫 밭: 감자 2번 (3200코인 + 8P)', 'allow', () => collect(0, 2, T - 17 * H + 16 * H, 3200, 8));
  await expect('펫 밭: 딸기를 기본 보상으로', 'deny', () => collect(1, 1, T - H, 2750, 2));
  await expect('펫 밭: 딸기 1번 (4500코인 + 4P)', 'allow', () => collect(1, 1, T - H, 4500, 4));
  // 교대·작물 바꾸기·풀기
  await seed();
  await expect('펫 밭: 교대 값을 안 냄', 'deny', () => ok.ref('farms/OK/pl/0/p/id').set('petchick'));
  await expect('펫 밭: 만렙이 아닌 펫과 교대', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/p/id': 'petchick', 'wallet/OK/c': inc(-FEE) }));
  await expect('펫 밭: 다른 밭을 맡은 펫과 교대', 'deny', () => ok.ref().update({ 'farms/OK/pl/0/p/id': 'petcat', 'wallet/OK/c': inc(-FEE) }));
  await root.ref('farms/OK/pl/1/p').remove();
  await expect('펫 밭: 교대하면서 시작 시각을 과거로', 'deny', () => assign(ok, 0, 'petcat', 3, T - 100 * H));
  await expect('펫 밭: 작물을 바꾸면서 자라던 시간을 가져가기', 'deny', () => assign(ok, 0, 'petdog', 1, at));
  await expect('펫 밭: 작물 칸만 고치기', 'deny', () => ok.ref('farms/OK/pl/0/p/c').set(1));
  await expect('펫 밭: 칸 하나만 지우기', 'deny', () => ok.ref('farms/OK/pl/0/p/at').remove());
  await expect('펫 밭: 고양이와 교대 (자라던 것은 그대로)', 'allow', () => ok.ref().update({ 'farms/OK/pl/0/p/id': 'petcat', 'wallet/OK/c': inc(-FEE) }));
  await expect('펫 밭: 교대한 뒤에도 쌓인 3번을 받는다', 'allow', () => collect(0, 3, at + 3 * H, 1200, 6));
  await expect('펫 밭: 작물 바꾸기 (시작 시각은 지금)', 'allow', () => assign(ok, 0, 'petcat', 1));
  await expect('펫 밭: 남이 풀기', 'deny', () => other.ref('farms/OK/pl/0/p').remove());
  await expect('펫 밭: 맡기기 풀기', 'allow', () => ok.ref('farms/OK/pl/0/p').remove());
  await expect('펫 밭: 푼 밭에는 직접 심는다', 'allow', () => ok.ref().update({ 'farms/OK/pl/0/c': 3, 'farms/OK/pl/0/at': SV }));
  await root.ref().update({ farms: null, 'homes/OK': null, 'wallet/OK': null, 'users/OK/own': keep.own, 'users/OK/eq': keep.eq, 'approved/OTHER': null });
}

// ---- 날라차기 (shared/flyingkick.ts kickUpdate): 5P 를 같은 쓰기에 낸 발동 하나에 맞힌 한 사람(k=1)과 표식에 적힌 충격파 대상(k=2)의 push 가 묶인다.
//      코인은 들지 않고, 빠따는 맞힌 사람의 이벤트에만 실린다 (2026-12-03 저장소 주인 결정) ----
{
  const { kickUpdate, KICK_SPEND_POINTS } = await import('../src/shared/flyingkick.ts');
  const SV = { '.sv': 'timestamp' };
  const inc = (n) => ServerValue.increment(n);
  await setNow('2026-11-14 12:00:00');
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'approved/THIRD': true, 'config/hoursBlock': null,
    'players/OK': presence, 'players/OTHER': { ...presence, x: 2 }, 'players/THIRD': { ...presence, x: 3 }, farms: { OK: { fp: 12 } }, 'wallet/OK': { c: 20000, e: 20000, sp: 0, bt: 2, bd: 1 } });
  const hit = (uid) => ({ uid, dx: 1, dy: 0 });
  const receipt = (target, wave = [], bat = 0) => kickUpdate('OK', target, SV, inc, wave, bat);
  const ev = { f: 'OK', dx: 1, dy: 0, t: SV, k: 1 };
  const wev = { ...ev, k: 2, p: 'OTHER', i: '0' };
  const fpNow = async () => (await root.ref('farms/OK/fp').get()).val();
  const coinNow = async () => (await root.ref('wallet/OK/c').get()).val();
  const batNow = async () => { const w = (await root.ref('wallet/OK').get()).val() || {}; return `${w.bt ?? 0}/${w.bd ?? 0}`; };
  const reset = async (fp = 12, bt = 2, bd = 1) => root.ref().update({ farms: { OK: { fp } }, 'wallet/OK': { c: 20000, e: 20000, sp: 0, bt, bd }, 'players/OTHER/push': null, 'players/THIRD/push': null });
  const unchanged = async (label, fp, bats = '2/1') => { if ((await fpNow()) === fp && (await coinNow()) === 20000 && (await batNow()) === bats && !(await root.ref('players/OTHER/push').get()).exists() && !(await root.ref('players/THIRD/push').get()).exists()) pass++; else { fail++; console.log(`  ✖ ${label}: 거부된 쓰기가 포인트·코인·빠따나 이벤트를 바꿈`); } };

  await expect('날라차기: 5P 를 내고 맞힌 한 사람에게 (코인은 들지 않는다)', 'allow', () => ok.ref().update(receipt(hit('OTHER'))));
  const paid = await fpNow(), coin = await coinNow(), pushed = (await root.ref('players/OTHER/push').get()).val(), mark = (await root.ref('farms/OK/k').get()).val();
  if (paid === 12 - KICK_SPEND_POINTS && coin === 20000 && pushed?.k === 1 && pushed?.b === undefined && mark?.u === 'OTHER') pass++; else { fail++; console.log(`  ✖ 날라차기: 결과 ${paid} ${coin} ${JSON.stringify(pushed)} ${JSON.stringify(mark)}`); }
  await root.ref('players/OTHER/push').remove();
  await expect('날라차기: 지난 발동의 표식으로 이벤트만 다시 (재사용: 시각이 같아도 값을 안 냈으면 거부)', 'deny', () => ok.ref('players/OTHER/push').set(ev));
  await expect('날라차기: 같은 사람에게 다시 내고 보내면 새 발동', 'allow', () => ok.ref().update(receipt(hit('OTHER'))));
  if ((await fpNow()) === 12 - 2 * KICK_SPEND_POINTS && (await coinNow()) === 20000) pass++; else { fail++; console.log('  ✖ 날라차기: 두 번째 발동도 5P 만'); }

  await reset();
  await expect('날라차기: 빗나간 발동의 쓰기도 규칙은 받는다 (화면은 보내지 않는다. 이벤트 없음)', 'allow', () => ok.ref().update(receipt(null)));
  if ((await fpNow()) === 12 - KICK_SPEND_POINTS && (await coinNow()) === 20000 && !(await root.ref('players/OTHER/push').get()).exists()) pass++; else { fail++; console.log('  ✖ 날라차기: 빗나간 발동 결과'); }

  await reset();
  await expect('날라차기: 충격파 대상 한 명이 표식에 있으면 맞힌 사람과 함께', 'allow', () => ok.ref().update(receipt(hit('OTHER'), ['THIRD'])));
  const w = (await root.ref('players/THIRD/push').get()).val();
  if (w?.k === 2 && w?.p === 'OTHER' && w?.i === '0') pass++; else { fail++; console.log(`  ✖ 날라차기: 충격파 이벤트 ${JSON.stringify(w)}`); }

  await reset();
  await expect('날라차기: 이벤트만', 'deny', () => ok.ref('players/OTHER/push').set(ev));
  await expect('날라차기: 포인트만 내고 표식 없이 이벤트', 'deny', () => ok.ref().update({ 'farms/OK/fp': inc(-5), 'players/OTHER/push': ev }));
  await expect('날라차기: 표식만 쓰고 포인트를 안 냄', 'deny', () => ok.ref().update({ 'farms/OK/k': { t: SV, u: 'OTHER' }, 'players/OTHER/push': ev }));
  await expect('날라차기: 다른 사람의 표식으로 보내기 (맞힌 사람이 다름)', 'deny', () => ok.ref().update({ ...receipt(hit('THIRD')), 'players/OTHER/push': ev }));
  await expect('날라차기: 한 번 낸 값으로 두 사람에게 맞힌 사람 이벤트', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'players/THIRD/push': ev }));
  await expect('날라차기: 표식에 없는 사람에게 충격파', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'players/THIRD/push': wev }));
  await expect('날라차기: 표식의 다른 칸 번호로 충격파', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER'), ['THIRD']), 'players/THIRD/push': { ...wev, i: '1' } }));
  await expect('날라차기: 5P 보다 적게 내기', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'farms/OK/fp': inc(-4) }));
  await expect('날라차기: 5P 보다 많이 내기', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'farms/OK/fp': inc(-6) }));
  await expect('날라차기: 표식에 시각을 마음대로', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'farms/OK/k': { t: 5, u: 'OTHER' } }));
  await expect('날라차기: 남이 내 포인트로 보내기', 'deny', () => other.ref().update(receipt(hit('THIRD'))));
  // 빠따: 맞힌 사람의 이벤트에만, 지갑의 그 빠따가 같은 쓰기에서 줄 때만
  await expect('날라차기: 빠따 표시만 하고 지갑의 빠따를 안 줄임', 'deny', () => ok.ref().update(receipt(hit('OTHER'), [], 1)));
  await expect('날라차기: 어둠의 빠따 표시에 보통 빠따를 줄임', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER'), [], 2), 'wallet/OK/bt': inc(-1) }));
  await expect('날라차기: 모르는 빠따 종류', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'players/OTHER/push': { ...ev, b: 3 }, 'wallet/OK/bt': inc(-1) }));
  await expect('날라차기: 충격파 대상에게 빠따', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER'), ['THIRD'], 1), 'wallet/OK/bt': inc(-2), 'players/THIRD/push': { ...wev, b: 1 } }));
  await expect('날라차기: 발동 쓰기에 빠따를 끼워 늘리기', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'wallet/OK/bt': inc(1) }));
  await expect('날라차기: 옛 화면의 발동 (코인 결제 b=kick 을 같이 보낸다)은 지갑 규칙이 받지 않는다', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER')), 'wallet/OK/c': inc(-3000), 'wallet/OK/sp': inc(3000), 'wallet/OK/b': 'kick', 'wallet/OK/gt': null }));
  await unchanged('날라차기', 12);
  await expect('날라차기: 빠따를 하나 같이 쓴 발동 (맞힌 사람의 이벤트에 b=1)', 'allow', () => ok.ref().update({ ...receipt(hit('OTHER'), [], 1), 'wallet/OK/bt': inc(-1) }));
  const b1 = (await root.ref('players/OTHER/push').get()).val();
  if ((await batNow()) === '1/1' && b1?.k === 1 && b1?.b === 1 && (await fpNow()) === 12 - KICK_SPEND_POINTS && (await coinNow()) === 20000) pass++; else { fail++; console.log(`  ✖ 날라차기: 빠따 발동 결과 ${await batNow()} ${JSON.stringify(b1)}`); }
  await reset();
  await expect('날라차기: 어둠의 빠따를 같이 쓴 발동 (b=2) + 충격파', 'allow', () => ok.ref().update({ ...receipt(hit('OTHER'), ['THIRD'], 2), 'wallet/OK/bd': inc(-1) }));
  const b2 = (await root.ref('players/OTHER/push').get()).val(), w2 = (await root.ref('players/THIRD/push').get()).val();
  if ((await batNow()) === '2/0' && b2?.b === 2 && w2?.k === 2 && w2?.b === undefined) pass++; else { fail++; console.log(`  ✖ 날라차기: 어둠의 빠따 발동 결과 ${await batNow()} ${JSON.stringify(b2)} ${JSON.stringify(w2)}`); }
  await reset(12, 0, 0);
  await expect('날라차기: 빠따가 없는데 쓴 것으로 (0개에서 하나 줄이기)', 'deny', () => ok.ref().update({ ...receipt(hit('OTHER'), [], 1), 'wallet/OK/bt': inc(-1) }));
  await unchanged('날라차기 빠따 없음', 12, '0/0');
  await reset(4);
  await expect('날라차기: 포인트가 모자라면 (4P)', 'deny', () => ok.ref().update(receipt(hit('OTHER'))));
  await unchanged('날라차기 포인트 모자람', 4);
  await reset();
  await expect('날라차기: 동작(이모트 16)은 접속 표시 규칙에 통한다', 'allow', () => ok.ref('players/OK/e').set({ t: 16, at: SV }));
  await expect('날라차기: 보통 밀치기는 그대로', 'allow', () => ok.ref('players/OTHER/push').set({ f: 'OK', dx: 1, dy: 0, t: 1 }));
  await root.ref().update({ farms: null, 'wallet/OK': null, 'players/OTHER/push': null, 'players/THIRD': null, 'approved/THIRD': null });
}

// ---- 낚시 대회 상금 (2026-11-23, fish/cprize) · 눈 한정 종의 시간대 ----
{
  await setNow('2026-11-14 12:00:00');
  const third = as('THIRD');
  const inc = (n) => ServerValue.increment(n);
  const entry = (n, p, c) => ({ n, p, c, at: 1 });
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'approved/THIRD': true, 'config/hoursBlock': null,
    users: { OK: profile('ok', '승인됨'), OTHER: profile('other', '남'), THIRD: profile('third', '셋째'), PEND: profile('pend', '대기중') },
    wallet: { OK: { c: 1000, e: 1000 }, OTHER: { c: 1000, e: 1000 }, THIRD: { c: 1000, e: 1000 }, PEND: { c: 1000, e: 1000 } },
    'fish/contest': { K1: { OK: entry('승인됨', 500, 120), OTHER: entry('남', 300, 40), THIRD: entry('셋째', 100, 150), PEND: entry('대기중', 50, 200) }, K2: { THIRD: entry('셋째', 10, 30), OTHER: entry('남', 5, 99) } },
    'fish/cprize': null });
  // 화면이 쓰는 모양 그대로: 지갑 +금액(c·e)과 받았다는 표시를 쓰기 한 번에 (WalletMgr.contestPrize)
  const claim = (db, uid, key, amount) => db.ref().update({ [`wallet/${uid}/c`]: inc(amount), [`wallet/${uid}/e`]: inc(amount), [`fish/cprize/${key}/${uid}`]: amount });
  await expect('대회 상금: 결과가 나오기 전에는 못 받는다', 'deny', () => claim(ok, 'OK', 'K1', 35000));
  await root.ref().update({ 'fish/contest/K1/result': { at: 1, top: [{ u: 'OK', n: '승인됨', p: 500 }, { u: 'OTHER', n: '남', p: 300 }] }, 'fish/contest/K2/result': { at: 1, top: [{ u: 'A', n: 'a', p: 9 }, { u: 'B', n: 'b', p: 8 }, { u: 'THIRD', n: '셋째', p: 10 }] } });
  await expect('대회 상금: 1등이 순위 상금만 적기 (참가상을 빼먹음)', 'deny', () => claim(ok, 'OK', 'K1', 30000));
  await expect('대회 상금: 1등이 더 많이 적기', 'deny', () => claim(ok, 'OK', 'K1', 40000));
  await expect('대회 상금: 1등 + 참가상 (100마리 이상)', 'allow', () => claim(ok, 'OK', 'K1', 35000));
  await expect('대회 상금: 두 번 받기', 'deny', () => claim(ok, 'OK', 'K1', 35000));
  await expect('대회 상금: 받은 표시 지우기', 'deny', () => ok.ref('fish/cprize/K1/OK').remove());
  await expect('대회 상금: 2등인데 100마리가 안 되면 참가상은 없다', 'deny', () => claim(other, 'OTHER', 'K1', 25000));
  await expect('대회 상금: 2등 상금', 'allow', () => claim(other, 'OTHER', 'K1', 20000));
  await expect('대회 상금: 순위 밖이 순위 상금 적기', 'deny', () => claim(third, 'THIRD', 'K1', 10000));
  await expect('대회 상금: 순위 밖 100마리 이상은 참가상만', 'allow', () => claim(third, 'THIRD', 'K1', 5000));
  await expect('대회 상금: 남의 표시를 대신 쓰기', 'deny', () => other.ref('fish/cprize/K2/THIRD').set(10000));
  await expect('대회 상금: 3등인데 100마리가 안 되면 참가상은 없다', 'deny', () => claim(third, 'THIRD', 'K2', 15000));
  await expect('대회 상금: 3등 상금', 'allow', () => claim(third, 'THIRD', 'K2', 10000));
  await expect('대회 상금: 순위 밖이고 99마리면 받을 것이 없다', 'deny', () => claim(other, 'OTHER', 'K2', 5000));
  await expect('대회 상금: 0 을 적기', 'deny', () => other.ref('fish/cprize/K2/OTHER').set(0));
  await expect('대회 상금: 승인 안 된 사용자', 'deny', () => claim(pend, 'PEND', 'K1', 5000));
  await expect('대회 상금: 승인된 사용자는 표시를 읽는다', 'allow', () => other.ref('fish/cprize/K1/OK').get());
  const w = (await root.ref('wallet').get()).val();
  await expect('대회 상금: 받은 만큼만 지갑에 들어왔다', 'allow', async () => { if (w.OK.c !== 36000 || w.OK.e !== 36000 || w.OTHER.c !== 21000 || w.THIRD.c !== 16000) throw new Error('permission: 지갑 값이 다르다 ' + JSON.stringify(w)); });
  // 눈 한정 종 (시간대 snow): 관리자가 곤충·물고기 목록에 적을 수 있다. 곤충에 대회 한정은 여전히 없다
  const def = (time) => ({ name: '빈 썰매', icon: '🛷', rarity: 1, min: 900, max: 1500, w: 6, time, desc: '눈 오는 날에만', ord: 1 });
  await expect('도감 목록: 곤충의 눈 한정', 'allow', () => admin.ref('bug/defs/snowsled').set(def('snow')));
  await expect('도감 목록: 곤충의 대회 한정은 없다', 'deny', () => admin.ref('bug/defs/x1').set(def('contest')));
  await expect('도감 목록: 물고기의 눈 한정', 'allow', () => admin.ref('fish/defs/x2').set(def('snow')));
  await expect('도감 목록: 모르는 시간대', 'deny', () => admin.ref('fish/defs/x3').set(def('storm')));
  await root.ref().update({ users: null, wallet: null, 'fish/contest': null, 'fish/cprize': null, 'fish/defs': null, 'bug/defs': null, 'approved/THIRD': null, 'approved/OTHER': null });
}

// ---------- 보물 지도 (2026-12-03, v79: 코인 20배): 한 자리의 기록은 보물 상자(2,000)까지, 한 번만, 내 것만 ----------
{
  const SV = { '.sv': 'timestamp' };
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'config/hoursBlock': null, dig: null });
  await expect('보물 지도: 보물 상자 2,000', 'allow', () => ok.ref('dig/20261203/OK/0').set({ c: 2000, at: SV }));
  await expect('보물 지도: 동전 주머니 1,000', 'allow', () => ok.ref('dig/20261203/OK/1').set({ c: 1000, at: SV }));
  await expect('보물 지도: 2,000 넘게', 'deny', () => ok.ref('dig/20261203/OK/2').set({ c: 2001, at: SV }));
  await expect('보물 지도: 같은 자리를 다시', 'deny', () => ok.ref('dig/20261203/OK/0').set({ c: 10, at: SV }));
  await expect('보물 지도: 남의 기록', 'deny', () => other.ref('dig/20261203/OK/3').set({ c: 10, at: SV }));
  await root.ref().update({ dig: null, 'approved/OTHER': null });
}

// ---------- 치장템 판매 (2026-11-26): 보관함 칸을 false 로 내리면서 환불을 받는다 (shop.ts sellPrice, wallet.ts sellItem) ----------
{
  await setNow('2026-11-14 12:00:00');
  await root.ref().update({
    'users/OK': { ...profile('ok', '승인됨'), own: { 'tt-pink': true, hat1: true } }, 'users/OTHER': { ...profile('other', '다른이'), own: { hat2: true } }, 'approved/OTHER': true,
    'wallet/OK': { c: 1000, e: 1000, b: 'tt-pink' }, 'wallet/OTHER': { c: 50000, e: 50000 },
  });
  // 남의 보관함은 내릴 수 없다 (2026-11-26 전에는 가진 칸이면 아무나 false 로 바꿀 수 있었다: 남의 물건을 없애는 구멍)
  await expect('판매: 남의 보관함 물건을 없음(false)으로 바꾸기', 'deny', () => other.ref('users/OK/own/hat1').set(false));
  await expect('판매: 남의 보관함 물건을 지우기', 'deny', () => other.ref('users/OK/own/hat1').remove());
  await expect('판매: 갖지 않은 물건에 없음 표시 만들기', 'deny', () => ok.ref('users/OK/own/nothing').set(false));
  // 판매: 환불(잔액·누적 획득이 같이 오른다)과 보관함 내리기를 쓰기 한 번에
  await expect('판매: 내 물건을 내리며 환불 받기', 'allow', () => ok.ref().update({ 'wallet/OK/c': 10000, 'wallet/OK/e': 10000, 'users/OK/own/tt-pink': false }));
  await expect('판 물건은 착용할 수 없다 (프로필)', 'deny', () => ok.ref('users/OK/eq/tt').set('tt-pink'));
  await expect('판 물건은 착용할 수 없다 (접속 표시)', 'deny', () => ok.ref('players/OK/tt').set('tt-pink'));
  // 판 물건을 되살리는 길은 다시 사는 것뿐이다 (보유 등록은 지갑의 마지막 구매 표시가 그 품목일 때만)
  await root.ref('wallet/OK/b').set('hat9');
  await expect('판 물건을 값 없이 되살리기', 'deny', () => ok.ref('users/OK/own/tt-pink').set(true));
  await root.ref('wallet/OK/b').set('tt-pink');
  await expect('판 물건을 다시 사서 등록하기', 'allow', () => ok.ref('users/OK/own/tt-pink').set(true));
  // 선물 받은 것을 판 뒤 다시 선물 받기: 준 사람의 구매 표시가 있어야 한다
  await root.ref('users/OK/own/hat1').set(false);
  await expect('판 물건을 남이 값 없이 되살리기', 'deny', () => other.ref('users/OK/own/hat1').set(true));
  await root.ref('wallet/OTHER').update({ b: 'hat1', gt: 'OK' });
  await expect('판 물건을 다시 선물 받기', 'allow', () => other.ref().update({ 'users/OK/own/hat1': true, 'users/OK/gifts/hat1': true }));
  await root.ref().update({ users: null, wallet: null, 'approved/OTHER': null, 'players/OK/tt': null });
}

// ---------- 그림 퀴즈 (draw. 2026-11-30. 설계는 src/shared/draw.ts) ----------
// 시간이 걸린 조건(결과 뒤 3초·차례 80초·끝난 뒤 8초·멈춘 판)은 시각 칸을 관리자 권한으로 옛 시각으로 바꿔 놓고 본다 (규칙의 now 는 진짜 서버 시각이다)
{
  const SV = { '.sv': 'timestamp' };
  await setNow('2026-11-14 12:00:00');
  const member = { n: '닉', ready: false, losses: 0, at: 1 };
  const P = (extra = {}) => ({ n: '닉', a: 'm-1', s: 0, j: SV, ...extra });
  await root.ref().update({
    draw: null, 'approved/OTHER': true, 'rooms/draw': { cap: 10, round: 1, state: 'open', members: { OK: member } },
    'users/OK': profile('ok', '승인됨'), 'users/OTHER': profile('other', '다른이'), 'players/OTHER': presence,
  });
  // 두 바퀴 (2026-12-01): 세 명이면 여섯 차례이고 순서를 두 번 이어 적는다. used = 이미 나온 제시어 번호 (규칙은 검사하지 않는 칸)
  const game = (d = 'OK', extra = {}) => ({ id: 'G1', st: 'play', n: 1, tot: 6, d, at: SV, ord: [d, 'OTHER', 'THIRD', d, 'OTHER', 'THIRD'], used: { p0: 12, p1: 700 }, ...extra });
  const begin = (g) => ({ 'draw/o/g': g, 'draw/o/s': null, 'draw/o/c': null, 'draw/sec': null, 'draw/o/p/OK/s': 0, 'draw/o/p/OTHER/s': 0 });
  const chat = (db, uid, key, extra = {}) => db.ref().update({ [`draw/o/c/${key}`]: { u: uid, n: '닉', t: '붕어빵', i: 5, ts: SV, ...extra }, [`users/${uid}/lastMsg`]: SV });
  const win = (u, k) => ({ 'draw/o/g/win': { u, at: SV, ...(k ? { k } : {}) } });
  const next = (n, d) => ({ 'draw/o/g/n': n, 'draw/o/g/d': d, 'draw/o/g/at': SV, 'draw/o/g/win': null, 'draw/o/g/len': null, 'draw/o/s': null, 'draw/sec': null });
  const ago = (ms) => Date.now() - ms;

  // 읽기·참가
  await expect('그림방: 승인된 사용자가 읽기', 'allow', () => other.ref('draw/o').get());
  await expect('그림방: 대기 중인 사용자가 읽기', 'deny', () => pend.ref('draw/o').get());
  await expect('그림방: 방에 들어가지 않은 사람이 참가', 'deny', () => other.ref('draw/o/p/OTHER').set(P()));
  await root.ref('rooms/draw/members/OTHER').set(member);
  await expect('그림방: 참가', 'allow', () => ok.ref('draw/o/p/OK').set(P()));
  await expect('그림방: 남의 이름으로 참가', 'deny', () => ok.ref('draw/o/p/OTHER').set(P()));
  await expect('그림방: 점수를 들고 참가', 'deny', () => other.ref('draw/o/p/OTHER').set(P({ s: 9 })));
  await expect('그림방: 참가하지 않은 사람이 시작', 'deny', () => other.ref().update({ 'draw/o/g': game('OTHER') }));
  await expect('그림방: 둘째 사람 참가', 'allow', () => other.ref('draw/o/p/OTHER').set(P()));
  await root.ref('draw/o/p/THIRD').set({ n: '셋째', a: 'm-1', s: 0, j: 3 });

  // 시작
  await expect('그림방: 두 명짜리 판 시작 (두 바퀴 네 차례)', 'deny', () => ok.ref().update(begin(game('OK', { tot: 4 }))));
  await expect('그림방: 한 바퀴짜리 판 시작 (옛 화면: 세 명 세 차례)', 'deny', () => ok.ref().update(begin(game('OK', { tot: 3 }))));
  await expect('그림방: 차례가 열여섯을 넘는 판 시작', 'deny', () => ok.ref().update(begin(game('OK', { tot: 17 }))));
  await expect('그림방: 참가하지 않은 사람을 첫 차례로', 'deny', () => ok.ref().update(begin(game('NOBODY'))));
  await expect('그림방: 둘째 차례부터 시작', 'deny', () => ok.ref().update(begin(game('OK', { n: 2 }))));
  await expect('그림방: 시작 시각을 마음대로', 'deny', () => ok.ref().update(begin(game('OK', { at: 12345 }))));
  await root.ref('draw/sec').set(1);
  await expect('그림방: 지난 숨은 칸을 남긴 채 시작', 'deny', () => ok.ref().update({ 'draw/o/g': game() }));
  await root.ref('draw/o/p/OK/s').set(4);
  await expect('그림방: 시작 (점수·획·채팅·숨은 칸을 같이 비운다)', 'allow', () => ok.ref().update(begin(game())));
  await expect('그림방: 도는 판 위에 또 시작', 'deny', () => other.ref().update({ 'draw/o/g': game('OTHER', { id: 'G2' }) }));

  // 숨은 칸: 그리는 사람만 적고 읽는다
  await expect('그림방: 남이 숨은 칸 적기', 'deny', () => other.ref('draw/sec').set(SV));
  await expect('그림방: 그리는 사람이 숨은 칸에 고른 값 적기', 'deny', () => ok.ref('draw/sec').set(1800000000000));
  await expect('그림방: 그리는 사람이 숨은 칸에 서버 시각 적기', 'allow', () => ok.ref('draw/sec').set(SV));
  await expect('그림방: 숨은 칸을 다시 적기 (제시어 다시 뽑기)', 'deny', () => ok.ref('draw/sec').set(SV));
  await expect('그림방: 그리는 사람이 숨은 칸 읽기', 'allow', () => ok.ref('draw/sec').get());
  await expect('그림방: 맞히는 사람이 숨은 칸 읽기', 'deny', () => other.ref('draw/sec').get());
  await expect('그림방: 맞히는 사람이 draw 를 통째로 읽기', 'deny', () => other.ref('draw').get());
  await expect('그림방: 차례 중에 숨은 칸 지우기', 'deny', () => other.ref('draw/sec').remove());
  await expect('그림방: 글자 수 힌트를 그리는 사람이', 'allow', () => ok.ref('draw/o/g/len').set(3));
  await expect('그림방: 글자 수 힌트를 남이', 'deny', () => other.ref('draw/o/g/len').set(2));
  await expect('그림방: 그리는 사람이 차례 번호를 바꾸기', 'deny', () => ok.ref('draw/o/g/n').set(3));

  // 획: 그리는 사람만
  await expect('그림방: 그리는 사람의 획', 'allow', () => ok.ref('draw/o/s/k1').set('p01000a0a'));
  await expect('그림방: 남의 획', 'deny', () => other.ref('draw/o/s/k2').set('x'));
  await expect('그림방: 너무 긴 획', 'deny', () => ok.ref('draw/o/s/k3').set('p'.repeat(401)));
  await expect('그림방: 글자가 아닌 획', 'deny', () => ok.ref('draw/o/s/k3').set({ a: 1 }));
  await expect('그림방: 차례 중에 남이 그림판 비우기', 'deny', () => other.ref('draw/o/s').remove());

  // 방 채팅 = 정답 입력
  await expect('그림방: 그리는 사람이 제 차례에 채팅', 'deny', () => chat(ok, 'OK', 'c0'));
  await expect('그림방: 방에 없는 사람의 채팅', 'deny', () => admin.ref().update({ 'draw/o/c/cA': { u: 'ADMIN', n: '닉', t: 'x', i: -1, ts: SV } }));
  await expect('그림방: 채팅 간격 칸을 고치지 않고 보내기', 'deny', () => other.ref('draw/o/c/c1').set({ u: 'OTHER', n: '닉', t: 'x', i: -1, ts: SV }));
  await expect('그림방: 남의 이름으로 채팅', 'deny', () => other.ref().update({ 'draw/o/c/c1': { u: 'OK', n: '닉', t: 'x', i: -1, ts: SV }, 'users/OTHER/lastMsg': SV }));
  await expect('그림방: 너무 긴 채팅', 'deny', () => chat(other, 'OTHER', 'c1', { t: '가'.repeat(61) }));
  await expect('그림방: 보낸 시각을 마음대로', 'deny', () => chat(other, 'OTHER', 'c1', { ts: 5 }));
  await expect('그림방: 맞히는 사람의 채팅', 'allow', () => chat(other, 'OTHER', 'c1'));
  await expect('그림방: 1.5초 안에 또 채팅', 'deny', () => chat(other, 'OTHER', 'c2'));
  await expect('그림방: 보낸 채팅 고치기', 'deny', () => other.ref().update({ 'draw/o/c/c1/t': '고침', 'users/OTHER/lastMsg': SV }));

  // 차례 결과: 그리는 사람이, 실제로 채팅을 친 사람을, 정해진 점수로, 한 번만
  await expect('그림방: 맞히는 사람이 스스로 이겼다고 적기', 'deny', () => other.ref().update({ ...win('OTHER', 'c1'), 'draw/o/p/OTHER/s': 2 }));
  await expect('그림방: 시간이 남았는데 남이 "맞힌 사람 없음"', 'deny', () => other.ref().update(win('-')));
  await expect('그림방: 채팅을 치지 않은 사람을 이긴 사람으로', 'deny', () => ok.ref().update({ ...win('THIRD', 'c1'), 'draw/o/p/THIRD/s': 2, 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 없는 채팅으로 이긴 사람 적기', 'deny', () => ok.ref().update({ ...win('OTHER', 'nope'), 'draw/o/p/OTHER/s': 2, 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 그리는 사람이 자기를 이긴 사람으로', 'deny', () => ok.ref().update({ ...win('OK', 'c1'), 'draw/o/p/OK/s': 2 }));
  await expect('그림방: 맞힌 사람에게 점수를 더 많이', 'deny', () => ok.ref().update({ ...win('OTHER', 'c1'), 'draw/o/p/OTHER/s': 5, 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 그린 사람이 점수를 더 많이', 'deny', () => ok.ref().update({ ...win('OTHER', 'c1'), 'draw/o/p/OTHER/s': 2, 'draw/o/p/OK/s': 3 }));
  await expect('그림방: 결과 없이 점수만 올리기', 'deny', () => ok.ref('draw/o/p/OK/s').set(1));
  await expect('그림방: 맞힌 사람 없음인데 점수 올리기', 'deny', () => ok.ref().update({ ...win('-'), 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 결과 시각을 마음대로', 'deny', () => ok.ref().update({ 'draw/o/g/win': { u: 'OTHER', k: 'c1', at: 5 }, 'draw/o/p/OTHER/s': 2, 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 그리는 사람의 판정과 점수', 'allow', () => ok.ref().update({ ...win('OTHER', 'c1'), 'draw/o/p/OTHER/s': 2, 'draw/o/p/OK/s': 1 }));
  await expect('그림방: 결과를 또 적기', 'deny', () => ok.ref('draw/o/g/win').set({ u: '-', at: SV }));
  await expect('그림방: 결과 뒤에 점수를 또 올리기', 'deny', () => ok.ref('draw/o/p/OK/s').set(2));
  await expect('그림방: 차례가 끝나면 누구나 숨은 칸을 읽는다', 'allow', () => other.ref('draw/sec').get());
  await expect('그림방: 결과 뒤에는 획을 못 보낸다', 'deny', () => ok.ref('draw/o/s/k9').set('x'));
  await expect('그림방: 결과 뒤에는 그린 사람도 채팅을 친다', 'allow', () => chat(ok, 'OK', 'c5'));

  // 다음 차례
  await expect('그림방: 결과가 나오자마자 다음 차례', 'deny', () => other.ref().update(next(2, 'OTHER')));
  await root.ref('draw/o/g/win/at').set(ago(5000));
  await expect('그림방: 숨은 칸을 비우지 않고 다음 차례', 'deny', () => other.ref().update({ 'draw/o/g/n': 2, 'draw/o/g/d': 'OTHER', 'draw/o/g/at': SV, 'draw/o/g/win': null, 'draw/o/g/len': null }));
  await expect('그림방: 차례를 되돌리기', 'deny', () => other.ref().update(next(1, 'OTHER')));
  await expect('그림방: 전체 차례 수를 넘는 차례', 'deny', () => other.ref().update(next(7, 'OTHER')));
  await expect('그림방: 참가하지 않은 사람을 그리는 사람으로', 'deny', () => other.ref().update(next(2, 'NOBODY')));
  await expect('그림방: 전체 차례 수를 바꾸며 다음 차례', 'deny', () => other.ref().update({ ...next(2, 'OTHER'), 'draw/o/g/tot': 8 }));
  await expect('그림방: 다음 차례 (끝난 차례의 정답 번호를 같이 적는다)', 'allow', () => other.ref().update({ ...next(2, 'OTHER'), 'draw/o/g/used/t1': 5 }));
  await expect('그림방: 앞 차례의 그리는 사람은 이제 숨은 칸을 못 읽는다', 'deny', () => ok.ref('draw/sec').get());
  await expect('그림방: 새 그리는 사람이 숨은 칸을 적는다', 'allow', () => other.ref('draw/sec').set(SV));

  // 시간 끝·그리는 사람이 나감
  await expect('그림방: 시간이 남았는데 끝내기', 'deny', () => ok.ref().update(win('-')));
  await expect('그림방: 그리는 사람은 언제든 넘긴다', 'allow', () => other.ref().update(win('-')));
  await root.ref().update({ 'draw/o/g/win': null, 'draw/o/g/at': ago(81000) });
  await expect('그림방: 시간이 끝나면 누구든 "맞힌 사람 없음"', 'allow', () => ok.ref().update(win('-')));
  await root.ref().update({ 'draw/o/g/win': null, 'draw/o/g/at': ago(1000), 'draw/o/p/OTHER': null });
  await expect('그림방: 그리는 사람이 나가면 누구든 끝낸다', 'allow', () => ok.ref().update(win('-')));
  await root.ref('draw/o/p/OTHER').set({ n: '닉', a: 'm-1', s: 2, j: 2 });

  // 끝·정리
  await expect('그림방: 결과가 나오자마자 끝', 'deny', () => ok.ref().update({ 'draw/o/g/st': 'end', 'draw/o/g/end': SV }));
  await root.ref('draw/o/g/win/at').set(ago(5000));
  await expect('그림방: 끝', 'allow', () => ok.ref().update({ 'draw/o/g/st': 'end', 'draw/o/g/end': SV, 'draw/o/s': null }));
  await expect('그림방: 끝난 판을 다시 돌리기', 'deny', () => ok.ref().update(next(3, 'OK')));
  await expect('그림방: 끝나자마자 정리', 'deny', () => ok.ref().update({ 'draw/o/g': null }));
  await root.ref('draw/o/g/end').set(ago(9000));
  await expect('그림방: 순위를 보여 준 뒤 정리', 'allow', () => ok.ref().update({ 'draw/o/g': null, 'draw/o/s': null, 'draw/o/c': null, 'draw/sec': null }));

  // 멈춘 판
  await root.ref('draw/o/g').set({ id: 'G3', st: 'play', n: 1, tot: 3, d: 'THIRD', at: ago(60000), ord: ['THIRD', 'OK', 'OTHER'] });
  await expect('그림방: 도는 판을 지우기', 'deny', () => ok.ref('draw/o/g').remove());
  await root.ref('draw/o/g/at').set(ago(120000));
  await expect('그림방: 멈춘 판을 참가자가 정리', 'allow', () => ok.ref('draw/o/g').remove());

  // 나가기
  await expect('그림방: 접속해 있는 남의 참가 지우기', 'deny', () => ok.ref('draw/o/p/OTHER').remove());
  await expect('그림방: 접속이 끊긴 사람의 참가 지우기', 'allow', () => ok.ref('draw/o/p/THIRD').remove());
  await expect('그림방: 내 참가 지우기', 'allow', () => ok.ref('draw/o/p/OK').remove());

  // 참가자가 한 명도 없는 판 (2026-12-14 제보: 모두 나가면 판을 끝낼 화면이 없어 판이 남았다).
  // 판을 지우는 쓰기는 "이 쓰기 뒤에 참가자가 한 명도 없을 때" 누구에게나 받는다 (멈춘 시간을 기다리지 않는다)
  const stuck = { id: 'G4', st: 'play', n: 2, tot: 6, d: 'THIRD', at: ago(1000), ord: ['THIRD', 'OK', 'OTHER', 'THIRD', 'OK', 'OTHER'] };
  await root.ref('draw/o').set({ g: stuck, p: { OK: P({ j: 1 }), OTHER: P({ j: 2 }) } });
  await expect('그림방: 남이 남아 있는데 제 칸과 판을 같이 지우기', 'deny', () => ok.ref().update({ 'draw/o/p/OK': null, 'draw/o/g': null }));
  await root.ref('draw/o/p/OTHER').remove();
  await expect('그림방: 참가자가 남은 판을 참가하지 않은 사람이 지우기', 'deny', () => other.ref('draw/o/g').remove());
  await expect('그림방: 혼자 남은 참가자가 제 칸은 두고 도는 판만 지우기', 'deny', () => ok.ref('draw/o/g').remove());
  await expect('그림방: 마지막 참가자가 제 칸과 판을 같이 지우기', 'allow', () => ok.ref().update({ 'draw/o/p/OK': null, 'draw/o/g': null }));
  await root.ref('draw/o/g').set(stuck);
  await expect('그림방: 참가자가 없는 판을 대기 중인 사용자가 지우기', 'deny', () => pend.ref('draw/o/g').remove());
  await expect('그림방: 참가자가 없는 판을 참가하지 않은 사람이 지우기', 'allow', () => other.ref('draw/o/g').remove());
  await root.ref('draw/o/g').set({ ...stuck, win: { u: '-', at: ago(1000) } });
  await expect('그림방: 참가자가 없는 판 (결과 화면에서 멈춤)', 'allow', () => other.ref('draw/o/g').remove());
  await root.ref('draw/o/g').set({ ...stuck, st: 'end', win: { u: '-', at: ago(2000) }, end: ago(1000) });
  await expect('그림방: 참가자가 없는 판 (끝난 화면에서 멈춤)', 'allow', () => other.ref('draw/o/g').remove());
  await expect('그림방: 참가자가 없는 대기실에서 참가하지 않은 사람이 판을 시작', 'deny', () => other.ref().update({ 'draw/o/g': game('OTHER') }));
  await root.ref().update({ draw: null, 'rooms/draw': null, 'users/OK': null, 'users/OTHER': null, 'players/OTHER': null, 'approved/OTHER': null });
}

// ---- 크리스마스 트리 (christmas/{시즌}/…, shared/christmas.ts · tools/gen-christmas-rules.cjs): 규칙 안의 now 는 시험 시각이 아니라 에뮬레이터의 실제 시각이다 ----
{
  const XG = (await import('../tools/gen-christmas-rules.cjs')).default;
  const S = XG.CHRISTMAS_RULE_SEASONS[0];
  const SV = { '.sv': 'timestamp' };
  const inc = (n) => ServerValue.increment(n);
  const P = (...a) => ['christmas', S.id, ...a].join('/');
  const inSeason = Date.now() >= S.startsAt && Date.now() < S.endsAt;
  const old = () => Date.now() - 60000;
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'users/OK': profile('ok', '승인됨'), 'config/hoursBlock': null, christmas: null });
  await root.ref(P('inv', 'OK')).set({ l: 5, at: old(), dm: 'main', dk: 'l' });
  await root.ref(P('tree', 'main')).set({ l: 10 });
  await expect('트리: 내 재료 읽기', 'allow', () => ok.ref(P('inv', 'OK')).get());
  await expect('트리: 남의 재료 읽기', 'deny', () => other.ref(P('inv', 'OK')).get());
  await expect('트리: 승인된 사람이 맵 합계 읽기', 'allow', () => other.ref(P('tree', 'main')).get());
  await expect('트리: 승인 안 된 사람이 맵 합계 읽기', 'deny', () => pend.ref(P('tree', 'main')).get());
  await expect('트리: 시즌 노드 통째로 쓰기', 'deny', () => admin.ref(P()).set({ x: 1 }));
  await expect('트리: 관리자가 재료 칸 정리', 'allow', () => admin.ref(P('inv', 'ADMIN')).remove());
  await expect('트리: 일반 사용자가 맵 합계 지우기', 'deny', () => ok.ref(P('tree', 'main')).remove());
  if (inSeason) {
    await expect('트리 획득: 한 칸 +1 · 서버 시각', 'allow', () => ok.ref().update({ [P('inv', 'OK', 'b')]: inc(1), [P('inv', 'OK', 'at')]: SV }));
    await expect('트리 획득: 간격 안에 또', 'deny', () => ok.ref().update({ [P('inv', 'OK', 'r')]: inc(1), [P('inv', 'OK', 'at')]: SV }));
    await root.ref(P('inv', 'OK', 'at')).set(old());
    await expect('트리 획득: 한 번에 2개', 'deny', () => ok.ref().update({ [P('inv', 'OK', 'r')]: inc(2), [P('inv', 'OK', 'at')]: SV }));
    await expect('트리 획득: 남의 칸', 'deny', () => other.ref().update({ [P('inv', 'OK', 'r')]: inc(1), [P('inv', 'OK', 'at')]: SV }));
    await expect('트리 획득: 승인 안 된 사람', 'deny', () => pend.ref().update({ [P('inv', 'PEND', 'r')]: inc(1), [P('inv', 'PEND', 'at')]: SV }));
    await root.ref(P('inv', 'OK')).set({ l: 5, at: old(), dm: 'main', dk: 'l' });
    const put = (n, op, extra = {}) => ({
      [P('inv', 'OK', 'l')]: inc(-n), [P('inv', 'OK', 'dm')]: 'main', [P('inv', 'OK', 'dk')]: 'l', [P('tree', 'main', 'l')]: inc(n),
      [P('contrib', 'main', 'OK', 'n')]: '승인됨', [P('contrib', 'main', 'OK', 'l')]: inc(n), [P('contrib', 'main', 'OK', 't')]: inc(n), [P('contrib', 'main', 'OK', 'o')]: op, [P('contrib', 'main', 'OK', 'at')]: SV, ...extra,
    });
    const drop = (...frags) => (u) => Object.fromEntries(Object.entries(u).filter(([k]) => !frags.some((f) => k.includes(f))));
    await expect('트리 넣기: 세 곳이 한 쓰기에서 맞음', 'allow', () => ok.ref().update(put(2, 'op1')));
    await expect('트리 넣기: 같은 작업 번호로 다시', 'deny', () => ok.ref().update(put(1, 'op1')));
    await expect('트리 넣기: 맵 합계를 빼고', 'deny', () => ok.ref().update(drop('/tree/')(put(1, 'op2'))));
    await expect('트리 넣기: 내 재료를 안 줄이고', 'deny', () => ok.ref().update({ ...drop('/inv/')(put(1, 'op2')), [P('inv', 'OK', 'dm')]: 'main' }));
    await expect('트리 넣기: 가진 것보다 많이', 'deny', () => ok.ref().update(put(4, 'op2')));
    await expect('트리 넣기: 남의 닉네임으로', 'deny', () => ok.ref().update(put(1, 'op2', { [P('contrib', 'main', 'OK', 'n')]: '남' })));
    await expect('트리 넣기: 합계를 더 크게', 'deny', () => ok.ref().update(put(1, 'op2', { [P('tree', 'main', 'l')]: inc(9) })));
    await expect('트리 넣기: 다음 작업', 'allow', () => ok.ref().update(put(1, 'op2')));
    await expect('트리: 일반 사용자가 내 기여 기록 지우기 (탈퇴 아님)', 'deny', () => ok.ref(P('contrib', 'main', 'OK')).remove());
  }
  await root.ref().update({ 'users/OTHER': profile('other', '다른이'), [P('inv', 'OTHER')]: { l: 1, at: old(), dm: 'main', dk: 'l' }, [P('contrib', 'main', 'OTHER')]: { n: '다른이', l: 1, t: 1, o: 'x', at: old() } });
  await expect('트리: 탈퇴 때 내 재료·기여 기록 삭제', 'allow', () => other.ref().update({ 'users/OTHER': null, 'approved/OTHER': null, [P('inv', 'OTHER')]: null, [P('contrib', 'main', 'OTHER')]: null }));
  const leftover = (await root.ref(P('inv', 'OTHER')).get()).exists() || (await root.ref(P('contrib', 'main', 'OTHER')).get()).exists();
  if (leftover) { fail++; console.log('  ✖ 탈퇴 뒤 크리스마스 기록이 남아 있음'); } else pass++;
  if (!inSeason) console.log('  (크리스마스 시즌 밖이라 획득·넣기 시험은 건너뜀)');
  await root.ref().update({ christmas: null, 'users/OK': null, 'approved/OTHER': null });
}

// ---- 코인 주기 (2026-12-17, shared/give.ts 머리말) ----
{
  const { GIVE_DAY_CAP, giveDay } = await import('../src/shared/give.ts');
  const { ServerValue: SVL } = await import('firebase-admin/database');
  const SV = { '.sv': 'timestamp' }, inc = (n) => SVL.increment(n), day = giveDay(Date.now());
  const person = (nick) => ({ id: nick, nick, avatar: 'm-1', losses: 0, createdAt: 1 });
  const reset = (gv = null) => root.ref().update({ 'users/OK': { ...person('승인됨'), gv }, 'users/OTHER': person('다른이'), 'approved/OTHER': true, 'wallet/OK': { c: 900000, e: 900000 }, 'wallet/OTHER': { c: 50, e: 70 }, give: null });
  // k 로 OTHER 에게 n 을 준다. was: 오늘 이미 준 합계. over 로 한두 칸을 바꿔 본다 (undefined 면 그 칸을 뺀다)
  const give = (k, n, was = 0, over = {}) => Object.fromEntries(Object.entries({
    'wallet/OK/c': inc(-n), [`give/OTHER/${k}`]: { f: 'OK', n: '승인됨', a: n, at: SV }, 'users/OK/gv': { d: day, s: was + n, k },
    [`logs/chat/${k}`]: { u: 'OK', n: '승인됨', c: 'gv', to: 'OTHER', toNick: '다른이', a: n, t: 'x', ts: SV }, ...over,
  }).filter(([, v]) => v !== undefined));
  const val = async (p) => (await root.ref(p).get()).val();
  const same = (name, got, want) => { if (got === want) pass++; else { fail++; console.log(`  ✖ ${name}: ${got} (기대 ${want})`); } };
  await root.ref('logs/chat').remove();
  await reset();
  await expect('코인 주기: 지갑·줄·합계·기록이 맞음', 'allow', () => ok.ref().update(give('g1', 10000)));
  same('코인 주기: 준 사람의 코인', await val('wallet/OK/c'), 890000); same('코인 주기: 준 사람의 누적 획득은 그대로', await val('wallet/OK/e'), 900000);
  await expect('코인 주기: 이어서 또', 'allow', () => ok.ref().update(give('g2', 100, 10000)));
  await expect('코인 주기: 100코인보다 적게', 'deny', () => ok.ref().update(give('g3', 99, 10100)));
  await expect('코인 주기: 소수', 'deny', () => ok.ref().update(give('g3', 100.5, 10100)));
  await expect('코인 주기: 음수 (뺏기)', 'deny', () => ok.ref().update(give('g3', -5000, 10100)));
  await expect('코인 주기: 내 지갑은 그대로 두고', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'wallet/OK/c': undefined })));
  await expect('코인 주기: 내 지갑에서 덜 빼고', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'wallet/OK/c': inc(-100) })));
  await expect('코인 주기: 오늘 합계를 안 올리고', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'users/OK/gv': undefined })));
  await expect('코인 주기: 오늘 합계를 덜 올리고', 'deny', () => ok.ref().update(give('g3', 500, 10000)));
  await expect('코인 주기: 관리자 기록 없이', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'logs/chat/g3': undefined })));
  await expect('코인 주기: 관리자 기록의 금액을 다르게', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'logs/chat/g3': { u: 'OK', n: '승인됨', c: 'gv', to: 'OTHER', toNick: '다른이', a: 1, t: 'x', ts: SV } })));
  await expect('코인 주기: 준 사람을 남으로 적기', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'give/OTHER/g3': { f: 'ADMIN', n: '관리자', a: 500, at: SV } })));
  await expect('코인 주기: 없는 사람에게', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'give/OTHER/g3': undefined, 'give/NOBODY/g3': { f: 'OK', n: '승인됨', a: 500, at: SV }, 'logs/chat/g3': { u: 'OK', n: '승인됨', c: 'gv', to: 'NOBODY', toNick: 'x', a: 500, t: 'x', ts: SV } })));
  await expect('코인 주기: 나에게', 'deny', () => ok.ref().update(give('g3', 500, 10100, { 'give/OTHER/g3': undefined, 'give/OK/g3': { f: 'OK', n: '승인됨', a: 500, at: SV }, 'logs/chat/g3': { u: 'OK', n: '승인됨', c: 'gv', to: 'OK', toNick: 'x', a: 500, t: 'x', ts: SV } })));
  await expect('코인 주기: 준 뒤에 금액 고치기', 'deny', () => ok.ref('give/OTHER/g1/a').set(1));
  await expect('코인 주기: 준 뒤에 되돌리기', 'deny', () => ok.ref().update({ 'wallet/OK/c': inc(10000), 'wallet/OK/e': inc(10000), 'give/OTHER/g1': null }));
  await expect('코인 주기: 승인 안 된 사람이', 'deny', () => pend.ref().update({ 'give/OTHER/g3': { f: 'PEND', n: 'x', a: 500, at: SV } }));
  await expect('코인 주기: 남에게 온 줄 읽기', 'deny', () => ok.ref('give/OTHER').get());
  await expect('코인 받기: 금액을 부풀려서', 'deny', () => other.ref().update({ 'wallet/OTHER/c': inc(20000), 'wallet/OTHER/e': inc(20000), 'give/OTHER/g1': null }));
  await expect('코인 받기: 지갑은 그대로 두고 줄만 지우기', 'deny', () => other.ref('give/OTHER/g1').remove());
  await expect('코인 받기: 정확한 금액', 'allow', () => other.ref().update({ 'wallet/OTHER/c': inc(10000), 'wallet/OTHER/e': inc(10000), 'give/OTHER/g1': null }));
  await expect('코인 받기: 이미 받은 줄로 또', 'deny', () => other.ref().update({ 'wallet/OTHER/c': inc(10000), 'wallet/OTHER/e': inc(10000), 'give/OTHER/g1': null }));
  await expect('코인 받기: 마지막 한 줄', 'allow', () => other.ref().update({ 'wallet/OTHER/c': inc(100), 'wallet/OTHER/e': inc(100), 'give/OTHER/g2': null }));
  same('코인 받기: 받은 사람의 코인', await val('wallet/OTHER/c'), 10150);
  await reset({ d: day, s: GIVE_DAY_CAP - 1000, k: 'x' });
  await expect('코인 주기: 하루 한도를 넘게', 'deny', () => ok.ref().update(give('h1', 1001, GIVE_DAY_CAP - 1000)));
  await expect('코인 주기: 합계를 0 부터 다시 세며', 'deny', () => ok.ref().update(give('h1', 1001)));
  await expect('코인 주기: 하루 한도까지 딱', 'allow', () => ok.ref().update(give('h1', 1000, GIVE_DAY_CAP - 1000)));
  await expect('코인 주기: 한도가 찬 뒤', 'deny', () => ok.ref().update(give('h2', 100, GIVE_DAY_CAP)));
  await reset({ d: day - 86400000, s: GIVE_DAY_CAP, k: 'x' });
  await expect('코인 주기: 날짜를 내일로 적기', 'deny', () => ok.ref().update(give('i1', 500, 0, { 'users/OK/gv': { d: day + 86400000, s: 500, k: 'i1' } })));
  await expect('코인 주기: 어제 한도를 다 쓴 사람이 오늘', 'allow', () => ok.ref().update(give('i1', 500)));
  await root.ref().update({ 'wallet/OTHER': null });
  await expect('코인 받기: 지갑이 아직 없는 사람', 'allow', () => other.ref().update({ 'wallet/OTHER/c': inc(500), 'wallet/OTHER/e': inc(500), 'give/OTHER/i1': null }));
  await root.ref('wallet/OK/c').set(300);
  await expect('코인 주기: 가진 것보다 많이', 'deny', () => ok.ref().update(give('i2', 301, 500)));
  await expect('코인 주기: 가진 것 전부', 'allow', () => ok.ref().update(give('i2', 300, 500)));
  await expect('코인 주기: 탈퇴가 아닌데 온 줄을 통째로 지우기', 'deny', () => other.ref('give/OTHER').remove());
  await expect('코인 주기: 탈퇴 때 온 줄도 같이 지우기', 'allow', () => other.ref().update({ 'users/OTHER': null, 'approved/OTHER': null, 'wallet/OTHER': null, 'give/OTHER': null }));
  await root.ref().update({ give: null, 'users/OK': null, 'users/OTHER': null, 'approved/OTHER': null, 'wallet/OK': null, 'wallet/OTHER': null, 'logs/chat': null });
}

// ---------- 경마공원 (race. 2026-12-21 에 서버 도우미로 옮겼다) ----------
// 마권 사기·결과·환급은 서버 도우미가 한다(tests/worker.test.mjs). 화면은 결과·내 마권·내 장부를 읽기만 한다. 미리 올려 두던 숨은 결과표는 없다.
// 지갑의 kd·kb·kt(그 경주에 산 금액)는 서버 도우미가 적고 화면은 그대로 두거나 지우기만, 옛 환급 표시 kn·kr 도 같다
{
  const TS = ServerValue.TIMESTAMP, N = 4987000;
  await setNow('2026-11-14 19:01:00');
  await root.ref().update({
    'approved/OK': true, 'approved/OTHER': true, 'config/hoursBlock': null, 'wallet/OK': { c: 50000, e: 50000, sp: 300, b: 'derby', kd: String(N), kb: '00', kt: 300, kn: String(N - 1), kr: '00' },
    'players/OK': { ...presence, m: 'race-park' }, 'config/raceHours': { on: true, d: { 6: { s: 0, e: 1440 } } },
    [`race/t/${N}/OK/00`]: { t: 'W', s1: '0', a: 300, od: 25 }, [`race/u/OK/${N}`]: { i: true, s: 300, c: 1 },
    [`race/x/${N - 1}`]: { at: 5, o: '000000000000000000000001012n', a: '0', b: '1', c: '2', e: 'n' },
  });
  await expect('경마: 결과 읽기', 'allow', () => other.ref(`race/x/${N - 1}`).get());
  await expect('경마: 내 마권 읽기', 'allow', () => ok.ref(`race/t/${N}/OK`).get());
  await expect('경마: 남의 마권 읽기', 'deny', () => other.ref(`race/t/${N}/OK`).get());
  await expect('경마: 그 경주의 마권 전체 읽기', 'deny', () => ok.ref(`race/t/${N}`).get());
  await expect('경마: 관리자가 남의 마권 읽기', 'allow', () => admin.ref(`race/t/${N}/OK`).get());
  await expect('경마: 내 장부 읽기', 'allow', () => ok.ref('race/u/OK').get());
  await expect('경마: 받을 것이 남은 내 경주 찾기 (색인 i)', 'allow', () => ok.ref('race/u/OK').orderByChild('i').equalTo(true).get());
  await expect('경마: 남의 장부 읽기', 'deny', () => other.ref('race/u/OK').get());
  await expect('경마: 옛 방식으로 마권 사기 (마권 + 장부 + 지갑)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 49900, 'wallet/OK/sp': 400, 'wallet/OK/b': 'derby', 'wallet/OK/kd': String(N), 'wallet/OK/kb': '01', 'wallet/OK/kt': 400, [`race/t/${N}/OK/01`]: { t: 'W', s1: '1', a: 100, od: 40 }, [`race/u/OK/${N}/i`]: true, [`race/u/OK/${N}/s`]: 400, [`race/u/OK/${N}/c`]: 2 }));
  await expect('경마: 마권만 적기', 'deny', () => ok.ref(`race/t/${N}/OK/01`).set({ t: 'W', s1: '1', a: 100, od: 9300 }));
  await expect('경마: 마권의 배당 고치기', 'deny', () => ok.ref(`race/t/${N}/OK/00/od`).set(9300));
  await expect('경마: 결과 뽑기 쓰기', 'deny', () => ok.ref(`race/x/${N}/at`).set(TS));
  await expect('경마: 결과 적기', 'deny', () => ok.ref(`race/x/${N}`).set({ at: 5, o: '000000000000000000000001012n', a: '0', b: '1', c: '2', e: 'n' }));
  await expect('경마: 결과 고치기', 'deny', () => ok.ref(`race/x/${N - 1}/a`).set('7'));
  await expect('경마: 옛 방식으로 환급 받기 (영수증 + 지갑)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 50750, 'wallet/OK/e': 50750, 'wallet/OK/kn': String(N), 'wallet/OK/kr': '00', [`race/u/OK/${N}/00`]: true }));
  await expect('경마: 영수증만 적기', 'deny', () => ok.ref(`race/u/OK/${N}/00`).set(true));
  await expect('경마: 장부의 표시 내리기', 'deny', () => ok.ref(`race/u/OK/${N}/i`).remove());
  await expect('경마: 숨은 결과표 자리 읽기', 'deny', () => ok.ref(`raceSecret/${N}`).get());
  await expect('경마: 옛 묻기 자리 쓰기', 'deny', () => ok.ref(`race/q/${N}/1`).set(null));
  await expect('경마: 옛 범위 자리 읽기', 'deny', () => ok.ref('race/cover').get());
  // 지갑의 경마 칸
  await expect('경마 칸이 있는 지갑: 보통 획득', 'allow', () => ok.ref().update({ 'wallet/OK/c': 50010, 'wallet/OK/e': 50010 }));
  await expect('경마 칸이 있는 지갑: 통째로 다시 쓰기 (칸은 그대로)', 'allow', async () => { const w = (await root.ref('wallet/OK').get()).val(); return ok.ref('wallet/OK').set({ ...w, c: w.c + 5, e: w.e + 5 }); });
  await expect('경마 칸: 산 금액 줄이기', 'deny', () => ok.ref('wallet/OK/kt').set(0));
  await expect('경마 칸: 경주 바꾸기', 'deny', () => ok.ref().update({ 'wallet/OK/kd': String(N + 1), 'wallet/OK/kb': '00', 'wallet/OK/kt': 0 }));
  await expect('경마 칸: 환급 표시를 바꾸며 받기', 'deny', () => ok.ref().update({ 'wallet/OK/c': 55015, 'wallet/OK/e': 55015, 'wallet/OK/kn': String(N), 'wallet/OK/kr': '00' }));
  await expect('옛 표시로 코인 쓰기 (b=derby)', 'deny', () => ok.ref().update({ 'wallet/OK/c': 49015, 'wallet/OK/sp': 1300 }));
  await expect('경마 칸: 지우기', 'allow', () => ok.ref().update({ 'wallet/OK/kd': null, 'wallet/OK/kb': null, 'wallet/OK/kt': null, 'wallet/OK/kn': null, 'wallet/OK/kr': null }));
  await expect('경마 칸: 지운 뒤 새로 만들기', 'deny', () => ok.ref('wallet/OK/kt').set(100));
  // 이용 시간 차단 중에는 다른 경로처럼 읽지 못한다 (전에는 경마만 예외였다)
  await root.ref('config/hoursBlock').set(true);
  await setNow('2026-11-16 14:00:00');
  await expect('경마: 차단 시간에 결과 읽기', 'deny', () => other.ref(`race/x/${N - 1}`).get());
  await expect('경마: 차단 시간에 관리자가 읽기', 'allow', () => admin.ref(`race/x/${N - 1}`).get());
  await root.ref().update({ race: null, 'config/hoursBlock': null, 'config/raceHours': null, 'wallet/OK': null, 'players/OK': null, 'approved/OTHER': null });
}

// ---- 한 마리에 느는 점수의 한도 (2026-12-21, v101: 신화 10,000 × 낚시 2배 = 20,000. 전에는 2,000) ----
{
  await setNow('2026-11-15 12:00:00');
  const SV = { '.sv': 'timestamp' };
  for (const [kind, path] of [['낚시 주간', 'fish/week/W1/OK'], ['낚시 대회', 'fish/contest/C1/OK'], ['채집 주간', 'bug/week/W1/OK']]) {
    await root.ref(path).set(null);
    await expect(`${kind}: 한 마리에 20,001점`, 'deny', () => ok.ref(path).set({ n: '시험', p: 20001, c: 1, at: SV }));
    await expect(`${kind}: 한 마리에 20,000점 (신화 2배)`, 'allow', () => ok.ref(path).set({ n: '시험', p: 20000, c: 1, at: SV }));
    await root.ref(path).set({ n: '시험', p: 500, c: 3, at: Date.now() - 60000 });
    await expect(`${kind}: 쌓인 점수에 10,000점 더하기 (신화)`, 'allow', () => ok.ref(path).set({ n: '시험', p: 10500, c: 4, at: SV }));
    await root.ref(path).set({ n: '시험', p: 500, c: 3, at: Date.now() - 60000 });
    await expect(`${kind}: 쌓인 점수에 20,001점 더하기`, 'deny', () => ok.ref(path).set({ n: '시험', p: 20501, c: 4, at: SV }));
  }
  await root.ref().update({ 'fish/week/W1': null, 'fish/contest/C1': null, 'bug/week/W1': null });
}

// ---- 생일 (2026-12-28, v113): 등록은 서버 도우미만 한다. 화면은 제 생일도 적거나 바꾸거나 지우지 못한다. 파티 자리는 읽기만, 촛불을 끄기 전의 축하 글은 아무도 못 읽는다 ----
{
  const TS = ServerValue.TIMESTAMP;
  await setNow('2026-11-15 12:00:00');
  await root.ref().update({ 'approved/OK': true, 'approved/OTHER': true, 'users/OK': profile('ok', '승인됨'), 'srv/pub/bday/OK': { n: '승인됨', d: 20700, c: 1 }, 'srv/bday/OK/OTHER': { n: '다른이', t: '축하해요', at: 1 } });
  await expect('생일: 등록하기 전에 화면이 직접 적기', 'deny', () => ok.ref('users/OK/bday').set({ md: '0508' }));
  await expect('생일: 등록하기 전에 날짜 칸만 적기', 'deny', () => ok.ref('users/OK/bday/md').set('0508'));
  await expect('생일: 등록하기 전에 파티 날만 적기', 'deny', () => ok.ref('users/OK/bday/d').set(1));
  await expect('생일: 등록하지 않은 사람의 보통 프로필 쓰기', 'allow', () => ok.ref('users/OK').update({ lastLoginAt: TS }));
  await expect('생일: 가입하면서 끼워 넣기', 'deny', () => other.ref('users/OTHER').set({ ...profile('other', '새사람'), bday: { md: '0508' } }));
  await root.ref('users/OK/bday').set({ md: '0508', d: 20700 });
  await expect('생일: 다른 날로 바꾸기', 'deny', () => ok.ref('users/OK/bday/md').set('0509'));
  await expect('생일: 지우기', 'deny', () => ok.ref('users/OK/bday').remove());
  await expect('생일: 날짜 칸만 지우기', 'deny', () => ok.ref('users/OK/bday/md').remove());
  await expect('생일: 마지막 파티 날 지우기 (다시 열려고)', 'deny', () => ok.ref('users/OK/bday/d').remove());
  await expect('생일: 프로필을 통째로 다시 쓰며 빼기', 'deny', () => ok.ref('users/OK').set(profile('ok', '승인됨')));
  await expect('생일: 프로필을 통째로 다시 쓰며 바꾸기', 'deny', () => ok.ref('users/OK').set({ ...profile('ok', '승인됨'), bday: { md: '0301', d: 20700 } }));
  await expect('생일: 프로필을 통째로 다시 쓰되 그대로', 'allow', () => ok.ref('users/OK').set({ ...profile('ok', '승인됨'), bday: { md: '0508', d: 20700 } }));
  await expect('생일: 등록한 사람의 위치 저장', 'allow', () => ok.ref('users/OK/lastPos').set({ x: 3, y: 4, d: 0 }));
  await expect('생일: 등록한 사람의 닉네임 변경', 'allow', () => ok.ref('users/OK/nick').set('승인됨'));
  await expect('생일: 본인이 읽기', 'allow', () => ok.ref('users/OK/bday').get());
  await expect('생일: 남이 읽기', 'deny', () => other.ref('users/OK/bday').get());
  await expect('생일: 관리자가 읽기', 'allow', () => admin.ref('users/OK/bday').get());
  await root.ref('srv/pub/bdayList/OK').set('0508');
  await expect('생일 공개: 승인된 사람이 읽기', 'allow', () => other.ref('srv/pub/bdayList').get());
  await expect('생일 공개: 승인 전에 읽기', 'deny', () => pend.ref('srv/pub/bdayList').get());
  await expect('생일 공개: 화면이 직접 끄기', 'deny', () => ok.ref('srv/pub/bdayList/OK').remove());
  await expect('생일 공개: 남의 생일을 화면이 적기', 'deny', () => ok.ref('srv/pub/bdayList/OTHER').set('0101'));
  await expect('생일 파티: 승인된 사람이 읽기', 'allow', () => other.ref('srv/pub/bday').get());
  await expect('생일 파티: 승인 전에 읽기', 'deny', () => pend.ref('srv/pub/bday').get());
  await expect('생일 파티: 내 파티를 화면이 열기', 'deny', () => other.ref('srv/pub/bday/OTHER').set({ n: '새사람', d: 20700, c: 0 }));
  await expect('생일 파티: 촛불을 화면이 끄기', 'deny', () => ok.ref('srv/pub/bday/OK/b').set(TS));
  await expect('축하 글: 촛불을 끄기 전에 본인이 읽기', 'deny', () => ok.ref('srv/bday/OK').get());
  await expect('축하 글: 촛불을 끄기 전에 쓴 사람이 읽기', 'deny', () => other.ref('srv/bday/OK/OTHER').get());
  await expect('축하 글: 화면이 직접 적기', 'deny', () => other.ref('srv/bday/OK/OTHER').set({ n: '다른이', t: '고침', at: 2 }));
  await expect('생일: 파티를 찾아본 날 읽기', 'deny', () => ok.ref('ops/bday').get());
  const kept = (await root.ref('users/OK').get()).val(), old = (await root.ref().get()).val();
  await root.ref().update({ 'ids/ok': 'OK', 'nicknames/승인됨': 'OK', 'signups/OK': { name: '김승인', reason: '친구 소개', at: 1 } });
  await expect('생일: 등록한 사람의 탈퇴 (프로필을 통째로 지우기)', 'allow', () => ok.ref().update({ 'users/OK': null, 'ids/ok': null, 'nicknames/승인됨': null, 'signups/OK': null, 'approved/OK': null }));
  await root.ref().update({ 'users/OK': kept, 'ids/ok': old.ids?.ok ?? null, 'nicknames/승인됨': old.nicknames?.['승인됨'] ?? null, 'signups/OK': old.signups?.OK ?? null, 'approved/OK': true });
  await root.ref().update({ srv: null, 'users/OK/bday': null, 'approved/OTHER': null });
}

console.log(`규칙 시험: 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
