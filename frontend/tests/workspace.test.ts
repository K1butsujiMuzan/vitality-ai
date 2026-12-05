import { mockFetch } from './mock-fetch'
import { afterEach, expect, test } from 'bun:test'
import { GET, POST } from '../src/app/api/workspace/[...segments]/route'
import {
  fetchPDF,
  fileURL,
  generationError,
  generationPending,
  poll,
  workspace,
  type Field,
  type GenerationRequest,
  type Manifest,
} from '../src/services/workspace.service'
import { prepareTemplateValues } from '../src/components/widgets/Dashboard/template-values'
import { createChatHistoryStore } from '../src/components/widgets/Dashboard/useChatHistory'

const originalFetch = globalThis.fetch
const id = 'c18494b1-978e-46ae-b887-9baf0e0a828e'
const host = 'https://frontend.example'
const cookie = 'better-auth.session_token=signed; unrelated=private'
const context = (path: string) => ({
  params: Promise.resolve({ segments: path.split('/') }),
})
const post = (path: string, body?: unknown, origin = host) =>
  new Request(host + '/api/workspace/' + path, {
    method: 'POST',
    headers: { cookie, origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('goal preview returns suggestions and forwards the token with reviewed corrections', async () => {
  const manifest: Manifest = {
    templateId: id,
    templateVersionId: id,
    title: 'Постановление',
    revision: 1,
    requiredFields: [],
    optionalFields: [],
  }
  const token = 'signed-preview-fixture'
  const goal = 'Подготовь постановление о ремонте'
  const seen: unknown[] = []
  globalThis.fetch = mockFetch<string>(async (url, options) => {
    const body = await new Response(options.body).json()
    seen.push(body)
    if (url.endsWith('/creation-preview'))
      return Response.json(
        {
          type: 'clarification',
          values: { subject: 'Ремонт', amount: 100 },
          origins: { subject: 'AI', amount: 'AI' },
          sources: [{ chunkId: id, fieldKey: 'subject', excerpt: 'На ремонт' }],
          questions: [{ path: ['deadline'], question: 'Какой срок указать?' }],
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
  expect(preview.questions).toEqual([
    { path: ['deadline'], question: 'Какой срок указать?' },
  ])
  const input: GenerationRequest = {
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

test('archive search proxies the current session and preserves fragment metadata', async () => {
  const text = 'Порядок учёта'
  const items = [
    { versionId: id, chunkId: id, title: 'Порядок', excerpt: 'Фрагмент' },
  ]
  globalThis.fetch = mockFetch<URL>(async (url, options) => {
    expect(url.pathname).toBe('/api/document-templates/archive-search')
    expect(new Headers(options.headers).get('cookie')).toBe(
      'better-auth.session_token=signed'
    )
    expect(await new Response(options.body).json()).toEqual({ text })
    return Response.json({ items }, { status: 201 })
  })
  const path = 'document-templates/archive-search'
  const response = await POST(post(path, { text }), context(path))
  expect(response.status).toBe(201)
  expect(await response.json()).toEqual({ items })
})

test('generation reports the same error text for synchronous and queued responses', () => {
  const synchronous = {
    generationId: id,
    status: 'FAILED',
    error: 'PDF_CONVERSION_FAILED',
  }
  const queued = {
    generationId: id,
    status: 'FAILED',
    error: { code: 'PDF_CONVERSION_FAILED' },
  }
  expect(generationPending(synchronous)).toBe(false)
  expect(generationError(synchronous)).toBe(generationError(queued))
  expect(generationError(queued)).toContain('PDF')
})

test('chat history survives recreation and deletion is scoped to the current account', () => {
  const saved = new Map<string, string>()
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value)
    },
  }
  const alice = createChatHistoryStore('Alice@example.test', storage)
  const bob = createChatHistoryStore('bob@example.test', storage)
  alice.update(() => [{ id: 'alice-chat' }])
  bob.update(() => [{ id: 'bob-chat' }])
  const restored = createChatHistoryStore<{ id: string }>(
    'alice@example.test',
    storage
  )
  expect(JSON.parse(restored.read())).toEqual([{ id: 'alice-chat' }])
  restored.update((chats) => chats.filter(({ id }) => id !== 'alice-chat'))
  expect(JSON.parse(alice.read())).toEqual([])
  expect(JSON.parse(bob.read())).toEqual([{ id: 'bob-chat' }])
})

test('manifest validation preserves false and zero and locates errors inside groups', () => {
  const fields: Field[] = [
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
  const sent: (BodyInit | null | undefined)[] = []
  globalThis.fetch = mockFetch(async (_url, options) => {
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
  globalThis.fetch = mockFetch<URL>(async (url) => {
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
  globalThis.fetch = mockFetch(async () => Response.json({}, { status: 401 }))
  const signal = new AbortController().signal
  await expect(
    poll(() => workspace.generation(id, signal), generationPending, signal)
  ).rejects.toMatchObject({ status: 401 })
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
})

test('PDF preview reads authenticated bytes and rejects non-PDF content', async () => {
  globalThis.fetch = mockFetch(async (_url, options) => {
    expect(options.credentials).toBe('include')
    return new Response('%PDF-1.7', {
      headers: { 'content-type': 'application/pdf' },
    })
  })
  const signal = new AbortController().signal
  const url = fileURL('/api/draft-generations/' + id + '/files/pdf', 'pdf')
  if (!url) throw new Error('Expected PDF link')
  expect(await (await fetchPDF(url, signal)).text()).toBe('%PDF-1.7')
  globalThis.fetch = mockFetch(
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
  globalThis.fetch = mockFetch()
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
  globalThis.fetch = mockFetch<URL>(async (url, options) => {
    expect(url.pathname).toBe('/api/' + path)
    expect(options.headers.get('cookie')).toBe(
      'better-auth.session_token=signed'
    )
    expect(options.redirect).toBe('manual')
    expect(await new Response(options.body).json()).toEqual(body)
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
  expect(
    generationPending({
      generationId: id,
      status: 'COMPLETED',
      document: { id, versionId: id, revision: 1, files: {} },
    })
  ).toBe(false)
})

test('preserves authenticated PDF bytes and safely switches between download and preview', async () => {
  const source = '/api/draft-generations/' + id + '/files/pdf'
  const path = source.slice(5)
  const bytes = '%PDF-1.7\n'
  globalThis.fetch = mockFetch(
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
    globalThis.fetch = mockFetch(async () =>
      Response.json({ message: 'Conflict' }, { status })
    )
    expect((await POST(post(path, {}), context(path))).status).toBe(
      status === 302 ? 502 : status
    )
  }
  globalThis.fetch = mockFetch(async () =>
    Response.json({ message: 'Conflict' }, { status: 409 })
  )
  await expect(workspace.decide(id, id, true)).rejects.toMatchObject({
    status: 409,
  })
})

test('logout forwards expiration of the frontend session cookie', async () => {
  globalThis.fetch = mockFetch(async () =>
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
  globalThis.fetch = mockFetch(async () => Response.json({ type: 'no_match' }))
  const build = (origin: string, site: string) =>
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
