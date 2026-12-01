// 크리스마스 트리 보안 규칙 생성기 (순수 모듈). 사용: const { christmasRules } = require('./gen-christmas-rules.cjs'); rules.christmas = christmasRules();
// 데이터 모양과 경로는 src/shared/christmas.ts 머리말이 원본이다. TS 소스는 CJS 에서 불러올 수 없어 시즌·맵·재료 칸을 아래에 한 번 더 적었고,
// 두 곳이 어긋나지 않는 것은 tests/christmas-rules.test.mjs 가 TS 소스를 직접 불러와 대조한다 (시즌 id·시각, 맵 id, 재료 칸, 탈퇴 경로).
//
// 모양 (시즌마다 고정 키 하나. 알 수 없는 시즌·칸은 규칙이 없어 루트의 .write:false 에 걸려 막힌다):
//   christmas/{시즌}/inv/{uid}           = { l, b, r, at, dm, dk }   읽기: 본인·관리자
//   christmas/{시즌}/tree/{맵}           = { l, b, r }               읽기: tree 전체 (gen-gate 가 승인된 사람으로 바꾼다)
//   christmas/{시즌}/contrib/{맵}/{uid}  = { n, l, b, r, t, o, at }  읽기: contrib 전체, .indexOn t
// christmas 와 시즌 노드에는 .read/.write 를 두지 않는다 (조상에 .write 가 있으면 아래 검사를 건너뛰고 쓸 수 있게 된다). .write 는 잎 노드 세 곳(inv/$uid, tree/$map, contrib/$map/$uid)에만 있다.
// 모든 .read/.write 문자열에 `auth != null` 이 정확히 한 번 들어 있다: tools/gen-gate.cjs 가 그 자리를 "관리자이거나 승인+이용 시간"으로 바꾼다 (문자열이 길어지는 만큼 규칙 크기에 더해진다).
//
// 쓰기 종류 (일반 사용자):
//  ① 획득(낚시): inv 에서 l/b/r 중 정확히 하나만 +1, dm·dk 그대로, at = now, 직전 at 에서 GRANT_MIN_GAP_MS 이상. 진짜 낚았는지는 서버가 없어 증명할 수 없다 (클라이언트 신뢰, 간격으로만 제한).
//  ② 넣기: 한 번의 쓰기에서 inv(dk 칸 −D, dm·dk 지정) · tree/{dm}(dk 칸 +D) · contrib/{dm}/{본인}(dk 칸 +D, t +D, n=내 닉네임, o 새 작업 번호, at=now)가 모두 맞아야 한다.
//     세 노드가 서로를 확인한다: inv 규칙은 tree·contrib 의 증가분이 D 와 같은지(= 그 둘이 같이 쓰였는지), tree·contrib 규칙은 inv 의 감소분이 D 이고 inv.dm 이 자기 맵인지 본다.
//     inv.dm 은 값 하나라서 다른 맵의 tree·contrib 를 같이 건드리면 그쪽 규칙(dm == 자기 맵)이 거부한다. 그래서 감소 없는 증가, 증가 없는 감소, 한 번의 감소로 여러 맵·재료를 채우기가 모두 막힌다.
//     각 노드에서 dk 가 아닌 두 재료 칸은 그대로여야 한다.
//  ③ 삭제: 본인 inv·contrib 는 시즌이 끝난 뒤이거나, 같은 쓰기에서 users/{uid} 가 지워질 때(탈퇴)만. tree(맵 합계)는 일반 사용자가 지울 수 없다 (탈퇴해도 남는다).
// 관리자는 세 노드를 쓰고 지울 수 있다 (.validate 의 모양 검사는 관리자도 받는다). 시즌 밖 쓰기는 일반 사용자 모두 거부.
const KST_MS = 9 * 3600_000;
const kst = (y, m, d) => Date.UTC(y, m - 1, d) - KST_MS;

