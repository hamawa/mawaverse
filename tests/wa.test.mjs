// v103 시험 (2026-12-22): 화폐 이름 "코인" → "와" · 상점의 하위 탭 · 도움말 숫자 키의 이모트 그림 · TAB 사용 설정 판.
// 전부 화면만 바뀐다 (서버 검사 규칙·데이터 그대로). 실행: node --test tests/wa.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) { try { return next(`${spec}.ts`, ctx); } catch { return next(`${spec}/index.ts`, ctx); } }
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
const OLD = '코인';

// 한 줄에서 줄 끝 주석(//)을 뗀다. 문자열 안의 // 는 건너뛴다
function codeOf(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; }
    else if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
  }
  return line;
}
function tsFiles(dir) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = `${dir}/${f}`;
    if (statSync(p).isDirectory()) out.push(...tsFiles(p)); else if (f.endsWith('.ts')) out.push(p);
  }
  return out;
}

test('화폐 이름: 화면에 보이는 글에 옛 이름이 남아 있지 않다 (주석은 그대로 둔다)', () => {
  const root = fileURLToPath(new URL('../src', import.meta.url)).replace(/\\/g, '/');
  // 그대로 두는 세 곳: 거래소 종목의 이름(화폐가 아니라 종목 이름이다) · 금액 입력에서 옛 이름을 봐주는 식 · 자주 묻는 질문의 찾는 말(화면에 나오지 않는다. 옛 이름으로도 찾게)
  const keep = (rel, code) => (rel.endsWith('shared/stock.ts') && code.includes('두더지코인')) || (rel.endsWith('shared/give.ts') && code.includes('(와|코인)$')) || (rel.endsWith('shared/guide.ts') && !code.replace(/ key: '[^']*'/, '').includes(OLD));
  const left = [];
  for (const p of tsFiles(root)) {
    let block = false;
    for (const [i, raw] of readFileSync(p, 'utf8').replace(/\r/g, '').split('\n').entries()) {
      const s = raw.trim();
      if (block) { if (s.includes('*/')) block = false; continue; }
      if (s.startsWith('/*') && !s.includes('*/')) { block = true; continue; }
      if (s.startsWith('*') || s.startsWith('/*')) continue;
      const code = codeOf(raw);
      if (code.includes(OLD) && !keep(p, code)) left.push(`${p.slice(root.length + 1)}:${i + 1}`);
    }
  }
  assert.deepEqual(left, [], '화면의 글은 "와"로 적는다');
});

test('화폐 이름: 금액이 앞, 단위가 뒤 ("+400와"). 금액 입력은 새 이름과 옛 이름을 다 봐준다', async () => {
  const F = await import('../src/shared/farm.ts');
  const S = await import('../src/shared/sell.ts');
  const G = await import('../src/shared/give.ts');
  assert.equal(F.gainText(1600, 4), '+1,600와 · 농사 포인트 +4P');
  assert.equal(S.sellGainText('gold', 100, 500), '+500와 · 금덩이 -100개');
  assert.equal(G.parseGive('1,000와'), 1000);
  assert.equal(G.parseGive('1,000코인'), 1000, '옛 이름으로 적어도 읽는다');
  assert.match(G.giveProblem(5000, 100, 500000), /^와가 모자랍니다/);
  assert.equal(G.gotText('철수', 500), '💰 철수 님이 500와를 줬어요!');
  // 조사가 받침 없는 글자에 맞게 바뀌었다
  const all = ['../src/game/shopui.ts', '../src/game/homeui.ts', '../src/game/duel.ts', '../src/game/poker.ts', '../src/game/world.ts'].map(read).join('\n');
  assert.ok(!/와이 모자|와을 |와은 |와으로/.test(all), '와가 · 와를 · 와는 · 와로');
  // 거래소 종목의 이름은 화폐가 아니다
  const { STOCKS } = await import('../src/shared/stock.ts');
  assert.ok(STOCKS.some((s) => s.name === '두더지코인'));
});

test('상점 하위 탭: 모자·칭호·채팅·펫·용품·장비만 나누고, 칭호는 셋 가운데 한 곳에 든다', async () => {
  const S = await import('../src/shared/shop.ts');
  const ui = read('../src/game/shopui.ts'), css = read('../src/styles.css');
  // 하위 탭이 있는 탭과 없는 탭
  const block = ui.slice(ui.indexOf('export const SHOP_SUBS'), ui.indexOf('};', ui.indexOf('export const SHOP_SUBS')));
  const tabsWithSubs = [...block.matchAll(/^ {2}(\w+): \[/gm)].map((m) => m[1]);
  assert.deepEqual(tabsWithSubs, ['hat', 'title', 'bubble', 'pet', 'fish', 'gear'], '이름표·이펙트에는 하위 탭이 없다');
  const ids = (tab) => [...block.slice(block.indexOf(`  ${tab}: [`)).split('\n')[0].matchAll(/id: '(\w+)'/g)].map((m) => m[1]);
  // 모자 탭의 하위 탭 id 는 품목 종류와 같다 (그 값으로 카드의 종류를 정한다)
  assert.deepEqual(ids('hat'), [S.HATS[0].kind, S.PINS[0].kind, S.WINGS[0].kind, S.HANDS[0].kind]);
  assert.deepEqual(ids('title'), ['fun', 'ach', 'top']);
  assert.deepEqual(ids('bubble'), [S.BUBBLES[0].kind, S.VOICES[0].kind, 'mega'], '채팅 탭: 앞의 둘은 품목 종류와 같다 (2026-12-23)');
  assert.deepEqual(ids('pet'), ['pet', 'look']);
  assert.deepEqual(ids('fish'), ['fish', 'bat', 'ticket']);
  assert.deepEqual(ids('gear'), ['fish', 'mine', 'fight']);
  // 칭호: 조건이 있으면 달성, 목록에 있으면 고급, 나머지는 재미. 빠지는 칭호가 없다
  const by = { fun: [], ach: [], top: [] };
  for (const t of S.TITLES) by[S.titleSub(t.id)].push(t.id);
  assert.equal(by.fun.length + by.ach.length + by.top.length, S.TITLES.length);
  assert.deepEqual(by.ach.sort(), [...Object.keys(S.TITLE_NEEDS), 'tt-fisher', 'tt-first'].sort(), '조건이 있는 칭호와 사고팔 수 없는 둘: 강태공(누적 1등만) · 새내기(첫걸음)');
  assert.equal(by.top.length, S.TOP_TITLES.size, '고급 칭호의 id 가 전부 실제 칭호다');
  assert.ok(by.top.includes(S.CUSTOM_TITLE_ID), '작명 칭호는 고급 칭호');
  assert.ok(by.fun.includes('tt-xmas') && by.fun.includes('tt-newyear'), '한정 칭호는 재미 칭호 탭의 맨 앞(철에만)');
  assert.equal(S.titleSub('tt-future-one'), 'fun', '새로 더하는 칭호는 재미 칭호로 간다');
  // 용품·장비는 고른 하위 탭의 줄만 붙인다
  assert.ok(ui.includes('const fishPane = (sub: string) => {') && ui.includes('const gearPane = (sub: string) => {'));
  assert.ok(ui.includes("return sub === 'mine' ? mineBox : sub === 'fight' ? fightBox : fishBox;"));
  const gear = ui.slice(ui.indexOf('const gearPane = (sub: string) => {'), ui.indexOf("return sub === 'mine' ? mineBox"));
  assert.ok(!/(?<![A-Za-z])box\.append\(/.test(gear), '장비 탭의 줄은 세 상자 가운데 하나에 들어간다');
  for (const [box, mark] of [['mineBox', "text: '⛏ 곡괭이'"], ['fishBox', 'gearRow(ROD_GOODS[0]'], ['fishBox', 'gearRow(NET_GOODS[1]'], ['fightBox', "text: '👊 밀치기'"], ['fightBox', "text: '🏅 고급 장비'"]]) {
    assert.ok(gear.includes(`${box}.append(${mark.startsWith('text') ? "el('h4', { style: 'margin:" : ''}`) && new RegExp(`${box}\\.append\\([^\\n]*${mark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(gear), `${mark} → ${box}`);
  }
  // 모양: 큰 탭은 탭 모양(한 줄), 하위 탭은 알약 단추. 폰에서는 큰 탭의 그림을 뺀다
  assert.ok(css.includes('.shop .shop-tabs { flex-wrap: nowrap;') && css.includes('border-bottom: 2px solid var(--accent2); }'));
  assert.ok(css.includes('body.mobile .shop .shop-tabs .tab-ic { display: none; }'));
  assert.ok(css.includes('.subtabs button { ') && css.includes('border-radius: 999px;'));
  // 0 키의 밀치기를 없앤 뒤(v102) 남아 있던 글
  assert.ok(!(ui + read('../src/shared/shop.ts')).includes('밀치기(0)'));
});

test('도움말(PC): 숫자 키 1~9 아래에 그 키의 이모트 그림이 있다', async () => {
  const { KEY_ROWS } = await import('../src/game/helpui.ts');
  const { EMOTES } = await import('../src/shared/config.ts');
  const keys = KEY_ROWS.flat();
  for (const k of '123456789') {
    const c = keys.find((x) => x.k === k), e = EMOTES.find((x) => x.key === k);
    assert.ok(e && e.icon, `${k} 키의 이모트`);
    assert.equal(c.pic, e.icon, `${k} 키의 그림은 이모트 버튼의 그림과 같다`);
    assert.equal(c.g, 'emote');
  }
  assert.equal(keys.find((x) => x.k === '0')?.pic, undefined, '0 키에는 그림이 없다');
  assert.equal(keys.find((x) => x.k === 'Tab')?.cap, '점수판·설정');
  const help = read('../src/game/helpui.ts'), css = read('../src/styles.css');
  assert.ok(help.includes("c.pic ? [el('b', { text: c.k }), el('small', { class: 'pic', text: c.pic })]"));
  assert.ok(css.includes('.kb-key small.pic {'));
});

test('사용 설정 판: 대회 중이 아닐 때 TAB 이 켜고 끄고, 상점의 체크 칸과 같은 값을 바꾼다', async () => {
  const { USE_ROWS } = await import('../src/game/usepanel.ts');
  assert.deepEqual(USE_ROWS.map((r) => r.id), ['bait', 'bat', 'dark', 'kick']);
  const panel = read('../src/game/usepanel.ts'), world = read('../src/game/world.ts'), shop = read('../src/game/shopui.ts'), css = read('../src/styles.css');
  // 상점 용품 탭의 체크 칸 셋과 같은 함수로 읽고 쓴다
  for (const f of ['w.baitOn', 'w.setBaitUse(on)', 'w.batOn', 'w.setBatUse(on)', 'w.darkOn', 'w.setDarkUse(on)']) assert.ok(panel.includes(f), f);
  for (const f of ['h.wallet.setBaitUse(cb.checked)', 'h.wallet.setBatUse(tCb.checked)', 'h.wallet.setDarkUse(dCb.checked)']) assert.ok(shop.includes(f), `상점의 체크 칸: ${f}`);
  // 체크 칸은 input 이 아니다: 포커스가 input 에 있으면 이동 키와 TAB 이 게임으로 오지 않는다
  assert.ok(!/el\('input'/.test(panel) && panel.includes("el('button', { class: 'up-row' }"));
  assert.ok(panel.includes('if (!e.isTrusted || this.busy) return;'), '실제 클릭만, 쓰기가 가는 중에는 한 번만');
  // TAB: 대회 중이면 점수판, 아니면 이 판
  const at = world.indexOf('private tabKey(on: boolean): void {');
  const fn = world.slice(at, world.indexOf('\n  }\n', at));
  assert.ok(at > 0 && world.includes("if (typeof a === 'object' && 'board' in a) { this.tabKey(a.board); return; }"));
  assert.ok(fn.includes('if (this.contest.active()) { this.usePanel?.close(); this.board?.hold(on); return; }'), '대회 중에는 전처럼 점수판');
  assert.ok(fn.includes('if (!on) { this.board?.hold(false); return; }'), '떼는 것으로는 닫히지 않는다 (한 번 누르면 열리고 다시 누르면 닫힌다)');
  assert.ok(fn.trimEnd().endsWith('this.toggleUse();') && world.includes('private toggleUse(): void { if (this.usePanel && (this.usePanel.shown || !modalOpen())) this.usePanel.toggle(); }'), '다른 창이 떠 있으면 새로 열지 않는다');
  assert.ok(world.includes('if (!this.hud.mobile && this.usePanel?.shown && this.contest.active()) this.usePanel.close();'), '대회가 시작되면 닫는다 (PC)');
  assert.ok(/this\.board\?\.dispose\(\); this\.usePanel\?\.close\(\);/.test(world), '게임에서 나갈 때 걷는다');
  assert.ok(css.includes('#use-panel { position: absolute; top: 84px; left: 12px;'), '점수판이 뜨던 자리');
  assert.ok(css.includes('body.mobile #use-panel { width: min(318px, calc(100vw - 84px)); }'), '폰: 오른쪽 버튼 열에 닿지 않는다');
});

test('사용 설정 판의 날라차기: 누르면 장착, 다시 누르면 해제. 옆에는 가진 농사 포인트로 찰 수 있는 횟수', async () => {
  const { UsePanel, USE_ROWS } = await import('../src/game/usepanel.ts');
  const node = () => {
    const cls = new Set();
    return {
      kids: [], textContent: '', dataset: {}, attrs: {}, append(...n) { this.kids.push(...n); }, setAttribute(k, v) { this.attrs[k] = v; }, blur() {}, remove() { this.gone = true; },
      set className(v) { cls.clear(); for (const c of v.split(' ')) if (c) cls.add(c); }, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, has: (c) => cls.has(c),
    };
  };
  const hud = node(), prev = globalThis.document;
  globalThis.document = { createElement: node, getElementById: (id) => (id === 'hud' ? hud : null) };
  try {
    const subs = { wallet: new Set(), farm: new Set() }, listen = (k) => (f) => { subs[k].add(f); return () => subs[k].delete(f); };
    const wallet = { baitOn: true, bait: 1250, batOn: false, bats: 7, darkOn: true, darks: 3, setBaitUse: async (on) => { wallet.baitOn = on; }, setBatUse: async (on) => { wallet.batOn = on; }, setDarkUse: (on) => { wallet.darkOn = on; }, listen: listen('wallet') };
    let kick = false, left = 39;
    const p = new UsePanel({ wallet, kick: { on: () => kick, set: (on) => { kick = on; }, left: () => left, listen: listen('farm') } });
    p.toggle();
    const rows = hud.kids[0].kids[1].kids, k = rows[USE_ROWS.findIndex((r) => r.id === 'kick')], count = (r) => r.kids[2].textContent;
    assert.deepEqual(rows.map(count), ['1,250개', '7개', '3개', '39번 남음']);
    assert.deepEqual(rows.map((r) => r.has('on')), [true, false, true, false]);
    await k.onclick({ isTrusted: false }); assert.equal(kick, false, '실제 클릭만');
    await k.onclick({ isTrusted: true }); assert.equal(kick, true); assert.ok(k.has('on') && k.attrs['aria-checked'] === 'true', '장착');
    await k.onclick({ isTrusted: true }); assert.equal(kick, false); assert.ok(!k.has('on') && k.attrs['aria-checked'] === 'false', '해제');
    left = 38; for (const f of subs.farm) f(); assert.equal(count(k), '38번 남음', '한 번 차면 (농사 포인트가 바뀌면) 바로 준다');
    kick = true; p.sync(); assert.ok(k.has('on'), '상점에서 장착해도 따라 바뀐다');
    wallet.bait = 1249; for (const f of subs.wallet) f(); assert.equal(count(rows[0]), '1,249개');
    p.toggle(); assert.equal(p.shown, false); assert.ok(hud.kids[0].gone); assert.deepEqual([subs.wallet.size, subs.farm.size], [0, 0], '닫으면 구독을 거둔다');
    p.sync(); assert.equal(p.shown, false, '닫혀 있을 때 상점에서 바꿔도 판이 뜨지 않는다');
  } finally { globalThis.document = prev; }
  // 게임 쪽: 상점의 장착 단추와 같은 값이고, 횟수는 한 번 찰 때 드는 포인트로 나눈다
  const world = read('../src/game/world.ts');
  assert.ok(world.includes('kick: { on: () => this.kickOn, set: (on) => this.setKick(on), left: () => Math.floor(this.farm.points / KICK_SPEND_POINTS), listen: (f) => this.farm.listen(f) },'));
  assert.ok(world.includes('kick: { on: () => this.kickOn, set: (on) => this.setKick(on), points: () => this.farm.points },'), '상점');
  const at = world.indexOf('  setKick(on: boolean): void {'); assert.ok(world.slice(at, world.indexOf('\n  }\n', at)).includes('this.usePanel?.sync();'));
});

test('이 시험 파일이 npm test 에 들어 있다', () => {
  assert.ok(JSON.parse(read('../package.json')).scripts.test.includes('tests/wa.test.mjs'));
});
