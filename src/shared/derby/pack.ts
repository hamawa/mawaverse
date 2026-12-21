// 경마공원 자료 묶음: 착순표의 칸 수와 시나리오 1만 개를 미리 계산해 글자로 줄인 것 (2026-12-21, 서버 도우미용).
// 착순표 하나를 만들고 시나리오 하나를 찾는 계산이 수십 ms 라, 서버 도우미(요청 하나의 계산 시간 한도가 10ms)는 그 자리에서 계산할 수 없다.
// 그래서 tools/gen-derby.mjs 가 이 PC 에서 미리 계산해 worker/src/derbydata.ts 로 써 두고(저장소에 올린다), 서버 도우미는 그 값을 읽어 쓴다.
// 화면은 전처럼 그 자리에서 계산한다. 두 길의 값이 같은지는 tests/derby-core.test.mjs 가 본다(착순표·배당·시나리오를 고치면 자료를 다시 만들어야 통과한다).
//   tb[p] = 프로필 p 의 조합 1,680가지의 칸 수 (36진수 두 자리씩)
//   sc    = 시나리오 0~9999 의 몸짓 목록을 점으로 이은 것 (말 하나 = 글자 하나)
import { DERBY_PROFILES, derbyTableCounts, packDerbyCounts, useDerbyTables } from './odds';
import { DERBY_SCENARIOS, derbyScenario, packDerbySlots, useDerbyScenarios } from './scenario';

export interface DerbyPack { tb: string[]; sc: string }

// 지금 코드로 계산한 자료 묶음 (오래 걸린다: 시나리오 1만 개. 자료를 쓰는 중이면 그 자료가 그대로 나오니 생성기·시험은 useDerbyPack(null) 뒤에 부른다)
export function buildDerbyPack(): DerbyPack {
  const tb = DERBY_PROFILES.map((_, p) => packDerbyCounts(derbyTableCounts(p)));
  const sc: string[] = [];
  for (let s = 0; s < DERBY_SCENARIOS; s++) sc.push(packDerbySlots(derbyScenario(s).horses));
  return { tb, sc: sc.join('.') };
}

// 자료 묶음을 쓴다 (null 이면 다시 그 자리에서 계산한다)
export function useDerbyPack(pack: DerbyPack | null): void {
  useDerbyTables(pack ? pack.tb : null);
  useDerbyScenarios(pack ? pack.sc : null);
}
