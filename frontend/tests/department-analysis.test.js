import { afterEach, expect, mock, test } from 'bun:test'
import { GET, POST } from '../src/app/api/workspace/[...segments]/route'
import {
  departmentAnalysis,
  validDepartmentFile,
} from '../src/services/department-analysis.service'

const originalFetch = globalThis.fetch
const host = 'https://frontend.example'
const id = 'c18494b1-978e-46ae-b887-9baf0e0a828e'
const cookie = 'better-auth.session_token=fixture; other=private'
const context = (path) => ({
  params: Promise.resolve({ segments: path.split('/') }),
})
const url = (path) => host + '/api/workspace/' + path

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('uploads only the file, submits archive IDs, and sends approval without a body', async () => {
  const file = new File(['%PDF-1.7'], 'regulations.pdf', {
    type: 'application/pdf',
  })
  expect(validDepartmentFile(file)).toBe(true)
  expect(validDepartmentFile(new File(['text'], 'file.txt'))).toBe(false)
  const calls = []
  globalThis.fetch = mock(async (path, init) => {
    calls.push({ path, ...init })
    return Response.json({ id, status: 'CREATED' })
  })

  await departmentAnalysis.start(file)
  await departmentAnalysis.start({ archiveId: 'ref_2026' })
  await departmentAnalysis.submitProfile(id, file)
  await departmentAnalysis.approveProfile(id)

  expect(calls[0].path).toBe('/api/workspace/department-analysis/jobs')
  expect(calls[0].credentials).toBe('include')
  expect(calls[0].headers).toBeUndefined()
  expect([...calls[0].body.keys()]).toEqual(['file'])
  expect(calls[0].body.get('file').name).toBe('regulations.pdf')
  expect(JSON.parse(calls[1].body)).toEqual({ archiveId: 'ref_2026' })
  expect(calls[2].path).toEndWith('/profiles/' + id)
  expect([...calls[2].body.keys()]).toEqual(['file'])
  expect(calls[3].path).toEndWith('/profiles/' + id + '/approve')
  expect(calls[3].method).toBe('POST')
  expect(calls[3].body).toBeUndefined()
})

test('proxies only the allowed search and page parameters', async () => {
  const seen = []
  globalThis.fetch = mock(async (target, options) => {
    expect(options.headers.get('cookie')).toBe(
      'better-auth.session_token=fixture'
    )
    seen.push(target.pathname + target.search)
    return Response.json({ items: [], nextOffset: null })
  })
  const list = 'knowledge/documents'
  const detail = list + '/ref_2026'
  expect(
    (
      await GET(
        new Request(
          url(list + '?q=order&limit=20&offset=20&departmentId=other'),
          { headers: { cookie } }
        ),
        context(list)
      )
    ).status
  ).toBe(200)
  expect(
    (
      await GET(
        new Request(url(detail + '?page=1&offset=16'), { headers: { cookie } }),
        context(detail)
      )
    ).status
  ).toBe(200)
  expect(seen).toEqual([
    '/api/' + list + '?q=order&limit=20&offset=20',
    '/api/' + detail + '?page=1',
  ])
})

test('passes multipart uploads and JSON decisions while protecting the department endpoints', async () => {
  const job = 'department-analysis/jobs'
  const review = job + '/' + id + '/points/P1:clause-2'
  const approval = 'department-analysis/profiles/' + id + '/approve'
  const makePost = (path, body, origin = host) =>
    new Request(url(path), {
      method: 'POST',
      headers: {
        cookie,
        origin,
        ...(typeof body === 'string' && { 'content-type': 'application/json' }),
      },
      body,
    })
  const form = new FormData()
  form.set(
    'file',
    new File(['%PDF-1.7'], 'sample.pdf', { type: 'application/pdf' })
  )
  const seen = []
  globalThis.fetch = mock(async (target, init) => {
    seen.push(target.pathname)
    if (target.pathname.endsWith('/jobs')) {
      expect(init.headers.get('content-type')).toMatch(
        /^multipart\/form-data; boundary=/
      )
      const request = new Request(target, {
        method: 'POST',
        headers: init.headers,
        body: init.body,
      })
      expect((await request.formData()).get('file').name).toBe('sample.pdf')
    } else if (target.pathname.endsWith('/approve')) {
      expect(init.body).toBeUndefined()
    } else {
      expect(JSON.parse(await new Response(init.body).text())).toEqual({
        decision: 'added',
      })
    }
    return Response.json({ id }, { status: 201 })
  })
  expect(
    (await POST(makePost(job, form, 'https://foreign.example'), context(job)))
      .status
  ).toBe(403)
  expect(
    (await GET(new Request(url(job + '/' + id)), context(job + '/' + id)))
      .status
  ).toBe(401)
  expect((await POST(makePost(job, form), context(job))).status).toBe(201)
  expect(
    (
      await POST(
        makePost(review, JSON.stringify({ decision: 'added' })),
        context(review)
      )
    ).status
  ).toBe(201)
  expect((await POST(makePost(approval), context(approval))).status).toBe(201)
  expect((await POST(makePost(approval, '{}'), context(approval))).status).toBe(
    413
  )
  expect(seen).toEqual([
    '/api/' + job,
    '/api/' + review.replace(':', '%3A'),
    '/api/' + approval,
  ])
})

test('streams native original formats or archive pages through the same auth gate', async () => {
  const path = 'department-analysis/jobs/' + id + '/original'
  const call = () =>
    GET(new Request(url(path), { headers: { cookie } }), context(path))
  globalThis.fetch = mock(
    async () =>
      new Response('%PDF-1.7', {
        headers: { 'content-type': 'application/pdf' },
      })
  )
  const file = await call()
  expect(file.headers.get('content-disposition')).toBe('attachment')
  expect(await file.text()).toBe('%PDF-1.7')
  globalThis.fetch = mock(async () =>
    Response.json({
      archiveId: 'ref_2026',
      pages: [{ page: 111, text: 'Текст оригинала' }],
      warnings: [],
    })
  )
  expect((await (await call()).json()).pages[0].page).toBe(111)
})
