// v101 시험 (2026-12-21): 설정 창의 화면 설정 · 몰컴 모드 · 도움말 · 내 집 창의 탭 · 신화 보상 1만 · 크리스마스 이벤트. 실행: node --test tests/settings.test.mjs
// 서버 검사 규칙에서 바뀐 것은 "한 마리에 느는 점수의 한도"(2,000 → 20,000) 하나다. 그 밖은 전부 화면이 정하는 값이다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) { try { return next(`${spec}.ts`, ctx); } catch { return next(`${spec}/index.ts`, ctx); } } // 폴더로 된 모듈(sprites)은 그 안의 index.ts
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
const kst = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 9, mi);

test('화면 설정: 처음 값은 전부터 보이던 모습과 같다 (밝기 100% · 채팅창 바탕 6,12,8 · 진하기 0.38)', async () => {
  const { parsePrefs, prefStyle, DEFAULT_PREFS, BRIGHT_MIN, BRIGHT_MAX, CHAT_COLORS } = await import('../src/game/prefs.ts');
  const d = parsePrefs(null);
  assert.deepEqual(d, { ...DEFAULT_PREFS });
  assert.deepEqual(prefStyle(d), { dim: 0, chatRgb: '6, 12, 8', chatAlpha: 0.38 });
  assert.equal(d.stealth, false, '몰컴 모드는 처음에 꺼져 있다');
  assert.equal(BRIGHT_MAX, 100);
  assert.ok(BRIGHT_MIN >= 30, '너무 어두워 설정을 되돌리지 못하는 일이 없게 아래쪽을 막는다');
  assert.equal(CHAT_COLORS.length, 5);
  assert.equal(new Set(CHAT_COLORS.map((c) => c.id)).size, 5);
  for (const c of CHAT_COLORS) assert.ok(c.rgb.every((v) => v >= 0 && v <= 60), `${c.name}: 글자가 흰색이라 바탕은 어두운 빛깔만`);
  const css = read('../src/styles.css');
  assert.ok(css.includes('#chat-log { background: rgba(var(--chat-rgb, 6, 12, 8), var(--chat-alpha, 0.38));'), '설정을 입히기 전(로그인 화면 등)에도 같은 모습');
});

test('화면 설정: 이상한 값은 처음 값으로 돌리고 범위를 넘는 값은 가둔다', async () => {
  const { parsePrefs, prefStyle, DEFAULT_PREFS, BRIGHT_MIN } = await import('../src/game/prefs.ts');
  for (const raw of ['', 'x', '[]', '"a"', 'null', '{"bright":"50"}', '{"chatColor":"pink"}']) assert.deepEqual(parsePrefs(raw), { ...DEFAULT_PREFS }, raw);
  assert.equal(parsePrefs('{"bright":0}').bright, BRIGHT_MIN);
  assert.equal(parsePrefs('{"bright":500}').bright, 100);
  assert.equal(parsePrefs('{"chatClear":-5}').chatClear, 0);
  assert.equal(parsePrefs('{"chatClear":180}').chatClear, 100);
  assert.equal(parsePrefs('{"stealth":1}').stealth, false, '참(true)일 때만 켠다');
  const p = parsePrefs('{"bright":70,"chatColor":"navy","chatClear":100,"stealth":true}');
  assert.deepEqual(p, { bright: 70, chatColor: 'navy', chatClear: 100, stealth: true, voice: true, mega: true, minimap: 'walk', minimapAt: null, names: 'all' });
  // 채팅 목소리와 확성기 소리: 끈 것만 기억한다 (전에 저장해 둔 설정에는 이 칸이 없다: 켜진 것으로 본다)
  assert.deepEqual([parsePrefs('{"voice":false}').voice, parsePrefs('{"voice":false}').mega, parsePrefs('{"mega":false}').mega, parsePrefs('{"voice":0}').voice], [false, true, false, true]);
  assert.deepEqual(prefStyle(p), { dim: 0.3, chatRgb: '12, 20, 46', chatAlpha: 0 });
  assert.equal(prefStyle(parsePrefs(`{"bright":${BRIGHT_MIN}}`)).dim, (100 - BRIGHT_MIN) / 100);
});

