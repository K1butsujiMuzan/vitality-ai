import fs from 'node:fs/promises';
import path from 'node:path';

const [directory, departmentId] = process.argv.slice(2);
const endpoint = new URL(
  process.env.VITALITY_CATALOG_URL ?? 'http://127.0.0.1:5000/api/',
);
if (
  !directory ||
  process.env.VITALITY_CATALOG_ISOLATED !== 'true' ||
  !['http:', 'https:'].includes(endpoint.protocol) ||
  !/^[a-f0-9-]{36}$/i.test(departmentId ?? '') ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname) ||
  endpoint.username ||
  endpoint.password ||
  endpoint.search ||
  endpoint.hash ||
  !endpoint.pathname.endsWith('/') ||
  !process.env.VITALITY_CATALOG_COOKIE
)
  throw Error('A local API, department UUID and session are required');
const mime =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const read = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const report = await read(path.join(directory, 'report.json'));
const journalPath = path.join(directory, 'local-import.json');
let journal = {};
try {
  journal = await read(journalPath);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const scope = endpoint.href + ':' + departmentId;
const ids = journal[scope] ?? {};

async function api(route, method = 'GET', body) {
  const headers = { cookie: process.env.VITALITY_CATALOG_COOKIE };
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(new URL(route, endpoint), {
    method,
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw Error(method + ' ' + route + ' returned ' + response.status);
  return response.json();
}

const catalog = await api('document-templates/candidates');
for (const item of report.candidates) {
  if (!/^[a-z][a-z0-9-]{0,79}$/.test(item.key))
    throw Error('Invalid candidate key');
  const existing = catalog.items.find(
    (entry) =>
      entry.template.code === item.key &&
      entry.template.departmentId === departmentId,
  );
  const templateId =
    existing?.template.id ??
    ids[item.key] ??
    (
      await api('document-templates', 'POST', {
        code: item.key,
        title: item.title,
        kind: item.kind,
        departmentId,
      })
    ).id;
  ids[item.key] = templateId;
  journal[scope] = ids;
  await fs.writeFile(journalPath + '.tmp', JSON.stringify(journal, null, 2));
  await fs.rename(journalPath + '.tmp', journalPath);
  const folder = path.join(directory, item.key);
  const form = new FormData();
  form.set(
    'manifest',
    await fs.readFile(path.join(folder, 'manifest.json'), 'utf8'),
  );
  form.set(
    'document',
    new Blob([await fs.readFile(path.join(folder, 'candidate.docx'))], {
      type: mime,
    }),
    'candidate.docx',
  );
  const version = await api(
    'document-templates/' + templateId + '/versions',
    'POST',
    form,
  );
  console.log(item.key, version.status, version.id);
}
