import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planKick, kickFlight, flight, kickUpdate, kickBlock, inWaveReach, kickWaveTargets, waveDir, waveFlight, kickLanded, kickDashSlide, kickSlide, kickEmoteMatches, kickLean, kickFlames,
  KICK_EMOTE, KICK_BIND_MS, KICK_NO_TARGET, KICK_SPEND_POINTS, KICK_TRAVEL_MAX, KICK_PUSH_MAX, KICK_WAVE_MAX, KICK_WAVE_PUSH, KICK_FLAME_MS, KICK_LEAN_PX, KICK_FLAME_BLOBS,
} from '../src/shared/flyingkick.ts';

// 가로 한 줄(y=0). 문자: . 빈 칸, E 상대, # 벽·점유, S 건드릴 수 없는 사람(막힘으로 취급)
const row = (s) => (x, y) => {
  if (y !== 0 || x < 0 || x >= s.length) return 'blocked';
  const c = s[x];
  return c === '.' ? 'open' : c === 'E' ? 'enemy' : 'blocked';
};
// 날아가는 길 (받는 쪽): h 빈 의자, 나머지는 위와 같다 (사람도 막힘)
const way = (s) => (x, y) => { const t = row(s)(x, y); return t === 'open' ? 'open' : y === 0 && s[x] === 'h' ? 'seat' : 'blocked'; };

test('상대 바로 앞에서 멈추고 달린 칸 수만큼만 움직인다', () => {
  const p = planKick(0, 0, 1, 0, row('@..E......'));
  assert.equal(p.outcome, 'hit');
  assert.equal(p.travel, 2);
  assert.deepEqual(p.target, [3, 0]);
});

test('3칸 안 첫 상대 뒤의 사람은 건드리지 않는다', () => {
  const p = planKick(0, 0, 1, 0, row('@.E.E.....'));
  assert.deepEqual(p.target, [2, 0]);
  assert.equal(p.travel, 1);
});

test('달린 끝(3칸) 바로 다음 칸의 상대는 맞고, 그 너머는 빗나간다', () => {
  assert.equal(planKick(0, 0, 1, 0, row('@...E.....')).outcome, 'hit');
  const far = planKick(0, 0, 1, 0, row('@....E....'));
  assert.equal(far.outcome, 'miss');
  assert.equal(far.travel, KICK_TRAVEL_MAX);
  assert.equal(far.target, null);
});

test('아무도 못 만나면 빗나감: 벽 앞까지 달린다', () => {
  assert.equal(planKick(0, 0, 1, 0, row('@.........')).outcome, 'miss');
  const wall = planKick(0, 0, 1, 0, row('@.#.......'));
  assert.equal(wall.outcome, 'miss');
  assert.equal(wall.travel, 1);
});

test('바로 앞이 막혔으면 발동하지 않는다 (포인트도 안 낸다)', () => {
  const p = planKick(0, 0, 1, 0, row('@#........'));
  assert.equal(p.outcome, 'blocked');
  assert.equal(p.travel, 0);
});

test('붙어 있는 상대는 달리지 않아도 맞는다', () => {
  const p = planKick(0, 0, 1, 0, row('@E........'));
  assert.equal(p.outcome, 'hit');
  assert.equal(p.travel, 0);
});

test('건드릴 수 없는 사람이 막고 있으면 그 앞에서 멈추고 밀지 않는다', () => {
  const p = planKick(0, 0, 1, 0, row('@.S.E.....'));
  assert.equal(p.outcome, 'miss');
  assert.equal(p.travel, 1);
  assert.equal(p.target, null);
});

test('세로 방향도 같다', () => {
  const probe = (x, y) => (x !== 0 || y < 0 || y > 9 ? 'blocked' : y === 2 ? 'enemy' : 'open');
  const p = planKick(0, 0, 0, 1, probe);
  assert.equal(p.outcome, 'hit');
  assert.equal(p.travel, 1);
});

test('못 나가는 상태: 스턴·마피아 회의·이동 중·맵 이동 중·입력 잠김·이동 금지는 말없이, 카지노·벽돌집은 따로 알린다', () => {
  const free = { inputEnabled: true, switching: false, moving: false, locked: false, stunned: false, mafiaFrozen: false, inRoom: false, homeSafe: false };
  assert.equal(kickBlock(free), null);
  for (const k of ['switching', 'moving', 'locked', 'stunned', 'mafiaFrozen']) assert.equal(kickBlock({ ...free, [k]: true }), 'busy', k);
  assert.equal(kickBlock({ ...free, inputEnabled: false }), 'busy');
  assert.equal(kickBlock({ ...free, inRoom: true, stunned: true }), 'room');
  assert.equal(kickBlock({ ...free, homeSafe: true }), 'home');
});

