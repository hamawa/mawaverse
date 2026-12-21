// 경마공원 자료 생성기: 서버 도우미가 쓰는 자료 묶음(worker/src/derbydata.ts)을 만든다. 설명은 src/shared/derby/pack.ts 머리말.
//   node tools/gen-derby.mjs          파일을 다시 쓴다 (착순표·배당·시나리오 계산을 고쳤을 때. 1분쯤 걸린다)
//   node tools/gen-derby.mjs check    지금 파일이 코드와 같은지만 본다 (다르면 종료 코드 1)
// src/shared/derby.ts 를 그대로 불러 계산한다 (같은 코드 하나가 원본). 만든 파일은 저장소에 올린다: 시험(tests/derby-core.test.mjs)이 코드와 같은지 본다.
// 2026-12-21 까지는 이 도구가 보안 규칙용 공개 고정 자료(raceData)와 숨은 결과표(raceSecret)를 만들었다. 결과를 서버 도우미가 뽑게 되면서 둘 다 없앴다
// (한 달에 한 번 결과표를 이어 올리던 일도 같이 없어졌다).
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx); } catch (e) {
      if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) return next(`${spec}.ts`, ctx);
      throw e;
    }
  },
  load(url, ctx, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, ctx);
    return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8'), { mode: 'transform' }), shortCircuit: true };
  },
});

const { buildDerbyPack, useDerbyPack } = await import('../src/shared/derby.ts');

export const DERBY_DATA_FILE = fileURLToPath(new URL('../worker/src/derbydata.ts', import.meta.url));
const SC_PER_LINE = 200;

// 자료 묶음 → 파일의 글 (시나리오는 200개씩 줄을 나눈다: 고친 곳이 보이게)
export function derbyDataSource(pack) {
  const sc = pack.sc.split('.');
  const lines = [];
  for (let i = 0; i < sc.length; i += SC_PER_LINE) lines.push(sc.slice(i, i + SC_PER_LINE).join('.'));
  return [
    '// 만든 파일입니다 (node tools/gen-derby.mjs). 손으로 고치지 마세요. 무엇인지는 src/shared/derby/pack.ts 머리말.',
    "import type { DerbyPack } from '../../src/shared/derby/pack';",
    '',
    'export const DERBY_PACK: DerbyPack = {',
    '  tb: [',
    ...pack.tb.map((s) => `    '${s}',`),
    '  ],',
    '  sc: [',
    ...lines.map((s) => `    '${s}',`),
    "  ].join('.'),",
    '};',
    '',
  ].join('\n');
}

// 지금 코드로 계산한 자료 묶음 (자료를 쓰는 중이어도 계산한 값이 나오게 먼저 푼다)
export function freshDerbyPack() {
  useDerbyPack(null);
  return buildDerbyPack();
}

const main = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (main) {
  const text = derbyDataSource(freshDerbyPack());
  const old = existsSync(DERBY_DATA_FILE) ? readFileSync(DERBY_DATA_FILE, 'utf8').replace(/\r\n/g, '\n') : null;
  if (process.argv[2] === 'check') {
    if (old !== text) { console.error('worker/src/derbydata.ts 가 지금 코드와 다릅니다. node tools/gen-derby.mjs 로 다시 만드세요.'); process.exit(1); }
    console.log('worker/src/derbydata.ts: 지금 코드와 같습니다.');
  } else {
    writeFileSync(DERBY_DATA_FILE, text);
    console.log(`worker/src/derbydata.ts: ${text.length} bytes${old === text ? ' (바뀐 것 없음)' : ''}`);
  }
}
