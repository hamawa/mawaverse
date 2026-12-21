#!/usr/bin/env node
// 서버 도우미(Cloudflare Workers)에 넣을 비밀값 파일을 만든다. 배포 작업(.github/workflows/deploy.yml)이 부르고,
// 만든 파일은 `wrangler deploy --secrets-file` 로 코드와 함께 올라간다.
// 쓰는 법: node tools/worker-secrets.mjs <만들 파일>
// 읽는 환경변수
//   WORKER_FIREBASE_SA    서버 도우미 전용 서비스 계정 열쇠(JSON 글자 전체). client_email·private_key 두 칸만 싣는다
//   FIREBASE_PROJECT_ID   Firebase 프로젝트 id
//   DATABASE_URL          Realtime Database 주소
//   DISCORD_WEBHOOK_URL   가입 신청 알림용 웹후크 주소(선택). 없으면 'off' 를 넣어 알림을 끈다(전에 올린 값이 남지 않게)
// 기록에는 칸 이름만 찍는다. 값이나 열쇠의 일부를 찍지 않는다 (저장소가 공개라 실행 기록도 공개다).
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function buildSecrets(env) {
  let sa;
  try {
    sa = JSON.parse(env.WORKER_FIREBASE_SA || '');
  } catch {
    throw new Error('WORKER_FIREBASE_SA 가 JSON 이 아닙니다 (서비스 계정 열쇠 파일의 내용 전체를 넣어야 합니다)');
  }
  if (!sa || typeof sa.client_email !== 'string' || typeof sa.private_key !== 'string' || !sa.private_key.includes('PRIVATE KEY')) {
    throw new Error('WORKER_FIREBASE_SA 에 client_email·private_key 가 없습니다');
  }
  const projectId = (env.FIREBASE_PROJECT_ID || '').trim();
  const databaseUrl = (env.DATABASE_URL || '').trim();
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID 가 없습니다');
  if (!databaseUrl) throw new Error('DATABASE_URL 이 없습니다');
  if (sa.project_id && sa.project_id !== projectId) throw new Error('WORKER_FIREBASE_SA 가 다른 프로젝트의 열쇠입니다');
  return {
    FIREBASE_PROJECT_ID: projectId,
    DATABASE_URL: databaseUrl,
    FIREBASE_SA: JSON.stringify({ client_email: sa.client_email, private_key: sa.private_key }),
    DISCORD_WEBHOOK_URL: (env.DISCORD_WEBHOOK_URL || '').trim() || 'off',
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const out = process.argv[2];
    if (!out) throw new Error('만들 파일의 경로가 없습니다');
    const secrets = buildSecrets(process.env);
    writeFileSync(out, JSON.stringify(secrets), { mode: 0o600 });
    console.log(`비밀값 ${Object.keys(secrets).length}개를 준비했습니다: ${Object.keys(secrets).join(', ')}`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : '실패');
    process.exit(1);
  }
}