const CHRISTMAS_RULE_SEASONS = Object.freeze([
  Object.freeze({ id: 'xmas2026', startsAt: kst(2026, 12, 1), endsAt: kst(2026, 12, 26) }), // 12/1~12/25 (shared/christmas.ts 와 같다)
]);
const CHRISTMAS_RULE_MAPS = Object.freeze(['main', 'portal-garden', 'gold-mine', 'winter']);
const MATERIAL_KEYS = Object.freeze(['l', 'b', 'r']);
const GRANT_MIN_GAP_MS = 2500;
const OP_MAX_LEN = 24;
const NICK_MAX_LEN = 20;

const ADMIN = "root.child('admins/' + auth.uid).val() === true";
const INT = 'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 == 0';
const num = (snap) => `(${snap}.exists() ? ${snap}.val() : 0)`;
const up = (n) => '.parent()'.repeat(n);

function seasonRules(s, maps, keys) {
  const base = `christmas/${s.id}`;
  const inSeason = `now >= ${s.startsAt} && now < ${s.endsAt}`;
  const mapOf = (v) => maps.map((m) => `${v} === '${m}'`).join(' || ');
  const keyOf = (v) => keys.map((k) => `${v} === '${k}'`).join(' || ');
  const nodeKeys = keys.map((k) => ({ [k]: { '.validate': INT } }));

  // kind: 'inv' | 'tree' | 'contrib' (이 규칙이 붙은 노드). 계절 노드까지 올라가는 단계 수와 루트까지의 단계 수
  const ctx = (kind) => {
    const sUp = kind === 'contrib' ? 3 : 2, rUp = sUp + 2;
    const invN = kind === 'inv' ? 'newData' : `newData${up(sUp)}.child('inv/' + auth.uid)`;
    const invO = kind === 'inv' ? 'data' : `root.child('${base}/inv/' + auth.uid)`;
    const K = `${invN}.child('dk').val()`;   // 이번 쓰기 뒤의 재료 칸
    const DM = `${invN}.child('dm').val()`;  // 이번 쓰기 뒤의 맵
    const D = `(${invO}.child(${K}).val() - ${invN}.child(${K}).val())`; // 내 재료 감소분 (감소가 아니거나 칸이 없으면 오류 = 거부)
    const delta = (xN, xO, k) => `${num(`${xN}.child(${k})`)} - ${num(`${xO}.child(${k})`)}`;
    const same = (xN, xO) => keys.map((k) => `(${K} === '${k}' || ${num(`${xN}.child('${k}')`)} == ${num(`${xO}.child('${k}')`)})`).join(' && ');
    const del = `!newData.exists() && (now >= ${s.endsAt} || !newData${up(rUp)}.child('users/' + $uid).exists())`;
    return { sUp, invN, invO, K, DM, D, delta, same, del };
  };

  // ---- inv ----
  const I = ctx('inv');
  const grant = [
    keys.map((k) => `${num(`newData.child('${k}')`)} >= ${num(`data.child('${k}')`)}`).join(' && '),
    `${keys.map((k) => num(`newData.child('${k}')`)).join(' + ')} - (${keys.map((k) => num(`data.child('${k}')`)).join(' + ')}) == 1`,
    "newData.child('dm').val() == data.child('dm').val()",
    "newData.child('dk').val() == data.child('dk').val()",
    'newData.child(\'at\').val() == now',
    `(!data.child('at').exists() || data.child('at').val() + ${GRANT_MIN_GAP_MS} <= now)`,
  ].join(' && ');
  const tSub = `'tree/' + ${I.DM}`, cSub = `'contrib/' + ${I.DM} + '/' + auth.uid`;
  const tN = `newData${up(2)}.child(${tSub})`, tO = `root.child('${base}/' + ${tSub})`;
  const cN = `newData${up(2)}.child(${cSub})`, cO = `root.child('${base}/' + ${cSub})`;
  const invDeposit = [
    `${I.D} > 0`,
    I.same('newData', 'data'),
    "newData.child('at').val() == data.child('at').val()",
    `${I.delta(tN, tO, I.K)} == ${I.D}`,
    `${I.delta(cN, cO, I.K)} == ${I.D}`,
  ].join(' && ');
  const invWrite = `auth != null && (${ADMIN} || (auth.uid == $uid && (${I.del} || (${inSeason} && newData.exists() && ((${grant}) || (${invDeposit}))))))`;

  // ---- tree ----
  const T = ctx('tree');
  const treeWrite = `auth != null && (${ADMIN} || (${inSeason} && newData.exists() && ${T.DM} === $map && ${T.D} > 0 && ${T.delta('newData', 'data', T.K)} == ${T.D} && ${T.same('newData', 'data')}))`;

  // ---- contrib ----
  const C = ctx('contrib');
  const contribDeposit = [
    `${C.DM} === $map`,
    `${C.D} > 0`,
    `${C.delta('newData', 'data', C.K)} == ${C.D}`,
    C.same('newData', 'data'),
    `${C.delta('newData', 'data', "'t'")} == ${C.D}`,
    "newData.child('n').val() == root.child('users/' + auth.uid + '/nick').val()",
    "newData.child('o').val() != data.child('o').val()",
    "newData.child('at').val() == now",
  ].join(' && ');
  const contribWrite = `auth != null && (${ADMIN} || (auth.uid == $uid && (${C.del} || (${inSeason} && newData.exists() && (${contribDeposit})))))`;

  const sum = keys.map((k) => num(`newData.child('${k}')`)).join(' + ');
  const other = { $other: { '.validate': false } };
  return {
    inv: {
      $uid: {
        '.read': 'auth != null && (auth.uid == $uid || ' + ADMIN + ')',
        '.write': invWrite,
        '.validate': 'newData.hasChildren()',
        ...Object.assign({}, ...nodeKeys),
        at: { '.validate': 'newData.isNumber()' },
        dm: { '.validate': `newData.isString() && (${mapOf('newData.val()')})` },
        dk: { '.validate': `newData.isString() && (${keyOf('newData.val()')})` },
        ...other,
      },
    },
    tree: {
      '.read': 'auth != null',
      $map: {
        '.write': treeWrite,
        '.validate': `newData.hasChildren() && (${mapOf('$map')})`,
        ...Object.assign({}, ...nodeKeys),
        ...other,
      },
    },
    contrib: {
      '.read': 'auth != null',
      $map: {
        '.indexOn': ['t'],
        '.validate': mapOf('$map'),
        $uid: {
          '.write': contribWrite,
          '.validate': `newData.hasChildren(['n', 't', 'o', 'at']) && newData.child('t').val() == ${sum}`,
          n: { '.validate': `newData.isString() && newData.val().length >= 1 && newData.val().length <= ${NICK_MAX_LEN}` },
          ...Object.assign({}, ...nodeKeys),
          t: { '.validate': `${INT} && newData.val() >= 1` },
          o: { '.validate': `newData.isString() && newData.val().length >= 1 && newData.val().length <= ${OP_MAX_LEN}` },
          at: { '.validate': 'newData.isNumber()' },
          ...other,
        },
      },
    },
  };
}

// rules.christmas 에 넣을 객체. 옵션은 시험용 (기본값이 실제 설정)
function christmasRules({ seasons = CHRISTMAS_RULE_SEASONS, maps = CHRISTMAS_RULE_MAPS, keys = MATERIAL_KEYS } = {}) {
  return Object.fromEntries(seasons.map((s) => [s.id, seasonRules(s, maps, keys)]));
}

module.exports = { christmasRules, CHRISTMAS_RULE_SEASONS, CHRISTMAS_RULE_MAPS, MATERIAL_KEYS, GRANT_MIN_GAP_MS, OP_MAX_LEN };
