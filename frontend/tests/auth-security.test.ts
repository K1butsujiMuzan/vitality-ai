import { mockFetch } from './mock-fetch'
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { captchaAuthHandler } from '../src/shared/lib/captcha-auth-handler'
import { requestSession } from '../src/shared/lib/session-request'
import config from '../next.config'

const originalFetch = globalThis.fetch
const originalSecret = process.env.RECAPTCHA_SECRET_KEY
const originalHosts = process.env.RECAPTCHA_ALLOWED_HOSTNAMES
const handler = captchaAuthHandler('sign-up/email')
const payload = {
  name: 'Иван',
  email: 'demo@example.com',
  password: 'example-password',
}
const request = (
  body: unknown = payload,
  headers: Record<string, string> = {}
) =>
  new Request('http://localhost:3000/api/auth/sign-up/email', {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
      'x-recaptcha-token': 'test-token',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

beforeEach(() => {
  process.env.RECAPTCHA_SECRET_KEY = 'mock-secret'
  process.env.RECAPTCHA_ALLOWED_HOSTNAMES = 'localhost'
  globalThis.fetch = mockFetch(async () => {
    throw new Error('Unexpected request')
  })
})

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalSecret === undefined) delete process.env.RECAPTCHA_SECRET_KEY
  else process.env.RECAPTCHA_SECRET_KEY = originalSecret
  if (originalHosts === undefined)
    delete process.env.RECAPTCHA_ALLOWED_HOSTNAMES
  else process.env.RECAPTCHA_ALLOWED_HOSTNAMES = originalHosts
})

test('foreign origins and missing CAPTCHA never reach upstream', async () => {
  expect(
    (await handler(request(payload, { origin: 'https://other.example' })))
      .status
  ).toBe(403)
  expect(
    (await handler(request(payload, { 'x-recaptcha-token': '' }))).status
  ).toBe(400)
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

test('oversized bodies are rejected even with a false Content-Length', async () => {
  expect(
    (
      await handler(
        request(
          { ...payload, name: 'x'.repeat(17000) },
          { 'content-length': '1' }
        )
      )
    ).status
  ).toBe(413)
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

test('invalid JSON and external callback URLs never reach upstream', async () => {
  for (const body of [
    '{',
    [],
    { ...payload, callbackURL: '//other.example' },
    { ...payload, callbackURL: 'javascript:alert(1)' },
  ]) {
    expect((await handler(request(body))).status).toBe(400)
  }
  expect(
    (await handler(request(payload, { 'content-type': 'text/plain' }))).status
  ).toBe(415)
  expect(globalThis.fetch).not.toHaveBeenCalled()
})

test('CAPTCHA for another host does not authorize registration', async () => {
  globalThis.fetch = mockFetch(async () =>
    Response.json({ success: true, hostname: 'other.example' })
  )
  expect((await handler(request())).status).toBe(400)
  expect(globalThis.fetch).toHaveBeenCalledTimes(1)
})

test('valid requests forward approved fields and preserve session cookies', async () => {
  globalThis.fetch = mockFetch(async (url, options) => {
    if (String(url).includes('google.com/recaptcha'))
      return Response.json({ success: true, hostname: 'localhost' })
    expect(await new Response(options.body).json()).toEqual({
      ...payload,
      callbackURL: 'http://localhost:3000/',
    })
    expect(options.redirect).toBe('manual')
    expect(options.headers.has('x-recaptcha-token')).toBe(false)
    return Response.json(
      { user: { name: 'Иван' } },
      {
        headers: {
          'set-cookie':
            'better-auth.session_token=test; HttpOnly; SameSite=Lax',
        },
      }
    )
  })
  const response = await handler(
    request({
      ...payload,
      role: 'admin',
      emailVerified: true,
      callbackURL: 'http://localhost:3000/',
    })
  )
  expect(response.status).toBe(200)
  expect(response.headers.get('set-cookie')).toContain('HttpOnly')
  expect(response.headers.get('cache-control')).toBe('no-store')
})

test('session requests never follow upstream redirects with cookies', async () => {
  globalThis.fetch = mockFetch(async (_url, options) => {
    expect(options.redirect).toBe('manual')
    return new Response(null, {
      status: 302,
      headers: { location: 'https://other.example' },
    })
  })
  expect((await requestSession('better-auth.session_token=test')).status).toBe(
    503
  )
})

test('only explicit OAuth, verification and logout endpoints are proxied', async () => {
  const rewrites = await config.rewrites?.()
  if (!Array.isArray(rewrites)) throw new Error('Expected flat auth rewrites')
  expect(rewrites.map((route) => route.source)).toEqual([
    '/api/auth/sign-in/social',
    '/api/auth/sign-out',
    '/api/auth/callback/google',
    '/api/auth/callback/github',
    '/api/auth/verify-email',
  ])
})
