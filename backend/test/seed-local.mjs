import pg from 'pg';

const url = new URL(process.env.DATABASE_URL);
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
  url.port !== '5433' ||
  !/^\/vitality_domain_test_[a-z0-9]+$/.test(url.pathname)
) {
  throw Error(
    'Seed requires a dedicated local vitality_domain_test_* database on port 5433',
  );
}

const db = new pg.Client({ connectionString: url.toString() });
await db.connect();
try {
  await db.query('BEGIN');
  await db.query(
    "SELECT pg_advisory_xact_lock(hashtext('vitality-local-demo-seed'))",
  );
  const {
    rows: [department],
  } = await db.query(`
    INSERT INTO "Department" (id, code, title)
    VALUES (gen_random_uuid(), 'LOCAL_DEMO', 'Тестовое подразделение')
    ON CONFLICT (code) DO UPDATE SET code=excluded.code
    RETURNING id`);
  const {
    rows: [position],
  } = await db.query(`
    INSERT INTO "Position" (id, code, title)
    VALUES (gen_random_uuid(), 'LOCAL_DEMO', 'Тестовая должность')
    ON CONFLICT (code) DO UPDATE SET code=excluded.code
    RETURNING id`);
  const configurations = [
    {
      email: 'qwe@mail.ru',
      code: 'LOCAL_DRAFT_EDITOR',
      title: 'Тестовый автор черновика',
      permissions: ['document.read', 'document.edit', 'ai.run'],
    },
    {
      email: 'alinavoksina@gmail.com',
      code: 'LOCAL_TEMPLATE_MANAGER',
      title: 'Тестовый редактор шаблонов',
      permissions: ['template.edit', 'template.approve'],
    },
  ];
  let linked = 0;
  let skipped = 0;
  for (const { email, code, title, permissions } of configurations) {
    const {
      rows: [role],
    } = await db.query(
      `
      INSERT INTO "Role" (id, code, title) VALUES (gen_random_uuid(), $1, $2)
      ON CONFLICT (code) DO UPDATE SET code=excluded.code RETURNING id`,
      [code, title],
    );
    await db.query(
      `
      INSERT INTO "RolePermission" ("roleId", "permissionCode")
      SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
      [role.id, permissions],
    );
    const {
      rows: [user],
    } = await db.query('SELECT id FROM "user" WHERE email = $1', [email]);
    if (!user) {
      skipped++;
      continue;
    }
    const {
      rows: [existing],
    } = await db.query(
      'SELECT id, "personnelCode" FROM "Employee" WHERE "userId" = $1',
      [user.id],
    );
    if (existing && existing.personnelCode !== code) {
      skipped++;
      continue;
    }
    const employee =
      existing ??
      (
        await db.query(
          `
      INSERT INTO "Employee" (id, "userId", "personnelCode", "displayName", "departmentId", "positionId", status, "updatedAt")
      VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'ACTIVE', now()) RETURNING id`,
          [user.id, code, title, department.id, position.id],
        )
      ).rows[0];
    await db.query(
      `
      INSERT INTO "RoleAssignment" (id, "employeeId", "roleId", "departmentId")
      SELECT gen_random_uuid(), $1, $2, $3 WHERE NOT EXISTS (
        SELECT 1 FROM "RoleAssignment" WHERE "employeeId"=$1 AND "roleId"=$2 AND "departmentId"=$3
      )`,
      [employee.id, role.id, department.id],
    );
    linked++;
  }
  await db.query('COMMIT');
  console.log({ linked, skipped, officialTemplatesImported: 0 });
} catch (error) {
  await db.query('ROLLBACK');
  console.error('Local seed failed', error.code ?? 'UNKNOWN');
  process.exitCode = 1;
} finally {
  await db.end();
}
