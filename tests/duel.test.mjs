// 1:1 내기(주사위 대결) 결과 계산 시험 (src/shared/duel.ts). 실행: node --test tests/duel.test.mjs
// 승자·금액 계산은 규칙 생성기(tools/gen-rules.cjs)와 규칙 원본(duel)에도 같은 식으로 들어 있다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./resolve-hook.mjs', import.meta.url));
const { DUEL_ACCEPT_MS, DUEL_ACCEPT_GRACE_MS, DUEL_FEE_DEFAULT, duelFee, duelPayout, duelWinner, duelDice, duelExpired } = await import('../src/shared/duel.ts');
const { slotHash, SLOT_MOD } = await import('../src/shared/slots.ts');

const T0 = 1_794_500_000_000;

test('승패는 반반이고, 주사위 눈은 이긴 쪽이 더 크다 (비기는 판이 없다)', () => {
  let a = 0;
  const faces = new Set();
  for (let t = T0; t < T0 + SLOT_MOD; t++) {
    const w = duelWinner(t), [da, db] = duelDice(t);
    assert.ok(da >= 1 && da <= 6 && db >= 1 && db <= 6);
    assert.notEqual(da, db);
    assert.equal(w, da > db ? 'a' : 'b');
    assert.equal(w, slotHash(t) % 2 === 0 ? 'a' : 'b');
    if (w === 'a') a++;
    faces.add(`${da}:${db}`);
  }
  assert.ok(Math.abs(a / SLOT_MOD - 0.5) < 0.001);
  assert.equal(faces.size, 30, '서로 다른 눈 30가지가 다 나온다');
});

test('받는 돈: 판돈 합계 − 수수료. 수수료 설정은 숫자면 그대로 쓴다 (규칙과 같게)', () => {
  assert.equal(duelPayout(1000, 5), 1900);
  assert.equal(duelPayout(100, 5), 190);
  assert.equal(duelPayout(10000, 0), 20000);
  assert.equal(duelPayout(300, 10), 540);
  assert.equal(duelFee(undefined), DUEL_FEE_DEFAULT);
  assert.equal(duelFee(null), DUEL_FEE_DEFAULT);
  assert.equal(duelFee(0), 0);
  assert.equal(duelFee(12), 12);
  for (const s of [100, 700, 2500, 10000]) for (const p of [0, 1, 5, 13, 50]) assert.ok(Number.isInteger(duelPayout(s, p)), `${s} ${p}`);
});

test('수락 제한: 20초 + 여유 5초가 지나야 신청한 사람이 돌려받는다', () => {
  const d = { o: T0 };
  assert.equal(duelExpired(d, T0 + DUEL_ACCEPT_MS), false);
  assert.equal(duelExpired(d, T0 + DUEL_ACCEPT_MS + DUEL_ACCEPT_GRACE_MS), false);
  assert.equal(duelExpired(d, T0 + DUEL_ACCEPT_MS + DUEL_ACCEPT_GRACE_MS + 1), true);
  assert.equal(duelExpired({ o: T0, acc: T0 + 1000 }, T0 + 999999), false, '수락된 내기는 끝나지 않는다');
});

test('규칙: 1:1 내기의 검사는 서버 도우미가 한다 (규칙에는 읽기만 남았다)', () => {
  const gen = readFileSync(new URL('../tools/gen-rules.cjs', import.meta.url), 'utf8');
  for (const gone of ['betDuel', 'duelWin', 'fishWon', 'DUEL_ACCEPT_LIMIT_MS', 'DUEL_FISH_CLOSE_MS']) assert.ok(!gen.includes(gone), `${gone} 가 생성기에 남아 있다`);
  const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8')).rules;
  // 내기는 화면이 읽기만 한다. 초대는 받는 사람만 읽고, 지우는 것만 된다 (탈퇴·삭제 때)
  assert.deepEqual(rules.duel, { '.read': 'auth != null' });
  assert.deepEqual(rules.duelInv, { $uid: { '.read': 'auth != null && auth.uid == $uid', '.write': "auth != null && !newData.exists() && (auth.uid == $uid || root.child('admins/' + auth.uid).val() === true)" } });
  // 지갑 식에 내기의 갈래가 없고, 옛 칸은 그대로 두거나 지우기만 된다
  const wv = rules.wallet.$uid['.validate'];
  for (const s of ["== 'duel'", "child('dl')", "child('dc')", 'config/duelFee', "child('paid')", 'duel/']) assert.ok(!wv.includes(s), s);
  for (const k of ['dl', 'dc']) assert.deepEqual(rules.wallet.$uid[k], { '.validate': 'newData.val() === data.val()' }, k);
  // 서버 도우미는 화면과 같은 파일의 숫자를 쓴다
  const srv = readFileSync(new URL('../worker/src/duel.ts', import.meta.url), 'utf8');
  for (const s of ['DUEL_ACCEPT_MS', 'DUEL_ACCEPT_GRACE_MS', 'DUEL_FISH_MS', 'DUEL_FISH_GRACE_MS', 'duelMaxStake', "from '../../src/shared/duel'"]) assert.ok(srv.includes(s), s);
});