test('발동 쓰기: 5P 차감 + 표식 + 맞힌 사람과 충격파 대상의 이벤트가 한 묶음 (코인은 들지 않는다)', () => {
  const spend = (n) => ({ inc: n });
  const pay = { 'farms/me/fp': { inc: -5 } };
  assert.equal(KICK_SPEND_POINTS, 5);
  assert.deepEqual(kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', spend), {
    ...pay,
    'farms/me/k': { t: 'TS', u: 'T' },
    'players/T/push': { f: 'me', dx: 1, dy: 0, t: 'TS', k: 1 },
  });
  assert.deepEqual(kickUpdate('me', { uid: 'T', dx: 0, dy: 1 }, 'TS', spend, ['A', 'B']), {
    ...pay,
    'farms/me/k': { t: 'TS', u: 'T', w: { 0: 'A', 1: 'B' } },
    'players/T/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 1 },
    'players/A/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 2, p: 'T', i: '0' },
    'players/B/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 2, p: 'T', i: '1' },
  });
  // 2026-12-03 저장소 주인 결정: 지갑은 건드리지 않는다 (처음에는 어둠의 빠따 가격만큼의 코인도 같이 냈다). 빠따를 줄이는 것은 보내는 곳(net.ts)이 얹는다
  assert.equal(Object.keys(kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', spend, ['A'], 2)).some((k) => k.startsWith('wallet/')), false);
});

test('빠따를 같이 쓰는 발동: 맞힌 사람의 이벤트에만 종류(b)를 싣는다', () => {
  const spend = (n) => ({ inc: n });
  for (const bat of [1, 2]) {
    const upd = kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', spend, ['A'], bat);
    assert.deepEqual(upd['players/T/push'], { f: 'me', dx: 1, dy: 0, t: 'TS', k: 1, b: bat });
    assert.deepEqual(upd['players/A/push'], { f: 'me', dx: 1, dy: 0, t: 'TS', k: 2, p: 'T', i: '0' }, '충격파에는 빠따를 쓰지 않는다');
  }
  assert.equal('b' in kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', spend, [], 0)['players/T/push'], false, '빠따 없이 찬 발동에는 칸이 없다');
});

test('빗나간 발동의 쓰기 모양 (화면은 보내지 않는다. 규칙은 전처럼 받는다): 5P 와 표식만, 충격파·빠따는 싣지 않는다', () => {
  const spend = (n) => ({ inc: n });
  assert.deepEqual(kickUpdate('me', null, 'TS', spend, ['A'], 1), { 'farms/me/fp': { inc: -5 }, 'farms/me/k': { t: 'TS', u: KICK_NO_TARGET } });
});

test('충격파 대상은 맞은 사람·나·중복을 빼고 최대 6명만 싣는다', () => {
  const upd = kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', (n) => n, ['T', 'me', 'A', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.deepEqual(Object.values(upd['farms/me/k'].w), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.equal(KICK_WAVE_MAX, 6);
  assert.equal(Object.keys(upd).filter((k) => k.endsWith('/push')).length, 1 + KICK_WAVE_MAX);
});

test('충격파 범위: 맞은 칸 둘레 2칸 안, 가까운 사람부터', () => {
  assert.equal(inWaveReach(0, 0), false);
  assert.equal(inWaveReach(2, -2), true);
  assert.equal(inWaveReach(3, 0), false);
  const c = (uid, x, y) => ({ uid, x, y });
  assert.deepEqual(kickWaveTargets([5, 5], [c('far', 8, 5), c('b', 5, 7), c('a', 6, 5), c('self', 5, 5), c('c', 7, 7)]), ['a', 'b', 'c']);
  assert.equal(kickWaveTargets([5, 5], Array.from({ length: 12 }, (_, i) => c('u' + String(i).padStart(2, '0'), 4 + (i % 3), 4 + Math.floor(i / 3) % 2))).length, KICK_WAVE_MAX);
});

test('충격파는 맞은 칸에서 멀어지는 쪽으로 최대 2칸, 벽 앞에서 멈춘다', () => {
  assert.deepEqual(waveDir(2, 1, 1, 0), [1, 0]);
  assert.deepEqual(waveDir(-1, 2, 1, 0), [0, 1]);
  assert.deepEqual(waveDir(0, -2, 1, 0), [0, -1]);
  assert.deepEqual(waveDir(2, 2, 1, 0), [1, 0], '같으면 날라차기 방향의 축');
  assert.deepEqual(waveDir(-2, 2, 0, 1), [0, 1]);
  assert.equal(waveDir(0, 0, 1, 0), null);
  assert.deepEqual(waveFlight(0, 0, 1, 0, way('@.........')), { dist: KICK_WAVE_PUSH, seat: false });
  assert.deepEqual(waveFlight(0, 0, 1, 0, way('@.#.......')), { dist: 1, seat: false });
  assert.deepEqual(waveFlight(0, 0, 1, 0, way('@#........')), { dist: 0, seat: false });
  assert.deepEqual(waveFlight(0, 0, 1, 0, way('@.h.......')), { dist: 2, seat: true }, '두 칸 안의 빈 의자에 앉는다');
  assert.deepEqual(waveFlight(0, 0, 1, 0, way('@..h......')), { dist: 2, seat: false }, '두 칸 너머의 의자에는 못 닿는다');
});

test('맞은 사람이 정말 날아갔을 때만 충격파가 난다', () => {
  assert.equal(kickLanded([5, 5], 1, 0, 5, 5), false, '그 자리에 그대로 (갑옷으로 막힘)');
  assert.equal(kickLanded([5, 5], 1, 0, 6, 5), true);
  assert.equal(kickLanded([5, 5], 1, 0, 12, 5), true);
  assert.equal(kickLanded([5, 5], 1, 0, 13, 5), false, '7칸 밖');
  assert.equal(kickLanded([5, 5], 1, 0, 6, 6), false, '줄을 벗어남');
  assert.equal(kickLanded([5, 5], 0, -1, 5, 3), true);
});

test('남의 화면: 날라차기 달리기는 보던 방향 2~3칸만 미끄러진다', () => {
  assert.equal(kickDashSlide(0, 0, 3, 0, 2, 90), 270);
  assert.equal(kickDashSlide(5, 5, 5, 3, 3, 90), 180);
  assert.equal(kickDashSlide(0, 0, 1, 0, 2, 90), 0, '한 칸은 보통 걸음');
  assert.equal(kickDashSlide(0, 0, 4, 0, 2, 90), 0, '3칸 넘는 이동은 순간이동');
  assert.equal(kickDashSlide(0, 0, -3, 0, 2, 90), 0, '보던 방향이 아니면 다른 이동');
  assert.equal(kickDashSlide(0, 0, 2, 2, 2, 90), 0);
});

test('남의 화면: 맞은 칸에서 떠난 사람만 날아가는 모습을 그리고, 상관없는 여러 칸 이동은 그대로 건너뛴다', () => {
  const cue = { impact: [5, 5], dx: 1, dy: 0 };
  assert.equal(kickSlide([cue], 5, 5, 12, 5, 90), 630, '맞은 사람 7칸');
  assert.equal(kickSlide([cue], 5, 5, 8, 5, 90), 270);
  assert.equal(kickSlide([cue], 5, 5, 13, 5, 90), 0, '7칸 밖');
  assert.equal(kickSlide([cue], 5, 5, 5, 9, 90), 0, '맞은 칸에서 떠났어도 날라차기 방향이 아니면');
  assert.equal(kickSlide([cue], 9, 2, 9, 6, 90), 0, '맞은 칸과 상관없는 곳의 이동');
  assert.equal(kickSlide([], 5, 5, 12, 5, 90), 0, '날라차기를 하는 사람이 없으면 순간이동');
  assert.equal(kickSlide([cue], 7, 5, 9, 5, 90), 180, '충격파: 맞은 칸에서 멀어지는 쪽 2칸');
  assert.equal(kickSlide([cue], 7, 5, 5, 5, 90), 0, '충격파는 멀어지는 쪽으로만');
  assert.equal(kickSlide([cue], 7, 5, 10, 5, 90), 0, '충격파는 2칸까지');
  assert.equal(kickSlide([cue], 5, 7, 5, 9, 90), 180);
});

test('충격파는 이 발동의 동작(이모트 16)을 한 사람의 값 근처 시각일 때만 묶인다', () => {
  assert.equal(kickEmoteMatches({ t: KICK_EMOTE, at: 10_000 }, 10_500), true);
  assert.equal(kickEmoteMatches({ t: KICK_EMOTE, at: 10_000 }, 10_000 + KICK_BIND_MS + 1), false, '시각이 멀다 (지난 발동의 동작)');
  assert.equal(kickEmoteMatches({ t: 10, at: 10_000 }, 10_000), false, '다른 동작');
  assert.equal(kickEmoteMatches(null, 10_000), false);
  assert.equal(kickEmoteMatches({ t: KICK_EMOTE }, 10_000), false);
});

test('날라차기 그림: 몸이 앞으로 쏠렸다 돌아오고, 불꽃은 달리는 반대쪽으로 늘어서다 꺼진다', () => {
  const [lx, ly] = kickLean(KICK_FLAME_MS / 4, 2);
  assert.ok(lx > 0 && lx <= KICK_LEAN_PX && ly === 0, '오른쪽을 보면 오른쪽으로');
  assert.ok(kickLean(KICK_FLAME_MS / 4, 3)[1] < 0, '위를 보면 위로');
  assert.deepEqual(kickLean(KICK_FLAME_MS / 2, 2), [0, 0]);
  const f = kickFlames(100, 2);
  assert.equal(f.length, KICK_FLAME_BLOBS);
  assert.ok(f.every((b) => b.x < 0 && b.r >= 1 && b.a >= 0 && b.a <= 1), '오른쪽으로 달리면 불꽃은 모두 왼쪽에');
  assert.ok(f[5].x < f[0].x, '뒤로 갈수록 멀다');
  assert.ok(kickFlames(0, 0).every((b) => b.y < 0), '아래로 달리면 불꽃은 위쪽에');
  const late = kickFlames(KICK_FLAME_MS - 1, 2);
  assert.ok(late[0].r < f[0].r && late[0].a < f[0].a, '시간이 가면 작고 옅어진다');
  assert.deepEqual(kickFlames(KICK_FLAME_MS, 2), []);
  assert.deepEqual(kickFlames(-1, 2), []);
});

test('맞은 사람은 최대 7칸, 벽·점유 앞에서 멈춘다', () => {
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E' + '.'.repeat(12))), { dist: KICK_PUSH_MAX, seat: false });
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E..#......')), { dist: 2, seat: false });
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E#........')), { dist: 0, seat: false });
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E..E......')), { dist: 2, seat: false });
  assert.deepEqual(flight(0, 0, 1, 0, 3, way('E.........')), { dist: 3, seat: false });
});

test('날아가는 길에 빈 의자가 있으면 거기 앉아서 멈춘다 (첫 의자). 막힌 칸 너머의 의자에는 못 간다', () => {
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E...h.....')), { dist: 4, seat: true });
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('Eh........')), { dist: 1, seat: true }, '바로 뒤가 의자');
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E..hh.....')), { dist: 3, seat: true }, '이어진 벤치는 먼저 닿는 칸');
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E......h..')), { dist: 7, seat: true }, '일곱째 칸까지');
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E.......h.')), { dist: KICK_PUSH_MAX, seat: false }, '여덟째 칸은 안 닿는다');
  assert.deepEqual(kickFlight(0, 0, 1, 0, way('E..#h.....')), { dist: 2, seat: false });
  // 차는 쪽의 겨냥은 그대로다: 의자는 벽과 같다 (달리다가 앉지 않는다)
  assert.equal(planKick(0, 0, 1, 0, row('@h........')).outcome, 'blocked');
});

