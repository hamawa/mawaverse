// 화면이 부르는 일(액션) 목록. 주소는 POST /api/{이름}.
// 액션을 부르기 전에 index.ts 가 로그인 증명서와 승인·이용 시간을 이미 확인했다. 여기서는 그 일 자체의 조건만 본다.
// 새 콘텐츠의 검사는 여기에 액션으로 더한다 (보안 규칙 자리를 쓰지 않는다). 지킬 것은 worker/README.md.
import { autoFill } from './auto';
import { bdayBlow, bdayDrop, bdayOpen, bdaySet, bdayShow, bdayWish } from './bday';
import { SERVER_TIME } from './rtdb';
import { chatDelete } from './chat';
import { duelAnswer, duelEnd, duelFish, duelOpen } from './duel';
import { firstStep } from './first';
import { megaShout } from './mega';
import { bonusSpin, missionDone } from './mission';
import { derbyBuy, derbyDraw, derbySettle } from './derby';
import { pokerAct, pokerJoin, pokerOpen } from './poker';
import { slotPlay } from './slots';
import { stockRoll, stockTrade } from './stock';
import { ActionError as Refuse } from './ctx';
import type { Action } from './ctx';

export { ActionError } from './ctx';
export type { Action, Ctx } from './ctx';

/** 연결 확인용 기록을 두는 곳. 규칙에 없는 경로라 화면은 읽지도 쓰지도 못한다 */
export const SELFTEST_PATH = 'ops/worker/selftest';

export const ACTIONS: Record<string, Action> = {
  // 연결 확인: 로그인 증명서와 승인·이용 시간 검사를 통과하는지만 본다. DB 에 쓰지 않는다
  ping: {
    async run(c) {
      return { t: c.now };
    },
  },
  // 관리자용 연결 확인: 조건부 쓰기(동시 요청 처리)와 여러 경로 쓰기가 실제로 되는지, 얼마나 걸리는지 본다
  selftest: {
    admin: true,
    async run(c) {
      const t0 = Date.now();
      const { result: n } = await c.db.cas(`${SELFTEST_PATH}/n`, (cur) => {
        const next = (typeof cur === 'number' ? cur : 0) + 1;
        return { value: next, result: next };
      });
      const t1 = Date.now();
      await c.db.update({ [`${SELFTEST_PATH}/at`]: SERVER_TIME, [`${SELFTEST_PATH}/ms`]: t1 - t0 });
      return { n, ms: { cas: t1 - t0, update: Date.now() - t1 } };
    },
  },
  // 관리자 화면의 비밀번호 초기화 (2026-12-21): 다른 사람의 로그인 비밀번호를 바꾼다.
  //  받는 것은 { uid, key }: key 는 관리자 화면이 새 비밀번호에서 만든 값(로그인할 때 보내는 것과 같은 64자리 16진수. src/firebase/auth.ts pwKey)이다.
  //  원래 비밀번호 글자는 여기까지 오지 않는다. 바꾼 뒤에는 그 사람의 접속을 끊는다 (sessions 칸을 바꾸면 열려 있던 화면이 스스로 나간다. tools/admin-cli.mjs reset-password 와 같다)
  adminSetPassword: {
    admin: true,
    async run(c) {
      const uid = c.body.uid, key = c.body.key;
      if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new Refuse('bad');
      if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) throw new Refuse('bad');
      if ((await c.db.get(`users/${uid}/id`)) == null) throw new Refuse('nouser', 404); // 프로필이 없는 uid (오타·이미 지운 사람)
      await c.auth.setPassword(uid, key);
      await c.db.update({ [`sessions/${uid}`]: `reset-${c.clock()}` });
      return {};
    },
  },
  // 슬롯 방의 즉석 게임(슬롯·홀짝) 한 판. 설명은 slots.ts
  slotPlay,
  // 1:1 내기(주사위 대결·낚시 내기): 신청 · 수락/거절 · 낚시 기록 · 마무리. 설명은 duel.ts
  duelOpen,
  duelAnswer,
  duelFish,
  duelEnd,
  // 거래소: 가격 굴리기 · 사고팔기. 설명은 stock.ts
  stockRoll,
  stockTrade,
  // 인디언 포커: 판 열기 · 참가 · 판에서 하는 일(취소·다이·콜·레이즈·시간 초과). 설명은 poker.ts
  pokerOpen,
  pokerJoin,
  pokerAct,
  // 경마공원: 마권 사기 · 결과 뽑기 · 환급. 설명은 derby.ts
  derbyBuy,
  derbyDraw,
  derbySettle,
  // 채팅 지우기: 내가 보낸 글·귓속말 (관리자는 모두에게 보이는 남의 글도). 설명은 chat.ts
  chatDelete,
  // 확성기: 정해 둔 대사를 접속한 모두에게. 설명은 mega.ts
  megaShout,
  // 자동 낚시·자동 채집을 1시간까지 채우기: 모자란 분만큼만 판다. 설명은 auto.ts
  autoFill,
  // 생일: 등록(한 번만) · 공개 켜고 끄기 · 내 파티 열기 · 축하 글 남기기 · 촛불 끄기(선물) · 축하 글 지우기. 설명은 bday.ts
  bdaySet,
  bdayShow,
  bdayOpen,
  bdayWish,
  bdayBlow,
  bdayDrop,
  // 일일 · 주간 미션: 끝낸 미션의 보상 · 모아 둔 룰렛 돌리기. 설명은 mission.ts
  missionDone,
  bonusSpin,
  // 첫걸음(튜토리얼)의 보상. 설명은 first.ts
  firstStep,
};