// ---- 낚시 내기 (2026-11-12) ----
test('낚시 내기: 큰 쪽이 이기고, 같거나 둘 다 못 잡으면 비김. 5분 + 여유가 지나야 끝난다', async () => {
  const { DUEL_FISH_MS, DUEL_FISH_GRACE_MS, DUEL_FISH_MAX, fishDuelWinner, fishDuelClosed, duelMaxStake } = await import('../src/shared/duel.ts');
  assert.equal(fishDuelWinner({ fa: 55, fb: 42.5 }), 'a');
  assert.equal(fishDuelWinner({ fa: 10, fb: 80 }), 'b');
  assert.equal(fishDuelWinner({ fb: 3 }), 'b', '한쪽만 잡았으면 그쪽');
  assert.equal(fishDuelWinner({}), 'tie');
  assert.equal(fishDuelWinner({ fa: 30, fb: 30 }), 'tie');
  assert.equal(fishDuelClosed({ acc: T0 }, T0 + DUEL_FISH_MS + DUEL_FISH_GRACE_MS), false);
  assert.equal(fishDuelClosed({ acc: T0 }, T0 + DUEL_FISH_MS + DUEL_FISH_GRACE_MS + 1), true);
  assert.equal(fishDuelClosed({}, T0 + 99999999), false, '수락되지 않은 내기');
  assert.equal(duelMaxStake('fish', 10000), DUEL_FISH_MAX);
  assert.equal(duelMaxStake('fish', 3000), 3000);
  assert.equal(duelMaxStake('dice', 10000), 10000);
});

// 낚시 내기 중의 보호 (2026-12-07, v83): 내기가 도는 5분 동안 두 사람은 밀치기·끌기·말랑이·빠따·날라차기·눈덩이를 맞지도 쓰지도 않는다
test('낚시 내기 중의 보호: 표시는 내기가 끝나는 시각이고, 지났거나 너무 먼 값은 보호로 치지 않는다', async () => {
  const { fishDuelUntil, fishDuelMarked, DUEL_FISH_MS, DUEL_MARK_SLACK_MS } = await import('../src/shared/duel.ts');
  const acc = 1_800_000_000_000;
  assert.equal(fishDuelUntil({ acc }), acc + DUEL_FISH_MS);
  assert.equal(fishDuelUntil({}), 0);
  const until = fishDuelUntil({ acc });
  assert.equal(fishDuelMarked(until, acc), true);                       // 막 시작했다
  assert.equal(fishDuelMarked(until, acc + DUEL_FISH_MS - 1), true);    // 끝나기 직전
  assert.equal(fishDuelMarked(until, acc + DUEL_FISH_MS), false);       // 끝났다
  assert.equal(fishDuelMarked(until, acc + DUEL_FISH_MS + 60000), false);
  // 화면마다 서버 시각 어림이 조금 달라도(여유 안) 보호로 친다
  assert.equal(fishDuelMarked(until, acc - DUEL_MARK_SLACK_MS), true);
  // 고친 화면이 먼 미래를 적어도 계속 보호받지 못한다
  assert.equal(fishDuelMarked(acc + 3600000, acc), false);
  assert.equal(fishDuelMarked(acc + DUEL_FISH_MS + DUEL_MARK_SLACK_MS + 1, acc), false);
  for (const bad of [undefined, null, true, '1', 0, NaN]) assert.equal(fishDuelMarked(bad, acc), false);
});

