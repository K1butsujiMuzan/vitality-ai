import { mockFetch } from './mock-fetch'
import { afterEach, expect, mock, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('server-only', () => ({}))
mock.module('next/headers', () => ({
  headers: async () =>
    new Headers({ cookie: 'better-auth.session_token=test' }),
}))
mock.module('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error('redirect:' + url)
  },
  useRouter: () => ({ refresh() {} }),
}))

const { default: RequireSession } =
  await import('../src/components/providers/RequireSession/RequireSession')
const { fetchAuth } = await import('../src/shared/lib/auth-fetch')
const originalFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = originalFetch
})

test('verified session renders page without waiting for the client session store', async () => {
  globalThis.fetch = mockFetch(async () =>
    Response.json({
      user: { name: 'Иван', email: 'demo@example.com', id: 'private-id' },
      session: { id: 'session-id', token: 'private-token' },
    })
  )
  const page = await RequireSession({
    children: (user) => (
      <main>
        {user.name} {user.email}
      </main>
    ),
  })
  const html = renderToStaticMarkup(page)
  expect(html).toContain('Иван')
  expect(html).toContain('demo@example.com')
  expect(html).not.toContain('private-token')
  expect(html).not.toContain('Проверяем вход')
})

test('expired session redirects without rendering protected content', async () => {
  globalThis.fetch = mockFetch(async () => Response.json(null))
  const render = mock(() => <main>private</main>)
  await expect(RequireSession({ children: render })).rejects.toThrow(
    'redirect:/welcome'
  )
  expect(render).not.toHaveBeenCalled()
})

test('backend failure renders an error with retry instead of an indefinite spinner', async () => {
  globalThis.fetch = mockFetch(async () => {
    throw new DOMException('Timed out', 'TimeoutError')
  })
  const render = mock(() => <main>private</main>)
  const html = renderToStaticMarkup(await RequireSession({ children: render }))
  expect(html).toContain('Сервис авторизации временно недоступен')
  expect(html).toContain('Повторить')
  expect(render).not.toHaveBeenCalled()
})

test('client fetch keeps cancellation and converts network failures to a writable Error', async () => {
  const controller = new AbortController()
  controller.abort()
  globalThis.fetch = mockFetch(async (_input, options) => {
    expect(options?.signal?.aborted).toBe(true)
    expect(options?.credentials).toBe('include')
    throw new DOMException('Aborted', 'AbortError')
  })
  try {
    await fetchAuth('http://localhost:3000/api/auth/get-session', {
      signal: controller.signal,
      credentials: 'include',
    })
    throw new Error('Expected request failure')
  } catch (error) {
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(DOMException)
    if (!(error instanceof Error)) throw error
    expect(error.message).toContain('сервисом авторизации')
    expect(() => {
      error.message = 'updated'
    }).not.toThrow()
  }
})