// ---- 저장소 주인이 정한 수정 (2026-12-01. PR #6 을 합치면서) ----
test('날라차기: 방어에 막히고, 마피아 게임에서는 구경꾼이 참가자를 차는 것만 막으며, 맞으면 누가 찼는지 알린다', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\r').join('');
  const net = read('../src/game/net.ts'), world = read('../src/game/world.ts');
  // 받는 쪽: 구경꾼이 찬 것이면 마피아 참가자는 무시하고, 방어가 살아 있으면 막고, 날아갔으면 알린다. 충격파도 같다
  for (const s of ['w.homeSafe() || w.duelSafe() || w.kickBarred(p.f, w.uid)) return;', "if (this.kickGuarded(who, '날라차기')) return;", '의 날라차기에 맞았다.', "if (!d || this.kickGuarded(pusher.st.n, '날라차기 충격파')) return;"]) assert.ok(net.includes(s), s);
  assert.equal(net.includes('철벽 갑옷·펫 방어도 뚫는다'), false, 'PR 의 처음 안(방어 무시)이 남아 있지 않다');
  // 보내는 쪽: 방어 중인 사람(빠따가 없을 때)·(내가 구경꾼이면) 마피아 참가자에게는 값을 내기 전에 그만둔다 (포인트·쿨타임을 쓰지 않는다)
  const kick = world.slice(world.indexOf('private async kick(): Promise<void> {'), world.indexOf('  // ---- 이모트 고정 ('));
  const pay = kick.indexOf('await this.net.kick('), cool = kick.indexOf('me.lastPushAt = now;');
  assert.ok(pay > 0 && cool > 0);
  for (const s of ['if (front && this.kickBarred(this.uid, front.uid)) {', "guardedOf(front.st, 'push', serverNow())", 'if (front && guarded && !bat) {']) {
    const at = kick.indexOf(s);
    assert.ok(at >= 0 && at < pay && at < cool, s);
  }
  assert.ok(kick.includes('!this.kickBarred(this.uid, o.uid)'), '구경꾼이 찬 충격파 대상에서도 마피아 참가자를 뺀다');
  // 2026-12-24 저장소 주인 결정: 참가자도 날라차기를 쓰고 맞는다 (길이 막혔을 때 밀고 나가게). 실제로 돌려 보는 것은 tests/stay.test.mjs 의 "마피아 게임 중의 날라차기"
  assert.equal(world.includes('마피아 게임 중에는 날라차기를 쓸 수 없습니다'), false, '참가자가 쓰는 것을 막는 갈래가 남아 있지 않다');
  assert.ok(world.includes("inMafia(uid: string = this.uid): boolean { const g = this.mafia.game; return !!g && g.st !== 'lobby' && this.mafia.isParticipant(uid); }"));
  assert.ok(world.includes('kickBarred(by: string, to: string): boolean { return this.inMafia(to) && !this.inMafia(by); }'));
});

