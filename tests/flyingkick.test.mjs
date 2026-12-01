import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planKick, kickPushDistance, clearRun, kickUpdate, kickBlock, inWaveReach, kickWaveTargets, waveDir, waveDistance, kickLanded, kickDashSlide, kickSlide, kickEmoteMatches, kickLean, kickFlames,
  KICK_EMOTE, KICK_BIND_MS, KICK_NO_TARGET, KICK_SPEND_POINTS, KICK_TRAVEL_MAX, KICK_PUSH_MAX, KICK_WAVE_MAX, KICK_WAVE_PUSH, KICK_FLAME_MS, KICK_LEAN_PX, KICK_FLAME_BLOBS,
} from '../src/shared/flyingkick.ts';

// 가로 한 줄(y=0). 문자: . 빈 칸, E 상대, # 벽·점유, S 건드릴 수 없는 사람(막힘으로 취급)
const row = (s) => (x, y) => {
  if (y !== 0 || x < 0 || x >= s.length) return 'blocked';
  const c = s[x];
  return c === '.' ? 'open' : c === 'E' ? 'enemy' : 'blocked';
};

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

test('발동 쓰기: 5P·코인 차감 + 표식 + 맞힌 사람과 충격파 대상의 이벤트가 한 묶음', () => {
  const spend = (n) => ({ inc: n });
  const pay = { 'farms/me/fp': { inc: -5 }, 'wallet/me/c': { inc: -3000 }, 'wallet/me/sp': { inc: 3000 }, 'wallet/me/b': 'kick', 'wallet/me/gt': null };
  assert.equal(KICK_SPEND_POINTS, 5);
  assert.deepEqual(kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', spend, 3000), {
    ...pay,
    'farms/me/k': { t: 'TS', u: 'T' },
    'players/T/push': { f: 'me', dx: 1, dy: 0, t: 'TS', k: 1 },
  });
  assert.deepEqual(kickUpdate('me', { uid: 'T', dx: 0, dy: 1 }, 'TS', spend, 3000, ['A', 'B']), {
    ...pay,
    'farms/me/k': { t: 'TS', u: 'T', w: { 0: 'A', 1: 'B' } },
    'players/T/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 1 },
    'players/A/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 2, p: 'T', i: '0' },
    'players/B/push': { f: 'me', dx: 0, dy: 1, t: 'TS', k: 2, p: 'T', i: '1' },
  });
});

test('빗나간 발동도 값을 내고, 충격파는 싣지 않는다', () => {
  const spend = (n) => ({ inc: n });
  assert.deepEqual(kickUpdate('me', null, 'TS', spend, 3000, ['A']), {
    'farms/me/fp': { inc: -5 }, 'farms/me/k': { t: 'TS', u: KICK_NO_TARGET },
    'wallet/me/c': { inc: -3000 }, 'wallet/me/sp': { inc: 3000 }, 'wallet/me/b': 'kick', 'wallet/me/gt': null,
  });
});

test('충격파 대상은 맞은 사람·나·중복을 빼고 최대 6명만 싣는다', () => {
  const upd = kickUpdate('me', { uid: 'T', dx: 1, dy: 0 }, 'TS', (n) => n, 3000, ['T', 'me', 'A', 'A', 'B', 'C', 'D', 'E', 'F', 'G']);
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
  assert.equal(waveDistance(0, 0, 1, 0, row('@.........')), KICK_WAVE_PUSH);
  assert.equal(waveDistance(0, 0, 1, 0, row('@.#.......')), 1);
  assert.equal(waveDistance(0, 0, 1, 0, row('@#........')), 0);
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
  assert.equal(kickPushDistance(0, 0, 1, 0, row('E' + '.'.repeat(12))), KICK_PUSH_MAX);
  assert.equal(kickPushDistance(0, 0, 1, 0, row('E..#......')), 2);
  assert.equal(kickPushDistance(0, 0, 1, 0, row('E#........')), 0);
  assert.equal(kickPushDistance(0, 0, 1, 0, row('E..E......')), 2);
  assert.equal(clearRun(0, 0, 1, 0, 3, row('E.........')), 3);
});

// ---- 저장소 주인이 정한 수정 (2026-12-01. PR #6 을 합치면서) ----
test('날라차기: 방어에 막히고, 마피아 게임에 낀 사람은 쓰지도 맞지도 않으며, 맞으면 누가 찼는지 알린다', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').split('\r').join('');
  const net = read('../src/game/net.ts'), world = read('../src/game/world.ts');
  // 받는 쪽: 마피아 참가자는 무시하고, 방어가 살아 있으면 막고, 날아갔으면 알린다. 충격파도 같다
  for (const s of ['w.homeSafe() || w.kickBarred()) return;', "if (this.kickGuarded(pusher, '날라차기')) return;", '의 날라차기에 맞았다.', "if (!d || this.kickGuarded(pusher, '날라차기 충격파')) return;"]) assert.ok(net.includes(s), s);
  assert.equal(net.includes('철벽 갑옷·펫 방어도 뚫는다'), false, 'PR 의 처음 안(방어 무시)이 남아 있지 않다');
  // 보내는 쪽: 방어 중인 사람·마피아 참가자에게는 값을 내기 전에 그만둔다 (코인·포인트·쿨타임을 쓰지 않는다)
  const kick = world.slice(world.indexOf('private async kick(): Promise<void> {'), world.indexOf('  doEmote(id: number): void {'));
  const pay = kick.indexOf('await this.net.kick('), cool = kick.indexOf('me.lastPushAt = now;');
  assert.ok(pay > 0 && cool > 0);
  for (const s of ['if (this.kickBarred()) {', 'if (front && this.kickBarred(front.uid)) {', "guardedOf(front.st, 'push', serverNow())"]) {
    const at = kick.indexOf(s);
    assert.ok(at >= 0 && at < pay && at < cool, s);
  }
  assert.ok(kick.includes('!this.kickBarred(o.uid)'), '충격파 대상에서도 마피아 참가자를 뺀다');
  assert.ok(world.includes("kickBarred(uid: string = this.uid): boolean { const g = this.mafia.game; return !!g && g.st !== 'lobby' && this.mafia.isParticipant(uid); }"));
});
