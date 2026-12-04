import { afterEach, expect, test } from 'bun:test'
import { NextRequest } from 'next/server'
import { proxy } from '../src/proxy'

const originalFetch = globalThis.fetch
const request = (path, cookie) =>
  new NextRequest('http://localhost:3000' + path, {
    headers: cookie ? { cookie } : {},
  })
const cookie = 'better-auth.session_token=example'
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('guests are redirected from all private and unknown pages', async () => {
  for (const path of ['/', '/account', '/documents', '/unknown/path']) {
    const response = await proxy(request(path))
    expect(response.status).toBe(307)
    expect(new URL(response.headers.get('location')).pathname).toBe('/welcome')
  }
})
test('guest pages and privacy are accessible without contacting API', async () => {
  globalThis.fetch = () => {
    throw new Error('Unexpected API request')
  }
  for (const path of [
    '/welcome',
    '/login',
    '/register',
    '/reset-password',
    '/new-password',
    '/privacy-policy',
  ]) {
    const response = await proxy(request(path, 'theme=dark'))
    expect(response.headers.get('x-middleware-next')).toBe('1')
  }
})
test('authenticated users leave guest pages for home', async () => {
  globalThis.fetch = async () =>
    Response.json({ user: { id: 'test' }, session: { id: 'test' } })
  for (const path of [
    '/welcome',
    '/login',
    '/register',
    '/reset-password',
    '/new-password',
  ]) {
    const response = await proxy(request(path, cookie))
    expect(response.status).toBe(307)
    expect(new URL(response.headers.get('location')).pathname).toBe('/')
  }
  for (const path of ['/', '/account', '/privacy-policy']) {
    expect(
      (await proxy(request(path, cookie))).headers.get('x-middleware-next')
    ).toBe('1')
  }
})
test('expired cookies do not grant access', async () => {
  globalThis.fetch = async () => Response.json(null)
  expect(
    new URL((await proxy(request('/account', cookie))).headers.get('location'))
      .pathname
  ).toBe('/welcome')
})
test('API timeout leaves welcome visible and lets the server session gate show retry', async () => {
  globalThis.fetch = async () => {
    throw new DOMException('Timed out', 'TimeoutError')
  }
  expect(
    (await proxy(request('/welcome', cookie))).headers.get('x-middleware-next')
  ).toBe('1')
  const response = await proxy(request('/account', cookie))
  expect(response.headers.get('x-middleware-next')).toBe('1')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