// ---- 2026-12-03 저장소 주인 결정: 코인 없이 농사 포인트만 · 앞에 아무도 없으면 값 없이 달리기만 · 빠따 연동 ----
test('날라차기: 코인이 들지 않고, 앞에 찰 사람이 없으면 값 없이 달리기만 한다 (쿨타임은 돈다)', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\r').join('');
  const net = read('../src/game/net.ts'), world = read('../src/game/world.ts'), shop = read('../src/shared/shop.ts'), fk = read('../src/shared/flyingkick.ts'), shopui = read('../src/game/shopui.ts');
  const kick = world.slice(world.indexOf('private async kick(): Promise<void> {'), world.indexOf('  // ---- 이모트 고정 ('));
  const pay = kick.indexOf('await this.net.kick('), need = kick.indexOf('if (this.farm.points < KICK_SPEND_POINTS) {'), wall = kick.indexOf("if (plan.outcome === 'blocked') {");
  const none = kick.indexOf('if (!plan.target) { await this.kickMiss(plan, dx, dy, now); return; }');
  assert.ok(wall > 0 && wall < none, '앞이 막혀 있으면 달리지도 않는다');
  assert.ok(none > 0 && none < need && need < pay, '아무도 없으면 포인트를 보기 전에 갈라진다: 포인트가 없어도 달린다');
  assert.equal(kick.includes('찰 사람이 없습니다'), false, '알리고 마는 갈래가 남아 있지 않다');
  // 빗나간 달리기: 값을 내는 쓰기(net.kick)도 포인트 확인도 없고, 쿨타임은 돈다. 달리는 길은 맞혔을 때와 같은 함수다
  const miss = world.slice(world.indexOf('  private async kickMiss('), world.indexOf('  // 날라차기: 포인트·표식·이벤트를'));
  assert.ok(miss.includes('this.me.lastPushAt = now;') && miss.includes('await this.kickDash(plan, dx, dy);') && miss.includes('finally { this.kicking = false; }'));
  assert.equal(/net\.kick|farm\.|wallet\./.test(miss), false, '빗나간 달리기는 아무것도 내지 않는다');
  const dash = world.slice(world.indexOf('  private async kickDash('), world.indexOf('  // 앞에 찰 사람이 없을 때:'));
  assert.ok(dash.includes('this.net.emote(KICK_EMOTE);') && dash.includes('dur: HOOK_SLIDE_MS * travel'), '동작을 알리고 미끄러진다');
  assert.equal(/net\.kick|farm\.|wallet\./.test(dash), false);
  assert.ok(kick.includes('      await this.kickDash(plan, dx, dy);\n    } finally { this.kicking = false; }'), '맞혔을 때도 같은 길로 달린다');
  // 이동 수단으로 얻는 것이 없다: 달리기 키(STEP_MS / 2)가 날라차기의 달리기(HOOK_SLIDE_MS)보다 빠르거나 같다
  const cfg = read('../src/shared/config.ts');
  const stepMs = Number(/export const STEP_MS = (\d+);/.exec(cfg)?.[1]), slideMs = Number(/export const HOOK_SLIDE_MS = (\d+);/.exec(cfg)?.[1]);
  assert.ok(stepMs > 0 && slideMs > 0 && stepMs / 2 <= slideMs, `${stepMs / 2} ${slideMs}`);
  assert.ok(world.includes('this.input.running ? STEP_MS / 2 :'), '달리기 키의 걸음 시간');
  assert.equal(kick.includes('wallet.balance'), false, '코인을 보지 않는다');
  assert.equal(/kickCoinPrice|KICK_PAY_TAG/.test(world + net + shop + fk + shopui), false, '코인 값의 흔적이 없다');
  assert.equal(fk.includes('`wallet/'), false, '발동 쓰기가 지갑을 건드리지 않는다');
  // 찰 사람이 있어야 보낸다: 보내는 함수가 맞힌 사람 없이는 불리지 않는다
  assert.ok(kick.includes('if (!rp || !hit) return;'));
  assert.ok(net.includes('  kick(target: { uid: string; dx: number; dy: number }, wave: string[] = [], bat: BatKind = 0): Promise<boolean> {'));
});

