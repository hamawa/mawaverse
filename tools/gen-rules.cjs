// 치팅 방지 규칙 생성기 (지갑·보유·착용·입장 버전). 사용: node tools/gen-rules.cjs sandbox|final|strip  → 그 뒤 npm run deploy:rules
//  sandbox: 지금 규칙은 그대로 두고, 같은 새 규칙을 시험용 경로 rtest/ 아래에 덧붙인다 (실서비스 영향 없음)
//  final  : 실제 경로(wallet, users/own·eq, players)에 새 규칙을 적용하고 rtest 는 뺀다
//  strip  : rtest 만 뺀다
const fs = require('fs');
const FILE = require('path').join(__dirname, '..', 'database.rules.json');
const mode = process.argv[2];
// 줄 끝은 LF 로 맞춰 읽는다: 윈도우 작업 폴더(CRLF)에서 돌리면 블록을 잘라 낼 때마다 \r 이 한 글자씩 남아 쌓였다 (저장소의 파일은 LF)
let t = fs.readFileSync(FILE, 'utf8').replace(/\r/g, '');

// ---- 식 조립 ----
const d = (k, def = '0') => `(data.child('${k}').exists() ? data.child('${k}').val() : ${def})`;
const n = (k, def = '0') => `(newData.child('${k}').exists() ? newData.child('${k}').val() : ${def})`;
const dE = `(newData.child('e').val() - ${d('e')})`;      // 이번 쓰기의 획득량
const dS = `(${n('sp')} - ${d('sp')})`;                    // 이번 쓰기의 사용량
const TODAY = `((now + 32400000) - (now + 32400000) % 86400000)`; // KST 오늘 0시(ms)
const price = (id) => `root.child('config/prices/${id}').val()`;
const priceB = `root.child('config/prices/' + newData.child('b').val()).val()`;
const sameAr = `${n('ar')} == ${d('ar')}`, sameAb = `${n('ab')} == ${d('ab')}`, baitNoUp = `${n('bait')} <= ${d('bait')}`;
const bIs = (id) => `newData.child('b').val() == '${id}'`;
// 펫 종류 (shared/shop.ts 의 PET_IDS 와 같아야 한다). 먹이 쓰기에서 pp 에 적은 펫만 px 가 오르고 나머지는 그대로
const PET_IDS = ['petdog', 'petcat', 'petchick', 'petrabbit', 'petslime', 'petturtle', 'pethamster', 'petparrot', 'petmole', 'pethedgehog', 'petpenguin', 'petraccoon', 'petbat', 'petrobot', 'petghost', 'petdragon', 'petpanda', 'petfox', 'petoctopus', 'petbee', 'petfrog', 'petsheep', 'petowl', 'petfirefly', 'petsnow', 'petbone', 'pettofu', 'petpig', 'petmushroom', 'petdice', 'petginger'];
const PET_FOOD_STEP = 4;  // 먹이 하나마다 다음 먹이 +4 코인 (shared/shop.ts 의 PET_FOOD_STEP 과 같아야 한다)
const ROULETTE_MAX = 20000; // 룰렛 한 번의 최고 당첨 (shared/roulette.ts 의 ROULETTE_MAX 와 같아야 한다. tests/ambience.test.mjs 가 대조)
const pxSame = PET_IDS.map((id) => `${n('px/' + id)} == ${d('px/' + id)}`).join(' && ');
// 강화 주문서(es)·성(rs): 안 사면 es 는 늘 수 없고, rs 는 "es 가 1 줄어드는 쓰기"에서만 +1 또는 0 으로 바뀐다 (2026-11-10)
const esNoUp = `${n('es')} <= ${d('es')}`, rsSame = `${n('rs')} == ${d('rs')}`;
// 금광·킹 낚싯대 (2026-11-11). gn: 금덩이, ga: 마지막 채광 시각, ks: 킹 낚싯대 성. 아래 세 값은 shared/mine.ts·shared/shop.ts 와 같아야 한다
const MINE_GAP_MS = 2500, MINE_MAX = 3, KING_CRAFT_GOLD = 100;
// 금덩이가 함께 드는 품목 (2026-11-18): 품목 id → 금덩이 수. shared/shop.ts 의 GOLD_COST 와 같아야 한다 (tests/mine.test.mjs 가 대조). id 는 gg 로 시작한다
const GOLD_GOODS = { gg40: 200, gg41: 500, ggname: 1000, ggrose: 3000, ggwhite: 3000, ggchamp: 3000, gggreen: 3000, ggblack: 3000, gghouse4: 1000 };
const gnSame = `${n('gn')} == ${d('gn')}`, gaSame = `${n('ga')} == ${d('ga')}`, ksSame = `${n('ks')} == ${d('ks')}`;
// 캔 것 팔기 (2026-12-14, shared/sell.ts): 보통 획득(noSpend 의 마지막 갈래)에서는 금덩이가 줄 수 있다 (금덩이를 팔아 코인을 받는 쓰기). 늘 수는 없다: 느는 길은 채광(mineW)뿐이다.
//  받는 코인은 보지 않는다 (획득 금액은 원래 보지 않는다). 그 밖의 갈래(구매·강화·환급 등)는 전처럼 gnSame 이다
const gnNoUp = `${n('gn')} <= ${d('gn')}`;
// 빠따(bt): b='bat' 결제에서만 늘고, 그 밖의 쓰기에서는 줄기만 한다 (방어를 깨는 밀치기·말랑이·끌기 쓰기가 줄인다. 2026-11-11)
// 어둠의 빠따(bd, 2026-11-17): 빠따와 같은 식이다. b='darkbat' 결제에서만 늘고, 그 밖의 쓰기에서는 줄기만 한다 (b=2 가 붙은 밀치기·말랑이·끌기 쓰기가 줄인다).
// "빠따가 안 늘었다"를 묻는 모든 분기가 두 칸을 같이 보게 btNoUp 에 넣었다
const bdNoUp = `${n('bd')} <= ${d('bd')}`;
const btNoUp = `${n('bt')} <= ${d('bt')} && ${bdNoUp}`;
// 곡괭이 단계 pi (shared/mine.ts. 포커의 지갑 pk 와 이름이 겹쳐 pi 를 쓴다): b='pick' 업그레이드 쓰기가 아니면 어느 쓰기에서도 그대로여야 한다
const PICK_MAX = 10, PICK_COST_UNIT = 1000; // shared/mine.ts 와 같아야 한다 (tests/mine.test.mjs 가 대조)
const piSame = `${n('pi')} == ${d('pi')}`;
const kingSame = `${gnSame} && ${gaSame} && ${ksSame} && ${piSame}`; // 채광·제작·킹 강화·업그레이드 쓰기가 아니면 모두 그대로 (다른 구매에 끼워 넣지 못하게)
const enhance = `(${n('es')} == ${d('es')} - 1 && (${n('rs')} == ${d('rs')} + 1 || ${n('rs')} == 0) && ${n('rs')} <= 30 && ${kingSame})`;
// 킹 낚싯대 강화: 주문서 1장과 금덩이 1개가 같이 줄 때만 킹 성이 +1 또는 0
const kEnhance = `(${n('es')} == ${d('es')} - 1 && ${n('gn')} == ${d('gn')} - 1 && (${n('ks')} == ${d('ks')} + 1 || ${n('ks')} == 0) && ${n('ks')} <= 30 && ${rsSame} && ${gaSame} && ${piSame})`;
// 채광: 금덩이가 1~(MINE_MAX + floor(내 지갑의 곡괭이 단계 / 2)) 개 늘고, 채광 시각은 지금이며 지난 채광에서 MINE_GAP_MS 이상 지났다. 코인·주문서·성·곡괭이 단계는 그대로
const mineW = `(${n('gn')} > ${d('gn')} && ${n('gn')} - ${d('gn')} <= ${MINE_MAX} + (${d('pi')} - ${d('pi')} % 2) / 2 && (${n('gn')} - ${d('gn')}) % 1 == 0 && newData.child('ga').val() == now && (!data.child('ga').exists() || now - data.child('ga').val() >= ${MINE_GAP_MS}) && ${dE} == 0 && ${n('es')} == ${d('es')} && ${rsSame} && ${ksSame} && ${piSame})`;
// 슬롯 방의 즉석 게임(슬롯·홀짝)은 2026-12-21 에 서버 도우미로 옮겼다(worker/src/slots.ts): 지갑 식의 베팅·정산 갈래와 그 칸(ik·ib·ip·it·ic)의 "안 바뀜" 조건을 걷어 냈다.
//  그 다섯 칸은 walletBlock 에서 "그대로 두거나 지우기만" 받는다. 되살리지 말 것
// (1:1 내기 dl·dc · 인디언 포커 pk·ps·pc · 경마공원 kd·kb·kt·kn·kr 의 지갑 갈래는 2026-12-21 에 뺐다: 서버 도우미가 한다. 그 칸들은 아래 walletBlock 의 "옛 칸")

