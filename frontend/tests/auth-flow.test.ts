import { mockFetch } from './mock-fetch'
import { afterEach, expect, mock, test } from 'bun:test'
import { captchaAuthHandler } from '../src/shared/lib/captcha-auth-handler'
import {
  requestSession,
  hasSessionCookie,
} from '../src/shared/lib/session-request'
import {
  copyAuthCookies,
  getAuthCookies,
  getAuthURL,
} from '../src/shared/lib/auth-upstream'
import { getSessionUser } from '../src/shared/lib/session-user'
import { GET } from '../src/app/api/auth/get-session/route'

const originalFetch = globalThis.fetch
const env = { ...process.env }
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalWindow === undefined) Reflect.deleteProperty(globalThis, 'window')
  else Object.defineProperty(globalThis, 'window', originalWindow)
  for (const key of [
    'AUTH_API_URL',
    'RECAPTCHA_SECRET_KEY',
    'RECAPTCHA_ALLOWED_HOSTNAMES',
  ]) {
    if (env[key] === undefined) delete process.env[key]
    else process.env[key] = env[key]
  }
})

test('successful login opens home only after a fresh server session check', async () => {
  const { openAuthenticatedHome } = await import('../src/services/auth.service')
  const replace = mock(() => {})
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { replace } },
  })
  globalThis.fetch = mockFetch(async (_url, options) => {
    expect(options.cache).toBe('no-store')
    expect(options.credentials).toBe('include')
    return Response.json({
      user: { name: 'Иван', email: 'ivan@example.com' },
      session: { id: 'session' },
    })
  })
  await openAuthenticatedHome()
  expect(replace).toHaveBeenCalledWith('/')
  replace.mockClear()
  globalThis.fetch = mockFetch(async () => Response.json(null))
  await expect(openAuthenticatedHome()).rejects.toThrow(
    'Не удалось сохранить вход'
  )
  expect(replace).not.toHaveBeenCalled()
  globalThis.fetch = mockFetch(async () =>
    Response.json({ message: 'unavailable' }, { status: 503 })
  )
  await expect(openAuthenticatedHome()).rejects.toThrow('временно недоступен')
  expect(replace).not.toHaveBeenCalled()
})

for (const path of ['sign-in/email', 'sign-up/email']) {
  test(`${path} accepts the frontend origin, sets a host-only session and opens the session gate`, async () => {
    process.env.AUTH_API_URL = 'https://auth.example/api/auth'
    process.env.RECAPTCHA_SECRET_KEY = 'mock-secret'
    process.env.RECAPTCHA_ALLOWED_HOSTNAMES = 'frontend.example'
    const user = { name: 'Иван', email: 'ivan@example.com' }
    const session = { id: 'session', token: 'private-token' }
    globalThis.fetch = mockFetch(async (url, options) => {
      if (String(url).includes('google.com/recaptcha'))
        return Response.json({ success: true, hostname: 'frontend.example' })
      if (String(url).endsWith('/get-session')) {
        expect(new Headers(options?.headers).get('cookie')).toBe(
          '__Secure-better-auth.session_token=signed-token'
        )
        return Response.json({ user, session })
      }
      const headers = new Headers(options?.headers)
      expect(headers.get('origin')).toBe('https://auth.example')
      expect(headers.has('authorization')).toBe(false)
      expect(headers.get('cookie')).toBe('better-auth.state=state')
      return Response.json(
        { user, token: 'private-token' },
        {
          headers: {
            'set-cookie':
              '__Secure-better-auth.session_token=signed-token; Domain=auth.example; Path=/api/auth; Secure; HttpOnly; SameSite=None',
          },
        }
      )
    })
    const response = await captchaAuthHandler(path)(
      new Request(`https://frontend.example/api/auth/${path}`, {
        method: 'POST',
        headers: {
          origin: 'https://frontend.example',
          'content-type': 'application/json',
          'x-recaptcha-token': 'test-token',
          authorization: 'Bearer unrelated-secret',
          cookie: 'other-session=private; better-auth.state=state',
        },
        body: JSON.stringify({ ...user, password: 'valid-password' }),
      })
    )
    expect(response.status).toBe(200)
    const cookie = response.headers.getSetCookie()[0]
    expect(cookie).not.toContain('Domain=')
    expect(cookie).toContain('Path=/; SameSite=Lax')
    expect(cookie).toContain('Secure; HttpOnly')
    const verified = await requestSession(cookie.split(';')[0])
    expect(verified.status).toBe(200)
    expect(getSessionUser(await verified.json())).toEqual(user)
  })
}

test('invalid field types and password limits fail before CAPTCHA verification', async () => {
  process.env.RECAPTCHA_SECRET_KEY = 'mock-secret'
  globalThis.fetch = mockFetch(() => {
    throw new Error('Must not contact upstream')
  })
  for (const email of [{ $ne: null }, ['x@example.com'], 'invalid']) {
    const response = await captchaAuthHandler('sign-in/email')(
      new Request('https://frontend.example/api/auth/sign-in/email', {
        method: 'POST',
        headers: {
          origin: 'https://frontend.example',
          'content-type': 'application/json',
          'x-recaptcha-token': 'test-token',
        },
        body: JSON.stringify({ email, password: 'password' }),
      })
    )
    expect(response.status).toBe(400)
  }
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

test('only auth cookies are forwarded and cookie deletion retains its scope', () => {
  expect(hasSessionCookie('unrelated.session_token=forged')).toBe(false)
  expect(getAuthCookies('analytics=id; better-auth.session_token=signed')).toBe(
    'better-auth.session_token=signed'
  )
  const result = new Headers()
  copyAuthCookies(
    new Headers({
      'set-cookie':
        'better-auth.session_token=; Max-Age=0; Domain=auth.example; Path=/api/auth; HttpOnly',
    }),
    result
  )
  expect(result.get('set-cookie')).toBe(
    'better-auth.session_token=; Max-Age=0; HttpOnly; Path=/; SameSite=Lax'
  )
})

test('remote authentication cannot send passwords over plain HTTP', () => {
  process.env.AUTH_API_URL = 'http://auth.example/api/auth'
  expect(getAuthURL).toThrow('HTTPS')
  process.env.AUTH_API_URL = 'http://localhost:8080/api/auth'
  expect(getAuthURL()).toBe('http://localhost:8080/api/auth')
})

test('browser session endpoint does not expose the bearer session token', async () => {
  globalThis.fetch = mockFetch(async () =>
    Response.json({
      user: { name: 'Иван', email: 'ivan@example.com' },
      session: { id: 'id', token: 'private-token' },
    })
  )
  const response = await GET(
    new Request('https://frontend.example/api/auth/get-session', {
      headers: { cookie: 'better-auth.session_token=signed' },
    })
  )
  expect(await response.text()).not.toContain('private-token')
  expect(response.headers.get('cache-control')).toBe('no-store')
})
