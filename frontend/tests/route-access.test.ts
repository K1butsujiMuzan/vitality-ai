import { mockFetch } from './mock-fetch'
import { afterEach, expect, test } from 'bun:test'
import { NextRequest } from 'next/server'
import { proxy } from '../src/proxy'

const originalFetch = globalThis.fetch
const request = (path: string, cookie?: string) =>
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
    expect(response.headers.get('location')).toBe(
      'http://localhost:3000/welcome'
    )
  }
})
test('guest pages and privacy are accessible without contacting API', async () => {
  globalThis.fetch = mockFetch(() => {
    throw new Error('Unexpected API request')
  })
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
  globalThis.fetch = mockFetch(() =>
    Response.json({ user: { id: 'test' }, session: { id: 'test' } })
  )
  for (const path of [
    '/welcome',
    '/login',
    '/register',
    '/reset-password',
    '/new-password',
  ]) {
    const response = await proxy(request(path, cookie))
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe('http://localhost:3000/')
  }
  for (const path of ['/', '/account', '/privacy-policy']) {
    expect(
      (await proxy(request(path, cookie))).headers.get('x-middleware-next')
    ).toBe('1')
  }
})
test('expired cookies do not grant access', async () => {
  globalThis.fetch = mockFetch(() => Response.json(null))
  expect(
    (await proxy(request('/account', cookie))).headers.get('location')
  ).toBe('http://localhost:3000/welcome')
})
test('API timeout leaves welcome visible and lets the server session gate show retry', async () => {
  globalThis.fetch = mockFetch(() => {
    throw new DOMException('Timed out', 'TimeoutError')
  })
  expect(
    (await proxy(request('/welcome', cookie))).headers.get('x-middleware-next')
  ).toBe('1')
  const response = await proxy(request('/account', cookie))
  expect(response.headers.get('x-middleware-next')).toBe('1')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
})
