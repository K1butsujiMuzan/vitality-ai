import { afterEach, expect, mock, test } from 'bun:test'
import { GET, POST } from '../src/app/api/workspace/[...segments]/route'
import {
  fetchPDF,
  fileURL,
  generationPending,
  poll,
  workspace,
} from '../src/services/workspace.service'
import { prepareTemplateValues } from '../src/components/widgets/Dashboard/template-values'

const originalFetch = globalThis.fetch
const id = 'c18494b1-978e-46ae-b887-9baf0e0a828e'
const host = 'https://frontend.example'
const cookie = 'better-auth.session_token=signed; unrelated=private'
const context = (path) => ({
  params: Promise.resolve({ segments: path.split('/') }),
})
const post = (path, body, origin = host) =>
  new Request(host + '/api/workspace/' + path, {
    method: 'POST',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('goal preview returns suggestions and forwards the token with reviewed corrections', async () => {
  const manifest = { templateId: id, templateVersionId: id }
  const token = 'signed-preview-fixture'
  const goal = 'Подготовь постановление о ремонте'
  const seen = []
  globalThis.fetch = mock(async (url, options) => {
    const body = JSON.parse(options.body)
    seen.push(body)
    if (url.endsWith('/creation-preview'))
      return Response.json(
        {
          type: 'clarification',
          values: { subject: 'Ремонт', amount: 100 },
          origins: { subject: 'AI', amount: 'AI' },
          sources: [{ id: 'archive-1', excerpt: 'На ремонт' }],
          questions: ['Какой срок указать?'],
          previewToken: token,
        },
        { status: 201 }
      )
    return Response.json(
      { generationId: id, status: 'QUEUED' },
      { status: 202 }
    )
  })
  const preview = await workspace.preview(manifest, {}, undefined, goal)
  expect(preview.questions).toEqual(['Какой срок указать?'])
  const input = {
    requestKey: id,
    templateVersionId: id,
    values: { ...preview.values, amount: 120, deadline: '2027-01-15' },
    reviewed: true,
    previewToken: preview.previewToken,
  }
  const generation = await workspace.generate(id, input)
  expect(generation.generationId).toBe(id)
  expect(seen).toEqual([{ templateVersionId: id, values: {}, goal }, input])
})

test('manifest validation preserves false and zero and locates errors inside groups', () => {
  const fields = [
    { key: 'amount', type: 'MONEY', required: true },
    { key: 'approved', type: 'BOOLEAN', required: true },
    { key: 'note', type: 'STRING', required: false },
    {
      key: 'clauses',
      type: 'GROUP',
      required: true,
      validationRules: {
        min: 1,
        members: [{ key: 'clause_text', type: 'STRING', required: true }],
      },
    },
  ]
  const input = {
    amount: 0,
    approved: false,
    note: '   ',
    extra: 'drop',
    clauses: [
      { clause_text: '  Первый пункт  ', extra: 'drop' },
      { clause_text: '' },
    ],
  }
  const result = prepareTemplateValues(fields, input)
  expect(result.values).toEqual({
    amount: 0,
    approved: false,
    clauses: [{ clause_text: 'Первый пункт' }, {}],
  })
  expect(result.issues).toEqual([
    {
      path: ['clauses', 1, 'clause_text'],
      message: 'Заполните обязательное поле.',
    },
  ])
})

test('repeating a confirmed generation sends the original body and key', async () => {
  const sent = []
  globalThis.fetch = mock(async (_url, options) => {
    sent.push(options.body)
    expect(options.credentials).toBe('include')
    if (sent.length === 1) throw Error('Network interrupted')
    return Response.json(
      { generationId: id, status: 'QUEUED' },
      { status: 202 }
    )
  })
  const request = {
    requestKey: id,
    templateVersionId: id,
    values: { amount: 0, approved: false },
  }
  await expect(workspace.generate(id, request)).rejects.toMatchObject({
    status: 503,
  })
  expect((await workspace.generate(id, request)).generationId).toBe(id)
  expect(sent).toEqual([JSON.stringify(request), JSON.stringify(request)])
})

test('template filter proxy forwards supported catalog filters only', async () => {
  globalThis.fetch = mock(async (url) => {
    expect([...url.searchParams]).toEqual([
      ['kind', 'government-order'],
      ['departmentId', id],
    ])
    return Response.json({ items: [] })
  })
  const response = await GET(
    new Request(
      host +
        '/api/workspace/document-templates?kind=government-order&departmentId=' +
        id +
        '&unexpected=value',
      { headers: { cookie } }
    ),
    context('document-templates')
  )
  expect(response.status).toBe(200)
})

test('expired session stops generation polling on its first failed request', async () => {
  globalThis.fetch = mock(async () => Response.json({}, { status: 401 }))
  const signal = new AbortController().signal
  await expect(
    poll(() => workspace.generation(id, signal), generationPending, signal)
  ).rejects.toMatchObject({ status: 401 })
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
})

test('PDF preview reads authenticated bytes and rejects non-PDF content', async () => {
  globalThis.fetch = mock(async (_url, options) => {
    expect(options.credentials).toBe('include')
    return new Response('%PDF-1.7', {
      headers: { 'content-type': 'application/pdf' },
    })
  })
  const signal = new AbortController().signal
  const url = fileURL('/api/draft-generations/' + id + '/files/pdf', 'pdf')
  expect(await (await fetchPDF(url, signal)).text()).toBe('%PDF-1.7')
  globalThis.fetch = mock(
    async () =>
      new Response('<html>error</html>', {
        headers: { 'content-type': 'text/html' },
      })
  )
  await expect(fetchPDF(url, signal)).rejects.toMatchObject({ status: 502 })
})
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('rejects anonymous downloads, cross-origin writes and paths outside document workflows', async () => {
  globalThis.fetch = mock()
  const file = 'draft-generations/' + id + '/files/pdf'
  expect(
    (await GET(new Request(host + '/api/workspace/' + file), context(file)))
      .status
  ).toBe(401)
  const suggest = 'document-templates/suggest'
  expect(
    (
      await POST(
        post(suggest, { text: 'request' }, 'https://other.example'),
        context(suggest)
      )
    ).status
  ).toBe(403)
  expect(
    (await POST(post('auth/sign-in/email', {}), context('auth/sign-in/email')))
      .status
  ).toBe(404)
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

test('relays approved generation fields and retains the real job id for polling', async () => {
  const path = 'draft-generations/templates/' + id
  const body = {
    requestKey: id,
    templateVersionId: id,
    values: { amount: 1500, items: [{ date: '2026-12-04' }] },
  }
  globalThis.fetch = mock(async (url, options) => {
    expect(url.pathname).toBe('/api/' + path)
    expect(options.headers.get('cookie')).toBe(
      'better-auth.session_token=signed'
    )
    expect(options.redirect).toBe('manual')
    expect(JSON.parse(await options.body.text())).toEqual(body)
    return Response.json(
      { generationId: id, status: 'QUEUED' },
      { status: 202 }
    )
  })
  const response = await POST(post(path, body), context(path))
  expect(response.status).toBe(202)
  const state = await response.json()
  expect(state.generationId).toBe(id)
  expect(generationPending(state)).toBe(true)
  expect(generationPending({ status: 'COMPLETED', document: { id } })).toBe(
    false
  )
})

test('preserves authenticated PDF bytes and safely switches between download and preview', async () => {
  const source = '/api/draft-generations/' + id + '/files/pdf'
  const path = source.slice(5)
  const bytes = '%PDF-1.7\n'
  globalThis.fetch = mock(
    async () =>
      new Response(bytes, { headers: { 'content-type': 'application/pdf' } })
  )
  expect(fileURL('https://other.example' + source, 'pdf')).toBeNull()
  for (const [query, disposition] of [
    ['', 'attachment'],
    ['?preview=1', 'inline'],
  ]) {
    const response = await GET(
      new Request(host + fileURL(source, 'pdf') + query, {
        headers: { cookie },
      }),
      context(path)
    )
    expect(await response.text()).toBe(bytes)
    expect(response.headers.get('content-disposition')).toBe(
      disposition + '; filename="draft.pdf"'
    )
    expect(response.headers.get('cache-control')).toBe('private, no-store')
  }
})

test('preserves authorization and edit conflicts and never follows upstream redirects', async () => {
  const path = 'document-edit-dialogs/' + id + '/messages/' + id + '/confirm'
  for (const status of [403, 409, 500, 302]) {
    globalThis.fetch = mock(async () =>
      Response.json({ message: 'Conflict' }, { status })
    )
    expect((await POST(post(path, {}), context(path))).status).toBe(
      status === 302 ? 502 : status
    )
  }
  globalThis.fetch = mock(async () =>
    Response.json({ message: 'Conflict' }, { status: 409 })
  )
  await expect(workspace.decide(id, id, true)).rejects.toMatchObject({
    status: 409,
  })
})

test('logout forwards expiration of the frontend session cookie', async () => {
  globalThis.fetch = mock(async () =>
    Response.json(
      { success: true },
      {
        headers: {
          'set-cookie':
            'better-auth.session_token=; Max-Age=0; Path=/api/auth; HttpOnly',
        },
      }
    )
  )
  const path = 'auth/sign-out'
  const response = await POST(post(path, {}), context(path))
  expect(response.status).toBe(200)
  expect(response.headers.get('set-cookie')).toContain(
    'Max-Age=0; HttpOnly; Path=/; SameSite=Lax'
  )
})

test('uses the browser host when Next reconstructs a different internal request URL', async () => {
  const path = 'document-templates/suggest'
  globalThis.fetch = mock(async () => Response.json({ type: 'no_match' }))
  const build = (origin, site) =>
    new Request('https://localhost/api/workspace/' + path, {
      method: 'POST',
      headers: {
        cookie,
        origin,
        host: 'frontend.example',
        'sec-fetch-site': site,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text: 'request' }),
    })
  expect((await POST(build(host, 'same-origin'), context(path))).status).toBe(
    200
  )
  expect((await POST(build(host, 'cross-site'), context(path))).status).toBe(
    403
  )
  expect(
    (await POST(build('https://localhost', 'same-origin'), context(path)))
      .status
  ).toBe(403)
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
})
