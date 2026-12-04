import { readAuthBody } from './auth-request'
import { copyAuthCookies, getAuthCookies, getAuthURL } from './auth-upstream'

const failure = (message: string, status: number) =>
  Response.json(
    { message },
    { status, headers: { 'cache-control': 'no-store' } }
  )
const testSecret = '6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe'

export const captchaAuthHandler =
  (path: string) => async (request: Request) => {
    const secret = process.env.RECAPTCHA_SECRET_KEY
    const token = request.headers.get('x-recaptcha-token')
    const hostname = new URL(request.url).hostname
    const testMode = secret === testSecret
    if (
      !secret ||
      (testMode &&
        (process.env.NODE_ENV === 'production' ||
          !['localhost', '127.0.0.1', '[::1]'].includes(hostname)))
    ) {
      return failure(
        'Проверка временно недоступна. Обратитесь в поддержку.',
        503
      )
    }
    if (!token || token.length > 4096)
      return failure('Подтвердите, что вы не робот.', 400)
    const origin = request.headers.get('origin')
    if (!origin || origin !== new URL(request.url).origin)
      return failure('Запрос с этого адреса недоступен.', 403)
    const body = await readAuthBody(request, path)
    if (body instanceof Response) return body
    const allowedHosts = (
      process.env.RECAPTCHA_ALLOWED_HOSTNAMES || 'localhost,127.0.0.1'
    )
      .split(',')
      .map((value) => value.trim())
    try {
      const verification = await fetch(
        'https://www.google.com/recaptcha/api/siteverify',
        {
          method: 'POST',
          body: new URLSearchParams({ secret, response: token }),
          signal: AbortSignal.timeout(10000),
          cache: 'no-store',
        }
      )
      if (!verification.ok)
        return failure(
          'Сервис проверки временно недоступен. Попробуйте позже.',
          503
        )
      const result = (await verification.json()) as {
        success?: boolean
        hostname?: string
        'error-codes'?: string[]
      }
      if (
        result.success !== true ||
        result['error-codes']?.length ||
        (!testMode && !allowedHosts.includes(result.hostname || ''))
      ) {
        return failure(
          'Проверка не пройдена или истекла. Подтвердите, что вы не робот ещё раз.',
          400
        )
      }
    } catch {
      return failure('Не удалось выполнить проверку. Попробуйте позже.', 503)
    }
    try {
      const authURL = getAuthURL()
      const headers = new Headers({
        'content-type': 'application/json',
        accept: 'application/json',
        origin: new URL(authURL).origin,
      })
      const cookie = getAuthCookies(request.headers.get('cookie') || '')
      if (cookie) headers.set('cookie', cookie)
      const upstream = await fetch(authURL + '/' + path, {
        method: 'POST',
        headers,
        body,
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (upstream.status >= 300 && upstream.status < 400)
        return failure('Сервер авторизации вернул неожиданный ответ.', 502)
      const responseHeaders = new Headers({
        'cache-control': 'no-store',
        'content-type': 'application/json',
      })
      copyAuthCookies(upstream.headers, responseHeaders)
      return new Response(upstream.body, {
        status: upstream.status,
        headers: responseHeaders,
      })
    } catch {
      return failure('Не удалось связаться с сервером. Попробуйте позже.', 502)
    }
  }
