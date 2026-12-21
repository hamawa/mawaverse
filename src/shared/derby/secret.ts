// 경마공원 결과 칸 (race/x/{n}). 2026-12-21 부터 서버 도우미가 마감 뒤에 난수로 뽑아 적는다 (worker/src/derby.ts). 화면은 읽기만 한다.
//  race/x/{n} = { at 뽑은 시각, o, a, b, c, e }
//   o = 뽑은 7자리 숫자(derbyResolve 의 입력: 기본 착순 칸 4자리 + 몸짓 추첨 3자리)를 24자리 2진수로 + 1·2·3착 순위 + 일어난 일 e
//   a·b·c·e = 1·2·3착(인기 순위)과 일어난 일. 정산과 쇼의 1·2·3착은 이 값으로만 하고, 쇼는 o 의 숫자로 4착 아래 순서를 다시 계산한다.
//  2026-12-21 까지는 관리자가 한 달에 한 번 올린 숨은 결과표(raceSecret)에서 화면이 이 값을 알아냈다(칸의 모양은 그때와 같다: 지난 경주의 결과도 그대로 읽힌다).
import { derbyResolve, type DerbyRes } from './scenario';

export const DERBY_SECRET_BITS = 24;    // 7자리 숫자 0 ~ 9,999,999 의 2진수 자리 수
const DIGITS_END = 10_000_000;

// 7자리 숫자 → 결과 칸의 글자열 o (지금 결과 계산으로)
export function derbySecretEntry(n: number, digits: string): string {
  const res = derbyResolve(n, digits).res;
  return Number(digits).toString(2).padStart(DERBY_SECRET_BITS, '0') + res.a + res.b + res.c + res.e;
}
// 24자리 2진수 → 7자리 숫자 (형식이 틀리면 null)
export function derbyBitsDigits(bits: string): string | null {
  if (!/^[01]{24}$/.test(bits)) return null;
  const v = parseInt(bits, 2);
  return v < DIGITS_END ? String(v).padStart(7, '0') : null;
}

// race/x/{n} 칸 읽기: 결과가 있으면 { at, digits, res }, 결과 없이 시각만 있으면(옛 방식의 추첨만 된 칸) { at }. res 가 정산 기준이다
export interface DerbyDraw { at: number; digits: string | null; res: DerbyRes | null }
const rank = (v: unknown): v is string => typeof v === 'string' && /^[0-7]$/.test(v);
export function parseDerbyDraw(v: unknown): DerbyDraw | null {
  if (!v || typeof v !== 'object') return null;
  const x = v as Record<string, unknown>;
  if (typeof x.at !== 'number') return null;
  const digits = typeof x.o === 'string' ? derbyBitsDigits(x.o.slice(0, DERBY_SECRET_BITS)) : null;
  if (!digits || !rank(x.a) || !rank(x.b) || !rank(x.c) || typeof x.e !== 'string') return { at: x.at, digits: null, res: null };
  return { at: x.at, digits, res: { a: x.a, b: x.b, c: x.c, e: x.e } };
}
