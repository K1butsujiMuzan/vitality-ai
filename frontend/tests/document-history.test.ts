import { mockFetch } from './mock-fetch'
import { afterEach, expect, test } from 'bun:test'
import { GET, POST } from '../src/app/api/workspace/[...segments]/route'
import { archivePath } from '../src/services/document-history.service'

const originalFetch = globalThis.fetch
const host = 'https://frontend.example'
const id = 'cd79ef21-3a77-4b73-b02f-f429ed83e7b5'
const cookie = 'better-auth.session_token=fixture; other=private'
const context = (path: string) => ({
  params: Promise.resolve({ segments: path.split('/') }),
})
const url = (path: string) => host + '/api/workspace/' + path

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('only maps archive links to the expected document and operation', () => {
  expect(archivePath('/api/knowledge/documents/ref?page=4#2', 'ref')).toBe(
    '/knowledge/documents/ref?page=4'
  )
  expect(
    archivePath('/api/knowledge/documents/ref/original', 'ref', true)
  ).toBe('/knowledge/documents/ref/original')
  for (const link of [
    '//example.com/api/knowledge/documents/ref?page=4',
    '/api/knowledge/documents/other?page=4',
    '/api/knowledge/documents/ref?page=0',
    'javascript:example',
  ])
    expect(archivePath(link, 'ref')).toBeNull()
})

test('proxies the knowledge catalog, coverage, private history and original', async () => {
  const seen: [string | undefined, string][] = []
  const history = 'knowledge/history-analyses'
  const original = 'knowledge/documents/ref/original'
  const input = {
    question: 'Какие акты меняли постановление № 705?',
    depth: 2,
    requestId: id,
  }
  globalThis.fetch = mockFetch<URL>(async (target, options) => {
    expect(options.headers.get('cookie')).toBe(
      'better-auth.session_token=fixture'
    )
    seen.push([options.method, target.pathname + target.search])
    if (options.method === 'POST') {
      expect(JSON.parse(await new Response(options.body).text())).toEqual(input)
      return Response.json(
        { state: 'QUEUED', analysisId: id, status: 'CREATED' },
        { status: 201 }
      )
    }
    if (target.pathname.endsWith('/original'))
      return new Response('%PDF-1.7', {
        headers: { 'content-type': 'application/pdf' },
      })
    return Response.json({})
  })
  const get = (path: string, query = '', headers: HeadersInit = { cookie }) =>
    GET(new Request(url(path) + query, { headers }), context(path))
  const post = (origin: string) =>
    POST(
      new Request(url(history), {
        method: 'POST',
        headers: { cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
      context(history)
    )
  expect((await get(history + '/' + id, '', {})).status).toBe(401)
  expect((await get(history)).status).toBe(404)
  expect((await post('https://other.example')).status).toBe(403)
  expect((await post(host)).status).toBe(201)
  expect((await get(history + '/' + id)).status).toBe(200)
  expect((await get('knowledge/coverage')).status).toBe(200)
  expect(
    (
      await get(
        'knowledge/documents',
        '?number=705&issuedOn=2026-01-30&issuer=test&kind=order&other=skip'
      )
    ).status
  ).toBe(200)
  const file = await get(original)
  expect(file.headers.get('content-disposition')).toBe('attachment')
  expect(await file.text()).toBe('%PDF-1.7')
  expect(seen).toEqual([
    ['POST', '/api/' + history],
    ['GET', '/api/' + history + '/' + id],
    ['GET', '/api/knowledge/coverage'],
    [
      'GET',
      '/api/knowledge/documents?number=705&issuedOn=2026-01-30&issuer=test&kind=order',
    ],
    ['GET', '/api/' + original],
  ])
})
