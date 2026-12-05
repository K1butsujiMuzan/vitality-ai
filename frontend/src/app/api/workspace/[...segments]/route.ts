import {
  copyAuthCookies,
  getAuthCookies,
  getAuthURL,
} from '@/shared/lib/auth-upstream'
import { hasSessionCookie } from '@/shared/lib/session-request'

const id = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const read = new RegExp(
  '^/(?:document-templates(?:/candidates|/' +
    id +
    '/generation-fields)?|draft-generations/' +
    id +
    '(?:/files/(?:pdf|docx))?|documents/' +
    id +
    '(?:/versions/' +
    id +
    '|/compare/' +
    id +
    '/' +
    id +
    ')?|document-edit-dialogs/' +
    id +
    '|ai-tasks/documents/' +
    id +
    '(?:/result)?)$',
  'i'
)
const write = new RegExp(
  '^/(?:document-templates/(?:suggest|archive-search|' +
    id +
    '/creation-preview)|draft-generations/templates/' +
    id +
    '|documents/' +
    id +
    '/edit-dialogs|document-edit-dialogs/' +
    id +
    '/messages(?:/' +
    id +
    '/(?:confirm|reject))?|ai-tasks/documents|auth/sign-out)$',
  'i'
)

const failure = (status: number, message: string) =>
  Response.json(
    { message },
    { status, headers: { 'cache-control': 'private, no-store' } }
  )

async function forward(
  request: Request,
  { params }: { params: Promise<{ segments: string[] }> }
) {
  const { segments } = await params
  const path = '/' + segments.join('/')
  const posting = request.method === 'POST'
  const url = new URL(request.url)
  if (
    segments.some((segment) => !/^[a-z0-9-]+$/i.test(segment)) ||
    !(posting ? write : read).test(path)
  )
    return failure(404, 'Операция недоступна.')
  if (posting) {
    const origin = request.headers.get('origin')
    const host = request.headers.get('host')?.toLowerCase()
    const fetchSite = request.headers.get('sec-fetch-site')
    const sameOrigin = host
      ? origin === url.protocol + '//' + host
      : origin === url.origin
    if (!sameOrigin || (fetchSite && fetchSite !== 'same-origin'))
      return failure(403, 'Запрос с этого адреса недоступен.')
  }
  const cookie = request.headers.get('cookie') || ''
  if (!hasSessionCookie(cookie)) return failure(401, 'Войдите в аккаунт.')

  try {
    const auth = new URL(getAuthURL())
    const target = new URL(auth.href.replace(/\/auth$/, '') + path)
    if (!posting && path === '/document-templates') {
      for (const filter of ['kind', 'departmentId']) {
        const value = url.searchParams.get(filter)
        if (value) target.searchParams.set(filter, value)
      }
    }
    const headers = new Headers({
      cookie: getAuthCookies(cookie),
      accept: '*/*',
    })
    let body: BodyInit | undefined
    if (posting) {
      headers.set('origin', auth.origin)
      const contentType = request.headers.get('content-type') || ''
      const upload = path === '/ai-tasks/documents'
      if (
        !(
          upload
            ? /^multipart\/form-data;\s*boundary=/i
            : /^application\/json(?:;|$)/i
        ).test(contentType)
      )
        return failure(415, 'Неподдерживаемый формат запроса.')
      const limit = upload ? 10 * 1024 * 1024 + 8192 : 256 * 1024
      if (Number(request.headers.get('content-length')) > limit)
        return failure(413, 'Превышен допустимый размер запроса.')
      const reader = request.body?.getReader()
      const chunks: Uint8Array<ArrayBuffer>[] = []
      let size = 0
      if (reader) {
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > limit)
              return failure(413, 'Превышен допустимый размер запроса.')
            chunks.push(Uint8Array.from(value))
          }
        } finally {
          void reader.cancel().catch(() => {})
        }
      }
      body = new Blob(chunks)
      headers.set('content-type', contentType)
    }
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(posting ? 155000 : 30000),
      ]),
    })
    if (upstream.status >= 300 && upstream.status < 400)
      return failure(502, 'Сервер вернул неожиданный ответ.')
    const responseHeaders = new Headers({
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
    })
    copyAuthCookies(upstream.headers, responseHeaders)
    if (upstream.status === 204)
      return new Response(null, { status: 204, headers: responseHeaders })
    const type = upstream.headers.get('content-type')?.split(';')[0]
    const format = path.match(/\/files\/(pdf|docx)$/)?.[1]
    if (format && upstream.ok) {
      const expected =
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      if (type !== expected)
        return failure(502, 'Сервер вернул файл в неожиданном формате.')
      responseHeaders.set('content-type', expected)
      responseHeaders.set(
        'content-disposition',
        (url.searchParams.get('preview') === '1' && format === 'pdf'
          ? 'inline'
          : 'attachment') +
          '; filename="draft.' +
          format +
          '"'
      )
      return new Response(upstream.body, { headers: responseHeaders })
    }
    if (type !== 'application/json') {
      return failure(
        upstream.ok ? 502 : upstream.status,
        'Сервер вернул неожиданный ответ.'
      )
    }
    responseHeaders.set('content-type', 'application/json')
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    })
  } catch {
    return failure(503, 'Сервис документов не ответил. Попробуйте ещё раз.')
  }
}

export const GET = forward
export const POST = forward