function walletValidate(pre = '') {
  const base = `newData.hasChildren(['c', 'e']) && newData.child('c').isNumber() && newData.child('e').isNumber() && newData.child('c').val() >= 0`;
  const mono = `${dE} >= 0 && ${dS} >= 0`; // 누적 획득·누적 사용은 줄지 않는다
  // 잔액 증가 ≤ 획득 − 사용
  const balance = `newData.child('c').val() - ${d('c')} <= ${dE} - ${dS}`;
  // 획득 (2026-11-10 속도 상한 삭제: 한 번 200·10분 3000 상한과 신화 md 분기를 없앴다. 정상 플레이에서 지급이 막히는 일이 있어서. 옛 wt/we/md 칸은 숫자면 그대로 둔다)
  //  - 룰렛: 날짜(rd)가 오늘로 바뀌는 쓰기 한 번에 ROULETTE_MAX 까지 (shared/roulette.ts 와 같은 값. 2026-12-03 v79 에 1000 → 20000)
  //  - 보통 획득: rd 가 그대로인 쓰기 (금액 제한 없음)
  //  (옛 5마리 경마의 배당 수령 갈래와 cr·cb·ch·ca 조건은 2026-12-01 에 뺐다: 판은 11-24 에 없앴고 안 받은 배당이 없었다)
  const roulette = `(${n('rd')} != ${d('rd')} && ${n('rd')} == ${TODAY} && ${dE} <= ${ROULETTE_MAX})`;
  const normal = `(${n('rd')} == ${d('rd')})`;
  // 사용: 안 썼으면 구매 표시(b)·자동 버프·미끼·주문서 증가·펫 먹이·성 변경 불가(강화 쓰기만 예외). 썼으면 b 에 산 품목을 적고 금액이 가격표와 정확히 같아야 한다
  // 선물 대상 gt 는 구매 쓰기에서만 바뀐다 (안 쓰면 그대로). 그래서 한 번 결제로 나와 상대 둘 다 등록하는 일이 없다
  // 펫 먹이 칸(px)은 분기마다 넣지 않고 맨 위에서 한 번 묻는다(규칙 크기, 2026-11-24): px 가 바뀌어도 되는 쓰기는 먹이 결제(b='petfood', 사용 > 0)뿐이고,
  //  그 쓰기를 통과시킬 수 있는 분기는 feed 하나다 (noSpend 는 사용 0, 다른 결제 분기는 b 가 다르다). 그 밖의 분기는 전부 pxSame 을 요구했었다
  const gearSame = `${esNoUp} && ${rsSame} && ${kingSame} && ${btNoUp}`;
  // 성은 강화 쓰기에서만 바뀐다. 예외: 그 낚싯대가 보관함에 없으면 주문서 없이 0 으로 되돌릴 수 있다 (2026-11-11. 낚싯대 없이 성만 남은 지갑을 클라이언트가 접속할 때 바로잡는다)
  const rsKeep = `(${rsSame} || (${n('rs')} == 0 && root.child('${pre}users/' + auth.uid + '/own/rod2').val() != true))`;
  const ksKeep = `(${ksSame} || (${n('ks')} == 0 && root.child('${pre}users/' + auth.uid + '/own/rod3').val() != true))`; // 먹이·주문서·성·금덩이: 그 전용 쓰기가 아니면 그대로 (es 는 소모만)
  // 구매 표시(b)는 안 쓰면 그대로. 예외: 강화에 실패해 낚싯대가 부서지는 쓰기(주문서 −1, 성 0)는 b 를 지울 수 있다.
  //  b 가 그 낚싯대로 남아 있으면 부서진 뒤에도 보유 등록 규칙(own: b 가 그 품목)이 통과해 공짜로 되살릴 수 있었다 (2026-11-11 수정)
  const bKeep = `(${n('b', "''")} == ${d('b', "''")} || (!newData.child('b').exists() && ${n('es')} == ${d('es')} - 1 && (${n('rs')} == 0 || ${n('ks')} == 0)))`;
  const noSpend = `(${dS} == 0 && ${bKeep} && ${n('gt', "''")} == ${d('gt', "''")} && ${sameAr} && ${sameAb} && ${baitNoUp} && ${btNoUp} && (${enhance} || ${kEnhance} || ${mineW} || (${esNoUp} && ${gnNoUp} && ${gaSame} && ${piSame} && ${rsKeep} && ${ksKeep})))`;
  const buyBait = `(${bIs('bait')} && ${n('bait')} > ${d('bait')} && ${dS} == ${price('bait')} * (${n('bait')} - ${d('bait')}) && ${sameAr} && ${sameAb} && ${gearSame})`;
  // 강화 주문서 묶음 구매: es 가 늘어난 만큼 × 가격 (2026-11-10)
  const buyScroll = `(${bIs('scroll')} && ${n('es')} > ${d('es')} && ${dS} == ${price('scroll')} * (${n('es')} - ${d('es')}) && ${sameAr} && ${sameAb} && ${baitNoUp} && ${rsSame} && ${kingSame} && ${btNoUp})`;
  // 빠따 묶음 구매: bt 가 늘어난 만큼 × 가격 (2026-11-11)
  const buyBat = `(${bIs('bat')} && ${n('bt')} > ${d('bt')} && ${dS} == ${price('bat')} * (${n('bt')} - ${d('bt')}) && ${bdNoUp} && ${sameAr} && ${sameAb} && ${baitNoUp} && ${esNoUp} && ${rsSame} && ${kingSame})`;
  // 날라차기는 코인이 들지 않는다 (2026-12-03 저장소 주인 결정: 농사 포인트 5P 만. 그 전에는 b='kick' 으로 어둠의 빠따 가격만큼 내는 갈래가 여기 있었다).
  //  아래 buyOne 의 "b 가 kick 이 아니다"는 남겨 뒀다: 그 표시로는 아무것도 살 수 없다
  // 어둠의 빠따 묶음 구매: bd 가 늘어난 만큼 × 가격 (2026-11-17). 보통 빠따(bt)는 같이 늘지 않는다
  const buyDark = `(${bIs('darkbat')} && ${n('bd')} > ${d('bd')} && ${dS} == ${price('darkbat')} * (${n('bd')} - ${d('bd')}) && ${n('bt')} <= ${d('bt')} && ${sameAr} && ${sameAb} && ${baitNoUp} && ${esNoUp} && ${rsSame} && ${kingSame})`;
  // 킹 낚싯대 제작 (2026-11-11): 값은 가격표대로, 명품 성이 30(그대로)이고 명품 낚싯대를 가지고 있으며, 금덩이가 정확히 KING_CRAFT_GOLD 만큼 줄고, 킹 성은 0. 선물(gt) 불가
  const craft = `(${bIs('rod3')} && ${dS} == ${price('rod3')} && ${d('rs')} == 30 && ${rsSame} && root.child('${pre}users/' + auth.uid + '/own/rod2').val() === true && ${n('gn')} == ${d('gn')} - ${KING_CRAFT_GOLD} && ${n('ks')} == 0 && !newData.child('gt').exists() && ${gaSame} && ${piSame} && ${sameAr} && ${sameAb} && ${baitNoUp} && ${esNoUp} && ${btNoUp})`;
  // 곡괭이 업그레이드 (코인 전용·확정): b='pick', 단계가 정확히 +1(최대 PICK_MAX), 사용액이 정확히 PICK_COST_UNIT·단계². 금덩이·주문서·보유 품목은 안 건드리고 선물(gt)도 불가. 최신 단계에서 한 단계씩만
  const pickUp = `(${bIs('pick')} && ${n('pi')} == ${d('pi')} + 1 && ${n('pi')} <= ${PICK_MAX} && ${dS} == ${PICK_COST_UNIT} * ${n('pi')} * ${n('pi')} && !newData.child('gt').exists() && ${rsSame} && ${ksSame} && ${gnSame} && ${gaSame} && ${sameAr} && ${sameAb} && ${n('bait')} == ${d('bait')} && ${n('es')} == ${d('es')} && ${n('bt')} == ${d('bt')})`;
  // 펫 먹이 = 구매와 동시에 먹이기 (2026-11-10): pp 에 적은 펫의 px 만 k 개 오르고 나머지 펫은 그대로.
  //  가격은 먹은 수에 비례해 오른다 (shared/shop.ts foodCost 와 같은 식): 사용액 == 기본가 × k + STEP × (k × 먹은 수 + k(k−1)/2)
  const PX = `newData.child('px/' + newData.child('pp').val()).val()`, PXD = `(data.child('px/' + newData.child('pp').val()).exists() ? data.child('px/' + newData.child('pp').val()).val() : 0)`;
  const K = `(${PX} - ${PXD})`;
  const feedCost = `(${price('petfood')} * ${K} + ${PET_FOOD_STEP} * (${K} * ${PXD} + ${K} * (${K} - 1) / 2))`;
  const feed = `(${bIs('petfood')} && newData.child('pp').isString() && ${price('petfood')} > 0 && newData.child('px/' + newData.child('pp').val()).isNumber() && ${K} >= 1 && ${K} % 1 == 0 && ${dS} == ${feedCost} && (${PET_IDS.map((id) => `(newData.child('pp').val() == '${id}' || ${n('px/' + id)} == ${d('px/' + id)})`).join(' && ')}) && ${sameAr} && ${sameAb} && ${baitNoUp} && ${esNoUp} && ${rsSame} && ${kingSame} && ${btNoUp})`;
  // 자동 버프 품목은 autoreel/autoreel30/autoreel60, autobug/autobug30/autobug60 (2026-11-09: 30분·1시간 추가). 그 구매 쓰기에서만 ar/ab 가 바뀔 수 있다
  // 금덩이가 함께 드는 품목 (2026-11-18): 보통 구매와 같은 분기에서 금덩이 칸만 갈라 본다 (분기를 따로 두면 "그 밖의 칸은 그대로" 조건이 통째로 되풀이돼 5KB 가 든다).
  //  b 가 gg 로 시작하면 금덩이가 정확히 그 품목의 수만큼 줄어야 하고(모자라면 음수가 되어 거부) 선물(gt)은 안 된다. 그 밖의 품목은 지금까지처럼 금덩이가 그대로여야 한다
  const goldPart = `(newData.child('b').val().beginsWith('gg') ? (!newData.child('gt').exists() && ${n('gn')} >= 0 && (${Object.entries(GOLD_GOODS).map(([id, g]) => `(${bIs(id)} && ${n('gn')} == ${d('gn')} - ${g})`).join(' || ')})) : ${gnSame})`;
  const gearSameGold = `${esNoUp} && ${rsSame} && ${goldPart} && ${gaSame} && ${ksSame} && ${piSame} && ${btNoUp}`; // gearSame 에서 금덩이 칸만 goldPart 로 바꾼 것
  const buyOne = `(newData.child('b').val() != 'bait' && newData.child('b').val() != 'derby' && newData.child('b').val() != 'scroll' && newData.child('b').val() != 'petfood' && newData.child('b').val() != 'rod3' && newData.child('b').val() != 'pick' && newData.child('b').val() != 'bat' && newData.child('b').val() != 'darkbat' && newData.child('b').val() != 'kick' && newData.child('b').val() != 'slot' && newData.child('b').val() != 'oddeven' && newData.child('b').val() != 'duel' && newData.child('b').val() != 'poker' && ${dS} == ${priceB} && ${baitNoUp} && ${gearSameGold} && (newData.child('b').val().beginsWith('autoreel') || ${sameAr}) && (newData.child('b').val().beginsWith('autobug') || ${sameAb}))`;
  const spend = `(${noSpend} || (${dS} > 0 && newData.child('b').isString() && (${buyBait} || ${buyScroll} || ${buyBat} || ${buyDark} || ${feed} || ${craft} || ${pickUp} || ${buyOne})))`;
  // 성(rs)을 올리려면 명품 낚싯대를 가지고 있어야 한다 (킹 성 ks 는 킹 낚싯대). 성이 그대로인 쓰기에는 묻지 않는다:
  //  예전엔 "성 > 0 이면 보유"를 모든 쓰기에 물어서, 낚싯대 없이 성만 남은 지갑은 코인 획득·구매까지 전부 거부됐다 (2026-11-11 실제 발생)
  const rodOwned = `(${rsSame} || ${n('rs')} == 0 || root.child('${pre}users/' + auth.uid + '/own/rod2').val() === true) && (${ksSame} || ${n('ks')} == 0 || root.child('${pre}users/' + auth.uid + '/own/rod3').val() === true)`;
  // 관리자 지급(관리자 페이지의 코인 지급/회수): 관리자가 쓰는 지갑은 형식만 보고 나머지 검사를 건너뛴다. 지급 표시 gf 는 관리자만 바꿀 수 있다
  const admin = `root.child('admins/' + auth.uid).val() === true`;
  const gfSame = `newData.child('gf/at').val() == data.child('gf/at').val() && newData.child('gf/n').val() == data.child('gf/n').val()`;
  return `${base} && (${admin} || (${mono} && ${balance} && (${roulette} || ${normal}) && (${pxSame} || (${bIs('petfood')} && ${dS} > 0)) && ${spend} && ${rodOwned} && ${gfSame}))`;
}