test('날라차기: 방어 중인 사람은 빠따가 있으면 하나 써서 차고(어둠의 빠따가 먼저), 받는 쪽은 닿는 순간에 방어를 깬다', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\r').join('');
  const net = read('../src/game/net.ts'), world = read('../src/game/world.ts');
  const kick = world.slice(world.indexOf('private async kick(): Promise<void> {'), world.indexOf('  // ---- 이모트 고정 ('));
  // 보내는 쪽: 밀치기·장풍과 같은 고르기 (wallet.nextBat: 어둠의 빠따가 있으면 그것부터)
  assert.ok(kick.includes('const bat: BatKind = guarded ? this.wallet.nextBat() : 0;'));
  assert.ok(kick.includes('const paid = await this.net.kick(hit, wave, bat);'));
  assert.ok(kick.includes('if (bat) this.batReport(Promise.resolve(true), [{ rp, kind: bat }], HOOK_SLIDE_MS * plan.travel);'), '빠따 결과를 알린다 (달려가 닿은 뒤의 상대 모습으로)');
  assert.ok(kick.includes("!this.kickBarred(this.uid, o.uid) && !guardedOf(o.st, 'push', serverNow())"), '충격파 대상은 전처럼 방어 중인 사람을 뺀다 (빠따를 쓰지 않는다)');
  // 보내는 함수: 지갑의 빠따를 같은 쓰기에서 줄인다 (규칙이 b 가 붙은 이벤트마다 본다)
  const i = net.indexOf('\n  kick('), body = net.slice(i, net.indexOf('\n  }', i));
  assert.ok(i > 0 && body.includes('...kickUpdate(this.w.uid, target, serverTimestamp(), increment, wave, bat)') && body.includes("...this.batCost([{ uid: target.uid, kind: bat }], '날라차기')"));
  // 받는 쪽: 닿을 때까지 기다리기 → 방어 깨기 → 막힘 판정 → 날아가기. 못 닿으면 방어는 그대로다
  const lands = net.slice(net.indexOf('  private kickLands('), net.indexOf('  private kickWave('));
  const wait = lands.indexOf('window.setTimeout(() => this.kickLands(p, since), 50)'), brk = lands.indexOf('w.breakGuard(who, p.b === 2)'), grd = lands.indexOf("this.kickGuarded(who, '날라차기')"), fly = lands.indexOf('this.kickFling(');
  assert.ok(wait > 0 && wait < brk && brk < grd && grd < fly, `${wait} ${brk} ${grd} ${fly}`);
  // 어둠의 빠따: 이름을 숨긴다 (안내에 이름을 직접 쓰지 않는다)
  assert.ok(lands.includes('const who = p.b === 2 ? ANON : pusher.st.n;'));
  assert.equal(lands.includes('${pusher.st.n}'), false);
  // 규칙: 날라차기 이벤트의 빠따는 맞힌 사람(k=1)에게만
  const rules = JSON.parse(read('../database.rules.json')).rules;
  assert.ok(rules.players.$uid.push['.validate'].includes("(!newData.hasChild('k') || (!newData.hasChild('n') && (!newData.hasChild('b') || newData.child('k').val() == 1) && !newData.hasChild('r')"));
});
