// 자주 묻는 질문과 첫걸음의 글 (2026-12-30, v119. src/shared/guide.ts · src/shared/first.ts). 실행: node --test tests/guide.test.mjs
// 버전을 올리면서 안내를 확인하지 않으면 여기서 멈춘다 (저장소 주인: "이후의 패치는 매 패치마다 업데이트가 되도록")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import './world-lib.mjs';

const G = await import('../src/shared/guide.ts');
const F = await import('../src/shared/first.ts');
const { CLIENT_VERSION, CHAT_MAX_LEN } = await import('../src/shared/config.ts');
const contest = { on: true, weekday: 1, hour: 19, minutes: 30 };
const PC = { contest, touch: false }, PHONE = { contest, touch: true };
const texts = (d) => { const u = new URL(d, import.meta.url); return readdirSync(u).filter((f) => f.endsWith('.ts') && !/^(guide|first)/.test(f)).map((f) => readFileSync(new URL(f, u), 'utf8')).join('\n'); };
const SRC = texts('../src/game/') + texts('../src/shared/') + readFileSync(new URL('../src/game/helpui.ts', import.meta.url), 'utf8');

test('버전을 올렸으면 자주 묻는 질문과 첫걸음을 훑어보고 GUIDE_REVIEWED 를 올린다', () => {
  assert.equal(G.GUIDE_REVIEWED, CLIENT_VERSION, `CLIENT_VERSION 이 ${CLIENT_VERSION} 이 됐어요. src/shared/guide.ts 의 질문과 답, src/shared/first.ts 의 할 일에 이번 패치로 틀려진 글이 없는지 보고, 새 기능의 질문을 더한 뒤 GUIDE_REVIEWED 를 ${CLIENT_VERSION} 으로 올리세요.`);
});

test('질문과 답: 이름이 겹치지 않고, 갈래마다 있고, 짧고, 빈 값이 없다', () => {
  assert.equal(new Set(G.GUIDE.map((e) => e.id)).size, G.GUIDE.length); assert.equal(new Set(G.GUIDE.map((e) => e.q)).size, G.GUIDE.length);
  for (const c of G.GUIDE_CATS) assert.ok(G.GUIDE.filter((e) => e.cat === c.id).length >= 4, c.name);
  for (const e of G.GUIDE) for (const c of [PC, PHONE]) {
    const a = e.a(c);
    assert.ok(G.GUIDE_CATS.some((x) => x.id === e.cat), e.id);
    assert.doesNotMatch(a, /undefined|NaN|\?와|코인/, e.id); assert.ok(a.length >= 20 && a.length <= 175, `${e.id}: ${a.length}자`); assert.match(a, /[.!)]$/, e.id);
    const say = G.guideSay(e, c); // 채팅으로 알려 줄 글은 100자 안에서 문장이 끝난다 (잘린 글이 나가지 않게)
    assert.ok(say.length <= CHAT_MAX_LEN && /[.!)]$/.test(say) && say.startsWith('❔ '), `${e.id}: ${say}`);
  }
});

test('답에 적은 단추와 메뉴의 이름이 게임에 정말 있다 (이름을 바꾸면 여기서 걸린다)', () => {
  let seen = 0;
  for (const e of G.GUIDE) for (const c of [PC, PHONE]) {
    const a = e.a(c);
    for (const m of a.matchAll(/"([^"]+)"/g)) { seen++; assert.ok(SRC.includes(m[1]), `${e.id}: "${m[1]}"`); }
    for (const m of a.matchAll(/내 메뉴 → ([^.,"]+?)(?=에서|를 누르|을 누르|의 노란|로 켜|으로 켜| → |\.|,)/g)) { seen++; assert.ok(SRC.includes(m[1].trim()), `${e.id}: 내 메뉴 → ${m[1]}`); }
    for (const m of a.matchAll(/([가-힣]+) 탭/g)) if (m[1] !== '아') { seen++; assert.ok(SRC.includes(`label: '${m[1]}'`) || new RegExp(`['> ]${m[1]}`).test(SRC), `${e.id}: ${m[1]} 탭`); }
  }
  assert.ok(seen > 60, `${seen}개를 봤다`);
  for (const s of F.STEPS) for (const t of [s.pc, s.touch]) for (const m of t.matchAll(/"([^"]+)"/g)) assert.ok(SRC.includes(m[1]), `첫걸음 ${s.id}: "${m[1]}"`);
});

test('값은 가격표를 따른다', () => {
  assert.match(G.guideById('junk').a({ ...PC, prices: { bait: 77 } }), /1개 77와/);
  assert.match(G.guideById('contest').a(PC), /매주 월요일 19:00~19:30/); assert.match(G.guideById('contest').a({ ...PC, contest: { ...contest, on: false } }), /쉬고 있어요/);
});

test('찾기: 낱말 · 초성 · 틀린 맞춤법 · 조사 · 다른 말', () => {
  for (const [q, id] of Object.entries({
    각성: 'awaken', 갹성: 'awaken', 낚시: 'fish', 낙시: 'fish', ㄴㅅ: 'fish', '낚시는 어떻게 해요': 'fish', 팻: 'pet', '펫 레벨': 'petlevel', 곡괭이: 'pickaxe', '돈 버는 법': 'earn', 비번: 'password',
    '강화하다 터졌어': 'broke', '신화 확률': 'mythic', '밀치기 막는 법': 'push', 유튜브: 'club', 크리스마스: 'santa', '소리가 안나': 'sound', '이름표 끄기': 'names', 킹낚: 'king', 귓말: 'whisper', ㅁㅍㅇ: 'mafia',
    집: 'home', 밭: 'farm', '미끼 끄는 법': 'bait', '상점 어딨어': 'shop', '대회 언제': 'contest', 강태공: 'fishtitle', 어두워: 'dark', 튜토리얼: 'first', '퀘스트': 'mission',
  })) assert.equal(G.searchGuide(q, PC)[0]?.id, id, `${q} → ${G.searchGuide(q, PC).slice(0, 3).map((e) => e.id)}`);
  for (const q of ['', '   ', '없는말이야', '??', 'ㅋ']) assert.deepEqual(G.searchGuide(q, PC), [], q);
});

test('채팅의 ?낱말: 아는 말이면 답하고, 그냥 하는 말은 보통 채팅으로 둔다', () => {
  for (const [q, id] of Object.entries({ '?각성': 'awaken', '? 펫': 'pet', '?낚시 대회': 'contest', '？미끼': 'bait', '?집': 'home' })) assert.equal(G.askInChat(q, PC)?.[0].id, id, q);
  for (const q of ['?뭐야', '?진짜', '??', '?', '?ㅋㅋ', '?왜', '각성?', '?ㄴㅅ', '?안녕', '?너', '?몇시', '?와 대박', '?누구', '?밥', '안녕 ?각성', '?나는 오늘 낚시를 하고 왔다']) assert.equal(G.askInChat(q, PC), null, q);
});