const q = (s) => JSON.stringify(s);
function walletBlock(pre, ind) {
  const I = ind, J = ind + '  ', K = ind + '    ';
  const child = (k, v) => `${K}${q(k)}: { ".validate": ${q(v)} }`;
  return [
    `${I}"wallet": {`,
    ...(pre ? [] : [`${J}".read": "auth != null && root.child('admins/' + auth.uid).val() === true",`]), // 관리자 의심 지표 탭이 지갑 전체를 읽는다
    `${J}"$uid": {`,
    ...(pre ? [`${K}".write": "auth != null && (auth.uid == $uid || root.child('admins/' + auth.uid).val() === true)",`] : [
      `${K}".read": "auth != null && (auth.uid == $uid || root.child('admins/' + auth.uid).val() === true)",`,
      `${K}".write": "auth != null && (auth.uid == $uid || root.child('admins/' + auth.uid).val() === true)",`,
    ]),
    `${K}".validate": ${q(walletValidate(pre))},`,
    [
      child('c', 'newData.isNumber() && newData.val() >= 0'),
      child('e', 'newData.isNumber() && newData.val() >= 0'),
      child('sp', 'newData.isNumber() && newData.val() >= 0'),
      child('bait', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 999'),
      child('ar', 'newData.isNumber() && newData.val() <= now + 3660000'), // 자동 버프는 남은 시간 포함 최대 1시간 (+1분 여유)
      child('ab', 'newData.isNumber() && newData.val() <= now + 3660000'),
      child('bu', 'newData.isBoolean()'),
      child('rd', 'newData.isNumber() || (newData.isString() && newData.val().length == 8)'),
      child('b', 'newData.isString() && newData.val().length <= 20'),
      child('gt', 'newData.isString() && newData.val().length <= 40'), // 선물 받는 사람 uid
      // 옛 5마리 경마의 칸 (2026-12-01 에 판·규칙을 걷어 냈다): 지갑에 남아 있는 값은 그대로 두거나 지우기만 된다. 새로 만들거나 바꿀 수 없다.
      //  이 네 줄을 없애려면 먼저 모든 지갑에서 이 칸을 지워야 한다 (지갑은 모르는 칸을 막는다: 남아 있으면 그 지갑을 통째로 쓰는 구매·강화가 거부된다)
      ...['cb', 'ch', 'ca', 'cr'].map((k) => child(k, 'newData.val() === data.val()')),
      `${K}"px": { "$pet": { ".validate": "newData.isNumber() && newData.val() >= 0" } }`, // 펫별 누적 먹이 (2026-11-10)
      child('pp', 'newData.isString() && newData.val().length <= 20'),  // 마지막으로 먹인 펫
      child('es', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 999'), // 강화 주문서 개수
      child('rs', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 30'),  // 명품 낚싯대 성
      child('gn', 'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 == 0'), // 금덩이 (2026-11-11)
      child('ga', 'newData.isNumber() && newData.val() <= now'),                         // 마지막 채광 시각
      child('ks', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 30'),  // 킹 낚싯대 성
      child('pi', `newData.isNumber() && newData.val() >= 0 && newData.val() <= ${PICK_MAX} && newData.val() % 1 == 0`), // 곡괭이 단계
      child('bt', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 999 && newData.val() % 1 == 0'), // 빠따 개수 (2026-11-11)
      child('bd', 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 999 && newData.val() % 1 == 0'), // 어둠의 빠따 개수 (2026-11-17)
      child('bo', 'newData.isBoolean()'),                                               // 빠따 자동 사용
      // 슬롯 방의 즉석 게임이 쓰던 칸 (2026-12-21 에 서버 도우미로 옮겼다): 옛 5마리 경마의 칸과 같게, 남아 있는 값은 그대로 두거나 지우기만 된다.
      //  이 다섯 줄을 없애려면 먼저 모든 지갑에서 이 칸을 지워야 한다 (옮긴 날 admin SDK 로 지웠다. 그 뒤에 접속하지 않은 옛 화면이 다시 만들 길은 없다: 새로 만드는 쓰기가 거부된다)
      ...['ik', 'ib', 'ip', 'it', 'ic'].map((k) => child(k, 'newData.val() === data.val()')),
      // 1:1 내기(dl·dc) · 인디언 포커(pk·ps·pc) · 경마공원 환급(kn·kr)이 쓰던 칸 (2026-12-21 에 서버 도우미로 옮겼다): 남아 있는 값은 그대로 두거나 지우기만 된다.
      // 경마공원의 kd·kb·kt(그 경주에 산 금액과 마지막 마권 번호)는 서버 도우미가 살 때 적는다: 화면은 읽기만 하고, 지갑을 통째로 쓰는 구매·강화가 그 값을 그대로 실어 보낸다
      ...['dl', 'dc', 'pk', 'ps', 'pc', 'kd', 'kb', 'kt', 'kn', 'kr'].map((k) => child(k, 'newData.val() === data.val()')),
      `${K}"gf": { "n": { ".validate": "newData.isNumber()" }, "at": { ".validate": "newData.isNumber()" }, "$other": { ".validate": false } }`,
      child('ad', 'newData.isNumber()'),
      child('an', 'newData.isNumber()'),
      child('bn', 'newData.isNumber()'),
      `${K}"$other": { ".validate": false }`,
    ].join(',\n'),
    `${J}}`,
    `${I}}`,
  ].join('\n');
}
// ---- 인디언 포커 (2026-11-12. 2026-12-21 부터 판을 고치는 것은 서버 도우미: worker/src/poker.ts) ----
// 판 pkh/{hid}, 카드 pkc/{hid}/{a|b}, 테이블 pkt/{t1|t2}. 화면은 읽기만 한다 (쓰기 규칙이 없다 = 서버 도우미만 쓴다).
// 카드를 숨기는 것은 여전히 이 읽기 규칙이다: 내 카드(pkc/{hid}/{내 자리})는 나만 못 읽는다. 공개(show)·종료(done) 뒤에는 모두 읽는다
function pokerBlocks(ind) {
  const I = ind, J = ind + '  ', K = ind + '    ';
  const cardNode = (side, other) => `${K}"${side}": { ".read": ${q(`auth != null && (root.child('pkh/' + $hid + '/${other}').val() == auth.uid || root.child('pkh/' + $hid + '/st').val() == 'show' || root.child('pkh/' + $hid + '/st').val() == 'done')`)} }`;
  return [
    `${I}"pkh": { ".read": "auth != null" },`,
    `${I}"pkc": {`,
    `${J}"$hid": {`,
    cardNode('a', 'b') + ',',
    cardNode('b', 'a'),
    `${J}}`,
    `${I}},`,
    `${I}"pkt": { ".read": "auth != null" }`,
  ].join('\n');
}
// ---- 경마공원 (2026-11-24. 2026-12-21 부터 구매·결과·환급은 서버 도우미: worker/src/derby.ts) ----
//  race/x/{n}             결과 { at, o, a, b, c, e } (마감 뒤에 서버 도우미가 난수로 뽑아 적는다. 미리 올려 두는 숨은 결과표는 없다)
//  race/t/{n}/{uid}/{nn}  마권 { t, s1, s2?, a, od }
//  race/u/{uid}/{n}       장부 { i 받을 것이 남았다 · s 산 금액 · c 장 수 · {nn}: true 받은 마권 }. 접속할 때의 환급 확인이 i 가 켜진 경주만 읽는다(색인)
// 화면은 읽기만 한다 (쓰기 규칙이 없다). 이용 시간 차단 중에도 읽을 수 있던 예외(gen-gate 의 DERBY)와 환급용 지갑 쓰기 예외는 같이 없앴다:
//  차단 시간에는 게임에 들어올 수 없고, 못 받은 적중금은 다음에 들어왔을 때 서버 도우미가 준다
function derbyBlocks(ind) {
  const I = ind, J = ind + '  ', K = ind + '    ';
  const own = q(`auth != null && (auth.uid == $uid || root.child('admins/' + auth.uid).val() === true)`);
  return [
    `${I}"race": {`,
    `${J}"x": { "$n": { ".read": "auth != null" } },`,
    `${J}"t": { "$n": { "$uid": { ".read": ${own} } } },`,
    `${J}"u": {`,
    `${K}"$uid": { ".read": ${own}, ".indexOn": ["i"] }`,
    `${J}}`,
    `${I}}`,
  ].join('\n');
}
// 보유: 이미 가진 것이거나, 지갑의 마지막 구매 표시(b)가 이 품목일 때만 (b 는 가격을 정확히 낸 쓰기에서만 바뀐다).
// 본인 등록은 선물 대상(gt)이 없을 때만, 남(선물한 사람)의 등록은 그 사람 지갑의 b 가 이 품목이고 gt 가 받는 사람일 때만 (2026-11-09 선물)
const myBuy = (pre) => `(auth.uid == $uid && root.child('${pre}wallet/' + $uid + '/b').val() == $item && !root.child('${pre}wallet/' + $uid + '/gt').exists())`;
const giftBuy = (pre) => `(auth.uid != $uid && root.child('${pre}wallet/' + auth.uid + '/b').val() == $item && root.child('${pre}wallet/' + auth.uid + '/gt').val() == $uid)`;
// 가진 칸(true)을 false 로 내리는 것은 주인만 한다 (2026-11-26. 치장템 판매가 이렇게 내린다: 지우지 않고 false 로 두어 "팔았다"는 표시로 쓴다).
// 전에는 가진 칸이면 누가 어떤 값으로 쓰든 받아서, 고친 화면이 남의 물건을 false 로 바꿔 없앨 수 있었다
const ownRule = (pre) => `newData.isBoolean() && ((data.val() === true && (newData.val() === true || auth.uid == $uid)) || (newData.val() === true && (${myBuy(pre)} || ${giftBuy(pre)})))`;
// 선물받은 품목 표시: 선물한 사람만 쓴다 (본인이 자기 물건을 선물로 둔갑시켜 의심 지표에서 빼지 못하게)
const giftsRule = (pre) => `newData.val() === true && ${giftBuy(pre)}`;
// 마지막 선물 표시 (받는 사람 알림용): 선물한 사람이 결제한 그 품목으로만
const giftMarkRule = (pre) => `newData.child('f').val() == auth.uid && auth.uid != $uid && newData.child('fn').isString() && newData.child('i').isString() && root.child('${pre}wallet/' + auth.uid + '/b').val() == newData.child('i').val() && root.child('${pre}wallet/' + auth.uid + '/gt').val() == $uid && newData.child('at').isNumber() && (!newData.hasChild('m') || (newData.child('m').isString() && newData.child('m').val().length <= 40))`;
const ownsStr = (pre) => `newData.isString() && root.child('${pre}users/' + $uid + '/own/' + newData.val()).val() === true`;
const armorEq = (pre, item) => `newData.isBoolean() && (newData.val() === false || root.child('${pre}users/' + $uid + '/own/${item}').val() === true)`;
const armorPl = (pre, item) => `newData.val() === true && root.child('${pre}users/' + $uid + '/own/${item}').val() === true`;
// 작명 칭호의 글자 (2026-11-27): 8자까지, 닉네임과 같은 범위의 글자에 낱말 사이 빈칸만 더 받고(첫 글자는 빈칸이 아니다), 작명 칭호를 가진 사람만.
// 범위는 src/shared/util.ts NICK_RANGES 와 같아야 한다 (tests/nick.test.mjs 가 대조). 파일에는 \uXXXX 로 적는다: JSON 의 이스케이프라 규칙이 읽을 때는 그 글자다
// (q() 로 감싸면 글자 그대로 적혀 사람이 읽을 수 없다). 접속 표시(players/$uid/ttn)에는 같은 식을 손으로 넣는다
const TITLE_NAME_CLASS = '!-\\u00A8\\u00AA-\\u00AC\\u00AF-\\u1FFF\\u2C00-\\u302F\\u3031-\\u303C\\u303E-\\u3296\\u3298\\u329A-\\uD7FF\\uF900-\\uFDFF\\uFF01-\\uFFEE';
const titleNameRule = (pre) => `newData.isString() && newData.val().length >= 1 && newData.val().length <= 8 && newData.val().matches(/^[${TITLE_NAME_CLASS}][${TITLE_NAME_CLASS} ]*$/) && root.child('${pre}users/' + $uid + '/own/tt-custom').val() === true`;
function ownEqLines(pre, ind) {
  return [
    // own 은 모두 읽을 수 있다(선물할 때 상대가 이미 가졌는지 확인). 남의 own·gifts·gift 쓰기는 "새 값이 있을 때"만 열고(.validate 가 선물 결제를 확인) 삭제는 본인만
    `${ind}"own": { ".read": "auth != null", "$item": { ".write": "auth != null && newData.exists()", ".validate": ${q(ownRule(pre))} } },`,
    `${ind}"gifts": { "$item": { ".write": "auth != null && newData.exists()", ".validate": ${q(giftsRule(pre))} } },`,
    `${ind}"gift": { ".write": "auth != null && newData.exists()", ".validate": ${q(giftMarkRule(pre))} },`,
    `${ind}"eq": {`,
    `${ind}  "h": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "hp": { ".validate": ${q(ownsStr(pre))} },`, // 머리핀 · 날개 · 손에 드는 것 (2026-11-26. 모자와 따로 쓴다)
    `${ind}  "wg": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "bl": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "nc": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "fx": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "tt": { ".validate": ${q(ownsStr(pre))} },`, // 칭호 (2026-11-18)
    `${ind}  "ttn": { ".validate": "${titleNameRule(pre)}" },`, // 작명 칭호의 글자 (2026-11-27)
    `${ind}  "bb": { ".validate": ${q(ownsStr(pre))} },`, // 말풍선 꾸미기 (2026-11-20)
    `${ind}  "vo": { ".validate": ${q(ownsStr(pre))} },`, // 목소리 팩 (2026-12-23)
    `${ind}  "pt": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}  "pa": { ".validate": ${q(armorEq(pre, 'pusharmor'))} },`,
    `${ind}  "ta": { ".validate": ${q(armorEq(pre, 'tossarmor'))} },`,
    `${ind}  "sg": { ".validate": ${q(armorEq(pre, 'skigloves'))} },`, // 스키 장갑 낌 (프로필에만. 보유해야 켤 수 있다. 던지기 규칙이 이 칸을 본다)
    `${ind}  "ph": { ".validate": ${q(ownsStr(pre))} },`, // 펫 모자 (2026-11-20)
    `${ind}  "pg": { ".validate": ${q(ownsStr(pre))} },`, // 펫 안경
    `${ind}  "pns": { "$pet": { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 8" } },`, // 펫 이름 (펫 id → 이름)
    `${ind}  "$other": { ".validate": false }`,
    `${ind}}`,
  ].join('\n');
}
function playerCosLines(pre, ind) {
  return [
    `${ind}"h": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"hp": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"wg": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"bl": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"nc": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"fx": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"pt": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"pl": { ".validate": ${q(petXpPl(pre))} },`,
    `${ind}"pa": { ".validate": ${q(armorPl(pre, 'pusharmor'))} },`,
    `${ind}"ta": { ".validate": ${q(armorPl(pre, 'tossarmor'))} },`,
    `${ind}"z": { ".validate": "newData.isBoolean()" },`,
    `${ind}"ph": { ".validate": ${q(ownsStr(pre))} },`, // 펫 모자·안경·이름, 낚싯대 성 (2026-11-20)
    `${ind}"pg": { ".validate": ${q(ownsStr(pre))} },`,
    `${ind}"pn": { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 8" },`,
    `${ind}"ttn": { ".validate": "${titleNameRule(pre)}" },`, // 작명 칭호의 글자 (2026-11-27)
    `${ind}"rs": { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 35" },`,
  ].join('\n');
}
// presence 의 펫 경험치(pl)는 지갑 px 의 그 펫 값 이하 (2026-11-10)
const petXpPl = (pre) => `newData.isNumber() && newData.parent().child('pt').isString() && newData.val() <= root.child('${pre}wallet/' + $uid + '/px/' + newData.parent().child('pt').val()).val()`;
function sandboxBlock() {
  const pre = 'rtest/';
  return [
    `    "rtest": {`,
    walletBlock(pre, '      ') + ',',
    `      "users": {`,
    `        "$uid": {`,
    `          ".write": "auth != null && auth.uid == $uid",`,
    ownEqLines(pre, '          '),
    `        }`,
    `      },`,
    `      "players": {`,
    `        "$uid": {`,
    `          ".write": "auth != null && auth.uid == $uid",`,
    playerCosLines(pre, '          ').replace(/,\s*$/, ''),
    `        }`,
    `      }`,
    `    },`,
  ].join('\n');
}

// ---- 텍스트 편집 도우미 ----
// key 로 시작하는 블록("key": { ... })의 [시작, 끝) 범위. from 이후 첫 번째
function blockRange(text, key, from = 0) {
  const s = text.indexOf(`"${key}": {`, from);
  if (s < 0) return null;
  let i = text.indexOf('{', s), depth = 0, inStr = false;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (inStr) { if (ch === '\\') i++; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) return [s, i + 1]; }
  }
  return null;
}
function stripSandbox() {
  const r = blockRange(t, 'rtest');
  if (!r) return false;
  let [s, e] = r;
  while (t[s - 1] === ' ') s--;            // 줄 앞 공백
  if (t[e] === ',') e++;
  if (t[e] === '\r') e++;
  if (t[e] === '\n') e++;
  t = t.slice(0, s) + t.slice(e);
  return true;
}
const must = (cond, msg) => { if (!cond) { console.error('실패: ' + msg); process.exit(1); } };

stripSandbox();
if (mode === 'sandbox') {
  const at = t.indexOf('"rules": {');
  must(at >= 0, 'rules 시작을 못 찾음');
  const nl = t.indexOf('\n', at) + 1;
  t = t.slice(0, nl) + sandboxBlock() + '\n' + t.slice(nl);
} else if (mode === 'final') {
  // 1) wallet 블록 교체
  const top = t.indexOf('\n    "wallet": {');
  must(top >= 0, 'wallet 블록을 못 찾음');
  const wr = blockRange(t, 'wallet', top);
  t = t.slice(0, wr[0]) + walletBlock('', '    ').trimStart() + t.slice(wr[1]);
  // 2) users/$uid 의 own · eq
  const usersAt = t.indexOf('\n    "users": {');
  must(usersAt >= 0, 'users 블록을 못 찾음');
  const ownAt = t.indexOf('"own": {', usersAt);
  const eqR = blockRange(t, 'eq', ownAt);
  must(ownAt > 0 && eqR, 'own/eq 를 못 찾음');
  t = t.slice(0, ownAt) + ownEqLines('', '        ').trimStart() + t.slice(eqR[1]);
  // 3) players/$uid 에 꾸미기·갑옷·자리비움 칸
  const plAt = t.indexOf('\n    "players": {');
  must(plAt >= 0, 'players 블록을 못 찾음');
  const pushAt = t.indexOf('        "push": {', plAt);
  must(pushAt > 0, 'players push 를 못 찾음');
  if (!t.slice(plAt, pushAt).includes('"z": {')) t = t.slice(0, pushAt) + playerCosLines('', '        ') + '\n' + t.slice(pushAt);
  else if (!t.slice(plAt, pushAt).includes('"pt": {')) t = t.slice(0, pushAt) + `        "pt": { ".validate": ${q(ownsStr(''))} },\n` + t.slice(pushAt); // 펫 (2026-11-09)
  else if (!t.slice(plAt, pushAt).includes('"pl": {')) t = t.slice(0, pushAt) + `        "pl": { ".validate": ${q(petXpPl(''))} },\n` + t.slice(pushAt); // 펫 경험치 (2026-11-10)
  // 4) 입장(노드를 새로 만드는 쓰기)은 클라이언트 버전 v 가 config/minVersion 이상이어야 한다: 새로고침 안 한 옛 페이지로는 못 들어온다
  const pvOld = `(!newData.hasChild('hb') || newData.child('hb').isNumber()))"`;
  const pvNew = `(!newData.hasChild('hb') || newData.child('hb').isNumber()) && (data.exists() || !root.child('config/minVersion').isNumber() || (newData.child('v').isNumber() && newData.child('v').val() >= root.child('config/minVersion').val())))"`;
  const plBlock = t.slice(plAt, t.indexOf('        "push": {', plAt));
  if (!plBlock.includes('config/minVersion')) {
    const at = t.indexOf(pvOld, plAt);
    must(at > 0 && at < t.indexOf('        "push": {', plAt), 'players 검증 끝을 못 찾음');
    t = t.slice(0, at) + pvNew + t.slice(at + pvOld.length);
  }
  // 5) 인디언 포커 블록(pkh · pkc · pkt): 있으면 지우고 rooms 블록 앞에 다시 만들어 넣는다 (2026-12-01 까지는 casino 블록 앞이었다: 그 블록을 지웠다)
  for (const key of ['pkh', 'pkc', 'pkt']) {
    const at = t.indexOf(`\n    "${key}": {`);
    if (at < 0) continue;
    let e = blockRange(t, key, at)[1];
    if (t[e] === ',') e++;
    t = t.slice(0, at) + t.slice(e);
  }
  const casAt = t.indexOf('\n    "rooms": {');
  must(casAt >= 0, 'rooms 블록을 못 찾음');
  t = t.slice(0, casAt + 1) + pokerBlocks('    ') + ',\n' + t.slice(casAt + 1);
  // 6) 경마공원 블록(race. 옛 raceData · raceSecret 블록이 남아 있으면 같이 지운다): 있으면 지우고 rooms 블록 앞에 다시 만들어 넣는다
  for (const key of ['race', 'raceData', 'raceSecret']) {
    const at = t.indexOf(`\n    "${key}": {`);
    if (at < 0) continue;
    let e = blockRange(t, key, at)[1];
    if (t[e] === ',') e++;
    t = t.slice(0, at) + t.slice(e);
  }
  const casAt2 = t.indexOf('\n    "rooms": {');
  t = t.slice(0, casAt2 + 1) + derbyBlocks('    ') + ',\n' + t.slice(casAt2 + 1);
} else must(mode === 'strip', 'mode 는 sandbox|final|strip');

const parsed = JSON.parse(t); // 형식 확인
if (mode === 'final') {
  const r = parsed.rules;
  must(!r.rtest, 'rtest 가 남음');
  must(r.wallet['$uid']['.validate'].includes("child('b')") && r.wallet['$uid'].gf && r.wallet['$uid'].px, 'wallet 규칙이 안 바뀜');
  must(r.users['$uid'].own['$item']['.validate'].includes('wallet/'), 'own 규칙이 안 바뀜');
  must(r.players['$uid'].pa && r.players['$uid'].push, 'players 규칙이 이상함');
  must(r.race && r.race.t && r.race.x && r.race.u && !r.race.q && !r.raceData && !r.raceSecret && r.pkh && r.pkc && r.pkt && r.wallet['$uid'].kd && r.wallet['$uid'].pk, '포커·경마공원 규칙이 안 들어감');
}
fs.writeFileSync(FILE, t);
console.log(mode, '적용. 크기', t.length, '바이트, wallet 식 길이', walletValidate().length);