test('낚시 내기 중의 보호: 받는 쪽은 전부 무시하고, 보내는 쪽은 미리 건너뛰며, 내기 중인 사람도 남을 건드리지 못한다', () => {
  const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const net = src('../src/game/net.ts'), toss = src('../src/game/toss.ts'), world = src('../src/game/world.ts'), duel = src('../src/game/duel.ts');
  // 받는 쪽: 밀치기(날라차기 포함)·끌기·말랑이(눈덩이 포함). 빠따가 실려 와도 방어를 깨기 전에 돌아간다
  const after = (text, a, b) => { const i = text.indexOf(a); assert.ok(i >= 0, a); const j = text.indexOf(b, i); assert.ok(j > i, b); return text.slice(i, j); };
  const push = after(net, "players/${w.uid}/push`), (s) =>", 'const pusher = w.players.get(p.f);');
  assert.ok(push.includes('if (w.duelSafe()) return;'));
  const pull = after(net, "players/${w.uid}/pull`), (s) =>", 'const puller = w.players.get(p.f);');
  assert.ok(pull.includes('if (w.duelSafe()) return;'));
  assert.equal(net.split('w.me.roomId || w.homeSafe() || w.duelSafe() || w.kickBarred(p.f, w.uid)) return;').length - 1, 2); // 날라차기를 맞는 것 · 충격파
  const hit = after(toss, 'onHitMe(m: TossMsg): void {', 'if (m.s) {');
  assert.ok(hit.includes('if (w.duelSafe()) return;')); // 눈덩이(m.s)를 가르기 전에 본다
  // 접속 표시: 재등록 때도 싣는다
  assert.ok(net.includes('setFishDuel(until: number): void') && net.includes("players/${this.w.uid}/fd`"));
  assert.ok(net.includes('this.fishDuelUntil > serverNow() ? { fd: this.fishDuelUntil } : {}'));
  assert.ok(/private currentState\(\)[\s\S]{0,900}\.\.\.this\.duelField\(\)/.test(net));
  // 내기가 시작될 때 켜고 끝날 때 내린다
  assert.ok(duel.includes('this.setFishMark(fishDuelUntil(d));') && duel.includes('this.setFishMark(0);'));
  assert.ok(duel.includes('fishing(): boolean { const f = this.fish; return !!f && serverNow() < fishDuelUntil(f.d); }'));
  // 보내는 쪽: 카지노 안의 사람처럼 건너뛴다
  assert.ok(world.includes('untouchable(st: PlayerState): boolean { return !!st.r || fishDuelMarked(st.fd, serverNow()); }'));
  assert.ok(world.includes("if (rp) return this.untouchable(rp.st) ? 'blocked' : 'enemy';"));                          // 날라차기
  assert.equal(world.split('if (rp && !this.untouchable(rp.st) && !all.includes(rp)) all.push(rp);').length - 1, 2);    // 장풍 · 갈고리
  assert.ok(world.includes('if (this.untouchable(target.st)) {') && world.includes('if (this.untouchable(front.st)) {')); // 밀치기 · 끌기
  assert.ok(toss.includes('if (rp && !w.untouchable(rp.st)) return [rp]; }') && toss.includes('if (rp && !w.untouchable(rp.st) && !out.includes(rp)) out.push(rp); }'));
  assert.ok(toss.includes('return rp && !w.untouchable(rp.st) ? rp : null;')); // 눈덩이
  assert.ok(!toss.includes('if (rp && !rp.st.r)'), '말랑이 쪽에 카지노만 보는 겨냥이 남아 있다');
  assert.ok(toss.includes("this.duelistAhead() ? '🎣 낚시 내기 중인 사람은 건드릴 수 없습니다.'")); // 맞힐 사람이 없을 때 까닭을 알려 준다
  // 내기 중인 사람도 쓰지 못한다: 밀치기·끌기 · 날라차기 · 말랑이 · 눈덩이
  assert.ok(world.includes('if ((id === 10 || id === 14) && this.duelSafe()) {'));
  assert.ok(/if \(block\) return;\n\s*if \(this\.duelSafe\(\)\) \{/.test(world.replace(/\r/g, '')));
  assert.equal(toss.split('if (w.duelSafe()) { w.toast(').length - 1, 2);
});
