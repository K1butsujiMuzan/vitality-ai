import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import pg from 'pg';

const database = new URL(process.env.DATABASE_URL);
const broker = new URL('amqp://' + process.env.RABBITMQ_URL);
const loopback = ['localhost', '127.0.0.1', '[::1]'];
if (
  !loopback.includes(database.hostname) ||
  database.port !== '5433' ||
  !loopback.includes(broker.hostname) ||
  broker.port !== '5672'
) {
  throw Error(
    'Expected local Compose PostgreSQL on port 5433 and RabbitMQ on port 5672',
  );
}
const dockerHost =
  process.env.DOCKER_HOST ||
  execFileSync(
    'docker',
    ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
    { encoding: 'utf8' },
  ).trim();
if (!/^(npipe:\/\/\/\/\.\/pipe\/docker|unix:\/\/\/)/i.test(dockerHost)) {
  throw Error('A local Docker socket is required');
}
function ctl(...args) {
  execFileSync(
    'docker',
    ['exec', 'vitality-ai-rabbitmq', 'rabbitmqctl', ...args],
    { stdio: 'ignore' },
  );
}
const migrations = 'libs/database/prisma/migrations/';
async function migration(client, name) {
  const sql = await fs.readFile(migrations + name + '/migration.sql', 'utf8');
  if (/\b(?:DROP\s+TABLE|TRUNCATE)\b/i.test(sql))
    throw Error('Destructive SQL is excluded from this runner');
  await client.query(sql);
}

const name =
  'vitality_domain_test_' + randomUUID().replaceAll('-', '').slice(0, 12);
const admin = new pg.Client({ connectionString: database.toString() });
await admin.connect();
try {
  await admin.query('CREATE DATABASE ' + name);
} finally {
  await admin.end();
}
database.pathname = '/' + name;
const db = new pg.Client({ connectionString: database.toString() });
await db.connect();
try {
  await migration(db, '20261130224335_init');
  await migration(db, '20261201051900_add_analisys_task');
  await db.query(`
    INSERT INTO "user" ("id","name","email","updatedAt") VALUES ('legacy-user','Legacy User','legacy@example.test',now());
    INSERT INTO "user" ("id","name","email","updatedAt") VALUES ('test-seed-user','Local seed test','qwe@mail.ru',now());
    INSERT INTO "session" ("id","token","userId","expiresAt","updatedAt") VALUES ('legacy-session','local-fixture-token','legacy-user',now()+interval '1 day',now());
    INSERT INTO "account" ("id","accountId","providerId","userId","updatedAt") VALUES ('legacy-account','legacy-user','credential','legacy-user',now());
    INSERT INTO "AnalysisTask" ("id","track","type","status","input","result","createdById","updatedAt")
    VALUES ('legacy-task','DOCUMENTS','DOCUMENT','SUCCESS','{"documentKey":"legacy"}','{"preserved":true}','legacy-user',now());
    ALTER TABLE "AnalysisTask" RENAME TO "analysisTask";
    ALTER TABLE "analysisTask" RENAME CONSTRAINT "AnalysisTask_pkey" TO "analysisTask_pkey";
    ALTER TABLE "analysisTask" RENAME CONSTRAINT "AnalysisTask_createdById_fkey" TO "analysisTask_createdById_fkey";
    ALTER INDEX "AnalysisTask_status_createdAt_idx" RENAME TO "analysisTask_status_createdAt_idx";
    ALTER INDEX "AnalysisTask_status_leaseExpiresAt_idx" RENAME TO "analysisTask_status_leaseExpiresAt_idx";
    ALTER INDEX "AnalysisTask_track_createdAt_idx" RENAME TO "analysisTask_track_createdAt_idx";
    ALTER INDEX "AnalysisTask_createdById_idx" RENAME TO "analysisTask_createdById_idx";
  `);
  await migration(db, '20261203173000_add_document_workflow_foundation');
  await migration(db, '20261204090000_freeze_verified_evidence');
  await migration(db, '20261204110000_template_catalog');
  await migration(db, '20261204150000_document_edit_dialog');
  await migration(db, '20261204170000_template_candidate_provenance');
  const {
    rows: [preserved],
  } = await db.query(`SELECT
    (SELECT count(*)::int FROM "user" WHERE "id"='legacy-user') AS users,
    (SELECT count(*)::int FROM "session" WHERE "id"='legacy-session' AND "userId"='legacy-user') AS sessions,
    (SELECT count(*)::int FROM "account" WHERE "id"='legacy-account' AND "userId"='legacy-user') AS accounts,
    (SELECT count(*)::int FROM "analysisTask" WHERE "id"='legacy-task' AND "status"='SUCCESS'
       AND "createdById"='legacy-user' AND "input"='{"documentKey":"legacy"}'::jsonb
       AND "result"='{"preserved":true}'::jsonb) AS tasks`);
  if (Object.values(preserved).some((count) => count !== 1))
    throw Error('Legacy records were not preserved');
  console.log('Isolated migration verified:', name, preserved);
} finally {
  await db.end();
}

const localEnv = {
  ...process.env,
  DATABASE_URL: database.toString(),
  VITALITY_DOMAIN_TEST_DATABASE_URL: database.toString(),
  VITALITY_REAL_PDF: 'true',
};
for (let run = 0; run < 2; run++) {
  execFileSync(process.execPath, ['test/seed-local.mjs'], {
    env: localEnv,
    stdio: 'inherit',
  });
}
for (const key of [
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'S3_FORCE_PATH_STYLE',
])
  localEnv[key] = '';
async function vitest(args, env = localEnv) {
  const child = spawn(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', ...args],
    { stdio: 'inherit', env },
  );
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
  if (result !== 0) throw Error('Vitest failed with exit code ' + result);
}

await vitest(['run']);
ctl('add_vhost', name);
ctl(
  'set_permissions',
  '-p',
  name,
  process.env.RABBITMQ_DEFAULT_USER,
  '.*',
  '.*',
  '.*',
);
for (const asyncMode of ['true', 'false']) {
  await vitest(['run', '--config', 'vitest.config.e2e.ts'], {
    ...localEnv,
    VITALITY_ASYNC_RENDER_E2E: asyncMode,
    DOCUMENT_RENDER_ASYNC: asyncMode,
    RABBITMQ_URL: broker.host + '/' + name,
    VITALITY_REAL_PDF: 'true',
  });
}