test('화면 밝기 막은 창·메뉴보다 앞이고 누르는 것을 가로채지 않는다', () => {
  const css = read('../src/styles.css');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  const z = (sel) => Number(/z-index: (\d+)/.exec(rule(sel))[1]);
  assert.ok(z('#dim') > z('.ctx-menu') && z('#dim') > z('.modal-bg') && z('#dim') > z('#coach'));
  assert.ok(rule('#dim').includes('pointer-events: none'));
  assert.ok(z('#coach') > z('.modal-bg') && z('#coach') > z('#hud'), '폰 도움말은 버튼 위를 덮고 구멍으로 버튼을 보여 준다');
});

test('설정 창: 내 메뉴의 설정 줄들이 옮겨 갔고, 내 메뉴에는 "설정" 한 줄만 남는다 (로그아웃도 설정 창으로)', () => {
  const world = read('../src/game/world.ts'), ui = read('../src/game/settingsui.ts');
  const a = world.indexOf('\n  openMyMenu(x: number, y: number): void {'), b = world.indexOf('\n  }\n', a);
  assert.ok(a > 0 && b > a);
  const menu = world.slice(a, b);
  assert.ok(menu.includes("label: '⚙ 설정'"));
  for (const gone of ['소리 설정', '낮밤 효과', '화면 꺼짐 방지', '내기 신청', '비밀번호 변경', '회원 탈퇴', '⏻ 로그아웃']) assert.ok(!menu.includes(gone), `내 메뉴에 남아 있다: ${gone}`);
  for (const here of ['화면 밝기', '낮밤 효과', '화면 꺼짐 방지', '몰컴 모드', '배경음악', '효과음', '바탕 색', '투명도', '내기 신청 받기', '로그아웃', '비밀번호 변경', '회원 탈퇴']) assert.ok(ui.includes(here), `설정 창에 없다: ${here}`);
  assert.ok(world.includes('logout: () => { void this.logoutFlow(); },'), '로그아웃은 전처럼 한 번 묻고 나간다');
  assert.ok(/\.\.\.\(this\.hud\.mobile \? \{\} : \{ setStealth:/.test(world), '몰컴 모드는 PC 에서만 넘긴다');
  assert.ok(!world.includes('openSoundSettings'), '옛 소리 설정 창은 없앴다');
});

test('몰컴 모드: 판의 글과 가리는 범위', async () => {
  const { stealthWhere, stealthAuto } = await import('../src/game/stealth.ts');
  assert.equal(stealthWhere({ fishing: false, auto: false, atWater: false }), '🎣 물가가 아니에요');
  assert.ok(stealthWhere({ fishing: false, auto: true, atWater: true }).includes('물가에 있어요'));
  assert.ok(stealthWhere({ fishing: true, auto: true, atWater: true }).includes('자동 낚시 중'));
  assert.ok(stealthWhere({ fishing: true, auto: false, atWater: true }).includes('낚시 중'));
  const on = stealthAuto({ auto: true, left: '7:05', price: '💰 100' }), off = stealthAuto({ auto: false, left: '0:00', price: '💰 100' });
  assert.ok(on.includes('7:05') && on.includes('+10분') && on.includes('💰 100'), '남은 시간 · 누르면 10분 · 값');
  assert.ok(off.includes('꺼짐') && off.includes('10분') && off.includes('💰 100'));
  const src = read('../src/game/stealth.ts'), css = read('../src/styles.css'), world = read('../src/game/world.ts'), prefs = read('../src/game/prefs.ts');
  assert.ok(src.includes("const AUTO_ITEM = 'autoreel';") && src.includes('buyAuto(AUTO_ITEM, this.price())'), '상점의 자동 낚시 10분을 가격표 값으로 산다');
  const shop = await import('../src/shared/shop.ts');
  assert.equal(shop.autoItemMs('autoreel'), 600000, '자동 낚시 10분');
  assert.ok(css.includes('body.stealth #game { visibility: hidden; }'));
  for (const id of ['#topbar', '#hint', '#toasts', '#big-banner', '#dj-panel']) assert.ok(new RegExp(`body\\.stealth ${id}[,\\s]`).test(css), `${id} 를 가린다`);
  assert.ok(!/body\.stealth #chat[ ,{]/.test(css.replace(/body\.stealth #chat\.hidden/g, '')), '채팅창은 가리지 않는다');
  assert.ok(prefs.includes("!document.body.classList.contains('mobile')"), '폰에서는 켜지지 않는다');
  assert.ok(world.includes('&& !this.tvBlocked() && !stealthOn();'), '가려진 채로 유튜브 영상을 틀지 않는다');
  assert.ok(/this\.stealthPanel\?\.dispose\(\); this\.stealthPanel = null; document\.body\.classList\.remove\('stealth'\);/.test(world), '게임에서 나가면 판을 치운다');
});

test('몰컴 모드의 거래소 시세: 마와폰이 있으면 보이고 가격·보유·남은 시간이 바뀌면 따라 바뀐다. 마피아 중이거나 마와폰이 없으면 없다', async () => {
  class El { // 글자만 보는 가짜 화면
    constructor() { this.kids = []; this.className = ''; this.parent = null; }
    get textContent() { return this.kids.map((k) => (k instanceof El ? k.textContent : k)).join(''); }
    set textContent(t) { this.kids = t === '' ? [] : [String(t)]; }
    set innerHTML(_v) { this.kids = []; }
    append(...k) { for (const x of k) { if (x instanceof El) x.parent = this; this.kids.push(x); } }
    prepend(x) { x.parent = this; this.kids.unshift(x); }
    remove() { this.parent.kids = this.parent.kids.filter((k) => k !== this); }
    setAttribute() {}
    find(c) { return this.className === c ? this : this.kids.reduce((r, k) => r || (k instanceof El ? k.find(c) : null), null); }
  }
  const keep = { document: globalThis.document, window: globalThis.window };
  globalThis.document = { createElement: () => new El() }; globalThis.window = globalThis;
  try {
    const { StealthPanel } = await import('../src/game/stealth.ts');
    const fns = new Set(), at = (v) => ({ v, at: 5, sa: 5 });
    let left = 201_000, asked = 0, ok = false;
    const stock = { prices: { a: at(1023), b: at(980), c: at(1500) }, prev: { a: 1000 }, holds: {}, price(s) { return this.prices[s]?.v ?? 0; }, untilNext: () => left, loadPrev: async () => { asked++; }, listen: (f) => { fns.add(f); return () => fns.delete(f); } };
    const w = { stock, wallet: { autoReelActive: () => false, autoReelLeftText: () => '0:00' }, fishing: { active: false, targetTile: () => null }, config: { prices: {} } };
    const box = new El(), panel = new StealthPanel(w, box, () => {}, () => ok);
    const text = () => [box.find('st-quotes').textContent, box.find('st-note').textContent];
    const say = () => { for (const f of fns) f(); };
    say();
    assert.deepEqual([text(), asked], [['', ''], 0], '마와폰이 없으면 아무것도 안 보이고 서버에서 읽지도 않는다');
    ok = true; panel.paint();
    assert.deepEqual(text(), ['마와전자 1,023 ▲2.3%연못수산 980두더지코인 1,500', '📈 3:21 뒤 바뀜'], '마와폰을 사면 바로 보인다. 든 것이 없으면 내 주식 줄은 없다');
    assert.equal(asked, 1, '등락을 모르면 바로 앞 가격을 읽어 달라고 한다');
    left = 0; stock.prices.b = at(500); stock.prev.b = 1000; stock.holds = { b: { q: 10, a: 10200 } }; say();
    assert.deepEqual(text(), ['마와전자 1,023 ▲2.3%연못수산 500 ▼50.0%두더지코인 1,500', '📈 곧 바뀜내 주식 · 지금 다 팔면 -5,300']);
    left = 59_000; panel.paint();
    assert.ok(text()[1].startsWith('📈 0:59 뒤 바뀜'), '남은 시간은 저절로 줄어든다');
    stock.prices = {}; say();
    assert.deepEqual(text(), ['📈 거래소가 아직 열리지 않았어요.', '']);
    ok = false; panel.paint();
    assert.deepEqual(text(), ['', ''], '마피아 게임이 시작되면 숨긴다');
    panel.dispose();
    assert.deepEqual([fns.size, box.kids.length], [0, 0], '몰컴 모드를 끄면 판과 구독을 걷는다');
  } finally { Object.assign(globalThis, keep); }
  const world = read('../src/game/world.ts'), src = read('../src/game/stealth.ts');
  assert.ok(world.includes('() => this.setStealth(false), () => !!this.stockMini?.usable)'), '시세 창과 같은 기준을 쓴다 (마와폰 · 마피아)');
  assert.ok(!src.includes('firebase') && !src.includes('onValue'), '이 판 때문에 구독을 더 걸지 않는다');
});

test('채팅창 숨기기: PC 에서도 된다 (폰처럼 기억한다). 몰컴 모드에서 숨겨도 작은 판은 남는다', () => {
  const css = read('../src/styles.css'), ui = read('../src/game/ui.ts'), world = read('../src/game/world.ts');
  assert.ok(css.includes('\n#chat-hide { display: inline-block; }'), '숨기기 단추는 PC 에도 늘 보인다');
  assert.ok(!css.includes('body.mobile #chat-hide') && !css.includes('body.stealth #chat-hide'));
  assert.ok(ui.includes('if (hidden) this.setChatHidden(true);'), '숨겨 둔 것은 PC 에서도 다시 들어왔을 때 숨겨져 있다');
  assert.ok(!/stealthPanel[^\n]*setChatHidden|setChatHidden[^\n]*stealth/.test(world), '몰컴 모드를 켜고 꺼도 채팅창의 숨김은 그대로다');
  assert.ok(css.includes('body.stealth #chat.hidden { display: flex;'));
  assert.ok(css.includes('body.stealth #chat.hidden #chat-log-wrap, body.stealth #chat.hidden #chat-input-row { display: none; }'));
  assert.ok(ui.includes('if (!this.mobile && this.chatHidden()) this.setChatHidden(false);'), 'PC 에서 숨긴 채 Enter 를 치면 다시 편다');
});

test('채팅창 숨기기: 한 번 묻는다. 그만두면 그대로이고 치던 중이었으면 입력칸으로 돌아간다. 펴는 것은 묻지 않는다', async () => {
  const { Hud, modalOpen, enterTaken, closeOverlays } = await import('../src/game/ui.ts');
  const keep = { document: globalThis.document, localStorage: globalThis.localStorage }, keys = new Set(), store = {};
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  const mk = (tag) => ({
    tag, tagName: tag.toUpperCase(), kids: [], dataset: {}, parent: null, onclick: null,
    append(...c) { for (const k of c) { if (typeof k === 'object') k.parent = this; this.kids.push(k); } },
    remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; },
    setAttribute() {}, addEventListener() {}, contains: () => false,
  });
  const body = mk('body');
  globalThis.document = { createElement: mk, body, activeElement: null, getElementById: () => null, addEventListener: (t, f) => keys.add(f), removeEventListener: (t, f) => keys.delete(f) };
  const find = (n, label) => { for (const k of n.kids ?? []) { if (k.tag === 'button' && k.textContent === label) return k; const d = find(k, label); if (d) return d; } return null; };
  const texts = (n) => (typeof n === 'string' ? n : (n.textContent ?? '') + (n.kids ?? []).map(texts).join(''));
  const flags = (on) => { const c = new Set(on); return { contains: (x) => c.has(x), toggle: (x, v) => (v ? c.add(x) : c.delete(x)) }; };
  const wait = () => new Promise((r) => setTimeout(r, 0));
  try {
    for (const mobile of [false, true]) {
      const hud = Object.create(Hud.prototype), input = { value: '치던 글', focus() { document.activeElement = input; }, blur() { document.activeElement = null; } };
      Object.assign(hud, { mobile, chatInput: input, chatBox: { classList: flags() }, chatShow: { classList: flags(), querySelector: () => null }, chatLog: { scrollHeight: 0, scrollTop: 0 }, chatNew: { classList: { remove() {} } } });
      const ask = async (typing) => { if (typing) input.focus(); void hud.askHideChat(typing); await wait(); assert.ok(modalOpen() && !hud.chatHidden(), '묻는 동안에는 아직 보인다'); };
      await ask(true);
      assert.ok(texts(body).includes('채팅창을 숨길까요?') && texts(body).includes(mobile ? '버튼을 누르면 다시' : 'Enter 를 누르면 다시'), texts(body));
      assert.equal(document.activeElement, null, '폰의 키보드를 내린다');
      assert.equal(enterTaken(), false, 'Enter 로는 숨겨지지 않는다 (잘못 누른 줄 모르고 채팅을 열려는 Enter)');
      find(body, '취소').onclick(); await wait();
      assert.ok(!hud.chatHidden() && !modalOpen()); assert.equal(document.activeElement, input); assert.equal(input.value, '치던 글');
      input.blur(); await ask(false); find(body, '취소').onclick(); await wait();
      assert.equal(document.activeElement, null, '치던 중이 아니었으면 채팅을 열지 않는다 (걷는 키가 채팅에 들어간다)');
      await ask(false); find(body, '숨기기').onclick(); await wait();
      assert.ok(hud.chatHidden() && !modalOpen()); assert.equal(store['mv-chat-hidden'], '1');
      hud.setChatHidden(false); assert.ok(!hud.chatHidden() && !modalOpen(), '펴는 것은 바로 된다');
    }
    assert.equal(keys.size, 0);
  } finally { closeOverlays(); Object.assign(globalThis, keep); }
  const ui = read('../src/game/ui.ts');
  assert.ok(ui.includes('hide.onclick = () => void this.askHideChat(typing);'));
  assert.equal((ui.match(/setChatHidden\(true\)/g) || []).length, 2, '숨기는 곳은 둘뿐이다: 물은 뒤 · 다시 들어왔을 때 (숨겨 둔 것)');
});

test('도움말(PC): 키보드 그림의 줄 너비가 같고, 쓰는 키마다 설명이 있다', async () => {
  const { KEY_ROWS, KEY_UNITS, KEY_HELP } = await import('../src/game/helpui.ts');
  for (const [i, r] of KEY_ROWS.entries()) assert.ok(Math.abs(r.reduce((s, c) => s + (c.w ?? 1), 0) - KEY_UNITS) < 1e-9, `${i + 1}번째 줄의 너비`);
  const used = KEY_ROWS.flat().filter((c) => c.g);
  const keys = new Set(used.map((c) => c.k));
  for (const k of ['W', 'A', 'S', 'D', '↑', '↓', '←', '→', 'Shift', 'F', 'E', 'R', 'T', 'Y', 'Tab', 'Enter', 'Esc', 'Space', 'Alt', ...'123456789']) assert.ok(keys.has(k), `빛깔이 없는 키: ${k}`);
  const groups = new Set(used.map((c) => c.g));
  assert.deepEqual([...groups].sort(), KEY_HELP.map((h) => h.g).sort(), '키 묶음마다 설명 한 줄');
  // 그림의 키가 실제 입력과 같은지: 밀치기 E · 끌기 R · 말랑이 T · 유튜브 Y
  const input = read('../src/game/input.ts');
  assert.ok(input.includes("KeyE: { emote: 10 }, KeyR: { emote: 14 }, KeyT: 'toss'") && input.includes("KeyY: 'tv'"));
  assert.ok(input.includes("e.key === 'f' || e.key === 'F'") && input.includes("e.code === 'Space'") && input.includes("e.code === 'Tab'"));
  const cap = (k) => KEY_ROWS.flat().find((c) => c.k === k)?.cap;
  assert.deepEqual([cap('E'), cap('R'), cap('T'), cap('G'), cap('F'), cap('Y')], ['밀치기', '끌기', '말랑이', '말랑이', '상호작용', '유튜브']);
  // 2026-12-21: 0 키의 밀치기를 없앴다 (G 는 말랑이 키로 남기고 그림에도 적는다)
  assert.ok(input.includes("KeyG: 'toss'"));
  assert.ok(!/'0': 10/.test(input) && /KEY_EMOTE[^\n]*'9': 9 \}/.test(input), '숫자 키는 1~9 의 이모트뿐이다');
  assert.equal(KEY_ROWS.flat().find((c) => c.k === '0')?.g, undefined, '0 키에는 빛깔이 없다');
});

test('도움말(폰): 설명 글은 화면 밖으로 나가지 않고, 가리킬 버튼이 실제 화면에 있다', async () => {
  const { coachSpot, COACH_TARGETS } = await import('../src/game/helpui.ts');
  const view = { w: 402, h: 714 }, size = { w: 150, h: 22 };
  for (const side of ['left', 'above', 'below']) for (const r of [{ left: 0, top: 0, right: 40, bottom: 30 }, { left: 350, top: 600, right: 398, bottom: 650 }, { left: 180, top: 300, right: 230, bottom: 350 }]) {
    const s = coachSpot(r, side, size, view, 2);
    assert.ok(s.x >= 4 && s.x + size.w <= view.w - 4 && s.y >= 4 && s.y + size.h <= view.h - 4, `${side} ${JSON.stringify(r)}`);
  }
  const left = coachSpot({ left: 350, top: 300, right: 398, bottom: 348 }, 'left', size, view);
  assert.ok(left.x + size.w <= 350 && Math.abs(left.y + size.h / 2 - 324) < 1, '버튼의 왼쪽, 같은 높이');
  const ui = read('../src/game/ui.ts');
  for (const id of ['topbar', 'mbtns', 'mbtn-emote', 'joy', 'chat-input', 'chat-hide', 'chat-show']) {
    assert.ok(COACH_TARGETS.some((t) => t.sel.includes(`#${id}`)), `#${id}`);
    assert.ok(ui.includes(`id: '${id}'`), `화면에 없는 자리: #${id}`);
  }
  assert.ok(ui.includes("helpBtn.onclick = () => h.help();") && ui.includes("toggle.onclick = () => h.help();"), '❔ 와 채팅창의 ? 가 새 도움말을 연다');
  const help = read('../src/game/helpui.ts');
  assert.ok((help.match(/openKeyGuide\(\)/g) || []).length >= 2, 'PC·폰 둘 다 "자세히 보기"로 옛 글 목록을 연다');
});

test('내 집 창: 탭 넷. 창고 상자 앞에서 열면 창고 탭이 먼저다', () => {
  const ui = read('../src/game/homeui.ts'), world = read('../src/game/world.ts');
  assert.ok(ui.includes("[{ id: 'home', label: '🏠 집' }, { id: 'store', label: '📦 창고' }, { id: 'deco', label: '🛋 꾸미기' }, { id: 'show', label: '🏆 전시' }]"));
  assert.ok(world.includes("openHome(this, 'store')"), '창고 상자 앞의 F');
  // 칸이 들어가는 판: 드나들기·방명록은 집, 창고·겨울잠·금고는 창고, 가구·바닥·벽지는 꾸미기, 박제·사진은 전시
  const at = (s) => { const i = ui.indexOf(s); assert.ok(i >= 0, s); return i; };
  const paneAt = (i) => { const m = [...ui.slice(0, i).matchAll(/pane = panes\.(\w+);/g)].pop(); return m ? m[1] : 'home'; };
  const want = { "title('🚪 드나들기')": 'home', "title('📦 창고')": 'store', "title('😴 겨울잠')": 'store', "title('🔐 금고')": 'store', "title('📖 방명록')": 'home', "title('🛋 꾸미기')": 'deco', "title('🏆 박제 · 🖼 사진 액자')": 'show' };
  for (const [s, p] of Object.entries(want)) assert.equal(paneAt(at(s)), p, s);
  assert.ok(at("title('🔐 금고')") > at("title('😴 겨울잠')"), '창고 탭: 창고 → 겨울잠 → 금고');
  assert.ok(ui.includes('body.append(panes[tab]);'), '고른 탭의 판만 붙인다');
  assert.ok(ui.includes("if (!t) { body.append(panes.home); return; }"), '집이 없으면 탭 없이 짓기만 보인다');
});

test('신화 보상 1만: 낚시 2배와 겹쳐도 규칙의 한 마리 한도(20,000) 안이다', async () => {
  const { RARITY_POINTS, MYTHIC } = await import('../src/shared/collection.ts');
  const { CONTEST_MULT, XMAS_FISH_MULT } = await import('../src/shared/contest.ts');
  assert.equal(RARITY_POINTS[MYTHIC], 10000);
  assert.deepEqual([...RARITY_POINTS].slice(0, 4), [1, 5, 20, 100], '다른 등급은 그대로');
  const rules = read('../database.rules.json');
  const caps = [...rules.matchAll(/data\.child\('p'\)\.val\(\) : 0\) \+ (\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(caps, [20000, 20000, 20000], '낚시 주간 · 낚시 대회 · 채집 주간');
  assert.ok(RARITY_POINTS[MYTHIC] * Math.max(CONTEST_MULT, XMAS_FISH_MULT) <= 20000);
});

test('크리스마스 이벤트: 12월 24~25일 (한국 날짜). 종일 눈이 오고, 다른 날의 날씨는 그대로다', async () => {
  const { xmasEvent, xmasDouble, snowSeason } = await import('../src/shared/season.ts');
  const { weatherLevel, rainLevel, XMAS_SNOW_LEVEL } = await import('../src/shared/weather.ts');
  assert.equal(xmasEvent(kst(2026, 12, 23, 23, 59)), false);
  assert.equal(xmasEvent(kst(2026, 12, 24, 0, 0)), true);
  assert.equal(xmasEvent(kst(2026, 12, 25, 23, 59)), true);
  assert.equal(xmasEvent(kst(2026, 12, 26, 0, 0)), false);
  for (let t = kst(2026, 12, 20); t < kst(2026, 12, 30); t += 600000) {
    assert.equal(xmasEvent(t), xmasDouble(t), '낚시 2배와 같은 이틀');
    if (xmasEvent(t)) { assert.ok(weatherLevel(t) >= XMAS_SNOW_LEVEL, '종일 눈'); assert.ok(snowSeason(t), '눈 오는 철 안이라 비가 아니라 눈으로 그린다'); }
    else assert.equal(weatherLevel(t), rainLevel(t), '이벤트 밖의 날씨는 그대로');
  }
  assert.ok(XMAS_SNOW_LEVEL > 0 && XMAS_SNOW_LEVEL <= 1);
  const world = read('../src/game/world.ts'), render = read('../src/game/render.ts');
  assert.ok(world.includes('this.snowCover = (this.outdoors() || isHomeMapId(this.mapId)) && !winterMap && xmasEvent(serverNow());'), '바깥 맵과 집 앞마당에만 눈이 쌓인다 (금광·클럽은 아니다. 방 안에 풀밭 바닥이 없는 것은 tests/stay.test.mjs)');
  assert.ok(/st\.snowCover && \(.*G\.GRASS.*G\.FLOWER.*\) \? G_SNOW/.test(render), '풀밭·꽃밭 바닥만 눈 바닥으로 바꿔 그린다 (맵 데이터는 그대로)');
});

test('크리스마스 이벤트: 눈이 오는 이틀 동안만 산타가 따로 뽑힌다 (250번에 한 번)', async () => {
  const { xmasSanta, XMAS_SANTA_ONE_IN, XMAS_SANTA_ID, bugColl } = await import('../src/shared/bugs.ts');
  const { MYTHIC } = await import('../src/shared/collection.ts');
  const day = kst(2026, 12, 24, 15), off = kst(2026, 12, 26, 15);
  assert.equal(XMAS_SANTA_ONE_IN, 250);
  assert.equal(xmasSanta(off, true, () => 0), null, '이벤트 밖');
  assert.equal(xmasSanta(day, false, () => 0), null, '눈이 안 오는 곳(실내)');
  assert.equal(xmasSanta(day, true, () => 1 / XMAS_SANTA_ONE_IN), null);
  const s = xmasSanta(day, true, () => 1 / XMAS_SANTA_ONE_IN - 1e-9);
  assert.equal(s?.id, XMAS_SANTA_ID);
  assert.equal(s?.rarity, MYTHIC);
  assert.equal(bugColl.byId(XMAS_SANTA_ID)?.time, 'snow');
  let n = 0, seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 500000; i++) if (xmasSanta(day, true, rnd)) n++;
  assert.ok(n > 1700 && n < 2300, `50만 번에 2,000번 안팎: ${n}`);
  assert.ok(read('../src/game/bugs.ts').includes('xmasSanta(serverNow(), this.w.snowing()) ?? bugColl.pick('), '벌레를 뽑을 때 산타를 먼저 본다');
});

test('내 메뉴의 순서 (2026-12-21, 저장소 주인이 정한 순서). 상황에 따라 뜨는 줄은 제 짝 아래에', () => {
  const world = read('../src/game/world.ts');
  const a = world.indexOf('\n  openMyMenu(x: number, y: number): void {'), b = world.indexOf('\n  }\n', a);
  const menu = world.slice(a, b);
  const want = ['내 프로필 · 꾸미기', '닉네임 변경', '외모 변경', 'this.bday.menuText()', '도감 · 내 기록', '업적 수첩', "'🛍 상점'", "'📈 거래소'", '내 집 짓기', '이 집 방명록 쓰기', '오늘의 룰렛', '오늘의 보물 지도', '마피아 모집', '내 모닥불 끄기', '모닥불 피우기', '사진 찍기', '리스폰', "'⚙ 설정'"];
  const at = want.map((s) => { const i = menu.indexOf(s); assert.ok(i >= 0, s); return i; });
  for (let i = 1; i < at.length; i++) assert.ok(at[i] > at[i - 1], `${want[i - 1]} → ${want[i]}`);
  assert.ok(menu.trimEnd().endsWith('contextMenu(x, y, `${this.profile.nick} (나)`, items);'), '설정이 맨 끝이다 (그 뒤에 덧붙이는 줄이 없다)');
});

test('내 집 창의 탭: 단추가 아니라 탭 모양 (아래 줄 + 고른 탭만 테두리)', () => {
  const css = read('../src/styles.css');
  const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.ok(rule('.home-tabs').includes('border-bottom: 2px solid var(--accent2)'));
  assert.ok(rule('.home-tabs button').includes('background: transparent') && rule('.home-tabs button').includes('border-radius: 9px 9px 0 0'));
  assert.ok(rule('.home-tabs button.active').includes('border-bottom-color: var(--panel-solid)'), '고른 탭은 아래 줄을 끊고 내용과 이어진다');
});

test('관리자 화면: 비밀번호 초기화는 서버 도우미에 맡기고, 비밀번호 글자가 아니라 만든 값만 보낸다', () => {
  const admin = read('../src/admin/main.ts'), actions = read('../worker/src/actions.ts');
  assert.ok(admin.includes("callServer('adminSetPassword', { uid, key: pwKey(u.id, v) })"));
  assert.ok(admin.includes("text: '비밀번호 초기화'") && admin.includes("adminLog('reset-password', uid)"));
  assert.ok(/adminSetPassword: \{\n    admin: true,/.test(actions), '관리자 전용 액션');
  assert.ok(actions.includes("/^[0-9a-f]{64}$/.test(key)") && actions.includes('`sessions/${uid}`'));
  // 화면과 CLI 가 같은 식으로 값을 만든다 (다르면 초기화한 비밀번호로 로그인할 수 없다)
  const auth = read('../src/firebase/auth.ts'), cli = read('../tools/admin-cli.mjs');
  assert.ok(auth.includes('return sha256Hex(`mawaverse-pw|${idKey(id)}|${pw}`);'));
  assert.ok(cli.includes('const pwKey = (id, pw) => sha(`mawaverse-pw|${normKey(id)}|${pw}`);'));
});

test('이 시험 파일이 npm test 에 들어 있다', () => {
  assert.ok(JSON.parse(read('../package.json')).scripts.test.includes('tests/settings.test.mjs'));
});
